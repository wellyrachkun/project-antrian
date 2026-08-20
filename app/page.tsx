"use client";

import { ArrowLeft, CreditCard, Headphones, LucideIcon, ShoppingBag, Wrench } from "lucide-react";
import QRCode from "qrcode";
import { FormEvent, useEffect, useState } from "react";
import { applyPrinterSettings, DEFAULT_PRINTER_SETTINGS, loadPrinterSettings, PrinterSettings } from "@/lib/printer-settings";
import { formatQueueTime } from "@/lib/queue-time";
import { AdSettings, AdSlot, PURPOSE_LABELS, PurchaseIntent, QueueItem, QueuePurpose, Wilayah } from "@/lib/types";
import { WilayahLevel, WilayahSuggestion } from "@/lib/wilayah";

type CustomerForm = {
  name: string;
  phone: string;
  kabupatenId: string;
  kecamatanId: string;
  desaId: string;
  address: string;
  serviceNote: string;
  purchaseIntent: PurchaseIntent | "";
  purpose: QueuePurpose | "";
};

const emptyForm: CustomerForm = {
  name: "",
  phone: "",
  kabupatenId: "",
  kecamatanId: "",
  desaId: "",
  address: "",
  serviceNote: "",
  purchaseIntent: "",
  purpose: ""
};

const emptyAdSettings: AdSettings = {
  top: { enabled: false, title: "", body: "", image_url: "", image_urls: [] },
  bottom: { enabled: false, title: "", body: "", image_url: "", image_urls: [] }
};

const JOYPHONE_LOGO_URL = "/assets/joyphone-logo.webp";

const queuePurposeOptions: {
  value: QueuePurpose;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}[] = [
  {
    value: "service",
    title: "Servis",
    subtitle: "Perbaikan atau konsultasi smartphone",
    icon: Wrench
  },
  {
    value: "purchase",
    title: "Beli HP",
    subtitle: "Pembelian smartphone baru atau bekas",
    icon: ShoppingBag
  },
  {
    value: "accessory",
    title: "Beli Aksesoris",
    subtitle: "Charger, casing, tempered glass, dan lainnya",
    icon: Headphones
  },
  {
    value: "credit",
    title: "Kredit HP",
    subtitle: "Pengajuan pembelian HP secara kredit",
    icon: CreditCard
  }
];

const queueNoteContent: Record<QueuePurpose, { label: string; placeholder: string }> = {
  service: {
    label: "Keluhan Kerusakan Device",
    placeholder: "Contoh: layar retak, baterai cepat habis, tidak bisa menyala"
  },
  purchase: {
    label: "HP yang Dicari / Kebutuhan",
    placeholder: "Contoh: cari iPhone 13, kamera bagus, RAM besar, budget sekitar 5 juta"
  },
  accessory: {
    label: "Aksesoris yang Dicari",
    placeholder: "Contoh: charger fast charging, casing iPhone 15, tempered glass anti-spy"
  },
  credit: {
    label: "Kebutuhan Kredit HP",
    placeholder: "Contoh: ingin kredit Samsung A series, DP rendah, cicilan maksimal 500 ribu"
  }
};

function listOrEmpty<T>(value: T[] | undefined | null) {
  return Array.isArray(value) ? value : [];
}

function findWilayahByName<T extends Wilayah>(items: T[], value: string) {
  const normalizedValue = value.trim().toLowerCase();
  if (!normalizedValue) return undefined;
  return items.find((item) => item.nama.toLowerCase() === normalizedValue);
}

function wilayahSuggestionKey(item: WilayahSuggestion) {
  return `${item.level}-${item.id}`;
}

function wilayahSuggestionLabel(item: WilayahSuggestion) {
  if (item.level === "desa") {
    return [item.nama, item.kecamatan_nama, item.kabupaten_nama, item.provinsi_nama].filter(Boolean).join(", ");
  }

  if (item.level === "kecamatan") {
    return [item.nama, item.kabupaten_nama, item.provinsi_nama].filter(Boolean).join(", ");
  }

  return [item.nama, item.provinsi_nama].filter(Boolean).join(", ");
}

function wilayahLevelLabel(level: WilayahLevel) {
  if (level === "desa") return "Desa";
  if (level === "kecamatan") return "Kecamatan";
  return "Kabupaten";
}

