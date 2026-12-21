import { describe, expect, it } from "vitest";
import { nextRoomCode, nextSketchName } from "../src";

/** The phone shows the name a new sketch will get, so it must follow the server's rule. */
describe("sketch names in core", () => {
  it("names the next sketch from the project's initials", () => {
    expect(nextSketchName("Frankfurt HQ Refit", ["FHR Sketch 01", "FHR Sketch 02"])).toBe("FHR Sketch 03");
  });
  it("counts rooms made on the phone that the server hasn't named yet", () => {
    expect(nextSketchName("Frankfurt HQ Refit", ["FHR Sketch 01", ""])).toBe("FHR Sketch 03");
  });
});

describe("default room codes", () => {
  it("takes the first two letters of the name, upper-cased, and a running number", () => {
    expect(nextRoomCode("Boardroom", [])).toBe("BO-01");
    expect(nextRoomCode("boardroom 2", ["BO-01", "CR-01"])).toBe("BO-02");
    expect(nextRoomCode("Conference Room 4.02", ["BO-01"])).toBe("CO-01");
  });
  it("is unique within the project and skips non-letters", () => {
    expect(nextRoomCode("Board", ["bo-01", "BO-03", "", "Lobby"])).toBe("BO-04");
    expect(nextRoomCode("4.02 Lab", [])).toBe("40-01");
    expect(nextRoomCode("  — ", [])).toBe("RM-01");
  });
});
