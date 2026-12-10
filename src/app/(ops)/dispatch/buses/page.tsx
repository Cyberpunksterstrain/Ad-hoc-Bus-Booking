"use client";

import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import { addBuses, deleteBuses, listBuses, listDrivers, saveBus } from "@/lib/dispatch/data";
import { normPlate, type Bus, type Driver } from "@/lib/dispatch/logic";

export default function BusesPage() {
  return (
    <Shell>
      <Buses />
    </Shell>
  );
}

type Row = Omit<Bus, "id"> & { id?: string };
const blank: Row = { plate: "", seats: null, parks_postal: null, notes: null, active: true };

// "PC1234A, 45, 640123" (plate, seats, parks at postal code). Tabs from Excel work too.
function readList(text: string): { ok: Row[]; bad: string[] } {
  const ok: Row[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // Columns from Excel come with tabs; typed lists use commas.
    const parts = line.split(line.includes("\t") ? /\s*\t\s*/ : /\s*[,;]\s*/).map((p) => p.trim());
    const plate = normPlate(parts[0]);
    if (!/^[A-Z]{1,3}\d{1,4}[A-Z]?$/.test(plate)) {
      bad.push(line);
      continue;
    }
    let seats: number | null = null;
    let postal: string | null = null;
    const notes: string[] = [];
    for (const p of parts.slice(1)) {
      if (!p) continue;
      if (/^\d{6}$/.test(p) && !postal) postal = p;
      else if (/^\d{1,2}(\.0)?$/.test(p) && seats === null) seats = Math.round(Number(p));
      else notes.push(p);
    }
    ok.push({ plate, seats, parks_postal: postal, notes: notes.join(". ") || null, active: true });
  }
  return { ok, bad };
}

const input = { border: "1px solid #cfccc2", borderRadius: 8, padding: "8px 10px", fontSize: 16 } as const;

