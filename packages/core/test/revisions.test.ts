import { describe, expect, it } from "vitest";
import { latestRevision, nextRevision, revisionRows, type Revision } from "../src";

const rows = (...revs: string[]): Revision[] => revs.map((rev, i) => ({ id: `r${i}`, rev, date: "2026-12-21", description: "", by: "" }));

describe("revisions", () => {
  it("suggests the next revision", () => {
    expect(nextRevision(undefined)).toBe("A");
    expect(nextRevision(rows("A"))).toBe("B");
    expect(nextRevision(rows("A", "Z"))).toBe("AA");
    expect(nextRevision(rows("AZ"))).toBe("BA");
    expect(nextRevision(rows("3"))).toBe("4");
    expect(nextRevision(rows("P2"))).toBe("P3");
    expect(nextRevision(rows("R09"))).toBe("R10");
    expect(nextRevision(rows("draft"))).toBe("A");
  });

  it("shows the newest first and names the latest", () => {
    const r = rows("A", "B", "C");
    expect(latestRevision(r)?.rev).toBe("C");
    expect(revisionRows(r, 2).map((x) => x.rev)).toEqual(["C", "B"]);
  });
});
