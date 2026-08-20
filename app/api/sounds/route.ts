import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getSoundSettings, updateSoundSettings } from "@/lib/db";
import { hasPinSession } from "@/lib/pin-session";
import { SoundSettings } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const allowedAudioTypes = new Map([
  ["audio/mpeg", ".mp3"],
  ["audio/mp3", ".mp3"],
  ["audio/wav", ".wav"],
  ["audio/x-wav", ".wav"],
  ["audio/ogg", ".ogg"],
  ["audio/webm", ".webm"],
  ["audio/mp4", ".m4a"],
  ["audio/aac", ".aac"]
]);
const maxUploadBytes = 12 * 1024 * 1024;

function cleanSettings(value: unknown) {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const current = getSoundSettings();
  const settings: SoundSettings = { ...current };

  for (const key of Object.keys(current)) {
    const entry = raw[key] && typeof raw[key] === "object" ? raw[key] as Record<string, unknown> : {};
    settings[key] = {
      ...current[key],
      url: String(entry.url || "").trim()
    };
  }

  return settings;
}

async function saveSoundFile(file: File, key: string) {
  if (!file.size) return "";
  if (file.size > maxUploadBytes) {
    throw new Error("Ukuran file suara maksimal 12 MB.");
  }

  const extension = allowedAudioTypes.get(file.type);
  if (!extension) {
    throw new Error("Format file suara harus MP3, WAV, OGG, WebM, M4A, atau AAC.");
  }

  const safeKey = key.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  const uploadDir = path.join(process.cwd(), "public", "uploads", "sounds");
  const filename = `${safeKey}-${Date.now()}-${randomUUID()}${extension}`;

  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, filename), Buffer.from(await file.arrayBuffer()));

  return `/uploads/sounds/${filename}`;
}

export async function GET() {
  return NextResponse.json({ settings: getSoundSettings() });
}

export async function POST(request: NextRequest) {
  if (!hasPinSession(request)) {
    return NextResponse.json({ error: "PIN diperlukan untuk akses admin." }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const settings = cleanSettings(JSON.parse(String(formData.get("settings") || "{}")));

    for (const key of Object.keys(settings)) {
      const file = formData.get(`sound_file:${key}`);

      if (file instanceof File && file.size > 0) {
        settings[key] = {
          ...settings[key],
          url: await saveSoundFile(file, key)
        };
      }
    }

    return NextResponse.json({ ok: true, settings: updateSoundSettings(settings) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Gagal menyimpan suara." }, { status: 400 });
  }
}
