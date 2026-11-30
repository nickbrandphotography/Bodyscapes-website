// The Fifty Pages of Shades artwork register, kept in Redis and edited at /admin.
// Shares the Upstash database with ritushka.com (the free plan allows one), so
// every key is namespaced: `fps:art:<Artwork ID>` hashes + `fps:art:index`.
import { redis, pipeline, storeEnabled } from "@/lib/redis";
import { registerFields } from "@/lib/register-fields";
import catalog from "@/data/catalog.json";

export type ArtworkRecord = Record<string, string>;
export const IMAGE_FIELD = "Image URLs"; // newline-separated, portal uploads
export const registerStoreEnabled = storeEnabled;
const KEY = (id: string) => `fps:art:${id}`;
const INDEX = "fps:art:index";

const num = (v: string | undefined) => {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const orderOf = (id: string) => Number(id.replace(/\D/g, "")) || 0;

/** The spreadsheet's two formula columns that don't depend on the Sales sheet. */
export function withComputed(rec: ArtworkRecord): ArtworkRecord {
  const out = { ...rec };
  const prod = num(rec["Production Cost / Print (AUD)"]), frame = num(rec["Framing Cost (AUD)"]);
  out["Total Cost (AUD)"] = prod === null && frame === null ? "" : String((prod ?? 0) + (frame ?? 0));
  const size = num(rec["Edition Size"]), sold = num(rec["Editions Sold"]);
  out["Editions Remaining"] = size === null ? "" : String(size - (sold ?? 0));
  return out;
}

function clean(input: Record<string, unknown>): ArtworkRecord {
  const allowed = new Set([...registerFields.map(f => f.key), IMAGE_FIELD]);
  const rec: ArtworkRecord = {};
  for (const [k, v] of Object.entries(input || {})) {
    if (allowed.has(k) && v !== null && v !== undefined) rec[k] = String(v).slice(0, 20000);
  }
  return rec;
}

function toRecord(arr: string[] | null): ArtworkRecord | null {
  if (!arr || !arr.length) return null;
  const o: ArtworkRecord = {};
  for (let i = 0; i < arr.length; i += 2) o[arr[i]] = arr[i + 1];
  return o;
}

export async function listArtworks(): Promise<ArtworkRecord[]> {
  if (!storeEnabled) return [];
  const ids: string[] = (await redis(["ZRANGE", INDEX, 0, -1])) || [];
  if (!ids.length) return [];
  const rows = await pipeline(ids.map(id => ["HGETALL", KEY(id)]));
  return rows.map(toRecord).filter(Boolean) as ArtworkRecord[];
}

export async function nextArtworkId(): Promise<string> {
  const last: string[] = (await redis(["ZRANGE", INDEX, -1, -1])) || [];
  const n = last.length ? orderOf(last[0]) + 1 : 1;
  return `FPS-${String(n).padStart(3, "0")}`;
}

export async function saveArtwork(input: Record<string, unknown>, opts: { stampDate?: boolean } = {}): Promise<ArtworkRecord> {
  if (!storeEnabled) throw new Error("storage-not-configured");
  const rec = clean(input);
  let id = (rec["Artwork ID"] || "").trim().toUpperCase();
  if (!id) id = await nextArtworkId();
  rec["Artwork ID"] = id;
  if (opts.stampDate !== false) rec["Last Updated"] = new Date().toISOString().slice(0, 10);
  const full = withComputed(rec);
  const keep = Object.entries(full).filter(([, v]) => v !== "");
  const drop = Object.entries(full).filter(([, v]) => v === "").map(([k]) => k);
  const cmds: (string | number)[][] = [];
  if (drop.length) cmds.push(["HDEL", KEY(id), ...drop]);
  if (keep.length) cmds.push(["HSET", KEY(id), ...keep.flat()]);
  cmds.push(["ZADD", INDEX, orderOf(id), id]);
  await pipeline(cmds);
  return full;
}

export async function deleteArtwork(id: string): Promise<void> {
  if (!storeEnabled || !id) return;
  await pipeline([["DEL", KEY(id)], ["ZREM", INDEX, id]]);
}

const title = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());

/** One-time start: create a record for every artwork already on the website. */
export async function seedFromWebsite(): Promise<{ saved: number; skipped: number }> {
  const existing = new Set((await listArtworks()).map(a => a["Website Slug / URL"]));
  let saved = 0, skipped = 0, n = 0;
  for (const a of (catalog as { artworks: any[] }).artworks) {
    n++;
    const slug = `/artworks/${a.slug}/`;
    if (existing.has(slug)) { skipped++; continue; }
    await saveArtwork({
      "Artwork ID": `FPS-${String(n).padStart(3, "0")}`,
      "Title": a.title,
      "Series / Collection": "Fifty Pages of Shades",
      "Description / Story": a.description || "",
      "Medium": a.medium === "B&W photograph on canvas" ? "Photograph on canvas" : a.medium || "",
      "Substrate / Paper": /canvas/i.test(a.medium || "") ? "Canvas" : "",
      "Orientation": a.orientation ? title(a.orientation) : "",
      "Edition Type": "Limited Edition",
      "Edition Size": a.editionSize ?? "",
      "Editions Sold": a.editionsSold ?? 0,
      "Standard Size WxH (cm)": a.size || "",
      "Retail Price (AUD)": a.price ?? "",
      "Currency": "AUD",
      "Status": a.status === "sold" ? "Sold Out" : "Available",
      "Signed": "Yes",
      "Certificate of Authenticity": "Yes",
      "Website Slug / URL": slug,
      "Copyright Holder": "© Nick Brand",
      [IMAGE_FIELD]: a.image || "",
    }, { stampDate: false });
    saved++;
  }
  return { saved, skipped };
}

export function toCsv(records: ArtworkRecord[]): string {
  const cols = [...registerFields.map(f => f.key), IMAGE_FIELD];
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return "﻿" + [cols, ...records.map(r => cols.map(c => r[c] ?? ""))].map(row => row.map(esc).join(",")).join("\r\n");
}
