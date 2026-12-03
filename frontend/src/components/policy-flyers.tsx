import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { rankFlyers, type FlyerRow } from "../lib/policy-flyers";
import { OfferOriginal } from "./offer-original";

type Original = { id: string; fileName: string | null; mimeType: string | null; hasFile: boolean; rawText: string | null; text: string | null; images: string[] };

/** The flyers and messages held for one lender. */
export const useLenderFlyers = (lenderId: string) =>
  useQuery({ queryKey: ["lender-offers", { lenderId }], queryFn: () => api<FlyerRow[]>(`/lender-offers?lenderId=${lenderId}`), enabled: Boolean(lenderId) });

/** The flyer or message itself, kept beside the policy form so figures can be checked while they are typed. */
export function PolicyFlyers({ rows, product, source }: { rows: FlyerRow[]; product: string | null; source: string | null }) {
  const [picked, setPicked] = useState<string | null>(null);
  const ranked = rankFlyers(rows, product, source);
  const id = ranked.some((r) => r.id === picked) ? picked! : ranked[0]!.id;
  const original = useQuery({ queryKey: ["lender-offer-original", id], queryFn: () => api<Original>(`/lender-offers/${id}/original`) });

  return (
    <div className="grid gap-2">
      <label className="text-[13px] font-semibold text-navy">
        Flyer or message ({ranked.length})
        <select className="field mt-1.5 font-normal" value={id} onChange={(e) => setPicked(e.target.value)}>
          {ranked.map((r) => (
            <option key={r.id} value={r.id}>
              {`${product && r.products.includes(product) ? "★ " : ""}${r.fileName ?? "Pasted message"} · ${formatDate(r.createdAt)}`}
            </option>
          ))}
        </select>
        {product && ranked.some((r) => r.products.includes(product)) && <span className="mt-0.5 block text-[11px] font-normal text-muted">★ speaks about {product}</span>}
      </label>
      {original.isError ? (
        <p className="rounded-lg bg-red-50 px-3 py-6 text-center text-[13px] text-red-700">{(original.error as Error).message}</p>
      ) : !original.data ? (
        <div className="grid place-items-center rounded-lg bg-bg-light py-16"><Loader2 className="h-5 w-5 animate-spin text-navy" /></div>
      ) : (
        <OfferOriginal key={original.data.id} {...original.data} tall />
      )}
    </div>
  );
}
