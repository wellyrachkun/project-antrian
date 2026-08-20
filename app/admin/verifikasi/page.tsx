"use client";

import Link from "next/link";
import { Camera, CheckCircle2, Search, Square } from "lucide-react";
import { FormEvent, useEffect, useRef, useState } from "react";
import { formatQueueTime } from "@/lib/queue-time";
import { PURCHASE_INTENT_LABELS, PURPOSE_LABELS, QUEUE_STATUS_LABELS, QueueItem, QueueStatus } from "@/lib/types";

type BarcodeDetectorResult = {
  rawValue: string;
};

type BarcodeDetectorInstance = {
  detect: (source: HTMLVideoElement) => Promise<BarcodeDetectorResult[]>;
};

type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorInstance;

function getBarcodeDetector() {
  return (window as Window & typeof globalThis & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
}

function parseLookupFromScan(value: string) {
  const trimmedValue = value.trim();

  try {
    const url = new URL(trimmedValue);
    return url.searchParams.get("code") || url.searchParams.get("lookup") || url.pathname.split("/").filter(Boolean).pop() || trimmedValue;
  } catch {
    return trimmedValue;
  }
}

function wilayahLabel(item: QueueItem) {
  return [item.desa_nama, item.kecamatan_nama, item.kabupaten_nama].filter(Boolean).join(", ");
}

function nextStatusFor(item: QueueItem): QueueStatus | null {
  if (item.status === "waiting") return "serving";
  if (item.status === "serving") return "done";
  return null;
}

function queueNoteLabel(purpose: QueueItem["purpose"]) {
  if (purpose === "service") return "Keluhan Kerusakan";
  if (purpose === "purchase") return "HP yang Dicari / Kebutuhan";
  if (purpose === "accessory") return "Aksesoris yang Dicari";
  if (purpose === "credit") return "Kebutuhan Kredit HP";
  return "Keterangan";
}

export default function VerifyQueuePage() {
  const [lookup, setLookup] = useState("");
  const [item, setItem] = useState<QueueItem | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scannerSupport, setScannerSupport] = useState(true);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanFrameRef = useRef<number | null>(null);

  function stopScanner() {
    if (scanFrameRef.current) {
      window.cancelAnimationFrame(scanFrameRef.current);
      scanFrameRef.current = null;
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setIsScanning(false);
  }

  useEffect(() => {
    setScannerSupport(Boolean(getBarcodeDetector()));
    return () => stopScanner();
  }, []);

  async function loadQueue(nextLookup = lookup) {
    const cleanedLookup = nextLookup.trim();
    if (!cleanedLookup) return;

    setIsLoading(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`/api/queues/verify?lookup=${encodeURIComponent(cleanedLookup)}`, { cache: "no-store" });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Data antrian tidak ditemukan.");

      const foundItem = data.item as QueueItem;
      setItem(foundItem);
      setLookup(cleanedLookup);
      setMessage(`Antrian ${foundItem.queue_number} ditemukan.`);
    } catch (err) {
      setItem(null);
      setError(err instanceof Error ? err.message : "Data antrian tidak ditemukan.");
    } finally {
      setIsLoading(false);
    }
  }

  async function updateStatus(status: QueueStatus) {
    if (!item || isUpdating) return;

    setIsUpdating(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/queues/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lookup: item.unique_code || item.queue_number, status })
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Gagal update status antrian.");

      const updatedItem = data.item as QueueItem;
      setItem(updatedItem);
      setMessage(`Status ${updatedItem.queue_number} menjadi ${QUEUE_STATUS_LABELS[updatedItem.status]}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal update status antrian.");
    } finally {
      setIsUpdating(false);
    }
  }

  async function startScanner() {
    const BarcodeDetector = getBarcodeDetector();

    if (!BarcodeDetector) {
      setScannerSupport(false);
      setError("Scanner QR tidak tersedia di browser ini. Gunakan input manual.");
      return;
    }

    setError("");
    setMessage("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = videoRef.current;
      if (!video) return;

      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      setIsScanning(true);

      const detector = new BarcodeDetector({ formats: ["qr_code"] });

      async function scanFrame() {
        const currentVideo = videoRef.current;
        if (!currentVideo || !streamRef.current) return;

        try {
          const codes = await detector.detect(currentVideo);
          const rawValue = codes[0]?.rawValue;

          if (rawValue) {
            const parsedLookup = parseLookupFromScan(rawValue);
            stopScanner();
            setLookup(parsedLookup);
            await loadQueue(parsedLookup);
            return;
          }
        } catch {
          // Keep scanning; camera frames can fail while the video is warming up.
        }

        scanFrameRef.current = window.requestAnimationFrame(scanFrame);
      }

      scanFrameRef.current = window.requestAnimationFrame(scanFrame);
    } catch {
      stopScanner();
      setError("Kamera tidak bisa dibuka. Periksa izin kamera atau gunakan input manual.");
    }
  }

  function submitLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadQueue();
  }

  const nextStatus = item ? nextStatusFor(item) : null;

  return (
    <>
      <header className="topbar">
        <div className="brand">Verifikasi Antrian</div>
        <nav>
          <Link className="button btn-secondary" href="/admin">Admin</Link>
          <Link className="button btn-secondary" href="/">Form</Link>
          <Link className="button btn-secondary" href="/display">Display</Link>
        </nav>
      </header>

      <main className="container verify-layout">
        <section className="card panel verify-panel">
          <h1>Scan atau Input Antrian</h1>
          {message && <div className="alert alert-success">{message}</div>}
          {error && <div className="alert alert-error">{error}</div>}

          <div className="scanner-box">
            <video ref={videoRef} className="scanner-video" muted playsInline />
            {!isScanning && (
              <div className="scanner-placeholder">
                <Camera size={34} />
                <span>{scannerSupport ? "Scanner QR siap digunakan" : "Scanner QR tidak tersedia"}</span>
              </div>
            )}
          </div>

          <div className="btn-row scanner-actions">
            <button className="btn-blue" type="button" onClick={startScanner} disabled={isScanning || isLoading}>
              <Camera size={18} />
              Mulai Scan QR
            </button>
            <button className="btn-secondary" type="button" onClick={stopScanner} disabled={!isScanning}>
              <Square size={18} />
              Stop
            </button>
          </div>

          <form className="verify-form" onSubmit={submitLookup}>
            <label>Nomor Antrian / Kode QR</label>
            <div className="verify-input-row">
              <input value={lookup} onChange={(event) => setLookup(event.target.value)} placeholder="Contoh: A-1 atau JQ-..." />
              <button type="submit" disabled={isLoading || lookup.trim().length === 0}>
                <Search size={18} />
                Cari
              </button>
            </div>
          </form>
        </section>

        <section className="card panel verify-panel">
          <h2>Detail Antrian</h2>
          {item ? (
            <div className="verify-detail">
              <div className="verify-number">{item.queue_number}</div>
              <span className={`badge status-${item.status}`}>{QUEUE_STATUS_LABELS[item.status]}</span>

              <div className="verify-info-grid">
                <div>
                  <span>Nama</span>
                  <b>{item.name}</b>
                </div>
                <div>
                  <span>No Telp</span>
                  <b>{item.phone}</b>
                </div>
                <div>
                  <span>Tujuan</span>
                  <b>{PURPOSE_LABELS[item.purpose]}</b>
                </div>
                <div>
                  <span>Waktu Ambil</span>
                  <b>{formatQueueTime(item.created_at)}</b>
                </div>
              </div>

              {wilayahLabel(item) && (
                <div className="verify-address">
                  <span>Wilayah</span>
                  <b>{wilayahLabel(item)}</b>
                </div>
              )}

              {item.address && (
                <div className="verify-address">
                  <span>Alamat</span>
                  <b>{item.address}</b>
                </div>
              )}

              {item.service_note && (
                <div className="verify-address">
                  <span>{queueNoteLabel(item.purpose)}</span>
                  <b>{item.service_note}</b>
                </div>
              )}

              {item.purchase_intent && (
                <div className="verify-address">
                  <span>Tujuan Kedatangan</span>
                  <b>{PURCHASE_INTENT_LABELS[item.purchase_intent] || item.purchase_intent}</b>
                </div>
              )}

              <div className="verify-actions">
                <button className="btn-blue" type="button" onClick={() => updateStatus("serving")} disabled={isUpdating || item.status !== "waiting"}>
                  Sedang Diproses
                </button>
                <button type="button" onClick={() => updateStatus("done")} disabled={isUpdating || item.status !== "serving"}>
                  <CheckCircle2 size={18} />
                  Selesai
                </button>
              </div>

              {nextStatus && <p className="hint">Tahap berikutnya: {QUEUE_STATUS_LABELS[nextStatus]}.</p>}
            </div>
          ) : (
            <p className="hint">Cari atau scan tiket untuk melihat detail antrian.</p>
          )}
        </section>
      </main>
    </>
  );
}
