// Website enquiries: saved to Redis (shown at /admin) and emailed to the studio.
// Shares the Upstash database with ritushka.com, so keys are namespaced fps:enq:*.
import { redis, pipeline, storeEnabled } from "@/lib/redis";

export interface Enquiry {
  id: string; createdAt: number; status: "new" | "replied" | "archived";
  name: string; email: string; message: string;
  work: string; size: string; frame: string; price: string; page: string;
}

const FIELDS = ["name", "email", "message", "work", "size", "frame", "price", "page"] as const;
const KEY = (id: string) => `fps:enq:${id}`;
const INDEX = "fps:enq:index";

export function cleanEnquiry(input: Record<string, unknown>): Omit<Enquiry, "id" | "createdAt" | "status"> {
  const out = {} as Record<(typeof FIELDS)[number], string>;
  for (const f of FIELDS) out[f] = String(input?.[f] ?? "").trim().slice(0, f === "message" ? 5000 : 300);
  return out;
}

export async function saveEnquiry(data: ReturnType<typeof cleanEnquiry>): Promise<Enquiry | null> {
  if (!storeEnabled) return null;
  const e: Enquiry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, createdAt: Date.now(), status: "new", ...data };
  await pipeline([
    ["HSET", KEY(e.id), ...Object.entries(e).flatMap(([k, v]) => [k, String(v)])],
    ["ZADD", INDEX, e.createdAt, e.id],
  ]);
  return e;
}

export async function listEnquiries(limit = 300): Promise<Enquiry[]> {
  if (!storeEnabled) return [];
  const ids: string[] = (await redis(["ZREVRANGE", INDEX, 0, limit - 1])) || [];
  if (!ids.length) return [];
  const rows = await pipeline(ids.map(id => ["HGETALL", KEY(id)]));
  return rows.map((arr: string[]) => {
    const o: Record<string, string> = {};
    for (let i = 0; i < (arr || []).length; i += 2) o[arr[i]] = arr[i + 1];
    return { ...(o as unknown as Enquiry), createdAt: Number(o.createdAt) || 0 };
  }).filter(e => e.id);
}

export async function setEnquiryStatus(id: string, status: Enquiry["status"]): Promise<void> {
  if (!storeEnabled || !id) return;
  await redis(["HSET", KEY(id), "status", status]);
}

/** Email the enquiry to the studio (Reply goes to the enquirer). */
export async function emailEnquiry(d: ReturnType<typeof cleanEnquiry>): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const to = process.env.ENQUIRY_TO || "studio@fiftypagesofshades.com";
  const from = process.env.ENQUIRY_FROM || "Fifty Pages enquiries <studio@ritushka.art>";
  const selection = d.work
    ? [`Work: ${d.work}`, `Size: ${d.size || "-"}  |  Frame: ${d.frame || "-"}  |  Indicative price: ${d.price ? "$" + d.price : "-"}`, ""]
    : [];
  const lines = [
    ...selection,
    `Name: ${d.name}`, `Email: ${d.email}`, "",
    d.message || "(no message)", "",
    "Sent from the enquiry form on fiftypagesofshades.com. All enquiries are also listed at fiftypagesofshades.com/admin.",
  ];
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from, to: [to], reply_to: d.email,
        subject: d.work ? `Enquiry: ${d.work} — ${d.name}` : `Website enquiry — ${d.name}`,
        text: lines.join("\n"),
      }),
    });
    if (!res.ok) console.error("[enquiry] email refused", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("[enquiry] email failed", err);
    return false;
  }
}
