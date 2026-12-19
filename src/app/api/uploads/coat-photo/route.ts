import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  const isRiff =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  const isWebp =
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  if (isRiff && isWebp) {
    return "image/webp";
  }

  return null;
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "Please attach an image under the 'file' field." },
        { status: 400 }
      );
    }

    if (file.size <= 0) {
      return NextResponse.json({ ok: false, error: "Uploaded file is empty." }, { status: 400 });
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Image must be 5 MB or smaller." },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TO_EXT[file.type]) {
      return NextResponse.json(
        { ok: false, error: "Only JPG, PNG, and WebP images are allowed." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detectedMime = detectImageMime(buffer);
    if (!detectedMime || !ALLOWED_MIME_TO_EXT[detectedMime]) {
      return NextResponse.json(
        { ok: false, error: "File contents do not match a valid JPG, PNG, or WebP image." },
        { status: 400 }
      );
    }

    const rawSlug = formData.get("tenantSlug");
    const folder =
      typeof rawSlug === "string" && /^[a-z0-9-]{1,64}$/.test(rawSlug.trim().toLowerCase())
        ? rawSlug.trim().toLowerCase()
        : "general";

    const ext = ALLOWED_MIME_TO_EXT[detectedMime];
    const storagePath = `${folder}/${crypto.randomUUID()}.${ext}`;

    const sb = getSupabaseAdmin();
    const { error: uploadError } = await sb.storage
      .from("coat-photos")
      .upload(storagePath, buffer, {
        contentType: detectedMime,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { ok: false, error: uploadError.message },
        { status: 500 }
      );
    }

    const { data } = sb.storage.from("coat-photos").getPublicUrl(storagePath);

    return NextResponse.json({
      ok: true,
      path: storagePath,
      url: data.publicUrl,
      mimeType: detectedMime,
      size: buffer.byteLength,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload coat photo.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
