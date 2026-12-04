import { NextResponse } from "next/server";
import { refreshSite } from "@/lib/refresh-site";
import { deleteArtwork, listArtworks, saveArtwork } from "@/lib/register-store";

// Behind the Basic Auth gate in middleware.ts.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ ok: true, artworks: await listArtworks() });
  } catch (err) {
    console.error("[api/admin/artworks GET]", err);
    return NextResponse.json({ ok: false, error: "store-error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ ok: false, error: "bad-request" }, { status: 400 });
  try {
    const artwork = await saveArtwork(body);
    refreshSite();
    return NextResponse.json({ ok: true, artwork });
  } catch (err) {
    console.error("[api/admin/artworks POST]", err);
    return NextResponse.json({ ok: false, error: String((err as Error).message || err) }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ ok: false, error: "missing id" }, { status: 400 });
  try {
    await deleteArtwork(id);
    refreshSite();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/admin/artworks DELETE]", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
