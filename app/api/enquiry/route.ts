import { NextResponse } from "next/server";
import { cleanEnquiry, emailEnquiry, saveEnquiry } from "@/lib/enquiries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// An enquiry is only "sent" if it landed somewhere: the database (/admin) or
// the studio inbox. If neither works the client falls back to the visitor's
// own email program, so nothing is silently lost.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ ok: false, error: "bad-request" }, { status: 400 });

  // Spam trap: a hidden field people never see; bots fill it in. Pretend success.
  if (String(body.website || "").trim()) return NextResponse.json({ ok: true });

  const d = cleanEnquiry(body);
  if (!d.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) {
    return NextResponse.json({ ok: false, error: "missing-fields" }, { status: 422 });
  }

  let stored = false;
  try { stored = Boolean(await saveEnquiry(d)); } catch (err) { console.error("[enquiry] STORE FAILED", err); }
  const emailed = await emailEnquiry(d);

  if (!stored && !emailed) {
    console.error("[enquiry] LEAD NOT CAPTURED - neither storage nor email worked", d.email);
    return NextResponse.json({ ok: false, error: "delivery-failed" }, { status: 503 });
  }
  return NextResponse.json({ ok: true, stored, emailed });
}
