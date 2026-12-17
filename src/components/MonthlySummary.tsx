"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Tx = { type: string; amount: number | string; occurred_at: string };

function inr(n: number): string {
  return `${n < 0 ? "-" : ""}₹${Math.abs(Math.round(n)).toLocaleString("en-IN")}`;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function MonthlySummary({
  transactions,
  initialTarget,
}: {
  transactions: Tx[];
  initialTarget: number | null;
}) {
  const [target, setTarget] = useState(initialTarget);
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const stats = useMemo(() => {
    const now = new Date();
    const current = monthKey(now);
    const previous = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    const total = (key: string, type: string) =>
      transactions
        .filter((t) => t.type === type && t.occurred_at.startsWith(key))
        .reduce((sum, t) => sum + Number(t.amount), 0);

    const income = total(current, "income");
    const spent = total(current, "expense");
    const saved = income - spent;
    return {
      label: now.toLocaleDateString("en-IN", { month: "long", year: "numeric" }),
      income,
      spent,
      saved,
      rate: income > 0 ? (saved / income) * 100 : null,
      previousSpent: total(previous, "expense"),
    };
  }, [transactions]);

  const progress = target && target > 0 ? Math.min(1, Math.max(0, stats.saved / target)) : 0;
  const reached = target !== null && stats.saved >= target;
  const spentDiff = stats.spent - stats.previousSpent;

  async function saveTarget() {
    const value = Number(input);
    if (!Number.isFinite(value) || value <= 0 || value > 1_000_000_000) {
      setMessage("Enter an amount above 0.");
      return;
    }
    setSaving(true);
    setMessage("");
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      setMessage("Please log in again.");
      return;
    }
    const { error } = await supabase
      .from("savings_goals")
      .upsert({ user_id: user.id, monthly_target: value, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    setSaving(false);
    if (error) {
      setMessage("Could not save your goal. Please try again.");
      return;
    }
    setTarget(value);
    setEditing(false);
    setInput("");
  }

  async function removeTarget() {
    setSaving(true);
    setMessage("");
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSaving(false);
      setMessage("Please log in again.");
      return;
    }
    const { error } = await supabase.from("savings_goals").delete().eq("user_id", user.id);
    setSaving(false);
    if (error) {
      setMessage("Could not remove your goal. Please try again.");
      return;
    }
    setTarget(null);
    setEditing(false);
    setInput("");
  }

  return (
    <div className="border border-[color:var(--hairline)] rounded-sm p-6 mb-8">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="font-display text-lg">This month</h2>
        <span className="text-xs text-[color:var(--slate)]">{stats.label}</span>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
        <div>
          <p className="text-xs text-[color:var(--slate)] mb-1">Income</p>
          <p className="font-display text-xl">{inr(stats.income)}</p>
        </div>
        <div>
          <p className="text-xs text-[color:var(--slate)] mb-1">Spent</p>
          <p className="font-display text-xl">{inr(stats.spent)}</p>
        </div>
        <div>
          <p className="text-xs text-[color:var(--slate)] mb-1">Saved</p>
          <p className={`font-display text-xl ${stats.saved < 0 ? "text-[color:var(--loss)]" : "text-[color:var(--gain)]"}`}>
            {inr(stats.saved)}
          </p>
        </div>
        <div>
          <p className="text-xs text-[color:var(--slate)] mb-1">Savings rate</p>
          <p className="font-display text-xl">{stats.rate === null ? "—" : `${stats.rate.toFixed(0)}%`}</p>
        </div>
      </div>

      {stats.previousSpent > 0 && (
        <p className="text-xs text-[color:var(--slate)] mb-4">
          {spentDiff === 0
            ? "Spending is the same as last month."
            : `You've spent ${inr(Math.abs(spentDiff))} ${spentDiff > 0 ? "more" : "less"} than last month.`}
        </p>
      )}

      <div className="pt-4 border-t border-[color:var(--hairline)]">
        <div className="flex items-baseline justify-between mb-2">
          <p className="text-sm">Monthly savings goal</p>
          {!editing && (
            <button
              onClick={() => {
                setEditing(true);
                setInput(target ? String(target) : "");
                setMessage("");
              }}
              className="text-xs text-[color:var(--brass)] hover:underline"
            >
              {target ? "Edit goal" : "Set a goal"}
            </button>
          )}
        </div>

        {editing && (
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <input
              type="number"
              min="1"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveTarget();
              }}
              placeholder="Target (₹ per month)"
              className="bg-[color:var(--ink-raised)] border border-[color:var(--hairline)] rounded-sm px-3 py-1.5 text-sm w-48 focus:outline-none focus:border-[color:var(--brass)]"
            />
            <button
              onClick={saveTarget}
              disabled={saving}
              className="px-3 py-1.5 text-xs bg-[color:var(--brass)] text-[color:var(--ink)] rounded-sm hover:bg-[color:var(--brass-dim)] transition-colors disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
            {target !== null && (
              <button
                onClick={removeTarget}
                disabled={saving}
                className="text-xs text-[color:var(--slate)] hover:text-[color:var(--loss)] transition-colors disabled:opacity-50"
              >
                Remove
              </button>
            )}
            <button
              onClick={() => {
                setEditing(false);
                setMessage("");
              }}
              className="text-xs text-[color:var(--slate)] hover:text-[color:var(--paper)] transition-colors"
            >
              Cancel
            </button>
          </div>
        )}

        {message && <p className="text-xs text-[color:var(--loss)] mb-2">{message}</p>}

        {target !== null ? (
          <>
            <div className="h-2 bg-[color:var(--ink-raised)] rounded-sm overflow-hidden">
              <div
                className={`h-full transition-all ${reached ? "bg-[color:var(--gain)]" : "bg-[color:var(--brass)]"}`}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <p className="text-xs text-[color:var(--slate)] mt-2">
              {reached
                ? `Goal reached: ${inr(stats.saved)} saved of ${inr(target)}.`
                : `${inr(Math.max(0, stats.saved))} of ${inr(target)} saved · ${inr(target - Math.max(0, stats.saved))} to go.`}
            </p>
          </>
        ) : (
          !editing && (
            <p className="text-xs text-[color:var(--slate)]">
              Set how much you want to save each month and track your progress here.
            </p>
          )
        )}
      </div>

      <p className="text-xs text-[color:var(--slate)] mt-4">Based on the transactions you&apos;ve added.</p>
    </div>
  );
}
