import { describe, expect, it } from "vitest";
import { FloorPlan, placeOnPlan, placeOnWall, planDevices, planElevations, planWalls, RoomDesign, SAMPLE_PRODUCTS, type Placing, type Product } from "../src";

const lectern: Product = { ...SAMPLE_PRODUCTS[0]!, id: "p_lectern", category: "accessory", name: "Lectern", itemType: "type_lectern", ports: [], widthMm: undefined, depthMm: undefined, heightMm: undefined, screenInches: undefined } as Product;
const wallRack: Product = { ...lectern, id: "p_rack", category: "rack", name: "Wall rack", itemType: "type_rack_12u_wall" } as Product;
const lookup = (id: string) => [lectern, wallRack].find((p) => p.id === id);
const obj = (id: string, objectType: string, x: object = {}) => ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" as const }, ...x });
const room = [[100, 100], [700, 100], [700, 500], [100, 500]].map(([x, y]) => ({ x: x!, y: y! }));
/** 6 by 4 m, at 10 mm to a unit. */
const plan = FloorPlan.parse({ key: "k", width: 1000, height: 800, crop: { x: 0, y: 0, width: 1000, height: 800 }, mmPerUnit: 10, room, front: 0 });
const design = RoomDesign.parse({
  racks: [{ id: "rk", ref: "RK-01", name: "Rack", sizeU: 20 }],
  objects: [obj("lec", "wall_object", { productId: "p_lectern" }), obj("box", "floor_box"), obj("cart", "floor_object", { bomQuantity: 2 })],
});
const put = (now: Placing, key: string, x: number, y: number, angle = 0) => placeOnPlan(now, key, { x, y, angle }, 30, lookup);
const walls = (now: Placing, held?: { key: string; wall: string }) => planElevations(now.plan, now.design, lookup, undefined, held).walls;
const seen = (now: Placing) => walls(now).map((w) => [w.key, w.devices.map((d) => [d.id, d.xMm, d.awayMm, d.height])]);
const wallOf = (now: Placing, key: string) => planWalls(now.plan, now.design).find((w) => w.key === key)!;
const at = (now: Placing, key: string) => planDevices(now.plan, now.design, lookup).placed.find((p) => p.key === key)!;

describe("what stands on the floor", () => {
  it("shows a rack on the wall it is against, standing on the floor at its real size", () => {
    const [w] = walls(put({ plan, design }, "rk", 110, 300));
    const d = w!.devices[0]!;
    expect([w!.key, d.awayMm, d.height, d.size!.w, d.size!.h, d.heightMm]).toEqual(["left", 0, "floor", 559, 989, 495]);
  });

  it("shows a lectern on the nearest wall with how far off it is, and never hangs it", () => {
    const now = put({ plan, design }, "lec", 300, 250);
    // 24 × 20 in: its back is 1500 mm less half of 508 from the front wall.
    expect(seen(now)).toEqual([["front", [["lec", 2000, 1246, "floor"]]]]);
    const near = put({ plan, design }, "lec", 300, 120);
    expect(seen(near)).toEqual([["front", [["lec", 2000, 0, "floor"]]]]);
    expect(near.design.objects[0]).toEqual(design.objects[0]);
  });

  it("is as wide as it looks from in front of the wall", () => {
    expect(walls(put({ plan, design }, "lec", 300, 250, 90))[0]!.devices[0]!.size!.w).toBe(508);
  });

  it("leaves out floor boxes, and what is outside the room or not on the plan", () => {
    expect(seen(put(put({ plan, design }, "box", 300, 250), "rk", 850, 300))).toEqual([]);
  });

  it("shows each unit by itself", () => {
    const now = put(put({ plan, design }, "cart", 250, 200), "cart#2", 550, 450);
    expect(walls(now).map((w) => [w.key, w.devices.map((d) => [d.id, d.unit, d.quantity])])).toEqual([["front", [["cart", 1, 1]]], ["back", [["cart", 2, 1]]]]);
  });

  it("keeps its distance when moved along its wall, and goes against another one", () => {
    let now = put({ plan, design }, "lec", 300, 250, 10);
    const was = at(now, "lec");
    now = placeOnWall(now, wallOf(now, "front"), "lec", { alongWallMm: 3000 }, lookup);
    expect(at(now, "lec")).toMatchObject({ x: 400, y: was.y, angle: 10 });
    now = placeOnWall(now, wallOf(now, "back"), "lec", { alongWallMm: 1000 }, lookup);
    expect(seen(now)).toEqual([["back", [["lec", 1000, 0, "floor"]]]]);
    expect(now.design.objects[0]!.mount).toBeUndefined();
  });

  it("stays on the wall it is dragged on until it is let go", () => {
    const now = put({ plan, design }, "lec", 650, 250);
    expect(walls(now).map((w) => w.key)).toEqual(["right"]);
    expect(walls(now, { key: "lec", wall: "front" }).map((w) => w.key)).toEqual(["front"]);
  });

  it("doesn't stand a wall rack on the floor", () => {
    const d = { ...design, racks: design.racks.map((r) => ({ ...r, productId: "p_rack" })) };
    expect(walls(put({ plan, design: d }, "rk", 110, 300))[0]!.devices[0]).toMatchObject({ height: "none", heightMm: 1200 });
  });
});
