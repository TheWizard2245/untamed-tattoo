"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { prepareUpload } from "@/lib/images";

/** A small "Saved" / error message that fades out on its own. */
export function useToast() {
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), bad ? 7000 : 2500);
  }, []);
  const node = toast ? (
    <div className={`admin-toast${toast.bad ? " bad" : ""}`} role={toast.bad ? "alert" : "status"}>
      {toast.text}
    </div>
  ) : null;
  return { show, node };
}

/** Phone photos are 3–12 MB; shrink in the browser before uploading. */
export async function shrink(file: File, maxEdge: number): Promise<Blob> {
  if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name)) throw new Error(`${file.name} isn't a photo.`);
  try {
    const item = await prepareUpload(file, maxEdge);
    URL.revokeObjectURL(item.url);
    return item.blob;
  } catch {
    throw new Error(`Couldn't read ${file.name}. If it's an iPhone HEIC photo, export it as JPEG first (or upload from Safari).`);
  }
}

/** Pick one photo, show a preview, hand back a shrunken JPEG. */
export function ImageInput({
  label,
  hint,
  currentUrl,
  maxEdge = 1600,
  onChange,
  allowClear,
  aspect,
}: {
  label: string;
  hint?: string;
  currentUrl?: string;
  maxEdge?: number;
  onChange: (blob: Blob | null, cleared: boolean, previewUrl: string) => void;
  allowClear?: boolean;
  aspect?: string;
}) {
  const [preview, setPreview] = useState(currentUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setPreview(currentUrl ?? ""), [currentUrl]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setErr("");
    setBusy(true);
    try {
      const blob = await shrink(file, maxEdge);
      const url = URL.createObjectURL(blob);
      setPreview(url);
      onChange(blob, false, url);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't read that photo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="field">
      <span className="label">{label}</span>
      {hint && <span className="hint">{hint}</span>}
      <div className="admin-imgpick">
        <div className="admin-imgpick-preview" style={aspect ? { aspectRatio: aspect } : undefined}>
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" />
          ) : (
            <span>No image</span>
          )}
        </div>
        <div className="admin-imgpick-actions">
          <button type="button" className="admin-btn" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? "Preparing…" : preview ? "Change photo" : "Choose photo"}
          </button>
          {allowClear && preview && (
            <button
              type="button"
              className="admin-btn ghost"
              onClick={() => {
                setPreview("");
                onChange(null, true, "");
              }}
            >
              Remove
            </button>
          )}
          <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
        </div>
      </div>
      {err && <p className="admin-error">{err}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`admin-switch${checked ? " on" : ""}`}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <span className="knob" />
      <span className="txt">{checked ? "ON" : "OFF"}</span>
    </button>
  );
}
