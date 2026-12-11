import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import StockDetail from "@/components/StockDetail";

const SYMBOL_PATTERN = /^[A-Z0-9&-]{1,20}$/;

export default async function StockPage({ params }: { params: Promise<{ symbol: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { symbol: raw } = await params;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    notFound();
  }
  const symbol = decoded.toUpperCase();
  if (!SYMBOL_PATTERN.test(symbol)) {
    notFound();
  }

  return <StockDetail symbol={symbol} yahooSymbol={`${symbol}.NS`} userEmail={user.email ?? ""} />;
}
