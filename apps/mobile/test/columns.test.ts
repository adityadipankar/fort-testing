import { describe, expect, it } from "vitest";
import { columnsIn } from "../src/lib/columns";

/** Card grids: one full-width card on a phone, more on an iPad. */
describe("columnsIn", () => {
  it.each([
    ["iPhone SE", 320, 1],
    ["iPhone", 393, 1],
    ["iPad mini, portrait", 744, 2],
    ["iPad mini, landscape", 1133, 3],
    ["iPad 13-inch, landscape", 1376, 4],
  ])("%s", (_, window, columns) => {
    const avail = window - 32;
    const grid = columnsIn(avail, 300, 12);
    expect(grid.columns).toBe(columns);
    expect(grid.width * columns + 12 * (columns - 1)).toBeLessThanOrEqual(avail);
    if (columns === 1) expect(grid.width).toBe(avail);
  });
});
