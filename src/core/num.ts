import Decimal from "break_infinity.js";

export { Decimal };

export const D = (v: Decimal | number | string): Decimal => new Decimal(v);

export type Notation = "short" | "scientific";

const SUFFIXES = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];

function small(n: number): string {
  if (n === 0) return "0";
  if (n < 10) return n.toFixed(2).replace(/\.?0+$/, "");
  if (n < 100) return n.toFixed(1).replace(/\.0$/, "");
  return Math.floor(n).toString();
}

function three(n: number): string {
  if (n < 10) return n.toFixed(2);
  if (n < 100) return n.toFixed(1);
  return n.toFixed(0);
}

/** Formats any magnitude: 12.3, 1.23K, 4.56M ... then 1.23e45. */
export function formatNumber(value: Decimal | number, notation: Notation = "short"): string {
  const d = value instanceof Decimal ? value : new Decimal(value);
  if (d.lt(0)) return "-" + formatNumber(d.neg(), notation);
  if (d.lt(1000)) return small(d.toNumber());

  let exp = d.exponent;
  let mant = d.mantissa;
  const tier = Math.floor(exp / 3);
  if (notation === "short" && tier < SUFFIXES.length) {
    let scaled = mant * 10 ** (exp - tier * 3);
    // Rounding can push 999.96 up to 1000; bump the tier instead of printing "1000K".
    if (Number(three(scaled)) >= 1000 && tier + 1 < SUFFIXES.length) {
      scaled /= 1000;
      return three(scaled) + SUFFIXES[tier + 1];
    }
    return three(scaled) + SUFFIXES[tier];
  }
  if (Number(mant.toFixed(2)) >= 10) {
    mant /= 10;
    exp += 1;
  }
  return `${mant.toFixed(2)}e${exp}`;
}

/** Formats a duration in seconds as "42s", "3m 05s" or "2h 14m". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, "0")}m`;
}

export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
