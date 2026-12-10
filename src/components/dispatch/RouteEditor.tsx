"use client";

import { useEffect, useState } from "react";
import { deleteRoute, saveRoute, sendWa, waAutoOn, type RouteInput } from "@/lib/dispatch/data";
import {
  buildRouteMessage,
  routeSend,
  emptyRoute,
  emptyStop,
  formatDate,
  formatDays,
  formatTime,
  parseRouteText,
  ROUTE_KEYS,
  type Driver,
  type Leg,
  type Route,
  type RouteDetails,
  type Stop,
} from "@/lib/dispatch/logic";
import { openWhatsApp, routeApplyEdit, routeApplyStop, routeMarkSent } from "./actions";

type Props = {
  route: Route | null; // null = new route
  drivers: Driver[];
  allRoutes: Route[];
  onClose: () => void;
  onSaved: () => void;
};

type Form = RouteDetails & { driver_id: string | null };

function toForm(r: Route | null): Form {
  if (!r) return { ...emptyRoute(), driver_id: null };
  const f = { driver_id: r.driver_id } as Form;
  for (const k of ROUTE_KEYS) (f as Record<string, unknown>)[k] = JSON.parse(JSON.stringify(r[k] ?? null));
  return f;
}

const s = (v: string | null | undefined) => v ?? "";
const n = (v: string) => (v.trim() === "" ? null : v);
const DAYS = [
  { d: 1, label: "Mon" },
  { d: 2, label: "Tue" },
  { d: 3, label: "Wed" },
  { d: 4, label: "Thu" },
  { d: 5, label: "Fri" },
  { d: 6, label: "Sat" },
  { d: 0, label: "Sun" },
];

