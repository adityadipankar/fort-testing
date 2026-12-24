import { describe, expect, it } from "vitest";
import { clean, defaultConsent, isLiveHost, needsOptIn, normalizePath, track, identify } from "../src";

describe("consent region", () => {
  it("asks EEA, UK and Swiss visitors first", () => {
    for (const tz of ["Europe/Berlin", "Europe/London", "Europe/Zurich", "Europe/Dublin", "Atlantic/Canary", "Asia/Nicosia"]) expect(needsOptIn(tz)).toBe(true);
  });
  it("doesn't elsewhere", () => {
    for (const tz of ["Asia/Kolkata", "America/New_York", "Europe/Moscow", "Europe/Istanbul", "Australia/Sydney", undefined]) expect(needsOptIn(tz)).toBe(false);
  });
  it("starts denied where opt-in applies or the browser sends GPC", () => {
    expect(defaultConsent({ timeZone: "Europe/Paris" })).toBe("denied");
    expect(defaultConsent({ timeZone: "Asia/Kolkata", gpc: true })).toBe("denied");
    expect(defaultConsent({ timeZone: "Asia/Kolkata" })).toBe("granted");
  });
});

describe("hosts", () => {
  it("only sends from the real domains", () => {
    expect(isLiveHost("rigg.design")).toBe(true);
    expect(isLiveHost("app.rigg.design")).toBe(true);
    expect(isLiveHost("localhost")).toBe(false);
    expect(isLiveHost("signal-survey-demo-git-x.vercel.app")).toBe(false);
    expect(isLiveHost("rigg.design.evil.test")).toBe(false);
  });
});

describe("clean", () => {
  it("drops emails and empty values, trims long strings", () => {
    expect(clean({ a: "x@y.com", b: "", c: undefined, d: null, e: 3, f: false, g: "z".repeat(150) })).toEqual({ e: 3, f: false, g: "z".repeat(100) });
  });
});

describe("normalizePath", () => {
  it("replaces record ids", () => {
    expect(normalizePath("/options/opt_123/bom")).toBe("/options/:id/bom");
    expect(normalizePath("/options/opt_123/bom/bom_4")).toBe("/options/:id/bom/:id");
    expect(normalizePath("/projects/prj_9")).toBe("/projects/:id");
    expect(normalizePath("/library/items/prd_1")).toBe("/library/items/:id");
    expect(normalizePath("/rooms/r1/survey")).toBe("/rooms/:id/survey");
    expect(normalizePath("/review/tok")).toBe("/review/:id");
    expect(normalizePath("/proposals/pr_1")).toBe("/proposals/:id");
    expect(normalizePath("/p/secret")).toBe("/p/:id");
    expect(normalizePath("/pricing")).toBe("/pricing");
    expect(normalizePath("/")).toBe("/");
  });
});

describe("before init", () => {
  it("does nothing (no window, no ids)", () => {
    expect(() => track("x", { a: 1 })).not.toThrow();
    expect(() => identify("usr_1", { plan: "pro" })).not.toThrow();
  });
});
