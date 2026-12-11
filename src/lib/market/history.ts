export type HistoryRange = "1mo" | "6mo" | "1y";

export const HISTORY_RANGES: HistoryRange[] = ["1mo", "6mo", "1y"];

export type HistoryPoint = { t: number; c: number };

export type StockStats = {
  name: string;
  dayHigh: number | null;
  dayLow: number | null;
  yearHigh: number | null;
  yearLow: number | null;
  volume: number | null;
};

export type StockHistory = {
  points: HistoryPoint[];
  stats: StockStats;
  stale?: boolean;
};

const CACHE_TTL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 6_000;

const cache = new Map<string, { data: StockHistory; fetchedAt: number }>();

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function parseChart(json: unknown): StockHistory | null {
  const result = (json as { chart?: { result?: unknown[] } })?.chart?.result?.[0] as
    | {
        meta?: Record<string, unknown>;
        timestamp?: number[];
        indicators?: { quote?: { close?: (number | null)[] }[] };
      }
    | undefined;
  if (!result) return null;

  const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
  const closes = result.indicators?.quote?.[0]?.close ?? [];

  const points: HistoryPoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const c = closes[i];
    if (typeof c === "number" && Number.isFinite(c)) points.push({ t: timestamps[i], c });
  }
  if (points.length < 2) return null;

  const meta = result.meta ?? {};
  const name =
    (typeof meta.longName === "string" && meta.longName) ||
    (typeof meta.shortName === "string" && meta.shortName) ||
    (typeof meta.symbol === "string" && meta.symbol) ||
    "";

  return {
    points,
    stats: {
      name,
      dayHigh: num(meta.regularMarketDayHigh),
      dayLow: num(meta.regularMarketDayLow),
      yearHigh: num(meta.fiftyTwoWeekHigh),
      yearLow: num(meta.fiftyTwoWeekLow),
      volume: num(meta.regularMarketVolume),
    },
  };
}

async function fetchHistory(yahooSymbol: string, range: HistoryRange): Promise<StockHistory | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?range=${range}&interval=1d`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
        },
        cache: "no-store",
      }
    );
    if (!res.ok) return null;
    return parseChart(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function getHistory(yahooSymbol: string, range: HistoryRange): Promise<StockHistory | null> {
  const key = `${yahooSymbol}|${range}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.fetchedAt < CACHE_TTL_MS) return hit.data;

  const fresh = await fetchHistory(yahooSymbol, range);
  if (fresh) {
    cache.set(key, { data: fresh, fetchedAt: now });
    return fresh;
  }

  if (hit) return { ...hit.data, stale: true };
  return null;
}
