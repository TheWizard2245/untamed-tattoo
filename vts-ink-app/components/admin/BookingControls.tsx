"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteBooking, retryGoogle, updateBooking, type BookingPatch } from "@/app/admin/bookings-actions";
import { DURATIONS, durLabel, prettyDay, STATUS_LABEL } from "./BookingsBoard";
import { useToast } from "./shared";

type Status = "new" | "accepted" | "declined" | "done" | "cancelled";
type Appt = { date: string; start: string; durationMins: number };

export default function BookingControls(props: {
  id: string;
  status: Status;
  appointment: Appt | null;
  deposit: { paid: boolean; amount: string };
  notes: string;
  picks: string[];
  timeOfDay: string;
  google: boolean;
  gcalLinked: boolean;
  gcalError: string;
  defaults: { start: string; mins: number };
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [appt, setAppt] = useState<Appt>(
    props.appointment ?? { date: props.picks[0] ?? "", start: props.defaults.start, durationMins: props.defaults.mins },
  );
  const [deposit, setDeposit] = useState(props.deposit);
  const [notes, setNotes] = useState(props.notes);

  const apptChanged =
    !props.appointment ||
    props.appointment.date !== appt.date ||
    props.appointment.start !== appt.start ||
    props.appointment.durationMins !== appt.durationMins;

  function save(patch: BookingPatch, done: string) {
    start(async () => {
      const r = await updateBooking(props.id, patch);
      if (!r.ok) return toast.show(r.error, true);
      if (r.gcalError) toast.show(`Saved, but Google Calendar wasn't updated: ${r.gcalError}`, true);
      else toast.show(done);
      router.refresh();
    });
  }

  const s = props.status;
  const gcalNote = props.google ? " and added to Google Calendar" : "";

  return (
    <div className="panel admin-controls">
      <div className="admin-controls-status">
        <span className={`admin-pill b-${s}`}>{STATUS_LABEL[s]}</span>
        {props.google && (s === "accepted" || s === "done") && (
          <span className={`admin-pill ${props.gcalLinked && !props.gcalError ? "live" : "warnpill"}`}>
            {props.gcalLinked && !props.gcalError ? "On Google Calendar" : "Not on Google Calendar"}
          </span>
        )}
      </div>

      {props.gcalError && (
        <p className="admin-note warn">
          Google Calendar: {props.gcalError}{" "}
          <button
            type="button"
            className="admin-linkbtn"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await retryGoogle(props.id);
                if (r.ok) toast.show("Google Calendar updated");
                else toast.show(r.error, true);
                router.refresh();
              })
            }
          >
            Try again
          </button>
        </p>
      )}

      {props.picks.length > 0 && (
        <div className="admin-picks">
          <span className="label">Client&apos;s picks{props.timeOfDay ? ` · ${props.timeOfDay}` : ""}</span>
          <div>
            {props.picks.map((p, i) => (
              <button key={p} type="button" className={`admin-pick${appt.date === p ? " on" : ""}`} onClick={() => setAppt({ ...appt, date: p })}>
                <small>{["1st", "2nd", "3rd"][i]}</small> {prettyDay(p)}
              </button>
            ))}
          </div>
        </div>
      )}

      <h3>Appointment</h3>
      <div className="row-3">
        <div className="field">
          <label htmlFor="a-date">Date</label>
          <input id="a-date" type="date" value={appt.date} onChange={(e) => setAppt({ ...appt, date: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="a-start">Start</label>
          <input id="a-start" type="time" step={900} value={appt.start} onChange={(e) => setAppt({ ...appt, start: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="a-len">Length</label>
          <select id="a-len" value={appt.durationMins} onChange={(e) => setAppt({ ...appt, durationMins: Number(e.target.value) })}>
            {DURATIONS.map((m) => <option key={m} value={m}>{durLabel(m)}</option>)}
          </select>
        </div>
      </div>

      <div className="admin-actions">
        {(s === "new" || s === "declined" || s === "cancelled") && (
          <button className="btn" type="button" disabled={pending || !appt.date} onClick={() => save({ status: "accepted", appointment: appt }, `Booked${gcalNote}`)}>
            <span>{pending ? "Saving…" : "Accept & book"}</span>
          </button>
        )}
        {(s === "accepted" || s === "done") && apptChanged && (
          <button className="btn" type="button" disabled={pending || !appt.date} onClick={() => save({ appointment: appt }, props.google ? "Time changed and Google Calendar updated" : "Time changed")}>
            <span>{pending ? "Saving…" : "Save new time"}</span>
          </button>
        )}
        {s === "accepted" && (
          <button className="admin-btn" type="button" disabled={pending} onClick={() => save({ status: "done" }, "Marked as done")}>Mark done</button>
        )}
        {s === "new" && (
          <button className="admin-btn danger" type="button" disabled={pending} onClick={() => save({ status: "declined" }, "Request declined")}>Decline</button>
        )}
        {s === "accepted" && (
          <button
            className="admin-btn danger"
            type="button"
            disabled={pending}
            onClick={() => confirm("Cancel this appointment?" + (props.google ? " It will be removed from Google Calendar." : "")) && save({ status: "cancelled" }, "Appointment cancelled")}
          >
            Cancel appointment
          </button>
        )}
        {s === "done" && (
          <button className="admin-btn ghost" type="button" disabled={pending} onClick={() => save({ status: "accepted" }, "Moved back to booked")}>Undo done</button>
        )}
      </div>
      <p className="admin-sub">
        Accepting doesn&apos;t message the client. Use the Text, Call or Email buttons above to confirm the date and deposit with them.
      </p>

      <h3>Deposit</h3>
      <div className="row">
        <div className="field">
          <label htmlFor="d-amt">Amount</label>
          <input id="d-amt" value={deposit.amount} placeholder="$100" onChange={(e) => setDeposit({ ...deposit, amount: e.target.value })} />
        </div>
        <label className="check admin-checkrow">
          <input type="checkbox" checked={deposit.paid} onChange={(e) => setDeposit({ ...deposit, paid: e.target.checked })} />
          <span>Deposit paid</span>
        </label>
      </div>

      <div className="field">
        <label htmlFor="notes">Private notes</label>
        <textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Only you can see these." />
      </div>
      <div className="admin-formfoot">
        <button
          className="admin-btn"
          type="button"
          disabled={pending || (notes === props.notes && deposit.paid === props.deposit.paid && deposit.amount === props.deposit.amount)}
          onClick={() => save({ deposit, notes }, "Saved")}
        >
          Save deposit &amp; notes
        </button>
        <button
          className="admin-btn danger ghost"
          type="button"
          disabled={pending}
          onClick={() =>
            confirm("Delete this booking and its photos and waiver for good? This can't be undone.") &&
            start(async () => {
              const r = await deleteBooking(props.id);
              if (r.ok) router.push("/admin/bookings");
              else toast.show(r.error, true);
            })
          }
        >
          Delete booking
        </button>
      </div>
      {toast.node}
    </div>
  );
}
