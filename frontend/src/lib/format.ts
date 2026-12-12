import { formatDateIST, formatDateTimeFullIST } from "./date";

/** Indian digit grouping without Intl: 1234567 → "12,34,567". */
export function formatIndianNumber(n: number): string {
  const [int, frac] = Math.abs(n).toFixed(2).replace(/\.00$/, "").split(".");
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}${rest ? `${rest},` : ""}${last3}${frac ? `.${frac}` : ""}`;
}

const inr = (n: number) => `${n < 0 ? "-" : ""}₹${formatIndianNumber(Math.abs(Math.round(n)))}`;

export const formatAmount = (value: string | number | null | undefined) =>
  value == null || value === "" || Number.isNaN(Number(value)) ? "—" : inr(Number(value));

export const formatDate = (iso: string | null | undefined) => (iso ? formatDateIST(new Date(iso)) : "—");

export const formatDateTime = (iso: string | null | undefined) =>
  iso ? formatDateTimeFullIST(new Date(iso)) : "—";

export const isOverdue = (iso: string | null | undefined) =>
  Boolean(iso && new Date(iso).getTime() < Date.now());

/** "BANK_LOGIN" / "website-enquiry" → "Bank login" / "Website enquiry". */
export const humanize = (value: string | null | undefined) => {
  if (!value) return "—";
  const text = value.replace(/[-_]+/g, " ").trim();
  const spaced = /^[A-Z ]+$/.test(text) ? text.toLowerCase() : text;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** Kept under its old name: shows the full figure with Indian commas (₹52,00,000, ₹4,50,00,000), never "L" or "Cr". */
export const formatCompact = (value: string | number | null | undefined) => (value == null || value === "" || Number.isNaN(Number(value)) ? "—" : inr(Number(value)));

/** "commissionPercent" / "SourcingPartner" → "Commission percent" / "Sourcing partner". */
export const humanizeKey = (key: string) => {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** "HDFC Bank" → "HB", "Rohit Verma" → "RV": the letters shown in an avatar. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
