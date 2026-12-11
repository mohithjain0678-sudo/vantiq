"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import StockSearch from "@/components/StockSearch";

type Range = "1mo" | "6mo" | "1y";

type History = {
  points: { t: number; c: number }[];
  stats: {
    name: string;
    dayHigh: number | null;
    dayLow: number | null;
    yearHigh: number | null;
    yearLow: number | null;
    volume: number | null;
  };
  stale?: boolean;
};

type Quote = { price: string; change: number; stale?: boolean };

type NewsItem = {
  title: string;
  source: string;
  link: string;
  publishedAt: string;
  tone?: "positive" | "negative" | "neutral";
};

const RANGES: { key: Range; label: string }[] = [
  { key: "1mo", label: "1M" },
  { key: "6mo", label: "6M" },
  { key: "1y", label: "1Y" },
];

const TONE_STYLE = {
  positive: { label: "Positive tone", color: "var(--gain)" },
  negative: { label: "Negative tone", color: "var(--loss)" },
  neutral: { label: "Neutral tone", color: "var(--slate)" },
} as const;

const GENERIC_WORDS = new Set([
  "tata", "bajaj", "state", "indian", "national", "united", "bank", "the", "limited", "india",
  "bharat", "hindustan", "adani", "mahindra", "larsen", "power", "steel", "oil", "gas", "life",
]);

