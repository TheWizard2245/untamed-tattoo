"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { emptyAnswers } from "@/lib/booking";
import {
  BOOKINGS_TAG,
  bookingsStorageReady,
  deleteBookingData,
  getBooking,
  newBookingId,
  saveBooking,
  type Booking,
  type BookingStatus,
} from "@/lib/bookings-store";
import { site } from "@/lib/config";
import { isISODate } from "@/lib/dates";
import { deleteEvent, gcalConfigured, testConnection, upsertEvent } from "@/lib/gcal";
import type { Result } from "./actions";

const STATUSES: BookingStatus[] = ["new", "accepted", "declined", "done", "cancelled"];
const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : "";
}

function refresh(id?: string) {
  revalidateTag(BOOKINGS_TAG, { expire: 0 });
  revalidatePath("/admin/bookings");
  revalidatePath("/admin");
  if (id) revalidatePath(`/admin/bookings/${id}`);
}

function eventFor(b: Booking, link: string) {
  const a = b.answers;
  const name = `${a.firstName} ${a.lastName}`.trim() || "Client";
  const lines = [
    a.phone && `Phone: ${a.phone}`,
    a.email && `Email: ${a.email}`,
    a.contactPref && `Prefers: ${a.contactPref}`,
    "",
    a.placement && `Placement: ${a.placement}`,
    a.size && `Size: ${a.size}`,
    a.color && `Color: ${a.color}`,
    a.budget && `Budget: ${a.budget}`,
    a.description && `Idea: ${a.description}`,
    "",
    `Deposit: ${b.deposit.paid ? `paid${b.deposit.amount ? ` (${b.deposit.amount})` : ""}` : "not paid yet"}`,
    b.notes && `Notes: ${b.notes}`,
    link && `\nFull booking: ${link}`,
  ].filter((x): x is string => typeof x === "string");
  return {
    summary: `Tattoo: ${name}`,
    description: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    date: b.appointment!.date,
    start: b.appointment!.start,
    durationMins: b.appointment!.durationMins,
    location: `${site.studio}, ${site.address}`,
  };
}

/** Keep the Google event in step with the booking. Never throws; records the problem on the booking instead. */
async function syncGoogle(b: Booking) {
  if (!gcalConfigured()) return;
  try {
    const wantsEvent = b.status === "accepted" || b.status === "done";
    if (wantsEvent && b.appointment) {
      b.gcalEventId = await upsertEvent(eventFor(b, `${await origin()}/admin/bookings/${b.id}`), b.gcalEventId || undefined);
    } else if (b.gcalEventId && (b.status === "declined" || b.status === "cancelled" || !b.appointment)) {
      await deleteEvent(b.gcalEventId);
      b.gcalEventId = "";
    }
    b.gcalError = "";
  } catch (e) {
    console.error("[gcal]", e);
    b.gcalError = e instanceof Error ? e.message : "Couldn't update Google Calendar.";
  }
}

async function guarded(fn: () => Promise<Result>): Promise<Result> {
  await requireAdmin();
  if (!bookingsStorageReady())
    return { ok: false, error: "Booking storage isn't connected. In Vercel create a Private Blob store with the prefix BOOKINGS and connect it." };
  try {
    return await fn();
  } catch (e) {
    console.error("[bookings]", e);
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

export type BookingPatch = {
  status?: BookingStatus;
  appointment?: { date: string; start: string; durationMins: number } | null;
  deposit?: { paid: boolean; amount: string };
  notes?: string;
};

export async function updateBooking(id: string, patch: BookingPatch): Promise<Result & { gcalError?: string }> {
  let gcalError = "";
  const r = await guarded(async () => {
    const b = await getBooking(id);
    if (!b) return { ok: false, error: "Booking not found." };
    if (patch.status) {
      if (!STATUSES.includes(patch.status)) return { ok: false, error: "Unknown status." };
      b.status = patch.status;
    }
    if (patch.appointment !== undefined) {
      const ap = patch.appointment;
      if (ap && (!isISODate(ap.date) || !isTime(ap.start) || !(ap.durationMins >= 15 && ap.durationMins <= 14 * 60)))
        return { ok: false, error: "Check the appointment date, start time and length." };
      b.appointment = ap;
    }
    if (b.status === "accepted" && !b.appointment) return { ok: false, error: "Pick an appointment date and time before accepting." };
    if (patch.deposit) b.deposit = { paid: Boolean(patch.deposit.paid), amount: String(patch.deposit.amount ?? "").slice(0, 40) };
    if (typeof patch.notes === "string") b.notes = patch.notes.slice(0, 4000);
    await syncGoogle(b);
    gcalError = b.gcalError;
    await saveBooking(b);
    refresh(id);
    return { ok: true };
  });
  return gcalError && r.ok ? { ...r, gcalError } : r;
}

export async function retryGoogle(id: string): Promise<Result> {
  return guarded(async () => {
    const b = await getBooking(id);
    if (!b) return { ok: false, error: "Booking not found." };
    await syncGoogle(b);
    await saveBooking(b);
    refresh(id);
    return b.gcalError ? { ok: false, error: b.gcalError } : { ok: true };
  });
}

/** For phone / walk-in / Instagram bookings the owner takes himself. */
export async function createManualBooking(form: FormData): Promise<Result & { id?: string }> {
  let newId = "";
  const r = await guarded(async () => {
    const s = (k: string, max = 300) => String(form.get(k) ?? "").trim().slice(0, max);
    const firstName = s("firstName", 80);
    if (!firstName) return { ok: false, error: "Add the client's name." };
    const date = s("date", 10);
    const start = s("start", 5);
    const durationMins = Number(s("durationMins", 4)) || site.defaultSessionMins;
    const hasAppt = Boolean(date);
    if (hasAppt && (!isISODate(date) || !isTime(start))) return { ok: false, error: "Check the date and start time." };
    const now = new Date().toISOString();
    const b: Booking = {
      id: newBookingId(),
      createdAt: now,
      updatedAt: now,
      source: "manual",
      status: hasAppt ? "accepted" : "new",
      answers: {
        ...emptyAnswers(),
        firstName,
        lastName: s("lastName", 80),
        phone: s("phone", 40),
        email: s("email", 200),
        placement: s("placement", 200),
        description: s("description", 3000),
      },
      files: { area: [], refs: [], signature: null },
      appointment: hasAppt ? { date, start, durationMins } : null,
      deposit: { paid: form.get("depositPaid") === "on", amount: s("depositAmount", 40) },
      notes: s("notes", 4000),
      gcalEventId: "",
      gcalError: "",
      emailed: false,
    };
    await syncGoogle(b);
    await saveBooking(b);
    newId = b.id;
    refresh(b.id);
    return { ok: true };
  });
  return r.ok ? { ...r, id: newId } : r;
}

export async function deleteBooking(id: string): Promise<Result> {
  return guarded(async () => {
    const b = await getBooking(id);
    if (!b) return { ok: true };
    if (b.gcalEventId && gcalConfigured()) {
      try {
        await deleteEvent(b.gcalEventId);
      } catch (e) {
        console.error("[gcal] delete", e);
      }
    }
    await deleteBookingData(b);
    refresh();
    return { ok: true };
  });
}

export async function checkGoogle() {
  await requireAdmin();
  return testConnection();
}
