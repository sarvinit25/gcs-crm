import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { tokenStore } from "../lib/api";

/**
 * The original flyer, shown beside what was read from it, so every figure can be checked against the real thing.
 * Pictures and PDFs show right here; a pasted message shows as text; Word and Excel files cannot be drawn in a browser,
 * so they offer a download instead.
 */
export function OfferOriginal({ id, fileName, mimeType, hasFile, rawText, text, images = [], tall = false }: { id: string; fileName: string | null; mimeType: string | null; hasFile: boolean; rawText: string | null; text?: string | null; images?: string[]; tall?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const showable = hasFile && (mimeType?.startsWith("image/") || mimeType === "application/pdf");

  // beside a long form the original takes the height of the window
  const maxHeight = tall ? "max-h-[calc(90vh-13rem)]" : "max-h-[68vh]";
  const height = tall ? "h-[calc(90vh-13rem)]" : "h-[68vh]";

  useEffect(() => {
    setUrl(null);
    setError(null);
    setZoomed(false);
    if (!hasFile) return;
    let made: string | null = null;
    let cancelled = false;
    fetch(`/crm/api/lender-offers/${id}/file/content`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } })
      .then(async (res) => {
        if (!res.ok) throw new Error("The original could not be opened");
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, hasFile]);

  const frame = "overflow-auto rounded-lg border border-line bg-bg-light";
  if (rawText && !hasFile) {
    return (
      <div className={frame}>
        <p className="border-b border-line bg-white px-3 py-2 text-[12px] font-bold text-navy">The pasted message</p>
        <pre className={`${maxHeight} overflow-auto p-3 text-[12px] leading-relaxed whitespace-pre-wrap text-ink`}>{rawText}</pre>
      </div>
    );
  }
  if (!hasFile) return <p className="rounded-lg bg-bg-light px-3 py-6 text-center text-[13px] text-muted">The original was not kept for this reading.</p>;
  if (error) return <p className="rounded-lg bg-red-50 px-3 py-6 text-center text-[13px] text-red-700">{error}</p>;
  if (!url) return <div className="grid place-items-center rounded-lg bg-bg-light py-16"><Loader2 className="h-5 w-5 animate-spin text-navy" /></div>;

  return (
    <div className={frame}>
      <div className="flex items-center justify-between gap-2 border-b border-line bg-white px-3 py-2">
        <p className="min-w-0 truncate text-[12px] font-bold text-navy">{fileName ?? "The original"}</p>
        <a href={url} download={fileName ?? "flyer"} className="btn-ghost shrink-0 !py-1 text-[12px]"><Download size={13} /> Download</a>
      </div>
      {showable && mimeType === "application/pdf" ? (
        <iframe title="The original PDF" src={url} className={`${height} w-full bg-white`} />
      ) : showable ? (
        <div className={`${maxHeight} overflow-auto bg-white`}>
          <img src={url} alt="The original flyer" title={zoomed ? "Click to fit" : "Click to enlarge"} onClick={() => setZoomed((z) => !z)} className={`mx-auto block h-auto ${zoomed ? "max-w-none cursor-zoom-out" : "max-w-full cursor-zoom-in"}`} />
        </div>
      ) : text || images.length ? (
        <div className={`${maxHeight} overflow-auto bg-white`}>
          <p className="border-b border-line px-3 py-1.5 text-[11px] text-muted">The words of the file. Download it to see the original layout.</p>
          {images.map((src, i) => <img key={i} src={src} alt={`Picture ${i + 1} in the file`} className="mx-auto block h-auto max-w-full" />)}
          {text && <pre className="p-3 text-[12px] leading-relaxed whitespace-pre-wrap text-ink">{text}</pre>}
        </div>
      ) : (
        <div className="grid place-items-center gap-2 px-4 py-14 text-center text-[13px] text-muted">
          <FileText className="h-8 w-8 text-muted" />
          <p>Word and Excel files cannot be shown in the browser. Download it to compare.</p>
        </div>
      )}
    </div>
  );
}