export default function RouteEditor({ route, drivers, allRoutes, onClose, onSaved }: Props) {
  const [form, setForm] = useState<Form>(() => toForm(route));
  const [paste, setPaste] = useState("");
  const [found, setFound] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [offDay, setOffDay] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  function pickDriver(id: string) {
    const prev = drivers.find((d) => d.id === form.driver_id);
    const next = drivers.find((d) => d.id === id);
    setForm((f) => ({
      ...f,
      driver_id: id || null,
      bus: !f.bus || f.bus === prev?.usual_bus ? (next?.usual_bus ?? f.bus) : f.bus,
    }));
  }

  function toggleDay(d: number) {
    setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() }));
  }

  // Legs and stops
  const setLeg = (i: number, leg: Leg) => setForm((f) => ({ ...f, legs: f.legs.map((l, k) => (k === i ? leg : l)) }));
  const setStop = (i: number, j: number, patch: Partial<Stop>) =>
    setLeg(i, { ...form.legs[i], stops: form.legs[i].stops.map((st, k) => (k === j ? { ...st, ...patch } : st)) });
  const addStop = (i: number) => {
    const stops = [...form.legs[i].stops];
    stops.splice(stops.length - 1, 0, emptyStop()); // new stop goes before the drop-off
    setLeg(i, { ...form.legs[i], stops });
  };
  const removeStop = (i: number, j: number) => setLeg(i, { ...form.legs[i], stops: form.legs[i].stops.filter((_, k) => k !== j) });
  const addLeg = (reverse: boolean) =>
    setForm((f) => ({
      ...f,
      legs: [
        ...f.legs,
        reverse && f.legs.length
          ? { time: "", stops: [...f.legs[f.legs.length - 1].stops].reverse().map((x) => ({ ...x })) }
          : { time: "", stops: [emptyStop(), emptyStop()] },
      ],
    }));
  const removeLeg = (i: number) => setForm((f) => ({ ...f, legs: f.legs.filter((_, k) => k !== i) }));

  function fillFromPaste() {
    const { details, found: got } = parseRouteText(paste);
    if (!got.length) {
      setFound("Couldn't read anything from that. Fill in the boxes below by hand.");
      return;
    }
    setForm((f) => ({ ...f, ...details }));
    setFound(`Filled in: ${got.join(", ")}. Check every box below, and add the place names, before saving.`);
  }

  const driver = drivers.find((d) => d.id === form.driver_id);
  const candidate: Route = {
    id: route?.id ?? "new",
    active: route?.active ?? true,
    sent_at: route?.sent_at ?? null,
    sent_snapshot: route?.sent_snapshot ?? null,
    confirmed_at: route?.confirmed_at ?? null,
    notify_queue: route?.notify_queue ?? [],
    ...form,
  };
  const preview = buildRouteMessage(
    candidate.sent_snapshot?.driver_id === candidate.driver_id ? candidate : { ...candidate, sent_snapshot: null },
    driver,
  );

  // Other routes for the same driver on any of the same days: show them so staff can spot a clash.
  const others = form.driver_id
    ? allRoutes.filter((r) => r.id !== route?.id && r.active && r.driver_id === form.driver_id && r.days.some((d) => form.days.includes(d)))
    : [];
  const sentToOther = route?.sent_snapshot?.driver_id && route.sent_snapshot.driver_id !== form.driver_id;
  const oldDriver = sentToOther ? drivers.find((d) => d.id === route!.sent_snapshot!.driver_id) : undefined;

  function problem(): string {
    if (!form.name.trim()) return "Give the route a name, for example “ABCD factory staff”.";
    if (!form.days.length) return "Pick the days this route runs.";
    if (!form.legs.length) return "Add at least one trip time.";
    for (const [i, l] of form.legs.entries()) {
      if (!l.time) return `Enter the time for trip ${i + 1}.`;
      const real = l.stops.filter((x) => x.name || x.address || x.postal);
      if (real.length < 2) return `Trip ${i + 1} needs a pickup and a drop-off.`;
      if (l.stops.some((x) => x.postal && !/^\d{6}$/.test(x.postal))) return `A postal code in trip ${i + 1} isn't 6 digits.`;
    }
    if (form.starts_on && form.ends_on && form.ends_on < form.starts_on) return "The last day is before the first day.";
    return "";
  }

  function cleaned(): Form {
    return {
      ...form,
      name: form.name.trim(),
      customer: form.customer?.trim() || null,
      bus: form.bus?.trim().toUpperCase() || null,
      notes: form.notes?.trim() || null,
      legs: [...form.legs]
        .map((l) => ({
          ...l,
          stops: l.stops
            .filter((x) => x.name || x.address || x.postal)
            .map((x) => ({ name: x.name?.trim() || null, address: x.address?.trim() || null, postal: x.postal?.trim() || null })),
        }))
        .sort((a, b) => a.time.localeCompare(b.time)),
      off_dates: [...new Set(form.off_dates)].sort(),
    };
  }

  async function save(send: boolean) {
    const p = problem();
    if (p) return setError(p);
    if (send && !driver) return setError("Pick a driver before sending.");
    const input: RouteInput = routeApplyEdit(route, {
      ...(route ?? { active: true, sent_at: null, sent_snapshot: null, confirmed_at: null, notify_queue: [] }),
      ...cleaned(),
    });
    if (send && driver && waAutoOn()) {
      setBusy(true);
      try {
        const saved = await saveRoute(input);
        const error = await sendWa(driver.id, routeSend(saved));
        if (error) {
          setError(`Saved, but couldn't send automatically: ${error}. Use "Copy message" on the Routes page and send it by hand.`);
          setBusy(false);
          return;
        }
        await saveRoute(routeMarkSent(saved));
        onSaved();
      } catch (e) {
        setError(`Couldn't save: ${(e as Error).message}`);
        setBusy(false);
      }
      return;
    }
    let toSave = input;
    if (send && driver) {
      const msgRoute = { ...(input as Route), id: route?.id ?? "new" };
      openWhatsApp(driver.phone, buildRouteMessage(msgRoute, driver));
      toSave = routeMarkSent(msgRoute);
      if (!route) delete (toSave as RouteInput).id;
    }
    setBusy(true);
    try {
      await saveRoute(toSave);
      onSaved();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  async function stop() {
    if (!route) return;
    if (!confirm("Stop this route? It will no longer show on the map. If the driver had it, the list will remind you to tell them.")) return;
    setBusy(true);
    try {
      await saveRoute(routeApplyStop(route));
      onSaved();
    } catch (e) {
      setError(`Couldn't stop: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  async function restart() {
    if (!route) return;
    setBusy(true);
    try {
      await saveRoute({ ...route, ...cleaned(), active: true });
      onSaved();
    } catch (e) {
      setError(`Couldn't restart: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  async function remove() {
    if (!route) return;
    if (!confirm("Delete this route for good? Use this only for a route entered by mistake.")) return;
    setBusy(true);
    try {
      await deleteRoute(route.id);
      onSaved();
    } catch (e) {
      setError(`Couldn't delete: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  const activeDrivers = drivers.filter((d) => d.active || d.id === form.driver_id);

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="panel" role="dialog" aria-modal="true" aria-label={route ? "Edit fixed route" : "New fixed route"}>
        <div className="panel-head">
          <h2>{route ? (route.active ? "Edit fixed route" : "Stopped route") : "New fixed route"}</h2>
          <button className="btn small" onClick={onClose}>
            Close
          </button>
        </div>

        <fieldset className="paste">
          <legend>Paste the route as you usually write it (optional)</legend>
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={"Mon to Fri\n645am / 1730pm (Two ways)\nJurong East MRT (S609690) - Factory ABCD (S628123)"}
          />
          <div className="job-actions">
            <button className="btn" type="button" onClick={fillFromPaste} disabled={!paste.trim()}>
              Fill in the boxes from this
            </button>
          </div>
          {found && <p className="found">{found}</p>}
        </fieldset>

        <fieldset>
          <legend>Route</legend>
          <div className="grid">
            <label className="field">
              Route name <span className="hint">Short, so you can find it</span>
              <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="ABCD factory staff" />
            </label>
            <label className="field">
              Customer
              <input value={s(form.customer)} onChange={(e) => set("customer", n(e.target.value))} />
            </label>
            <label className="field">
              Driver
              <select value={form.driver_id ?? ""} onChange={(e) => pickDriver(e.target.value)}>
                <option value="">Not chosen yet</option>
                {activeDrivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.usual_bus ? ` (${d.usual_bus})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Bus
              <input value={s(form.bus)} onChange={(e) => set("bus", n(e.target.value))} placeholder="PC1234A" />
            </label>
          </div>
          {others.map((r) => (
            <p key={r.id} className="warn">
              ⚠ {driver?.name} also drives “{r.name}” on {formatDays(r.days.filter((d) => form.days.includes(d)))} at{" "}
              {r.legs.map((l) => formatTime(l.time)).join(", ")}. Check the times don&apos;t overlap.
            </p>
          ))}
          {sentToOther && (
            <p className="warn">
              ⚠ This route was already sent to {oldDriver?.name ?? "another driver"}. After you save, the list will remind you to tell
              them it&apos;s no longer theirs.
            </p>
          )}
        </fieldset>

        <fieldset>
          <legend>Days</legend>
          <div className="daypick" role="group" aria-label="Days the route runs">
            {DAYS.map(({ d, label }) => (
              <button key={d} type="button" aria-pressed={form.days.includes(d)} onClick={() => toggleDay(d)}>
                {label}
              </button>
            ))}
          </div>
          <div className="grid" style={{ marginTop: 10 }}>
            <label className="field">
              First day <span className="hint">Optional</span>
              <input type="date" value={s(form.starts_on)} onChange={(e) => set("starts_on", n(e.target.value))} />
            </label>
            <label className="field">
              Last day <span className="hint">Optional, for example end of contract</span>
              <input type="date" value={s(form.ends_on)} onChange={(e) => set("ends_on", n(e.target.value))} />
            </label>
          </div>
        </fieldset>

        {form.legs.map((leg, i) => (
          <fieldset key={i}>
            <legend>Trip {i + 1}</legend>
            <div className="grid">
              <label className="field">
                Pickup time
                <input type="time" value={leg.time} onChange={(e) => setLeg(i, { ...leg, time: e.target.value })} />
              </label>
            </div>
            {leg.stops.map((st, j) => {
              const label = j === 0 ? "Pickup" : j === leg.stops.length - 1 ? "Drop-off" : `Stop ${j + 1}`;
              return (
                <div key={j} className="stop-row">
                  <span className="stop-label">{label}</span>
                  <label className="field">
                    Place
                    <input value={s(st.name)} onChange={(e) => setStop(i, j, { name: n(e.target.value) })} placeholder="Jurong East MRT" />
                  </label>
                  <label className="field">
                    Postal code
                    <input
                      inputMode="numeric"
                      maxLength={6}
                      value={s(st.postal)}
                      onChange={(e) => setStop(i, j, { postal: n(e.target.value.replace(/\D/g, "")) })}
                    />
                  </label>
                  <label className="field">
                    Address <span className="hint">Optional</span>
                    <input value={s(st.address)} onChange={(e) => setStop(i, j, { address: n(e.target.value) })} />
                  </label>
                  {leg.stops.length > 2 && (
                    <button type="button" className="btn small" onClick={() => removeStop(i, j)} aria-label={`Remove ${label}`}>
                      Remove
                    </button>
                  )}
                </div>
              );
            })}
            <div className="job-actions">
              <button type="button" className="btn small" onClick={() => addStop(i)}>
                + Add a stop in between
              </button>
              {form.legs.length > 1 && (
                <button type="button" className="btn small danger" onClick={() => removeLeg(i)}>
                  Remove trip {i + 1}
                </button>
              )}
            </div>
          </fieldset>
        ))}
        <div className="job-actions" style={{ marginBottom: 14 }}>
          <button type="button" className="btn" onClick={() => addLeg(true)} disabled={!form.legs.length}>
            + Add the way back (same stops, reversed)
          </button>
          <button type="button" className="btn" onClick={() => addLeg(false)}>
            + Add another trip
          </button>
        </div>

        <fieldset>
          <legend>Days with no service</legend>
          <p className="hint" style={{ margin: "0 0 8px" }}>
            Public holidays or days the customer is closed. The route won&apos;t show on the map on these days.
          </p>
          <div className="job-actions" style={{ marginTop: 0 }}>
            <input type="date" value={offDay} onChange={(e) => setOffDay(e.target.value)} aria-label="Day with no service" />
            <button
              type="button"
              className="btn small"
              disabled={!offDay}
              onClick={() => {
                set("off_dates", [...new Set([...form.off_dates, offDay])].sort());
                setOffDay("");
              }}
            >
              Add this day
            </button>
          </div>
          {form.off_dates.length > 0 && (
            <ul className="chips">
              {form.off_dates.map((d) => (
                <li key={d}>
                  {formatDate(d)}
                  <button type="button" aria-label={`Remove ${formatDate(d)}`} onClick={() => set("off_dates", form.off_dates.filter((x) => x !== d))}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <fieldset>
          <legend>Notes for the driver</legend>
          <textarea value={s(form.notes)} onChange={(e) => set("notes", n(e.target.value))} style={{ width: "100%" }} />
        </fieldset>

        <fieldset>
          <legend>What the driver will get</legend>
          <div className="preview">{preview}</div>
        </fieldset>

        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}

        <div className="panel-actions">
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(!route || route.active) && (
              <button className="btn primary" onClick={() => save(true)} disabled={busy || !driver}>
                Save and send on WhatsApp
              </button>
            )}
            {route && !route.active ? (
              <button className="btn primary" onClick={restart} disabled={busy}>
                Start this route again
              </button>
            ) : (
              <button className="btn" onClick={() => save(false)} disabled={busy}>
                Save without sending
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {route && route.active && (
              <button className="btn danger" onClick={stop} disabled={busy}>
                Stop route
              </button>
            )}
            {route && !route.sent_at && !route.sent_snapshot && !route.notify_queue.length && (
              <button className="btn danger" onClick={remove} disabled={busy}>
                Delete
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
