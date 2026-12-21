import { describe, expect, it } from "vitest";
import { ProposalDoc, defaultProposalDoc, remapProposalDoc } from "../src";

let n = 0;
const newId = (p: string) => `${p}_${++n}`;
const at = "2026-12-20T00:00:00Z";

describe("proposal blocks from BOMs", () => {
  const source = {
    rooms: [
      { id: "r1", hasSketch: false, flowmaps: [{ id: "o1", approved: true, updatedAt: at, hasBom: true }] },
      { id: "r2", hasSketch: false, flowmaps: [{ id: "o2", approved: true, updatedAt: at, hasBom: false }] },
    ],
    sheets: [{ id: "sh1" }, { id: "sh2" }],
  };

  it("adds a BOM page only for a flowmap that has a BOM, and the picked BOM sheets after the rooms", () => {
    const kinds = (d: ProposalDoc) => d.blocks.map((b) => `${b.kind}:${"optionId" in b ? b.optionId : "sheetId" in b ? b.sheetId : ""}`);
    expect(kinds(defaultProposalDoc(source, newId))).toEqual(["contents:", "flowmap:o1", "bom:o1", "flowmap:o2", "investment:", "acceptance:"]);
    const picked = defaultProposalDoc(source, newId, { sketches: [], flowmaps: ["o2"], boms: ["o1", "o2"], sheets: ["sh2"], contents: false, investment: true, acceptance: false });
    expect(kinds(picked)).toEqual(["bom:o1", "flowmap:o2", "bomSheet:sh2", "investment:"]);
  });

  it("points a copied proposal at the copied sheets and flowmaps, and drops what wasn't copied", () => {
    const doc = ProposalDoc.parse({
      blocks: [
        { id: "a", kind: "bomSheet", sheetId: "sh1" },
        { id: "b", kind: "bomSheet", sheetId: "gone" },
        { id: "c", kind: "cables", optionId: "o1" },
        { id: "d", kind: "racks", optionId: "o1" },
      ],
    });
    const out = remapProposalDoc(doc, new Map(), new Map([["o1", "o9"]]), new Map([["sh1", "sh9"]]));
    expect(out.blocks).toEqual([
      { id: "a", kind: "bomSheet", sheetId: "sh9" },
      { id: "c", kind: "cables", optionId: "o9" },
      { id: "d", kind: "racks", optionId: "o9" },
    ]);
  });
});
