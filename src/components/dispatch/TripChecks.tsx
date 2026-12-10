"use client";

// "On the way" and "Passengers on board" for today's trips (ad-hoc jobs and fixed routes).
// Until WhatsApp replies come in automatically, staff ask the driver and tap the button when they answer.
import { useState } from "react";
import { saveCheck } from "@/lib/dispatch/data";
import {
  checkKey,
  checkState,
  minutesLabel,
  prettyPhone,
  waNumber,
  whatsappLink,
  type CheckState,
  type Driver,
  type Trip,
  type TripCheck,
} from "@/lib/dispatch/logic";

export function askOnWayText(trip: Trip, driver: Driver | undefined): string {
  const from = trip.stops[0]?.label ?? "the pickup";
  return [
    `Hi ${driver?.name ?? ""}, are you on the way to *${from}* for the *${minutesLabel(trip.start)}* pickup (${trip.title})?`,
    `请问您已经出发去 ${from} 了吗？（${minutesLabel(trip.start)} 接载）`,
    "",
    "Please reply *ON THE WAY* when you have left, and *ON BOARD* when the passengers are on the bus.",
  ].join("\n");
}

type ButtonsProps = {
  trip: Trip;
  date: string;
  check: TripCheck | undefined;
  driver: Driver | undefined;
  state: CheckState;
  onSaved: () => void;
  small?: boolean;
};

export function CheckButtons({ trip, date, check, driver, state, onSaved, small }: ButtonsProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const size = small ? " small" : "";

  async function mark(patch: Partial<TripCheck>) {
    setBusy(true);
    setError("");
    try {
      await saveCheck({
        key: checkKey(trip, date),
        run_date: date,
        driver_id: trip.driver_id,
        on_way_at: check?.on_way_at ?? null,
        onboard_at: check?.onboard_at ?? null,
        ...patch,
      });
      onSaved();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  const now = () => new Date().toISOString();
  const phone = driver ? waNumber(driver.phone) : "";
  return (
    <>
      <div className="job-actions">
        {!check?.on_way_at && !check?.onboard_at && (
          <button className={`btn primary${size}`} disabled={busy} onClick={() => mark({ on_way_at: now() })}>
            Driver is on the way
          </button>
        )}
        {!check?.onboard_at && (
          <button
            className={`btn${check?.on_way_at ? " primary" : ""}${size}`}
            disabled={busy}
            onClick={() => mark({ onboard_at: now(), on_way_at: check?.on_way_at ?? now() })}
          >
            Passengers on board
          </button>
        )}
        {phone && !check?.onboard_at && (state.key === "due" || state.key === "late" || state.key === "later") && (
          <a className={`btn${size}`} href={whatsappLink(driver!.phone, askOnWayText(trip, driver))} target="_blank" rel="noopener noreferrer">
            Ask on WhatsApp
          </a>
        )}
        {phone && (
          <a className={`btn${size}`} href={`tel:+${phone}`}>
            Call {prettyPhone(driver!.phone)}
          </a>
        )}
        {(check?.on_way_at || check?.onboard_at) && (
          <button className={`btn link${size}`} disabled={busy} onClick={() => mark({ on_way_at: null, onboard_at: null })}>
            Undo
          </button>
        )}
      </div>
      {error && <p className="warn">{error}</p>}
    </>
  );
}

type ListProps = {
  date: string;
  trips: Trip[];
  checks: TripCheck[];
  drivers: Driver[];
  nowMinutes: number;
  onSaved: () => void;
};

/** Today's check-ins: what needs a call now first, the rest folded away. */
export default function TripChecks({ date, trips, checks, drivers, nowMinutes, onSaved }: ListProps) {
  const [showAll, setShowAll] = useState(false);
  const byKey = new Map(checks.map((c) => [c.key, c]));
  const rows = trips
    .filter((t) => !t.cancelled)
    .map((t) => {
      const check = byKey.get(checkKey(t, date));
      return { t, check, state: checkState(t, check, nowMinutes) };
    });
  const active = rows.filter((r) => r.state.key === "due" || r.state.key === "late" || r.state.key === "waiting_pax" || r.state.key === "on_way");
  const done = rows.filter((r) => r.state.key === "onboard").length;
  const shown = showAll ? rows : active;

  return (
    <section aria-labelledby="checks-title">
      <h2 className="section-title" id="checks-title">
        On-the-way checks <small>{rows.length} trips today · {done} with passengers on board</small>
      </h2>
      {shown.length === 0 ? (
        <p className="empty">
          {rows.length === 0
            ? "No trips today."
            : "Nothing to check right now. Each trip shows up here 60 minutes before its pickup."}
        </p>
      ) : (
        shown.map(({ t, check, state }) => {
          const driver = drivers.find((d) => d.id === t.driver_id);
          return (
            <article key={checkKey(t, date)} className={`job check ${state.tone}`}>
              <div className="job-head">
                <span className="job-time">{minutesLabel(t.start)}</span>
                <span className={`pill ${state.tone}`}>{state.label}</span>
                <span className="job-date">{t.kind === "route" ? "Fixed route" : "Ad-hoc job"}</span>
              </div>
              <div className="job-route">
                <strong>{t.stops[0]?.label}</strong>
                {t.stops.length > 1 && (
                  <>
                    <span className="arrow">→</span>
                    <strong>{t.stops[t.stops.length - 1].label}</strong>
                  </>
                )}
              </div>
              <div className="job-meta">
                <span>
                  Driver: <strong>{driver ? driver.name : "not chosen"}</strong>
                </span>
                {t.bus && (
                  <span>
                    Bus: <strong>{t.bus}</strong>
                  </span>
                )}
                <span>{t.title}</span>
              </div>
              <CheckButtons trip={t} date={date} check={check} driver={driver} state={state} onSaved={onSaved} />
            </article>
          );
        })
      )}
      {rows.length > 0 && (
        <button className="btn small" style={{ marginTop: 4 }} onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show only trips to check now" : `Show all ${rows.length} trips today`}
        </button>
      )}
    </section>
  );
}
