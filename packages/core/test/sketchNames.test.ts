import { describe, expect, it } from "vitest";
import { nextSketchName } from "../src";

/** The phone shows the name a new sketch will get, so it must follow the server's rule. */
describe("sketch names in core", () => {
  it("names the next sketch from the project's initials", () => {
    expect(nextSketchName("Frankfurt HQ Refit", ["FHR Sketch 01", "FHR Sketch 02"])).toBe("FHR Sketch 03");
  });
  it("counts rooms made on the phone that the server hasn't named yet", () => {
    expect(nextSketchName("Frankfurt HQ Refit", ["FHR Sketch 01", ""])).toBe("FHR Sketch 03");
  });
});
