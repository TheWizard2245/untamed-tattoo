// GET /api/availability?month=YYYY-MM → { blocked: ["YYYY-MM-DD", ...] }
// Days that grey out on the booking calendar:
//   • days with something busy on the owner's Google Calendar (when connected)
//   • days that already have an accepted appointment in the dashboard
//   • (optional) AVAILABILITY_SOURCE_URL, the older external hook
// Work days and notice rules are applied in the app as before.
import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { isISODate } from "@/lib/dates";
import { busyDays, gcalConfigured } from "@/lib/gcal";
import { BOOKINGS_TAG, listBookings } from "@/lib/bookings-store";

const bookedDays = unstable_cache(
  async () => (await listBookings()).filter((b) => b.status === "accepted" && b.appointment).map((b) => b.appointment!.date),
  ["booked-days"],
  { tags: [BOOKINGS_TAG], revalidate: 300 },
);

const googleBusy = (month: string) =>
  unstable_cache(() => busyDays(month), ["gcal-busy", month], { tags: [BOOKINGS_TAG], revalidate: 300 })();

async function externalBlocked(month: string): Promise<string[]> {
  const source = process.env.AVAILABILITY_SOURCE_URL;
  if (!source) return [];
  const res = await fetch(`${source}?month=${month}`, { next: { revalidate: 300 } });
  if (!res.ok) throw new Error(String(res.status));
  const j = (await res.json()) as { blocked?: unknown };
  return Array.isArray(j.blocked) ? j.blocked.filter((d): d is string => typeof d === "string") : [];
}

export async function GET(req: Request) {
  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "month must be YYYY-MM" }, { status: 400 });

  const parts = await Promise.allSettled([
    bookedDays(),
    gcalConfigured() ? googleBusy(month) : Promise.resolve([]),
    externalBlocked(month),
  ]);
  for (const p of parts) if (p.status === "rejected") console.error("[availability]", p.reason);
  const blocked = new Set(
    parts.flatMap((p) => (p.status === "fulfilled" ? p.value : [])).filter((d) => isISODate(d) && d.startsWith(month)),
  );
  return NextResponse.json({ blocked: [...blocked].sort() });
}
