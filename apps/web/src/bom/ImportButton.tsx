import { useRef, type ChangeEvent } from "react";
import { importedSections, type ImportedSection } from "@signal/core";
import { readTableFile } from "@signal/report";
import { newId } from "../api";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";

/** The most rows one import adds: what a BOM section can hold. */
const MAX_ROWS = 2000;

/** Reads a CSV file or Excel workbook into BOM rows. `from` is the file's name, for rows with no section of their own. */
export function ImportButton({ currency, onImport, title }: { currency: string; onImport: (sections: ImportedSection[], from: string) => void; title: string }) {
  const input = useRef<HTMLInputElement>(null);
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const tables = await readTableFile(file.name, new Uint8Array(await file.arrayBuffer()));
      const found = tables.map((t) => importedSections(t.rows, newId, currency)).filter((s) => s !== null);
      if (!found.length) return toast("No column names found. Add a top row such as Item, Qty and Unit price");
      const sections = found.find((s) => s.length);
      if (!sections) return toast("The file has no rows to import");
      if (sections.reduce((n, s) => n + s.items.length, 0) > MAX_ROWS) return toast(`That file has more than ${MAX_ROWS.toLocaleString()} rows. Split it and import each part`);
      onImport(sections, file.name.replace(/\.[^.]+$/, "").slice(0, 200));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't read that file");
    }
  };
  return (
    <>
      <button className="btn" onClick={() => input.current?.click()} title={title}>
        <Icon name="upload" size="sm" /> Import
      </button>
      <input ref={input} type="file" hidden accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="Import a CSV or Excel file" onChange={(e) => void read(e)} />
    </>
  );
}
