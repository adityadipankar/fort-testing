import { describe, expect, it } from "vitest";
import { defaultLengthUnit, formatLength, parseLength } from "../src";

describe("lengths in a chosen unit", () => {
  it("formats millimetres in each unit", () => {
    expect(formatLength(3200, "mm")).toBe("3200 mm");
    expect(formatLength(3205, "cm")).toBe("320.5 cm");
    expect(formatLength(3200, "m")).toBe("3.20 m");
    expect(formatLength(3200.4, "ft-in")).toBe(`10'-6"`);
    expect(formatLength(3213, "ft-in")).toBe(`10'-6 1/2"`);
    expect(formatLength(3200.4, "in")).toBe(`126"`);
    expect(formatLength(305, "ft-in")).toBe(`1'-0"`);
  });
  it("reads a typed length with or without its unit", () => {
    expect(parseLength("3200", "mm")).toBe(3200);
    expect(parseLength("3.2", "m")).toBe(3200);
    expect(parseLength("3.2m", "mm")).toBe(3200);
    expect(parseLength("320 cm", "ft-in")).toBe(3200);
    expect(parseLength(`10'6"`, "mm")).toBeCloseTo(3200.4, 1);
    expect(parseLength(`10' 6 1/2"`, "mm")).toBeCloseTo(3213.1, 1);
    expect(parseLength("10ft 6in", "mm")).toBeCloseTo(3200.4, 1);
    expect(parseLength("126in", "mm")).toBeCloseTo(3200.4, 1);
    expect(parseLength("10", "ft-in")).toBeCloseTo(3048, 1);
    expect(parseLength("3,2", "m")).toBe(3200);
    expect(parseLength("abc", "mm")).toBeNull();
    expect(parseLength("", "mm")).toBeNull();
  });
  it("defaults to feet and inches in the US, millimetres elsewhere", () => {
    expect(defaultLengthUnit("en-US")).toBe("ft-in");
    expect(defaultLengthUnit("en-GB")).toBe("mm");
    expect(defaultLengthUnit("de")).toBe("mm");
  });
});
