"use client";

import { useEffect, useMemo, useState } from "react";
import { deleteJob, saveJob, sendWa, waAutoOn, type JobInput } from "@/lib/dispatch/data";
import {
  jobSend,
  buildJobMessage,
  clashes,
  DETAIL_KEYS,
  driverRouteTimes,
  formatTime,
  emptyDetails,
  parseJobText,
  type Driver,
  type Job,
  type JobDetails,
  type Route,
  type TripType,
} from "@/lib/dispatch/logic";
import { applyCancel, applyEdit, markSent, openWhatsApp } from "./actions";

type Props = {
  job: Job | null; // null = new job
  date: string; // default date for a new job
  drivers: Driver[];
  allJobs: Job[];
  routes?: Route[];
  onClose: () => void;
  onSaved: () => void;
};

type Form = JobDetails & { driver_id: string | null };

function toForm(job: Job | null, date: string): Form {
  if (!job) return { ...emptyDetails(date), driver_id: null };
  const f = { driver_id: job.driver_id } as Form;
  for (const k of DETAIL_KEYS) (f as Record<string, unknown>)[k] = job[k];
  return f;
}

const s = (v: string | null | undefined) => v ?? "";
const n = (v: string) => (v.trim() === "" ? null : v.trim());

export default function JobEditor({ job, date, drivers, allJobs, routes = [], onClose, onSaved }: Props) {
  const [form, setForm] = useState<Form>(() => toForm(job, date));
  const [paste, setPaste] = useState("");
  const [found, setFound] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
      // Fill the bus from the driver's usual bus, unless staff typed a different one.
      bus: !f.bus || f.bus === prev?.usual_bus ? (next?.usual_bus ?? f.bus) : f.bus,
    }));
  }

  function fillFromPaste() {
    const { details, found: got } = parseJobText(paste);
    if (!got.length) {
      setFound("Couldn't read anything from that message. Fill in the boxes below by hand.");
      return;
    }
    setForm((f) => ({ ...f, ...details }));
    setFound(`Filled in: ${got.join(", ")}. Check every box below before saving.`);
  }

  const driver = drivers.find((d) => d.id === form.driver_id);
  const candidate: Job = useMemo(
    () => ({
      id: job?.id ?? "new",
      sent_at: job?.sent_at ?? null,
      sent_snapshot: job?.sent_snapshot ?? null,
      confirmed_at: job?.confirmed_at ?? null,
      cancelled_at: job?.cancelled_at ?? null,
      notify_queue: job?.notify_queue ?? [],
      ...form,
    }),
    [form, job],
  );
  const preview = buildJobMessage(
    candidate.sent_snapshot?.driver_id === candidate.driver_id ? candidate : { ...candidate, sent_snapshot: null },
    driver,
  );
  const warnings = clashes(candidate, allJobs);
  const routeTimes = driverRouteTimes(form.driver_id, form.job_date, routes);
  const sentToOther = job?.sent_snapshot?.driver_id && job.sent_snapshot.driver_id !== form.driver_id;
  const oldDriver = sentToOther ? drivers.find((d) => d.id === job!.sent_snapshot!.driver_id) : undefined;

  function problem(): string {
    if (!form.job_date) return "Enter the date.";
    if (!form.pickup_time) return "Enter the pickup time.";
    if (!form.pickup_name && !form.pickup_address && !form.pickup_postal) return "Enter where to pick up.";
    if ((form.trip_type === "return" || form.trip_type === "charter") && !form.return_time) {
      return form.trip_type === "return" ? "Enter the return pickup time." : "Enter when the charter ends.";
    }
    return "";
  }

  async function save(send: boolean) {
    const p = problem();
    if (p) {
      setError(p);
      return;
    }
    if (send && !driver) {
      setError("Pick a driver before sending.");
      return;
    }
    const input: JobInput = applyEdit(job, {
      ...(job ?? { sent_at: null, sent_snapshot: null, confirmed_at: null, cancelled_at: null, notify_queue: [] }),
      ...form,
      return_time: form.trip_type === "one_way" ? null : form.return_time,
    });
    if (send && driver && waAutoOn()) {
      // Automatic WhatsApp: save first so the job has its id for the driver's buttons, then send, then mark sent.
      setBusy(true);
      try {
        const saved = await saveJob(input);
        const error = await sendWa(driver.id, jobSend(saved));
        if (error) {
          setError(`Saved, but couldn't send automatically: ${error}. Use "Copy message" on the board and send it by hand.`);
          setBusy(false);
          return;
        }
        await saveJob(markSent(saved));
        onSaved();
      } catch (e) {
        setError(`Couldn't save: ${(e as Error).message}`);
        setBusy(false);
      }
      return;
    }
    let toSave = input;
    if (send && driver) {
      const msgJob = { ...(input as Job), id: job?.id ?? "new" };
      openWhatsApp(driver.phone, buildJobMessage(msgJob, driver));
      toSave = markSent(msgJob);
      if (!job) delete (toSave as JobInput).id;
    }
    setBusy(true);
    try {
      await saveJob(toSave);
      onSaved();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  async function cancelJob() {
    if (!job) return;
    if (!confirm("Cancel this job? If a driver was already sent it, the board will remind you to tell them.")) return;
    setBusy(true);
    try {
      await saveJob(applyCancel(job));
      onSaved();
    } catch (e) {
      setError(`Couldn't cancel: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  async function remove() {
    if (!job) return;
    if (!confirm("Delete this job for good? Use this only for a job entered by mistake.")) return;
    setBusy(true);
    try {
      await deleteJob(job.id);
      onSaved();
    } catch (e) {
      setError(`Couldn't delete: ${(e as Error).message}`);
      setBusy(false);
    }
  }

  const activeDrivers = drivers.filter((d) => d.active || d.id === form.driver_id);

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section className="panel" role="dialog" aria-modal="true" aria-label={job ? "Edit job" : "New job"}>
        <div className="panel-head">
          <h2>{job ? (job.cancelled_at ? "Cancelled job" : "Edit job") : "New job"}</h2>
          <button className="btn small" onClick={onClose}>
            Close
          </button>
        </div>

        <fieldset className="paste">
          <legend>Paste your usual job message (optional)</legend>
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={"03 Dec (Thursday) 星期四\n3.45pm (18pax) 1way\nFrom: School name, address (649075)\nTo: Place, address (139989)\nTeacher in charge: Name / HP: 9123 4567"}
          />
          <div className="job-actions">
            <button className="btn" type="button" onClick={fillFromPaste} disabled={!paste.trim()}>
              Fill in the boxes from this message
            </button>
          </div>
          {found && <p className="found">{found}</p>}
        </fieldset>

        <fieldset>
          <legend>When</legend>
          <div className="grid">
            <label className="field">
              Date
              <input type="date" value={form.job_date} onChange={(e) => set("job_date", e.target.value)} />
            </label>
            <label className="field">
              Pickup time
              <input type="time" value={form.pickup_time} onChange={(e) => set("pickup_time", e.target.value)} />
            </label>
            <label className="field">
              Trip
              <select value={form.trip_type} onChange={(e) => set("trip_type", e.target.value as TripType)}>
                <option value="one_way">One way</option>
                <option value="return">Return trip</option>
                <option value="charter">Charter (hourly)</option>
              </select>
            </label>
            {form.trip_type !== "one_way" && (
              <label className="field">
                {form.trip_type === "return" ? "Return pickup time" : "Charter ends"}
                <input type="time" value={s(form.return_time)} onChange={(e) => set("return_time", n(e.target.value))} />
              </label>
            )}
            <label className="field">
              Passengers
              <input
                type="number"
                min={1}
                inputMode="numeric"
                value={form.pax ?? ""}
                onChange={(e) => set("pax", e.target.value ? Number(e.target.value) : null)}
              />
            </label>
            <label className="field">
              Customer <span className="hint">Who booked, for your records</span>
              <input value={s(form.customer)} onChange={(e) => set("customer", n(e.target.value))} />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Pickup</legend>
          <div className="grid">
            <label className="field">
              Place
              <input value={s(form.pickup_name)} onChange={(e) => set("pickup_name", n(e.target.value))} placeholder="OWIS" />
            </label>
            <label className="field">
              Postal code <span className="hint">Makes the map link exact</span>
              <input
                inputMode="numeric"
                maxLength={6}
                value={s(form.pickup_postal)}
                onChange={(e) => set("pickup_postal", n(e.target.value.replace(/\D/g, "")))}
              />
            </label>
            <label className="field wide">
              Address
              <input value={s(form.pickup_address)} onChange={(e) => set("pickup_address", n(e.target.value))} />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Drop-off</legend>
          <div className="grid">
            <label className="field">
              Place
              <input value={s(form.dropoff_name)} onChange={(e) => set("dropoff_name", n(e.target.value))} />
            </label>
            <label className="field">
              Postal code
              <input
                inputMode="numeric"
                maxLength={6}
                value={s(form.dropoff_postal)}
                onChange={(e) => set("dropoff_postal", n(e.target.value.replace(/\D/g, "")))}
              />
            </label>
            <label className="field wide">
              Address
              <input value={s(form.dropoff_address)} onChange={(e) => set("dropoff_address", n(e.target.value))} />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Contact on site</legend>
          <div className="grid">
            <label className="field">
              Name
              <input value={s(form.contact_name)} onChange={(e) => set("contact_name", n(e.target.value))} />
            </label>
            <label className="field">
              Phone
              <input
                inputMode="tel"
                value={s(form.contact_phone)}
                onChange={(e) => set("contact_phone", n(e.target.value))}
              />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Driver and bus</legend>
          <div className="grid">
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
            <label className="field wide">
              Notes for the driver
              <textarea value={s(form.notes)} onChange={(e) => set("notes", n(e.target.value))} />
            </label>
          </div>
          {warnings.map((w) => (
            <p key={w} className="warn">
              ⚠ {w}
            </p>
          ))}
          {routeTimes.length > 0 && (
            <p className="warn">
              ⚠ {driver?.name} also has a fixed route this day:{" "}
              {routeTimes.map((t) => `${formatTime(t.time)} ${t.label}`).join("; ")}. Check the times don&apos;t overlap.
            </p>
          )}
          {sentToOther && (
            <p className="warn">
              ⚠ This job was already sent to {oldDriver?.name ?? "another driver"}. After you save, the board will remind
              you to tell them it&apos;s off.
            </p>
          )}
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
            <button className="btn primary" onClick={() => save(true)} disabled={busy || !driver || !!job?.cancelled_at}>
              Save and send on WhatsApp
            </button>
            <button className="btn" onClick={() => save(false)} disabled={busy}>
              Save without sending
            </button>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {job && !job.cancelled_at && (
              <button className="btn danger" onClick={cancelJob} disabled={busy}>
                Cancel job
              </button>
            )}
            {job && !job.sent_at && !job.sent_snapshot && !job.notify_queue.length && (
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