const EXTRA_NEWS_WORDS: Record<string, string[]> = {
  ETERNAL: ["zomato", "blinkit"],
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function rupees(n: number | null): string {
  return n === null ? "—" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

async function fetchQuote(symbol: string, yahooSymbol: string): Promise<Quote | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(
        `/api/stock-quote?symbol=${encodeURIComponent(symbol)}&yahooSymbol=${encodeURIComponent(yahooSymbol)}`,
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

export default function StockDetail({
  symbol,
  yahooSymbol,
  userEmail,
}: {
  symbol: string;
  yahooSymbol: string;
  userEmail: string;
}) {
  const [range, setRange] = useState<Range>("6mo");
  const [history, setHistory] = useState<History | null>(null);
  const [historyStatus, setHistoryStatus] = useState<"loading" | "ok" | "error">("loading");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteStatus, setQuoteStatus] = useState<"loading" | "ok" | "error">("loading");
  const [news, setNews] = useState<NewsItem[]>([]);

  const loadQuote = useCallback(async () => {
    setQuoteStatus("loading");
    const q = await fetchQuote(symbol, yahooSymbol);
    if (q) {
      setQuote(q);
      setQuoteStatus("ok");
    } else {
      setQuoteStatus("error");
    }
  }, [symbol, yahooSymbol]);

  const loadHistory = useCallback(
    async (r: Range) => {
      setHistoryStatus("loading");
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`/api/stock-history?yahooSymbol=${encodeURIComponent(yahooSymbol)}&range=${r}`, {
            cache: "no-store",
          });
          if (res.ok) {
            setHistory(await res.json());
            setHistoryStatus("ok");
            return;
          }
          if (res.status === 400) break;
        } catch {}
        await sleep(600 * (attempt + 1));
      }
      setHistoryStatus("error");
    },
    [yahooSymbol]
  );

  useEffect(() => {
    loadQuote();
  }, [loadQuote]);

  useEffect(() => {
    loadHistory(range);
  }, [loadHistory, range]);

  useEffect(() => {
    let mounted = true;
    fetch("/api/news", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (mounted && Array.isArray(json.items)) setNews(json.items);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const name = history?.stats.name || symbol;

  const relatedNews = useMemo(() => {
    const words = new Set<string>([symbol.toLowerCase(), ...(EXTRA_NEWS_WORDS[symbol] ?? [])]);
    const first = name.toLowerCase().split(/[^a-z0-9]+/)[0];
    if (first && first.length >= 4 && !GENERIC_WORDS.has(first)) words.add(first);
    const patterns = [...words].map((w) => new RegExp(`\\b${escapeRegExp(w)}\\b`, "i"));
    return news.filter((n) => patterns.some((re) => re.test(n.title))).slice(0, 5);
  }, [news, symbol, name]);

  const chartData = useMemo(
    () =>
      (history?.points ?? []).map((p) => ({
        date: new Date(p.t * 1000).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        close: p.c,
      })),
    [history]
  );

  const rangeChange = useMemo(() => {
    const pts = history?.points;
    if (!pts || pts.length < 2) return null;
    return ((pts[pts.length - 1].c - pts[0].c) / pts[0].c) * 100;
  }, [history]);

  const lineColor = rangeChange !== null && rangeChange < 0 ? "#A8452F" : "#3E7A5F";
  const rangeLabel = RANGES.find((r) => r.key === range)?.label ?? "";
  const isUp = quote ? quote.change >= 0 : true;

  return (
    <div className="min-h-full bg-[color:var(--ink)] text-[color:var(--paper)]">
      <nav className="flex items-center justify-between px-6 md:px-12 py-5 border-b border-[color:var(--hairline)] gap-4">
        <Link href="/dashboard" className="font-display text-xl shrink-0">
          Vantiq
        </Link>
        <StockSearch />
        <span className="text-sm text-[color:var(--slate)] shrink-0 hidden md:block">{userEmail}</span>
      </nav>

      <div className="max-w-5xl mx-auto px-6 md:px-12 py-10">
        <Link
          href="/dashboard"
          className="text-xs text-[color:var(--slate)] hover:text-[color:var(--paper)] transition-colors"
        >
          ← Back to dashboard
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-4 mt-4 mb-8">
          <div>
            <h1 className="font-display text-3xl">{name}</h1>
            <p className="text-sm text-[color:var(--slate)] mt-1">{symbol} · NSE</p>
          </div>
          <div className="text-right">
            {quoteStatus === "ok" && quote && (
              <>
                <p className="font-display text-3xl">₹{quote.price}</p>
                <p className={`text-sm ${isUp ? "text-[color:var(--gain)]" : "text-[color:var(--loss)]"}`}>
                  {isUp ? "+" : ""}
                  {quote.change.toFixed(2)}% today{quote.stale ? " · stale" : ""}
                </p>
              </>
            )}
            {quoteStatus === "loading" && <p className="text-sm text-[color:var(--slate)]">Loading price…</p>}
            {quoteStatus === "error" && (
              <button onClick={loadQuote} className="text-sm text-[color:var(--slate)] hover:text-[color:var(--paper)]">
                Price unavailable · Retry
              </button>
            )}
          </div>
        </div>

        <div className="border border-[color:var(--hairline)] rounded-sm p-6 mb-8">
          <div className="flex items-baseline justify-between mb-4">
            <h2 className="font-display text-lg">Price history</h2>
            <div className="flex items-center gap-1">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setRange(r.key)}
                  className={`px-3 py-1 text-xs rounded-sm border transition-colors ${
                    range === r.key
                      ? "border-[color:var(--brass)] text-[color:var(--brass)]"
                      : "border-[color:var(--hairline)] text-[color:var(--slate)] hover:text-[color:var(--paper)]"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {historyStatus === "loading" && !history && (
            <p className="text-sm text-[color:var(--slate)] py-24 text-center">Loading chart…</p>
          )}

          {historyStatus === "error" && (
            <div className="py-24 text-center">
              <p className="text-sm text-[color:var(--slate)] mb-2">Couldn&apos;t load price history right now.</p>
              <button
                onClick={() => loadHistory(range)}
                className="text-sm text-[color:var(--brass)] hover:underline"
              >
                Retry
              </button>
            </div>
          )}

          {history && historyStatus !== "error" && (
            <div className={historyStatus === "loading" ? "opacity-50 transition-opacity" : "transition-opacity"}>
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="priceFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={lineColor} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#262C36" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "#7A8290", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={40}
                  />
                  <YAxis
                    domain={["auto", "auto"]}
                    tick={{ fill: "#7A8290", fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={60}
                    tickFormatter={(v) => Number(v).toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                  />
                  <Tooltip
                    contentStyle={{ background: "#161B22", border: "1px solid #262C36", borderRadius: 4 }}
                    labelStyle={{ color: "#7A8290" }}
                    formatter={(value) => [`₹${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`, "Close"]}
                  />
                  <Area type="monotone" dataKey="close" stroke={lineColor} strokeWidth={2} fill="url(#priceFill)" />
                </AreaChart>
              </ResponsiveContainer>
              {history.stale && (
                <p className="text-xs text-[color:var(--slate)] mt-2">Showing the last available data.</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <Stat
            label={`${rangeLabel} change`}
            value={rangeChange === null ? "—" : `${rangeChange >= 0 ? "+" : ""}${rangeChange.toFixed(2)}%`}
            tone={rangeChange === null ? undefined : rangeChange >= 0 ? "gain" : "loss"}
          />
          <Stat
            label="Day range"
            value={history ? `${rupees(history.stats.dayLow)} – ${rupees(history.stats.dayHigh)}` : "—"}
          />
          <Stat
            label="52-week range"
            value={history ? `${rupees(history.stats.yearLow)} – ${rupees(history.stats.yearHigh)}` : "—"}
          />
          <Stat
            label="Volume"
            value={history?.stats.volume != null ? history.stats.volume.toLocaleString("en-IN") : "—"}
          />
        </div>

        <div className="border border-[color:var(--hairline)] rounded-sm p-6">
          <h2 className="font-display text-lg mb-4">In the news</h2>
          {relatedNews.length > 0 ? (
            <ul className="space-y-3">
              {relatedNews.map((item, i) => (
                <li key={i} className="border-b border-[color:var(--hairline)] pb-3 last:border-b-0 last:pb-0">
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm hover:text-[color:var(--brass)] transition-colors"
                  >
                    {item.title}
                  </a>
                  <p className="text-xs text-[color:var(--slate)] mt-1">
                    {item.source} · {timeAgo(item.publishedAt)}
                    {item.tone && (
                      <span style={{ color: TONE_STYLE[item.tone].color }}> · {TONE_STYLE[item.tone].label}</span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[color:var(--slate)]">
              No recent headlines in our Indian business feed mention this company.
            </p>
          )}
        </div>

        <p className="text-xs text-[color:var(--slate)] mt-6">
          Market data from public sources and may be delayed. For information only. Not investment advice.
        </p>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "gain" | "loss" }) {
  const color =
    tone === "gain" ? "text-[color:var(--gain)]" : tone === "loss" ? "text-[color:var(--loss)]" : "";
  return (
    <div className="border border-[color:var(--hairline)] rounded-sm p-4">
      <p className="text-xs text-[color:var(--slate)] mb-1">{label}</p>
      <p className={`text-sm ${color}`}>{value}</p>
    </div>
  );
}
