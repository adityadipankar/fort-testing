import { describe, expect, it } from "vitest";
import { afterClose, cleanPath, moveTab, placeOf, readSaved, route } from "../src/tabs";

const home = { id: 1, path: "/projects/p1", home: true };
const map = { id: 2, path: "/options/o1", home: false };
const proposal = { id: 3, path: "/proposals/r1", home: false };
const fresh = { id: 4, path: "/projects", home: false };
const tabs = [home, map, proposal, fresh];

describe("placeOf", () => {
  it("knows files from dashboard pages", () => {
    expect(placeOf("/options/o1?comment=2")).toMatchObject({ kind: "flowmap", key: "flowmap:o1", file: true });
    expect(placeOf("/options/o1/cables").key).toBe("flowmap:o1");
    expect(placeOf("/options/o1/bom")).toMatchObject({ kind: "bom", key: "bom:o1" });
    expect(placeOf("/options/o1/versions/v1")).toMatchObject({ kind: "flowmap", key: "version:v1", file: true });
    expect(placeOf("/boms/o1").key).toBe("sheet:o1");
    expect(placeOf("/rooms/x/survey").kind).toBe("survey");
    expect(placeOf("/invoices/i1").kind).toBe("invoice");
    expect(placeOf("/invoices")).toMatchObject({ kind: "page", file: false, label: "Invoices" });
    expect(placeOf("/projects/p1")).toMatchObject({ kind: "project", file: false });
    expect(placeOf("/")).toMatchObject({ kind: "page", label: "Recent" });
  });
});

describe("route", () => {
  it("opens a file from Home, or from another file, in a new tab", () => {
    expect(route(tabs, 1, "/options/o2")).toEqual({ do: "open" });
    expect(route(tabs, 2, "/boms/b1")).toEqual({ do: "open" });
  });
  it("shows the tab a file is already open in", () => {
    expect(route(tabs, 1, "/options/o1")).toEqual({ do: "show", id: 2, go: false });
    expect(route(tabs, 1, "/options/o1?comment=c")).toEqual({ do: "show", id: 2, go: true });
    expect(route(tabs, 2, "/proposals/r1")).toEqual({ do: "show", id: 3, go: false });
  });
  it("keeps a flowmap's BOM apart from the flowmap", () => {
    expect(route(tabs, 1, "/options/o1/bom")).toEqual({ do: "open" });
  });
  it("turns a new tab into the file picked in it", () => {
    expect(route(tabs, 4, "/options/o2")).toEqual({ do: "here" });
  });
  it("takes a file's way back to the dashboard to Home", () => {
    expect(route(tabs, 2, "/projects/p1")).toEqual({ do: "show", id: 1, go: true });
    expect(route(tabs, 4, "/projects/p1")).toEqual({ do: "here" });
  });
});

describe("the tab list", () => {
  it("keeps Home first when tabs move", () => {
    expect(moveTab(tabs, 4, 0).map((t) => t.id)).toEqual([1, 4, 2, 3]);
    expect(moveTab(tabs, 2, 9).map((t) => t.id)).toEqual([1, 3, 4, 2]);
    expect(moveTab(tabs, 1, 2)).toBe(tabs);
  });
  it("shows the neighbour of a closed tab", () => {
    expect(afterClose([1, 2, 3], 2)).toBe(3);
    expect(afterClose([1, 2, 3], 3)).toBe(2);
    expect(afterClose([1], 1)).toBeNull();
  });
});

describe("addresses and saved tabs", () => {
  it("accepts only addresses inside the app", () => {
    expect(cleanPath("/options/1?a=b#c")).toBe("/options/1?a=b#c");
    for (const bad of ["//evil.test/x", "/\\evil.test", "https://evil.test/", "javascript:alert(1)", "options/1", 7, null]) expect(cleanPath(bad)).toBeNull();
  });
  it("reads back what it can", () => {
    expect(readSaved({ tabs: [{ path: "/options/1", title: "Map" }, { path: "https://evil.test" }, null, { path: "/boms/2" }], active: 2 })).toEqual({
      tabs: [{ path: "/options/1", title: "Map" }, { path: "/boms/2", title: null }],
      active: 2,
    });
    expect(readSaved({ tabs: "x", active: 9 })).toEqual({ tabs: [], active: 0 });
    expect(readSaved(null)).toEqual({ tabs: [], active: 0 });
  });
});
