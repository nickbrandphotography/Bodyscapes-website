// Minimal Upstash Redis REST client (no npm dependency).
// KV_REST_API_* when the database is connected through Vercel -> Storage,
// UPSTASH_REDIS_REST_* when added by hand.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const storeEnabled = Boolean(URL_ && TOKEN);

export async function redis(command: (string | number)[]): Promise<any> {
  if (!storeEnabled) return null;
  const res = await fetch(URL_!, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash error ${res.status}: ${await res.text()}`);
  return (await res.json()).result;
}

export async function pipeline(commands: (string | number)[][]): Promise<any[]> {
  if (!storeEnabled) return [];
  const res = await fetch(`${URL_}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash pipeline error ${res.status}: ${await res.text()}`);
  return (await res.json()).map((r: any) => r.result);
}
