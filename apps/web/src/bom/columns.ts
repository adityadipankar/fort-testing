import { useMemo, useState } from "react";
import { BOM_COST_FIELDS, BOM_FIELD_LABEL, type BomField } from "@signal/core";
import type { MenuItem } from "../ui/ContextMenu";

/** Always shown: a line needs its name, and subtotals sit in the total's column. */
const FIXED = new Set<BomField>(["name", "total"]);
const COSTS: readonly BomField[] = ["unitCost", "margin", "labourHours"];

const HIDDEN_KEY = "rigg.bom.hidden";
/** The Show costs switch this replaced: "off" hid cost, margin and hours. */
const OLD_COSTS_KEY = "rigg.bom.costs";

/** Columns named in what was saved; anything unknown is ignored. */
export function hiddenColumns(saved: string | null, oldCosts: string | null): BomField[] {
  if (saved === null) return oldCosts === "off" ? [...COSTS] : [];
  const names = saved.split(",");
  return BOM_COST_FIELDS.filter((f) => names.includes(f) && !FIXED.has(f));
}

/** The columns shown: every one, in the grid's order, less those hidden. */
export const shownColumns = (hidden: readonly BomField[]): BomField[] => BOM_COST_FIELDS.filter((f) => !hidden.includes(f));

/**
 * The columns BOM tables show, ticked and unticked from the header's
 * right-click menu and remembered on this device. It changes this screen only:
 * clients never see costs, and exports have their own columns.
 */
export function useBomColumns(): { fields: BomField[]; menu: MenuItem[] } {
  const [hidden, setHidden] = useState(() => hiddenColumns(localStorage.getItem(HIDDEN_KEY), localStorage.getItem(OLD_COSTS_KEY)));
  return useMemo(() => {
    const toggle = (f: BomField) => {
      const next = hidden.includes(f) ? hidden.filter((x) => x !== f) : [...hidden, f];
      localStorage.setItem(HIDDEN_KEY, next.join(","));
      setHidden(next);
    };
    return {
      fields: shownColumns(hidden),
      menu: BOM_COST_FIELDS.filter((f) => !FIXED.has(f)).map((f) => ({ label: BOM_FIELD_LABEL[f], checked: !hidden.includes(f), keepOpen: true, onSelect: () => toggle(f) })),
    };
  }, [hidden]);
}
