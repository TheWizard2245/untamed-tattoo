"use client";

import { useActionState } from "react";
import { login } from "@/app/admin/actions";

export default function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action}>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
      </div>
      {state?.error && <p className="admin-error" role="alert">{state.error}</p>}
      <button className="btn" type="submit" disabled={pending}>
        <span>{pending ? "Checking…" : "Log in"}</span>
      </button>
    </form>
  );
}
