import { deviceTypeOf, flowmapSpecs, setDeviceSpec, type DeviceObject, type DeviceSpec, type Pricing, type Product, type RoomDesign, type SpecValue } from "@signal/core";
import { SpecInput } from "../library/SpecInput";
import { productTitle } from "./ProductFields";
import { Field } from "./PropertiesPanel";

/**
 * What the room decides about a device, above its budget tiers: the specs the
 * team sets on the flowmap, such as a display's size. Changing one brings in
 * the catalog's products that match, in every tier.
 */
export function DeviceSpecs({
  object,
  product,
  design,
  library,
  lookup,
  pricing,
  readOnly,
  newId,
  apply,
  flash,
}: {
  object: DeviceObject;
  product: Product;
  design: RoomDesign;
  library: Product[];
  lookup: (id: string) => Product | undefined;
  pricing?: Pricing;
  readOnly: boolean;
  newId: (prefix: string) => string;
  apply: (d: RoomDesign) => void;
  flash: (message: string) => void;
}) {
  const type = deviceTypeOf(product);
  const specs = flowmapSpecs(product, pricing);
  if (!type || !specs.length) return null;
  const set = (spec: DeviceSpec, value: SpecValue | undefined) => {
    const r = setDeviceSpec(design, object.id, spec, value, library, lookup, newId, pricing);
    if (!r) return;
    apply(r.design);
    if (!r.chosen) flash(`Nothing in your catalog fits here as ${r.product.name}, so ${object.ref} needs a product.`);
    else if (productTitle(r.product) !== productTitle(product)) flash(`${object.ref} now takes ${productTitle(r.product)}, your first choice that matches.`);
  };
  return (
    <div className="section">
      <h3>{type.name}</h3>
      {specs.map(({ spec, value }) => (
        <Field key={spec.id} label={spec.unit ? `${spec.name} (${spec.unit === '"' ? "in" : spec.unit})` : spec.name}>
          <SpecInput spec={spec} value={value} disabled={readOnly} onChange={(v) => set(spec, v)} />
        </Field>
      ))}
    </div>
  );
}
