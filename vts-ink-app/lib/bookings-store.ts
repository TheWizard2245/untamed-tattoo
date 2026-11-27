// ============================================================
//  Booking records for the owner dashboard.
//
//  Bookings hold personal and medical (waiver) details, so they live in a
//  PRIVATE Vercel Blob store, separate from the public one used for site
//  photos. Connect it with the env var prefix "BOOKINGS", which gives
//  BOOKINGS_STORE_ID (or BOOKINGS_BLOB_READ_WRITE_TOKEN if you add a token).
//  Files are only ever served to the logged-in owner through /admin/bookings/file.
//  Local dev without either: stored under .data/bookings/ (git-ignored).
//  Server-only.
// ============================================================
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";
import type { Answers } from "./booking";

/** Cache tag for anything derived from bookings (booked days, Google busy days). */
export const BOOKINGS_TAG = "bookings";

export type BookingStatus = "new" | "accepted" | "declined" | "done" | "cancelled";

export type StoredFile = { name: string; path: string; type: string };

export type Booking = {
  id: string;
  createdAt: string;
  updatedAt: string;
  source: "website" | "manual";
  status: BookingStatus;
  answers: Answers;
  files: { area: StoredFile[]; refs: StoredFile[]; signature: StoredFile | null };
  appointment: { date: string; start: string; durationMins: number } | null;
  deposit: { paid: boolean; amount: string };
  notes: string;
  gcalEventId: string;
  gcalError: string;
  emailed: boolean;
};

/** Credentials for the private bookings store, or null for local files. */
function creds(): { token: string } | { storeId: string } | null {
  if (process.env.BOOKINGS_BLOB_READ_WRITE_TOKEN) return { token: process.env.BOOKINGS_BLOB_READ_WRITE_TOKEN };
  if (process.env.BOOKINGS_STORE_ID) return { storeId: process.env.BOOKINGS_STORE_ID };
  return null;
}
export const bookingsStorageReady = () => Boolean(creds()) || !process.env.VERCEL;
const LOCAL = path.join(process.cwd(), ".data", "bookings");
const REC = "bookings/records/";
const FILES = "bookings/files/";

export const newBookingId = () => {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `${stamp}-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
};

const validId = (id: string) => /^[\w-]{6,60}$/.test(id);

export async function saveBooking(b: Booking) {
  b.updatedAt = new Date().toISOString();
  const body = JSON.stringify(b);
  const t = creds();
  if (!t) {
    await mkdir(path.join(LOCAL, "records"), { recursive: true });
    await writeFile(path.join(LOCAL, "records", `${b.id}.json`), body);
    return;
  }
  await put(`${REC}${b.id}.json`, body, {
    access: "private",
    ...t,
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

export async function getBooking(id: string): Promise<Booking | null> {
  if (!validId(id)) return null;
  const t = creds();
  try {
    if (!t) return JSON.parse(await readFile(path.join(LOCAL, "records", `${id}.json`), "utf8"));
    const r = await get(`${REC}${id}.json`, { access: "private", ...t, useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text());
  } catch {
    return null;
  }
}

export async function listBookings(): Promise<Booking[]> {
  const t = creds();
  let ids: string[] = [];
  if (!t) {
    try {
      ids = (await readdir(path.join(LOCAL, "records"))).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
    } catch {
      return [];
    }
  } else {
    let cursor: string | undefined;
    do {
      const r = await list({ prefix: REC, ...t, cursor, limit: 1000 });
      ids.push(...r.blobs.map((b) => b.pathname.slice(REC.length).replace(/\.json$/, "")));
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
  }
  const all = await Promise.all(ids.map(getBooking));
  return all.filter((b): b is Booking => Boolean(b)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveBookingFile(id: string, kind: string, i: number, file: File): Promise<StoredFile> {
  const safe = file.name.replace(/[^\w.-]+/g, "_").slice(-80) || "file";
  const rel = `${FILES}${id}/${kind}-${i + 1}-${safe}`;
  const t = creds();
  if (!t) {
    const dest = path.join(LOCAL, "files", id, `${kind}-${i + 1}-${safe}`);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, Buffer.from(await file.arrayBuffer()));
  } else {
    await put(rel, file, { access: "private", ...t, contentType: file.type || "application/octet-stream", addRandomSuffix: false, allowOverwrite: true });
  }
  return { name: file.name, path: rel, type: file.type };
}

/** Owner-only file download (called from an authenticated route). */
export async function readBookingFile(rel: string): Promise<{ body: ReadableStream | Buffer; type: string } | null> {
  if (!rel.startsWith(FILES) || rel.includes("..")) return null;
  const t = creds();
  try {
    if (!t) {
      const buf = await readFile(path.join(LOCAL, "files", rel.slice(FILES.length)));
      return { body: buf, type: "" };
    }
    const r = await get(rel, { access: "private", ...t });
    if (!r || r.statusCode !== 200) return null;
    return { body: r.stream, type: r.blob.contentType };
  } catch {
    return null;
  }
}

export async function deleteBookingData(b: Booking) {
  const t = creds();
  if (!t) {
    await rm(path.join(LOCAL, "records", `${b.id}.json`), { force: true });
    await rm(path.join(LOCAL, "files", b.id), { recursive: true, force: true });
    return;
  }
  const files = [...b.files.area, ...b.files.refs, ...(b.files.signature ? [b.files.signature] : [])].map((f) => f.path);
  await del([`${REC}${b.id}.json`, ...files], { ...t });
}
