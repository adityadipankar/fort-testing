import { afterEach, describe, expect, it, vi } from "vitest";
import { fileLinkProps, openFile } from "../src/router";

const stub = (userAgent: string) => {
  const open = vi.fn();
  const pushState = vi.fn();
  vi.stubGlobal("navigator", { userAgent });
  vi.stubGlobal("window", { open });
  vi.stubGlobal("location", { origin: "https://app.rigg.design", pathname: "/", search: "" });
  vi.stubGlobal("history", { state: { idx: 0 }, pushState, replaceState: vi.fn() });
  vi.stubGlobal("sessionStorage", { setItem: vi.fn(), getItem: () => null });
  return { open, pushState };
};
const click = (over: object = {}) => ({ metaKey: false, ctrlKey: false, shiftKey: false, button: 0, detail: 1, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...over }) as unknown as React.MouseEvent;

afterEach(() => vi.unstubAllGlobals());

describe("openFile", () => {
  it("opens a new tab in a browser and leaves the page alone", () => {
    const { open, pushState } = stub("Mozilla/5.0 Chrome/140");
    openFile("/options/o1/bom");
    expect(open).toHaveBeenCalledWith("https://app.rigg.design/options/o1/bom", "_blank", "noopener");
    expect(pushState).not.toHaveBeenCalled();
  });
  it("goes through navigate in the Mac app, which has tabs of its own", () => {
    const { open, pushState } = stub("Mozilla/5.0 RiggStudioDesktop/1.1.1");
    openFile("/options/o1");
    expect(open).not.toHaveBeenCalled();
    expect(pushState).toHaveBeenCalled();
  });
});

describe("fileLinkProps", () => {
  it("opens one tab for a click, none for the second half of a double-click, and leaves Cmd+click to the browser", () => {
    const { open } = stub("Mozilla/5.0 Chrome/140");
    const { onClick } = fileLinkProps("/invoices/i1");
    onClick(click());
    onClick(click({ detail: 2 }));
    expect(open).toHaveBeenCalledTimes(1);
    const cmd = click({ metaKey: true });
    onClick(cmd);
    expect(cmd.preventDefault).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledTimes(1);
  });
});
