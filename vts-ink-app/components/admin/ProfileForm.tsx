"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProfile } from "@/app/admin/actions";
import type { Profile } from "@/lib/content-types";
import { ImageInput, useToast } from "./shared";

export default function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const toast = useToast();
  const [p, setP] = useState(profile);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((x) => ({ ...x, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("name", p.name);
    fd.set("kicker", p.kicker);
    fd.set("label", p.label);
    fd.set("bio", p.bio);
    if (photo) fd.set("photo", photo, "profile.jpg");
    start(async () => {
      const r = await saveProfile(fd);
      if (r.ok) {
        toast.show("Profile saved. It's live on the home page.");
        setPhoto(null);
        router.refresh();
      } else toast.show(r.error, true);
    });
  }

  return (
    <form className="admin-section" onSubmit={submit}>
      <div className="admin-section-head">
        <div>
          <h2>Artist profile</h2>
          <p className="admin-sub">The photo and text in the &ldquo;Meet the artist&rdquo; section of the home page.</p>
        </div>
      </div>
      <div className="admin-editor">
        <div className="panel">
          <ImageInput
            label="Profile photo"
            hint="Portrait photos work best. It's cropped to 4:5 on the site."
            currentUrl={profile.photoUrl}
            maxEdge={1400}
            aspect="4 / 5"
            onChange={(blob) => setPhoto(blob)}
          />
          <div className="row">
            <div className="field">
              <label htmlFor="p-name" className="req">Name</label>
              <input id="p-name" value={p.name} onChange={(e) => set("name", e.target.value)} maxLength={40} required />
            </div>
            <div className="field">
              <label htmlFor="p-label">Photo tag</label>
              <input id="p-label" value={p.label} onChange={(e) => set("label", e.target.value)} maxLength={30} placeholder="ARTIST // 01" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="p-kicker">Tagline</label>
            <input id="p-kicker" value={p.kicker} onChange={(e) => set("kicker", e.target.value)} maxLength={80} />
          </div>
          <div className="field">
            <label htmlFor="p-bio">About</label>
            <span className="hint">Leave a blank line between paragraphs.</span>
            <textarea id="p-bio" value={p.bio} onChange={(e) => set("bio", e.target.value)} maxLength={1200} rows={6} />
          </div>
          <div className="admin-formfoot">
            <button className="btn" type="submit" disabled={pending}>
              <span>{pending ? "Saving…" : "Save profile"}</span>
            </button>
          </div>
        </div>
      </div>
      {toast.node}
    </form>
  );
}
