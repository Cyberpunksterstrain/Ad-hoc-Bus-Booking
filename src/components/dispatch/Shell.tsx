"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getSession, isDemo, isStaff, loadWaAuto, signOut, type Session } from "@/lib/dispatch/data";

type Gate = { state: "checking" } | { state: "not-staff"; email: string } | { state: "ok"; session: Session };

// Wraps every staff page: checks sign-in and the staff list, then shows the top bar.
export default function Shell({ children, full = false }: { children: React.ReactNode; full?: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const [gate, setGate] = useState<Gate>({ state: "checking" });

  useEffect(() => {
    let alive = true;
    (async () => {
      const session = await getSession();
      if (!alive) return;
      if (!session) {
        router.replace("/dispatch/login");
        return;
      }
      const ok = await isStaff();
      if (ok) await loadWaAuto(); // is automatic WhatsApp on? Send buttons need to know
      if (!alive) return;
      setGate(ok ? { state: "ok", session } : { state: "not-staff", email: session.email });
    })();
    return () => {
      alive = false;
    };
  }, [router]);

  async function out() {
    await signOut();
    router.replace("/dispatch/login");
  }

  if (gate.state === "checking") return <p className="wrap">Loading…</p>;

  if (gate.state === "not-staff") {
    return (
      <div className="login">
        <h1>Not on the staff list yet</h1>
        <p>
          You&apos;re signed in as <strong>{gate.email}</strong>, but this email isn&apos;t on the dispatch staff list. Ask
          the owner to add it, then reload this page.
        </p>
        <button className="btn" onClick={out}>
          Sign out
        </button>
      </div>
    );
  }

  const links = [
    { href: "/dispatch", label: "Board" },
    { href: "/dispatch/map", label: "Map" },
    { href: "/dispatch/routes", label: "Routes" },
    { href: "/dispatch/drivers", label: "Drivers" },
    { href: "/dispatch/buses", label: "Buses" },
    { href: "/dispatch/trips", label: "Trip counts" },
    { href: "/dispatch/whatsapp", label: "WhatsApp" },
  ];

  return (
    <>
      <header className="top">
        <Link href="/dispatch" className="brand">
          <span className="brand-mark" aria-hidden="true">G</span>
          Goh Transport
          <small>Dispatch</small>
        </Link>
        <nav aria-label="Dispatch">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        <span className="who">
          {gate.session.email}
          {!isDemo && (
            <button className="btn small" onClick={out}>
              Sign out
            </button>
          )}
        </span>
      </header>
      <main className={full ? "wrap full" : "wrap"}>
        {isDemo && (
          <p className="banner demo">
            Demo mode: this computer isn&apos;t connected to the database, so everything you enter stays in this browser
            only. The real board on Vercel saves to the database.
          </p>
        )}
        {children}
      </main>
    </>
  );
}
