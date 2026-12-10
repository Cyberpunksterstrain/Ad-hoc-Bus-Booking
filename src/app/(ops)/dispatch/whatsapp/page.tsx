"use client";

import { useCallback, useEffect, useState } from "react";
import Shell from "@/components/dispatch/Shell";
import { getWaSettings, getWaStatus, isDemo, listDrivers, listWaLog, saveWaSettings, type WaLogRow, type WaStatus } from "@/lib/dispatch/data";
import { formatClock, prettyPhone, waNumber, WA_TEMPLATES, type Driver, type WaSettings } from "@/lib/dispatch/logic";

export default function WhatsAppPage() {
  return (
    <Shell>
      <WhatsApp />
    </Shell>
  );
}

function WhatsApp() {
  const [settings, setSettings] = useState<WaSettings | null>(null);
  const [form, setForm] = useState({ day_start: "7", day_end: "18", owner_phone: "", ops_phones: "" });
  const [status, setStatus] = useState<WaStatus | null>(null);
  const [log, setLog] = useState<WaLogRow[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [dbMissing, setDbMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  const load = useCallback(async () => {
    try {
      const s = await getWaSettings();
      setSettings(s);
      setForm({ day_start: String(s.day_start), day_end: String(s.day_end), owner_phone: s.owner_phone ?? "", ops_phones: s.ops_phones.join(", ") });
      setDbMissing(false);
    } catch (e) {
      setDbMissing(/wa_settings|does not exist|schema cache/i.test((e as Error).message));
      if (!/wa_settings|does not exist|schema cache/i.test((e as Error).message)) setError((e as Error).message);
    }
    getWaStatus().then(setStatus).catch(() => setStatus(null));
    listWaLog().then(setLog).catch(() => setLog([]));
    listDrivers().then(setDrivers).catch(() => setDrivers([]));
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  function fromForm(): WaSettings | string {
    const start = Number(form.day_start);
    const end = Number(form.day_end);
    if (!(start >= 0 && start <= 23 && end >= 1 && end <= 24 && start < end)) return "Office hours: the start must be before the end (0 to 24).";
    const ops = form.ops_phones.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    const badOps = ops.filter((x) => !waNumber(x));
    if (badOps.length) return `These don't look like phone numbers: ${badOps.join(", ")}`;
    if (form.owner_phone && !waNumber(form.owner_phone)) return "The owner's number doesn't look like a phone number.";
    return { auto_on: settings?.auto_on ?? false, day_start: start, day_end: end, owner_phone: form.owner_phone.trim() || null, ops_phones: ops };
  }

  async function save(patch: Partial<WaSettings> = {}) {
    const s = fromForm();
    if (typeof s === "string") return setError(s);
    setBusy(true);
    setError("");
    try {
      await saveWaSettings({ ...s, ...patch });
      setNote(patch.auto_on === true ? "Automatic WhatsApp is ON." : patch.auto_on === false ? "Automatic WhatsApp is OFF. Send buttons open WhatsApp again." : "Saved.");
      await load();
    } catch (e) {
      setError(`Couldn't save: ${(e as Error).message}`);
    }
    setBusy(false);
  }

  async function switchOn() {
    if (
      !window.confirm(
        "Turn on automatic WhatsApp?\n\nFrom now on, Send buttons send the job straight to the driver with Got it / Can't do buttons, drivers get the on-the-way and passengers-on-board questions automatically, and alerts go to the numbers on this page.\n\nOnly do this after Meta has approved all 7 message templates.",
      )
    )
      return;
    await save({ auto_on: true });
  }

  async function copy(name: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(name);
    setTimeout(() => setCopied(""), 1500);
  }

  const missing = status?.env.filter((e) => !e.set) ?? [];
  const ready = !!status?.ready && !dbMissing && !!settings && !!(form.owner_phone || settings.owner_phone);
  const on = !!settings?.auto_on;
  const nameOf = (id: string | null, phone: string | null) => drivers.find((d) => d.id === id)?.name ?? (phone ? prettyPhone(phone) : "");

  return (
    <>
      <div className="toolbar">
        <h1>Automatic WhatsApp</h1>
        <span className="spacer" />
        <span className={`pill ${on ? "green" : "grey"}`}>{on ? "ON" : "OFF"}</span>
      </div>

      {error && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}
      {note && (
        <p className="banner" role="status">
          {note}
        </p>
      )}

      <p className="hint" style={{ marginTop: 0 }}>
        {on
          ? "Jobs and routes go to drivers automatically with buttons. Drivers' taps update the board by themselves, and alerts go to the numbers below."
          : "Switched off: the Send buttons open WhatsApp with the message ready, as now. Everything below is prepared, so it can be switched on the day Meta approves the business."}
      </p>

      <fieldset>
        <legend>Get it ready (one time)</legend>
        <ol className="checklist">
          <li className={dbMissing ? "todo" : "done"}>
            <strong>Database set up</strong>{" "}
            {dbMissing ? "Run the WhatsApp setup in Supabase (SQL Editor). Ask Claude for the text." : "Done."}
          </li>
          <li className="todo">
            <strong>Meta business verification</strong> In review. Check business.facebook.com/settings/security-center.
          </li>
          <li className="todo">
            <strong>7 message templates approved by Meta</strong> Submit each one below in WhatsApp Manager, under Message templates.
          </li>
          <li className={status?.ready ? "done" : "todo"}>
            <strong>Settings in Vercel</strong>{" "}
            {isDemo ? (
              "Checked on the live site only."
            ) : status ? (
              missing.length ? (
                <>
                  Still to add in Vercel, under Settings, Environment Variables:
                  <ul>
                    {missing.map((m) => (
                      <li key={m.name}>
                        <code>{m.name}</code>: {m.what}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                "All added."
              )
            ) : (
              "Couldn't check."
            )}
          </li>
          <li className="todo">
            <strong>Webhook and 5-minute timer</strong> Set up after the site goes live (Claude gives the steps).
          </li>
        </ol>
      </fieldset>

      <fieldset>
        <legend>Who gets alerts</legend>
        <p className="hint" style={{ marginTop: 0 }}>
          Alerts: a driver hasn&apos;t confirmed within 1 hour, isn&apos;t on the way 15 minutes before pickup, taps &quot;Can&apos;t do&quot;, &quot;Running late&quot; or
          &quot;Problem&quot;, or sends a message the system doesn&apos;t understand.
        </p>
        <div className="grid">
          <label className="field">
            Office hours start (hour)
            <input inputMode="numeric" value={form.day_start} onChange={(e) => setForm({ ...form, day_start: e.target.value })} />
          </label>
          <label className="field">
            Office hours end (hour)
            <input inputMode="numeric" value={form.day_end} onChange={(e) => setForm({ ...form, day_end: e.target.value })} />
          </label>
          <label className="field">
            Office staff numbers (during office hours)
            <input value={form.ops_phones} onChange={(e) => setForm({ ...form, ops_phones: e.target.value })} placeholder="9123 4567, 8765 4321" />
          </label>
          <label className="field">
            Owner&apos;s number (outside office hours)
            <input value={form.owner_phone} onChange={(e) => setForm({ ...form, owner_phone: e.target.value })} placeholder="9123 4567" />
          </label>
        </div>
        <p className="hint">Use personal WhatsApp numbers, not the company number +65 9757 8588 (it can&apos;t message itself).</p>
        <div className="job-actions">
          <button className="btn primary" disabled={busy || dbMissing} onClick={() => save()}>
            Save alert numbers
          </button>
        </div>
      </fieldset>

      <fieldset>
        <legend>Switch</legend>
        {on ? (
          <div className="job-actions">
            <button className="btn danger" disabled={busy} onClick={() => save({ auto_on: false })}>
              Turn automatic WhatsApp OFF
            </button>
            <span className="hint">Turning it off is instant and safe: Send buttons go back to opening WhatsApp.</span>
          </div>
        ) : (
          <div className="job-actions">
            <button className="btn primary" disabled={busy || !ready} onClick={switchOn}>
              Turn automatic WhatsApp ON
            </button>
            {!ready && <span className="hint">Available once the database, Vercel settings and the owner&apos;s number are in place.</span>}
          </div>
        )}
      </fieldset>

      <h2 className="section-title">Message templates to submit to Meta</h2>
      <p className="hint" style={{ marginTop: 0 }}>
        In WhatsApp Manager: Message templates, Create template. Category <strong>Utility</strong>, language <strong>English</strong>. Use the name exactly as
        shown, paste the text, add the quick-reply buttons in this order, and fill in the sample values Meta asks for.
      </p>
      <div className="templates">
        {WA_TEMPLATES.map((t) => (
          <article key={t.name} className="template">
            <div className="job-head">
              <code className="tpl-name">{t.name}</code>
              <button className="btn small" onClick={() => copy(t.name, t.name)}>
                {copied === t.name ? "Copied" : "Copy name"}
              </button>
              <button className="btn small" onClick={() => copy(`${t.name}-body`, t.body)}>
                {copied === `${t.name}-body` ? "Copied" : "Copy text"}
              </button>
            </div>
            <p className="hint" style={{ margin: "4px 0 8px" }}>
              {t.purpose}
            </p>
            <pre className="tpl-body">{t.body}</pre>
            {t.buttons.length > 0 && (
              <p className="tpl-line">
                Quick-reply buttons:{" "}
                {t.buttons.map((b) => (
                  <span key={b} className="pill grey">
                    {b}
                  </span>
                ))}
              </p>
            )}
            <details>
              <summary>Sample values for Meta</summary>
              <ol className="tpl-samples">
                {t.example.map((x, i) => (
                  <li key={i}>
                    <code>{`{{${i + 1}}}`}</code> {x}
                  </li>
                ))}
              </ol>
            </details>
          </article>
        ))}
      </div>

      {log.length > 0 && (
        <>
          <h2 className="section-title">Recent messages</h2>
          <div className="table-scroll">
            <table className="list">
              <thead>
                <tr>
                  <th>When</th>
                  <th></th>
                  <th>Who</th>
                  <th>What</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {log.map((l) => (
                  <tr key={l.id}>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {new Date(l.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Singapore" })} {formatClock(l.created_at)}
                    </td>
                    <td>{l.direction === "out" ? "Sent" : "Reply"}</td>
                    <td>{nameOf(l.driver_id, l.phone)}</td>
                    <td>{String(l.detail?.template ?? l.detail?.words ?? l.kind ?? "")}</td>
                    <td>
                      <span className={`pill ${l.status === "failed" ? "red" : l.status === "read" || l.status === "delivered" ? "green" : "grey"}`}>{l.status}</span>
                      {typeof l.detail?.error === "string" && <div className="warn">{l.detail.error}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
