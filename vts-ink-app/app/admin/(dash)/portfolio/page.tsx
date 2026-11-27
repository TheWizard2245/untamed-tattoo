import PortfolioManager from "@/components/admin/PortfolioManager";
import { readContentFresh } from "@/lib/content";

export default async function PortfolioAdminPage() {
  const { portfolio } = await readContentFresh();
  return <PortfolioManager items={portfolio} />;
}
