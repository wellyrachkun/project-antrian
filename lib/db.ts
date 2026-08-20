import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { AdSettings, AdSlot, AdSlotPosition, PURPOSE_PREFIXES, QUEUE_PURPOSES, QueueItem, QueuePurpose, QueueStatus, SoundAsset, SoundCategory, SoundSettings } from "@/lib/types";

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "antrian.sqlite");
const todaySql = "date(created_at, 'localtime') = date('now', 'localtime')";
const adPositions: AdSlotPosition[] = ["top", "bottom"];
const emptyAdSlot: AdSlot = { enabled: false, title: "", body: "", image_url: "", image_urls: [] };
const SOUND_ASSET_INIT_KEY = Symbol.for("joy-phone.sound-assets-initialized");

type SoundAssetInitGlobal = typeof globalThis & {
  [SOUND_ASSET_INIT_KEY]?: boolean;
};

export const SOUND_ASSET_DEFINITIONS: Array<Omit<SoundAsset, "url">> = [
  { category: "intro", value: "intro", label: "Intro" },
  { category: "outro", value: "outro", label: "Outro" },
  ...Array.from({ length: 9 }, (_, index) => {
    const value = String(index + 1);
    return { category: "unit" as SoundCategory, value, label: value };
  }),
  ...Array.from({ length: 9 }, (_, index) => {
    const value = String(index + 11);
    return { category: "teen" as SoundCategory, value, label: value };
  }),
  ...Array.from({ length: 9 }, (_, index) => {
    const value = String((index + 1) * 10);
    return { category: "tens" as SoundCategory, value, label: value };
  }),
  ...Array.from({ length: 26 }, (_, index) => {
    const value = String.fromCharCode(65 + index);
    return { category: "alphabet" as SoundCategory, value, label: value };
  })
];

