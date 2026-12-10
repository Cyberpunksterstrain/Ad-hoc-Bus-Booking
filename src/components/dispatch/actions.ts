// What happens to a job when staff send, confirm, edit or cancel it.
import {
  buildJobMessage,
  buildOffMessage,
  buildRouteMessage,
  buildRouteOffMessage,
  routeSnapshotOf,
  snapshotOf,
  whatsappLink,
  type Driver,
  type Job,
  type NotifyItem,
  type Route,
  type RouteNotify,
  type WaSend,
} from "@/lib/dispatch/logic";
import { sendWa, waAutoOn, type JobInput, type RouteInput } from "@/lib/dispatch/data";

export function markSent(job: Job): Job {
  return { ...job, sent_at: new Date().toISOString(), sent_snapshot: snapshotOf(job), confirmed_at: null };
}

export function markConfirmed(job: Job): Job {
  return { ...job, confirmed_at: new Date().toISOString() };
}

/** Apply the editor's changes. If the job had been sent to a different driver, that driver must now be told it's off. */
export function applyEdit(original: Job | null, edited: JobInput): JobInput {
  if (!original || !original.sent_snapshot) return edited;
  const sentTo = original.sent_snapshot.driver_id;
  if (sentTo && sentTo !== edited.driver_id) {
    const item: NotifyItem = { driver_id: sentTo, kind: "released", snapshot: original.sent_snapshot };
    return {
      ...edited,
      notify_queue: [...(edited.notify_queue || []).filter((n) => n.driver_id !== sentTo), item],
      sent_at: null,
      sent_snapshot: null,
      confirmed_at: null,
    };
  }
  return edited;
}

export function applyCancel(job: Job): Job {
  const sentTo = job.sent_snapshot?.driver_id;
  const queue = sentTo
    ? [...job.notify_queue.filter((n) => n.driver_id !== sentTo), { driver_id: sentTo, kind: "cancelled" as const, snapshot: job.sent_snapshot! }]
    : job.notify_queue;
  return { ...job, cancelled_at: new Date().toISOString(), notify_queue: queue };
}

export function clearNotify(job: Job, driverId: string): Job {
  return { ...job, notify_queue: job.notify_queue.filter((n) => n.driver_id !== driverId) };
}

/** Opens WhatsApp with the message typed in. Must run inside the click, before any waiting, or the browser blocks it. */
export function openWhatsApp(phone: string, text: string) {
  window.open(whatsappLink(phone, text), "_blank", "noopener");
}

export function jobMessage(job: Job, drivers: Driver[]): string {
  return buildJobMessage(job, drivers.find((d) => d.id === job.driver_id));
}

export function offMessage(item: NotifyItem, drivers: Driver[]): string {
  return buildOffMessage(item, drivers.find((d) => d.id === item.driver_id));
}

// ---------- Fixed routes ----------

export function routeMarkSent(r: Route): Route {
  return { ...r, sent_at: new Date().toISOString(), sent_snapshot: routeSnapshotOf(r), confirmed_at: null };
}

export function routeMarkConfirmed(r: Route): Route {
  return { ...r, confirmed_at: new Date().toISOString() };
}

/** If the route had been sent to a different driver, that driver must be told it's no longer theirs. */
export function routeApplyEdit(original: Route | null, edited: RouteInput): RouteInput {
  if (!original || !original.sent_snapshot) return edited;
  const sentTo = original.sent_snapshot.driver_id;
  if (sentTo && sentTo !== edited.driver_id) {
    const item: RouteNotify = { driver_id: sentTo, snapshot: original.sent_snapshot };
    return {
      ...edited,
      notify_queue: [...edited.notify_queue.filter((n) => n.driver_id !== sentTo), item],
      sent_at: null,
      sent_snapshot: null,
      confirmed_at: null,
    };
  }
  return edited;
}

/** Stop a route. If a driver had it, the board reminds staff to tell them. */
export function routeApplyStop(r: Route): Route {
  const sentTo = r.sent_snapshot?.driver_id;
  const queue = sentTo ? [...r.notify_queue.filter((n) => n.driver_id !== sentTo), { driver_id: sentTo, snapshot: r.sent_snapshot! }] : r.notify_queue;
  return { ...r, active: false, notify_queue: queue, sent_at: null, sent_snapshot: null, confirmed_at: null };
}

export function routeClearNotify(r: Route, driverId: string): Route {
  return { ...r, notify_queue: r.notify_queue.filter((n) => n.driver_id !== driverId) };
}

export function routeMessage(r: Route, drivers: Driver[]): string {
  return buildRouteMessage(r, drivers.find((d) => d.id === r.driver_id));
}

export function routeOffMessage(item: RouteNotify, drivers: Driver[]): string {
  return buildRouteOffMessage(item, drivers.find((d) => d.id === item.driver_id));
}

/**
 * Send to a driver. With automatic WhatsApp off (or not set up), opens WhatsApp with the text, as before.
 * With it on, the server sends the approved template with buttons. Returns an error message or null.
 * Opening WhatsApp happens before any wait, so the browser doesn't block the new tab.
 */
export async function deliver(driver: Driver, text: string, send: WaSend): Promise<string | null> {
  if (!waAutoOn()) {
    openWhatsApp(driver.phone, text);
    return null;
  }
  const error = await sendWa(driver.id, send);
  if (error) window.alert(`Couldn't send to ${driver.name} automatically: ${error}\n\nUse "Copy message" and send it by hand.`);
  return error;
}
