"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Upload, Volume2 } from "lucide-react";
import { DEFAULT_PRINTER_SETTINGS, loadPrinterSettings, PrinterPaperSize, PrinterSettings, savePrinterSettings } from "@/lib/printer-settings";
import { AdSettings, AdSlot, PURPOSE_LABELS, QUEUE_PURPOSES, QUEUE_STATUS_LABELS, QueueItem, QueuePurpose, SoundAsset, SoundSettings } from "@/lib/types";

type Snapshot = {
  current: QueueItem | null;
  current_by_purpose: Record<QueuePurpose, QueueItem | null>;
  waiting: QueueItem[];
  waiting_by_purpose: Record<QueuePurpose, QueueItem[]>;
  recent: QueueItem[];
};

const emptyAdSettings: AdSettings = {
  top: { enabled: false, title: "", body: "", image_url: "", image_urls: [] },
  bottom: { enabled: false, title: "", body: "", image_url: "", image_urls: [] }
};

const soundSections: Array<{ title: string; category: SoundAsset["category"] }> = [
  { title: "Satuan (1 - 9)", category: "unit" },
  { title: "Belasan (11 - 19)", category: "teen" },
  { title: "Puluhan (10 - 90)", category: "tens" },
  { title: "Alphabets (A - Z)", category: "alphabet" },
  { title: "Intro", category: "intro" },
  { title: "Outro", category: "outro" }
];

type AdUploadState = {
  top: { files: File[]; previewUrls: string[] };
};

type SoundUploadState = Record<string, {
  file: File;
  previewUrl: string;
  duration: number;
}>;

type SoundTestSelection = {
  introKey: string;
  alphabetKey: string;
  numberValue: string;
  outroKey: string;
};

type SoundTestOption = {
  key: string;
  label: string;
  url: string;
};

function adSlotImages(slot: AdSlot) {
  return slot.image_urls.length > 0 ? slot.image_urls : slot.image_url ? [slot.image_url] : [];
}

function soundKey(category: string, value: string | number) {
  return `${category}:${value}`;
}

function soundUrl(settings: SoundSettings, uploads: SoundUploadState, key: string) {
  return uploads[key]?.previewUrl || settings[key]?.url || "";
}

function numberSoundKeys(number: number) {
  if (number >= 1 && number <= 9) return [soundKey("unit", number)];
  if (number >= 11 && number <= 19) return [soundKey("teen", number)];
  if (number >= 10 && number <= 90) {
    const tens = Math.floor(number / 10) * 10;
    const unit = number % 10;
    return unit > 0 ? [soundKey("tens", tens), soundKey("unit", unit)] : [soundKey("tens", tens)];
  }

  return [];
}

function playAudioUrl(url: string) {
  return new Promise<void>((resolve, reject) => {
    const audio = new Audio(url);
    audio.addEventListener("ended", () => resolve(), { once: true });
    audio.addEventListener("error", () => reject(new Error("Audio gagal diputar.")), { once: true });
    audio.play().catch(reject);
  });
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
      </div>
      <span className={`badge status-${item.status}`}>{QUEUE_STATUS_LABELS[item.status]}</span>
    </div>
  );
}

