// Live edition status from the Artwork Register (stage 1 of register → website).
//
// The artworks themselves still come from data/catalog.json. Their status,
// edition size and editions sold are now read from the register in Redis too,
// so recording a sale in /admin updates "x of 50 remaining" (or closes the
// edition) on the website without a code change. Prices are not taken from the
// register: they come from the size and frame price table in lib/pricing.ts.
//
// The register read is a cached fetch tagged "register"; saving in /admin calls
// revalidateTag + revalidatePath so pages regenerate on their next visit. If
// the register can't be read, or has no row for a work, catalog.json is used.
import { artworks } from "@/lib/catalog";

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const REGISTER_TAG = "register";

const FIELDS = ["Website Slug / URL", "Status", "Edition Size", "Editions Sold"] as const;
type Row = Partial<Record<(typeof FIELDS)[number], string>>;

async function cachedPipeline(commands: (string | number)[][]): Promise<any[]> {
  const res = await fetch(`${URL_}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "force-cache",
    next: { revalidate: 3600, tags: [REGISTER_TAG] },
  });
  if (!res.ok) throw new Error(`Upstash ${res.status}`);
  return (await res.json()).map((r: any) => r.result);
}

/** Register rows keyed by website slug ("/artworks/hidden-seams/" -> "hidden-seams"). */
async function readRegister(): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  if (!URL_ || !TOKEN) return out;
  const [ids] = await cachedPipeline([["ZRANGE", "fps:art:index", 0, -1]]);
  if (!Array.isArray(ids) || !ids.length) return out;
  const rows = await cachedPipeline(ids.map((id: string) => ["HMGET", `fps:art:${id}`, ...FIELDS]));
  for (const vals of rows) {
    if (!Array.isArray(vals)) continue;
    const row: Row = {};
    FIELDS.forEach((f, j) => { if (vals[j] != null && String(vals[j]).trim() !== "") row[f] = String(vals[j]).trim(); });
    const slug = (row["Website Slug / URL"] || "").replace(/^\/?artworks\//, "").replace(/\/+$/, "").replace(/^\//, "");
    if (slug) out.set(slug, row);
  }
  return out;
}

const int = (v?: string): number | null => {
  if (!v) return null;
  const n = Number(v.replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

/** Status and edition counts for one work, given its catalogue values as fallback. */
export function liveValues(row: Row, fallback: { status: string; editionSize: number; editionsSold: number }) {
  const editionSize = int(row["Edition Size"]) || fallback.editionSize;
  const editionsSold = Math.min(int(row["Editions Sold"]) ?? fallback.editionsSold, editionSize);
  const st = (row.Status || "").toLowerCase();
  const status =
    st === "sold out" || editionsSold >= editionSize ? "sold"
    : st === "reserved" ? "reserved"
    : st === "available" ? "available"
    : fallback.status; // Work in Progress / Archived / Not for Sale / blank: leave as published
  return { status, editionSize, editionsSold };
}

const original = new Map(artworks.map((a) => [a.slug, { status: a.status, editionSize: a.editionSize, editionsSold: a.editionsSold }]));

/** Bring the shared artwork list up to date with the register. Await at the top of any page that shows artworks. */
export async function applyLive(): Promise<void> {
  let reg: Map<string, Row>;
  try {
    reg = await readRegister();
  } catch (err) {
    console.error("[live] register unavailable, using catalog.json", err);
    return;
  }
  for (const a of artworks) {
    const o = original.get(a.slug)!;
    Object.assign(a, o);
    const row = reg.get(a.slug);
    if (row) Object.assign(a, liveValues(row, o));
  }
}
