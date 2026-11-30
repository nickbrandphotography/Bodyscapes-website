import type { Metadata } from "next";
import { listArtworks, registerStoreEnabled } from "@/lib/register-store";
import ArtworkRegister from "@/components/ArtworkRegister";

// Password-protected by middleware.ts.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Artwork Register", robots: { index: false, follow: false } };

export default async function AdminPage() {
  let error = "";
  const records = registerStoreEnabled
    ? await listArtworks().catch(err => { error = `The database can't be reached (${String(err?.cause?.code || err?.message || err)}).`; return []; })
    : [];
  if (!registerStoreEnabled) error = "Storage isn’t connected yet, so the register can’t be saved. Connect the Upstash database to this project in Vercel → Storage, then redeploy.";
  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-5">
        <h1 className="font-serif text-3xl text-ink">Artwork Register</h1>
        <p className="text-sm text-ink/60">{records.length} artworks</p>
      </header>
      <ArtworkRegister initial={records} thumbs={{}} error={error} />
    </div>
  );
}
