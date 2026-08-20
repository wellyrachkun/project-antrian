"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PURPOSE_LABELS, QUEUE_PURPOSES, QueueItem, QueuePurpose, SoundSettings } from "@/lib/types";

type Snapshot = {
  current: QueueItem | null;
  current_by_purpose: Record<QueuePurpose, QueueItem | null>;
  waiting: QueueItem[];
  waiting_by_purpose: Record<QueuePurpose, QueueItem[]>;
};

type QueueEventPayload = Partial<Snapshot> & {
  current_service?: QueueItem | null;
  current_purchase?: QueueItem | null;
  current_accessory?: QueueItem | null;
  current_credit?: QueueItem | null;
  waiting_service?: QueueItem[];
  waiting_purchase?: QueueItem[];
  waiting_accessory?: QueueItem[];
  waiting_credit?: QueueItem[];
  replay_queue?: QueueItem | null;
  latest_replay?: {
    id: number;
    queue: QueueItem;
  } | null;
};

function soundKey(category: string, value: string | number) {
  return `${category}:${value}`;
}

function queueNumberParts(queueNumber: string) {
  const match = queueNumber.trim().toUpperCase().match(/^([A-Z])-?(\d+)$/);
  if (!match) return [];

  const [, prefix, rawNumber] = match;
  const number = Number(rawNumber);
  const parts = [soundKey("intro", "intro"), soundKey("alphabet", prefix)];

  if (number >= 1 && number <= 9) {
    parts.push(soundKey("unit", number));
  } else if (number >= 11 && number <= 19) {
    parts.push(soundKey("teen", number));
  } else if (number >= 10 && number <= 99) {
    const tens = Math.floor(number / 10) * 10;
    const unit = number % 10;
    parts.push(soundKey("tens", tens));
    if (unit > 0) parts.push(soundKey("unit", unit));
  }

  parts.push(soundKey("outro", "outro"));
  return parts;
}

async function playAudioUrl(url: string) {
  await new Promise<void>((resolve, reject) => {
    const audio = new Audio(url);
    audio.addEventListener("ended", () => resolve(), { once: true });
    audio.addEventListener("error", () => reject(new Error("Audio gagal diputar.")), { once: true });
    audio.play().catch(reject);
  });
}

function playSilentAudio() {
  const silentWav = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";
  return playAudioUrl(silentWav);
}

function DisplaySlot({ title, item, nextNumber }: { title: string; item: QueueItem | null; nextNumber: string }) {
  return (
    <div className="display-slot">
      <div className="hint">{title}</div>
      <div className="display-number">{item?.queue_number || "-"}</div>
      <div className="display-name">{item?.name || "Belum dipanggil"}</div>
      <p className="hint">{item ? PURPOSE_LABELS[item.purpose] : `Berikutnya ${nextNumber}`}</p>
    </div>
  );
}

