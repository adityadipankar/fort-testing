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

/** "8 ports · 2U · 120 W · 5.4 kg · 483 × 282 × 44 mm" (width, depth, height) */
export function factsText(f: CatalogFacts): string {
  return [
    f.screenInches && `${f.screenInches}"`,
    f.ports?.length && `${f.ports.length} port${f.ports.length === 1 ? "" : "s"}`,
    f.capacityU ? `${f.capacityU}U rack` : f.rackUnits && `${f.rackUnits}U`,
    f.powerW && `${f.powerW} W`,
    f.poeDrawW && `${f.poeDrawW} W PoE`,
    f.poeBudgetW && `${f.poeBudgetW} W PoE budget`,
    f.weightKg && `${f.weightKg} kg`,
    f.widthMm && f.depthMm && f.heightMm && `${[f.widthMm, f.depthMm, f.heightMm].map(Math.round).join("\u00a0×\u00a0")}\u00a0mm`,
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

/** "Dec 25, 2026", for the day a product's facts were read from its maker's page. */
const checkedOn = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" });

/** How current a catalog product is: the day a product that comes with Rigg was checked, or whether teams agree on a shared one. */
export function CatalogCurrency({ product, short }: { product: CatalogProduct; short?: boolean }) {
  const day = product.base && product.facts.source?.checked;
  if (!day) return <CatalogStatusChip product={product} />;
  return (
    <span className="faint text-caption rc-asof" title={`Facts read from the manufacturer's page. Up to date as of ${checkedOn(day)}.`}>
      {short ? "As of" : "Up to date as of"} {checkedOn(day)}
    </span>
  );
}

/** What a catalog product is, in words: Rigg's own for the ones that come with it, else its type. */
export const productKind = (c: CatalogProduct) => c.name ?? factsType(c.facts);
