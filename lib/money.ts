// Money is stored as integer minor units (e.g. pesewas). These helpers convert and format.

/** Parses user input like "1,250.50" into minor units (125050). Returns null if invalid. */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? Math.round(input * 100) : null;
  const cleaned = input.replace(/[\s,]/g, "").replace(/^[A-Za-z₵$€£]+/, "");
  if (cleaned === "") return null;
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.replace("-", "").split(".");
  const value = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return cleaned.startsWith("-") ? -value : value;
}

export function toMajor(minor: number): number {
  return minor / 100;
}

/** "1250.50" for form inputs. */
export function toInput(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return "";
  return (minor / 100).toFixed(2).replace(/\.00$/, "");
}

const SYMBOLS: Record<string, string> = { GHS: "GH₵", USD: "$", EUR: "€", GBP: "£", NGN: "₦", KES: "KSh", ZAR: "R" };

export function formatMoney(minor: number | null | undefined, currency = "GHS"): string {
  const v = (minor ?? 0) / 100;
  const sign = v < 0 ? "-" : "";
  const body = Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sym = SYMBOLS[currency] ?? currency + " ";
  return `${sign}${sym}${body}`;
}

/** Plain text version for PDFs where special glyphs may not exist in the font. */
export function formatMoneyPlain(minor: number | null | undefined, currency = "GHS"): string {
  const v = (minor ?? 0) / 100;
  const sign = v < 0 ? "-" : "";
  const body = Math.abs(v).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}${currency} ${body}`;
}
