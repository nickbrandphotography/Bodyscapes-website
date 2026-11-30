"use client";
import { useState } from "react";
import type { Enquiry } from "@/lib/enquiries";

const STATUSES: Enquiry["status"][] = ["new", "replied", "archived"];
const badge: Record<Enquiry["status"], string> = {
  new: "bg-ink text-paper", replied: "bg-line text-ink", archived: "bg-line/50 text-ink/50",
};

export default function EnquiryList({ initial }: { initial: Enquiry[] }) {
  const [rows, setRows] = useState(initial);
  const [show, setShow] = useState<"open" | "all">("open");
  const list = rows.filter(r => show === "all" || r.status !== "archived");

  async function setStatus(id: string, status: Enquiry["status"]) {
    setRows(rs => rs.map(r => (r.id === id ? { ...r, status } : r)));
    await fetch("/api/admin/enquiries/", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }),
    }).catch(() => {});
  }

  const when = (t: number) => new Date(t).toLocaleString("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" });
  const newCount = rows.filter(r => r.status === "new").length;

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-serif text-2xl text-ink">Enquiries {newCount > 0 && <span className="text-base text-ink/60">({newCount} new)</span>}</h2>
        <select className="border border-line bg-paper px-3 py-2 text-sm" value={show} onChange={e => setShow(e.target.value as "open" | "all")}>
          <option value="open">New &amp; replied</option>
          <option value="all">All, including archived</option>
        </select>
      </div>
      {list.length === 0 ? (
        <p className="mt-4 text-sm text-ink/60">No enquiries yet. Anything sent through the website’s contact form will appear here.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {list.map(r => (
            <li key={r.id} className="border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className={`mr-2 px-2 py-0.5 text-xs uppercase tracking-wide ${badge[r.status]}`}>{r.status}</span>
                  <strong className="text-ink">{r.name}</strong>{" "}
                  <a className="text-ink/70 underline" href={`mailto:${r.email}?subject=${encodeURIComponent(r.work ? `Re: ${r.work}` : "Re: your enquiry")}`}>{r.email}</a>
                </div>
                <span className="text-xs text-ink/55">{when(r.createdAt)}</span>
              </div>
              {r.work && <p className="mt-2 text-sm text-ink/80">Selection: {r.work} · {r.size || "-"} · {r.frame || "-"}{r.price ? ` · $${r.price}` : ""}</p>}
              <p className="mt-2 whitespace-pre-wrap text-sm text-ink">{r.message || <em className="text-ink/50">No message</em>}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {STATUSES.filter(s => s !== r.status).map(s => (
                  <button key={s} onClick={() => setStatus(r.id, s)} className="border border-line px-3 py-1 text-ink/70 hover:border-ink">
                    Mark {s}
                  </button>
                ))}
                {r.page && <span className="ml-auto text-ink/45">from {r.page}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