function Buses() {
  const [buses, setBuses] = useState<Bus[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Row>(blank);
  const [editing, setEditing] = useState<Row | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [deleteNote, setDeleteNote] = useState("");

  const load = useCallback(async () => {
    try {
      const [b, d] = await Promise.all([listBuses(), listDrivers()]);
      setBuses(b);
      setDrivers(d);
      setError("");
    } catch (e) {
      setError(`Couldn't load buses: ${(e as Error).message}`);
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  function check(r: Row): string {
    if (!normPlate(r.plate)) return "Enter the bus plate number.";
    if (r.parks_postal && !/^\d{6}$/.test(r.parks_postal)) return "The parking postal code must be 6 digits.";
    if (buses.some((b) => b.id !== r.id && normPlate(b.plate) === normPlate(r.plate))) return `Bus ${normPlate(r.plate)} is already on the list.`;
    return "";
  }

  function clean(r: Row): Row {
    return { ...r, plate: normPlate(r.plate), parks_postal: r.parks_postal?.trim() || null, notes: r.notes?.trim() || null };
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const problem = check(draft);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await saveBus(clean(draft));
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
    if (problem) return setError(problem);
    setBusy(true);
    try {
      await saveBus(clean(editing));
      setEditing(null);
      await load();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  async function remove(list: Bus[]) {
    if (!list.length) return;
    const what = list.length === 1 ? list[0].plate : `these ${list.length} buses`;
    if (!window.confirm(`Delete ${what} from the Buses list? This can't be undone. Drivers, routes and jobs keep the plate number written on them.`)) return;
    setBusy(true);
    try {
      await deleteBuses(list.map((b) => b.id));
      setPicked(new Set());
      setEditing(null);
      setDeleteNote(`Deleted ${list.length === 1 ? list[0].plate : `${list.length} buses`}.`);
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

  async function toggle(b: Bus) {
    await saveBus({ ...b, active: !b.active });
    await load();
  }

  async function importList() {
    const { ok, bad } = readList(paste);
    const known = new Set(buses.map((b) => normPlate(b.plate)));
    const seen = new Set<string>();
    const fresh = ok.filter((r) => !known.has(r.plate) && !seen.has(r.plate) && seen.add(r.plate));
    setBusy(true);
    try {
      await addBuses(fresh);
      setPaste("");
      setPasteNote(
        [
          `Added ${fresh.length} bus${fresh.length === 1 ? "" : "es"}.`,
          ok.length > fresh.length ? `${ok.length - fresh.length} already on the list, skipped.` : "",
          bad.length ? `Couldn't read ${bad.length} line${bad.length === 1 ? "" : "s"}: ${bad.join(" | ")}` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      await load();
    } catch (e) {
      setError(`Couldn't add buses: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  const driverOf = (plate: string) =>
    drivers.filter((d) => d.active && normPlate(d.usual_bus) === normPlate(plate)).map((d) => d.name).join(", ");

  const q = search.trim().toLowerCase();
  const shown = buses.filter((b) => !q || b.plate.toLowerCase().includes(q) || driverOf(b.plate).toLowerCase().includes(q));

  return (
    <>
      <div className="toolbar">
        <h1>Buses</h1>
        <span className="spacer" />
        <span style={{ color: "var(--muted)" }}>{buses.filter((b) => b.active).length} in use</span>
      </div>
      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}

      <form onSubmit={add}>
        <fieldset>
          <legend>Add a bus</legend>
          <div className="grid">
            <label className="field">
              Plate number
              <input value={draft.plate} onChange={(e) => setDraft({ ...draft, plate: e.target.value })} placeholder="PC1234A" />
            </label>
            <label className="field">
              Seats
              <input
                inputMode="numeric"
                value={draft.seats ?? ""}
                onChange={(e) => setDraft({ ...draft, seats: e.target.value ? Number(e.target.value.replace(/\D/g, "")) || null : null })}
                placeholder="45"
              />
            </label>
            <label className="field">
              Parks at (postal code)
              <input
                inputMode="numeric"
                value={draft.parks_postal ?? ""}
                onChange={(e) => setDraft({ ...draft, parks_postal: e.target.value })}
                placeholder="640123"
              />
            </label>
          </div>
          <p className="hint">
            “Parks at” is where the bus sleeps (for example near the driver&apos;s home). The map shows the bus there when it has no
            trip. Leave it empty if you don&apos;t know.
          </p>
          <div className="job-actions">
            <button className="btn primary" type="submit" disabled={busy}>
              Add bus
            </button>
          </div>
        </fieldset>
      </form>

      <details>
        <summary style={{ cursor: "pointer", margin: "4px 0 12px" }}>Add many buses at once (from Excel)</summary>
        <fieldset className="paste">
          <legend>Paste a list</legend>
          <p className="hint">
            In Excel, put the columns in this order: plate, seats, parks-at postal code, notes. Select the rows, copy, and paste them here.
            Seats, postal code and notes are optional.
          </p>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"PC1234A\t45\t640123\nPD5678B\t23"} />
          <div className="job-actions">
            <button className="btn primary" type="button" onClick={importList} disabled={busy || !paste.trim()}>
              Add these buses
            </button>
          </div>
          {pasteNote && <p className="found">{pasteNote}</p>}
        </fieldset>
      </details>

      {deleteNote && (
        <p className="banner" role="status">
          {deleteNote}
        </p>
      )}
      <div className="toolbar">
        <input type="search" placeholder="Search plate or driver" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...input, minWidth: 240 }} />
        <span className="spacer" />
        {picked.size > 0 && (
          <button className="btn danger" disabled={busy} onClick={() => remove(buses.filter((b) => picked.has(b.id)))}>
            Delete {picked.size} ticked
          </button>
        )}
        {buses.length > 0 && (
          <button className="btn" disabled={busy} onClick={() => remove(buses)}>
            Delete all {buses.length} buses
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="empty">{buses.length ? "No bus matches that search." : "No buses yet. Add your first bus above, or paste your Excel list."}</p>
      ) : (
        <div className="table-scroll">
          <table className="list">
            <thead>
              <tr>
                <th className="tick">
                  <input
                    type="checkbox"
                    aria-label="Tick every bus shown"
                    checked={shown.length > 0 && shown.every((b) => picked.has(b.id))}
                    onChange={(e) => setPicked(e.target.checked ? new Set([...picked, ...shown.map((b) => b.id)]) : new Set())}
                  />
                </th>
                <th>Plate</th>
                <th>Seats</th>
                <th>Parks at</th>
                <th>Usual driver</th>
                <th>Notes</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((b) =>
                editing?.id === b.id ? (
                  <tr key={b.id}>
                    <td className="tick"></td>
                    <td>
                      <input value={editing.plate} onChange={(e) => setEditing({ ...editing, plate: e.target.value })} />
                    </td>
                    <td>
                      <input
                        value={editing.seats ?? ""}
                        onChange={(e) => setEditing({ ...editing, seats: Number(e.target.value.replace(/\D/g, "")) || null })}
                      />
                    </td>
                    <td>
                      <input value={editing.parks_postal ?? ""} onChange={(e) => setEditing({ ...editing, parks_postal: e.target.value })} />
                    </td>
                    <td>{driverOf(b.plate)}</td>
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
                  <tr key={b.id} className={b.active ? "" : "inactive"}>
                    <td className="tick">
                      <input type="checkbox" aria-label={`Tick ${b.plate}`} checked={picked.has(b.id)} onChange={(e) => pick(b.id, e.target.checked)} />
                    </td>
                    <td>
                      <strong>{b.plate}</strong>
                      {!b.active && " (off the road)"}
                    </td>
                    <td>{b.seats}</td>
                    <td>{b.parks_postal}</td>
                    <td>{driverOf(b.plate) || <span style={{ color: "var(--muted)" }}>none</span>}</td>
                    <td>{b.notes}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn small" onClick={() => setEditing(b)}>
                        Edit
                      </button>{" "}
                      <button className="btn small" onClick={() => toggle(b)}>
                        {b.active ? "Off the road" : "Back on the road"}
                      </button>{" "}
                      <button className="btn small danger" disabled={busy} onClick={() => remove([b])}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
