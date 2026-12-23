import { useRef, useState } from "react";
import { MISSING_TEXT, missingFields, type BomItem } from "@signal/core";
import { confirmDialog } from "../ui/Dialog";
import { Icon } from "../ui/Icon";

/**
 * Typed rows missing an essential (an item name, a quantity, a unit price).
 * The button by the BOM's tools counts them and steps through them; exporting
 * asks first. Nothing stops the typing itself.
 */
export function useBomAttention(items: BomItem[]) {
  const rows = items.filter((i) => missingFields(i).length > 0);
  const [goTo, setGoTo] = useState<{ itemId: string } | null>(null);
  const last = useRef<string | null>(null);
  const next = () => {
    const row = rows[(rows.findIndex((r) => r.id === last.current) + 1) % rows.length];
    if (!row) return;
    last.current = row.id;
    setGoTo({ itemId: row.id });
  };
  const count = `${rows.length} row${rows.length === 1 ? " needs" : "s need"} attention`;
  /** Whether to go ahead with an export: asks when something is missing. */
  const confirmExport = async () => {
    if (!rows.length) return true;
    const what = [...new Set(rows.flatMap(missingFields))].map((f) => MISSING_TEXT[f].toLowerCase());
    return confirmDialog({ title: count, body: `Missing: ${what.map((w) => w.replace(/ needed$/, "")).join(", ")}. You can export now and fix it later.`, action: "Export anyway" });
  };
  const button = rows.length > 0 && (
    <button type="button" className="chip warn attention" onClick={next} title="Go to what's missing">
      <Icon name="alert" size="xs" /> {count}
    </button>
  );
  return { button, goTo, confirmExport };
}
