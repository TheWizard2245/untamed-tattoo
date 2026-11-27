"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { checkGoogle, createManualBooking } from "@/app/admin/bookings-actions";
import { useToast } from "./shared";

type Status = "new" | "accepted" | "declined" | "done" | "cancelled";

export type BookingRow = {
  id: string;
  name: string;
  phone: string;
  email: string;
  status: Status;
  source: "website" | "manual";
  createdAt: string;
  appointment: { date: string; start: string; durationMins: number } | null;
  picks: string[];
  timeOfDay: string;
  summary: string;
  depositPaid: boolean;
  gcalError: string;
};

export const STATUS_LABEL: Record<Status, string> = {
  new: "New request",
  accepted: "Booked",
  declined: "Declined",
  done: "Done",
  cancelled: "Cancelled",
};

const pad = (n: number) => String(n).padStart(2, "0");
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const prettyDay = (s: string) => parse(s).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
export function prettyTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${pad(m)}` : ""}${h < 12 ? "am" : "pm"}`;
}

type Tab = "requests" | "upcoming" | "past" | "closed" | "all";

export default function BookingsBoard({
  rows,
  google,
  storageReady,
  defaults,
}: {
  rows: BookingRow[];
  google: boolean;
  storageReady: boolean;
  defaults: { start: string; mins: number };
}) {
  const [today, setToday] = useState("");
  useEffect(() => setToday(isoOf(new Date())), []);
  const [tab, setTab] = useState<Tab>("requests");
  const [view, setView] = useState<"list" | "calendar">("list");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);

  const groups = useMemo(() => {
    const t = today || "0000-00-00";
    const upcoming = rows
      .filter((r) => r.status === "accepted" && r.appointment && r.appointment.date >= t)
      .sort((a, b) => (a.appointment!.date + a.appointment!.start).localeCompare(b.appointment!.date + b.appointment!.start));
    const past = rows
      .filter((r) => r.status === "done" || (r.status === "accepted" && r.appointment && r.appointment.date < t))
      .sort((a, b) => (b.appointment?.date ?? "").localeCompare(a.appointment?.date ?? ""));
    return {
      requests: rows.filter((r) => r.status === "new"),
      upcoming,
      past,
      closed: rows.filter((r) => r.status === "declined" || r.status === "cancelled"),
      all: rows,
    } satisfies Record<Tab, BookingRow[]>;
  }, [rows, today]);

  const shown = groups[tab].filter((r) => !q || `${r.name} ${r.phone} ${r.email} ${r.summary}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="admin-section">
      <div className="admin-section-head">
        <div>
          <h2>Bookings</h2>
          <p className="admin-sub">
            Requests from the booking form land here. Set a date and time and hit <b>Accept</b>
            {google ? " to add it to your Google Calendar." : "."}
          </p>
        </div>
        <button className="btn" type="button" onClick={() => setAdding((v) => !v)}>
          <span>{adding ? "Close" : "+ Add booking"}</span>
        </button>
      </div>

      {!storageReady && (
        <p className="admin-note warn">
          Booking storage isn&apos;t connected yet, so new requests only go to email. In Vercel open <b>Storage → Create → Blob</b>, choose{" "}
          <b>Private</b>, connect it to this project with the prefix <code>BOOKINGS</code>, then redeploy.
        </p>
      )}
      <GoogleStatus google={google} />

      {adding && <ManualBooking defaults={defaults} onDone={() => setAdding(false)} />}

      <div className="admin-toolbar">
        <div className="admin-seg" role="tablist" aria-label="Which bookings">
          {(
            [
              ["requests", `New (${groups.requests.length})`],
              ["upcoming", `Upcoming (${groups.upcoming.length})`],
              ["past", "Past"],
              ["closed", "Declined"],
              ["all", "All"],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} type="button">
              {label}
            </button>
          ))}
        </div>
        <div className="admin-seg">
          <button type="button" className={view === "list" ? "on" : ""} onClick={() => setView("list")}>List</button>
          <button type="button" className={view === "calendar" ? "on" : ""} onClick={() => setView("calendar")}>Calendar</button>
        </div>
      </div>

      {view === "calendar" ? (
        <MonthCalendar rows={rows} today={today} />
      ) : (
        <>
          <input className="admin-search" type="search" placeholder="Search name, phone, email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search bookings" />
          {shown.length === 0 ? (
            <div className="admin-empty">
              <p>{tab === "requests" ? "No new requests right now." : "Nothing here."}</p>
            </div>
          ) : (
            <ul className="admin-bookings">
              {shown.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/bookings/${r.id}`} className={`admin-booking st-${r.status}`}>
                    <div className="bk-when">
                      {r.appointment ? (
                        <>
                          <b>{prettyDay(r.appointment.date)}</b>
                          <span>{prettyTime(r.appointment.start)}</span>
                        </>
                      ) : r.picks.length ? (
                        <>
                          <span className="admin-kicker">Wants</span>
                          <b>{prettyDay(r.picks[0])}</b>
                          {r.picks.length > 1 && <span>+{r.picks.length - 1} more</span>}
                        </>
                      ) : (
                        <span>No date</span>
                      )}
                    </div>
                    <div className="bk-who">
                      <b>{r.name}</b>
                      <span>{r.summary || (r.source === "manual" ? "Added by you" : "")}</span>
                    </div>
                    <div className="tags">
                      <span className={`admin-pill b-${r.status}`}>{STATUS_LABEL[r.status]}</span>
                      {r.status === "accepted" && !r.depositPaid && <span className="admin-pill warnpill">Deposit due</span>}
                      {r.gcalError && <span className="admin-pill warnpill">Calendar issue</span>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function GoogleStatus({ google }: { google: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  if (!google)
    return (
      <p className="admin-note">
        <b>Google Calendar:</b> not connected yet. Once the Google Cloud keys are added, accepted bookings will show up on your calendar and your busy
        days will grey out on the booking form.
      </p>
    );
  return (
    <p className={`admin-note${msg && !msg.ok ? " warn" : ""}`}>
      <b>Google Calendar:</b> {msg ? msg.message : "connected."}{" "}
      <button type="button" className="admin-linkbtn" disabled={pending} onClick={() => start(async () => setMsg(await checkGoogle()))}>
        {pending ? "Checking…" : "Test connection"}
      </button>
    </p>
  );
}

function ManualBooking({ defaults, onDone }: { defaults: { start: string; mins: number }; onDone: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="panel admin-manual"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const r = await createManualBooking(fd);
          if (r.ok && r.id) {
            onDone();
            router.push(`/admin/bookings/${r.id}`);
          } else if (!r.ok) toast.show(r.error, true);
        });
      }}
    >
      <h3>Add a booking yourself</h3>
      <p className="admin-sub">For bookings that came in by phone, DM or walk-in. Leave the date blank to save it as a request.</p>
      <div className="row">
        <div className="field"><label htmlFor="m-first" className="req">First name</label><input id="m-first" name="firstName" required /></div>
        <div className="field"><label htmlFor="m-last">Last name</label><input id="m-last" name="lastName" /></div>
      </div>
      <div className="row">
        <div className="field"><label htmlFor="m-phone">Phone</label><input id="m-phone" name="phone" type="tel" /></div>
        <div className="field"><label htmlFor="m-email">Email</label><input id="m-email" name="email" type="email" /></div>
      </div>
      <div className="row-3">
        <div className="field"><label htmlFor="m-date">Date</label><input id="m-date" name="date" type="date" /></div>
        <div className="field"><label htmlFor="m-start">Start</label><input id="m-start" name="start" type="time" defaultValue={defaults.start} step={900} /></div>
        <div className="field">
          <label htmlFor="m-len">Length</label>
          <select id="m-len" name="durationMins" defaultValue={defaults.mins}>
            {DURATIONS.map((m) => <option key={m} value={m}>{durLabel(m)}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label htmlFor="m-place">Placement / piece</label><input id="m-place" name="placement" placeholder="Forearm, biomech sleeve session 2" /></div>
      <div className="field"><label htmlFor="m-desc">Details</label><textarea id="m-desc" name="description" /></div>
      <div className="row">
        <div className="field"><label htmlFor="m-dep">Deposit amount</label><input id="m-dep" name="depositAmount" placeholder="$100" /></div>
        <label className="check admin-checkrow"><input type="checkbox" name="depositPaid" /> <span>Deposit paid</span></label>
      </div>
      <div className="field"><label htmlFor="m-notes">Private notes</label><textarea id="m-notes" name="notes" /></div>
      <div className="admin-formfoot">
        <button className="btn" type="submit" disabled={pending}><span>{pending ? "Saving…" : "Save booking"}</span></button>
        <button className="admin-btn ghost" type="button" onClick={onDone}>Cancel</button>
      </div>
      {toast.node}
    </form>
  );
}

