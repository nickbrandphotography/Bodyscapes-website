import { NextResponse } from "next/server";
import { setEnquiryStatus, type Enquiry } from "@/lib/enquiries";

// Behind the Basic Auth gate in middleware.ts.
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { id, status } = await req.json().catch(() => ({}));
  if (!id || !["new", "replied", "archived"].includes(status)) {
    return NextResponse.json({ ok: false, error: "bad-request" }, { status: 400 });
  }
  try {
    await setEnquiryStatus(id, status as Enquiry["status"]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/admin/enquiries]", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
