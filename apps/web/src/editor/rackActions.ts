import { arrangeRack, clearBlanks, emptyUnits, fillRack, isBlankPanel, looseBlanks, tidyCablesOf, type Product, type RoomDesign } from "@signal/core";

/** What the rack actions need from the editor. */
export interface RackActionProps {
  design: RoomDesign;
  lookup: (id: string) => Product | undefined;
  library: Product[];
  newId: (prefix: string) => string;
  apply: (d: RoomDesign) => void;
  flash: (message: string) => void;
}

const panels = (n: number) => `${n} blank panel${n === 1 ? "" : "s"}`;

/** Arranging a rack and filling it with blank panels, the same from the rack's panel and its menu. Each is one undo step. */
export function rackActions(rackId: string, { design, lookup, library, newId, apply, flash }: RackActionProps) {
  const opts = { newId: () => newId("ob"), library };
  const devices = design.objects.filter((o) => o.placement.kind === "rack" && o.placement.rackId === rackId && !isBlankPanel(o)).length;
  const empty = emptyUnits(design, rackId, lookup).length;
  const blanks = looseBlanks(design, rackId).length;
  return {
    devices,
    empty,
    blanks,
    arrange: () => {
      const next = arrangeRack(design, rackId, lookup, opts);
      if (!next) return flash("These devices don't fit in the rack. Make it taller first.");
      if (next === design) return flash("This rack is already arranged");
      const was = new Map(design.objects.map((o) => [o.id, o]));
      const added = next.objects.length - design.objects.length;
      // The cables of what moved find their way again.
      apply(tidyCablesOf(next, next.objects.filter((o) => was.get(o.id) !== o).map((o) => o.id)));
      flash(added ? `Rack arranged, with ${panels(added)} added` : "Rack arranged");
    },
    fill: () => {
      apply(fillRack(design, rackId, lookup, opts));
      flash(`Added ${panels(empty)}`);
    },
    clear: () => {
      apply(clearBlanks(design, rackId));
      flash(`Removed ${panels(blanks)}`);
    },
  };
}
