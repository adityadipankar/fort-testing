import { CSV_MIME, XLSX_MIME, toCsv, toXlsx, type SheetTable } from "@signal/report";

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
