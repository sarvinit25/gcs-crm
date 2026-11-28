// A date typed by hand, the way people in India write it: day first. "25/11/1969", "25-11-69", "25.11.1969", "25111969",
// "25 Nov 1969" and "1969-11-25" are all the same day.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** The day as "YYYY-MM-DD", or null while it is not a whole, real date. A two-digit year is the most recent such year. */
export function parseTypedDate(text: string, thisYear = new Date().getFullYear()): string | null {
  const t = text.trim().toLowerCase();
  let d: number, m: number, y: number;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/.exec(t))) [y, m, d] = [+x[1]!, +x[2]!, +x[3]!];
  else if ((x = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(t))) [d, m, y] = [+x[1]!, +x[2]!, +x[3]!];
  else if ((x = /^(\d{2})(\d{2})(\d{4})$/.exec(t))) [d, m, y] = [+x[1]!, +x[2]!, +x[3]!];
  else if ((x = /^(\d{1,2})[-/. ]*([a-z]{3,9})[-/., ]*(\d{2}|\d{4})$/.exec(t))) [d, m, y] = [+x[1]!, MONTHS.indexOf(x[2]!.slice(0, 3)) + 1, +x[3]!];
  else return null;
  if (y < 100) y += 2000 + y > thisYear + 10 ? 1900 : 2000;
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
