"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { Artwork, PriceRow, altFor, formatAUD } from "@/lib/catalog";
import { liveSupported, startLive, type LiveStart } from "@/lib/liveStart";
import type { LiveWork } from "@/components/LiveWall";

const LiveWall = dynamic(() => import("@/components/LiveWall"), { ssr: false });

function frameStyle(frame: string): { bg: string; gap: string } | null {
  if (frame.startsWith("No frame")) return null;
  if (frame.startsWith("Oak shadow")) return { bg: "oak-shadow", gap: "" };
  if (frame.startsWith("Black")) return { bg: "#141414", gap: "#0b0a09" };
  if (frame.startsWith("Natural oak")) return { bg: "#b9986a", gap: "#0b0a09" };
  if (frame.startsWith("White")) return { bg: "#efeee9", gap: "#0b0a09" };
  return { bg: "#141414", gap: "#0b0a09" };
}

export default function ArtworkExperience({
  artwork, pricing, frames, sizes, works,
}: { artwork: Artwork; pricing: PriceRow[]; frames: string[]; sizes: string[]; works: LiveWork[] }) {
  const defaultSize = sizes.includes(artwork.size) ? artwork.size : sizes[Math.floor(sizes.length / 2)];
  const [size, setSize] = useState(defaultSize);
  // The oak shadow frame is the house frame, so works are pictured in it unless the buyer picks another.
  const [frame, setFrame] = useState(frames.find((f) => f.startsWith("Oak shadow")) ?? frames[0]);
  const [view, setView] = useState<"floating" | "framed">("framed");
  // The oak shadow frame is 10 mm at the chosen size, so its width on screen follows the image's width.
  const imgBox = useRef<HTMLDivElement>(null);
  const [imgW, setImgW] = useState(0);
  useEffect(() => {
    const el = imgBox.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setImgW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view, frame]);
  const sizeW = parseFloat(size) || 100;
  // Live camera view: offered on phones and tablets (anything with a camera and a touch screen).
  const [canLive, setCanLive] = useState(false);
  const [live, setLive] = useState<LiveStart | null>(null);
  useEffect(() => {
    if (!liveSupported()) return;
    setCanLive(true);
    import("@/components/LiveWall"); // load it now, so it opens instantly
  }, []);

  const row = useMemo(
    () => pricing.find((p) => p.size === size && p.frame === frame),
    [pricing, size, frame]
  );
  const fs = frameStyle(frame);
  const enquireHref =
    `/contact/?work=${encodeURIComponent(artwork.title)}&size=${encodeURIComponent(size)}` +
    `&frame=${encodeURIComponent(frame)}&price=${row ? row.price : ""}`;

  const Img = (
    <Image src={artwork.image} alt={altFor(artwork)}
      width={artwork.pixels.w} height={artwork.pixels.h} priority
      sizes="(max-width: 1024px) 100vw, 60vw"
      className="block h-auto w-auto max-h-[70vh] max-w-full" />
  );

  return (
    <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
      {/* Preview */}
      <div>
        <div className="flex min-h-[420px] items-center justify-center bg-paper p-2 md:p-6">
          {view === "floating" || !fs ? (
            <div style={{ boxShadow: "0 40px 70px -35px rgba(0,0,0,0.5)" }}>{Img}</div>
          ) : fs.bg === "oak-shadow" ? (
            <div style={{ borderStyle: "solid", borderWidth: Math.max(2, (imgW * 1.0) / sizeW),
              borderImage: "url(/brand/frame-oak.png) 56 stretch", boxShadow: "0 40px 70px -30px rgba(0,0,0,0.6)" }}>
              <div ref={imgBox}>{Img}</div>
            </div>
          ) : (
            <div style={{ background: fs.bg, padding: "2.4%", boxShadow: "0 40px 70px -30px rgba(0,0,0,0.6)" }}>
              <div style={{ background: fs.gap, padding: "1.4%" }}>{Img}</div>
            </div>
          )}
        </div>
        <div className="mt-4 flex justify-center gap-2 text-xs uppercase tracking-widest2">
          {(["floating", "framed"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)}
              className={`border px-4 py-2 transition ${view === v ? "border-ink bg-ink text-paper" : "border-line text-ink/60 hover:border-ink"}`}>
              {v === "floating" ? "Floating" : "In frame"}
            </button>
          ))}
        </div>
      </div>

      {/* Configurator */}
      <div className="lg:pt-6">
        <div className="eyebrow mb-3">Choose your size &amp; frame</div>

        <div className="mb-6">
          <div className="mb-2 text-sm text-ink/60">Size</div>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => (
              <button key={s} onClick={() => setSize(s)}
                className={`border px-3 py-2 text-sm transition ${size === s ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}>
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-8">
          <div className="mb-2 text-sm text-ink/60">Frame</div>
          <div className="flex flex-wrap gap-2">
            {frames.map((f) => (
              <button key={f} onClick={() => { setFrame(f); setView("framed"); }}
                className={`border px-3 py-2 text-sm transition ${frame === f ? "border-ink bg-ink text-paper" : "border-line hover:border-ink"}`}>
                {f.replace(" floating frame", "").replace(" (gallery wrap)", "")}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-line pt-6">
          <div className="font-serif text-3xl">{row ? formatAUD(row.price) : "Price on request"}</div>
          <div className="mt-1 text-xs text-ink/45">
            {size}, {frame.toLowerCase()}.{" "}
            {frame.startsWith("No frame") ? "Gallery-wrapped canvas, ready to hang." : "Price includes framing and ready-to-hang wiring."}
          </div>
          <div className="mt-1 text-xs text-stone">Other sizes and bespoke dimensions are available on request.</div>
          <a href={enquireHref}
            className="mt-6 inline-block w-full border border-ink bg-ink px-6 py-4 text-center text-xs uppercase tracking-widest2 text-paper transition hover:bg-transparent hover:text-ink">
            Enquire to purchase
          </a>
          {canLive ? (
            <div className="mt-3 grid grid-cols-[1.4fr_1fr] gap-2">
              <button onClick={() => setLive(startLive())}
                className="flex items-center justify-center border border-ink px-4 py-4 text-xs uppercase tracking-widest2 text-ink transition hover:bg-ink hover:text-paper">
                <svg aria-hidden className="mr-2 flex-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                Live on your wall
              </button>
              <a href={`/view-on-your-wall/?work=${encodeURIComponent(artwork.slug)}`}
                className="flex items-center justify-center border border-line px-4 py-4 text-center text-xs uppercase tracking-widest2 text-ink/70 transition hover:border-ink hover:text-ink">
                Use a photo
              </a>
            </div>
          ) : (
            <a href={`/view-on-your-wall/?work=${encodeURIComponent(artwork.slug)}`}
              className="mt-3 inline-block w-full border border-ink px-6 py-4 text-center text-xs uppercase tracking-widest2 text-ink transition hover:bg-ink hover:text-paper">
              See it on your wall
            </a>
          )}
          {live && (
            <LiveWall start={live} works={works} startSlug={artwork.slug} startSize={size} onClose={() => setLive(null)} />
          )}
          <p className="mt-3 text-center text-xs text-ink/45">
            Considered replies, usually within one business day. No pressure, no sales scripts.
          </p>
        </div>
      </div>
    </div>
  );
}
