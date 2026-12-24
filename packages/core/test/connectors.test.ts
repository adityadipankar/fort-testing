import { describe, expect, it } from "vitest";
import {
  Product,
  RoomDesign,
  acceptLibraryChanges,
  assignProduct,
  cableSchedule,
  catalogFacts,
  connectorOf,
  deviceType,
  itemTypeOf,
  keepConnectors,
  libraryChanges,
  matchPorts,
  packageContent,
  portGroups,
  setTypeConnector,
  typePorts,
  usualTypeConnector,
  withConnector,
  type PortSpec,
} from "../src";

const port = (name: string, signal: PortSpec["signal"], direction: PortSpec["direction"], connector?: string): PortSpec => ({ name, signal, direction, ...(connector ? { connector } : {}) });
const display = itemTypeOf("type_display_65")!;
const codec = Product.parse({ id: "codec", name: "Codec", brand: "Acme", model: "C1", category: "dsp", ports: [port("HDMI IN 1", "hdmi", "in"), port("LAN", "ethernet", "bidirectional")] });
const obj = (id: string, productId: string, ports: object[]) => ({ id, ref: `D-${id}`, name: id, objectType: "wall_object", placement: { kind: "room" }, productId, ports });
const room = () =>
  RoomDesign.parse({
    products: { codec, [display.id]: display },
    objects: [
      obj("a", "codec", [{ id: "a1", ...port("HDMI IN 1", "hdmi", "in") }, { id: "a2", ...port("LAN", "ethernet", "bidirectional", "etherCON") }]),
      obj("b", display.id, [{ id: "b1", ...port("RS-232", "rs232", "bidirectional") }, { id: "b2", ...port("LAN", "ethernet", "bidirectional") }]),
    ],
    connections: [{ id: "c", from: { objectId: "a", portId: "a2" }, to: { objectId: "b", portId: "b2" }, cable: {} }],
  });
const lookup = (id: string) => ({ codec, [display.id]: display })[id];

describe("connectors", () => {
  it("goes by the port, then its name, then the type, then the signal", () => {
    const serial = port("RS-232", "rs232", "bidirectional");
    expect(connectorOf(serial)).toBe("Terminal block");
    expect(connectorOf(serial, display)).toBe("DE-9");
    const team = setTypeConnector(undefined, "display", "rs232:bidirectional", "3.5 mm jack");
    expect(connectorOf(serial, display, team)).toBe("3.5 mm jack");
    expect(connectorOf(withConnector(serial, "RJ45"), display, team)).toBe("RJ45");
    expect(connectorOf(port("USB-C IN", "usb", "in"), display)).toBe("USB-C");
    expect(connectorOf(port("RF IN", "other", "in"))).toBeUndefined();
  });

  it("keeps only what differs from Rigg in a team's settings", () => {
    const team = setTypeConnector({ display: { heightMm: 1500 } }, "display", "hdmi:in", "Mini HDMI");
    expect(team).toEqual({ display: { heightMm: 1500, connectors: { "hdmi:in": "Mini HDMI" } } });
    expect(setTypeConnector(team, "display", "hdmi:in", usualTypeConnector("display", "hdmi:in"))).toEqual({ display: { heightMm: 1500 } });
    expect(typePorts(deviceType("display")!).map((p) => p.way)).toContain("hdmi:in");
  });

  it("sets numbered ports together until one differs", () => {
    const ports = [1, 2, 3].map((n) => port(`HDMI IN ${n}`, "hdmi", "in"));
    expect(portGroups(ports).map((g) => g.label)).toEqual(["HDMI IN 1–3"]);
    expect(portGroups([ports[0]!, withConnector(ports[1]!, "BNC"), ports[2]!]).map((g) => g.ports.length)).toEqual([2, 1]);
  });

  it("says both ends in the cable schedule and in new packages", () => {
    const [row] = cableSchedule(room(), lookup);
    expect([row!.from.connector, row!.to.connector]).toEqual(["etherCON", "RJ45"]);
    const doc = { paper: "A3", unit: "mm", title: "", parts: [] } as const;
    expect(packageContent({ doc: { ...doc, parts: [] }, project: { name: "P" }, companyName: "C", rooms: [], options: [], lookup }).connectors).toBe(true);
  });

  it("moves cables to the port that does the same job when a product changes", () => {
    const other = Product.parse({ id: "x", name: "X", category: "dsp", ports: [port("Network", "ethernet", "bidirectional", "RJ45"), port("Aux", "analog_audio", "in")] });
    let n = 0;
    const { design, removedConnectionIds } = assignProduct(room(), "a", other, () => `new${++n}`);
    expect(removedConnectionIds).toEqual([]);
    expect(design.objects[0]!.ports).toEqual([{ ...other.ports[0], id: "a2" }, { ...other.ports[1], id: "new1" }]);
    const none = Product.parse({ id: "y", name: "Y", category: "dsp", ports: [port("Aux", "analog_audio", "in")] });
    expect(assignProduct(room(), "a", none, () => "n").removedConnectionIds).toEqual(["c"]);
    expect(matchPorts([], other.ports, new Set()).ports[0]!.connector).toBe("RJ45");
  });

  it("offers a catalog item's new ports to the flowmaps that use it", () => {
    const item = { ...codec, ports: [port("LAN", "ethernet", "bidirectional", "etherCON")] };
    const update = { productId: "codec", item, before: codec };
    expect(libraryChanges(room(), [update])[0]!.changes).toEqual([{ attribute: "ports", label: "Ports", from: "HDMI IN 1, LAN", to: "LAN (etherCON)" }]);
    const next = acceptLibraryChanges(room(), update, ["ports"]);
    expect(next.objects[0]!.ports).toEqual([{ ...item.ports[0], id: "a2" }]);
    expect(next.objects[1]).toEqual(room().objects[1]);
  });

  it("puts back connectors an older app dropped, but not on another product", () => {
    const saved = room();
    const strip = (d: RoomDesign): RoomDesign => ({ ...d, objects: d.objects.map((o) => ({ ...o, ports: o.ports.map((p) => withConnector(p, undefined)) })) });
    expect(keepConnectors(saved, strip(saved)).objects).toEqual(saved.objects);
    const swapped = strip({ ...saved, objects: saved.objects.map((o) => ({ ...o, productId: display.id })) });
    expect(keepConnectors(saved, swapped).objects[0]!.ports[1]!.connector).toBeUndefined();
  });

  it("shares listed connectors with the Rigg catalog, never typed ones", () => {
    const p = Product.parse({ ...codec, brand: "Shure", ports: [port("LAN", "ethernet", "in", "etherCON"), port("AUX", "other", "in", "Client's own plug")] });
    expect(catalogFacts(p)!.ports).toEqual([port("LAN", "ethernet", "in", "etherCON"), port("AUX", "other", "in")]);
  });
});
