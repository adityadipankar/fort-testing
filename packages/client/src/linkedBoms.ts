import type { Money } from "@signal/core";
import type { OptionSummary } from "./types";

/** A flowmap's linked BOMs in a project's lists, the first one first. `id` is absent for the first. */
export function linkedBomsOf(o: Pick<OptionSummary, "bomName" | "moreBoms" | "grandTotal">): { id?: string; name: string; grandTotal: Money | null }[] {
  return [...(o.bomName ? [{ name: o.bomName, grandTotal: o.grandTotal }] : []), ...(o.moreBoms ?? [])];
}

/** Where a flowmap's linked BOM opens on the web. */
export const linkedBomPath = (optionId: string, bomId?: string) => `/options/${optionId}/bom${bomId ? `/${bomId}` : ""}`;