function AdSlotEditor({
  slot,
  upload,
  onChange,
  onFilesChange,
  onRemoveImage,
  onRemoveUpload
}: {
  slot: AdSlot;
  upload: { files: File[]; previewUrls: string[] };
  onChange: (slot: AdSlot) => void;
  onFilesChange: (files: File[]) => void;
  onRemoveImage: (index: number) => void;
  onRemoveUpload: (index: number) => void;
}) {
  const savedImages = adSlotImages(slot);
  const totalImages = savedImages.length + upload.files.length;

  return (
    <fieldset className="ad-slot-editor">
      <legend>Iklan Carousel Atas</legend>
      <label className="toggle-row">
        <input type="checkbox" checked={slot.enabled} onChange={(event) => onChange({ ...slot, enabled: event.target.checked })} />
        <span>Aktifkan iklan</span>
      </label>

      <label htmlFor="top-ad-files">Upload Gambar Banner</label>
      <input
        key={upload.previewUrls.join("|") || "empty"}
        id="top-ad-files"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        disabled={totalImages >= 5}
        onChange={(event) => onFilesChange(Array.from(event.target.files || []))}
      />
      <p className="hint">Format JPG, PNG, WebP, atau GIF. Maksimal 8 MB per gambar. Maksimal 5 gambar.</p>

      {(savedImages.length > 0 || upload.previewUrls.length > 0) && (
        <div className="ad-upload-preview-grid">
          {savedImages.map((imageUrl, index) => (
            <div key={`${imageUrl}-${index}`} className="ad-upload-preview">
              <img src={imageUrl} alt="" />
              <button className="btn-secondary" type="button" onClick={() => onRemoveImage(index)}>Hapus</button>
            </div>
          ))}
          {upload.previewUrls.map((imageUrl, index) => (
            <div key={`${imageUrl}-${index}`} className="ad-upload-preview">
              <img src={imageUrl} alt="" />
              <button className="btn-secondary" type="button" onClick={() => onRemoveUpload(index)}>Batal</button>
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}

function SoundCropModal({
  label,
  upload,
  onApply,
  onClose
}: {
  label: string;
  upload: SoundUploadState[string];
  onApply: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    const context = new AudioContext();

    upload.file.arrayBuffer()
      .then((buffer) => context.decodeAudioData(buffer))
      .then((audioBuffer) => {
        if (!active) return;
        const channels = Array.from({ length: audioBuffer.numberOfChannels }, (_, index) => audioBuffer.getChannelData(index));
        const bucketCount = 120;
        const bucketSize = Math.max(1, Math.floor(audioBuffer.length / bucketCount));
        const nextPeaks = Array.from({ length: bucketCount }, (_, bucketIndex) => {
          let sum = 0;
          let count = 0;
          const start = bucketIndex * bucketSize;
          const end = Math.min(audioBuffer.length, start + bucketSize);

          for (let index = start; index < end; index += 1) {
            for (const channel of channels) {
              const sample = channel[index] || 0;
              sum += sample * sample;
              count += 1;
            }
          }

          return Math.sqrt(sum / Math.max(1, count));
        });
        const sortedPeaks = [...nextPeaks].sort((first, second) => first - second);
        const referencePeak = sortedPeaks[Math.floor(sortedPeaks.length * 0.92)] || Math.max(...nextPeaks, 0.1);

        setPeaks(nextPeaks.map((peak) => Math.max(0.08, Math.min(1, peak / Math.max(referencePeak, 0.001)))));
      })
      .catch(() => setPeaks([]))
      .finally(() => context.close().catch(() => undefined));

    return () => {
      active = false;
      context.close().catch(() => undefined);
    };
  }, [upload.file]);

  function previewSelection() {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    audio.currentTime = 0;
    audio.play().then(() => setIsPlaying(true)).catch(() => undefined);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal-panel sound-crop-modal" role="dialog" aria-modal="true" aria-labelledby="sound-crop-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 id="sound-crop-title">Review Sound {label}</h2>
            <p className="hint">{upload.file.name}</p>
          </div>
          <button className="btn-secondary modal-close" type="button" onClick={onClose} aria-label="Tutup">x</button>
        </div>

        <audio
          ref={audioRef}
          src={upload.previewUrl}
          onEnded={() => setIsPlaying(false)}
        />

        <div className="sound-crop-board">
          <button className="sound-preview-button" type="button" onClick={previewSelection} aria-label={isPlaying ? "Pause preview" : "Play preview"}>
            {isPlaying ? <Pause size={26} /> : <Play size={28} />}
          </button>
          <div className="sound-waveform is-review-only">
            <div className="sound-bars">
              {(peaks.length > 0 ? peaks : Array.from({ length: 120 }, () => 0.1)).map((peak, index) => (
                <span key={index} style={{ height: `${Math.max(8, peak * 86)}%` }} />
              ))}
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <button className="btn-secondary" type="button" onClick={onClose}>Batal</button>
          <button
            type="button"
            disabled={isApplying}
            onClick={async () => {
              setIsApplying(true);
              await onApply();
              setIsApplying(false);
            }}
          >
            {isApplying ? "Memproses..." : "Gunakan"}
          </button>
        </div>
      </section>
    </div>
  );
}

function SoundTestModal({
  soundSettings,
  soundUploads,
  onClose
}: {
  soundSettings: SoundSettings;
  soundUploads: SoundUploadState;
  onClose: () => void;
}) {
  const [selection, setSelection] = useState<SoundTestSelection>({
    introKey: "",
    alphabetKey: "",
    numberValue: "",
    outroKey: ""
  });
  const [status, setStatus] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);

  const introOptions = useMemo(() => soundOptions(soundSettings, soundUploads, "intro"), [soundSettings, soundUploads]);
  const alphabetOptions = useMemo(() => soundOptions(soundSettings, soundUploads, "alphabet"), [soundSettings, soundUploads]);
  const outroOptions = useMemo(() => soundOptions(soundSettings, soundUploads, "outro"), [soundSettings, soundUploads]);
  const numberOptions = useMemo(() => Array.from({ length: 90 }, (_, index) => {
    const value = index + 1;
    const keys = numberSoundKeys(value);
    const urls = keys.map((key) => soundUrl(soundSettings, soundUploads, key));

    return {
      value: String(value),
      label: String(value),
      keys,
      urls
    };
  }).filter((option) => option.keys.length > 0 && option.urls.every(Boolean)), [soundSettings, soundUploads]);

  useEffect(() => {
    setSelection((current) => ({
      introKey: introOptions.some((option) => option.key === current.introKey) ? current.introKey : introOptions[0]?.key || "",
      alphabetKey: alphabetOptions.some((option) => option.key === current.alphabetKey) ? current.alphabetKey : alphabetOptions[0]?.key || "",
      numberValue: numberOptions.some((option) => option.value === current.numberValue) ? current.numberValue : numberOptions[0]?.value || "",
      outroKey: current.outroKey && outroOptions.some((option) => option.key === current.outroKey) ? current.outroKey : ""
    }));
  }, [introOptions, alphabetOptions, numberOptions, outroOptions]);

  function validateSelection() {
    const selectedIntro = introOptions.find((option) => option.key === selection.introKey);
    const selectedAlphabet = alphabetOptions.find((option) => option.key === selection.alphabetKey);
    const selectedNumber = numberOptions.find((option) => option.value === selection.numberValue);
    const selectedOutro = outroOptions.find((option) => option.key === selection.outroKey);
    const missing: string[] = [];

    if (!selectedIntro?.url) missing.push("Intro");
    if (!selectedAlphabet?.url) missing.push("Alphabet");
    if (!selectedNumber) {
      missing.push("Nomor");
    } else {
      const missingNumberParts = selectedNumber.keys.filter((key) => !soundUrl(soundSettings, soundUploads, key));
      if (missingNumberParts.length > 0) {
        missing.push(`Nomor ${selection.numberValue}: ${missingNumberParts.map((key) => soundSettings[key]?.label || key).join(", ")}`);
      }
    }

    return {
      selectedIntro,
      selectedAlphabet,
      selectedNumber,
      selectedOutro,
      missing
    };
  }

  async function testSound() {
    const { selectedIntro, selectedAlphabet, selectedNumber, selectedOutro, missing } = validateSelection();

    if (missing.length > 0) {
      setStatus(`Audio belum lengkap: ${missing.join("; ")}.`);
      return;
    }

    const urls = [
      selectedIntro?.url,
      selectedAlphabet?.url,
      ...(selectedNumber?.urls || []),
      selectedOutro?.url
    ].filter(Boolean) as string[];

    setIsPlaying(true);
    setStatus(`Memutar test sound nomor ${selection.numberValue}.`);

    try {
      for (const url of urls) {
        await playAudioUrl(url);
      }
      setStatus("Test sound selesai.");
    } catch {
      setStatus("Audio gagal diputar. Pastikan browser mengizinkan suara.");
    } finally {
      setIsPlaying(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="modal-panel sound-test-modal" role="dialog" aria-modal="true" aria-labelledby="sound-test-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2 id="sound-test-title">Test Sound</h2>
          <button className="btn-secondary modal-close" type="button" onClick={onClose} aria-label="Tutup">x</button>
        </div>

        <div className="sound-test-grid">
          <label>
            <span>Intro</span>
            <select value={selection.introKey} onChange={(event) => setSelection((current) => ({ ...current, introKey: event.target.value }))}>
              {introOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select>
          </label>

          <label>
            <span>Alphabets</span>
            <select value={selection.alphabetKey} onChange={(event) => setSelection((current) => ({ ...current, alphabetKey: event.target.value }))}>
              {alphabetOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select>
          </label>

          <label>
            <span>Nomor</span>
            <select value={selection.numberValue} onChange={(event) => setSelection((current) => ({ ...current, numberValue: event.target.value }))}>
              {numberOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>

          <label>
            <span>Outro</span>
            <select value={selection.outroKey} onChange={(event) => setSelection((current) => ({ ...current, outroKey: event.target.value }))}>
              <option value="">Kosong</option>
              {outroOptions.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
            </select>
          </label>
        </div>

        {(!introOptions.length || !alphabetOptions.length || !numberOptions.length) && (
          <div className="alert">Pilihan test belum lengkap. Minimal perlu Intro, Alphabet, dan audio nomor yang tersedia.</div>
        )}
        {status && <p className="sound-test-status">{status}</p>}

        <div className="modal-actions">
          <button className="btn-secondary" type="button" onClick={onClose}>Tutup</button>
          <button type="button" onClick={testSound} disabled={isPlaying}>
            {isPlaying ? "Memutar..." : "Test"}
          </button>
        </div>
      </section>
    </div>
  );
}

function soundOptions(settings: SoundSettings, uploads: SoundUploadState, category: SoundAsset["category"]): SoundTestOption[] {
  return Object.entries(settings)
    .filter(([, asset]) => asset.category === category && soundUrl(settings, uploads, `${asset.category}:${asset.value}`))
    .sort(([, first], [, second]) => Number(first.value) - Number(second.value) || first.value.localeCompare(second.value))
    .map(([key, asset]) => ({
      key,
      label: asset.label,
      url: soundUrl(settings, uploads, key)
    }));
}

function SoundAssetEditor({
  asset,
  upload,
  onFileChange,
  onReviewSound,
  onRemoveSaved,
  onRemoveUpload
}: {
  asset: SoundAsset;
  upload?: SoundUploadState[string];
  onFileChange: (key: string, file: File) => void;
  onReviewSound: (key: string) => void;
  onRemoveSaved: (key: string) => void;
  onRemoveUpload: (key: string) => void;
}) {
  const key = `${asset.category}:${asset.value}`;
  const audioUrl = upload?.previewUrl || asset.url;
  const inputId = `sound-file-${key.replace(/[^a-z0-9]+/gi, "-")}`;

  return (
    <div className="sound-asset-row">
      <div className="sound-asset-label">
        <b>{asset.label}</b>
        <span>{asset.url || upload ? "Suara tersedia" : "Belum ada suara"}</span>
      </div>
      <div className="sound-asset-control">
        <input
          id={inputId}
          className="sound-file-input"
          type="file"
          accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/webm,audio/mp4,audio/aac"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onFileChange(key, file);
          }}
        />
        <label className="sound-file-button" htmlFor={inputId}>
          <Upload size={16} />
          <span>{upload ? upload.file.name : "Upload Sound"}</span>
        </label>
        {audioUrl && <audio controls src={audioUrl} />}
      </div>
      <div className="sound-asset-actions">
        {upload && <button className="btn-secondary" type="button" onClick={() => onReviewSound(key)}><Play size={14} /> Review</button>}
        {upload && <button className="btn-secondary" type="button" onClick={() => onRemoveUpload(key)}>Batal</button>}
        {asset.url && <button className="btn-secondary" type="button" onClick={() => onRemoveSaved(key)}>Hapus</button>}
      </div>
    </div>
  );
}

export default function AdminPage() {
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
    },
    recent: []
  });
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>(DEFAULT_PRINTER_SETTINGS);
  const [adSettings, setAdSettings] = useState<AdSettings>(emptyAdSettings);
  const [adUploads, setAdUploads] = useState<AdUploadState>({
    top: { files: [], previewUrls: [] }
  });
  const [soundSettings, setSoundSettings] = useState<SoundSettings>({});
  const [soundUploads, setSoundUploads] = useState<SoundUploadState>({});
  const [activeSoundCropKey, setActiveSoundCropKey] = useState<string | null>(null);
  const [isSavingAds, setIsSavingAds] = useState(false);
  const [isSavingSounds, setIsSavingSounds] = useState(false);
  const [isPrinterModalOpen, setIsPrinterModalOpen] = useState(false);
  const [isSoundTestModalOpen, setIsSoundTestModalOpen] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    const response = await fetch("/api/queues", { cache: "no-store" });
    const data = await response.json();
    setSnapshot({
      current: data.current,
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
      },
      recent: data.recent || []
    });
  }

  useEffect(() => {
    setPrinterSettings(loadPrinterSettings());
    load().catch(() => undefined);
    fetch("/api/ads", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => setAdSettings(data.settings || emptyAdSettings))
      .catch(() => undefined);
    fetch("/api/sounds", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => setSoundSettings(data.settings || {}))
      .catch(() => undefined);
    const timer = window.setInterval(() => load().catch(() => undefined), 2500);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  function updatePrinterSettings(settings: PrinterSettings) {
    setPrinterSettings(settings);
    savePrinterSettings(settings);
  }

  function updateAdUpload(files: File[]) {
    setAdUploads((current) => {
      const savedImages = adSlotImages(adSettings.top);
      const availableSlots = Math.max(0, 5 - savedImages.length - current.top.files.length);
      const acceptedFiles = files.slice(0, availableSlots);
      const nextPreviewUrls = acceptedFiles.map((file) => URL.createObjectURL(file));

      return {
        top: {
          files: [...current.top.files, ...acceptedFiles],
          previewUrls: [...current.top.previewUrls, ...nextPreviewUrls]
        }
      };
    });
  }

  function removeAdImage(index: number) {
    setAdSettings((current) => ({
      ...current,
      top: {
        ...current.top,
        image_urls: adSlotImages(current.top).filter((_, itemIndex) => itemIndex !== index),
        image_url: adSlotImages(current.top).filter((_, itemIndex) => itemIndex !== index)[0] || ""
      }
    }));
  }

  function removeAdUpload(index: number) {
    setAdUploads((current) => {
      const previewUrl = current.top.previewUrls[index];
      if (previewUrl) URL.revokeObjectURL(previewUrl);

      return {
        top: {
          files: current.top.files.filter((_, itemIndex) => itemIndex !== index),
          previewUrls: current.top.previewUrls.filter((_, itemIndex) => itemIndex !== index)
        }
      };
    });
  }

  function updateSoundUpload(key: string, file: File) {
    const previewUrl = URL.createObjectURL(file);
    const audio = new Audio(previewUrl);

    audio.addEventListener("loadedmetadata", () => {
      setSoundUploads((current) => {
        const previous = current[key];
        if (previous) URL.revokeObjectURL(previous.previewUrl);

        return {
          ...current,
          [key]: {
            file,
            previewUrl,
            duration: Number.isFinite(audio.duration) ? Number(audio.duration.toFixed(2)) : 0
          }
        };
      });
      setActiveSoundCropKey(key);
    }, { once: true });

    audio.addEventListener("error", () => {
      URL.revokeObjectURL(previewUrl);
      setMessage("File suara tidak bisa dibaca.");
    }, { once: true });
  }

  function removeSound(key: string) {
    setSoundSettings((current) => ({
      ...current,
      [key]: {
        ...current[key],
        url: ""
      }
    }));
  }

  function removeSoundUpload(key: string) {
    setSoundUploads((current) => {
      const upload = current[key];
      if (upload) URL.revokeObjectURL(upload.previewUrl);
      const next = { ...current };
      delete next[key];

      return next;
    });
  }

  async function logoutPin() {
    await fetch("/api/pin/logout", { method: "POST" }).catch(() => undefined);
    setMessage("");
    window.location.href = "/pin";
  }

  async function saveAds() {
    setIsSavingAds(true);
    setMessage("");

    try {
      const body = new FormData();

      body.set("settings", JSON.stringify(adSettings));
      body.set("top_enabled", String(adSettings.top.enabled));
      body.set("bottom_enabled", String(adSettings.bottom.enabled));
      for (const file of adUploads.top.files) {
        body.append("top_files", file);
      }

      const response = await fetch("/api/ads", {
        method: "POST",
        body
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Gagal menyimpan iklan.");

      setAdSettings(data.settings || adSettings);
      setAdUploads((current) => {
        current.top.previewUrls.forEach((previewUrl) => URL.revokeObjectURL(previewUrl));

        return {
          top: { files: [], previewUrls: [] }
        };
      });
      setMessage("Pengaturan iklan berhasil disimpan.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Gagal menyimpan iklan.");
    } finally {
      setIsSavingAds(false);
    }
  }

  async function saveSounds() {
    setIsSavingSounds(true);
    setMessage("");

    try {
      const body = new FormData();
      const nextSettings: SoundSettings = { ...soundSettings };

      for (const [key, upload] of Object.entries(soundUploads)) {
        body.set(`sound_file:${key}`, upload.file);
      }

      body.set("settings", JSON.stringify(nextSettings));

      const response = await fetch("/api/sounds", {
        method: "POST",
        body
      });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || "Gagal menyimpan suara.");

      setSoundSettings(data.settings || soundSettings);
      setSoundUploads((current) => {
        Object.values(current).forEach((upload) => URL.revokeObjectURL(upload.previewUrl));
        return {};
      });
      setMessage("Pengaturan suara berhasil disimpan.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Gagal menyimpan suara.");
    } finally {
      setIsSavingSounds(false);
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">Admin Antrian</div>
        <nav>
          <Link className="button btn-secondary" href="/">Form</Link>
          <Link className="button btn-secondary" href="/display">Display</Link>
          <Link className="button btn-secondary" href="/admin/verifikasi">Verifikasi</Link>
          <button className="btn-secondary" type="button" onClick={() => setIsPrinterModalOpen(true)}>Printer</button>
          <button className="btn-secondary" type="button" onClick={logoutPin}>Logout PIN</button>
        </nav>
      </header>

      <main className="container">
        <section className="card panel">
          <h1>Kontrol Antrian</h1>
          {message && <div className="alert alert-success">{message}</div>}

          <div className="summary">
            {QUEUE_PURPOSES.map((purpose) => (
              <div key={purpose} className="summary-item">
                <span className="hint">Current {PURPOSE_LABELS[purpose]}</span>
                <b>{snapshot.current_by_purpose[purpose]?.queue_number || "-"}</b>
                <small>Berikutnya {snapshot.waiting_by_purpose[purpose][0]?.queue_number || "-"} | Menunggu {snapshot.waiting_by_purpose[purpose].length}</small>
                <Link className="button btn-secondary summary-control-link" href={`/admin/antrian/${purpose}`}>Buka Kontrol</Link>
              </div>
            ))}
            <div className="summary-item">
              <span className="hint">Total Menunggu</span>
              <b>{snapshot.waiting.length}</b>
            </div>
          </div>
        </section>

        <section className="card panel" style={{ marginTop: 18 }}>
          <h2>Manage Iklan Kiosk</h2>
          <AdSlotEditor
            slot={adSettings.top}
            upload={adUploads.top}
            onChange={(slot) => setAdSettings((current) => ({ ...current, top: slot }))}
            onFilesChange={updateAdUpload}
            onRemoveImage={removeAdImage}
            onRemoveUpload={removeAdUpload}
          />
          <div className="btn-row">
            <button type="button" onClick={saveAds} disabled={isSavingAds}>{isSavingAds ? "Menyimpan..." : "Simpan Iklan"}</button>
          </div>
        </section>

        <section className="card panel" style={{ marginTop: 18 }}>
          <h2>Manage Sound</h2>
          <p className="hint">Upload potongan suara untuk menyusun panggilan seperti Intro + B + Tiga Puluh + Satu + Outro.</p>
          <div className="sound-section-list">
            {soundSections.map((section, index) => {
              const assets = Object.entries(soundSettings)
                .filter(([, asset]) => asset.category === section.category)
                .sort(([, first], [, second]) => Number(first.value) - Number(second.value) || first.value.localeCompare(second.value));

              return (
                <details key={section.category} className="sound-section" open={index < 2}>
                  <summary>
                    <span>{section.title}</span>
                    <b>{assets.filter(([, asset]) => asset.url).length}/{assets.length}</b>
                  </summary>
                  <div className="sound-asset-list">
                    {assets.map(([key, asset]) => (
                      <SoundAssetEditor
                        key={key}
                        asset={asset}
                        upload={soundUploads[key]}
                        onFileChange={updateSoundUpload}
                        onReviewSound={setActiveSoundCropKey}
                        onRemoveSaved={removeSound}
                        onRemoveUpload={removeSoundUpload}
                      />
                    ))}
                  </div>
                </details>
              );
            })}
          </div>
          <div className="btn-row sound-save-row">
            <button className="btn-secondary" type="button" onClick={() => setIsSoundTestModalOpen(true)}><Volume2 size={16} /> Test Sound</button>
            <button type="button" onClick={saveSounds} disabled={isSavingSounds}>{isSavingSounds ? "Menyimpan..." : "Simpan Sound"}</button>
          </div>
        </section>

        <section className="card panel" style={{ marginTop: 18 }}>
          <h2>Antrian Menunggu</h2>
          <div className="list">
            {snapshot.waiting.length > 0 ? snapshot.waiting.map((item) => <QueueRow key={item.id} item={item} />) : <p className="hint">Belum ada antrian menunggu.</p>}
          </div>
        </section>

        <section className="card panel" style={{ marginTop: 18 }}>
          <h2>Riwayat Terbaru</h2>
          <div className="list">
            {snapshot.recent.length > 0 ? snapshot.recent.map((item) => <QueueRow key={item.id} item={item} />) : <p className="hint">Belum ada data antrian.</p>}
          </div>
        </section>
      </main>

      {isPrinterModalOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setIsPrinterModalOpen(false)}>
          <section className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="printer-settings-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 id="printer-settings-title">Konfigurasi Printer</h2>
              <button className="btn-secondary modal-close" type="button" onClick={() => setIsPrinterModalOpen(false)} aria-label="Tutup">×</button>
            </div>

            <div className="setting-group">
              <label>Ukuran kertas thermal</label>
              <div className="segmented-control">
                {(["58mm", "80mm"] as PrinterPaperSize[]).map((paperSize) => (
                  <button
                    key={paperSize}
                    className={printerSettings.paperSize === paperSize ? "is-selected" : ""}
                    type="button"
                    onClick={() => updatePrinterSettings({ ...printerSettings, paperSize })}
                    aria-pressed={printerSettings.paperSize === paperSize}
                  >
                    {paperSize}
                  </button>
                ))}
              </div>
            </div>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={printerSettings.autoPrint}
                onChange={(event) => updatePrinterSettings({ ...printerSettings, autoPrint: event.target.checked })}
              />
              <span>Auto print setelah nomor dibuat</span>
            </label>

            <div className="setting-group">
              <label htmlFor="print-delay">Delay print</label>
              <div className="input-with-unit">
                <input
                  id="print-delay"
                  type="number"
                  min="0"
                  max="3000"
                  step="50"
                  value={printerSettings.printDelayMs}
                  onChange={(event) => updatePrinterSettings({ ...printerSettings, printDelayMs: Number(event.target.value) })}
                />
                <span>ms</span>
              </div>
            </div>

            <div className="modal-actions">
              <button type="button" onClick={() => setIsPrinterModalOpen(false)}>Selesai</button>
            </div>
          </section>
        </div>
      )}

      {isSoundTestModalOpen && (
        <SoundTestModal
          soundSettings={soundSettings}
          soundUploads={soundUploads}
          onClose={() => setIsSoundTestModalOpen(false)}
        />
      )}

      {activeSoundCropKey && soundUploads[activeSoundCropKey] && (
        <SoundCropModal
          label={soundSettings[activeSoundCropKey]?.label || ""}
          upload={soundUploads[activeSoundCropKey]}
          onApply={() => {
            setActiveSoundCropKey(null);
          }}
          onClose={() => setActiveSoundCropKey(null)}
        />
      )}
    </>
  );
}
