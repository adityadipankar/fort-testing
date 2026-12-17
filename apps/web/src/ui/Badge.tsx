import { getObjectType } from "@signal/core";

/** The round type badge from the mockups, e.g. "FP" for a flat panel display. */
export function TypeBadge({ objectType }: { objectType: string }) {
  const prefix = getObjectType(objectType)?.refPrefix ?? "EQ";
  return <span className="badge-ic">{prefix}</span>;
}
