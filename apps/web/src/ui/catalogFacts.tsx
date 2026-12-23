import { CATALOG_FACT_LABEL, CATEGORY_LABEL, catalogItemName, type CatalogFacts, type CatalogProduct } from "@signal/core";
import { useEffect, useState } from "react";
import { api } from "../api";

let status: Promise<boolean> | null = null;

/** Whether this server has the Rigg catalog switched on. False until it's known. */
export function useRiggCatalog(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    status ??= api.catalogStatus().then((s) => s.available, () => ((status = null), false));
    void status.then(setOn);
  }, []);
  return on;
}

/** "8 ports · 2U · 120 W · 5.4 kg" */
export function factsText(f: CatalogFacts): string {
  return [
    f.screenInches && `${f.screenInches}"`,
    f.ports?.length && `${f.ports.length} port${f.ports.length === 1 ? "" : "s"}`,
    f.capacityU ? `${f.capacityU}U rack` : f.rackUnits && `${f.rackUnits}U`,
    f.powerW && `${f.powerW} W`,
    f.poeDrawW && `${f.poeDrawW} W PoE`,
    f.poeBudgetW && `${f.poeBudgetW} W PoE budget`,
    f.weightKg && `${f.weightKg} kg`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export const factsType = (f: CatalogFacts) => {
  const name = catalogItemName(f);
  return name === CATEGORY_LABEL[f.category ?? "accessory"] ? "" : name;
};

const STATUS = {
  confirmed: { label: "Confirmed", tone: "ok" },
  unconfirmed: { label: "Unconfirmed", tone: "" },
  differs: { label: "Facts differ", tone: "warn" },
} as const;

/** How far to trust a catalog product: whether two teams agree on it. The title names the facts to check. */
export function CatalogStatusChip({ product }: { product: Pick<CatalogProduct, "status" | "unconfirmed" | "differs"> }) {
  const names = (list: CatalogProduct["unconfirmed"]) => list.map((f) => CATALOG_FACT_LABEL[f]).join(", ");
  const s = STATUS[product.status];
  const title =
    product.status === "confirmed"
      ? "Two or more teams gave the same facts."
      : [product.differs.length && `Teams disagree on: ${names(product.differs)}.`, product.unconfirmed.length && `From one team only: ${names(product.unconfirmed)}.`, "Check with the manufacturer."].filter(Boolean).join(" ");
  return (
    <span className={`chip ${s.tone}`} title={title}>
      {s.label}
    </span>
  );
}
