"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSession, isDemo, signIn } from "@/lib/dispatch/data";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isDemo) {
      router.replace("/dispatch");
      return;
    }
    getSession().then((s) => {
      if (s) router.replace("/dispatch");
    });
  }, [router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    setError("");
    const err = await signIn(email, password);
    setBusy(false);
    if (err) setError(err);
    else router.replace("/dispatch");
  }

  return (
    <div className="login">
      <h1>Dispatch board</h1>
      <p style={{ color: "var(--muted)", margin: "4px 0 0" }}>Staff only. Sign in with the email the owner added.</p>
      <form onSubmit={submit} noValidate>
        <label className="field">
          Email
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="banner error" role="alert">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
