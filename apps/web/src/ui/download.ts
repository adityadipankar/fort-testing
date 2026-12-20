import { CSV_MIME, DXF_MIME, HTML_MIME, SVG_MIME, VSDX_MIME, XLSX_MIME, XML_MIME, toCsv, toXlsx, type SheetTable } from "@signal/report";
import { palette } from "@signal/tokens";

/** A file name safe on every OS: "CR-402 Option A Cables.csv". */
export function fileName(parts: (string | undefined | null)[], ext: string): string {
  return `${parts.filter(Boolean).join(" ")}.${ext}`.replace(/[\\/:*?"<>|]/g, "-");
}

/** Save bytes or text as a download. */
export function downloadFile(name: string, data: BlobPart, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  // Attached, so every browser keeps the file name.
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Download a table as CSV. */
export function downloadCsv(name: string, table: SheetTable) {
  downloadFile(name, toCsv(table), CSV_MIME);
}

/** Download one or more tables as an Excel workbook, one sheet each. */
export function downloadXlsx(name: string, tables: SheetTable | SheetTable[]) {
  downloadFile(name, toXlsx(tables) as Uint8Array<ArrayBuffer>, XLSX_MIME);
}

/**
 * Open the browser's print dialog for an HTML document (Save as PDF), without
 * leaving the page: it is printed from a hidden frame that goes away after.
 */
export function printHtml(html: string, title: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.className = "print-frame";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(html.replace(/<title>[^<]*<\/title>/, `<title>${title.replace(/[<&]/g, "")}</title>`));
  doc.close();
  const win = frame.contentWindow!;
  const go = () => {
    win.focus();
    win.print();
    // Chrome blocks until the dialog closes; Safari returns at once, so keep the frame a while.
    setTimeout(() => frame.remove(), 60_000);
  };
  // Wait for the embedded font so the first print isn't in a fallback face.
  void (doc.fonts?.ready ?? Promise.resolve()).then(() => setTimeout(go, 50));
}

/** Download a stand-alone SVG drawing. */
export function downloadSvg(name: string, svg: string) {
  downloadFile(name, svg, SVG_MIME);
}

/** Download a DXF drawing for CAD. */
export function downloadDxf(name: string, dxf: string) {
  downloadFile(name, dxf, DXF_MIME);
}

/** Download a Visio drawing. */
export function downloadVsdx(name: string, bytes: Uint8Array) {
  downloadFile(name, bytes as Uint8Array<ArrayBuffer>, VSDX_MIME);
}

/** Download a web page (one self-contained HTML file). */
export function downloadHtml(name: string, html: string) {
  downloadFile(name, html, `${HTML_MIME};charset=utf-8`);
}

/** Download XML data. */
export function downloadXml(name: string, xml: string) {
  downloadFile(name, xml, `${XML_MIME};charset=utf-8`);
}

/** Longest side and most pixels an image export may have (Safari refuses bigger canvases). */
const IMAGE_MAX_SIDE = 8000;
const IMAGE_MAX_PIXELS = 16_000_000;

export type ImageFormat = "png" | "jpeg";
const IMAGE_MIME: Record<ImageFormat, string> = { png: "image/png", jpeg: "image/jpeg" };

/**
 * Rasterise a stand-alone SVG drawing to PNG or JPEG and download it: at three
 * times its size by default for crisp printing, less when that would be too
 * big for a canvas. JPEG has no transparency, so it always has the paper behind.
 */
export async function downloadImage(name: string, svg: string, format: ImageFormat = "png", scale = 3) {
  const url = URL.createObjectURL(new Blob([svg], { type: SVG_MIME }));
  try {
    const img = new Image();
    img.src = url;
    // decode() waits for the embedded font too, so the text isn't drawn in a fallback face.
    await img.decode();
    const w = img.naturalWidth || 1200;
    const h = img.naturalHeight || 800;
    const k = Math.min(scale, IMAGE_MAX_SIDE / w, IMAGE_MAX_SIDE / h, Math.sqrt(IMAGE_MAX_PIXELS / (w * h)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    const g = canvas.getContext("2d")!;
    if (format === "jpeg") {
      g.fillStyle = palette.print.paper;
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((ok, fail) =>
      canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Image encoding failed"))), IMAGE_MIME[format], format === "jpeg" ? 0.92 : undefined),
    );
    downloadFile(name, blob, IMAGE_MIME[format]);
  } finally {
    URL.revokeObjectURL(url);
  }
}
