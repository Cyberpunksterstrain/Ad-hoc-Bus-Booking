"use client";

import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import { addBuses, addDrivers, deleteDrivers, listBuses, saveBus, listDrivers, listJobs, listRoutes, saveDriver, saveJob, saveRoute } from "@/lib/dispatch/data";
import { addDays, normPlate, prettyPhone, sgToday, waNumber, type Bus, type Driver } from "@/lib/dispatch/logic";

export default function DriversPage() {
  return (
    <Shell>
      <Drivers />
    </Shell>
  );
}

type Row = Omit<Driver, "id"> & { id?: string };
type Vehicle = { plate: string; seats: number | null };
const blank: Row = { name: "", phone: "", usual_bus: "", notes: "", active: true };

const PHONE = /(?:\+?65[\s-]?)?([3689]\d{3})[\s-]?(\d{4})/;
const PLATE = /^[A-Z]{1,3}\d{1,4}[A-Z]?$/;
const HEADING = /^(no\.?|seats?|seater|vehicle( no\.?| number)?|bus( no\.?| number)?|previous no\.?|(driver )?name|driver|h\/?p( no\.?)?|(hand)?phone( no\.?| number)?|mobile( no\.?| number)?|whatsapp)$/i;

// Excel sometimes carries invisible formatting characters next to phone numbers.
function tidy(v: string): string {
  return v.replace(/\p{Cf}/gu, "").trim();
}

/** A row copied from the Excel list: No. | Seater | Vehicle No. | Previous No. | Driver Name | H/P No.,
 *  often two sets side by side. Each phone cell closes one driver; the first plate before it is the bus. */
function readExcelRow(raw: string, ok: Row[], bad: string[], vehicles: Vehicle[]) {
  let plates: string[] = [];
  let name = "";
  let lastNumber: number | null = null;
  const missingPhone = () => {
    if (name && !/^(scrap|under tp)$/i.test(name)) bad.push(`${name} (${plates[0] ?? "no bus"}): no phone number`);
  };
  let afterSeats = false; // a plate right after a seat count is a new vehicle, not a "Previous No."
  for (const part of raw.split("\t")) {
    const cell = tidy(part);
    if (!cell) continue;
    const phone = cell.match(PHONE);
    const plateish = cell.split(/\s*\/\s*/).map((x) => x.replace(/\s+/g, "").toUpperCase());
    const isNumber = /^[\d.]+$/.test(cell);
    if (phone && !/[a-z]{3,}/i.test(cell.replace(PHONE, ""))) {
      if (name) ok.push({ name, phone: phone[1] + phone[2], usual_bus: plates[0] ?? null, notes: null, active: true });
      plates = [];
      name = "";
    } else if (plateish.every((x) => PLATE.test(x))) {
      if (name || afterSeats) {
        missingPhone();
        plates = [];
        name = "";
      }
      // The current vehicle comes right after its seat count; it goes on the Buses list too.
      if (afterSeats || !plates.length) vehicles.push({ plate: plateish[0], seats: afterSeats ? lastNumber : null });
      plates.push(plateish[0]);
    } else if (/[a-z]/i.test(cell) && !/^\(.*\)$/.test(cell) && !HEADING.test(cell)) {
      name = cell;
    }
    afterSeats = isNumber;
    if (isNumber) lastNumber = Math.round(Number(cell)) || null;
  }
  missingPhone();
}

// "Tan Ah Huat, 9123 4567, PC1234A" -> driver. One per line; bus is optional. Rows copied from Excel work too.
function readList(text: string): { ok: Row[]; bad: string[]; vehicles: Vehicle[] } {
  const ok: Row[] = [];
  const bad: string[] = [];
  const vehicles: Vehicle[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = tidy(raw);
    if (!line) continue;
    if (raw.includes("\t")) {
      readExcelRow(raw, ok, bad, vehicles);
      continue;
    }
    // Typed in the Excel order: seater, bus, name, phone ("45, PC1234A, Tan Ah Huat, 9123 4567").
    const first = line.split(/[,;]/)[0].trim();
    if (/^\d{1,2}$/.test(first) || PLATE.test(first.replace(/\s+/g, "").toUpperCase())) {
      readExcelRow(line.split(/\s*[,;]\s*/).join("\t"), ok, bad, vehicles);
      continue;
    }
    const phone = line.match(PHONE);
    if (!phone) {
      bad.push(line);
      continue;
    }
    const name = line.slice(0, phone.index).replace(/[,;\s-]+$/, "").trim();
    const after = line.slice((phone.index ?? 0) + phone[0].length).replace(/^[,;\s-]+/, "").trim();
    if (!name) {
      bad.push(line);
      continue;
    }
    ok.push({ name, phone: phone[1] + phone[2], usual_bus: after ? after.replace(/\s+/g, "").toUpperCase() : null, notes: null, active: true });
  }
  return { ok, bad, vehicles };
}

