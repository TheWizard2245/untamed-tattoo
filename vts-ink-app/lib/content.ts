// ============================================================
//  Editable site content (sales pop-ups, artist profile, portfolio)
//
//  Production: stored in the PUBLIC Vercel Blob store connected to the
//  project. Vercel adds BLOB_STORE_ID when connecting (the SDK then signs in
//  automatically); an older-style BLOB_READ_WRITE_TOKEN also works.
//  Local dev without a token: stored in .data/site-content.json, and
//  uploaded images go to .data/uploads/ (served by app/uploads/[...path]).
//  Server-only: never import this from a "use client" file.
// ============================================================
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";
import { revalidatePath, revalidateTag } from "next/cache";
import type { Campaign, PortfolioItem, Profile, SiteContent } from "./content-types";

export const CONTENT_TAG = "site-content";
const CONTENT_PATH = "content/site-content.json";
const LOCAL_FILE = path.join(process.cwd(), ".data", "site-content.json");
export const LOCAL_UPLOADS = path.join(process.cwd(), ".data", "uploads");

export const usingBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

// The 45 photos that shipped with the site. They stay in public/images and
// are used until the owner changes the portfolio from the dashboard.
const STARTER_PORTFOLIO = Array.from({ length: 45 }, (_, i) => `${String(i + 1).padStart(2, "0")}.jpg`);

export function defaultContent(): SiteContent {
  return {
    version: 1,
    campaigns: [],
    profile: {
      name: "Ben",
      kicker: "VTS INK · CUSTOM TATTOOS",
      bio: "Every piece is drawn for you and only you. Have a look through the work, then lock in your spot.",
      label: "ARTIST // 01",
      photoUrl: "/images/ben.jpg",
    },
    portfolio: STARTER_PORTFOLIO.map((f) => ({
      id: `starter-${f.replace(/\.\w+$/, "")}`,
      url: `/images/portfolio/${f}`,
      thumbUrl: `/images/thumbs/${f}`,
      alt: "",
      hidden: false,
    })),
    updatedAt: new Date(0).toISOString(),
  };
}

/** Fill in anything missing so older saved files keep working. */
function normalize(raw: Partial<SiteContent> | null): SiteContent {
  const d = defaultContent();
  if (!raw || typeof raw !== "object") return d;
  return {
    version: 1,
    campaigns: Array.isArray(raw.campaigns) ? raw.campaigns : [],
    profile: { ...d.profile, ...(raw.profile ?? {}) },
    portfolio: Array.isArray(raw.portfolio) ? raw.portfolio : d.portfolio,
    updatedAt: raw.updatedAt ?? d.updatedAt,
  };
}

/** Always-fresh read (used by the dashboard and before every save). */
export async function readContentFresh(): Promise<SiteContent> {
  if (!usingBlob()) {
    try {
      return normalize(JSON.parse(await readFile(LOCAL_FILE, "utf8")));
    } catch {
      return defaultContent();
    }
  }
  const res = await get(CONTENT_PATH, { access: "public", useCache: false });
  if (!res || res.statusCode !== 200) return defaultContent();
  const text = await new Response(res.stream).text();
  return normalize(JSON.parse(text));
}

/** The public store's CDN address, worked out from its store ID. */
function publicBaseUrl(): string | null {
  const id =
    process.env.BLOB_STORE_ID ??
    // vercel_blob_rw_<storeId>_<secret>
    process.env.BLOB_READ_WRITE_TOKEN?.split("_")[3];
  if (!id) return null;
  return `https://${id.replace(/^store_/, "").toLowerCase()}.public.blob.vercel-storage.com`;
}

/**
 * Read for public pages and the sale pop-up. Goes through the Blob CDN (free,
 * no storage operations used) and is at most about a minute behind a save.
 */
export async function getContent(): Promise<SiteContent> {
  const base = usingBlob() ? publicBaseUrl() : null;
  if (!base) return readContentFresh();
  try {
    const res = await fetch(`${base}/${CONTENT_PATH}`, { next: { revalidate: 30, tags: [CONTENT_TAG] } });
    if (res.status === 404) return defaultContent();
    if (!res.ok) throw new Error(String(res.status));
    return normalize(await res.json());
  } catch (e) {
    console.error("[content] CDN read failed, reading from storage", e);
    return readContentFresh();
  }
}

async function writeContent(content: SiteContent) {
  content.updatedAt = new Date().toISOString();
  const body = JSON.stringify(content, null, 2);
  if (!usingBlob()) {
    await mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    await writeFile(LOCAL_FILE, body);
  } else {
    await put(CONTENT_PATH, body, {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    });
  }
  revalidateTag(CONTENT_TAG, { expire: 0 });
  revalidatePath("/", "layout");
}

/** Read → change → save, in one step. */
export async function updateContent(change: (c: SiteContent) => void | Promise<void>): Promise<SiteContent> {
  const content = await readContentFresh();
  await change(content);
  await writeContent(content);
  return content;
}

// ---------- Images ----------

export async function saveImage(file: Blob, folder: string): Promise<string> {
  const name = `${folder}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  if (!usingBlob()) {
    const dest = path.join(LOCAL_UPLOADS, name);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, Buffer.from(await file.arrayBuffer()));
    return `/uploads/${name}`;
  }
  const blob = await put(name, file, { access: "public", contentType: "image/jpeg", addRandomSuffix: false });
  return blob.url;
}

/** Remove an image we uploaded earlier. Photos that shipped with the site are left alone. */
export async function removeImage(url: string | undefined) {
  if (!url) return;
  try {
    if (url.startsWith("/uploads/")) await unlink(path.join(LOCAL_UPLOADS, url.slice("/uploads/".length)));
    else if (url.includes(".blob.vercel-storage.com/")) await del(url);
  } catch (e) {
    console.error("[content] couldn't remove image", url, e);
  }
}

export type { Campaign, PortfolioItem, Profile, SiteContent };
