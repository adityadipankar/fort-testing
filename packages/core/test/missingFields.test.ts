import { describe, expect, it } from "vitest";
import { blankItem, missingFields, setItemCell } from "../src";

let n = 0;
const row = (cells: Parameters<typeof setItemCell>[1][] = [], text: string[] = []) => cells.reduce((it, f, i) => setItemCell(it, f, text[i]!), blankItem(() => `bi_${++n}`));

describe("missingFields", () => {
  it("leaves an empty row alone", () => expect(missingFields(row())).toEqual([]));
  it("wants a name for a row with only a price", () => expect(missingFields(row(["unitPrice"], ["6776"]))).toEqual(["name"]));
  it("takes a brand or model as the name", () => expect(missingFields(row(["model", "unitPrice"], ["MXA920", "10"]))).toEqual([]));
  it("wants a quantity and a price", () => expect(missingFields(row(["name", "quantity"], ["Screen", ""]))).toEqual(["quantity", "unitPrice"]));
  it("lets install hours go without a price", () => expect(missingFields(row(["name", "labourHours"], ["Commissioning", "8"]))).toEqual([]));
});
