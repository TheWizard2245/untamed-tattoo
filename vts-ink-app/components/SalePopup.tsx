"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { inWindow, type PublicCampaign } from "@/lib/content-types";

type CardProps = {
  c: Pick<PublicCampaign, "offer" | "headline" | "message" | "imageUrl" | "ctaLabel" | "ctaHref">;
  onClose?: () => void;
  preview?: boolean;
};

/** The pop-up card itself. Also used for the live preview in the dashboard. */
export function SaleCard({ c, onClose, preview }: CardProps) {
  const isExternal = /^https?:\/\//.test(c.ctaHref);
  return (
    <div className="sale-card" role={preview ? undefined : "document"}>
      {onClose && (
        <button type="button" className="sale-close" aria-label="Close" onClick={onClose}>
          &times;
        </button>
      )}
      {c.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="sale-img" src={c.imageUrl} alt="" />
      )}
      <div className="sale-body">
        {c.offer && <div className="sale-offer">{c.offer}</div>}
        <h2 id="sale-title" className="sale-headline">{c.headline || "Your headline"}</h2>
        {c.message && <p className="sale-msg">{c.message}</p>}
        {c.ctaLabel &&
          (preview ? (
            <span className="btn sale-cta"><span>{c.ctaLabel}</span></span>
          ) : isExternal ? (
            <a className="btn sale-cta" href={c.ctaHref} target="_blank" rel="noopener" onClick={onClose}>
              <span>{c.ctaLabel}</span>
            </a>
          ) : (
            <Link className="btn sale-cta" href={c.ctaHref} onClick={onClose}>
              <span>{c.ctaLabel}</span>
            </Link>
          ))}
      </div>
    </div>
  );
}

const seenKey = (c: PublicCampaign) => `vts-sale:${c.id}:${c.updatedAt}`;

function alreadySeen(c: PublicCampaign) {
  try {
    if (c.frequency === "once") return localStorage.getItem(seenKey(c)) === "1";
    if (c.frequency === "session") return sessionStorage.getItem(seenKey(c)) === "1";
  } catch {
    /* storage blocked: just show it */
  }
  return false;
}

function markSeen(c: PublicCampaign) {
  try {
    if (c.frequency === "once") localStorage.setItem(seenKey(c), "1");
    if (c.frequency === "session") sessionStorage.setItem(seenKey(c), "1");
  } catch {
    /* ignore */
  }
}

/** Shows the first live sale (if any) as a pop-up on the public site. */
export default function SalePopup() {
  const path = usePathname();
  const [current, setCurrent] = useState<PublicCampaign | null>(null);
  const closeRef = useRef<HTMLDivElement>(null);
  const onAdmin = path.startsWith("/admin");

  useEffect(() => {
    if (onAdmin) return;
    let t: number | undefined;
    let cancelled = false;
    fetch("/api/sale")
      .then((r) => (r.ok ? r.json() : { campaigns: [] }))
      .then(({ campaigns }: { campaigns: PublicCampaign[] }) => {
        if (cancelled) return;
        const pick = campaigns.find((c) => inWindow(c) && !alreadySeen(c));
        if (!pick) return;
        t = window.setTimeout(() => {
          setCurrent(pick);
          markSeen(pick);
        }, Math.max(0, pick.delaySeconds) * 1000);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
    // Only decide once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!current) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCurrent(null);
    document.addEventListener("keydown", onKey);
    closeRef.current?.querySelector<HTMLButtonElement>(".sale-close")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [current]);

  if (!current || onAdmin) return null;
  return (
    <div
      ref={closeRef}
      className="sale-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-title"
      onClick={(e) => e.target === e.currentTarget && setCurrent(null)}
    >
      <SaleCard c={current} onClose={() => setCurrent(null)} />
    </div>
  );
}
