import { describe, expect, it } from "vitest";
import { nextSketchName, projectInitials } from "../src/repo";

describe("default sketch names", () => {
  it("uses the first letter of each word of the project name, up to four", () => {
    expect(projectInitials("Frankfurt HQ Refit")).toBe("FHR");
    expect(projectInitials("studio")).toBe("S");
    expect(projectInitials("Acme — North Campus, Building 2 Phase 3")).toBe("ANCB");
    expect(projectInitials("  ")).toBe("P");
  });

  it("numbers sketches in order and skips names already taken", () => {
    expect(nextSketchName("Frankfurt HQ Refit", [])).toBe("FHR Sketch 01");
    expect(nextSketchName("Frankfurt HQ Refit", ["FHR Sketch 01"])).toBe("FHR Sketch 02");
    // A renamed sketch frees nothing up, and a clash moves on to the next number.
    expect(nextSketchName("Frankfurt HQ Refit", ["Lobby plan", "fhr sketch 02"])).toBe("FHR Sketch 03");
  });
});
