import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveAccess, type Profile } from "@/lib/plans";
import {
  askGroq,
  DECLINE_TEXT,
  isAdviceRequest,
  looksLikeAdvice,
  MAX_QUESTION_LENGTH,
  sanitizeHistory,
} from "@/lib/ask";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "auth" }, { status: 401, headers: NO_STORE });
  }

  let body: { question?: unknown; history?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  }

  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 2 || question.length > MAX_QUESTION_LENGTH) {
    return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  }

  if (isAdviceRequest(question)) {
    return NextResponse.json({ answer: DECLINE_TEXT, declined: true }, { headers: NO_STORE });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan, trial_ends_at")
    .eq("user_id", user.id)
    .maybeSingle();
  const limit = resolveAccess((profile as Profile) ?? null).limits.askPerDay;

  const { data: used, error: usageError } = await supabase.rpc("ask_usage_bump");
  if (usageError || typeof used !== "number") {
    return NextResponse.json({ error: "setup" }, { status: 503, headers: NO_STORE });
  }
  if (used > limit) {
    return NextResponse.json({ error: "limit", limit }, { status: 429, headers: NO_STORE });
  }

  const answer = await askGroq(question, sanitizeHistory(body.history));
  if (!answer) {
    return NextResponse.json({ error: "unavailable" }, { status: 502, headers: NO_STORE });
  }

  if (looksLikeAdvice(answer)) {
    return NextResponse.json(
      { answer: DECLINE_TEXT, declined: true, remaining: Math.max(0, limit - used), limit },
      { headers: NO_STORE }
    );
  }

  return NextResponse.json({ answer, remaining: Math.max(0, limit - used), limit }, { headers: NO_STORE });
}
