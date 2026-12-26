import { describe, expect, it } from "vitest";
import { PackageCommentInput, sheetOfSpot } from "../src/packageComments";

const pages = [{ blockId: null }, { blockId: "a", waiting: true }, { blockId: "b" }, { blockId: "b" }, { blockId: null }];

describe("where a comment is", () => {
  it("counts a part's own sheets, wherever they are in the package", () => {
    expect(sheetOfSpot(pages, { part: null, page: 0 })).toBe(0);
    expect(sheetOfSpot(pages, { part: null, page: 1 })).toBe(4);
    expect(sheetOfSpot(pages, { part: "b", page: 1 })).toBe(3);
    expect(sheetOfSpot([...pages].reverse(), { part: "b", page: 0 })).toBe(1);
  });
  it("is nowhere once its sheet is gone or waits for its drawing", () => {
    expect(sheetOfSpot(pages, { part: "gone", page: 0 })).toBe(-1);
    expect(sheetOfSpot(pages, { part: "b", page: 2 })).toBe(-1);
    expect(sheetOfSpot(pages, { part: "a", page: 0 })).toBe(-1);
  });
  it("takes a spot on the page or a thread to reply to, and nothing off the page", () => {
    const c = { id: "cm_12345678", text: "Larger?" };
    const spot = { part: "b", page: 0, x: 0.5, y: 0.5 };
    expect(PackageCommentInput.safeParse({ ...c, spot }).success).toBe(true);
    expect(PackageCommentInput.safeParse({ ...c, parentId: "cm_87654321" }).success).toBe(true);
    expect(PackageCommentInput.safeParse(c).success).toBe(false);
    expect(PackageCommentInput.safeParse({ ...c, spot: { ...spot, x: 1.2 } }).success).toBe(false);
  });
});
