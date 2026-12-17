"use client";

import { useRef, useState } from "react";

type Turn = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  "Why did the market move today?",
  "What does a P/E ratio mean?",
  "Explain how a mutual fund SIP works",
];

export default function AskVantiq({ dailyLimit }: { dailyLimit: number }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    const question = text.trim();
    if (question.length < 2 || loading) return;

    setError("");
    setLoading(true);
    const history = turns.slice(-6);
    setTurns((prev) => [...prev, { role: "user", content: question }]);
    setInput("");

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });
      const json = await res.json().catch(() => ({}));

      if (res.ok && typeof json.answer === "string") {
        setTurns((prev) => [...prev, { role: "assistant", content: json.answer }]);
        if (typeof json.remaining === "number") setRemaining(json.remaining);
      } else if (res.status === 429) {
        setRemaining(0);
        setError(`You've used today's ${json.limit ?? dailyLimit} questions. They reset at midnight IST.`);
      } else if (res.status === 401) {
        setError("Please log in again.");
      } else if (res.status === 503) {
        setError("Ask Vantiq isn't set up yet. Please try again later.");
      } else if (res.status === 400) {
        setError("Keep your question between 2 and 500 characters.");
      } else {
        setError("Couldn't get an answer right now. Please try again.");
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    }
  }

  return (
    <div className="border border-[color:var(--hairline)] rounded-sm p-6 mb-8">
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="font-display text-lg">Ask Vantiq</h2>
        <span className="text-xs text-[color:var(--slate)]">
          {remaining === null ? `${dailyLimit} questions a day` : `${remaining} of ${dailyLimit} left today`}
        </span>
      </div>

      {turns.length === 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => send(s)}
              disabled={loading}
              className="text-xs px-3 py-1.5 border border-[color:var(--hairline)] rounded-sm text-[color:var(--slate)] hover:text-[color:var(--paper)] hover:border-[color:var(--brass)] transition-colors disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {turns.length > 0 && (
        <div className="space-y-3 mb-4 max-h-96 overflow-y-auto pr-1">
          {turns.map((t, i) => (
            <div
              key={i}
              className={
                t.role === "user"
                  ? "text-sm text-[color:var(--brass)]"
                  : "text-sm whitespace-pre-line border-l-2 border-[color:var(--hairline)] pl-3"
              }
            >
              {t.content}
            </div>
          ))}
          {loading && <p className="text-xs text-[color:var(--slate)]">Thinking…</p>}
          <div ref={endRef} />
        </div>
      )}

      {error && <p className="text-xs text-[color:var(--loss)] mb-3">{error}</p>}

      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          maxLength={500}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send(input);
          }}
          placeholder="Ask about today's market or a finance term…"
          className="flex-1 bg-[color:var(--ink-raised)] border border-[color:var(--hairline)] rounded-sm px-3 py-2 text-sm focus:outline-none focus:border-[color:var(--brass)]"
        />
        <button
          onClick={() => send(input)}
          disabled={loading || input.trim().length < 2}
          className="px-4 py-2 text-sm bg-[color:var(--brass)] text-[color:var(--ink)] rounded-sm hover:bg-[color:var(--brass-dim)] transition-colors disabled:opacity-50"
        >
          Ask
        </button>
      </div>

      <p className="text-xs text-[color:var(--slate)] mt-4 pt-4 border-t border-[color:var(--hairline)]">
        AI-generated from public data and can make mistakes. Information only. Not investment advice.
      </p>
    </div>
  );
}
