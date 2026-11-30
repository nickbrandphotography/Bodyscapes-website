import { NextResponse } from "next/server";
import { put } from "@vercel/blob";

// Artwork photo upload. The browser resizes photos first (longest side 2400 px,
// JPEG), keeping requests under Vercel's 4.5 MB limit. Needs a Vercel Blob
// store connected to this project (BLOB_READ_WRITE_TOKEN).
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ ok: false, error: "blob-not-configured" }, { status: 503 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const id = String(form?.get("id") || "new").replace(/[^A-Za-z0-9-]/g, "");
  if (!(file instanceof File) || !file.type.startsWith("image/")) {
    return NextResponse.json({ ok: false, error: "not-an-image" }, { status: 400 });
  }
  try {
    const name = file.name.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9-]+/g, "-").toLowerCase().slice(0, 60) || "photo";
    const blob = await put(`artworks/${id}/${name}.jpg`, file, { access: "public", addRandomSuffix: true, contentType: file.type });
    return NextResponse.json({ ok: true, url: blob.url });
  } catch (err) {
    console.error("[api/admin/artworks/upload]", err);
    return NextResponse.json({ ok: false, error: "upload-failed" }, { status: 500 });
  }
}
