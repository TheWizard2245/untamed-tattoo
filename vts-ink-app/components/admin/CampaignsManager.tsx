"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { deleteCampaign, duplicateCampaign, saveCampaign, setCampaignActive, type Result } from "@/app/admin/actions";
import { SaleCard } from "@/components/SalePopup";
import { campaignStatus, type Campaign, type CampaignStatus } from "@/lib/content-types";
import { ImageInput, Switch, useToast } from "./shared";

const blank: Campaign = {
  id: "",
  name: "",
  offer: "",
  headline: "",
  message: "",
  imageUrl: "",
  ctaLabel: "Book now",
  ctaHref: "/book",
  startsOn: "",
  endsOn: "",
  active: false,
  frequency: "session",
  delaySeconds: 2,
  updatedAt: "",
};

const statusText: Record<CampaignStatus, string> = { live: "Live now", scheduled: "Scheduled", ended: "Ended", off: "Off" };

function fmt(d: string) {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default function CampaignsManager({ campaigns }: { campaigns: Campaign[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [pending, start] = useTransition();
  // Status depends on today's date in the owner's time zone, so work it out in the browser.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const run = (fn: () => Promise<Result>, done: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.show(done);
        router.refresh();
      } else toast.show(r.error, true);
    });

  const liveCount = now ? campaigns.filter((c) => campaignStatus(c, now) === "live").length : 0;

  if (editing)
    return (
      <>
        <CampaignEditor
          initial={editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            toast.show("Sale saved");
            router.refresh();
          }}
          onError={(e) => toast.show(e, true)}
        />
        {toast.node}
      </>
    );

  return (
    <div className="admin-section">
      <div className="admin-section-head">
        <div>
          <h2>Sales pop-ups</h2>
          <p className="admin-sub">
            Turn a sale on and it pops up for visitors on every page. If more than one is live, the newest one at the top shows first.
          </p>
        </div>
        <button className="btn" type="button" onClick={() => setEditing({ ...blank })}>
          <span>+ New sale</span>
        </button>
      </div>

      {liveCount > 1 && <p className="admin-note">{liveCount} sales are live. Visitors see the top one first.</p>}

      {campaigns.length === 0 ? (
        <div className="admin-empty">
          <p>No sales yet.</p>
          <p className="admin-sub">Create one, preview it, and switch it on when you&apos;re ready.</p>
        </div>
      ) : (
        <ul className="admin-campaigns">
          {campaigns.map((c) => {
            const st = now ? campaignStatus(c, now) : c.active ? "live" : "off";
            return (
              <li key={c.id} className={`admin-campaign st-${st}`}>
                <div className="admin-campaign-thumb">
                  {c.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.imageUrl} alt="" />
                  ) : (
                    <span>{c.offer || "SALE"}</span>
                  )}
                </div>
                <div className="admin-campaign-info">
                  <span className={`admin-pill ${st}`}>{statusText[st]}</span>
                  <h3>{c.name}</h3>
                  <p className="admin-sub">
                    {c.startsOn || c.endsOn
                      ? `${c.startsOn ? fmt(c.startsOn) : "Now"} → ${c.endsOn ? fmt(c.endsOn) : "until switched off"}`
                      : "No dates. Runs while switched on."}
                  </p>
                </div>
                <div className="admin-campaign-actions">
                  <Switch
                    checked={c.active}
                    label={`${c.name} on or off`}
                    disabled={pending}
                    onChange={(v) => run(() => setCampaignActive(c.id, v), v ? "Sale switched on" : "Sale switched off")}
                  />
                  <button className="admin-btn" type="button" onClick={() => setEditing(c)}>Edit</button>
                  <button className="admin-btn ghost" type="button" disabled={pending} onClick={() => run(() => duplicateCampaign(c.id), "Copy made (switched off)")}>
                    Duplicate
                  </button>
                  <button
                    className="admin-btn danger"
                    type="button"
                    disabled={pending}
                    onClick={() => confirm(`Delete "${c.name}"? This can't be undone.`) && run(() => deleteCampaign(c.id), "Sale deleted")}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {toast.node}
    </div>
  );
}

function CampaignEditor({
  initial,
  onCancel,
  onSaved,
  onError,
}: {
  initial: Campaign;
  onCancel: () => void;
  onSaved: () => void;
  onError: (e: string) => void;
}) {
  const [c, setC] = useState<Campaign>(initial);
  const [image, setImage] = useState<{ blob: Blob | null; cleared: boolean }>({ blob: null, cleared: false });
  const [preview, setPreview] = useState(initial.imageUrl);
  const [saving, start] = useTransition();
  const set = <K extends keyof Campaign>(k: K, v: Campaign[K]) => setC((p) => ({ ...p, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    for (const k of ["id", "name", "offer", "headline", "message", "ctaLabel", "ctaHref", "startsOn", "endsOn", "frequency"] as const) fd.set(k, String(c[k]));
    fd.set("delaySeconds", String(c.delaySeconds));
    if (c.active) fd.set("active", "on");
    if (image.blob) fd.set("image", image.blob, "sale.jpg");
    if (image.cleared) fd.set("clearImage", "1");
    start(async () => {
      const r = await saveCampaign(fd);
      if (r.ok) onSaved();
      else onError(r.error);
    });
  }

  return (
    <form className="admin-section" onSubmit={submit}>
      <div className="admin-section-head">
        <div>
          <h2>{initial.id ? "Edit sale" : "New sale"}</h2>
          <p className="admin-sub">The preview on the right updates as you type.</p>
        </div>
        <button type="button" className="admin-btn ghost" onClick={onCancel}>← Back to all sales</button>
      </div>

      <div className="admin-editor">
        <div className="panel">
          <div className="field">
            <label htmlFor="c-name">Name (only you see this)</label>
            <input id="c-name" value={c.name} onChange={(e) => set("name", e.target.value)} placeholder="Black Friday flash" maxLength={80} />
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="c-offer">Offer badge</label>
              <input id="c-offer" value={c.offer} onChange={(e) => set("offer", e.target.value)} placeholder="20% OFF" maxLength={40} />
            </div>
            <div className="field">
              <label htmlFor="c-head" className="req">Headline</label>
              <input id="c-head" value={c.headline} onChange={(e) => set("headline", e.target.value)} placeholder="Flash day this Saturday" maxLength={120} required />
            </div>
          </div>
          <div className="field">
            <label htmlFor="c-msg">Message</label>
            <textarea id="c-msg" value={c.message} onChange={(e) => set("message", e.target.value)} maxLength={600}
              placeholder="Walk-ins welcome 11–6. All flash on the wall is 20% off, first come first served." />
          </div>

          <ImageInput
            label="Picture (optional)"
            hint="A flash sheet or promo graphic works great."
            currentUrl={initial.imageUrl}
            allowClear
            onChange={(blob, cleared, url) => {
              setImage({ blob, cleared });
              setPreview(url);
            }}
          />

          <div className="row">
            <div className="field">
              <label htmlFor="c-cta">Button text</label>
              <input id="c-cta" value={c.ctaLabel} onChange={(e) => set("ctaLabel", e.target.value)} maxLength={40} />
            </div>
            <div className="field">
              <label htmlFor="c-href">Button goes to</label>
              <select
                id="c-href"
                value={["/book", "/portfolio", "/"].includes(c.ctaHref) ? c.ctaHref : "custom"}
                onChange={(e) => set("ctaHref", e.target.value === "custom" ? "https://" : e.target.value)}
              >
                <option value="/book">Booking page</option>
                <option value="/portfolio">Portfolio</option>
                <option value="/">Home page</option>
                <option value="custom">Another link…</option>
              </select>
              {!["/book", "/portfolio", "/"].includes(c.ctaHref) && (
                <input style={{ marginTop: 8 }} aria-label="Custom link" value={c.ctaHref} onChange={(e) => set("ctaHref", e.target.value)} placeholder="https://instagram.com/…" />
              )}
            </div>
          </div>

          <div className="row">
            <div className="field">
              <label htmlFor="c-start">Starts</label>
              <input id="c-start" type="date" value={c.startsOn} onChange={(e) => set("startsOn", e.target.value)} />
              <span className="hint">Leave blank to start as soon as it&apos;s on.</span>
            </div>
            <div className="field">
              <label htmlFor="c-end">Ends (last day)</label>
              <input id="c-end" type="date" value={c.endsOn} min={c.startsOn || undefined} onChange={(e) => set("endsOn", e.target.value)} />
              <span className="hint">Leave blank to run until you switch it off.</span>
            </div>
          </div>

          <div className="row">
            <div className="field">
              <label htmlFor="c-freq">How often visitors see it</label>
              <select id="c-freq" value={c.frequency} onChange={(e) => set("frequency", e.target.value as Campaign["frequency"])}>
                <option value="once">Once (until you edit the sale)</option>
                <option value="session">Once per visit</option>
                <option value="always">Every page they open</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="c-delay">Wait before showing</label>
              <select id="c-delay" value={c.delaySeconds} onChange={(e) => set("delaySeconds", Number(e.target.value))}>
                {[0, 1, 2, 3, 5, 8, 10, 15].map((s) => (
                  <option key={s} value={s}>{s === 0 ? "Right away" : `${s} seconds`}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="admin-onrow">
            <Switch checked={c.active} onChange={(v) => set("active", v)} label="Sale on or off" />
            <span>{c.active ? "This sale will be switched on when you save." : "Saved as off. Switch it on any time."}</span>
          </div>

          <div className="admin-formfoot">
            <button className="btn" type="submit" disabled={saving}>
              <span>{saving ? "Saving…" : "Save sale"}</span>
            </button>
            <button type="button" className="admin-btn ghost" onClick={onCancel} disabled={saving}>Cancel</button>
          </div>
        </div>

        <aside className="admin-preview" aria-label="Preview">
          <p className="admin-kicker">Preview</p>
          <div className="admin-preview-stage">
            <SaleCard c={{ ...c, imageUrl: preview }} preview />
          </div>
        </aside>
      </div>
    </form>
  );
}
