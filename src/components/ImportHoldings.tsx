"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { parseHoldings, type ParsedHolding } from "@/lib/importHoldings";
import type { Holding } from "@/components/PortfolioSection";

type Match = { name: string; displaySymbol: string; yahooSymbol: string };
type Status = "matched" | "check" | "notfound" | "duplicate";

type PreviewRow = {
  key: string;
  label: string;
  quantity: number;
  price: number;
  match: Match | null;
  status: Status;
  include: boolean;
};

const STATUS_STYLE: Record<Status, { label: string; color: string }> = {
  matched: { label: "Matched", color: "var(--gain)" },
  check: { label: "Check name", color: "var(--brass)" },
  notfound: { label: "Not found", color: "var(--loss)" },
  duplicate: { label: "Already in portfolio", color: "var(--slate)" },
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function searchOnce(query: string): Promise<Match[] | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`/api/stock-search?q=${encodeURIComponent(query)}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        return Array.isArray(json.results) ? json.results : [];
      }
    } catch {}
    await sleep(500);
  }
  return null;
}

async function resolveRow(p: ParsedHolding, owned: Set<string>, index: number): Promise<PreviewRow> {
  const query = p.symbol ?? p.name ?? "";
  const results = await searchOnce(query);

  let match: Match | null = null;
  let status: Status = "notfound";

  if (results) {
    if (p.symbol) {
      match = results.find((r) => r.displaySymbol.toUpperCase() === p.symbol) ?? null;
      status = match ? "matched" : "notfound";
    } else {
      match = results[0] ?? null;
      status = match ? "check" : "notfound";
    }
  }

  if (match && owned.has(match.yahooSymbol)) status = "duplicate";

  return {
    key: `${index}-${query}`,
    label: p.name ?? p.symbol ?? query,
    quantity: p.quantity,
    price: p.price,
    match,
    status,
    include: status === "matched",
  };
}

function mergeSameStock(rows: PreviewRow[]): PreviewRow[] {
  const merged: PreviewRow[] = [];
  const seen = new Map<string, PreviewRow>();
  for (const row of rows) {
    const id = row.match?.yahooSymbol;
    const existing = id ? seen.get(id) : undefined;
    if (!id || !existing) {
      const copy = { ...row };
      merged.push(copy);
      if (id) seen.set(id, copy);
      continue;
    }
    const totalQty = existing.quantity + row.quantity;
    existing.price = (existing.price * existing.quantity + row.price * row.quantity) / totalQty;
    existing.quantity = totalQty;
  }
  return merged;
}

export default function ImportHoldings({
  existing,
  onImported,
}: {
  existing: Holding[];
  onImported: (rows: Holding[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [working, setWorking] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");

  function reset() {
    setText("");
    setFileName("");
    setRows(null);
    setMessage("");
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 1_000_000) {
      setMessage("That file is too large. Export only your holdings.");
      return;
    }
    setFileName(file.name);
    setText(await file.text());
    setRows(null);
    setMessage("");
  }

  async function handlePreview() {
    setMessage("");
    const parsed = parseHoldings(text);
    if (parsed.error) {
      setRows(null);
      setMessage(parsed.error);
      return;
    }

    setWorking(true);
    const owned = new Set(existing.map((h) => h.yahoo_symbol));
    const resolved: PreviewRow[] = [];
    for (let i = 0; i < parsed.holdings.length; i += 2) {
      const batch = parsed.holdings.slice(i, i + 2);
      const results = await Promise.all(batch.map((p, j) => resolveRow(p, owned, i + j)));
      resolved.push(...results);
    }
    setWorking(false);

    setRows(mergeSameStock(resolved));
    const notes: string[] = [];
    if (parsed.skipped > 0) notes.push(`${parsed.skipped} row(s) skipped (empty or invalid).`);
    if (parsed.truncated) notes.push("Only the first 100 rows were read.");
    setMessage(notes.join(" "));
  }

  function toggle(key: string) {
    setRows((prev) => prev?.map((r) => (r.key === key && r.match && r.status !== "duplicate" ? { ...r, include: !r.include } : r)) ?? null);
  }

  const selected = rows?.filter((r) => r.include && r.match) ?? [];

  async function handleImport() {
    if (selected.length === 0) return;
    setImporting(true);
    setMessage("");

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setImporting(false);
      setMessage("Please log in again.");
      return;
    }

    const payload = selected.map((r) => ({
      user_id: user.id,
      display_symbol: r.match!.displaySymbol,
      yahoo_symbol: r.match!.yahooSymbol,
      company_name: r.match!.name,
      quantity: r.quantity,
      buy_price: Math.round(r.price * 100) / 100,
    }));

    const saved: Holding[] = [];
    for (let i = 0; i < payload.length; i += 50) {
      const { data, error } = await supabase.from("holdings").insert(payload.slice(i, i + 50)).select();
      if (error || !data) {
        setImporting(false);
        if (saved.length > 0) onImported(saved);
        setMessage(
          saved.length > 0
            ? `Imported ${saved.length}, then something failed. Check your portfolio and retry the rest.`
            : "Could not import. Nothing was saved."
        );
        return;
      }
      saved.push(...(data as Holding[]));
    }

    setImporting(false);
    onImported(saved);
    reset();
    setOpen(false);
  }

  return (
    <div className="mt-4 pt-4 border-t border-[color:var(--hairline)]">
      {!open ? (
        <button onClick={() => setOpen(true)} className="text-xs text-[color:var(--brass)] hover:underline">
          Import holdings from a broker file
        </button>
      ) : (
        <div>
          <div className="flex items-baseline justify-between mb-2">
            <p className="text-sm">Import holdings</p>
            <button
              onClick={() => {
                reset();
                setOpen(false);
              }}
              className="text-xs text-[color:var(--slate)] hover:text-[color:var(--paper)] transition-colors"
            >
              Close
            </button>
          </div>

          <p className="text-xs text-[color:var(--slate)] mb-3">
            Upload a CSV exported from your broker, or open it in Excel, copy all cells and paste them below. We look for
            Symbol (or name), Quantity and Average price columns. Your file is read in your browser, and only stock
            names are looked up.
          </p>

          <div className="flex flex-wrap items-center gap-3 mb-3">
            <label className="text-xs px-3 py-1.5 border border-[color:var(--hairline)] rounded-sm cursor-pointer text-[color:var(--slate)] hover:text-[color:var(--paper)] hover:border-[color:var(--brass)] transition-colors">
              Choose file
              <input
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/plain"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </label>
            {fileName && <span className="text-xs text-[color:var(--slate)]">{fileName}</span>}
          </div>

          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setRows(null);
            }}
            placeholder="…or paste your holdings table here"
            rows={4}
            className="w-full bg-[color:var(--ink-raised)] border border-[color:var(--hairline)] rounded-sm px-3 py-2 text-xs font-mono focus:outline-none focus:border-[color:var(--brass)] mb-3"
          />

          <button
            onClick={handlePreview}
            disabled={working || text.trim().length < 10}
            className="px-4 py-1.5 text-xs bg-[color:var(--brass)] text-[color:var(--ink)] rounded-sm hover:bg-[color:var(--brass-dim)] transition-colors disabled:opacity-50"
          >
            {working ? "Matching stocks…" : "Preview"}
          </button>

          {message && <p className="text-xs text-[color:var(--slate)] mt-3">{message}</p>}

          {rows && (
            <div className="mt-4">
              <ul className="space-y-2 mb-4">
                {rows.map((r) => (
                  <li
                    key={r.key}
                    className="flex items-center gap-3 text-xs border-b border-[color:var(--hairline)] pb-2"
                  >
                    <input
                      type="checkbox"
                      checked={r.include}
                      disabled={!r.match || r.status === "duplicate"}
                      onChange={() => toggle(r.key)}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="truncate">
                        {r.match ? `${r.match.name} (${r.match.displaySymbol})` : r.label}
                      </p>
                      <p className="text-[color:var(--slate)]">
                        {r.quantity} shares @ ₹{r.price.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                      </p>
                    </div>
                    <span style={{ color: STATUS_STYLE[r.status].color }}>{STATUS_STYLE[r.status].label}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center gap-3">
                <button
                  onClick={handleImport}
                  disabled={importing || selected.length === 0}
                  className="px-4 py-1.5 text-xs bg-[color:var(--brass)] text-[color:var(--ink)] rounded-sm hover:bg-[color:var(--brass-dim)] transition-colors disabled:opacity-50"
                >
                  {importing ? "Importing…" : `Import ${selected.length} holding${selected.length === 1 ? "" : "s"}`}
                </button>
                <span className="text-xs text-[color:var(--slate)]">
                  Tick &quot;Check name&quot; rows only after confirming the match.
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
