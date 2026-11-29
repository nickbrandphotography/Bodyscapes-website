import type { Metadata } from "next";

// Personal link from an outreach email (fiftypagesofshades.com/p/<code>/).
// Reports the open to ritushka.com/api/track, where all outreach link opens are
// recorded and the recipient for each code is looked up, then shows the PDF.
// Only opens reported from a real browser count; email security scanners that
// fetch the link without running scripts are ignored.

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "The collection",
  robots: { index: false, follow: false },
  alternates: { canonical: null },
};

const PDF = "/Fifty-Pages-of-Shades-Nick-Brand-Collection.pdf";
const TRACK = "https://www.ritushka.com/api/track";

export default async function TrackedCollection({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const clean = String(code || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12);
  const script = `(function(){var b=JSON.stringify({code:${JSON.stringify(clean)}});
try{navigator.sendBeacon(${JSON.stringify(TRACK)},new Blob([b],{type:"text/plain"}))}catch(e){}
setTimeout(function(){location.replace(${JSON.stringify(PDF)})},150)})();`;
  return (
    <section className="mx-auto max-w-3xl px-5 py-24 text-center">
      <p className="font-serif text-2xl">Opening the collection…</p>
      <p className="mt-4 text-sm opacity-70">
        If it doesn’t open, <a className="underline" href={PDF}>view the PDF here</a>.
      </p>
      <script dangerouslySetInnerHTML={{ __html: script }} />
    </section>
  );
}
