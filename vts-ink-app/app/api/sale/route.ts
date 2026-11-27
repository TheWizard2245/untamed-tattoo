// GET /api/sale → { campaigns: [...] } : switched-on sales for the pop-up.
// Checked on every page load so a sale shows within about a minute of being
// switched on, whatever the page cache is doing. The date window is checked
// in the visitor's browser (their own time zone).
import { NextResponse } from "next/server";
import { getContent } from "@/lib/content";
import type { PublicCampaign } from "@/lib/content-types";

export const dynamic = "force-dynamic";

export async function GET() {
  const { campaigns } = await getContent();
  const live: PublicCampaign[] = campaigns
    .filter((c) => c.active)
    .map(({ id, offer, headline, message, imageUrl, ctaLabel, ctaHref, startsOn, endsOn, frequency, delaySeconds, updatedAt }) => ({
      id, offer, headline, message, imageUrl, ctaLabel, ctaHref, startsOn, endsOn, frequency, delaySeconds, updatedAt,
    }));
  return NextResponse.json(
    { campaigns: live },
    // Vercel's edge may reuse this answer for 30s, which keeps it cheap.
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" } },
  );
}
