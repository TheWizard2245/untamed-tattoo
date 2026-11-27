// Shapes of the content the owner edits from /admin. Safe to import anywhere.

export type Frequency = "once" | "session" | "always";

export type Campaign = {
  id: string;
  /** Internal name, only shown in the dashboard */
  name: string;
  /** Big badge text, e.g. "20% OFF" or "FLASH DAY" */
  offer: string;
  headline: string;
  message: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  /** YYYY-MM-DD, inclusive. Empty = no limit */
  startsOn: string;
  endsOn: string;
  active: boolean;
  /** once = once per visitor per campaign, session = once per visit, always = every page load */
  frequency: Frequency;
  delaySeconds: number;
  updatedAt: string;
};

export type Profile = {
  name: string;
  kicker: string;
  bio: string;
  label: string;
  photoUrl: string;
};

export type PortfolioItem = {
  id: string;
  url: string;
  thumbUrl: string;
  alt: string;
  hidden: boolean;
};

export type SiteContent = {
  version: 1;
  campaigns: Campaign[];
  profile: Profile;
  portfolio: PortfolioItem[];
  updatedAt: string;
};

/** The subset of a campaign the public pop-up needs. */
export type PublicCampaign = Pick<
  Campaign,
  "id" | "offer" | "headline" | "message" | "imageUrl" | "ctaLabel" | "ctaHref" | "startsOn" | "endsOn" | "frequency" | "delaySeconds" | "updatedAt"
>;

/** Is today (in the viewer's local time) inside the campaign's date window? */
export function localToday(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function inWindow(c: Pick<Campaign, "startsOn" | "endsOn">, now = new Date()): boolean {
  const today = localToday(now);
  if (c.startsOn && today < c.startsOn) return false;
  if (c.endsOn && today > c.endsOn) return false;
  return true;
}

export type CampaignStatus = "live" | "scheduled" | "ended" | "off";

export function campaignStatus(c: Campaign, now = new Date()): CampaignStatus {
  if (!c.active) return "off";
  if (inWindow(c, now)) return "live";
  const today = localToday(now);
  return c.startsOn && today < c.startsOn ? "scheduled" : "ended";
}
