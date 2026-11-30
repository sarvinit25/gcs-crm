// A photo or screenshot of a document, turned into a one-page PDF that is small and still clearly readable: the phone's
// rotation is applied, the longest side is held to 2000 px (about 200 dpi on A4) and location details are dropped.

/** The PDF, or null when the picture cannot be read, in which case it is kept as it came. */
export async function imageToPdf(buffer: Buffer): Promise<Buffer | null> {
  try {
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .toColourspace("srgb")
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    // The page takes the picture's own shape, with its longer side as long as an A4 sheet's.
    const scale = 842 / Math.max(info.width, info.height);
    const [w, h] = [Math.round(info.width * scale), Math.round(info.height * scale)];
    const stream = (head: string, body: Buffer) => Buffer.concat([Buffer.from(`<< ${head} /Length ${body.length} >>\nstream\n`), body, Buffer.from("\nendstream")]);
    const objects = [
      Buffer.from("<< /Type /Catalog /Pages 2 0 R >>"),
      Buffer.from("<< /Type /Pages /Count 1 /Kids [3 0 R] >>"),
      Buffer.from(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`),
      stream(`/Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, data),
      stream("", Buffer.from(`q ${w} 0 0 ${h} 0 0 cm /I Do Q`)),
    ];
    const chunks: Buffer[] = [Buffer.from("%PDF-1.5\n")];
    let at = chunks[0]!.length;
    const offsets = objects.map((o, i) => {
      const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]);
      chunks.push(chunk);
      const start = at;
      at += chunk.length;
      return start;
    });
    chunks.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`));
    return Buffer.concat(chunks);
  } catch {
    return null;
  }
}
