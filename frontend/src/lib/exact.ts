/** Rupees with the paise shown when there are any, so ₹0.37 still pending is not read as nothing. */
export function exact(value: number | string) {
  const n = Math.round(Number(value) * 100) / 100;
  return `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}
