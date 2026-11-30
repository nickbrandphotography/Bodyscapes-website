import type { Metadata } from "next";
import { listArtworks, registerStoreEnabled } from "@/lib/register-store";
import { listEnquiries } from "@/lib/enquiries";
import ArtworkRegister from "@/components/ArtworkRegister";
import EnquiryList from "@/components/EnquiryList";

// Password-protected by middleware.ts.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Studio Admin", robots: { index: false, follow: false } };

export default async function AdminPage() {
  let error = "";
  const fail = (err: any) => { error = `The database can't be reached (${String(err?.cause?.code || err?.message || err)}).`; return []; };
  const [records, enquiries] = registerStoreEnabled
    ? await Promise.all([listArtworks().catch(fail), listEnquiries().catch(fail)])
    : [[], []];
  if (!registerStoreEnabled) error = "Storage isn’t connected yet, so nothing can be saved. Connect the Upstash database to this project in Vercel → Storage, then redeploy.";
  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line pb-5">
        <h1 className="font-serif text-3xl text-ink">Studio Admin</h1>
        <nav className="flex gap-4 text-sm text-ink/60">
          <a href="#enquiries" className="underline">Enquiries ({enquiries.filter(e => e.status === "new").length} new)</a>
          <a href="#register" className="underline">Artwork Register ({records.length})</a>
        </nav>
      </header>
      <div id="enquiries"><EnquiryList initial={enquiries} /></div>
      <div id="register" className="mt-14">
        <h2 className="font-serif text-2xl text-ink">Artwork Register</h2>
        <ArtworkRegister initial={records} thumbs={{}} error={error} />
      </div>
    </div>
  );
}
