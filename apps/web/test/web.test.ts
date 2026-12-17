import { SAMPLE_PRODUCTS, productLookup, sampleDesign } from "@signal/core";
import { describe, expect, it } from "vitest";
import { freeUnitsFrom } from "../src/pages/OptionPage";
import { match } from "../src/router";

describe("router.match", () => {
  it("matches params and rejects other shapes", () => {
    expect(match("/options/:id", "/options/opt_1")).toEqual({ id: "opt_1" });
    expect(match("/options/:id/bom", "/options/opt_1/bom")).toEqual({ id: "opt_1" });
    expect(match("/options/:id", "/options/opt_1/bom")).toBeNull();
    expect(match("/projects/:id", "/options/x")).toBeNull();
  });
});

describe("freeUnitsFrom", () => {
  const design = sampleDesign();
  const lookup = productLookup(SAMPLE_PRODUCTS);
  const rack = design.racks[0]!;
  it("counts free units downwards from a slot", () => {
    expect(freeUnitsFrom(design, rack.id, rack.sizeU, lookup)).toBe(1); // DSP sits at U17
    expect(freeUnitsFrom(design, rack.id, 11, lookup)).toBe(11);
  });
  it("returns 0 for an occupied unit or unknown rack", () => {
    expect(freeUnitsFrom(design, rack.id, 17, lookup)).toBe(0);
    expect(freeUnitsFrom(design, "nope", 5, lookup)).toBe(0);
  });
});
