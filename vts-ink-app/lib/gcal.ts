// ============================================================
//  Google Calendar (owner's calendar) via a Google Cloud service account.
//
//  Env vars (see README "Google Calendar"):
//    GOOGLE_SERVICE_ACCOUNT_EMAIL  e.g. vts-ink@your-project.iam.gserviceaccount.com
//    GOOGLE_PRIVATE_KEY            the "private_key" from the JSON key file
//    GOOGLE_CALENDAR_ID            the owner's calendar, e.g. VTSmade@gmail.com
//  The owner shares that calendar with the service account email and gives
//  it "Make changes to events". Until these are set, every function here is
//  a no-op and the rest of the dashboard works normally.
//  Server-only.
// ============================================================
import { createSign } from "node:crypto";
import { site } from "./config";

const API = "https://www.googleapis.com/calendar/v3";

export const gcalConfigured = () =>
  Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_CALENDAR_ID);

const calendarId = () => encodeURIComponent(process.env.GOOGLE_CALENDAR_ID ?? "");

let cached: { token: string; exp: number } | null = null;

async function accessToken(): Promise<string> {
  if (cached && cached.exp - 60 > Date.now() / 1000) return cached.token;
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  // Vercel stores the key's line breaks as "\n" text; turn them back into real ones.
  const key = process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: email,
    scope: "https://www.googleapis.com/auth/calendar",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status}). Check the service account settings.`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, exp: now + j.expires_in };
  return j.access_token;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  if (res.status === 204 || res.status === 410) return undefined as T; // deleted / already gone
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 404) throw new Error("Google Calendar not found. Has the calendar been shared with the service account?");
    if (res.status === 403) throw new Error("Google Calendar refused. Share the calendar with the service account and allow 'Make changes to events'.");
    throw new Error(`Google Calendar error ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export type CalEvent = {
  summary: string;
  description: string;
  date: string; // YYYY-MM-DD
  start: string; // HH:MM (24h)
  durationMins: number;
  location?: string;
};

function toGoogle(e: CalEvent) {
  const [h, m] = e.start.split(":").map(Number);
  const startMin = h * 60 + m;
  const endMin = startMin + e.durationMins;
  // Same-day sessions only (tattoo shop hours).
  const clamp = Math.min(endMin, 23 * 60 + 59);
  const t = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}:00`;
  return {
    summary: e.summary,
    description: e.description,
    location: e.location,
    start: { dateTime: `${e.date}T${t(startMin)}`, timeZone: site.timeZone },
    end: { dateTime: `${e.date}T${t(clamp)}`, timeZone: site.timeZone },
    extendedProperties: { private: { vtsInk: "1" } },
  };
}

/** Create or update the event. Returns the Google event id. */
export async function upsertEvent(e: CalEvent, eventId?: string): Promise<string> {
  if (eventId) {
    try {
      const r = await call<{ id: string }>(`/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}`, {
        method: "PATCH",
        body: JSON.stringify(toGoogle(e)),
      });
      return r.id;
    } catch (err) {
      // Event was deleted by hand in Google Calendar: make a fresh one.
      if (!(err instanceof Error) || !/not found/i.test(err.message)) throw err;
    }
  }
  const r = await call<{ id: string }>(`/calendars/${calendarId()}/events`, { method: "POST", body: JSON.stringify(toGoogle(e)) });
  return r.id;
}

export async function deleteEvent(eventId: string) {
  try {
    await call(`/calendars/${calendarId()}/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
  } catch (err) {
    if (err instanceof Error && /not found/i.test(err.message)) return;
    throw err;
  }
}

type GEvent = {
  status?: string;
  transparency?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
};

/** Days in a month (YYYY-MM) that have something busy on the owner's calendar. */
export async function busyDays(month: string): Promise<string[]> {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const next = new Date(Date.UTC(y, m, 1));
  // Pad a day each side so time-zone edges are covered; we filter to the month after.
  const timeMin = new Date(first.getTime() - 864e5).toISOString();
  const timeMax = new Date(next.getTime() + 864e5).toISOString();
  const days = new Set<string>();
  let pageToken = "";
  do {
    const q = new URLSearchParams({ timeMin, timeMax, singleEvents: "true", maxResults: "250", timeZone: site.timeZone });
    if (pageToken) q.set("pageToken", pageToken);
    const r = await call<{ items?: GEvent[]; nextPageToken?: string }>(`/calendars/${calendarId()}/events?${q}`);
    for (const ev of r.items ?? []) {
      if (ev.status === "cancelled" || ev.transparency === "transparent") continue; // "Free" events don't block
      if (ev.start?.date && ev.end?.date) {
        // All-day event(s): end date is exclusive
        for (let d = new Date(`${ev.start.date}T12:00:00Z`); d.toISOString().slice(0, 10) < ev.end.date; d = new Date(d.getTime() + 864e5))
          days.add(d.toISOString().slice(0, 10));
      } else if (ev.start?.dateTime) {
        days.add(dayInZone(ev.start.dateTime));
      }
    }
    pageToken = r.nextPageToken ?? "";
  } while (pageToken);
  return [...days].filter((d) => d.startsWith(month)).sort();
}

function dayInZone(dateTime: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: site.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(dateTime));
}

/** Quick check for the dashboard's settings box. */
export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  if (!gcalConfigured()) return { ok: false, message: "Not set up yet." };
  try {
    const r = await call<{ summary?: string }>(`/calendars/${calendarId()}`);
    return { ok: true, message: `Connected to “${r.summary ?? process.env.GOOGLE_CALENDAR_ID}”.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't reach Google Calendar." };
  }
}
