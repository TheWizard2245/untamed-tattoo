// GET /admin/files?path=bookings/files/... : owner-only access to a booking's
// photos and signature (they're stored privately).
import { isAdmin } from "@/lib/auth";
import { readBookingFile } from "@/lib/bookings-store";

export async function GET(req: Request) {
  if (!(await isAdmin())) return new Response("Not allowed", { status: 401 });
  const rel = new URL(req.url).searchParams.get("path") ?? "";
  const file = await readBookingFile(rel);
  if (!file) return new Response("Not found", { status: 404 });
  const ext = rel.split(".").pop()?.toLowerCase() ?? "";
  const type =
    file.type ||
    ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" } as Record<string, string>)[ext] ||
    "application/octet-stream";
  const body: BodyInit = Buffer.isBuffer(file.body) ? new Uint8Array(file.body) : (file.body as ReadableStream);
  return new Response(body, {
    headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
