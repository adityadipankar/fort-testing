import { describe, expect, it } from "vitest";
import { BOM_COST_FIELDS, BOM_FIELDS } from "@signal/core";
import { hiddenColumns, shownColumns } from "../src/bom/columns";

describe("BOM columns", () => {
  it("shows every column until one is unticked", () => {
    expect(shownColumns(hiddenColumns(null, null))).toEqual(BOM_COST_FIELDS);
  });
  it("keeps costs hidden for someone who had turned them off", () => {
    expect(shownColumns(hiddenColumns(null, "off"))).toEqual(BOM_FIELDS);
  });
  it("prefers the ticked columns over the old switch", () => {
    expect(hiddenColumns("", "off")).toEqual([]);
    expect(hiddenColumns("notes,brand", "off")).toEqual(["brand", "notes"]);
  });
  it("never hides the item or the total, and ignores unknown names", () => {
    expect(hiddenColumns("name,total,colour,notes", null)).toEqual(["notes"]);
  });
});
