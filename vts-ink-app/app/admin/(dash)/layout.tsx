import AdminNav from "@/components/admin/AdminNav";
import { logout } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { usingBlob } from "@/lib/content";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const storageMissing = Boolean(process.env.VERCEL) && !usingBlob();
  return (
    <section className="admin-wrap">
      <header className="admin-head">
        <div>
          <p className="admin-kicker">VTS//INK</p>
          <h1 className="admin-h1">Owner dashboard</h1>
        </div>
        <form action={logout}>
          <button className="admin-btn ghost" type="submit">Log out</button>
        </form>
      </header>
      <AdminNav />
      {storageMissing && (
        <p className="admin-note warn">
          Storage isn&apos;t connected, so changes can&apos;t be saved yet. In Vercel open <b>Storage → Create → Blob</b>, connect it
          to this project, then redeploy.
        </p>
      )}
      {children}
    </section>
  );
}