function sqlEscape(value: string) {
  return value.replace(/'/g, "''");
}

function runSql(sql: string) {
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
  return execFileSync("sqlite3", [dbPath, "-json", sql], { encoding: "utf8" }).trim();
}

function runExec(sql: string) {
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
  execFileSync("sqlite3", [dbPath, sql], { encoding: "utf8" });
}

export function ensureDb() {
  runExec(`
    CREATE TABLE IF NOT EXISTS queues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      queue_number TEXT NOT NULL,
      prefix TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      kabupaten_id INTEGER,
      kabupaten_nama TEXT NOT NULL DEFAULT '',
      kecamatan_id INTEGER,
      kecamatan_nama TEXT NOT NULL DEFAULT '',
      desa_id INTEGER,
      desa_nama TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      service_note TEXT NOT NULL DEFAULT '',
      purchase_intent TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'waiting',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      called_at TEXT,
      completed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_queues_status_created ON queues(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_queues_prefix_sequence ON queues(prefix, sequence);
    CREATE INDEX IF NOT EXISTS idx_queues_queue_number_created ON queues(queue_number, created_at);

    CREATE TABLE IF NOT EXISTS ad_slots (
      position TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      image_urls TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT OR IGNORE INTO ad_slots (position) VALUES ('top');
    INSERT OR IGNORE INTO ad_slots (position) VALUES ('bottom');

    CREATE TABLE IF NOT EXISTS sound_assets (
      key TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      value TEXT NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS queue_replay_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      queue_id INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  ensureAdSlotColumns();
  ensureSoundAssets();
}

function parseRows<T>(output: string): T[] {
  if (!output) return [];
  return JSON.parse(output) as T[];
}

function ensureQueueColumns() {
  const columns = parseRows<{ name: string }>(runSql("PRAGMA table_info(queues);"));
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("unique_code")) {
    runExec("ALTER TABLE queues ADD COLUMN unique_code TEXT;");
  }

  if (!columnNames.has("service_note")) {
    runExec("ALTER TABLE queues ADD COLUMN service_note TEXT NOT NULL DEFAULT '';");
  }

  if (!columnNames.has("purchase_intent")) {
    runExec("ALTER TABLE queues ADD COLUMN purchase_intent TEXT NOT NULL DEFAULT '';");
  }

  removeQueueNumberUniqueConstraint();
  runExec("CREATE UNIQUE INDEX IF NOT EXISTS idx_queues_unique_code ON queues(unique_code);");
}

function ensureAdSlotColumns() {
  const columns = parseRows<{ name: string }>(runSql("PRAGMA table_info(ad_slots);"));
  const columnNames = new Set(columns.map((column) => column.name));

  if (!columnNames.has("image_urls")) {
    runExec("ALTER TABLE ad_slots ADD COLUMN image_urls TEXT NOT NULL DEFAULT '[]';");
  }
}

function soundAssetKey(category: SoundCategory, value: string) {
  return `${category}:${value}`;
}

function ensureSoundAssets() {
  const store = globalThis as SoundAssetInitGlobal;
  if (store[SOUND_ASSET_INIT_KEY]) return;

  runExec(SOUND_ASSET_DEFINITIONS.map((asset) => `
    INSERT OR IGNORE INTO sound_assets (key, category, value, label)
    VALUES (
      '${sqlEscape(soundAssetKey(asset.category, asset.value))}',
      '${sqlEscape(asset.category)}',
      '${sqlEscape(asset.value)}',
      '${sqlEscape(asset.label)}'
    );
  `).join("\n"));

  store[SOUND_ASSET_INIT_KEY] = true;
}

function removeQueueNumberUniqueConstraint() {
  const indexes = parseRows<{ name: string; unique: number; origin: string }>(runSql("PRAGMA index_list(queues);"));
  const hasQueueNumberUniqueConstraint = indexes.some((index) => index.unique === 1 && index.origin === "u");

  if (!hasQueueNumberUniqueConstraint) return;

  runExec(`
    PRAGMA foreign_keys=off;

    CREATE TABLE queues_migration (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      queue_number TEXT NOT NULL,
      unique_code TEXT,
      prefix TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      kabupaten_id INTEGER,
      kabupaten_nama TEXT NOT NULL DEFAULT '',
      kecamatan_id INTEGER,
      kecamatan_nama TEXT NOT NULL DEFAULT '',
      desa_id INTEGER,
      desa_nama TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      service_note TEXT NOT NULL DEFAULT '',
      purchase_intent TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'waiting',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      called_at TEXT,
      completed_at TEXT
    );

    INSERT INTO queues_migration (
      id, queue_number, unique_code, prefix, sequence, purpose, name, phone,
      kabupaten_id, kabupaten_nama, kecamatan_id, kecamatan_nama,
      desa_id, desa_nama, address, service_note, purchase_intent, status, created_at, called_at, completed_at
    )
    SELECT
      id, queue_number, unique_code, prefix, sequence, purpose, name, phone,
      kabupaten_id, kabupaten_nama, kecamatan_id, kecamatan_nama,
      desa_id, desa_nama, address, service_note, purchase_intent, status, created_at, called_at, completed_at
    FROM queues;

    DROP TABLE queues;
    ALTER TABLE queues_migration RENAME TO queues;

    CREATE INDEX IF NOT EXISTS idx_queues_status_created ON queues(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_queues_prefix_sequence ON queues(prefix, sequence);
    CREATE INDEX IF NOT EXISTS idx_queues_queue_number_created ON queues(queue_number, created_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_queues_unique_code ON queues(unique_code);

    PRAGMA foreign_keys=on;
  `);
}

function createUniqueCode() {
  return `JQ-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
}

function normalizeImageUrls(slot: Partial<AdSlot> | undefined) {
  const imageUrls = Array.isArray(slot?.image_urls)
    ? slot.image_urls
    : typeof slot?.image_urls === "string"
      ? [slot.image_urls]
      : [];
  const legacyImageUrl = String(slot?.image_url || "").trim();
  const normalized = imageUrls
    .map((url) => String(url || "").trim())
    .filter(Boolean);

  if (legacyImageUrl && !normalized.includes(legacyImageUrl)) {
    normalized.unshift(legacyImageUrl);
  }

  return normalized.slice(0, 5);
}

function parseImageUrls(value: string) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map((url) => String(url || "").trim()).filter(Boolean).slice(0, 5) : [];
  } catch {
    return [];
  }
}

function normalizeAdSlot(slot: Partial<AdSlot> | undefined): AdSlot {
  const imageUrls = normalizeImageUrls(slot);

  return {
    enabled: Boolean(slot?.enabled),
    title: String(slot?.title || "").trim(),
    body: String(slot?.body || "").trim(),
    image_url: imageUrls[0] || "",
    image_urls: imageUrls
  };
}

export function getAdSettings(): AdSettings {
  ensureDb();
  const rows = parseRows<{ position: AdSlotPosition; enabled: number; title: string; body: string; image_url: string; image_urls: string }>(
    runSql("SELECT position, enabled, title, body, image_url, image_urls FROM ad_slots WHERE position IN ('top', 'bottom');")
  );
  const byPosition = new Map(rows.map((row) => [row.position, row]));

  return {
    top: normalizeAdSlot({
      enabled: byPosition.get("top")?.enabled === 1,
      title: byPosition.get("top")?.title,
      body: byPosition.get("top")?.body,
      image_url: byPosition.get("top")?.image_url,
      image_urls: parseImageUrls(byPosition.get("top")?.image_urls || "")
    }),
    bottom: normalizeAdSlot({
      enabled: byPosition.get("bottom")?.enabled === 1,
      title: byPosition.get("bottom")?.title,
      body: byPosition.get("bottom")?.body,
      image_url: byPosition.get("bottom")?.image_url,
      image_urls: parseImageUrls(byPosition.get("bottom")?.image_urls || "")
    })
  };
}

export function updateAdSettings(settings: Partial<AdSettings>) {
  ensureDb();

  for (const position of adPositions) {
    const slot = normalizeAdSlot(settings[position]);
    runExec(`
      INSERT INTO ad_slots (position, enabled, title, body, image_url, image_urls, updated_at)
      VALUES (
        '${position}',
        ${slot.enabled ? 1 : 0},
        '${sqlEscape(slot.title)}',
        '${sqlEscape(slot.body)}',
        '${sqlEscape(slot.image_url)}',
        '${sqlEscape(JSON.stringify(slot.image_urls))}',
        datetime('now')
      )
      ON CONFLICT(position) DO UPDATE SET
        enabled = excluded.enabled,
        title = excluded.title,
        body = excluded.body,
        image_url = excluded.image_url,
        image_urls = excluded.image_urls,
        updated_at = excluded.updated_at;
    `);
  }

  return getAdSettings();
}

export function getSoundSettings(): SoundSettings {
  ensureDb();
  ensureSoundAssets();
  const rows = parseRows<{ key: string; category: SoundCategory; value: string; label: string; url: string }>(
    runSql("SELECT key, category, value, label, url FROM sound_assets ORDER BY key ASC;")
  );
  const settings = Object.fromEntries(
    SOUND_ASSET_DEFINITIONS.map((asset) => {
      const key = soundAssetKey(asset.category, asset.value);
      const row = rows.find((item) => item.key === key);

      return [
        key,
        {
          ...asset,
          url: row?.url || ""
        }
      ];
    })
  );

  return settings as SoundSettings;
}

export function updateSoundSettings(settings: Partial<SoundSettings>) {
  ensureDb();
  ensureSoundAssets();

  for (const asset of SOUND_ASSET_DEFINITIONS) {
    const key = soundAssetKey(asset.category, asset.value);
    const url = String(settings[key]?.url || "").trim();

    runExec(`
      UPDATE sound_assets
      SET
        url = '${sqlEscape(url)}',
        updated_at = datetime('now')
      WHERE key = '${sqlEscape(key)}';
    `);
  }

  return getSoundSettings();
}

export function getQueueSnapshot() {
  ensureDb();
  ensureQueueColumns();
  const current = parseRows<QueueItem>(
    runSql(`SELECT * FROM queues WHERE status = 'serving' AND ${todaySql} ORDER BY called_at DESC, id DESC LIMIT 1;`)
  )[0] || null;
  const currentByPurpose = Object.fromEntries(
    QUEUE_PURPOSES.map((purpose) => [
      purpose,
      parseRows<QueueItem>(
        runSql(`SELECT * FROM queues WHERE status = 'serving' AND purpose = '${purpose}' AND ${todaySql} ORDER BY called_at DESC, id DESC LIMIT 1;`)
      )[0] || null
    ])
  ) as Record<QueuePurpose, QueueItem | null>;
  const waiting = parseRows<QueueItem>(
    runSql(`SELECT * FROM queues WHERE status = 'waiting' AND ${todaySql} ORDER BY created_at ASC, id ASC;`)
  );
  const waitingByPurpose = Object.fromEntries(
    QUEUE_PURPOSES.map((purpose) => [purpose, waiting.filter((item) => item.purpose === purpose)])
  ) as Record<QueuePurpose, QueueItem[]>;
  const recent = parseRows<QueueItem>(
    runSql(`SELECT * FROM queues WHERE ${todaySql} ORDER BY id DESC LIMIT 20;`)
  );
  const replayRows = parseRows<QueueItem & { replay_event_id: number }>(runSql(`
    SELECT q.*, e.id AS replay_event_id
    FROM queue_replay_events e
    JOIN queues q ON q.id = e.queue_id
    WHERE date(e.created_at, 'localtime') = date('now', 'localtime')
    ORDER BY e.id DESC
    LIMIT 1;
  `));
  const latestReplayRow = replayRows[0] || null;
  const latestReplay = latestReplayRow
    ? {
        id: latestReplayRow.replay_event_id,
        queue: latestReplayRow
      }
    : null;

  return {
    current,
    current_by_purpose: currentByPurpose,
    current_purchase: currentByPurpose.purchase,
    current_service: currentByPurpose.service,
    current_accessory: currentByPurpose.accessory,
    current_credit: currentByPurpose.credit,
    waiting,
    waiting_by_purpose: waitingByPurpose,
    waiting_purchase: waitingByPurpose.purchase,
    waiting_service: waitingByPurpose.service,
    waiting_accessory: waitingByPurpose.accessory,
    waiting_credit: waitingByPurpose.credit,
    recent,
    latest_replay: latestReplay
  };
}

export function createQueue(payload: {
  purpose: QueuePurpose;
  name: string;
  phone: string;
  kabupaten_id?: number | null;
  kabupaten_nama?: string;
  kecamatan_id?: number | null;
  kecamatan_nama?: string;
  desa_id?: number | null;
  desa_nama?: string;
  address?: string;
  service_note?: string;
  purchase_intent?: string;
}) {
  ensureDb();
  ensureQueueColumns();
  const prefix = PURPOSE_PREFIXES[payload.purpose];
  const uniqueCode = createUniqueCode();
  const rows = parseRows<QueueItem>(runSql(`
    INSERT INTO queues (
      queue_number, unique_code, prefix, sequence, purpose, name, phone,
      kabupaten_id, kabupaten_nama, kecamatan_id, kecamatan_nama,
      desa_id, desa_nama, address, service_note, purchase_intent, status
    )
    SELECT
      '${prefix}-' || (COALESCE(MAX(sequence), 0) + 1),
      '${uniqueCode}',
      '${prefix}',
      COALESCE(MAX(sequence), 0) + 1,
      '${payload.purpose}',
      '${sqlEscape(payload.name)}',
      '${sqlEscape(payload.phone)}',
      ${payload.kabupaten_id || "NULL"},
      '${sqlEscape(payload.kabupaten_nama || "")}',
      ${payload.kecamatan_id || "NULL"},
      '${sqlEscape(payload.kecamatan_nama || "")}',
      ${payload.desa_id || "NULL"},
      '${sqlEscape(payload.desa_nama || "")}',
      '${sqlEscape(payload.address || "")}',
      '${sqlEscape(payload.service_note || "")}',
      '${sqlEscape(payload.purchase_intent || "")}',
      'waiting'
    FROM queues
    WHERE prefix = '${prefix}'
      AND ${todaySql}
    RETURNING *;
  `));

  return rows[0];
}

export function callNextQueue(purpose: QueuePurpose) {
  ensureDb();
  ensureQueueColumns();
  const escapedPurpose = sqlEscape(purpose);
  const rows = parseRows<QueueItem>(runSql(`
    UPDATE queues
    SET status = 'done', completed_at = datetime('now')
    WHERE status = 'serving' AND purpose = '${escapedPurpose}' AND ${todaySql};

    UPDATE queues
    SET status = 'serving', called_at = datetime('now')
    WHERE id = (
      SELECT id FROM queues
      WHERE status = 'waiting'
        AND purpose = '${escapedPurpose}'
        AND ${todaySql}
      ORDER BY created_at ASC, id ASC
      LIMIT 1
    )
    RETURNING *;
  `));

  return rows[0] || null;
}

export function createQueueReplayEvent(queueId: number, purpose: QueuePurpose) {
  ensureDb();
  ensureQueueColumns();
  const rows = parseRows<{ id: number }>(runSql(`
    INSERT INTO queue_replay_events (queue_id, purpose)
    VALUES (${queueId}, '${sqlEscape(purpose)}')
    RETURNING id;
  `));

  return rows[0]?.id || null;
}

export function getQueueByUniqueCode(uniqueCode: string) {
  ensureDb();
  ensureQueueColumns();
  const rows = parseRows<QueueItem>(runSql(`
    SELECT * FROM queues
    WHERE unique_code = '${sqlEscape(uniqueCode.trim())}'
    LIMIT 1;
  `));

  return rows[0] || null;
}

export function getQueueByLookup(lookup: string) {
  ensureDb();
  ensureQueueColumns();
  const cleanedLookup = lookup.trim();
  const rows = parseRows<QueueItem>(runSql(`
    SELECT * FROM queues
    WHERE unique_code = '${sqlEscape(cleanedLookup)}'
       OR upper(queue_number) = upper('${sqlEscape(cleanedLookup)}')
    ORDER BY
      CASE WHEN ${todaySql} THEN 0 ELSE 1 END,
      id DESC
    LIMIT 1;
  `));

  return rows[0] || null;
}

export function updateQueueStatus(id: number, status: QueueStatus) {
  ensureDb();
  ensureQueueColumns();

  const timestampAssignments =
    status === "serving"
      ? "called_at = COALESCE(called_at, datetime('now')), completed_at = NULL"
      : status === "done"
        ? "completed_at = COALESCE(completed_at, datetime('now'))"
        : "called_at = NULL, completed_at = NULL";

  const rows = parseRows<QueueItem>(runSql(`
    UPDATE queues
    SET
      status = '${sqlEscape(status)}',
      ${timestampAssignments}
    WHERE id = ${id}
    RETURNING *;
  `));

  return rows[0] || null;
}
