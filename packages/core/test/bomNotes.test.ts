import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS, bomByProduct, bomTable, generateBom, lineCellText, productLookup, sampleDesign, setLineNotes, sheetFromBom, type RoomDesign } from "../src";

const design = sampleDesign();
const lookup = productLookup(SAMPLE_PRODUCTS);
const lineOf = (d: RoomDesign, find: (l: ReturnType<typeof generateBom>["lines"][number]) => boolean) => generateBom(d, lookup).lines.find(find)!;

describe("notes on counted BOM lines", () => {
  const line = generateBom(design, lookup).lines.find((l) => l.refs.length && !l.itemId)!;
  const noted = setLineNotes(design, [{ line, text: " client supplies this " }]);

  it("shows after the references, and goes with an unlinked copy", () => {
    const l = lineOf(noted, (x) => x.key === line.key);
    expect(l.notes).toBe("client supplies this");
    expect(lineCellText(l, "notes")).toBe(`${line.refs.join(", ")} · client supplies this`);
    const items = sheetFromBom(generateBom(noted, lookup), (p) => `${p}_${Math.random()}`).sections.flatMap((s) => s.items);
    expect(items.find((i) => i.from === line.key)!.notes).toContain("client supplies this");
  });

  it("stays when the area or rack is renamed", () => {
    const renamed = { ...noted, areas: noted.areas.map((a) => ({ ...a, name: `${a.name} 2` })), racks: noted.racks.map((r) => ({ ...r, name: `${r.name} 2` })) };
    expect(lineOf(renamed, (x) => x.sourceIds[0] === line.sourceIds[0]).notes).toBe("client supplies this");
  });

  it("clears, and changes no totals", () => {
    expect(setLineNotes(noted, [{ line, text: "" }]).bomNotes).toEqual([]);
    expect(generateBom(noted, lookup).grandTotal).toEqual(generateBom(design, lookup).grandTotal);
  });

  it("exports in a Notes column only when asked", () => {
    const bom = generateBom(noted, lookup);
    const { header, rows } = bomTable(bom, "area", { notes: true });
    expect(header.at(-1)).toBe("Notes");
    expect(rows.every((r) => r.length === header.length)).toBe(true);
    expect(rows.filter((r) => r.at(-1) === "client supplies this")).toHaveLength(1);
    expect(bomTable(bom).header).not.toContain("Notes");
  });

  it("marks merged lines whose notes differ", () => {
    const other = { ...line, key: "other", location: "Elsewhere", notes: undefined };
    const merged = bomByProduct([{ ...line, notes: "a" }, other]).flatMap((g) => g.lines)[0]!;
    expect(merged).toMatchObject({ notes: "a", mixedNotes: true });
    expect(line.notes).toBeUndefined();
  });
});
