import { NextRequest, NextResponse } from "next/server";
import { getHistory, HISTORY_RANGES, type HistoryRange } from "@/lib/market/history";

const SYMBOL_PATTERN = /^[A-Z0-9&-]{1,20}\.NS$/i;

export async function GET(req: NextRequest) {
  const yahooSymbol = req.nextUrl.searchParams.get("yahooSymbol") ?? "";
  const range = req.nextUrl.searchParams.get("range") ?? "6mo";

  if (!SYMBOL_PATTERN.test(yahooSymbol) || !HISTORY_RANGES.includes(range as HistoryRange)) {
    return NextResponse.json({ error: "Invalid symbol or range" }, { status: 400 });
  }

  const history = await getHistory(yahooSymbol.toUpperCase(), range as HistoryRange);
  if (!history) {
    return NextResponse.json({ error: "History unavailable" }, { status: 502 });
  }

  return NextResponse.json(history, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
  });
}
