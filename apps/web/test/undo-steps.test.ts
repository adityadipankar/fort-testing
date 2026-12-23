import { sampleDesign } from "@signal/core";
import { describe, expect, it } from "vitest";
import { pushStep } from "../src/editor/useEditor";

const base = sampleDesign();
const sized = (sizeU: number) => ({ ...base, racks: base.racks.map((r) => ({ ...r, sizeU })) });

describe("pushStep", () => {
  it("keeps one edit made in several goes as one step", () => {
    const [a, b] = [sized(20), sized(24)];
    const past = pushStep(pushStep([], base, a, "k"), a, b, "k");
    expect(past).toHaveLength(1);
    expect(past[0]!.before).toBe(base);
    expect(past[0]!.after).toBe(b);
  });
  it("leaves no step when the edit ends where it began", () => {
    const a = sized(20);
    expect(pushStep(pushStep([], base, a, "k"), a, sized(base.racks[0]!.sizeU), "k")).toEqual([]);
  });
  it("starts a new step for another edit, or after a teammate's change", () => {
    const [a, b] = [sized(20), sized(24)];
    expect(pushStep(pushStep([], base, a, "k"), a, b, "other")).toHaveLength(2);
    expect(pushStep(pushStep([], base, a, "k"), a, b)).toHaveLength(2);
    expect(pushStep(pushStep([], base, a, "k"), sized(21), b, "k")).toHaveLength(2);
  });
});
