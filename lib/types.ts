export type QueuePurpose = "service" | "purchase" | "accessory" | "credit";

export type PurchaseIntent = "new_phone" | "used_phone" | "trade_in";

export type QueueStatus = "waiting" | "serving" | "done";

export type AdSlotPosition = "top" | "bottom";

export type SoundCategory = "unit" | "teen" | "tens" | "alphabet" | "intro" | "outro";

export type SoundAsset = {
  category: SoundCategory;
  value: string;
  label: string;
  url: string;
};

export type SoundSettings = Record<string, SoundAsset>;

export type AdSlot = {
  enabled: boolean;
  title: string;
  body: string;
  image_url: string;
  image_urls: string[];
};

export type AdSettings = Record<AdSlotPosition, AdSlot>;

export type QueueItem = {
  id: number;
  queue_number: string;
  unique_code: string;
  prefix: "A" | "B" | "C" | "D";
  sequence: number;
  purpose: QueuePurpose;
  name: string;
  phone: string;
  kabupaten_id: number | null;
  kabupaten_nama: string;
  kecamatan_id: number | null;
  kecamatan_nama: string;
  desa_id: number | null;
  desa_nama: string;
  address: string;
  service_note: string;
  purchase_intent: PurchaseIntent | "";
  status: QueueStatus;
  created_at: string;
  called_at: string | null;
  completed_at: string | null;
};

export type Wilayah = {
  id: number;
  nama: string;
  provinsi_id?: number;
  provinsi_nama?: string;
  kabupaten_id?: number;
  kabupaten_nama?: string;
  kecamatan_id?: number;
  kecamatan_nama?: string;
};

export const PURPOSE_LABELS: Record<QueuePurpose, string> = {
  service: "Servis Smartphone",
  purchase: "Beli HP",
  accessory: "Beli Aksesoris",
  credit: "Kredit HP"
};

export const PURPOSE_PREFIXES: Record<QueuePurpose, "A" | "B" | "C" | "D"> = {
  purchase: "A",
  service: "B",
  accessory: "C",
  credit: "D"
};

export const QUEUE_PURPOSES: QueuePurpose[] = ["service", "purchase", "accessory", "credit"];

export const PURCHASE_INTENT_LABELS: Record<PurchaseIntent, string> = {
  new_phone: "Beli HP Baru",
  used_phone: "Beli HP Bekas",
  trade_in: "Tukar Tambah HP"
};

export const QUEUE_STATUS_LABELS: Record<QueueStatus, string> = {
  waiting: "Menunggu",
  serving: "Sedang diproses",
  done: "Selesai"
};
