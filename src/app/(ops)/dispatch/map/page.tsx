"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import BusMap, { esc, type MapMarker } from "@/components/dispatch/BusMap";
import { CheckButtons } from "@/components/dispatch/TripChecks";
import { listBuses, listChecks, listDrivers, listJobs, listPlaces, listRoutes, lookupPlace, savePlace, type Place } from "@/lib/dispatch/data";
import {
  addDays,
  busPositions,
  formatDate,
  minutesLabel,
  placeKey,
  prettyPhone,
  relativeDay,
  sgToday,
  timedStops,
  checkKey,
  checkState,
  tripsForDate,
  waNumber,
  type Bus,
  type BusPosition,
  type Driver,
  type Job,
  type LatLng,
  type Route,
  type Trip,
  type TripCheck,
} from "@/lib/dispatch/logic";

export default function MapPage() {
  return (
    <Shell full>
      <CommandMap />
    </Shell>
  );
}

/** Minutes after midnight, Singapore time. */
function sgMinutes(now = new Date()): number {
  const d = new Date(now.getTime() + 8 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

type Needed = { key: string; postal: string | null; text: string | null; label: string };

function CommandMap() {
  const today = sgToday();
  const [date, setDate] = useState(today);
  const [live, setLive] = useState(true);
  const [mins, setMins] = useState(() => sgMinutes());
  const [jobs, setJobs] = useState<Job[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [checks, setChecks] = useState<TripCheck[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pinFor, setPinFor] = useState<Needed | null>(null);
  const [finding, setFinding] = useState(0);
  const [notFound, setNotFound] = useState<string[]>([]);
  const [fitSignal, setFitSignal] = useState(0);
  const tried = useRef(new Set<string>());
  const findingNow = useRef(false);
  const root = useRef<HTMLDivElement>(null);

  // Look up places we don't have a map position for yet, one at a time.
  const findMissing = useCallback(async (needed: Needed[]) => {
    if (findingNow.current) return;
    const todo = needed.filter((x) => !tried.current.has(x.key));
    if (!todo.length) return;
    findingNow.current = true;
    setFinding(todo.length);
    for (const item of todo) {
      tried.current.add(item.key);
      const found = await lookupPlace(item.key, item.postal, item.text).catch(() => null);
      if (found) setPlaces((p) => [...p.filter((x) => x.key !== found.key), found]);
      else setNotFound((nf) => [...new Set([...nf, item.key])]);
      setFinding((n) => n - 1);
    }
    findingNow.current = false;
  }, []);

  const load = useCallback(async () => {
    try {
      const [j, r, d, b, p, c] = await Promise.all([
        listJobs(date, date),
        listRoutes(),
        listDrivers(),
        listBuses(),
        listPlaces(),
        listChecks(date, date).catch(() => [] as TripCheck[]),
      ]);
      setChecks(c);
      setJobs(j);
      setRoutes(r);
      setDrivers(d);
      setBuses(b);
      setPlaces(p);
      setError("");
      const known = new Set(p.map((x) => x.key));
      findMissing(neededPlaces(date, j, r, d, b).filter((x) => !known.has(x.key)));
    } catch (e) {
      setError(`Couldn't load the map: ${(e as Error).message}`);
    }
    setLoaded(true);
  }, [date, findMissing]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  // Live clock: follow the time of day while "Now" is on.
  useEffect(() => {
    if (!live) return;
    const tick = () => setMins(sgMinutes());
    const t = setInterval(tick, 20_000);
    return () => clearInterval(t);
  }, [live]);

  const placeMap = useMemo(() => new Map<string, LatLng>(places.map((p) => [p.key, { lat: p.lat, lng: p.lng }])), [places]);
  const trips = useMemo(() => tripsForDate(date, jobs, routes, drivers), [date, jobs, routes, drivers]);
  const positions = useMemo(() => busPositions(trips, buses, drivers, placeMap, mins), [trips, buses, drivers, placeMap, mins]);
  const unassigned = trips.filter((t) => !t.cancelled && !t.bus && !t.driver_id);
  const driverName = useCallback((id: string | null) => drivers.find((d) => d.id === id)?.name ?? "", [drivers]);

  const markers: MapMarker[] = useMemo(
    () =>
      positions
        .filter((p): p is BusPosition & { at: LatLng } => !!p.at)
        .map((p) => ({ plate: p.plate, at: p.at, idle: p.idle || !p.trips.length, moving: p.moving, tooltip: tooltipHtml(p, driverName(p.driver_id)) })),
    [positions, driverName],
  );

  const sel = positions.find((p) => p.plate === selected) ?? null;
  const line = useMemo(() => {
    if (!sel) return [];
    return sel.trips.flatMap((t) => timedStops(t, placeMap).flatMap((s) => (s.pos ? [s.pos] : [])));
  }, [sel, placeMap]);

  const q = search.trim().toLowerCase();
  const listed = positions
    .filter((p) => !q || p.plate.toLowerCase().includes(q) || driverName(p.driver_id).toLowerCase().includes(q))
    .sort((a, b) => Number(a.idle) - Number(b.idle) || Number(b.moving) - Number(a.moving) || a.plate.localeCompare(b.plate));
  const offMap = positions.filter((p) => !p.at);
  const neededAll = useMemo(() => neededPlaces(date, jobs, routes, drivers, buses), [date, jobs, routes, drivers, buses]);
  const lost = neededAll.filter((x) => notFound.includes(x.key) && !placeMap.has(x.key));

  async function pin(at: LatLng) {
    if (!pinFor) return;
    const place: Place = { key: pinFor.key, lat: at.lat, lng: at.lng, label: pinFor.label, source: "manual" };
    try {
      await savePlace(place);
      setPlaces((p) => [...p.filter((x) => x.key !== place.key), place]);
      setPinFor(null);
    } catch (e) {
      setError(`Couldn't save the pin: ${(e as Error).message}`);
    }
  }

  function pickDate(d: string) {
    setDate(d);
    setSelected(null);
    if (d === today) {
      setLive(true);
      setMins(sgMinutes());
    } else {
      setLive(false);
    }
  }

  function bigScreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else root.current?.requestFullscreen?.();
  }

  const rel = relativeDay(date);

  return (
    <div className="mapview" ref={root}>
      <aside className="mapside" aria-label="Buses">
        <div>
          <div className="daytabs" role="group" aria-label="Pick a day">
            <button aria-pressed={date === today} onClick={() => pickDate(today)}>
              Today
            </button>
            <button aria-pressed={date === addDays(today, 1)} onClick={() => pickDate(addDays(today, 1))}>
              Tomorrow
            </button>
            <input type="date" value={date} onChange={(e) => e.target.value && pickDate(e.target.value)} aria-label="Other day" />
          </div>
        </div>

        <div>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
            <span className="clock">{minutesLabel(mins)}</span>
            {!(live && date === today) && (
              <button className="btn small" onClick={() => pickDate(today)}>
                Back to now
              </button>
            )}
          </div>
          <p className="note">
            {formatDate(date)}
            {rel && ` (${rel})`}
            {live && date === today ? " · live" : ""}
          </p>
          <input
            type="range"
            min={0}
            max={24 * 60 - 5}
            step={5}
            value={mins}
            onChange={(e) => {
              setLive(false);
              setMins(Number(e.target.value));
            }}
            aria-label="Time of day"
          />
          <p className="note">
            Drag to see where buses should be at another time. Positions come from the trips each driver was given, not from GPS. Drop-off
            times are estimates.
          </p>
        </div>

        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}

        {sel && (
          <BusDetail
            pos={sel}
            driver={drivers.find((d) => d.id === sel.driver_id)}
            places={placeMap}
            mins={mins}
            onClose={() => setSelected(null)}
            checks={{ date, today: date === today, byKey: new Map(checks.map((c) => [c.key, c])), drivers, onSaved: load }}
          />
        )}

        {finding > 0 && <p className="note">Finding {finding} place{finding === 1 ? "" : "s"} on the map…</p>}

        {unassigned.length > 0 && (
          <p className="banner error" style={{ margin: 0 }}>
            {unassigned.length} trip{unassigned.length === 1 ? " has" : "s have"} no driver or bus, so {unassigned.length === 1 ? "it isn't" : "they aren't"} on the map.{" "}
            <Link href="/dispatch">Open the board</Link>
          </p>
        )}

        {lost.length > 0 && (
          <section>
            <h2>Places we couldn&apos;t find</h2>
            <p className="note">Press “Pin on map”, then click the right spot on the map. It&apos;s remembered for next time.</p>
            <ul className="missing" style={{ paddingLeft: 18 }}>
              {lost.map((x) => (
                <li key={x.key}>
                  {x.label}
                  {x.postal && x.label !== x.postal ? ` (${x.postal})` : ""}{" "}
                  <button className="btn small" onClick={() => setPinFor(x)}>
                    Pin on map
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2 style={{ marginBottom: 6 }}>
            Buses <small style={{ fontWeight: 400, color: "var(--muted)" }}>{positions.filter((p) => p.trips.length).length} with trips · {positions.length} total</small>
          </h2>
          <input type="search" placeholder="Find a bus or driver" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Find a bus or driver" />
          {!loaded ? (
            <p className="note">Loading…</p>
          ) : listed.length === 0 ? (
            <p className="note">
              {positions.length ? "No bus matches that." : <>No buses or trips yet. Add buses on the <Link href="/dispatch/buses">Buses</Link> page and routes on the <Link href="/dispatch/routes">Routes</Link> page.</>}
            </p>
          ) : (
            <ul className="buslist" style={{ marginTop: 8 }}>
              {listed.map((p) => (
                <li key={p.plate} className={p.idle ? "idle" : ""}>
                  <button aria-pressed={p.plate === selected} onClick={() => setSelected(p.plate === selected ? null : p.plate)}>
                    <span className="plate">
                      <span className={`dot${p.idle ? " idle" : ""}`} />
                      {p.plate}
                    </span>
                    <span className="who">{driverName(p.driver_id)}</span>
                    <span className="state">
                      {p.state}
                      {!p.at && " · not on the map"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {offMap.length > 0 && (
            <p className="note" style={{ marginTop: 8 }}>
              {offMap.length} bus{offMap.length === 1 ? " isn't" : "es aren't"} on the map: idle buses need a “parks at” postal code on the{" "}
              <Link href="/dispatch/buses">Buses</Link> page, and some trip places may need pinning.
            </p>
          )}
        </section>
      </aside>

      <div className="mapmain">
        <BusMap
          markers={markers}
          selected={selected}
          onSelect={setSelected}
          pinning={!!pinFor}
          onPin={pin}
          line={line}
          fitSignal={fitSignal}
        />
        {pinFor ? (
          <div className="pinbar" role="status">
            <span>Click on the map where {pinFor.label} is</span>
            <button className="btn small" onClick={() => setPinFor(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="maptools">
            <button className="btn small" onClick={() => setFitSignal((n) => n + 1)}>
              Show all buses
            </button>
            <button className="btn small" onClick={bigScreen}>
              Big screen
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Every place the map needs today: trip stops and where idle buses park. */
function neededPlaces(date: string, jobs: Job[], routes: Route[], drivers: Driver[], buses: Bus[]): Needed[] {
  const out = new Map<string, Needed>();
  const add = (name: string | null, address: string | null, postal: string | null) => {
    const key = placeKey({ name, address, postal });
    if (!key || out.has(key)) return;
    const p = postal && /^\d{6}$/.test(postal) ? postal : null;
    out.set(key, { key, postal: p, text: [name, address].filter(Boolean).join(", ") || null, label: name || address || postal || key });
  };
  for (const j of jobs) {
    if (j.job_date !== date || j.cancelled_at) continue;
    add(j.pickup_name, j.pickup_address, j.pickup_postal);
    if (j.dropoff_name || j.dropoff_address || j.dropoff_postal) add(j.dropoff_name, j.dropoff_address, j.dropoff_postal);
  }
  for (const r of routes) for (const l of r.legs) for (const s of l.stops) if (r.active) add(s.name, s.address, s.postal);
  for (const b of buses) if (b.active && b.parks_postal) add(null, null, b.parks_postal);
  return [...out.values()];
}

function tooltipHtml(p: BusPosition, driver: string): string {
  const trips = p.trips.length
    ? `<ul>${p.trips.map((t) => `<li>${esc(minutesLabel(t.start))} ${esc(t.title)}: ${esc(t.stops.map((s) => s.label).join(" → "))}</li>`).join("")}</ul>`
    : "";
  return `<b>${esc(p.plate)}</b>${driver ? ` · ${esc(driver)}` : ""}<div>${esc(p.state)}</div>${trips}<div class="muted">Click for details</div>`;
}

type Checks = { date: string; today: boolean; byKey: Map<string, TripCheck>; drivers: Driver[]; onSaved: () => void };

function BusDetail({ pos, driver, places, mins, onClose, checks }: { pos: BusPosition; driver: Driver | undefined; places: Map<string, LatLng>; mins: number; onClose: () => void; checks: Checks }) {
  return (
    <section className="busdetail" aria-label={`Bus ${pos.plate}`}>
      <div className="head">
        <div>
          <h2>{pos.plate}</h2>
          <div>{driver ? driver.name : "No driver"}</div>
        </div>
        <button className="btn small" onClick={onClose}>
          Close
        </button>
      </div>
      <p style={{ margin: "8px 0 0", fontWeight: 600 }}>{pos.state}</p>
      {driver && waNumber(driver.phone) && (
        <div className="job-actions" style={{ marginTop: 8 }}>
          <a className="btn small" href={`tel:+${waNumber(driver.phone)}`}>
            Call {prettyPhone(driver.phone)}
          </a>
          <a className="btn small" href={`https://api.whatsapp.com/send?phone=${waNumber(driver.phone)}`} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
        </div>
      )}
      {pos.trips.length === 0 && <p className="note" style={{ marginTop: 8 }}>No trips this day.</p>}
      {pos.trips.map((t) => (
        <TripItem key={`${t.kind}-${t.id}-${t.start}`} trip={t} places={places} mins={mins} checks={checks} />
      ))}
      {pos.missing.length > 0 && <p className="warn">Not found on the map yet: {pos.missing.join(", ")}</p>}
    </section>
  );
}

function TripItem({ trip, places, mins, checks }: { trip: Trip; places: Map<string, LatLng>; mins: number; checks: Checks }) {
  const stops = timedStops(trip, places);
  const check = checks.byKey.get(checkKey(trip, checks.date));
  // Check-ins only make sense for today, against the real clock.
  const state = checks.today ? checkState(trip, check, sgMinutes()) : null;
  const end = stops[stops.length - 1]?.at ?? trip.start;
  const now = mins >= trip.start && mins <= end;
  return (
    <div className={`trip ${trip.tone}${now ? " now" : ""}`}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <strong>{trip.title}</strong>
        <span className={`pill ${trip.tone}`}>{trip.status}</span>
      </div>
      <div className="note">{trip.kind === "route" ? "Fixed route" : "Ad-hoc job"}</div>
      <ol>
        {stops.map((s, i) => (
          <li key={i}>
            <span className="t">
              {i === 0 ? "" : "~"}
              {minutesLabel(s.at)}
            </span>{" "}
            {s.stop.label}
          </li>
        ))}
      </ol>
      {state && (
        <>
          <span className={`pill ${state.tone}`}>{state.label}</span>
          <CheckButtons
            trip={trip}
            date={checks.date}
            check={check}
            driver={checks.drivers.find((d) => d.id === trip.driver_id)}
            state={state}
            onSaved={checks.onSaved}
            small
          />
        </>
      )}
    </div>
  );
}
