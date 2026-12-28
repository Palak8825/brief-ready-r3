/** "50000", "30k", "80,000-90,000", "1.5 lakh", "30 hazaar": the lowest and highest amount the words name, or null. */
export interface AmountRange {
  low: number;
  high: number;
}

const UNIT: [RegExp, number][] = [
  [/^(?:k|thousand|hazaa?r)$/i, 1_000],
  [/^(?:l|lakhs?|lacs?)$/i, 100_000],
  [/^(?:cr|crores?)$/i, 10_000_000],
];
const AMOUNT = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazaa?r|lakhs?|lacs?|l|crores?|cr)?\b/gi;

export function amountRange(text: string): AmountRange | null {
  const found = [...text.matchAll(AMOUNT)].map((m) => ({ n: Number(m[1].replace(/,/g, "")), unit: m[2] }));
  // "40-50k": the unit after the last number counts for the ones before it.
  const amounts = found.map(({ n, unit }, i) => {
    const word = unit ?? (n < 1000 ? found.slice(i + 1).find((x) => x.unit)?.unit : undefined);
    return n * (UNIT.find(([re]) => word && re.test(word))?.[1] ?? 1);
  });
  return amounts.length ? { low: Math.min(...amounts), high: Math.max(...amounts) } : null;
}

/** The same amount, or the same range, in both: "30k" and "₹30,000". */
export function sameAmount(a: string, b: string): boolean {
  const [x, y] = [amountRange(a), amountRange(b)];
  return !!x && !!y && x.low === y.low && x.high === y.high;
}

/** Two budgets that can't both be true: no amount fits both ("20k" and "30k"; not "40-50k" and "50k at most"). */
export function budgetsDiffer(a: string, b: string): boolean {
  const [x, y] = [amountRange(a), amountRange(b)];
  return !!x && !!y && (x.high < y.low || y.high < x.low);
}
