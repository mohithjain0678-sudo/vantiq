"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export type WatchItem = {
  id: string;
  display_symbol: string;
  yahoo_symbol: string;
  company_name: string;
};

type SearchResult = {
  name: string;
  displaySymbol: string;
  yahooSymbol: string;
};

type Quote = { price: string; change: number; stale?: boolean } | null;

const HARD_CAP = 50;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchQuote(item: WatchItem): Promise<Quote> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(
        `/api/stock-quote?symbol=${encodeURIComponent(item.display_symbol)}&yahooSymbol=${encodeURIComponent(item.yahoo_symbol)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const json = await res.json();
        if (json?.tick?.price) {
          return { price: String(json.tick.price), change: Number(json.tick.change), stale: json.tick.stale };
        }
      }
    } catch {}
    await sleep(600 * (attempt + 1));
  }
  return null;
}

export default function WatchlistSection({
  initialWatchlist,
  limit,
}: {
  initialWatchlist: WatchItem[];
  limit: number | null;
}) {
  const [items, setItems] = useState(initialWatchlist);
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  async function refreshQuotes(list: WatchItem[]) {
    if (list.length === 0) return;
    setLoadingQuotes(true);
    try {
      for (let i = 0; i < list.length; i += 2) {
        const batch = list.slice(i, i + 2);
        const fetched = await Promise.all(batch.map(async (item) => [item.id, await fetchQuote(item)] as const));
        setQuotes((prev) => {
          const next = { ...prev };
          for (const [id, q] of fetched) {
            if (q || !next[id]) next[id] = q;
          }
          return next;
        });
      }
    } finally {
      setLoadingQuotes(false);
    }
  }

  useEffect(() => {
    refreshQuotes(items);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/stock-search?q=${encodeURIComponent(query)}`, { cache: "no-store" });
        const json = await res.json();
        setResults(Array.isArray(json.results) ? json.results : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  async function handleAdd(r: SearchResult) {
    setMessage("");
    const cap = limit ?? HARD_CAP;
    if (items.length >= cap) {
      setMessage(
        limit !== null
          ? `Your plan allows up to ${limit} stocks on the watchlist. Paid plans open soon.`
          : `Your watchlist is full (${HARD_CAP} stocks).`
      );
      return;
    }
    if (items.some((i) => i.yahoo_symbol === r.yahooSymbol)) {
      setMessage(`${r.displaySymbol} is already on your watchlist.`);
      return;
    }

    setAdding(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setAdding(false);
      setMessage("Please log in again.");
      return;
    }

    const { data, error } = await supabase
      .from("watchlist")
      .insert({
        user_id: user.id,
        display_symbol: r.displaySymbol,
        yahoo_symbol: r.yahooSymbol,
        company_name: r.name,
      })
      .select()
      .single();

    setAdding(false);

    if (error || !data) {
      setMessage(error?.code === "23505" ? `${r.displaySymbol} is already on your watchlist.` : "Could not add this stock. Please try again.");
      return;
    }

    setItems((prev) => [data, ...prev]);
    setQuery("");
    setResults([]);
    setOpen(false);
    refreshQuotes([data]);
  }

  async function handleRemove(id: string) {
    setRemovingId(id);
    const supabase = createClient();
    const { error } = await supabase.from("watchlist").delete().eq("id", id);
    setRemovingId(null);
    if (error) {
      setMessage("Could not remove this stock. Please try again.");
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
    setQuotes((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  return (
    <div className="border border-[color:var(--hairline)] rounded-sm p-6 mb-8">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="font-display text-lg">
          Watchlist
          {limit !== null && (
            <span className="text-xs text-[color:var(--slate)] ml-2">
              {items.length} / {limit}
            </span>
          )}
        </h2>
        {items.length > 0 && (
          <button
            onClick={() => refreshQuotes(items)}
            disabled={loadingQuotes}
            className="text-xs text-[color:var(--slate)] hover:text-[color:var(--paper)] transition-colors disabled:opacity-50"
          >
            {loadingQuotes ? "Refreshing…" : "Refresh prices"}
          </button>
        )}
      </div>

      <div ref={containerRef} className="relative mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setMessage("");
          }}
          onFocus={() => query.trim().length >= 2 && setOpen(true)}
          placeholder="Search a stock to watch — Reliance, TCS, Wipro..."
          className="w-full bg-[color:var(--ink-raised)] border border-[color:var(--hairline)] rounded-sm px-3 py-2 text-sm focus:outline-none focus:border-[color:var(--brass)]"
        />
        {open && query.trim().length >= 2 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-[color:var(--ink-raised)] border border-[color:var(--hairline)] rounded-sm shadow-lg z-20 overflow-hidden">
            {searching && <p className="px-3 py-2 text-xs text-[color:var(--slate)]">Searching…</p>}
            {!searching && results.length === 0 && (
              <p className="px-3 py-2 text-xs text-[color:var(--slate)]">No NSE-listed matches found.</p>
            )}
            {!searching &&
              results.map((r) => (
                <button
                  type="button"
                  key={r.yahooSymbol}
                  disabled={adding}
                  onClick={() => handleAdd(r)}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-[color:var(--ink)] transition-colors flex items-center justify-between gap-2 disabled:opacity-50"
                >
                  <span className="truncate">{r.name}</span>
                  <span className="text-xs text-[color:var(--brass)] shrink-0">+ Watch {r.displaySymbol}</span>
                </button>
              ))}
          </div>
        )}
      </div>

      {message && <p className="text-xs text-[color:var(--loss)] mb-3">{message}</p>}

      {items.length > 0 ? (
        <ul className="space-y-3">
          {items.map((item) => {
            const q = quotes[item.id];
            return (
              <li
                key={item.id}
                className="flex items-center justify-between border-b border-[color:var(--hairline)] pb-3 text-sm group"
              >
                <div>
                  <Link
                    href={`/stock/${encodeURIComponent(item.display_symbol)}`}
                    className="hover:text-[color:var(--brass)] transition-colors"
                  >
                    {item.company_name}
                  </Link>
                  <p className="text-xs text-[color:var(--slate)]">
                    {item.display_symbol}
                    {q?.stale ? " · stale price" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    {q ? (
                      <>
                        <p>₹{q.price}</p>
                        <p
                          className={`text-xs ${q.change >= 0 ? "text-[color:var(--gain)]" : "text-[color:var(--loss)]"}`}
                        >
                          {q.change >= 0 ? "+" : ""}
                          {q.change.toFixed(2)}% today
                        </p>
                      </>
                    ) : q === null ? (
                      <button
                        onClick={() => refreshQuotes([item])}
                        className="text-xs text-[color:var(--slate)] hover:text-[color:var(--paper)] transition-colors"
                      >
                        Price unavailable · Retry
                      </button>
                    ) : (
                      <p className="text-xs text-[color:var(--slate)]">Loading…</p>
                    )}
                  </div>
                  <button
                    onClick={() => handleRemove(item.id)}
                    disabled={removingId === item.id}
                    className="opacity-0 group-hover:opacity-100 text-[color:var(--slate)] hover:text-[color:var(--loss)] transition-opacity text-xs disabled:opacity-50"
                    aria-label="Remove from watchlist"
                  >
                    ✕
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-[color:var(--slate)]">
          No stocks on your watchlist yet. Search above to follow a company&apos;s live price.
        </p>
      )}

      <p className="text-xs text-[color:var(--slate)] mt-4 pt-4 border-t border-[color:var(--hairline)]">
        Live NSE prices, for your own tracking. Not investment advice.
      </p>
    </div>
  );
}
