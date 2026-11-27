// Owner login for /admin. One password (ADMIN_PASSWORD env var); a signed,
// http-only cookie keeps the owner logged in for 30 days.
// Server-only: never import this from a "use client" file.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "vts_admin";
const MAX_AGE = 60 * 60 * 24 * 30;

export const adminConfigured = () => Boolean(process.env.ADMIN_PASSWORD);

function secret() {
  return process.env.ADMIN_SESSION_SECRET || `vts-ink:${process.env.ADMIN_PASSWORD ?? ""}`;
}

function sign(value: string) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function passwordMatches(input: string) {
  const real = process.env.ADMIN_PASSWORD;
  if (!real) return false;
  // Compare hashes so the comparison takes the same time whatever the length.
  return safeEqual(sign(`pw:${input}`), sign(`pw:${real}`));
}

export async function startSession() {
  const expires = String(Math.floor(Date.now() / 1000) + MAX_AGE);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function isAdmin(): Promise<boolean> {
  // Read the cookie first: this also marks the page as per-request (never prerendered).
  const raw = (await cookies()).get(COOKIE)?.value ?? "";
  if (!adminConfigured()) return false;
  const [expires, sig] = raw.split(".");
  if (!expires || !sig) return false;
  if (!safeEqual(sig, sign(expires))) return false;
  return Number(expires) > Date.now() / 1000;
}

/** Use at the top of every admin page and server action. */
export async function requireAdmin() {
  if (!(await isAdmin())) redirect("/admin/login");
}