function dedupeWilayahSuggestions(items: WilayahSuggestion[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = wilayahSuggestionKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function wilayahPayloadNames(item: WilayahSuggestion | null) {
  return {
    kabupatenNama: item?.level === "kabupaten" ? item.nama : item?.kabupaten_nama || "",
    kecamatanNama: item?.level === "kecamatan" ? item.nama : item?.level === "desa" ? item.kecamatan_nama || "" : "",
    desaNama: item?.level === "desa" ? item.nama : ""
  };
}

type WilayahSearchComboboxProps = {
  label: string;
  placeholder: string;
  value: string;
  options: WilayahSuggestion[];
  isLoading?: boolean;
  onChange: (value: string) => void;
  onSelect: (item: WilayahSuggestion) => void;
};

function WilayahSearchCombobox({ label, placeholder, value, options, isLoading = false, onChange, onSelect }: WilayahSearchComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const trimmedValue = value.trim();
  const filteredOptions = listOrEmpty(options).slice(0, 12);

  return (
    <div className="combobox">
      <label>{label}</label>
      <div className="combobox-control">
        <input
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => setIsOpen(false)}
          placeholder={placeholder}
          autoComplete="off"
        />
        {isOpen && trimmedValue.length >= 2 && (
          <div className="combobox-menu">
            {isLoading && <div className="combobox-empty">Mencari wilayah...</div>}
            {!isLoading && filteredOptions.length === 0 && <div className="combobox-empty">Wilayah tidak ditemukan.</div>}
            {!isLoading && filteredOptions.map((item) => (
              <button
                key={wilayahSuggestionKey(item)}
                className="combobox-option wilayah-option"
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(item);
                  setIsOpen(false);
                }}
              >
                <span>{wilayahSuggestionLabel(item)}</span>
                <small>{wilayahLevelLabel(item.level)}</small>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function getAdImages(slot: AdSlot) {
  const images = Array.isArray(slot.image_urls) ? slot.image_urls : [];
  const normalized = images.map((url) => String(url || "").trim()).filter(Boolean);
  const legacyImageUrl = String(slot.image_url || "").trim();

  if (legacyImageUrl && !normalized.includes(legacyImageUrl)) {
    normalized.unshift(legacyImageUrl);
  }

  return normalized.slice(0, 5);
}

function AdBanner({ slot }: { slot: AdSlot }) {
  const images = getAdImages(slot);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [images.length]);

  useEffect(() => {
    if (!slot.enabled || images.length <= 1) return;

    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % images.length);
    }, 5000);

    return () => window.clearInterval(timer);
  }, [images.length, slot.enabled]);

  if (!slot.enabled || images.length === 0) return null;

  return (
    <section className="kiosk-ad" aria-label="Iklan">
      {images.map((imageUrl, index) => (
        <img
          key={`${imageUrl}-${index}`}
          className={index === activeIndex ? "is-active" : ""}
          src={imageUrl}
          alt=""
          aria-hidden={index !== activeIndex}
        />
      ))}
      {images.length > 1 && (
        <div className="kiosk-ad-dots" aria-hidden="true">
          {images.map((imageUrl, index) => (
            <span key={`${imageUrl}-${index}`} className={index === activeIndex ? "is-active" : ""} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function Page() {
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [wilayahQuery, setWilayahQuery] = useState("");
  const [wilayahSuggestions, setWilayahSuggestions] = useState<WilayahSuggestion[]>([]);
  const [selectedWilayah, setSelectedWilayah] = useState<WilayahSuggestion | null>(null);
  const [isLoadingWilayah, setIsLoadingWilayah] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [createdQueue, setCreatedQueue] = useState<QueueItem | null>(null);
  const [ticketQrDataUrl, setTicketQrDataUrl] = useState<string | null>(null);
  const [shouldPrintTicket, setShouldPrintTicket] = useState(false);
  const [printerSettings, setPrinterSettings] = useState<PrinterSettings>(DEFAULT_PRINTER_SETTINGS);
  const [adSettings, setAdSettings] = useState<AdSettings>(emptyAdSettings);
  const [error, setError] = useState("");

  useEffect(() => {
    const settings = loadPrinterSettings();
    setPrinterSettings(settings);
    applyPrinterSettings(settings);

    fetch("/api/ads", { cache: "no-store" })
      .then((response) => response.json())
      .then((data) => setAdSettings(data.settings || emptyAdSettings))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const query = wilayahQuery.trim();
    if (query.length < 2) {
      setWilayahSuggestions([]);
      setIsLoadingWilayah(false);
      return;
    }

    const abortController = new AbortController();
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams();
      params.set("q", query);
      setIsLoadingWilayah(true);

      fetch(`/api/wilayah/search?${params}`, { cache: "no-store", signal: abortController.signal })
        .then((response) => response.json())
        .then((data) => setWilayahSuggestions(dedupeWilayahSuggestions(listOrEmpty<WilayahSuggestion>(data.data))))
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setWilayahSuggestions([]);
        })
        .finally(() => {
          if (!abortController.signal.aborted) setIsLoadingWilayah(false);
        });
    }, 180);

    return () => {
      window.clearTimeout(handle);
      abortController.abort();
    };
  }, [wilayahQuery]);

  useEffect(() => {
    if (!createdQueue || ticketQrDataUrl !== null || !shouldPrintTicket) return;
    let active = true;

    QRCode.toDataURL(createdQueue.unique_code, {
      errorCorrectionLevel: "M",
      margin: 1,
      width: 168
    })
      .then((dataUrl) => {
        if (active) setTicketQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setTicketQrDataUrl("");
      });

    return () => {
      active = false;
    };
  }, [createdQueue, shouldPrintTicket, ticketQrDataUrl]);

  useEffect(() => {
    if (!createdQueue || ticketQrDataUrl === null || !shouldPrintTicket) return;
    if (!printerSettings.autoPrint) {
      setShouldPrintTicket(false);
      return;
    }

    const handle = window.setTimeout(() => {
      window.print();
      setShouldPrintTicket(false);
    }, printerSettings.printDelayMs);

    return () => window.clearTimeout(handle);
  }, [createdQueue, printerSettings, shouldPrintTicket, ticketQrDataUrl]);

  useEffect(() => {
    if (!createdQueue) return;

    const handle = window.setTimeout(() => {
      setCreatedQueue(null);
    }, 10000);

    return () => window.clearTimeout(handle);
  }, [createdQueue]);

  function selectWilayah(item: WilayahSuggestion) {
    setWilayahQuery(wilayahSuggestionLabel(item));
    setWilayahSuggestions([]);
    setSelectedWilayah(item);

    if (item.level === "kabupaten") {
      setForm((current) => ({ ...current, kabupatenId: String(item.id), kecamatanId: "", desaId: "" }));
      return;
    }

    if (item.level === "kecamatan") {
      setForm((current) => ({
        ...current,
        kabupatenId: item.kabupaten_id ? String(item.kabupaten_id) : "",
        kecamatanId: String(item.id),
        desaId: ""
      }));
      return;
    }

    setForm((current) => ({
      ...current,
      kabupatenId: item.kabupaten_id ? String(item.kabupaten_id) : "",
      kecamatanId: item.kecamatan_id ? String(item.kecamatan_id) : "",
      desaId: String(item.id)
    }));
  }

  function updateWilayah(value: string) {
    const selected = findWilayahByName(wilayahSuggestions, value);
    setWilayahQuery(value);
    if (selected) {
      selectWilayah(selected);
      return;
    }
    setSelectedWilayah(null);
    setForm((current) => ({ ...current, kabupatenId: "", kecamatanId: "", desaId: "" }));
  }

  function selectPurpose(purpose: QueuePurpose) {
    setCreatedQueue(null);
    setTicketQrDataUrl(null);
    setError("");
    setForm((current) => ({ ...current, purpose, serviceNote: "", purchaseIntent: "" }));
  }

  function backToPurposeSelection() {
    setError("");
    setForm((current) => ({ ...current, purpose: "" }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatedQueue(null);
    setTicketQrDataUrl(null);
    setError("");
    setIsSaving(true);
    const wilayahNames = wilayahPayloadNames(selectedWilayah);

    try {
      const response = await fetch("/api/queues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: form.purpose,
          name: form.name,
          phone: form.phone,
          kabupaten_id: form.kabupatenId || null,
          kabupaten_nama: wilayahNames.kabupatenNama,
          kecamatan_id: form.kecamatanId || null,
          kecamatan_nama: wilayahNames.kecamatanNama,
          desa_id: form.desaId || null,
          desa_nama: wilayahNames.desaNama,
          address: form.address,
          service_note: form.serviceNote,
          purchase_intent: form.purchaseIntent
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Gagal membuat nomor antrian.");

      setCreatedQueue(data.item);
      setTicketQrDataUrl(null);
      setShouldPrintTicket(true);
      setForm(emptyForm);
      setWilayahQuery("");
      setWilayahSuggestions([]);
      setSelectedWilayah(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat nomor antrian.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <main className="customer-page">
        <div className="container customer-container">
          <div className="customer-logo-wrap">
            <img className="customer-logo" src={JOYPHONE_LOGO_URL} alt="Joy Phone" />
          </div>

          {!form.purpose && <AdBanner slot={adSettings.top} />}

          <section className="card panel customer-panel">

          {createdQueue && (
            <div className="alert alert-success">
              <div>{printerSettings.autoPrint ? "Nomor antrian sudah dicetak, silakan menunggu." : "Nomor antrian sudah dibuat, silakan print tiket."}</div>
              <div className="queue-ticket">
                <div>
                  <div className="hint">Nomor Antrian</div>
                  <div className="queue-number">{createdQueue.queue_number}</div>
                  <b>{PURPOSE_LABELS[createdQueue.purpose]}</b>
                  <div className="queue-code">Kode: {createdQueue.unique_code}</div>
                </div>
              </div>
              <div className="ticket-help">
                Jika Anda tidak menerima hasil cetak, silakan hubungi petugas.
              </div>
              <div className="btn-row no-print">
                <button type="button" onClick={() => window.print()}>Print Ulang Tiket</button>
              </div>
            </div>
          )}
          {error && <div className="alert alert-error">{error}</div>}

          {!form.purpose ? (
            <div className="customer-purpose-stage" role="radiogroup" aria-label="Tujuan antrian">
              {queuePurposeOptions.map(({ value, title, subtitle, icon: Icon }) => (
                <button key={value} className="customer-purpose-card" type="button" role="radio" aria-checked="false" onClick={() => selectPurpose(value)}>
                  <span className="customer-purpose-icon" aria-hidden="true">
                    <Icon size={46} strokeWidth={2.4} />
                  </span>
                  <span className="customer-purpose-title">{title}</span>
                  <span className="customer-purpose-subtitle">{subtitle}</span>
                </button>
              ))}
            </div>
          ) : (
            <form className="customer-form" onSubmit={handleSubmit}>
              <div className="selected-purpose-bar">
                <button className="btn-secondary selected-purpose-back" type="button" onClick={backToPurposeSelection} aria-label="Ganti tujuan">
                  <ArrowLeft size={18} />
                </button>
                <div>
                  <div className="hint">Tujuan dipilih</div>
                  <b>{PURPOSE_LABELS[form.purpose]}</b>
                </div>
              </div>

              <fieldset>
                <legend>Data Pelanggan</legend>
                <div className="grid-2">
                  <div>
                    <label>Nama *</label>
                    <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required autoFocus />
                  </div>
                  <div>
                    <label>No Telephone *</label>
                    <input
                      inputMode="tel"
                      value={form.phone}
                      onChange={(event) => setForm({ ...form, phone: event.target.value })}
                      placeholder="Contoh: 628123456789"
                      required
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset>
                <legend>Alamat</legend>
                <WilayahSearchCombobox
                  label="Kabupaten / Kecamatan / Desa"
                  value={wilayahQuery}
                  placeholder="Ketik desa, kecamatan, atau kabupaten"
                  options={wilayahSuggestions}
                  isLoading={isLoadingWilayah}
                  onChange={updateWilayah}
                  onSelect={selectWilayah}
                />
                <label>Alamat</label>
                <textarea
                  value={form.address}
                  onChange={(event) => setForm({ ...form, address: event.target.value })}
                  placeholder="Banjar/RT/RW, jalan, patokan"
                />
              </fieldset>

              {form.purpose && (
                <fieldset>
                  <legend>Keterangan</legend>
                  <label>{queueNoteContent[form.purpose].label}</label>
                  <textarea
                    value={form.serviceNote}
                    onChange={(event) => setForm({ ...form, serviceNote: event.target.value })}
                    placeholder={queueNoteContent[form.purpose].placeholder}
                  />
                </fieldset>
              )}

              <div className="btn-row">
                <button type="submit" disabled={isSaving}>{isSaving ? "Membuat..." : "Generate Nomor Antrian"}</button>
              </div>
            </form>
          )}
          </section>
        </div>
      </main>

      {createdQueue && (
        <section className="print-ticket" aria-label="Tiket nomor antrian">
          <img className="print-brand-logo" src={JOYPHONE_LOGO_URL} alt="JoyPhone" />
          <div className="print-title">Nomor Antrian</div>
          <div className="print-number">{createdQueue.queue_number}</div>
          <div className="print-purpose">{PURPOSE_LABELS[createdQueue.purpose]}</div>
          <div className="print-qr">
            {ticketQrDataUrl && <img src={ticketQrDataUrl} alt="" />}
            <b>{createdQueue.unique_code}</b>
          </div>
          <div className="print-divider" />
          <div className="print-row">
            <span>Nama</span>
            <b>{createdQueue.name}</b>
          </div>
          <div className="print-row">
            <span>Waktu</span>
            <b>{formatQueueTime(createdQueue.created_at)}</b>
          </div>
          <div className="print-footer">Silakan menunggu sampai nomor Anda dipanggil.</div>
        </section>
      )}
    </>
  );
}
