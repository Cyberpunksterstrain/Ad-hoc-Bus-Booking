"use client";

import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import RouteEditor from "@/components/dispatch/RouteEditor";
import {
  deliver,
  routeClearNotify,
  routeMarkConfirmed,
  routeMarkSent,
  routeMessage,
  routeOffMessage,
} from "@/components/dispatch/actions";
import { listDrivers, listRoutes, saveRoute } from "@/lib/dispatch/data";
import { formatDays, formatTime, prettyPhone, routeChanges, routeOffSend, routeSend, routeState, waNumber, type Driver, type Route } from "@/lib/dispatch/logic";

export default function RoutesPage() {
  return (
    <Shell>
      <Routes />
    </Shell>
  );
}

function Routes() {
  const [routes, setRoutes] = useState<Route[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<Route | "new" | null>(null);
  const [search, setSearch] = useState("");
  const [showStopped, setShowStopped] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, d] = await Promise.all([listRoutes(), listDrivers()]);
      setRoutes(r);
      setDrivers(d);
      setError("");
    } catch (e) {
      setError(`Couldn't load routes: ${(e as Error).message}`);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function update(next: Route) {
    try {
      await saveRoute(next);
      await load();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
    }
  }

  const driverName = (id: string | null) => drivers.find((d) => d.id === id)?.name ?? "";
  const q = search.trim().toLowerCase();
  const matches = (r: Route) =>
    !q ||
    [r.name, r.customer, r.bus, driverName(r.driver_id), ...r.legs.flatMap((l) => l.stops.map((x) => `${x.name} ${x.postal}`))]
      .join(" ")
      .toLowerCase()
      .includes(q);
  const visible = routes.filter((r) => (r.active || r.notify_queue.length || showStopped) && matches(r));
  // Routes needing action first, then by driver name.
  const ordered = [...visible].sort((a, b) => {
    const ra = routeState(a).tone === "red" ? 0 : 1;
    const rb = routeState(b).tone === "red" ? 0 : 1;
    return ra - rb || driverName(a.driver_id).localeCompare(driverName(b.driver_id)) || a.name.localeCompare(b.name);
  });
  const active = routes.filter((r) => r.active);
  const needAction = active.filter((r) => routeState(r).tone === "red").length;
  const withRoute = new Set(active.map((r) => r.driver_id).filter(Boolean)).size;

  return (
    <>
      <div className="toolbar">
        <h1>Fixed routes</h1>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEditing("new")}>
          + New route
        </button>
      </div>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      <div className="counts">
        <div className="count red">
          <b>{needAction}</b>
          <span>Need action</span>
        </div>
        <div className="count">
          <b>{active.length}</b>
          <span>Routes running</span>
        </div>
        <div className="count">
          <b>
            {withRoute}/{drivers.filter((d) => d.active).length}
          </b>
          <span>Drivers with a route</span>
        </div>
      </div>

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search route, driver, bus or place"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ border: "1px solid #cfccc2", borderRadius: 8, padding: "8px 10px", minWidth: 260, fontSize: 16 }}
        />
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} /> Show stopped routes
        </label>
      </div>

      {!loaded ? (
        <p className="empty">Loading…</p>
      ) : ordered.length === 0 ? (
        <p className="empty">
          {routes.length ? "No route matches that search." : "No fixed routes yet. Press “+ New route” to add your first one."}
        </p>
      ) : (
        ordered.map((r) => <RouteCard key={r.id} route={r} drivers={drivers} onEdit={setEditing} onUpdate={update} />)
      )}

      {editing && (
        <RouteEditor
          route={editing === "new" ? null : editing}
          drivers={drivers}
          allRoutes={routes}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </>
  );
}

type CardProps = { route: Route; drivers: Driver[]; onEdit: (r: Route) => void; onUpdate: (r: Route) => void };

function RouteCard({ route: r, drivers, onEdit, onUpdate }: CardProps) {
  const state = routeState(r);
  const driver = drivers.find((d) => d.id === r.driver_id);
  const changed = routeChanges(r, r.sent_snapshot).length > 0;
  const [copied, setCopied] = useState(false);

  function send() {
    if (!driver) return;
    void deliver(driver, routeMessage(r, drivers), routeSend(r)).then((error) => {
      if (!error) onUpdate(routeMarkSent(r));
    });
  }

  async function copy() {
    await navigator.clipboard.writeText(routeMessage(r, drivers));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <article className={`job ${state.tone}`}>
      <div className="job-head">
        <span className="job-time">{r.name}</span>
        <span className="job-date">{formatDays(r.days)}</span>
        <span className={`pill ${state.tone}`}>{state.label}</span>
      </div>
      {r.legs.map((l, i) => (
        <div key={i} className="job-route">
          <span className="leg-time">{formatTime(l.time)}</span>
          {l.stops.map((x, k) => (
            <span key={k}>
              {k > 0 && <span className="arrow">→</span>}
              <strong>{x.name || x.postal || x.address}</strong>
            </span>
          ))}
        </div>
      ))}
      <div className="job-meta">
        <span>
          Driver: <strong>{driver ? driver.name : "not chosen"}</strong>
        </span>
        {r.bus && (
          <span>
            Bus: <strong>{r.bus}</strong>
          </span>
        )}
        {r.customer && <span>{r.customer}</span>}
        {r.off_dates.length > 0 && <span>{r.off_dates.length} day(s) off</span>}
      </div>
      {state.detail && <p className={`job-detail ${state.tone}`}>{state.detail}</p>}

      <div className="job-actions">
        {r.notify_queue.map((item) => {
          const d = drivers.find((x) => x.id === item.driver_id);
          return (
            <button
              key={item.driver_id}
              className="btn primary"
              onClick={() => {
                if (!d) return onUpdate(routeClearNotify(r, item.driver_id));
                void deliver(d, routeOffMessage(item, drivers), routeOffSend(item)).then((error) => {
                  if (!error) onUpdate(routeClearNotify(r, item.driver_id));
                });
              }}
            >
              Tell {d?.name ?? "driver"} it&apos;s off (WhatsApp)
            </button>
          );
        })}
        {r.active && driver && (!r.sent_at || changed) && (
          <button className="btn primary" onClick={send}>
            {r.sent_at ? "Send the change on WhatsApp" : `Send to ${driver.name} on WhatsApp`}
          </button>
        )}
        {r.active && state.key === "waiting" && (
          <button className="btn primary" onClick={() => onUpdate(routeMarkConfirmed(r))}>
            Driver replied OK
          </button>
        )}
        {r.active && driver && (state.key === "waiting" || state.key === "confirmed") && (
          <button className="btn" onClick={() => void deliver(driver, routeMessage(r, drivers), routeSend(r))}>
            Send again
          </button>
        )}
        {driver && waNumber(driver.phone) && r.active && (
          <a className="btn" href={`tel:+${waNumber(driver.phone)}`}>
            Call {prettyPhone(driver.phone)}
          </a>
        )}
        {driver && r.active && (
          <button className="btn" onClick={copy}>
            {copied ? "Copied" : "Copy message"}
          </button>
        )}
        <button className="btn" onClick={() => onEdit(r)}>
          {r.active ? "Edit" : "View"}
        </button>
      </div>
    </article>
  );
}
