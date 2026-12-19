import { describe, expect, it } from "vitest";
import { RoomDesign, productLookup, validateDesign, type Connection, type DeviceObject, type PortSpec } from "../src";

const none = productLookup([]);
const port = (name: string, signal: PortSpec["signal"], direction: PortSpec["direction"]) => ({ id: name, name, signal, direction });
const obj = (id: string, objectType: string, ports: ReturnType<typeof port>[]): DeviceObject =>
  ({ id, ref: id.toUpperCase(), name: id, objectType, placement: { kind: "room" }, notes: "", media: [], bomQuantity: 1, ports }) as DeviceObject;
const cn = (id: string, from: [string, string], to: [string, string]): Connection => ({
  id,
  from: { objectId: from[0], portId: from[1] },
  to: { objectId: to[0], portId: to[1] },
  cable: { productId: "x" },
  note: "",
});
const design = (objects: DeviceObject[], connections: Connection[]) => RoomDesign.parse({ objects, connections });
const codes = (d: RoomDesign) => validateDesign(d, none).map((i) => i.code);

const display = () => obj("fp", "flat_panel_display", [port("HDMI 1", "hdmi", "in"), port("RS-232", "rs232", "bidirectional"), port("Power", "power", "in")]);
const player = () => obj("pl", "wall_object", [port("HDMI OUT", "hdmi", "out"), port("SDI OUT", "sdi", "out")]);
const outlet = () => obj("pd", "power_duplex", [port("Power IN", "power", "in"), port("Outlet 1", "power", "out"), port("Outlet 2", "power", "out")]);

describe("flowmap checks", () => {
  it("errors on a signal mismatch and marks both ports", () => {
    const d = design([display(), player()], [cn("c1", ["pl", "SDI OUT"], ["fp", "HDMI 1"])]);
    const i = validateDesign(d, none).find((x) => x.code === "signal_mismatch")!;
    expect(i.severity).toBe("error");
    expect(i.group).toBe("wiring");
    expect(i.message).toContain("SDI to HDMI");
    expect(i.ports).toEqual(["pl/SDI OUT", "fp/HDMI 1"]);
  });

  it("errors on a port used twice, naming the port", () => {
    const d = design([display(), player()], [cn("c1", ["pl", "HDMI OUT"], ["fp", "HDMI 1"]), cn("c2", ["pl", "HDMI OUT"], ["fp", "RS-232"])]);
    const i = validateDesign(d, none).find((x) => x.code === "port_reused")!;
    expect(i.message).toBe("PL HDMI OUT has 2 cables on one port");
    expect(i.refs).toEqual(["pl", "c1", "c2"]);
  });

  it("warns about a device with nothing connected, but not a power outlet", () => {
    expect(codes(design([display(), outlet()], [])).filter((c) => c !== "no_product")).toEqual(["unconnected"]);
  });

  it("warns when a display has no signal coming in", () => {
    const d = design([display(), outlet()], [cn("c1", ["pd", "Outlet 1"], ["fp", "Power"])]);
    const i = validateDesign(d, none).find((x) => x.code === "no_input")!;
    expect(i.ports).toEqual(["fp/HDMI 1"]);
  });

  it("warns about an unpowered device until its power input is connected", () => {
    const signalOnly = design([display(), player(), outlet()], [cn("c1", ["pl", "HDMI OUT"], ["fp", "HDMI 1"])]);
    const i = validateDesign(signalOnly, none).find((x) => x.code === "unpowered")!;
    expect(i.group).toBe("power");
    expect(i.ports).toEqual(["fp/Power"]);
    const powered = design([display(), player(), outlet()], [cn("c1", ["pl", "HDMI OUT"], ["fp", "HDMI 1"]), cn("c2", ["pd", "Outlet 1"], ["fp", "Power"])]);
    expect(codes(powered)).not.toContain("unpowered");
    expect(codes(powered)).not.toContain("no_input");
  });

  it("a PoE-only device needs a PoE source, not just a network port", () => {
    const mic = obj("mi", "ceiling_mic_array", [port("PoE", "poe", "in")]);
    const lan = obj("sw", "network_switch", [port("LAN", "ethernet", "bidirectional"), port("PoE 1", "poe", "out")]);
    const viaLan = design([mic, lan], [cn("c1", ["sw", "LAN"], ["mi", "PoE"])]);
    expect(validateDesign(viaLan, none).find((x) => x.code === "unpowered")?.message).toContain("PoE");
    const viaPoe = design([mic, lan], [cn("c1", ["sw", "PoE 1"], ["mi", "PoE"])]);
    expect(codes(viaPoe)).not.toContain("unpowered");
    // Its network port carries the audio out, so it isn't "sending nowhere".
    expect(codes(viaPoe)).not.toContain("no_output");
  });

  it("warns when a camera's output goes nowhere", () => {
    const cam = obj("ca", "ptz_camera", [port("HDMI OUT", "hdmi", "out"), port("Power", "power", "in")]);
    const d = design([cam, outlet()], [cn("c1", ["pd", "Outlet 1"], ["ca", "Power"])]);
    expect(codes(d)).toContain("no_output");
  });

  it("warns about a cable without a type", () => {
    const c = cn("c1", ["pl", "HDMI OUT"], ["fp", "HDMI 1"]);
    c.cable = {};
    const i = validateDesign(design([display(), player()], [c]), none).find((x) => x.code === "no_cable")!;
    expect(i.group).toBe("cables");
    expect(i.message).toContain("no cable type");
  });
});
