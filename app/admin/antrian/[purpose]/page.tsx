"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { PURPOSE_LABELS, QUEUE_PURPOSES, QUEUE_STATUS_LABELS, QueueItem, QueuePurpose } from "@/lib/types";

type Snapshot = {
  current: QueueItem | null;
  current_by_purpose: Record<QueuePurpose, QueueItem | null>;
  waiting: QueueItem[];
  waiting_by_purpose: Record<QueuePurpose, QueueItem[]>;
  recent: QueueItem[];
};

const emptySnapshot: Snapshot = {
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
  },
  recent: []
};

function normalizeSnapshot(data: Partial<Snapshot> & Record<string, unknown>): Snapshot {
  return {
    current: data.current || null,
    current_by_purpose: {
      service: data.current_by_purpose?.service || data.current_service || null,
      purchase: data.current_by_purpose?.purchase || data.current_purchase || null,
      accessory: data.current_by_purpose?.accessory || data.current_accessory || null,
      credit: data.current_by_purpose?.credit || data.current_credit || null
    } as Record<QueuePurpose, QueueItem | null>,
    waiting: data.waiting || [],
    waiting_by_purpose: {
      service: data.waiting_by_purpose?.service || data.waiting_service || [],
      purchase: data.waiting_by_purpose?.purchase || data.waiting_purchase || [],
      accessory: data.waiting_by_purpose?.accessory || data.waiting_accessory || [],
      credit: data.waiting_by_purpose?.credit || data.waiting_credit || []
    } as Record<QueuePurpose, QueueItem[]>,
    recent: data.recent || []
  };
}

function QueueRow({ item }: { item: QueueItem }) {
  const wilayah = [item.desa_nama, item.kecamatan_nama, item.kabupaten_nama].filter(Boolean).join(", ");

  return (
    <div className="queue-row">
      <div className="queue-row-number">{item.queue_number}</div>
      <div>
        <div className="queue-row-title">{item.name}</div>
        <div className="queue-row-meta">{item.phone} | {PURPOSE_LABELS[item.purpose]}</div>
        {wilayah && <div className="queue-row-meta">{wilayah}</div>}
        {item.service_note && (
          <div className="queue-row-note">
            <span>{queueNoteLabel(item.purpose)}</span>
            <p>{item.service_note}</p>
          </div>
        )}
      </div>
      <span className={`badge status-${item.status}`}>{QUEUE_STATUS_LABELS[item.status]}</span>
    </div>
  );
}

function queueNoteLabel(purpose: QueuePurpose) {
  if (purpose === "service") return "Keluhan Kerusakan";
  if (purpose === "purchase") return "HP yang Dicari / Kebutuhan";
  if (purpose === "accessory") return "Aksesoris yang Dicari";
  return "Kebutuhan Kredit HP";
}

