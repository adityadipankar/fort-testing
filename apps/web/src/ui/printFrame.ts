/**
 * Print an HTML document from a hidden frame, so the browser's print dialog
 * opens on it with "Save as PDF"; the document's title is the suggested file name.
 */
export function printHtml(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.className = "print-frame";
    frame.setAttribute("aria-hidden", "true");
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc || !win) {
      frame.remove();
      return reject(new Error("no frame"));
    }
    doc.open();
    doc.write(html);
    doc.close();
    const go = async () => {
      await doc.fonts?.ready.catch(() => undefined);
      // The parent's title names the saved file in some browsers; use the proposal's for the print.
      const title = document.title;
      document.title = doc.title;
      win.focus();
      win.print();
      document.title = title;
      // Printing blocks until the dialog closes in most browsers; remove the frame a little later.
      setTimeout(() => frame.remove(), 1000);
      resolve();
    };
    if (doc.readyState === "complete") void go();
    else win.addEventListener("load", () => void go(), { once: true });
  });
}
