import { describe, expect, it } from "vitest";
import { emptyDesign, type LengthUnit } from "@signal/core";
import { chipLength, lengthExample, phoneUnit, readLength, unitOptions } from "../src/lib/units";

const withUnit = (unit?: LengthUnit) => ({ ...emptyDesign(), sketch: { ...emptyDesign().sketch, unit } });

describe("units on the phone", () => {
  it("follows the sketch, else the phone's region", () => {
    expect(phoneUnit(withUnit("cm"), "en-US")).toBe("cm");
    expect(phoneUnit(withUnit(), "en-US")).toBe("ft-in");
    expect(phoneUnit(withUnit(), "en-IN")).toBe("m");
    expect(phoneUnit(null, "de")).toBe("m");
  });
  it("draws chips as before in metres, with marks in feet and inches", () => {
    expect(chipLength(3600, "m")).toBe("3.60");
    expect(chipLength(3200.4, "ft-in")).toBe(`10'-6"`);
  });
  it("keeps the stored length when the field is left as it was", () => {
    // 1207 mm shows as 3'-11 1/2", which is 1206.5 mm.
    expect(readLength(`3'-11 1/2"`, "ft-in", 1207)).toBe(1207);
    expect(readLength("", "ft-in", 1207)).toBeUndefined();
    expect(readLength("", "m", undefined)).toBeUndefined();
  });
  it("reads what is typed, and says when it can't", () => {
    expect(readLength("10 6", "ft-in", undefined)).toBe(3200);
    expect(readLength("3,6", "m", 1200)).toBe(3600);
    expect(readLength("tall", "m", 1200)).toBeNull();
  });
  it("gives an example that reads back", () => {
    expect(lengthExample(1200, "m")).toBe("e.g. 1.20");
    expect(lengthExample(1200, "ft-in")).toBe(`e.g. 3'-11" or 3 11`);
  });
  it("offers points only to a sketch that uses them", () => {
    expect(unitOptions("m").some((o) => o.value === "pt")).toBe(false);
    expect(unitOptions("pt").some((o) => o.value === "pt")).toBe(true);
  });
});
