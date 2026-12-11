export type Tone = "positive" | "negative" | "neutral";

const POSITIVE = new Set([
  "surge", "surges", "surged", "jump", "jumps", "jumped", "rally", "rallies", "rallied",
  "gain", "gains", "gained", "rise", "rises", "rose", "climb", "climbs", "climbed",
  "soar", "soars", "soared", "rebound", "rebounds", "rebounded", "beat", "beats",
  "upgrade", "upgrades", "upgraded", "growth", "strong", "stronger", "boost", "boosts",
  "profit", "profits", "recover", "recovers", "recovery", "improve", "improves", "improved",
  "record", "expands", "expansion", "outperforms",
]);

const NEGATIVE = new Set([
  "fall", "falls", "fell", "drop", "drops", "dropped", "slump", "slumps", "plunge", "plunges",
  "plunged", "tumble", "tumbles", "tumbled", "crash", "crashes", "crashed", "dive", "dives",
  "dived", "decline", "declines", "declined", "loss", "losses", "miss", "misses", "missed",
  "downgrade", "downgrades", "downgraded", "weak", "weaker", "weakens", "slide", "slides",
  "slid", "selloff", "sinks", "sank", "slips", "slipped", "worry", "worries", "fear", "fears",
  "concern", "concerns", "tension", "tensions", "crisis", "default", "fraud", "probe",
  "penalty", "layoffs", "shrinks", "shrank", "cuts",
]);

const NEUTRALISED_PHRASES = [/profit[\s-]booking/g, /record date/g, /cuts? (in )?(repo|rate|rates)/g];

const TRACKED: { symbol: string; patterns: RegExp[] }[] = [
  { symbol: "RELIANCE", patterns: [/\breliance\b/] },
  { symbol: "TCS", patterns: [/\btcs\b/, /\btata consultancy\b/] },
  { symbol: "HDFCBANK", patterns: [/\bhdfc bank\b/] },
  { symbol: "INFY", patterns: [/\binfosys\b/, /\binfy\b/] },
  { symbol: "ICICIBANK", patterns: [/\bicici bank\b/] },
  { symbol: "BAJFINANCE", patterns: [/\bbajaj finance\b/, /\bbajfinance\b/] },
  { symbol: "ITC", patterns: [/\bitc\b/] },
  { symbol: "SBIN", patterns: [/\bstate bank of india\b/, /\bsbin\b/, /\bsbi\b/] },
];

export function analyzeHeadline(title: string): { tone: Tone; stocks: string[] } {
  let lower = title.toLowerCase();
  const stocks = TRACKED.filter((t) => t.patterns.some((re) => re.test(lower))).map((t) => t.symbol);

  for (const re of NEUTRALISED_PHRASES) lower = lower.replace(re, " ");

  let score = 0;
  for (const word of lower.split(/[^a-z]+/)) {
    if (POSITIVE.has(word)) score += 1;
    else if (NEGATIVE.has(word)) score -= 1;
  }

  return { tone: score > 0 ? "positive" : score < 0 ? "negative" : "neutral", stocks };
}
