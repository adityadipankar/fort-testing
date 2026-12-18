import { SAMPLE_PRODUCTS, productLookup, sampleDesign, splitRackUnit } from "@signal/core";
import { fetchDeployedVersion, isNewVersion } from "@signal/client";
import { describe, expect, it } from "vitest";
import { freeUnitsFrom } from "../src/pages/OptionPage";
import { match } from "../src/router";

describe("router.match", () => {
  it("matches params and rejects other shapes", () => {
    expect(match("/options/:id", "/options/opt_1")).toEqual({ id: "opt_1" });
    expect(match("/options/:id/bom", "/options/opt_1/bom")).toEqual({ id: "opt_1" });
    expect(match("/options/:id", "/options/opt_1/bom")).toBeNull();
    expect(match("/projects/:id", "/options/x")).toBeNull();
  });
});

describe("freeUnitsFrom", () => {
  const design = sampleDesign();
  const lookup = productLookup(SAMPLE_PRODUCTS);
  const rack = design.racks[0]!;
  it("counts free units downwards from a slot", () => {
    expect(freeUnitsFrom(design, rack.id, rack.sizeU, lookup)).toBe(1); // DSP sits at U17
    expect(freeUnitsFrom(design, rack.id, 11, lookup)).toBe(11);
  });
  it("returns 0 for an occupied unit or unknown rack", () => {
    expect(freeUnitsFrom(design, rack.id, 17, lookup)).toBe(0);
    expect(freeUnitsFrom(design, "nope", 5, lookup)).toBe(0);
  });
  it("counts half-width bays of split units separately", () => {
    let d = splitRackUnit(design, rack.id, 11, lookup);
    d = splitRackUnit(d, rack.id, 10, lookup);
    expect(freeUnitsFrom(d, rack.id, 11, lookup)).toBe(0); // U11 is split: no full-width device
    expect(freeUnitsFrom(d, rack.id, 11, lookup, "left")).toBe(2);
    expect(freeUnitsFrom(d, rack.id, 9, lookup)).toBe(9);
  });
});

import { mergeRecord } from "@signal/client";
describe("mergeRecord (map layout)", () => {
  it("keeps each side's moves and local wins on conflict", () => {
    const base = { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
    const local = { a: { x: 5, y: 5 }, b: { x: 0, y: 0 }, c: { x: 1, y: 1 } };
    const remote = { a: { x: 9, y: 9 }, b: { x: 7, y: 7 } };
    expect(mergeRecord(base, local, remote)).toEqual({ a: { x: 5, y: 5 }, b: { x: 7, y: 7 }, c: { x: 1, y: 1 } });
  });
});

describe("new version check", () => {
  const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("reads the deployed build id", async () => {
    expect(await fetchDeployedVersion("/version.json", reply(200, { version: "abc123" }))).toBe("abc123");
  });
  it("gives null when the file is missing, malformed or unreachable", async () => {
    expect(await fetchDeployedVersion("/version.json", reply(404, {}))).toBeNull();
    expect(await fetchDeployedVersion("/version.json", reply(200, { version: 3 }))).toBeNull();
    const offline = (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch;
    expect(await fetchDeployedVersion("/version.json", offline)).toBeNull();
  });
  it("only flags a different, known build", () => {
    expect(isNewVersion("abc", "def")).toBe(true);
    expect(isNewVersion("abc", "abc")).toBe(false);
    expect(isNewVersion("abc", null)).toBe(false);
    expect(isNewVersion(undefined, "def")).toBe(false);
    expect(isNewVersion("", "def")).toBe(false);
  });
});
