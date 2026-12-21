/**
 * Reading tables back in: CSV/TSV text and XLSX workbooks → rows of string
 * cells. No dependencies; XLSX entries are inflated with the platform's
 * DecompressionStream ("deflate-raw"), which browsers and Node 18+ have.
 * Used by the supplier price-list import.
 */

export interface ReadTable {
  /** Worksheet name (XLSX) or the file name (CSV). */
  name: string;
  rows: string[][];
}

/** Hard limits so a huge or hostile file can't hang the tab. */
export const READ_LIMITS = { rows: 20_000, cols: 200, bytes: 25 * 1024 * 1024 };

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** The delimiter of a CSV-ish text: comma, semicolon (European Excel) or tab, by what splits the first lines most evenly. */
export function sniffDelimiter(text: string): string {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim()).slice(0, 10);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const min = Math.min(...counts);
    const score = min > 0 ? min * 10 + counts.filter((c) => c === counts[0]).length : 0;
    if (score > bestScore) (best = d), (bestScore = score);
  }
  return best;
}

/** RFC 4180 CSV (quoted cells may hold delimiters, newlines and doubled quotes). A leading BOM is dropped. */
export function parseCsv(input: string, delimiter = sniffDelimiter(input)): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') (cell += '"'), i++;
        else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      if (rows.length >= READ_LIMITS.rows) break;
    } else cell += ch;
  }
  if (cell !== "" || row.length) row.push(cell), rows.push(row);
  return rows.map((r) => r.slice(0, READ_LIMITS.cols).map((c) => c.trim()));
}

// ---------------------------------------------------------------------------
// Zip
// ---------------------------------------------------------------------------

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The files of a zip archive (stored or deflated entries), by name. */
export async function unzip(bytes: Uint8Array, want?: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory: last 22+ bytes, signature 0x06054b50.
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a zip file");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error("Broken zip directory");
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (want && !want(name)) continue;
    const lNameLen = view.getUint16(local + 26, true);
    const lExtraLen = view.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(start, start + size);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflateRaw(raw));
    else throw new Error(`Unsupported zip compression (${method})`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()]!,
  );

/** All the text of <t> runs inside one string item (rich text has several). */
const runText = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => unescapeXml(m[1]!)).join("");

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** "AB12" → column index 27. */
function colIndex(ref: string): number {
  const letters = ref.match(/^[A-Z]+/)?.[0] ?? "A";
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Excel shows numbers like 1234.5 as typed; floating noise (0.1+0.2) is rounded off. */
const numText = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Math.round(n * 1e9) / 1e9) : v;
};

function sheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g)) {
    const rowAttrs = rm[1] ?? rm[3] ?? "";
    const r = Number(attr(rowAttrs, "r") ?? rows.length + 1) - 1;
    if (r >= READ_LIMITS.rows) break;
    const cells: string[] = [];
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1]!;
      const body = cm[2] ?? "";
      const ref = attr(a, "r");
      const c = ref ? colIndex(ref) : cells.length;
      if (c >= READ_LIMITS.cols) continue;
      const t = attr(a, "t");
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let text = "";
      if (t === "s") text = shared[Number(v)] ?? "";
      else if (t === "inlineStr") text = runText(body);
      else if (t === "b") text = v === "1" ? "TRUE" : "FALSE";
      else if (t === "str" || t === "e") text = v === undefined ? "" : unescapeXml(v);
      else text = v === undefined ? "" : numText(v);
      while (cells.length < c) cells.push("");
      cells[c] = text.trim();
    }
    while (rows.length < r) rows.push([]);
    rows[r] = cells;
  }
  return rows;
}

/** Every worksheet of an XLSX workbook, in tab order. */
export async function readXlsx(bytes: Uint8Array): Promise<ReadTable[]> {
  const files = await unzip(bytes, (n) => n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || n === "xl/sharedStrings.xml" || /^xl\/worksheets\/[^/]+\.xml$/.test(n));
  const dec = new TextDecoder();
  const text = (n: string) => (files.has(n) ? dec.decode(files.get(n)) : "");
  const workbook = text("xl/workbook.xml");
  if (!workbook) throw new Error("Not an Excel workbook");
  const shared = [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runText(m[1]!));
  const rels = new Map([...text("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [attr(m[1]!, "Id"), attr(m[1]!, "Target")]));
  const out: ReadTable[] = [];
  for (const m of workbook.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = unescapeXml(attr(m[1]!, "name") ?? `Sheet ${out.length + 1}`);
    const target = rels.get(attr(m[1]!, "r:id"));
    if (!target) continue;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`;
    const xml = text(path);
    if (xml) out.push({ name, rows: sheetRows(xml, shared) });
  }
  return out;
}

/** A spreadsheet or CSV file → its tables. XLSX by its zip signature, anything else read as CSV text. */
export async function readTableFile(name: string, bytes: Uint8Array): Promise<ReadTable[]> {
  if (bytes.length > READ_LIMITS.bytes) throw new Error("The file is too large (25 MB at most)");
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (/\.xls$/i.test(name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) throw new Error("Old .xls files can't be read: save it as .xlsx or CSV in Excel first");
  return [{ name, rows: parseCsv(new TextDecoder().decode(bytes)) }];
}
