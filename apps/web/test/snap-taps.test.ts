import type { SnapGuide } from "@signal/core";
import { describe, expect, it, vi } from "vitest";
import { createSnapTaps, snapKeys } from "../src/ui/snapTaps";

const guide = (axis: "x" | "y", at: number, from = 0, to = 100): SnapGuide => ({ axis, at, from, to });

describe("snap taps", () => {
  it("taps once per new target, not while it is held", () => {
    const tap = vi.fn();
    const t = createSnapTaps(tap);
    t.hold([]);
    t.hold(["x:10"]);
    t.hold(["x:10"]);
    expect(tap).toHaveBeenCalledTimes(1);
    t.hold(["x:10", "y:5"]); // the other axis lines up too
    t.hold(["y:5"]); // letting go is silent
    expect(tap).toHaveBeenCalledTimes(2);
    t.hold(["x:10", "y:5"]); // back onto it
    expect(tap).toHaveBeenCalledTimes(3);
  });

  it("taps once when both axes land together", () => {
    const tap = vi.fn();
    const t = createSnapTaps(tap);
    t.hold([]);
    t.hold(["x:1", "y:1"]);
    expect(tap).toHaveBeenCalledTimes(1);
  });

  it("is silent about where a drag starts", () => {
    const tap = vi.fn();
    const t = createSnapTaps(tap);
    t.hold(["x:10"]);
    t.reset();
    t.hold(["x:20"]);
    expect(tap).not.toHaveBeenCalled();
  });
});

describe("snapKeys", () => {
  it("ignores a guide's length, which changes as the drag slides along it", () => {
    expect(snapKeys([guide("x", 10, 0, 50)])).toEqual(snapKeys([guide("x", 10 + 1e-9, 0, 80)]));
  });

  it("names grid lines only on axes without a guide", () => {
    expect(snapKeys([guide("x", 10)], { x: 10, y: 250 })).toEqual(["x:10.00", "grid-y:250.00"]);
    expect(snapKeys([], { x: 100 })).toEqual(["grid-x:100.00"]);
    expect(snapKeys([], null)).toEqual([]);
  });
});
