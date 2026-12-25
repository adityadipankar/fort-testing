import { describe, expect, it } from "vitest";
import { inUnit } from "../src/drawings/lengthUnit";

describe("another unit for a typed length", () => {
  it("keeps the number as it was typed", () => {
    expect(inUnit("3.2", "mm", "m")).toBe("3.2");
    expect(inUnit("3200", "m", "ft-in")).toBe("3200");
    expect(inUnit("3.2 m", "m", "ft")).toBe("3.2");
    expect(inUnit("3.", "mm", "m")).toBe("3.");
    expect(inUnit("", "mm", "m")).toBe("");
  });
  it("converts feet and inches together", () => {
    expect(inUnit("10' 6\"", "ft-in", "m")).toBe("3.20");
  });
});
