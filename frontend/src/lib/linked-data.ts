import type { QueryClient } from "@tanstack/react-query";

/**
 * Staff, teams, sourcing partners, loan types and document types show up in each other and in leads, files and the
 * dropdowns on every page. After a change to any of them, everything that reads them is fetched again, so a new
 * partner, a renamed loan type or a person who has left is the same everywhere without a reload.
 */
const LINKED = [
  "team",
  "team-assignable",
  "teams",
  "partners",
  "partners-assignable",
  "loan-types",
  "loan-products",
  "document-types",
  "checklist",
  "leads",
  "applications",
  "id-directory",
  "dashboard",
  "dashboard-overview",
] as const;

export function refreshLinked(queryClient: QueryClient) {
  for (const key of LINKED) void queryClient.invalidateQueries({ queryKey: [key] });
}
