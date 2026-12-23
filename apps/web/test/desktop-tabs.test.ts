import { describe, expect, it } from "vitest";
import { fileOf, leavesFile } from "../src/desktopTabs";

describe("fileOf", () => {
  it("names the file an address shows", () => {
    expect(fileOf("/options/o1/bom")).toBe("options/o1");
    expect(fileOf("/options/o1?comment=2")).toBe("options/o1");
    expect(fileOf("/options/o1/versions/v1")).toBe("versions/v1");
    expect(fileOf("/rooms/r1/survey")).toBe("rooms/r1");
    for (const page of ["/", "/projects/p1", "/invoices", "/team/people"]) expect(fileOf(page)).toBeNull();
  });
});

describe("leavesFile", () => {
  it("hands over only when the file changes", () => {
    expect(leavesFile("/options/o1", "/options/o1/bom")).toBe(false);
    expect(leavesFile("/", "/projects/p1")).toBe(false);
    expect(leavesFile("/projects/p1", "/options/o1")).toBe(true);
    expect(leavesFile("/options/o1", "/proposals/r1")).toBe(true);
    expect(leavesFile("/options/o1", "/")).toBe(true);
    expect(leavesFile("/options/o1", "/options/o1/versions/v1")).toBe(true);
  });
});
