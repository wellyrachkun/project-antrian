import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getAdSettings, updateAdSettings } from "@/lib/db";
import { hasPinSession } from "@/lib/pin-session";
import { AdSettings, AdSlotPosition } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function cleanSlot(value: unknown) {
  const slot = value && typeof value === "object" ? value as Record<string, unknown> : {};

  return {
    enabled: Boolean(slot.enabled),
    title: "",
    body: "",
    image_url: String(slot.image_url || "").trim(),
    image_urls: Array.isArray(slot.image_urls)
      ? slot.image_urls.map((url) => String(url || "").trim()).filter(Boolean).slice(0, 5)
      : []
  };
}

const adPositions: AdSlotPosition[] = ["top", "bottom"];
const allowedImageTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"]
]);
const maxUploadBytes = 8 * 1024 * 1024;
const maxCarouselImages = 5;

function parseEnabled(value: FormDataEntryValue | null) {
  return value === "true" || value === "1" || value === "on";
}

async function saveAdImage(file: File, position: AdSlotPosition) {
  if (!file.size) return "";
  if (file.size > maxUploadBytes) {
    throw new Error("Ukuran file iklan maksimal 8 MB.");
  }

  const extension = allowedImageTypes.get(file.type);
  if (!extension) {
    throw new Error("Format file iklan harus JPG, PNG, WebP, atau GIF.");
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "ads");
  const filename = `${position}-${Date.now()}-${randomUUID()}${extension}`;

  await mkdir(uploadDir, { recursive: true });
  await writeFile(path.join(uploadDir, filename), Buffer.from(await file.arrayBuffer()));

  return `/uploads/ads/${filename}`;
}

export async function GET() {
  return NextResponse.json({ settings: getAdSettings() });
}

export async function POST(request: NextRequest) {
  if (!hasPinSession(request)) {
    return NextResponse.json({ error: "PIN diperlukan untuk akses admin." }, { status: 401 });
  }

  const contentType = request.headers.get("content-type") || "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawSettings = JSON.parse(String(formData.get("settings") || "{}"));
      const settings: AdSettings = {
        top: cleanSlot(rawSettings?.top),
        bottom: cleanSlot(rawSettings?.bottom)
      };

      for (const position of adPositions) {
        settings[position].enabled = parseEnabled(formData.get(`${position}_enabled`));
        if (settings[position].image_url && settings[position].image_urls.length === 0) {
          settings[position].image_urls = [settings[position].image_url];
        }

        const file = formData.get(`${position}_file`);
        const files = formData.getAll(`${position}_files`);

        if (file instanceof File && file.size > 0) {
          settings[position].image_url = await saveAdImage(file, position);
          settings[position].image_urls = [settings[position].image_url];
        }

        for (const entry of files) {
          if (!(entry instanceof File) || entry.size === 0) continue;
          if (settings[position].image_urls.length >= maxCarouselImages) {
            throw new Error("Iklan carousel maksimal 5 gambar.");
          }

          settings[position].image_urls.push(await saveAdImage(entry, position));
        }

        settings[position].image_urls = settings[position].image_urls.slice(0, maxCarouselImages);
        settings[position].image_url = settings[position].image_urls[0] || "";
      }

      return NextResponse.json({ ok: true, settings: updateAdSettings(settings) });
    }

    const body = await request.json().catch(() => null);
    const settings: AdSettings = {
      top: cleanSlot(body?.settings?.top || body?.top),
      bottom: cleanSlot(body?.settings?.bottom || body?.bottom)
    };

    return NextResponse.json({ ok: true, settings: updateAdSettings(settings) });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Gagal menyimpan iklan." }, { status: 400 });
  }
}
