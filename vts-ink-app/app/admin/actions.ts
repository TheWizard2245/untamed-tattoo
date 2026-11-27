"use server";

import { redirect } from "next/navigation";
import { endSession, passwordMatches, requireAdmin, startSession } from "@/lib/auth";
import { readContentFresh, removeImage, saveImage, updateContent, usingBlob } from "@/lib/content";
import type { Campaign, Frequency, PortfolioItem } from "@/lib/content-types";

export type Result = { ok: true } | { ok: false; error: string };

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const str = (v: FormDataEntryValue | null, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isDate = (s: string) => s === "" || /^\d{4}-\d{2}-\d{2}$/.test(s);
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function imageFrom(form: FormData, key: string): Blob | null {
  const f = form.get(key);
  if (!(f instanceof Blob) || f.size === 0) return null;
  if (!f.type.startsWith("image/")) throw new Error("That file isn't an image.");
  if (f.size > MAX_IMAGE_BYTES) throw new Error("That image is too big (4 MB max).");
  return f;
}

function storageCheck(): Result | null {
  if (process.env.VERCEL && !usingBlob())
    return { ok: false, error: "Storage isn't connected yet. In Vercel, open Storage → Create → Blob and connect it to this project, then redeploy." };
  return null;
}

async function guard<T extends Result>(fn: () => Promise<T>): Promise<Result> {
  await requireAdmin();
  const s = storageCheck();
  if (s) return s;
  try {
    return await fn();
  } catch (e) {
    console.error("[admin]", e);
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong. Try again." };
  }
}

// ---------- Login ----------

export async function login(_prev: { error: string } | null, form: FormData) {
  if (!passwordMatches(str(form.get("password"), 200))) {
    await new Promise((r) => setTimeout(r, 800));
    return { error: "Wrong password." };
  }
  await startSession();
  redirect("/admin/bookings");
}

export async function logout() {
  await endSession();
  redirect("/admin/login");
}

// ---------- Sales pop-ups ----------

export async function saveCampaign(form: FormData): Promise<Result> {
  return guard(async () => {
    const id = str(form.get("id"), 40) || newId();
    const startsOn = str(form.get("startsOn"), 10);
    const endsOn = str(form.get("endsOn"), 10);
    if (!isDate(startsOn) || !isDate(endsOn)) return { ok: false, error: "Dates look wrong." };
    if (startsOn && endsOn && endsOn < startsOn) return { ok: false, error: "The end date is before the start date." };
    const headline = str(form.get("headline"), 120);
    if (!headline) return { ok: false, error: "Give the sale a headline." };
    const freq = str(form.get("frequency"), 10) as Frequency;
    const ctaHref = str(form.get("ctaHref"), 300) || "/book";
    if (!/^(\/|https?:\/\/)/.test(ctaHref)) return { ok: false, error: "The button link must start with / or https://" };

    const newImage = imageFrom(form, "image");
    const clearImage = form.get("clearImage") === "1";

    await updateContent(async (c) => {
      const existing = c.campaigns.find((x) => x.id === id);
      let imageUrl = existing?.imageUrl ?? "";
      if (newImage || clearImage) {
        await removeImage(imageUrl);
        imageUrl = newImage ? await saveImage(newImage, "sales") : "";
      }
      const next: Campaign = {
        id,
        name: str(form.get("name"), 80) || headline,
        offer: str(form.get("offer"), 40),
        headline,
        message: str(form.get("message"), 600),
        imageUrl,
        ctaLabel: str(form.get("ctaLabel"), 40) || "Book now",
        ctaHref,
        startsOn,
        endsOn,
        active: form.get("active") === "on",
        frequency: (["once", "session", "always"] as const).includes(freq) ? freq : "session",
        delaySeconds: Math.max(0, Math.min(60, Number(form.get("delaySeconds")) || 0)),
        updatedAt: new Date().toISOString(),
      };
      if (existing) c.campaigns[c.campaigns.indexOf(existing)] = next;
      else c.campaigns.unshift(next);
    });
    return { ok: true };
  });
}

export async function setCampaignActive(id: string, active: boolean): Promise<Result> {
  return guard(async () => {
    await updateContent((c) => {
      const x = c.campaigns.find((k) => k.id === id);
      if (x) {
        x.active = active;
        x.updatedAt = new Date().toISOString();
      }
    });
    return { ok: true };
  });
}

export async function duplicateCampaign(id: string): Promise<Result> {
  return guard(async () => {
    await updateContent((c) => {
      const x = c.campaigns.find((k) => k.id === id);
      if (!x) return;
      // The copy shares no image file, so deleting one never breaks the other.
      c.campaigns.unshift({ ...x, id: newId(), name: `${x.name} (copy)`, imageUrl: "", active: false, updatedAt: new Date().toISOString() });
    });
    return { ok: true };
  });
}

export async function deleteCampaign(id: string): Promise<Result> {
  return guard(async () => {
    await updateContent(async (c) => {
      const x = c.campaigns.find((k) => k.id === id);
      if (!x) return;
      await removeImage(x.imageUrl);
      c.campaigns = c.campaigns.filter((k) => k.id !== id);
    });
    return { ok: true };
  });
}

// ---------- Artist profile ----------

export async function saveProfile(form: FormData): Promise<Result> {
  return guard(async () => {
    const name = str(form.get("name"), 40);
    if (!name) return { ok: false, error: "The name can't be empty." };
    const photo = imageFrom(form, "photo");
    await updateContent(async (c) => {
      if (photo) {
        await removeImage(c.profile.photoUrl);
        c.profile.photoUrl = await saveImage(photo, "profile");
      }
      c.profile.name = name;
      c.profile.kicker = str(form.get("kicker"), 80);
      c.profile.label = str(form.get("label"), 30);
      c.profile.bio = str(form.get("bio"), 1200).replace(/\r\n?/g, "\n");
    });
    return { ok: true };
  });
}

// ---------- Portfolio ----------

/** One photo per call (keeps each upload well under the hosting size limit). */
export async function addPortfolioImage(form: FormData): Promise<Result> {
  return guard(async () => {
    const full = imageFrom(form, "full");
    const thumb = imageFrom(form, "thumb");
    if (!full || !thumb) return { ok: false, error: "No photo received." };
    const item: PortfolioItem = {
      id: newId(),
      url: await saveImage(full, "portfolio"),
      thumbUrl: await saveImage(thumb, "portfolio/thumbs"),
      alt: str(form.get("alt"), 200),
      hidden: false,
    };
    await updateContent((c) => {
      if (form.get("position") === "end") c.portfolio.push(item);
      else c.portfolio.unshift(item);
    });
    return { ok: true };
  });
}

export async function replacePortfolioImage(form: FormData): Promise<Result> {
  return guard(async () => {
    const id = str(form.get("id"), 40);
    const full = imageFrom(form, "full");
    const thumb = imageFrom(form, "thumb");
    if (!full || !thumb) return { ok: false, error: "No photo received." };
    const url = await saveImage(full, "portfolio");
    const thumbUrl = await saveImage(thumb, "portfolio/thumbs");
    await updateContent(async (c) => {
      const x = c.portfolio.find((p) => p.id === id);
      if (!x) return;
      await removeImage(x.url);
      await removeImage(x.thumbUrl);
      x.url = url;
      x.thumbUrl = thumbUrl;
    });
    return { ok: true };
  });
}

export async function updatePortfolioItem(id: string, patch: { alt?: string; hidden?: boolean }): Promise<Result> {
  return guard(async () => {
    await updateContent((c) => {
      const x = c.portfolio.find((p) => p.id === id);
      if (!x) return;
      if (typeof patch.alt === "string") x.alt = patch.alt.trim().slice(0, 200);
      if (typeof patch.hidden === "boolean") x.hidden = patch.hidden;
    });
    return { ok: true };
  });
}

/** Save a new order (full list of ids, as shown in the dashboard). */
export async function reorderPortfolio(ids: string[]): Promise<Result> {
  return guard(async () => {
    await updateContent((c) => {
      const byId = new Map(c.portfolio.map((p) => [p.id, p]));
      const ordered = ids.map((id) => byId.get(id)).filter((p): p is PortfolioItem => Boolean(p));
      // Anything added meanwhile (another tab) stays, at the end.
      const rest = c.portfolio.filter((p) => !ids.includes(p.id));
      c.portfolio = [...ordered, ...rest];
    });
    return { ok: true };
  });
}

export async function deletePortfolioItem(id: string): Promise<Result> {
  return guard(async () => {
    await updateContent(async (c) => {
      const x = c.portfolio.find((p) => p.id === id);
      if (!x) return;
      await removeImage(x.url);
      await removeImage(x.thumbUrl);
      c.portfolio = c.portfolio.filter((p) => p.id !== id);
    });
    return { ok: true };
  });
}

/** Used by the dashboard to show storage status. */
export async function storageInfo() {
  await requireAdmin();
  const c = await readContentFresh();
  return { usingBlob: usingBlob(), updatedAt: c.updatedAt };
}
