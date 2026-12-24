import { describe, expect, it } from "vitest";
import { deviceIcon, SAMPLE_PRODUCTS } from "../src";

describe("device icons", () => {
  it("goes by the kind of object when there is no product", () => {
    expect(["flat_panel_display", "ptz_camera", "floor_box", "ceiling_speaker"].map((t) => deviceIcon(undefined, t))).toEqual(["display", "camera", "box", "speaker"]);
    expect(deviceIcon(undefined, "something_else")).toBe("device");
  });
  it("goes by the product first", () => {
    expect(deviceIcon(SAMPLE_PRODUCTS.find((p) => p.category === "display"), "floor_box")).toBe("display");
  });
});
