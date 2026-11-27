import type { Metadata } from "next";
import Link from "next/link";
import Gallery from "@/components/Gallery";
import { getContent } from "@/lib/content";

export const metadata: Metadata = { title: "Portfolio" };

// Photos are managed from the owner dashboard (/admin/portfolio).
// Refresh at least every 30s so dashboard changes show up on their own.
export const revalidate = 30;

export default async function PortfolioPage() {
  const { portfolio, profile } = await getContent();
  const pieces = portfolio.filter((p) => !p.hidden).map(({ id, url, thumbUrl, alt }) => ({ id, url, thumbUrl, alt }));
  return (
    <>
      <header className="page-head">
        <h1>The Work</h1>
        <p>Tap any piece to see it full size.</p>
      </header>

      <Gallery pieces={pieces} artist={profile.name} />

      <div className="portfolio-cta">
        <Link className="btn btn-mega" href="/book">
          <span>BOOK YOUR SESSION NOW!</span>
        </Link>
      </div>
    </>
  );
}
