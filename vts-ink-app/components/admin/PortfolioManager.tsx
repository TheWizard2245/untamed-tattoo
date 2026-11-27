"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  addPortfolioImage,
  deletePortfolioItem,
  reorderPortfolio,
  replacePortfolioImage,
  updatePortfolioItem,
  type Result,
} from "@/app/admin/actions";
import type { PortfolioItem } from "@/lib/content-types";
import { shrink, useToast } from "./shared";

const FULL_EDGE = 2000;
const THUMB_EDGE = 700;

async function prepare(file: File) {
  const [full, thumb] = await Promise.all([shrink(file, FULL_EDGE), shrink(file, THUMB_EDGE)]);
  const fd = new FormData();
  fd.set("full", full, "full.jpg");
  fd.set("thumb", thumb, "thumb.jpg");
  return fd;
}

export default function PortfolioManager({ items }: { items: PortfolioItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const [list, setList] = useState(items);
  const [dirty, setDirty] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [pending, start] = useTransition();
  const [dragId, setDragId] = useState<string | null>(null);
  const [addAt, setAddAt] = useState<"start" | "end">("start");
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceId = useRef<string>("");

  // Pick up server changes unless the owner is mid-reorder.
  useEffect(() => {
    if (!dirty) setList(items);
  }, [items, dirty]);

  const run = (fn: () => Promise<Result>, done: string) =>
    start(async () => {
      const r = await fn();
      if (r.ok) {
        toast.show(done);
        router.refresh();
      } else toast.show(r.error, true);
    });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const arr = [...files];
    setProgress({ done: 0, total: arr.length });
    const failed: string[] = [];
    // Upload in the order picked; when adding to the top, go in reverse so the first one picked ends up first.
    const ordered = addAt === "start" ? [...arr].reverse() : arr;
    for (const [i, f] of ordered.entries()) {
      try {
        const fd = await prepare(f);
        fd.set("position", addAt);
        const r = await addPortfolioImage(fd);
        if (!r.ok) failed.push(`${f.name}: ${r.error}`);
      } catch (e) {
        failed.push(e instanceof Error ? e.message : f.name);
      }
      setProgress({ done: i + 1, total: arr.length });
    }
    setProgress(null);
    if (fileInput.current) fileInput.current.value = "";
    setDirty(false);
    router.refresh();
    if (failed.length) toast.show(`${arr.length - failed.length} added. Problems: ${failed.join(" · ")}`, true);
    else toast.show(`${arr.length} photo${arr.length > 1 ? "s" : ""} added`);
  }

  async function replace(files: FileList | null) {
    const f = files?.[0];
    if (!f || !replaceId.current) return;
    try {
      const fd = await prepare(f);
      fd.set("id", replaceId.current);
      run(() => replacePortfolioImage(fd), "Photo replaced");
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Couldn't read that photo.", true);
    } finally {
      if (replaceInput.current) replaceInput.current.value = "";
    }
  }

  function move(from: number, to: number) {
    if (to < 0 || to >= list.length || from === to) return;
    const next = [...list];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setList(next);
    setDirty(true);
  }

  const visible = list.filter((p) => !p.hidden).length;

  return (
    <div className="admin-section">
      <div className="admin-section-head">
        <div>
          <h2>Portfolio</h2>
          <p className="admin-sub">
            {visible} photo{visible === 1 ? "" : "s"} showing{list.length !== visible ? `, ${list.length - visible} hidden` : ""}. Drag to reorder (or use the arrows),
            then save the order.
          </p>
        </div>
        <div className="admin-upload">
          <select value={addAt} onChange={(e) => setAddAt(e.target.value as "start" | "end")} aria-label="Where new photos go">
            <option value="start">New photos go first</option>
            <option value="end">New photos go last</option>
          </select>
          <button className="btn" type="button" disabled={Boolean(progress) || pending} onClick={() => fileInput.current?.click()}>
            <span>{progress ? `Uploading ${progress.done}/${progress.total}…` : "+ Add photos"}</span>
          </button>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
          <input ref={replaceInput} type="file" accept="image/*" hidden onChange={(e) => replace(e.target.files)} />
        </div>
      </div>

      {dirty && (
        <div className="admin-savebar" role="status">
          <span>You changed the order.</span>
          <button
            className="btn"
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await reorderPortfolio(list.map((p) => p.id));
                if (r.ok) {
                  setDirty(false);
                  toast.show("Order saved");
                  router.refresh();
                } else toast.show(r.error, true);
              })
            }
          >
            <span>{pending ? "Saving…" : "Save order"}</span>
          </button>
          <button className="admin-btn ghost" type="button" onClick={() => { setList(items); setDirty(false); }}>
            Undo
          </button>
        </div>
      )}

      {list.length === 0 ? (
        <div className="admin-empty"><p>No photos yet. Add some!</p></div>
      ) : (
        <ul className="admin-portfolio">
          {list.map((p, i) => (
            <li
              key={p.id}
              className={`${p.hidden ? "is-hidden" : ""}${dragId === p.id ? " dragging" : ""}`}
              draggable
              onDragStart={(e) => {
                setDragId(p.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!dragId || dragId === p.id) return;
                move(list.findIndex((x) => x.id === dragId), i);
              }}
              onDragEnd={() => setDragId(null)}
            >
              <div className="admin-portfolio-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumbUrl} alt={p.alt || `Piece ${i + 1}`} loading="lazy" draggable={false} />
                <span className="pos">{i + 1}</span>
                {p.hidden && <span className="hiddentag">Hidden</span>}
              </div>
              <AltInput item={p} onSave={(alt) => run(() => updatePortfolioItem(p.id, { alt }), "Caption saved")} />
              <div className="admin-portfolio-actions">
                <button type="button" className="icon" aria-label="Move earlier" disabled={i === 0} onClick={() => move(i, i - 1)}>←</button>
                <button type="button" className="icon" aria-label="Move later" disabled={i === list.length - 1} onClick={() => move(i, i + 1)}>→</button>
                <button
                  type="button"
                  disabled={pending || dirty}
                  onClick={() => run(() => updatePortfolioItem(p.id, { hidden: !p.hidden }), p.hidden ? "Showing on site" : "Hidden from site")}
                >
                  {p.hidden ? "Show" : "Hide"}
                </button>
                <button
                  type="button"
                  disabled={pending || dirty}
                  onClick={() => {
                    replaceId.current = p.id;
                    replaceInput.current?.click();
                  }}
                >
                  Replace
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={pending || dirty}
                  onClick={() => confirm("Delete this photo from the portfolio?") && run(() => deletePortfolioItem(p.id), "Photo deleted")}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {toast.node}
    </div>
  );
}

function AltInput({ item, onSave }: { item: PortfolioItem; onSave: (alt: string) => void }) {
  const [v, setV] = useState(item.alt);
  useEffect(() => setV(item.alt), [item.alt]);
  return (
    <input
      className="admin-alt"
      value={v}
      placeholder="Caption (optional)"
      aria-label="Caption"
      maxLength={200}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== item.alt && onSave(v)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}
