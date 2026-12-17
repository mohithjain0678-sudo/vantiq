export type ParsedHolding = {
  symbol: string | null;
  name: string | null;
  quantity: number;
  price: number;
};

export type ParseResult = {
  holdings: ParsedHolding[];
  skipped: number;
  truncated: boolean;
  error?: string;
};

export const MAX_IMPORT_ROWS = 100;

function countChar(text: string, ch: string): number {
  return text.split(ch).length - 1;
}

export function parseDelimited(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const sample = text.split(/\r?\n/).slice(0, 8).join("\n");
  const delimiter = sample.includes("\t") ? "\t" : countChar(sample, ";") > countChar(sample, ",") ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const endRow = () => {
    row.push(field);
    field = "";
    if (row.some((c) => c.trim() !== "")) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) endRow();

  return rows;
}

function normalise(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const SYMBOL_HEADER = /^(symbol|instrument|ticker|trading symbol|tradingsymbol|scrip|scrip code)$/;
const NAME_HEADER = /^(stock name|company name|company|security name|security|name|stock|scrip name)$/;
const QTY_HEADER = /^(qty|quantity)\b/;
const PRICE_HEADERS: RegExp[] = [
  /\b(avg|average)\b.*\b(cost|price|rate|buy)\b/,
  /^(buy|buying|purchase)\s*(price|rate|avg|average)/,
  /^cost price$/,
  /^avg$/,
];

function findColumns(header: string[]) {
  const cells = header.map(normalise);
  const symbol = cells.findIndex((c) => SYMBOL_HEADER.test(c));
  const name = cells.findIndex((c) => NAME_HEADER.test(c));
  const qty = cells.findIndex((c) => QTY_HEADER.test(c));
  const price = cells.findIndex((c) => PRICE_HEADERS.some((re) => re.test(c)));
  return { symbol, name, qty, price };
}

function toNumber(value: string | undefined): number {
  if (!value) return NaN;
  return Number(value.replace(/rs\.?|₹|,|\s/gi, ""));
}

const TICKER_SHAPE = /^[A-Z0-9&-]{1,20}$/;

function cleanSymbol(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/, "")
    .replace(/-(EQ|BE|BL|BZ|SM|ST|IL)$/, "");
}

export function parseHoldings(text: string): ParseResult {
  const rows = parseDelimited(text);

  let headerIndex = -1;
  let columns = { symbol: -1, name: -1, qty: -1, price: -1 };
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const found = findColumns(rows[i]);
    if (found.qty >= 0 && found.price >= 0 && (found.symbol >= 0 || found.name >= 0)) {
      headerIndex = i;
      columns = found;
      break;
    }
  }

  if (headerIndex < 0) {
    return {
      holdings: [],
      skipped: 0,
      truncated: false,
      error: "Couldn't find the columns. We look for Symbol or Name, Quantity, and Average price.",
    };
  }

  const holdings: ParsedHolding[] = [];
  let skipped = 0;
  let truncated = false;

  for (const row of rows.slice(headerIndex + 1)) {
    const symbolCell = columns.symbol >= 0 ? (row[columns.symbol] ?? "").trim() : "";
    const nameCell = columns.name >= 0 ? (row[columns.name] ?? "").trim() : "";
    const idCell = symbolCell || nameCell;
    const quantity = toNumber(row[columns.qty]);
    const price = toNumber(row[columns.price]);

    if (!idCell || /^total/i.test(idCell) || !(quantity > 0) || !(price > 0)) {
      skipped++;
      continue;
    }

    if (holdings.length >= MAX_IMPORT_ROWS) {
      truncated = true;
      break;
    }

    const asSymbol = cleanSymbol(idCell);
    if (symbolCell || TICKER_SHAPE.test(idCell.trim())) {
      holdings.push({ symbol: TICKER_SHAPE.test(asSymbol) ? asSymbol : null, name: nameCell || idCell, quantity, price });
    } else {
      holdings.push({ symbol: null, name: idCell, quantity, price });
    }
  }

  if (holdings.length === 0) {
    return { holdings, skipped, truncated, error: "No valid rows found. Check that quantity and price are numbers above 0." };
  }

  return { holdings, skipped, truncated };
}
