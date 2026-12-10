"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import { listChecks, listDrivers, listJobs, listRoutes } from "@/lib/dispatch/data";
import {
  addDays,
  formatDate,
  formatTime,
  monthDays,
  payCounts,
  routeRunsOn,
  sgToday,
  tripLabel,
  type Driver,
  type Job,
  type Route,
  type TripCheck,
} from "@/lib/dispatch/logic";

export default function TripCountsPage() {
  return (
    <Shell>
      <TripCounts />
    </Shell>
  );
}

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return addDays(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01`, -1);
}

function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

type Line = { date: string; time: string; kind: string; what: string; checked: string };

function TripCounts() {
  const today = sgToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [jobs, setJobs] = useState<Job[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [checks, setChecks] = useState<TripCheck[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const first = `${month}-01`;
  const last = monthEnd(month);
  const upTo = last < today ? last : today;

  const load = useCallback(async () => {
    try {
      const [j, r, d, c] = await Promise.all([listJobs(first, last), listRoutes(), listDrivers(), listChecks(first, last)]);
      setJobs(j);
      setRoutes(r);
      setDrivers(d);
      setChecks(c);
      setError("");
    } catch (e) {
      setError(`Couldn't load trips: ${(e as Error).message}`);
    }
    setLoaded(true);
  }, [first, last]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const name = useCallback((id: string) => drivers.find((d) => d.id === id)?.name ?? "Driver no longer on the list", [drivers]);
  const rows = useMemo(
    () => payCounts(month, jobs, routes, checks, upTo).sort((a, b) => name(a.driver_id).localeCompare(name(b.driver_id))),
    [month, jobs, routes, checks, upTo, name],
  );
  const total = rows.reduce(
    (t, r) => ({ jobs: t.jobs + r.jobs, jobTrips: t.jobTrips + r.jobTrips, routeRuns: t.routeRuns + r.routeRuns, onboard: t.onboard + r.onboard }),
    { jobs: 0, jobTrips: 0, routeRuns: 0, onboard: 0 },
  );

  /** Every trip one driver did this month, for checking a pay query. */
  function linesFor(driverId: string): Line[] {
    const byKey = new Map(checks.map((c) => [c.key, c]));
    const out: Line[] = [];
    for (const j of jobs) {
      if (j.driver_id !== driverId || j.cancelled_at || !j.job_date.startsWith(month) || j.job_date > upTo) continue;
      const where = [j.pickup_name || j.pickup_postal, j.dropoff_name || j.dropoff_postal].filter(Boolean).join(" → ");
      const back = j.return_time ? ` (${j.trip_type === "return" ? "return" : "until"} ${formatTime(j.return_time)})` : "";
      const tick = checks.some((c) => c.key.startsWith(`job:${j.id}:`) && c.onboard_at);
      out.push({ date: j.job_date, time: j.pickup_time, kind: `Ad-hoc, ${tripLabel(j.trip_type).toLowerCase()}`, what: `${j.customer ? `${j.customer}: ` : ""}${where}${back}`, checked: tick ? "Yes" : "" });
    }
    for (const date of monthDays(month, upTo)) {
      for (const r of routes) {
        if (!routeRunsOn(r, date) || (r.created_at && date < sgToday(new Date(r.created_at)))) continue;
        r.legs.forEach((leg, i) => {
          if (!leg.time) return;
          const check = byKey.get(`route:${r.id}#${i}:${date}`);
          if ((check?.driver_id ?? r.driver_id) !== driverId) return;
          const where = leg.stops.map((s) => s.name || s.postal).filter(Boolean).join(" → ");
          out.push({ date, time: leg.time, kind: "Fixed route", what: `${r.name}: ${where}`, checked: check?.onboard_at ? "Yes" : "" });
        });
      }
    }
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  function download() {
    const esc = (v: string | number) => {
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = ["Driver", "Usual bus", "Ad-hoc jobs", "Ad-hoc trips", "Fixed-route trips", "Total trips", "Days with trips", "Passengers-on-board taps"];
    const body = rows.map((r) => {
      const d = drivers.find((x) => x.id === r.driver_id);
      return [name(r.driver_id), d?.usual_bus ?? "", r.jobs, r.jobTrips, r.routeRuns, r.jobTrips + r.routeRuns, r.days, r.onboard];
    });
    const detail: (string | number)[][] = [[], ["Every trip"], ["Driver", "Date", "Time", "Type", "Trip", "Passengers on board"]];
    for (const r of rows) for (const l of linesFor(r.driver_id)) detail.push([name(r.driver_id), l.date, formatTime(l.time), l.kind, l.what, l.checked]);
    const csv = [[`Trip counts ${monthName(month)}${upTo < last ? ` (up to ${formatDate(upTo)})` : ""}`], head, ...body, ...detail]
      .map((line) => line.map(esc).join(","))
      .join("\r\n");
    // The BOM makes Excel read Chinese names correctly.
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Trip counts ${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <div className="toolbar">
        <h1>Trip counts</h1>
        <span className="spacer" />
        <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Month" className="month-pick" />
        <button className="btn primary" onClick={download} disabled={!rows.length}>
          Download for Excel
        </button>
      </div>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      <div className="counts">
        <div className="count">
          <b>{total.jobTrips + total.routeRuns}</b>
          <span>Trips in {monthName(month)}</span>
        </div>
        <div className="count">
          <b>{total.jobs}</b>
          <span>Ad-hoc jobs</span>
        </div>
        <div className="count">
          <b>{total.routeRuns}</b>
          <span>Fixed-route trips</span>
        </div>
        <div className="count green">
          <b>{total.onboard}</b>
          <span>Passengers-on-board taps</span>
        </div>
      </div>

      <p className="hint" style={{ margin: "0 0 14px" }}>
        {upTo < last ? `Counted up to today, ${formatDate(upTo)}. ` : ""}
        Ad-hoc jobs count for the driver on the job; a return job is two trips. Fixed-route trips count every day the route runs, minus its
        days off, for the driver who checked in that day, or else the route&apos;s driver. Click a driver to see every trip.
      </p>

      {!loaded ? (
        <p className="empty">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="empty">No trips in {monthName(month)} yet.</p>
      ) : (
        <div className="table-scroll">
          <table className="list counts-table">
            <thead>
              <tr>
                <th>Driver</th>
                <th>Ad-hoc jobs</th>
                <th>Ad-hoc trips</th>
                <th>Fixed-route trips</th>
                <th>Total trips</th>
                <th>Days</th>
                <th>On-board taps</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <DriverRow key={r.driver_id} name={name(r.driver_id)} row={r} open={open === r.driver_id} onToggle={() => setOpen(open === r.driver_id ? null : r.driver_id)} lines={open === r.driver_id ? linesFor(r.driver_id) : []} />
              ))}
              <tr className="total">
                <td>All drivers</td>
                <td>{total.jobs}</td>
                <td>{total.jobTrips}</td>
                <td>{total.routeRuns}</td>
                <td>{total.jobTrips + total.routeRuns}</td>
                <td></td>
                <td>{total.onboard}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function DriverRow({ name, row, open, onToggle, lines }: { name: string; row: ReturnType<typeof payCounts>[number]; open: boolean; onToggle: () => void; lines: Line[] }) {
  return (
    <>
      <tr>
        <td>
          <button className="btn link" onClick={onToggle} aria-expanded={open}>
            {open ? "▾" : "▸"} {name}
          </button>
        </td>
        <td>{row.jobs}</td>
        <td>{row.jobTrips}</td>
        <td>{row.routeRuns}</td>
        <td>
          <strong>{row.jobTrips + row.routeRuns}</strong>
        </td>
        <td>{row.days}</td>
        <td>{row.onboard}</td>
      </tr>
      {open && (
        <tr className="detail">
          <td colSpan={7}>
            <ol className="trip-lines">
              {lines.map((l, i) => (
                <li key={i}>
                  <span className="t">
                    {formatDate(l.date)} · {formatTime(l.time)}
                  </span>
                  <span>
                    {l.kind}: {l.what}
                  </span>
                  {l.checked && <span className="pill green">On board</span>}
                </li>
              ))}
            </ol>
          </td>
        </tr>
      )}
    </>
  );
}
