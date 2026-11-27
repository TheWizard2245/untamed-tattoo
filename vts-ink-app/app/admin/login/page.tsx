import { redirect } from "next/navigation";
import LoginForm from "@/components/admin/LoginForm";
import { adminConfigured, isAdmin } from "@/lib/auth";

export default async function LoginPage() {
  if (await isAdmin()) redirect("/admin");
  return (
    <section className="admin-login">
      <div className="panel">
        <h1 className="admin-h1">Owner login</h1>
        {adminConfigured() ? (
          <LoginForm />
        ) : (
          <p className="admin-note warn">
            The dashboard password hasn&apos;t been set yet. Add an <code>ADMIN_PASSWORD</code> environment variable in Vercel
            (Project → Settings → Environment Variables), then redeploy.
          </p>
        )}
      </div>
    </section>
  );
}
