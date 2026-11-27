import CampaignsManager from "@/components/admin/CampaignsManager";
import { readContentFresh } from "@/lib/content";

export default async function SalesPage() {
  const { campaigns } = await readContentFresh();
  return <CampaignsManager campaigns={campaigns} />;
}
