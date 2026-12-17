import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hibpBreached } from "../src/breach";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex").toUpperCase();

describe("hibpBreached", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends only the 5-character hash prefix and matches the suffix", async () => {
    const hash = sha1("hunter2 hunter2 hunter2");
    const fetch = vi.fn(async () => new Response(`0000000000000000000000000000000000A:0\r\n${hash.slice(5)}:42\r\n`));
    vi.stubGlobal("fetch", fetch);
    expect(await hibpBreached("hunter2 hunter2 hunter2")).toBe(true);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`);
    expect(url).not.toContain(hash.slice(5));
    expect((init.headers as Record<string, string>)["Add-Padding"]).toBe("true");
  });

  it("ignores padding entries and unknown suffixes", async () => {
    const hash = sha1("a fresh phrase");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(`${hash.slice(5)}:0\r\nFFFFF:3`)));
    expect(await hibpBreached("a fresh phrase")).toBe(false);
  });

  it("fails open when the service is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await hibpBreached("anything at all here")).toBe(false);
  });
});
