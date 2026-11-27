import Link from "next/link";
import { notFound } from "next/navigation";
import BookingControls from "@/components/admin/BookingControls";
import { summarize } from "@/lib/booking";
import { getBooking, type StoredFile } from "@/lib/bookings-store";
import { site } from "@/lib/config";
import { longDate } from "@/lib/dates";
import { gcalConfigured } from "@/lib/gcal";

const fileUrl = (f: StoredFile) => `/admin/files?path=${encodeURIComponent(f.path)}`;

function Files({ title, files }: { title: string; files: StoredFile[] }) {
  if (!files.length) return null;
  return (
    <div className="admin-files">
      <h3>{title}</h3>
      <div className="admin-files-grid">
        {files.map((f) =>
          f.type === "application/pdf" || f.path.endsWith(".pdf") ? (
            <a key={f.path} href={fileUrl(f)} target="_blank" rel="noopener" className="admin-file-pdf">PDF: {f.name}</a>
          ) : (
            <a key={f.path} href={fileUrl(f)} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileUrl(f)} alt={f.name} loading="lazy" />
            </a>
          ),
        )}
      </div>
    </div>
  );
}

export default async function BookingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await getBooking(id);
  if (!b) notFound();
  const a = b.answers;
  const name = `${a.firstName} ${a.lastName}`.trim() || "Client";
  const sections =
    b.source === "website"
      ? summarize(a, {
          areaFiles: b.files.area.map((f) => f.name),
          refFiles: b.files.refs.map((f) => f.name),
          signedOn: longDate(new Date(b.createdAt)),
        })
      : [];
  const digits = a.phone.replace(/[^\d+]/g, "");

  return (
    <div className="admin-section">
      <div className="admin-section-head">
        <div>
          <Link href="/admin/bookings" className="admin-back">← All bookings</Link>
          <h2>{name}</h2>
          <p className="admin-sub">
            {b.source === "manual" ? "Added by you" : "Requested on the website"} ·{" "}
            {new Date(b.createdAt).toLocaleString("en-US", { timeZone: site.timeZone, dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        <div className="admin-contact">
          {digits && <a className="admin-btn" href={`sms:${digits}`}>Text</a>}
          {digits && <a className="admin-btn" href={`tel:${digits}`}>Call</a>}
          {a.email && <a className="admin-btn" href={`mailto:${a.email}?subject=${encodeURIComponent("Your VTS INK booking")}`}>Email</a>}
        </div>
      </div>

      <div className="admin-detail">
        <BookingControls
          id={b.id}
          status={b.status}
          appointment={b.appointment}
          deposit={b.deposit}
          notes={b.notes}
          picks={a.picks}
          timeOfDay={a.timeOfDay}
          google={gcalConfigured()}
          gcalLinked={Boolean(b.gcalEventId)}
          gcalError={b.gcalError}
          defaults={{ start: site.defaultStartTime, mins: site.defaultSessionMins }}
        />

        <div className="panel admin-answers">
          {b.source === "manual" ? (
            <dl>
              {[
                ["Phone", a.phone],
                ["Email", a.email],
                ["Placement", a.placement],
                ["Details", a.description],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                ))}
            </dl>
          ) : (
            sections.map((s) => (
              <section key={s.title}>
                <h3>{s.title}</h3>
                <dl>
                  {s.items.map((it) => (
                    <div key={it.label}><dt>{it.label}</dt><dd>{it.value}</dd></div>
                  ))}
                </dl>
              </section>
            ))
          )}
          <Files title="Photos of the area" files={b.files.area} />
          <Files title="Reference images" files={b.files.refs} />
          {b.files.signature && <Files title="Signature" files={[b.files.signature]} />}
        </div>
      </div>
    </div>
  );
}
