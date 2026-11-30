import { NextResponse } from "next/server";
import { seedFromWebsite } from "@/lib/register-store";

// One-time: create a register record for each artwork already on the website
// (from data/catalog.json). Works that are already in the register are skipped.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  try {
    return NextResponse.json({ ok: true, ...(await seedFromWebsite()) });
  } catch (err) {
    console.error("[api/admin/artworks/seed]", err);
    return NextResponse.json({ ok: false, error: "store-error" }, { status: 500 });
  }
}