export default function PurposeQueueControlPage() {
  const params = useParams<{ purpose: string }>();
  const purpose = params.purpose as QueuePurpose;
  const [snapshot, setSnapshot] = useState<Snapshot>(emptySnapshot);
  const [isCalling, setIsCalling] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayCooldown, setReplayCooldown] = useState(0);
  const [message, setMessage] = useState("");

  if (!QUEUE_PURPOSES.includes(purpose)) {
    notFound();
  }

  const current = snapshot.current_by_purpose[purpose];
  const waiting = snapshot.waiting_by_purpose[purpose];
  const next = waiting[0] || null;
  const recentForPurpose = useMemo(() => snapshot.recent.filter((item) => item.purpose === purpose), [purpose, snapshot.recent]);

  async function load() {
    const response = await fetch("/api/queues", { cache: "no-store" });
    const data = await response.json();
    setSnapshot(normalizeSnapshot(data));
  }

  useEffect(() => {
    load().catch(() => undefined);

    const events = new EventSource("/api/queues/events");
    events.onmessage = (event) => {
      try {
        setSnapshot(normalizeSnapshot(JSON.parse(event.data)));
      } catch {
        load().catch(() => undefined);
      }
    };
    events.onerror = () => load().catch(() => undefined);

    const timer = window.setInterval(() => load().catch(() => undefined), 4000);
    return () => {
      events.close();
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (replayCooldown <= 0) return;

    const timer = window.setTimeout(() => {
      setReplayCooldown((value) => Math.max(0, value - 1));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [replayCooldown]);

  async function callNext() {
    setIsCalling(true);
    setMessage("");

    try {
      const response = await fetch("/api/queues/next", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose })
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Gagal memanggil antrian.");

      setSnapshot(normalizeSnapshot(data.snapshot));
      setMessage(
        data.current
          ? `Memanggil ${data.current.queue_number} - ${data.current.name}`
          : `Tidak ada antrian ${PURPOSE_LABELS[purpose]} yang menunggu.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Gagal memanggil antrian.");
    } finally {
      setIsCalling(false);
    }
  }

  async function replayCurrent() {
    if (!current || replayCooldown > 0) return;

    setIsReplaying(true);
    setMessage("");

    try {
      const response = await fetch("/api/queues/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose })
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Gagal panggil ulang antrian.");

      setReplayCooldown(3);
      setMessage(`Panggil ulang ${data.current.queue_number} - ${data.current.name}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Gagal panggil ulang antrian.");
    } finally {
      setIsReplaying(false);
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">Kontrol {PURPOSE_LABELS[purpose]}</div>
        <nav>
          <Link className="button btn-secondary" href="/admin">Admin</Link>
          <Link className="button btn-secondary" href="/display">Display</Link>
          <Link className="button btn-secondary" href="/admin/verifikasi">Verifikasi</Link>
        </nav>
      </header>

      <main className="container queue-focus-container">
        <section className="card panel queue-focus-hero">
          <div>
            <p className="hint">Current In Progress</p>
            <h1>{PURPOSE_LABELS[purpose]}</h1>
          </div>

          {message && <div className="alert alert-success">{message}</div>}

          <div className="queue-focus-grid">
            <div className="queue-focus-current">
              <div className="queue-focus-card-header">
                <span>Sedang Dilayani</span>
                <button className="btn-secondary queue-focus-replay-button" type="button" onClick={replayCurrent} disabled={!current || isReplaying || replayCooldown > 0}>
                  {isReplaying ? "..." : replayCooldown > 0 ? `${replayCooldown}d` : "Panggil Ulang"}
                </button>
              </div>
              <b>{current?.queue_number || "-"}</b>
              <small>{current ? current.name : "Belum ada nomor berjalan"}</small>
              {current?.service_note && (
                <div className="queue-focus-note">
                  <span>{queueNoteLabel(current.purpose)}</span>
                  <p>{current.service_note}</p>
                </div>
              )}
            </div>

            <div className="queue-focus-next">
              <span>Berikutnya</span>
              <b>{next?.queue_number || "-"}</b>
              <small>{next ? `${next.name} | Menunggu ${waiting.length}` : "Tidak ada antrian menunggu"}</small>
              <button className="btn-blue queue-focus-next-button" type="button" onClick={callNext} disabled={isCalling}>
                {isCalling ? "Memanggil..." : `Next ${PURPOSE_LABELS[purpose]}`}
              </button>
            </div>
          </div>
        </section>

        <section className="queue-focus-tabs" aria-label="Pilih tujuan antrian">
          {QUEUE_PURPOSES.map((item) => (
            <Link key={item} className={`queue-focus-tab${item === purpose ? " is-active" : ""}`} href={`/admin/antrian/${item}`}>
              {PURPOSE_LABELS[item]}
            </Link>
          ))}
        </section>

        <section className="card panel" style={{ marginTop: 18 }}>
          <h2>Antrian Menunggu {PURPOSE_LABELS[purpose]}</h2>
          <div className="list">
            {waiting.length > 0 ? waiting.map((item) => <QueueRow key={item.id} item={item} />) : <p className="hint">Belum ada antrian menunggu untuk tujuan ini.</p>}
          </div>
        </section>

        <section className="card panel" style={{ marginTop: 18 }}>
          <h2>Riwayat Terbaru {PURPOSE_LABELS[purpose]}</h2>
          <div className="list">
            {recentForPurpose.length > 0 ? recentForPurpose.map((item) => <QueueRow key={item.id} item={item} />) : <p className="hint">Belum ada riwayat terbaru untuk tujuan ini.</p>}
          </div>
        </section>
      </main>
    </>
  );
}
