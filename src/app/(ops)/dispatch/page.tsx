"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import JobEditor from "@/components/dispatch/JobEditor";
import TripChecks from "@/components/dispatch/TripChecks";
import {
  clearNotify,
  jobMessage,
  markConfirmed,
  markSent,
  offMessage,
  deliver,
} from "@/components/dispatch/actions";
import { listChecks, listDrivers, listJobs, listRoutes, saveJob } from "@/lib/dispatch/data";
import {
  addDays,
  changedFields,
  checkKey,
  checkState,
  jobOffSend,
  jobSend,
  clashes,
  formatDate,
  formatTime,
  jobState,
  prettyPhone,
  relativeDay,
  routeState,
  sgMinutes,
  sgToday,
  tripsForDate,
  tripLabel,
  waNumber,
  type Driver,
  type Job,
  type Route,
  type Tone,
  type TripCheck,
} from "@/lib/dispatch/logic";

export default function BoardPage() {
  return (
    <Shell>
      <Board />
    </Shell>
  );
}

const AHEAD_DAYS = 30;

function Board() {
  const today = sgToday();
  const [day, setDay] = useState(today);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [checks, setChecks] = useState<TripCheck[]>([]);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<Job | "new" | null>(null);
  const [, setTick] = useState(0);

  const from = day < addDays(today, -1) ? day : addDays(today, -1);
  const to = day > addDays(today, AHEAD_DAYS) ? day : addDays(today, AHEAD_DAYS);

  const load = useCallback(async () => {
    try {
      const [j, d, r, c] = await Promise.all([
        listJobs(from, to),
        listDrivers(),
        listRoutes().catch(() => [] as Route[]),
        listChecks(today, today).catch(() => [] as TripCheck[]),
      ]);
      setJobs(j);
      setDrivers(d);
      setRoutes(r);
      setChecks(c);
      setError("");
    } catch (e) {
      setError(`Couldn't load the board: ${(e as Error).message}`);
    }
    setLoaded(true);
  }, [from, to, today]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    // Refresh every minute: picks up other staff's changes and turns late replies red.
    const t = setInterval(() => {
      setTick((n) => n + 1);
      load();
    }, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function update(next: Job) {
    try {
      await saveJob(next);
      await load();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
    }
  }

  const now = new Date();
  const dayJobs = useMemo(
    () => jobs.filter((j) => j.job_date === day).sort((a, b) => a.pickup_time.localeCompare(b.pickup_time)),
    [jobs, day],
  );
  const attention = jobs
    .filter((j) => j.job_date !== day && j.job_date >= today && jobState(j, now).tone === "red")
    .sort((a, b) => (a.job_date + a.pickup_time).localeCompare(b.job_date + b.pickup_time));

  const routesRed = routes.filter((r) => (r.active || r.notify_queue.length) && routeState(r, now).tone === "red").length;
  const nowMins = sgMinutes(now);
  const todayTrips = tripsForDate(today, jobs, routes, drivers, now);
  const checkByKey = new Map(checks.map((c) => [c.key, c]));
  const checkNow = todayTrips.filter((t) => !t.cancelled && checkState(t, checkByKey.get(checkKey(t, today)), nowMins).tone === "red").length;
  const tally = (tone: Tone) => dayJobs.filter((j) => jobState(j, now).tone === tone).length;
  const rel = relativeDay(day);

  return (
    <>
      <div className="toolbar">
        <div className="daytabs" role="group" aria-label="Pick a day">
          <button aria-pressed={day === today} onClick={() => setDay(today)}>
            Today
          </button>
          <button aria-pressed={day === addDays(today, 1)} onClick={() => setDay(addDays(today, 1))}>
            Tomorrow
          </button>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Other day" />
        </div>
        <span className="spacer" />
        <button className="btn primary" onClick={() => setEditing("new")}>
          + New job
        </button>
      </div>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      {routesRed > 0 && (
        <p className="banner error">
          {routesRed} fixed route{routesRed === 1 ? " needs" : "s need"} action (not sent, changed or no reply).{" "}
          <Link href="/dispatch/routes">Open fixed routes</Link>
        </p>
      )}

      {attention.length > 0 && (
        <>
          <h2 className="section-title">
            Needs attention on other days <small>{attention.length}</small>
          </h2>
          {attention.map((j) => (
            <JobCard key={j.id} job={j} jobs={jobs} drivers={drivers} showDate onEdit={setEditing} onUpdate={update} />
          ))}
        </>
      )}

      <h2 className="section-title">
        {formatDate(day)} {rel && <small>{rel}</small>}
      </h2>
      <div className="counts">
        <div className="count red">
          <b>{tally("red")}</b>
          <span>Need action now</span>
        </div>
        <div className="count amber">
          <b>{tally("amber")}</b>
          <span>Waiting</span>
        </div>
        <div className="count green">
          <b>{tally("green")}</b>
          <span>Confirmed</span>
        </div>
        <div className="count">
          <b>{dayJobs.filter((j) => !j.cancelled_at).length}</b>
          <span>Jobs this day</span>
        </div>
        {day === today && (
          <div className="count red">
            <b>{checkNow}</b>
            <span>On-the-way checks due</span>
          </div>
        )}
      </div>

      {day === today && loaded && (
        <TripChecks date={today} trips={todayTrips} checks={checks} drivers={drivers} nowMinutes={nowMins} onSaved={load} />
      )}

      {day === today && <h2 className="section-title">Ad-hoc jobs today</h2>}

      {!loaded ? (
        <p className="empty">Loading…</p>
      ) : dayJobs.length === 0 ? (
        <p className="empty">No jobs on this day. Press “+ New job” to add one.</p>
      ) : (
        dayJobs.map((j) => (
          <JobCard key={j.id} job={j} jobs={jobs} drivers={drivers} onEdit={setEditing} onUpdate={update} />
        ))
      )}

      {editing && (
        <JobEditor
          job={editing === "new" ? null : editing}
          date={day}
          drivers={drivers}
          allJobs={jobs}
          routes={routes}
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

type CardProps = {
  job: Job;
  jobs: Job[];
  drivers: Driver[];
  showDate?: boolean;
  onEdit: (j: Job) => void;
  onUpdate: (j: Job) => void;
};

function JobCard({ job, jobs, drivers, showDate, onEdit, onUpdate }: CardProps) {
  const state = jobState(job);
  const driver = drivers.find((d) => d.id === job.driver_id);
  const warnings = clashes(job, jobs);
  const changed = changedFields(job, job.sent_snapshot).length > 0;
  const [copied, setCopied] = useState(false);

  function send() {
    if (!driver) return;
    void deliver(driver, jobMessage(job, drivers), jobSend(job)).then((error) => {
      if (!error) onUpdate(markSent(job));
    });
  }

  function resend() {
    if (!driver) return;
    void deliver(driver, jobMessage(job, drivers), jobSend(job));
  }

  async function copy() {
    await navigator.clipboard.writeText(jobMessage(job, drivers));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const from = job.pickup_name || job.pickup_address || job.pickup_postal || "?";
  const to = job.dropoff_name || job.dropoff_address || job.dropoff_postal;

  return (
    <article className={`job ${state.tone}`}>
      <div className="job-head">
        <span className="job-time">{formatTime(job.pickup_time)}</span>
        {showDate && (
          <span className="job-date">
            {formatDate(job.job_date)} {relativeDay(job.job_date) && `(${relativeDay(job.job_date)})`}
          </span>
        )}
        <span className={`pill ${state.tone}`}>{state.label}</span>
      </div>
      <div className="job-route">
        <strong>{from}</strong>
        {to && (
          <>
            <span className="arrow">→</span>
            <strong>{to}</strong>
          </>
        )}
      </div>
      <div className="job-meta">
        <span>
          Driver: <strong>{driver ? driver.name : "not chosen"}</strong>
        </span>
        {job.bus && (
          <span>
            Bus: <strong>{job.bus}</strong>
          </span>
        )}
        <span>
          {job.pax ? `${job.pax} pax · ` : ""}
          {tripLabel(job.trip_type)}
          {job.return_time ? ` (${job.trip_type === "return" ? "return" : "ends"} ${formatTime(job.return_time)})` : ""}
        </span>
        {job.customer && <span>{job.customer}</span>}
      </div>
      {state.detail && <p className={`job-detail ${state.tone}`}>{state.detail}</p>}
      {warnings.map((w) => (
        <p key={w} className="warn">
          ⚠ {w}
        </p>
      ))}

      <div className="job-actions">
        {job.notify_queue.map((item) => {
          const d = drivers.find((x) => x.id === item.driver_id);
          return (
            <button
              key={item.driver_id}
              className="btn primary"
              onClick={() => {
                if (!d) return onUpdate(clearNotify(job, item.driver_id));
                void deliver(d, offMessage(item, drivers), jobOffSend(item)).then((error) => {
                  if (!error) onUpdate(clearNotify(job, item.driver_id));
                });
              }}
            >
              Tell {d?.name ?? "driver"} it&apos;s off (WhatsApp)
            </button>
          );
        })}
        {!job.cancelled_at && driver && (!job.sent_at || changed) && (
          <button className="btn primary" onClick={send}>
            {job.sent_at ? "Send the change on WhatsApp" : `Send to ${driver.name} on WhatsApp`}
          </button>
        )}
        {!job.cancelled_at && state.key === "waiting" && (
          <button className="btn primary" onClick={() => onUpdate(markConfirmed(job))}>
            Driver replied OK
          </button>
        )}
        {!job.cancelled_at && driver && (state.key === "waiting" || state.key === "confirmed") && (
          <button className="btn" onClick={resend}>
            Send again
          </button>
        )}
        {driver && waNumber(driver.phone) && !job.cancelled_at && (
          <a className="btn" href={`tel:+${waNumber(driver.phone)}`}>
            Call {prettyPhone(driver.phone)}
          </a>
        )}
        {driver && !job.cancelled_at && (
          <button className="btn" onClick={copy}>
            {copied ? "Copied" : "Copy message"}
          </button>
        )}
        <button className="btn" onClick={() => onEdit(job)}>
          {job.cancelled_at ? "View" : "Edit"}
        </button>
      </div>
    </article>
  );
}
