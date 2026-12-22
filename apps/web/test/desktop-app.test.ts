import { describe, expect, it } from "vitest";
import { desktopApp, desktopAuthLink } from "../src/desktopApp";

describe("desktopApp", () => {
  it("tells the Mac app's versions from a browser", () => {
    expect(desktopApp("Chrome/142.0.0.0 Safari/537.36", undefined)).toBeNull();
    expect(desktopApp("Safari/537.36 RiggStudioDesktop/1.0.2", {})).toBe("outdated");
    expect(desktopApp("Safari/537.36 RiggStudioDesktop/1.0.3", { browserSignIn: true })).toBe("current");
  });
});

describe("desktopAuthLink", () => {
  it("passes on only the sign-in's result", () => {
    expect(desktopAuthLink("?google_code=a-b_c&x=1")).toBe("riggstudio://auth?google_code=a-b_c");
    expect(desktopAuthLink("?auth_error=No+luck")).toBe("riggstudio://auth?auth_error=No+luck");
    expect(desktopAuthLink("?x=1")).toBeNull();
    expect(desktopAuthLink("")).toBeNull();
  });
});
