"use client";

import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import { addDrivers, listDrivers, saveDriver } from "@/lib/dispatch/data";
import { prettyPhone, waNumber, type Driver } from "@/lib/dispatch/logic";

export default function DriversPage() {
  return (
    <Shell>
      <Drivers />
    </Shell>
  );
}

type Row = Omit<Driver, "id"> & { id?: string };
const blank: Row = { name: "", phone: "", usual_bus: "", notes: "", active: true };

const PHONE = /(?:\+?65[\s-]?)?([3689]\d{3})[\s-]?(\d{4})/;
const PLATE = /^[A-Z]{1,3}\d{1,4}[A-Z]?$/;
const HEADING = /^(no\.?|seater|vehicle no\.?|previous no\.?|driver name|h\/p no\.?)$/i;

// Excel sometimes carries invisible formatting characters next to phone numbers.
function tidy(v: string): string {
  return v.replace(/\p{Cf}/gu, "").trim();
}

/** A row copied from the Excel list: No. | Seater | Vehicle No. | Previous No. | Driver Name | H/P No.,
 *  often two sets side by side. Each phone cell closes one driver; the first plate before it is the bus. */
function readExcelRow(raw: string, ok: Row[], bad: string[]) {
  let plates: string[] = [];
  let name = "";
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
      plates.push(plateish[0]);
    } else if (/[a-z]/i.test(cell) && !/^\(.*\)$/.test(cell) && !HEADING.test(cell)) {
      name = cell;
    }
    afterSeats = isNumber;
  }
  missingPhone();
}

// "Tan Ah Huat, 9123 4567, PC1234A" -> driver. One per line; bus is optional. Rows copied from Excel work too.
function readList(text: string): { ok: Row[]; bad: string[] } {
  const ok: Row[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = tidy(raw);
    if (!line) continue;
    if (raw.includes("\t")) {
      readExcelRow(raw, ok, bad);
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
  return { ok, bad };
}

function Drivers() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Row>(blank);
  const [editing, setEditing] = useState<Row | null>(null);
  const [paste, setPaste] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setDrivers(await listDrivers());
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

  async function toggle(d: Driver) {
    await saveDriver({ ...d, active: !d.active });
    await load();
  }

  async function importList() {
    const { ok, bad } = readList(paste);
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
      for (const d of changed) await saveDriver(d);
      setPaste("");
      setPasteNote(
        [
          `Added ${fresh.length} driver${fresh.length === 1 ? "" : "s"}.`,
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
            Copy the rows straight from your Excel driver list, or type one driver per line: name, phone, bus. Drivers already on the list get their name and bus updated.
          </p>
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={"Tan Ah Huat, 9123 4567, PC1234A\nMuthu Raj, 8765 4321"}
          />
          <div className="job-actions">
            <button className="btn primary" type="button" onClick={importList} disabled={busy || !paste.trim()}>
              Add these drivers
            </button>
          </div>
          {pasteNote && <p className="found">{pasteNote}</p>}
        </fieldset>
      </details>

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search name, phone or bus"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ border: "1px solid #cfccc2", borderRadius: 8, padding: "8px 10px", minWidth: 240, fontSize: 16 }}
        />
      </div>

      {shown.length === 0 ? (
        <p className="empty">{drivers.length ? "No driver matches that search." : "No drivers yet. Add your first driver above."}</p>
      ) : (
        <div className="table-scroll">
          <table className="list">
            <thead>
              <tr>
                <th>Name</th>
                <th>WhatsApp</th>
                <th>Usual bus</th>
                <th>Notes</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((d) =>
                editing?.id === d.id ? (
                  <tr key={d.id}>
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
                      />
                    </td>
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
                    <td>
                      {d.name}
                      {!d.active && " (not driving)"}
                    </td>
                    <td>{prettyPhone(d.phone)}</td>
                    <td>{d.usual_bus}</td>
                    <td>{d.notes}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn small" onClick={() => setEditing(d)}>
                        Edit
                      </button>{" "}
                      <button className="btn small" onClick={() => toggle(d)}>
                        {d.active ? "Mark not driving" : "Mark driving"}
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
