import { describe, expect, it } from "vitest";
import { PackageDoc, SAMPLE_PRODUCTS, packageContent, packageParts, productLookup, sampleDesign, type PackageContent } from "@signal/core";
import { changedSheets, renderPackage, type PackageIssueRow } from "../src/index";

const lookup = productLookup(SAMPLE_PRODUCTS);
let n = 0;
const newId = (p: string) => `${p}_${++n}`;

function content(change: (d: ReturnType<typeof sampleDesign>) => void = () => {}, rooms = 1): PackageContent {
  const design = sampleDesign();
  change(design);
  const ids = Array.from({ length: rooms }, (_, i) => `o${i}`);
  n = 0;
  return packageContent({
    doc: PackageDoc.parse({ parts: packageParts(ids, newId) }),
    project: { name: "HQ <fit-out>", client: "Acme", site: "1 Main St" },
    companyName: "Northline AV",
    rooms: ids.map((id, i) => ({ id: `r${i}`, name: `Room ${i}`, code: `RM-${i}` })),
    options: ids.map((id, i) => ({ id, roomId: `r${i}`, name: "Option A", status: "approved", design })),
    lookup,
  });
}
const issue = (rev: string, purpose: PackageIssueRow["purpose"]): PackageIssueRow => ({ id: rev, rev, date: "2026-12-24", description: `Issue ${rev}`, by: "AD", purpose });

describe("drawing package", () => {
  it("numbers sheets by kind, across rooms, and lists them all on the cover", () => {
    const r = renderPackage({ content: content(undefined, 2), name: "Drawings", issues: [], draft: true });
    const numbers = r.pages.map((p) => p.number);
    expect(numbers[0]).toBe("AV-001");
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(numbers.filter((x) => x.startsWith("AV-4"))).toEqual(["AV-401", "AV-402"]);
    const covers = r.pages.filter((p) => p.kind === "cover").map((p) => p.html).join("");
    for (const x of numbers) expect(covers).toContain(`<td>${x}</td>`);
    expect(r.html).toContain("HQ &lt;fit-out&gt;");
    expect(r.html).not.toContain("HQ <fit-out>");
  });

  it("is a draft until it is issued, then carries the revision and what it is for", () => {
    const draft = renderPackage({ content: content(), name: "Drawings", issues: [], draft: true });
    expect(draft.pages[1]!.html).toContain("Draft");
    const issues = [issue("A", "review"), issue("B", "construction")];
    const sent = renderPackage({ content: content(), name: "Drawings", issues, draft: false });
    expect(sent.pages[1]!.html).toContain("For construction");
    expect(sent.pages[0]!.html).toContain("Issue A");
    expect(renderPackage({ content: content(), name: "Drawings", issues, draft: true }).pages[1]!.html).toContain("After B");
  });

  it("runs a long schedule and a long index over more sheets, losing no row", () => {
    const r = renderPackage({
      content: content((d) => {
        const o = d.objects.find((x) => x.placement.kind !== "rack") ?? d.objects[0]!;
        for (let i = 0; i < 90; i++) d.objects.push({ ...o, id: `x${i}`, ref: `ZZ-${String(i).padStart(3, "0")}` });
      }, 14),
      name: "Drawings",
      issues: [],
      draft: true,
    });
    expect(r.pages.filter((p) => p.kind === "cover").length).toBeGreaterThan(1);
    const one = r.pages.filter((p) => p.kind === "devices" && p.room.startsWith("Room 0 "));
    expect(one.length).toBeGreaterThan(1);
    const all = one.map((p) => p.html).join("");
    for (let i = 0; i < 90; i++) expect(all.split(`<td>ZZ-${String(i).padStart(3, "0")}</td>`)).toHaveLength(2);
    expect(one[0]!.title).toContain(`(1 of ${one.length})`);
    const covers = r.pages.filter((p) => p.kind === "cover").map((p) => p.html).join("");
    for (const p of r.pages) expect(covers).toContain(`<td>${p.number}</td>`);
  });

  it("says which parts have nothing to draw instead of printing empty sheets", () => {
    const r = renderPackage({ content: content((d) => ((d.racks = []), (d.objects = d.objects.filter((o) => o.placement.kind !== "rack")), (d.connections = []))), name: "Drawings", issues: [], draft: true });
    expect(r.empty.map((p) => p.kind)).toEqual(expect.arrayContaining(["racks", "cables"]));
    expect(r.pages.some((p) => p.kind === "racks")).toBe(false);
  });

  it("finds the sheets that changed since an issue", () => {
    const render = (c: PackageContent) => renderPackage({ content: c, name: "Drawings", issues: [], draft: true });
    expect(changedSheets(render(content()), render(content()))).toEqual({ changed: [], removed: [] });
    const { changed } = changedSheets(render(content()), render(content((d) => (d.objects[0]!.name = "Renamed device"))));
    expect(changed).toContain("AV-601");
    expect(changed).not.toContain("AV-001");
  });
});
