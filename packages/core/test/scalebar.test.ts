import { describe, expect, it } from "vitest";
import { scaleBar } from "../src";

describe("scaleBar", () => {
  it("picks the longest round length that fits", () => {
    expect(scaleBar(0.05, 80)).toEqual({ mm: 1000, length: 50, label: "1 m" });
    expect(scaleBar(0.5, 80)).toEqual({ mm: 100, length: 50, label: "10 cm" });
    expect(scaleBar(0.001, 80)).toEqual({ mm: 50000, length: 50, label: "50 m" });
  });
  it("falls back to 10 cm when even that is too long", () => {
    expect(scaleBar(10, 80).mm).toBe(100);
  });
});
