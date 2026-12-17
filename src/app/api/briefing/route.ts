import { NextResponse } from "next/server";
import { getBriefing } from "@/lib/market/briefing";
import { createClient } from "@/lib/supabase/server";
import { FREE_BRIEFING_BULLETS, resolveAccess, type Profile } from "@/lib/plans";

export async function GET() {
  const { bullets, updatedAt, error, stale } = await getBriefing();

  let profile: Profile = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data } = await supabase
        .from("profiles")
        .select("plan, trial_ends_at")
        .eq("user_id", user.id)
        .maybeSingle();
      profile = (data as Profile) ?? null;
    }
  } catch {}

  const access = resolveAccess(profile);
  const preview = !access.limits.fullBriefing && bullets.length > FREE_BRIEFING_BULLETS;
  const shown = preview ? bullets.slice(0, FREE_BRIEFING_BULLETS) : bullets;

  return NextResponse.json(
    { bullets: shown, total: bullets.length, preview, updatedAt, stale: !!stale, error },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