function Drivers() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);
  const [swap, setSwap] = useState<{ id: string; plate: string; moveTrips: boolean } | null>(null);
  const [swapNote, setSwapNote] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Row>(blank);
  const [editing, setEditing] = useState<Row | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, b] = await Promise.all([listDrivers(), listBuses().catch(() => [] as Bus[])]);
      setDrivers(d);
      setBuses(b);
      setError("");
    } catch (e) {
      setError(`Couldn't load drivers: ${(e as Error).message}`);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  function check(r: Row): string {
    if (!r.name.trim()) return "Enter the driver's name.";
    if (!waNumber(r.phone)) return "Enter a phone number WhatsApp can use, like 9123 4567.";
    return "";
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const problem = check(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await saveDriver({ ...draft, name: draft.name.trim(), usual_bus: draft.usual_bus?.trim() || null, notes: draft.notes?.trim() || null });
      setDraft(blank);
      await load();
    } catch (e2) {
      setError(`Couldn't save: ${(e2 as Error).message}`);
    }
    setBusy(false);
  }

  async function saveEdit() {
    if (!editing) return;
    const problem = check(editing);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await saveDriver({ ...editing, usual_bus: editing.usual_bus?.trim() || null, notes: editing.notes?.trim() || null });
      setEditing(null);
      await load();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  /** Bus breakdown or swap: give the driver another bus, and move their fixed routes and coming jobs with it. */
  async function changeBus() {
    if (!swap) return;
    const d = drivers.find((x) => x.id === swap.id);
    const plate = normPlate(swap.plate);
    if (!d || !plate) {
      setError("Pick or type the bus plate.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const old = normPlate(d.usual_bus);
      await saveDriver({ ...d, usual_bus: plate });
      const isNew = !buses.some((b) => normPlate(b.plate) === plate);
      if (isNew) {
        await addBuses([{ plate, seats: null, parks_postal: null, notes: null, active: true }]).catch(() => undefined);
      }
      let routesMoved = 0;
      let jobsMoved = 0;
      if (swap.moveTrips) {
        // Only trips that were on the old bus (or had no bus), so a deliberate different bus stays.
        const onOld = (b: string | null) => !normPlate(b) || normPlate(b) === old;
        for (const r of await listRoutes()) {
          if (r.driver_id !== d.id || !r.active || !onOld(r.bus) || normPlate(r.bus) === plate) continue;
          await saveRoute({ ...r, bus: plate });
          routesMoved++;
        }
        const today = sgToday();
        for (const j of await listJobs(today, addDays(today, 60))) {
          if (j.driver_id !== d.id || j.cancelled_at || !onOld(j.bus) || normPlate(j.bus) === plate) continue;
          await saveJob({ ...j, bus: plate });
          jobsMoved++;
        }
      }
      setSwap(null);
      setSwapNote(
        [
          `${d.name} now drives ${plate}${old ? ` (was ${old})` : ""}.`,
          routesMoved ? `Moved ${routesMoved} fixed route${routesMoved === 1 ? "" : "s"}` : "",
          jobsMoved ? `${routesMoved ? "and" : "Moved"} ${jobsMoved} coming job${jobsMoved === 1 ? "" : "s"} to the new bus.` : routesMoved ? "to the new bus." : "",
          isNew ? `${plate} was added to the Buses list: put in its seats there.` : "",
          routesMoved || jobsMoved ? "They show as CHANGED on the board: send them to the driver again." : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      await load();
    } catch (e) {
      setError(`Couldn't change the bus: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  const seatsOf = (plate: string | null) => buses.find((b) => normPlate(b.plate) === normPlate(plate))?.seats ?? null;

  async function remove(list: Driver[]) {
    if (!list.length) return;
    const what = list.length === 1 ? list[0].name : `these ${list.length} drivers`;
    const ok = window.confirm(
      `Delete ${what}? This can't be undone.

Their jobs and fixed routes stay, but will show "No driver", and their past trips will no longer count under their name on Trip counts.

If a driver has only left or is on leave, press Cancel and use "Mark not driving" instead.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      await deleteDrivers(list.map((d) => d.id));
      setPicked(new Set());
      setEditing(null);
      setSwap(null);
      setSwapNote(`Deleted ${list.length === 1 ? list[0].name : `${list.length} drivers`}.`);
      await load();
    } catch (e) {
      setError(`Couldn't delete: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  function pick(id: string, on: boolean) {
    const next = new Set(picked);
    if (on) next.add(id);
    else next.delete(id);
    setPicked(next);
  }

  async function toggle(d: Driver) {
    await saveDriver({ ...d, active: !d.active });
    await load();
  }

  async function importList() {
    const { ok, bad, vehicles } = readList(paste);
    // Vehicles from the Excel rows that aren't on the Buses list yet, with their seats.
    const knownPlates = new Set(buses.map((b) => normPlate(b.plate)));
    // Buses already on the list: take the seats from the paste.
    const seatFixes = buses.flatMap((b) => {
      const v = vehicles.find((x) => x.plate === normPlate(b.plate) && x.seats);
      return v && v.seats !== b.seats ? [{ ...b, seats: v.seats }] : [];
    });
    const newBuses = vehicles
      .filter((v) => !knownPlates.has(v.plate) && knownPlates.add(v.plate))
      .map((v) => ({ plate: v.plate, seats: v.seats, parks_postal: null, notes: null, active: true }));
    // The same phone twice in the paste: keep the first.
    const seen = new Set<string>();
    const unique = ok.filter((r) => !seen.has(waNumber(r.phone)) && seen.add(waNumber(r.phone)));
    const byPhone = new Map(drivers.map((d) => [waNumber(d.phone), d]));
    const fresh = unique.filter((r) => !byPhone.has(waNumber(r.phone)));
    // Drivers already on the list: bring their name and bus in line with the paste.
    const changed: Driver[] = [];
    for (const r of unique) {
      const d = byPhone.get(waNumber(r.phone));
      if (!d) continue;
      const bus = r.usual_bus || d.usual_bus;
      if (bus !== d.usual_bus || r.name !== d.name) changed.push({ ...d, name: r.name, usual_bus: bus });
    }
    setBusy(true);
    try {
      await addDrivers(fresh);
      await addBuses(newBuses).catch(() => undefined);
      for (const b of seatFixes) await saveBus(b).catch(() => undefined);
      for (const d of changed) await saveDriver(d);
      setPaste("");
      setPasteNote(
        [
          `Added ${fresh.length} driver${fresh.length === 1 ? "" : "s"}.`,
          newBuses.length ? `Added ${newBuses.length} bus${newBuses.length === 1 ? "" : "es"} to the Buses list.` : "",
          seatFixes.length ? `Updated the seats of ${seatFixes.length} bus${seatFixes.length === 1 ? "" : "es"}.` : "",
          changed.length ? `Updated the name or bus of ${changed.length} driver${changed.length === 1 ? "" : "s"} already on the list.` : "",
          bad.length ? `Not added (${bad.length}): ${bad.join(" | ")}` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      await load();
    } catch (e) {
      setError(`Couldn't add drivers: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  const q = search.trim().toLowerCase();
  const shown = drivers.filter(
    (d) => !q || d.name.toLowerCase().includes(q) || d.phone.includes(q) || (d.usual_bus || "").toLowerCase().includes(q),
  );

  return (
    <>
      <div className="toolbar">
        <h1>Drivers</h1>
        <span className="spacer" />
        <span style={{ color: "var(--muted)" }}>
          {drivers.filter((d) => d.active).length} active
        </span>
      </div>
      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      <form onSubmit={add}>
        <fieldset>
          <legend>Add a driver</legend>
          <div className="grid">
            <label className="field">
              Name
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Tan Ah Huat" />
            </label>
            <label className="field">
              WhatsApp number
              <input
                inputMode="tel"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                placeholder="9123 4567"
              />
            </label>
            <label className="field">
              Usual bus
              <input
                value={draft.usual_bus ?? ""}
                onChange={(e) => setDraft({ ...draft, usual_bus: e.target.value })}
                placeholder="PC1234A"
                list="bus-plates"
              />
            </label>
          </div>
          <div className="job-actions">
            <button className="btn primary" type="submit" disabled={busy}>
              Add driver
            </button>
          </div>
        </fieldset>
      </form>

      <details>
        <summary style={{ cursor: "pointer", margin: "4px 0 12px" }}>Add many drivers at once</summary>
        <fieldset className="paste">
          <legend>Paste a list</legend>
          <p style={{ margin: "0 0 8px", color: "var(--muted)", fontSize: "0.92rem" }}>
            Copy the rows straight from your Excel driver list, or type one driver per line in this order: seater, bus, driver name, phone. Drivers already on the list get their name and bus updated, and the seats go on the Buses list.
          </p>
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={"45, PC1234A, Tan Ah Huat, 9123 4567\n40, PC5678B, Muthu Raj, 8765 4321"}
          />
          <div className="job-actions">
            <button className="btn primary" type="button" onClick={importList} disabled={busy || !paste.trim()}>
              Add these drivers
            </button>
          </div>
          {pasteNote && <p className="found">{pasteNote}</p>}
        </fieldset>
      </details>

      <datalist id="bus-plates">
        {buses.map((b) => (
          <option key={b.id} value={b.plate}>
            {b.seats ? `${b.seats}-seater` : ""}
            {drivers.find((x) => normPlate(x.usual_bus) === normPlate(b.plate)) ? ` · ${drivers.find((x) => normPlate(x.usual_bus) === normPlate(b.plate))!.name}` : " · free"}
          </option>
        ))}
      </datalist>
      {swapNote && (
        <p className="banner" role="status">
          {swapNote}
        </p>
      )}

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search name, phone or bus"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ border: "1px solid #cfccc2", borderRadius: 8, padding: "8px 10px", minWidth: 240, fontSize: 16 }}
        />
        <span className="spacer" />
        {picked.size > 0 && (
          <button className="btn danger" disabled={busy} onClick={() => remove(drivers.filter((d) => picked.has(d.id)))}>
            Delete {picked.size} ticked
          </button>
        )}
        {drivers.length > 0 && (
          <button className="btn" disabled={busy} onClick={() => remove(drivers)}>
            Delete all {drivers.length} drivers
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="empty">{drivers.length ? "No driver matches that search." : "No drivers yet. Add your first driver above."}</p>
      ) : (
        <div className="table-scroll">
          <table className="list">
            <thead>
              <tr>
                <th className="tick">
                  <input
                    type="checkbox"
                    aria-label="Tick every driver shown"
                    checked={shown.length > 0 && shown.every((d) => picked.has(d.id))}
                    onChange={(e) => setPicked(e.target.checked ? new Set([...picked, ...shown.map((d) => d.id)]) : new Set())}
                  />
                </th>
                <th>Name</th>
                <th>WhatsApp</th>
                <th>Usual bus</th>
                <th>Seater</th>
                <th>Notes</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) =>
                editing?.id === d.id ? (
                  <tr key={d.id}>
                    <td className="tick"></td>
                    <td>
                      <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                    </td>
                    <td>
                      <input value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} />
                    </td>
                    <td>
                      <input
                        value={editing.usual_bus ?? ""}
                        onChange={(e) => setEditing({ ...editing, usual_bus: e.target.value })}
                        list="bus-plates"
                      />
                    </td>
                    <td>{seatsOf(editing.usual_bus) ?? ""}</td>
                    <td>
                      <input value={editing.notes ?? ""} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn small primary" onClick={saveEdit} disabled={busy}>
                        Save
                      </button>{" "}
                      <button className="btn small" onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </td>
                  </tr>
                ) : (
                  <tr key={d.id} className={d.active ? "" : "inactive"}>
                    <td className="tick">
                      <input type="checkbox" aria-label={`Tick ${d.name}`} checked={picked.has(d.id)} onChange={(e) => pick(d.id, e.target.checked)} />
                    </td>
                    <td>
                      {d.name}
                      {!d.active && " (not driving)"}
                    </td>
                    <td>{prettyPhone(d.phone)}</td>
                    <td>
                      <strong>{d.usual_bus}</strong>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{seatsOf(d.usual_bus) ? `${seatsOf(d.usual_bus)}-seater` : ""}</td>
                    <td>{d.notes}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn small primary" onClick={() => setSwap({ id: d.id, plate: "", moveTrips: true })}>
                        Change bus
                      </button>{" "}
                      <button className="btn small" onClick={() => setEditing(d)}>
                        Edit
                      </button>{" "}
                      <button className="btn small" onClick={() => toggle(d)}>
                        {d.active ? "Mark not driving" : "Mark driving"}
                      </button>{" "}
                      <button className="btn small danger" disabled={busy} onClick={() => remove([d])}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ),
              ).flatMap((row, i) => {
                const d = shown[i];
                if (swap?.id !== d.id) return [row];
                return [
                  row,
                  <tr key={`${d.id}-swap`} className="swap-row">
                    <td colSpan={7}>
                      <div className="swap">
                        <strong>Change {d.name}&apos;s bus{d.usual_bus ? ` (now ${d.usual_bus})` : ""}</strong>
                        <label className="field">
                          New bus
                          <input
                            autoFocus
                            list="bus-plates"
                            value={swap.plate}
                            onChange={(e) => setSwap({ ...swap, plate: e.target.value })}
                            placeholder="Type or pick a plate"
                          />
                        </label>
                        {seatsOf(swap.plate) && <span className="note">{seatsOf(swap.plate)}-seater</span>}
                        <label className="check">
                          <input type="checkbox" checked={swap.moveTrips} onChange={(e) => setSwap({ ...swap, moveTrips: e.target.checked })} />
                          Also move their fixed routes and coming jobs to this bus
                        </label>
                        <div className="job-actions">
                          <button className="btn primary small" onClick={changeBus} disabled={busy || !swap.plate.trim()}>
                            Change bus
                          </button>
                          <button className="btn small" onClick={() => setSwap(null)}>
                            Cancel
                          </button>
                        </div>
                        <p className="note">When the bus is fixed, use Change bus again to put the driver back on their own bus.</p>
                      </div>
                    </td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