export const DURATIONS = [30, 60, 90, 120, 150, 180, 240, 300, 360, 420, 480];
export const durLabel = (m: number) => (m < 60 ? `${m} min` : `${m / 60} hr${m === 60 ? "" : "s"}`.replace(".5 hrs", "½ hrs"));

function MonthCalendar({ rows, today }: { rows: BookingRow[]; today: string }) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const byDay = useMemo(() => {
    const m = new Map<string, { booked: BookingRow[]; wanted: BookingRow[] }>();
    const at = (d: string) => m.get(d) ?? (m.set(d, { booked: [], wanted: [] }), m.get(d)!);
    for (const r of rows) {
      if ((r.status === "accepted" || r.status === "done") && r.appointment) at(r.appointment.date).booked.push(r);
      else if (r.status === "new") for (const p of r.picks) at(p).wanted.push(r);
    }
    for (const v of m.values()) v.booked.sort((a, b) => a.appointment!.start.localeCompare(b.appointment!.start));
    return m;
  }, [rows]);

  const first = cursor;
  const startPad = first.getDay();
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array.from({ length: startPad }, () => null),
    ...Array.from({ length: daysIn }, (_, i) => isoOf(new Date(first.getFullYear(), first.getMonth(), i + 1))),
  ];
  while (cells.length % 7) cells.push(null);

  return (
    <div className="panel admin-cal">
      <div className="admin-cal-head">
        <button type="button" className="admin-btn ghost" onClick={() => setCursor(new Date(first.getFullYear(), first.getMonth() - 1, 1))} aria-label="Previous month">←</button>
        <h3>{first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h3>
        <button type="button" className="admin-btn ghost" onClick={() => setCursor(new Date(first.getFullYear(), first.getMonth() + 1, 1))} aria-label="Next month">→</button>
      </div>
      <div className="admin-cal-grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="dow">{d}</div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} className="cell empty" />;
          const info = byDay.get(d);
          return (
            <div key={d} className={`cell${d === today ? " today" : ""}${d < today ? " past" : ""}`}>
              <span className="num">{Number(d.slice(8))}</span>
              {info?.booked.map((r) => (
                <Link key={r.id} href={`/admin/bookings/${r.id}`} className={`chip ${r.status}`}>
                  {prettyTime(r.appointment!.start)} {r.name.split(" ")[0]}
                </Link>
              ))}
              {info && info.wanted.length > 0 && (
                <Link href={`/admin/bookings/${info.wanted[0].id}`} className="chip wanted" title={info.wanted.map((r) => r.name).join(", ")}>
                  {info.wanted.length} request{info.wanted.length > 1 ? "s" : ""}
                </Link>
              )}
            </div>
          );
        })}
      </div>
      <p className="admin-sub admin-cal-key">
        <span className="chip accepted">Booked</span> <span className="chip done">Done</span> <span className="chip wanted">Requested day</span>
      </p>
    </div>
  );
}
