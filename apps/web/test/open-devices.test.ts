import { describe, expect, it } from "vitest";
import { withDevice } from "../src/editor/openDevices";

describe("withDevice", () => {
  it("keeps the other devices open when one is opened or collapsed", () => {
    expect(withDevice(["a"], "b", true)).toEqual(["a", "b"]);
    expect(withDevice(["a", "b"], "a", false)).toEqual(["b"]);
  });
  it("returns the same list when nothing changes", () => {
    const ids = ["a"];
    expect(withDevice(ids, "a", true)).toBe(ids);
    expect(withDevice(ids, "b", false)).toBe(ids);
  });
});
