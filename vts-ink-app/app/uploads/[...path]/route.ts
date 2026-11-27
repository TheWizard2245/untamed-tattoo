// Local development only: serves dashboard uploads saved in .data/uploads
// when no Vercel Blob store is connected. In production photos come from Blob.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { LOCAL_UPLOADS, usingBlob } from "@/lib/content";

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  if (usingBlob()) return new Response("Not found", { status: 404 });
  const parts = (await ctx.params).path;
  if (parts.some((p) => p === ".." || p.includes("/") || p.includes("\\"))) return new Response("Not found", { status: 404 });
  try {
    const buf = await readFile(path.join(LOCAL_UPLOADS, ...parts));
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
