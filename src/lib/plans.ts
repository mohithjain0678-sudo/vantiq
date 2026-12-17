export type Plan = "free" | "pro" | "advanced";

export type Profile = { plan: Plan; trial_ends_at: string | null } | null;

export type Limits = {
  watchlist: number | null;
  budgets: boolean;
  fullBriefing: boolean;
  askPerDay: number;
};

export type Access = {
  plan: Plan;
  label: string;
  limits: Limits;
  trialDaysLeft: number | null;
  earlyAccess: boolean;
};

export const EARLY_ACCESS = process.env.NEXT_PUBLIC_EARLY_ACCESS !== "false";

export const FREE_BRIEFING_BULLETS = 2;

const RANK: Record<Plan, number> = { free: 0, pro: 1, advanced: 2 };

const LIMITS: Record<Plan, Limits> = {
  free: { watchlist: 5, budgets: false, fullBriefing: false, askPerDay: 3 },
  pro: { watchlist: 25, budgets: true, fullBriefing: true, askPerDay: 20 },
  advanced: { watchlist: null, budgets: true, fullBriefing: true, askPerDay: 50 },
};

const LABELS: Record<Plan, string> = {
  free: "Free plan",
  pro: "Pro plan",
  advanced: "Advanced plan",
};

export function resolveAccess(profile: Profile, now: number = Date.now()): Access {
  const base: Plan = profile && profile.plan in RANK ? profile.plan : "free";
  const trialEnds = profile?.trial_ends_at ? Date.parse(profile.trial_ends_at) : 0;
  const trialActive = Number.isFinite(trialEnds) && trialEnds > now;
  const trialDaysLeft = trialActive ? Math.ceil((trialEnds - now) / 86_400_000) : null;

  let plan: Plan = base;
  if (trialActive && RANK[plan] < RANK.pro) plan = "pro";
  if (EARLY_ACCESS) plan = "advanced";

  const label = EARLY_ACCESS
    ? "Early access"
    : base === "free" && trialActive
      ? `Pro trial · ${trialDaysLeft}d left`
      : LABELS[base];

  return { plan, label, limits: LIMITS[plan], trialDaysLeft: EARLY_ACCESS ? null : trialDaysLeft, earlyAccess: EARLY_ACCESS };
}
