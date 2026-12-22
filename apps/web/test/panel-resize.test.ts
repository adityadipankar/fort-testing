import { describe, expect, it } from "vitest";
import { clampPanel } from "../src/ui/PanelResize";

describe("clampPanel", () => {
  it("keeps left panes between 240 and 450, right panes between 240 and 500", () => {
    expect([clampPanel("left", 100), clampPanel("left", 333.4), clampPanel("left", 900)]).toEqual([240, 333, 450]);
    expect([clampPanel("pages", 100), clampPanel("pages", 900)]).toEqual([240, 450]);
    for (const side of ["right", "site"] as const) expect([clampPanel(side, 100), clampPanel(side, 900)]).toEqual([240, 500]);
    expect([clampPanel("doc", 100), clampPanel("doc", 900)]).toEqual([360, 500]);
  });
  it("leaves the middle room on a small window, less for a page preview than for a canvas", () => {
    expect(clampPanel("right", 500, 1100)).toBe(380);
    expect(clampPanel("doc", 500, 1000)).toBe(460);
    expect(clampPanel("right", 500, 800)).toBe(240);
  });
});
