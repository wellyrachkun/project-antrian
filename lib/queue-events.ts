import { EventEmitter } from "node:events";
import { getQueueSnapshot } from "@/lib/db";

const QUEUE_EVENT_KEY = Symbol.for("joy-phone.queue-events");

type QueueEventsGlobal = typeof globalThis & {
  [QUEUE_EVENT_KEY]?: EventEmitter;
};

export function queueEvents() {
  const store = globalThis as QueueEventsGlobal;
  store[QUEUE_EVENT_KEY] ||= new EventEmitter();
  store[QUEUE_EVENT_KEY].setMaxListeners(100);
  return store[QUEUE_EVENT_KEY];
}

export function emitQueueSnapshot(extra?: Record<string, unknown>) {
  queueEvents().emit("snapshot", { ...getQueueSnapshot(), ...extra });
}
