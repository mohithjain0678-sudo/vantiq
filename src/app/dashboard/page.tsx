import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import DashboardClient from "./DashboardClient";
import { resolveAccess, type Profile } from "@/lib/plans";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: transactions } = await supabase
    .from("transactions")
    .select("*")
    .order("occurred_at", { ascending: false });

  const { data: budgets } = await supabase
    .from("budgets")
    .select("*")
    .order("category", { ascending: true });

  const { data: holdings } = await supabase
    .from("holdings")
    .select("*")
    .order("created_at", { ascending: false });

  const { data: watchlist } = await supabase
    .from("watchlist")
    .select("*")
    .order("created_at", { ascending: false });

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan, trial_ends_at")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: goal } = await supabase
    .from("savings_goals")
    .select("monthly_target")
    .eq("user_id", user.id)
    .maybeSingle();

  const access = resolveAccess((profile as Profile) ?? null);

  return (
    <DashboardClient
      initialTransactions={transactions ?? []}
      initialBudgets={budgets ?? []}
      initialHoldings={holdings ?? []}
      initialWatchlist={watchlist ?? []}
      access={access}
      initialSavingsTarget={goal ? Number(goal.monthly_target) : null}
      userEmail={user.email ?? ""}
    />
  );
}
