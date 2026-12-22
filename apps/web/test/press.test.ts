import { describe, expect, it } from "vitest";
import { pressOf } from "../src/editor/press";

const empty = { tool: "select" as const, button: 0, field: false, control: false, movable: false, boxInArea: false, canBox: true };

describe("pressOf", () => {
  it("draws a selection box wherever the select tool has nothing to move", () => {
    // Empty map, a locked area or card, a rack's body, a view-only map.
    expect(pressOf(empty)).toBe("marquee");
    expect(pressOf({ ...empty, control: true })).toBe("marquee");
  });
  it("moves a movable thing, unless Shift asks for a box inside its area", () => {
    expect(pressOf({ ...empty, movable: true })).toBe("item");
    expect(pressOf({ ...empty, movable: true, boxInArea: true })).toBe("marquee");
  });
  it("leaves text fields alone", () => {
    expect(pressOf({ ...empty, field: true, movable: true })).toBeNull();
  });
  it("pans with the hand tool, the comment tool and the middle button", () => {
    expect(pressOf({ ...empty, tool: "hand" })).toBe("pan");
    expect(pressOf({ ...empty, tool: "comment" })).toBe("pan");
    expect(pressOf({ ...empty, button: 1, movable: true })).toBe("pan");
  });
});
