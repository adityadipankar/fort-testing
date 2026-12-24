import { describe, expect, it } from "vitest";
import { ITEM_TYPES, guessItemType, guessScreenInches, itemTypeOf, type Product } from "../src";

const p = (name: string, category: Product["category"], more: Partial<Product> = {}) => ({ id: "lib_1", name, category, ...more });

describe("guessItemType", () => {
  it("reads the kind from the name", () => {
    expect(guessItemType(p('65" UHD commercial display', "display"))).toBe("type_display_65");
    expect(guessItemType(p("Interactive 86-inch touch display", "display"))).toBe("type_display_86_touch");
    expect(guessItemType(p("24 port PoE+ switch", "network"))).toBe("type_poe_switch_24");
    expect(guessItemType(p("Ceiling array microphone", "microphone"))).toBe("type_ceiling_mic_array");
    expect(guessItemType(p('10.1" touch panel', "control"))).toBe("type_touch_panel_10");
  });
  it("leaves unclear ones alone", () => {
    expect(guessItemType(p("Display", "display"))).toBeUndefined();
    expect(guessItemType(p('49" display', "display"))).toBeUndefined();
    expect(guessItemType(p("Outdoor 65\" display", "display"))).toBeUndefined();
    expect(guessItemType(p("Switch", "network"))).toBeUndefined();
  });
  it("trusts a type already set, unless it is for another category", () => {
    expect(guessItemType(p("Anything", "display", { itemType: "type_display_55" }))).toBe("type_display_55");
    expect(guessItemType(p("Anything", "speaker", { itemType: "type_display_55" }))).toBeUndefined();
    expect(guessItemType(p("Renamed", "display", { id: "type_display_75" }))).toBe("type_display_75");
  });
  it("reads the screen size", () => {
    expect(guessScreenInches(p('64.5" display', "display"))).toBe(64.5);
    expect(guessScreenInches(p("120 in motorized screen", "screen"))).toBe(120);
    expect(guessScreenInches(p("Display", "display", { screenInches: 55 }))).toBe(55);
    expect(guessItemType(p("Pro display", "display", { screenInches: 55 }))).toBe("type_display_55");
    expect(guessScreenInches(p('6.5" ceiling speaker', "speaker"))).toBeUndefined();
  });
  it("only ever names real types, and knows each built-in by its own name", () => {
    for (const t of ITEM_TYPES) expect(itemTypeOf(guessItemType({ ...t, id: "x" }))?.category).toBe(t.category);
  });
});
