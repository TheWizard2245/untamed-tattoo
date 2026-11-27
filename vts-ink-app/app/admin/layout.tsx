import type { Metadata } from "next";
import "./admin.css";

// Always render the dashboard per request (login check + fresh data).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Owner Dashboard",
  robots: { index: false, follow: false },
};

export default function AdminRoot({ children }: { children: React.ReactNode }) {
  return <div className="admin">{children}</div>;
}
