// What happens to a job when staff send, confirm, edit or cancel it.
import { buildJobMessage, buildOffMessage, snapshotOf, whatsappLink, type Driver, type Job, type NotifyItem } from "@/lib/dispatch/logic";
import type { JobInput } from "@/lib/dispatch/data";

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
