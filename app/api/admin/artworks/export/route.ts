import { listArtworks, toCsv } from "@/lib/register-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const csv = toCsv(await listArtworks());
  const date = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="Fifty Pages Artwork Register ${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
