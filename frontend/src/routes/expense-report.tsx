import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { api } from "../lib/api";
import { PageHeader } from "../components/app-shell";
import { TableSkeleton } from "../components/skeleton";
import { monthName, thisMonth } from "./expenses";

type Month = { month: string; marketing: Record<string, number>; office: Record<string, number>; budget: { marketing: number | null; office?: number | null } };
type Row = (string | number | null)[];
type Block = { title: string; head: string[]; rows: Row[] };

const add = (values: number[]) => values.reduce((t, n) => t + n, 0);
const total = (r: Record<string, number>) => add(Object.values(r));
const show = (v: string | number | null) => (v === null ? "—" : typeof v === "number" ? `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : v);

/** Budget against actual counts only the months that have a budget, so savings are never overstated or understated. */
function against(months: Month[], kind: "marketing" | "office") {
  const set = months.filter((m) => m.budget[kind] != null);
  if (!set.length) return null;
  const budget = add(set.map((m) => m.budget[kind]!));
  const actual = add(set.map((m) => total(m[kind])));
  return { count: set.length, budget, actual, saved: budget - actual };
}

function build(months: Month[]): Block[] {
  const spentM = add(months.map((m) => total(m.marketing)));
  const spentO = add(months.map((m) => total(m.office)));
  const rows = (["marketing", "office"] as const).map((k) => ({ name: k === "marketing" ? "Marketing" : "Office", spent: k === "marketing" ? spentM : spentO, b: against(months, k) }));
  const budgeted = rows.filter((r) => r.b);
  const summary: Row[] = rows.map((r) => [r.name, r.spent, r.b?.budget ?? null, r.b?.actual ?? null, r.b?.saved ?? null, r.b ? `${r.b.count} of 12` : "No budget set"]);
  summary.push(["Total", spentM + spentO, budgeted.length ? add(budgeted.map((r) => r.b!.budget)) : null, budgeted.length ? add(budgeted.map((r) => r.b!.actual)) : null, budgeted.length ? add(budgeted.map((r) => r.b!.saved)) : null, ""]);

  const byHead = (kind: "marketing" | "office", title: string): Block => {
    const names = [...new Set(months.flatMap((m) => Object.keys(m[kind])))];
    const body: Row[] = names.map((n) => [n, ...months.map((m) => m[kind][n] ?? 0), add(months.map((m) => m[kind][n] ?? 0))]);
    body.push(["Total", ...months.map((m) => total(m[kind])), add(months.map((m) => total(m[kind])))]);
    return { title, head: ["Expense head", ...months.map((m) => monthName(m.month)), "Year"], rows: body };
  };

  const monthly: Row[] = months.map((m) => {
    const mk = total(m.marketing);
    const of = total(m.office);
    const set = [m.budget.marketing, m.budget.office].some((b) => b != null);
    const budget = set ? (m.budget.marketing ?? 0) + (m.budget.office ?? 0) : null;
    const actual = (m.budget.marketing != null ? mk : 0) + (m.budget.office != null ? of : 0);
    return [monthName(m.month), mk, of, mk + of, budget, budget === null ? null : budget - actual];
  });

  return [
    { title: "Year summary", head: ["", "Total spent", "Budget", "Spent in budgeted months", "Saved", "Months with a budget"], rows: summary },
    { title: "Month by month", head: ["Month", "Marketing", "Office", "Total", "Budget", "Saved"], rows: monthly },
    byHead("marketing", "Marketing expenses by head"),
    byHead("office", "Office expenses by head"),
  ];
}

function download(blocks: Block[], name: string) {
  // A leading = + - @ would be run as a formula by Excel; negative numbers are left as numbers.
  const cell = (v: string | number | null) => `"${(typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : String(v ?? "")).replace(/"/g, '""')}"`;
  const lines = blocks.flatMap((b) => [[b.title], b.head, ...b.rows, []]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\n")], { type: "text/csv" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Marketing and office spending for a financial year (April to March). Super Admin only. */
export function ExpenseReportPage() {
  const [now] = useState(thisMonth());
  const current = Number(now.slice(0, 4)) - (Number(now.slice(5)) < 4 ? 1 : 0);
  const [fy, setFy] = useState(current);
  const q = useQuery({ queryKey: ["expense-report", fy], queryFn: () => api<Month[]>(`/expenses/report?fy=${fy}`) });
  const blocks = q.data ? build(q.data) : null;
  const label = (y: number) => `FY ${y}-${String(y + 1).slice(2)}`;
  return (
    <>
      <PageHeader
        title="Yearly expense report"
        subtitle={fy < current ? `${label(fy)}, April to March` : `${label(fy)}, April to March. Year still running.`}
        actions={
          <div className="flex items-center gap-2">
            <select value={fy} onChange={(e) => setFy(Number(e.target.value))} aria-label="Financial year" className="field w-auto">
              {[0, 1, 2, 3, 4].map((i) => <option key={i} value={current - i}>{label(current - i)}</option>)}
            </select>
            {blocks && <button className="btn-ghost" onClick={() => download(blocks, `expense-report-${label(fy).replace(" ", "-")}.csv`)}><Download className="h-4 w-4" /> Download</button>}
          </div>
        }
      />
      <div className="space-y-4 px-4 py-4 lg:px-6">
        {q.isError ? <p className="py-12 text-center text-sm text-red-600">{(q.error as Error).message}</p> : !blocks ? <TableSkeleton /> : blocks.map((b) => (
          <section key={b.title} className="card p-4">
            <h2 className="mb-3 text-sm font-bold text-navy">{b.title}</h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="bg-bg-light/60">{b.head.map((h, i) => <th key={i} className="border border-line px-2 py-2 text-left font-bold whitespace-nowrap text-navy">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {b.rows.map((r, i) => (
                    <tr key={i} className={r[0] === "Total" ? "bg-bg-light font-bold text-navy" : ""}>
                      {r.map((v, j) => <td key={j} className={`border border-line px-2 py-1.5 whitespace-nowrap ${typeof v === "number" && v < 0 ? "text-red-600" : ""}`}>{show(v)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