export default function DisplayPage() {
  const [snapshot, setSnapshot] = useState<Snapshot>({
    current: null,
    current_by_purpose: {
      service: null,
      purchase: null,
      accessory: null,
      credit: null
    },
    waiting: [],
    waiting_by_purpose: {
      service: [],
      purchase: [],
      accessory: [],
      credit: []
    }
  });
  const [soundSettings, setSoundSettings] = useState<SoundSettings>({});
  const [soundStatus, setSoundStatus] = useState("Suara display belum aktif");
  const [isSoundEnabled, setIsSoundEnabled] = useState(false);
  const hasReceivedSnapshotRef = useRef(false);
  const currentIdsRef = useRef<Record<QueuePurpose, number | null>>({
    service: null,
    purchase: null,
    accessory: null,
    credit: null
  });
  const soundSettingsRef = useRef<SoundSettings>({});
  const playQueueRef = useRef(Promise.resolve());
  const latestReplayIdRef = useRef<number | null>(null);

  function soundAssetLabel(key: string) {
    const asset = soundSettingsRef.current[key];
    return asset ? `${asset.category} ${asset.label}` : key;
  }

  function playQueueNumber(queueNumber: string) {
    const parts = queueNumberParts(queueNumber);
    const requiredParts = parts.filter((key) => !key.startsWith("intro:") && !key.startsWith("outro:"));
    const missingRequired = requiredParts.filter((key) => !soundSettingsRef.current[key]?.url);
    const urls = parts.map((key) => soundSettingsRef.current[key]?.url || "").filter(Boolean);

    if (parts.length <= 3 || missingRequired.length || !urls.length) {
      setSoundStatus(
        missingRequired.length
          ? `Sound untuk ${queueNumber} belum lengkap: ${missingRequired.map(soundAssetLabel).join(", ")}`
          : `Format nomor ${queueNumber} belum bisa dibacakan`
      );
      return;
    }

    playQueueRef.current = playQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        setSoundStatus(`Memutar ${queueNumber}`);
        for (const url of urls) {
          await playAudioUrl(url);
        }
        setIsSoundEnabled(true);
        setSoundStatus("Suara display aktif");
      })
      .catch(() => {
        setIsSoundEnabled(false);
        setSoundStatus("Browser memblokir suara, klik Aktifkan Suara");
      });
  }

  function queueAnnouncement(item: QueueItem) {
    playQueueNumber(item.queue_number);
  }

  function enableDisplaySound() {
    playSilentAudio()
      .then(() => {
        setIsSoundEnabled(true);
        setSoundStatus("Suara display aktif");
      })
      .catch(() => {
        setIsSoundEnabled(false);
        setSoundStatus("Klik ulang Aktifkan Suara jika browser masih memblokir");
      });
  }

  function testDisplaySound() {
    const currentItem = QUEUE_PURPOSES
      .map((purpose) => snapshot.current_by_purpose[purpose])
      .find((item): item is QueueItem => Boolean(item));

    playQueueNumber(currentItem?.queue_number || "A-1");
  }

  useEffect(() => {
    let active = true;

    function applySnapshot(data: QueueEventPayload) {
      if (!active) return;
      const nextSnapshot = {
        current: data.current || null,
        current_by_purpose: {
          service: data.current_by_purpose?.service || data.current_service || null,
          purchase: data.current_by_purpose?.purchase || data.current_purchase || null,
          accessory: data.current_by_purpose?.accessory || data.current_accessory || null,
          credit: data.current_by_purpose?.credit || data.current_credit || null
        },
        waiting: data.waiting || [],
        waiting_by_purpose: {
          service: data.waiting_by_purpose?.service || data.waiting_service || [],
          purchase: data.waiting_by_purpose?.purchase || data.waiting_purchase || [],
          accessory: data.waiting_by_purpose?.accessory || data.waiting_accessory || [],
          credit: data.waiting_by_purpose?.credit || data.waiting_credit || []
        }
      };

      if (hasReceivedSnapshotRef.current) {
        for (const purpose of QUEUE_PURPOSES) {
          const nextItem = nextSnapshot.current_by_purpose[purpose];
          const nextId = nextItem?.id || null;

          if (nextItem && currentIdsRef.current[purpose] !== nextId) {
            queueAnnouncement(nextItem);
          }
          currentIdsRef.current[purpose] = nextId;
        }
      } else {
        for (const purpose of QUEUE_PURPOSES) {
          currentIdsRef.current[purpose] = nextSnapshot.current_by_purpose[purpose]?.id || null;
        }
        latestReplayIdRef.current = data.latest_replay?.id || null;
        hasReceivedSnapshotRef.current = true;
      }

      setSnapshot(nextSnapshot);

      const latestReplay = data.latest_replay || null;
      if (latestReplay && latestReplay.id !== latestReplayIdRef.current) {
        latestReplayIdRef.current = latestReplay.id;
        queueAnnouncement(latestReplay.queue);
      } else if (!latestReplay && data.replay_queue) {
        queueAnnouncement(data.replay_queue);
      }
    }

    async function load() {
      const response = await fetch("/api/queues", { cache: "no-store" });
      const data = await response.json();
      applySnapshot(data);
    }

    load().catch(() => undefined);
    const events = new EventSource("/api/queues/events");
    events.onmessage = (event) => {
      try {
        applySnapshot(JSON.parse(event.data));
      } catch {
        load().catch(() => undefined);
      }
    };
    events.onerror = () => {
      load().catch(() => undefined);
    };
    const timer = window.setInterval(() => load().catch(() => undefined), 10000);

    return () => {
      active = false;
      events.close();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;

    function loadSounds() {
      return fetch("/api/sounds", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => {
        if (!active) return;
        const settings = data.settings || {};
        soundSettingsRef.current = settings;
        setSoundSettings(settings);
      })
      .catch(() => undefined);
    }

    loadSounds();
    const timer = window.setInterval(loadSounds, 60000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <>
      <aside className="display-sidebar-zone" aria-label="Menu display">
        <div className="display-sidebar-tab" aria-hidden="true">Menu</div>
        <div className="display-sidebar">
          <div>
            <div className="display-sidebar-title">Display Antrian</div>
            <div className={`sound-indicator ${isSoundEnabled ? "is-active" : "is-inactive"}`}>
              <span aria-hidden="true" />
              <b>Suara {isSoundEnabled ? "Aktif" : "Tidak Aktif"}</b>
            </div>
            <p>{Object.values(soundSettings).some((asset) => asset.url) ? soundStatus : "Sound belum disiapkan di admin"}</p>
          </div>

          <nav className="display-sidebar-nav">
            <button className="btn-secondary" type="button" onClick={enableDisplaySound}>Aktifkan Suara</button>
            <button className="btn-secondary" type="button" onClick={testDisplaySound}>Test Suara</button>
            <Link className="button btn-secondary" href="/">Form</Link>
            <Link className="button btn-secondary" href="/admin">Admin</Link>
          </nav>
        </div>
      </aside>

      <main className="display-wrap">
        <section className="display-panel card panel">
          <h1>Nomor Antrian Saat Ini</h1>
          <div className="display-grid">
            {QUEUE_PURPOSES.map((purpose) => (
              <DisplaySlot
                key={purpose}
                title={PURPOSE_LABELS[purpose]}
                item={snapshot.current_by_purpose[purpose]}
                nextNumber={snapshot.waiting_by_purpose[purpose][0]?.queue_number || "-"}
              />
            ))}
          </div>
          <div className="summary">
            {QUEUE_PURPOSES.map((purpose) => (
              <div key={purpose} className="summary-item">
                <span className="hint">Menunggu {PURPOSE_LABELS[purpose]}</span>
                <b>{snapshot.waiting_by_purpose[purpose].length}</b>
              </div>
            ))}
            <div className="summary-item">
              <span className="hint">Total Menunggu</span>
              <b>{snapshot.waiting.length}</b>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
