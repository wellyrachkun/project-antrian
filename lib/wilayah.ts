import { Wilayah } from "@/lib/types";

export type WilayahLevel = "kabupaten" | "kecamatan" | "desa";

export type WilayahSuggestion = Wilayah & {
  level: WilayahLevel;
  label?: string;
};

const fallbackKabupaten: Wilayah[] = [
  { id: 5103, nama: "Kabupaten Badung", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 5171, nama: "Kota Denpasar", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 5104, nama: "Kabupaten Gianyar", provinsi_id: 51, provinsi_nama: "Bali" }
];

const fallbackKecamatan: Wilayah[] = [
  { id: 510301, nama: "Kuta", kabupaten_id: 5103, kabupaten_nama: "Kabupaten Badung", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 510302, nama: "Kuta Selatan", kabupaten_id: 5103, kabupaten_nama: "Kabupaten Badung", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 517101, nama: "Denpasar Barat", kabupaten_id: 5171, kabupaten_nama: "Kota Denpasar", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 517102, nama: "Denpasar Selatan", kabupaten_id: 5171, kabupaten_nama: "Kota Denpasar", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 510401, nama: "Ubud", kabupaten_id: 5104, kabupaten_nama: "Kabupaten Gianyar", provinsi_id: 51, provinsi_nama: "Bali" }
];

const fallbackDesa: Wilayah[] = [
  { id: 51030101, nama: "Legian", kecamatan_id: 510301, kecamatan_nama: "Kuta", kabupaten_id: 5103, kabupaten_nama: "Kabupaten Badung", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 51030102, nama: "Seminyak", kecamatan_id: 510301, kecamatan_nama: "Kuta", kabupaten_id: 5103, kabupaten_nama: "Kabupaten Badung", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 51030201, nama: "Jimbaran", kecamatan_id: 510302, kecamatan_nama: "Kuta Selatan", kabupaten_id: 5103, kabupaten_nama: "Kabupaten Badung", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 51710101, nama: "Pemecutan Kelod", kecamatan_id: 517101, kecamatan_nama: "Denpasar Barat", kabupaten_id: 5171, kabupaten_nama: "Kota Denpasar", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 51710201, nama: "Sanur Kauh", kecamatan_id: 517102, kecamatan_nama: "Denpasar Selatan", kabupaten_id: 5171, kabupaten_nama: "Kota Denpasar", provinsi_id: 51, provinsi_nama: "Bali" },
  { id: 51040101, nama: "Ubud", kecamatan_id: 510401, kecamatan_nama: "Ubud", kabupaten_id: 5104, kabupaten_nama: "Kabupaten Gianyar", provinsi_id: 51, provinsi_nama: "Bali" }
];

function filterByQuery(items: Wilayah[], query: string | null) {
  const normalized = (query || "").trim().toLowerCase();
  if (!normalized) return items;
  return items.filter((item) => item.nama.toLowerCase().includes(normalized));
}

export function fallbackWilayah(level: string, searchParams: URLSearchParams) {
  if (level === "kabupaten") {
    return filterByQuery(fallbackKabupaten, searchParams.get("q") || searchParams.get("query"));
  }

  if (level === "kecamatan") {
    const kabupatenId = Number(searchParams.get("kabupaten_id") || 0);
    const rows = kabupatenId ? fallbackKecamatan.filter((item) => item.kabupaten_id === kabupatenId) : fallbackKecamatan;
    return filterByQuery(rows, searchParams.get("q") || searchParams.get("query"));
  }

  if (level === "desa") {
    const kecamatanId = Number(searchParams.get("kecamatan_id") || 0);
    const rows = kecamatanId ? fallbackDesa.filter((item) => item.kecamatan_id === kecamatanId) : fallbackDesa;
    return filterByQuery(rows, searchParams.get("q") || searchParams.get("query"));
  }

  return [];
}

export function isWilayahLevel(level: string): level is WilayahLevel {
  return level === "kabupaten" || level === "kecamatan" || level === "desa";
}

function wilayahLabel(item: WilayahSuggestion) {
  if (item.level === "desa") {
    return [item.nama, item.kecamatan_nama, item.kabupaten_nama, item.provinsi_nama].filter(Boolean).join(", ");
  }

  if (item.level === "kecamatan") {
    return [item.nama, item.kabupaten_nama, item.provinsi_nama].filter(Boolean).join(", ");
  }

  return [item.nama, item.provinsi_nama].filter(Boolean).join(", ");
}

export function fallbackWilayahSearch(searchParams: URLSearchParams) {
  return (["desa", "kecamatan", "kabupaten"] as WilayahLevel[])
    .flatMap((level) => fallbackWilayah(level, searchParams).map((item) => ({ ...item, level })))
    .map((item) => ({ ...item, label: wilayahLabel(item) }))
    .slice(0, 30);
}
