/** Follow-up dates are days in India, whatever the server's own clock says. */
export const dayStart = (day: string) => new Date(`${day}T00:00:00+05:30`);
export const dayOf = (at: Date) => new Date(at.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** One condition per chosen day ("2026-12-12,2026-12-15"); a lead due on any of them matches. */
export function onDays(list: string) {
  return list.split(",").map((d) => {
    const from = dayStart(d);
    return { nextFollowUpAt: { gte: from, lt: new Date(from.getTime() + 86_400_000) } };
  });
}

/** The first moment of a month ("2026-12") and of the one after it. */
export function monthSpan(month: string) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { gte: dayStart(`${month}-01`), lt: dayStart(`${next}-01`) };
}
