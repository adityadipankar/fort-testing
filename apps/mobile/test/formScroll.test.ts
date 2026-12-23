import { describe, expect, it } from "vitest";
import { offsetToReveal } from "../src/lib/formScroll";

/** A 700 pt form in a sheet the keyboard has squeezed to 200 pt. */
const reveal = (offset: number, top: number, bottom: number) => offsetToReveal(offset, 200, 700, top, bottom, 16);

describe("offsetToReveal", () => {
  it("leaves a field that is in view alone", () => expect(reveal(100, 150, 220)).toBe(100));
  it("scrolls down just far enough for a field behind the keyboard", () => expect(reveal(0, 300, 372)).toBe(188));
  it("scrolls up to a field above the view", () => expect(reveal(400, 300, 344)).toBe(284));
  it("stays inside the content", () => {
    expect(reveal(0, 640, 700)).toBe(500);
    expect(reveal(100, 0, 40)).toBe(0);
  });
  it("shows the end of a note taller than the view", () => expect(reveal(0, 100, 400)).toBe(216));
});
