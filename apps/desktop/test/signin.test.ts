import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEFAULT_APP_URL as APP } from "../src/links";
import { createGoogleSignIn, isGoogleStart, readReturn } from "../src/signin";

const START = "https://app.rigg.design/api/auth/google";
const ok = (session: unknown = { user: { onboarded: true } }) => new Response(JSON.stringify({ session }), { status: 200 });

describe("isGoogleStart", () => {
  it("catches only the app's own Google link", () => {
    expect(isGoogleStart(START, APP)).toBe(true);
    expect(isGoogleStart(`${START}?invite=abc`, APP)).toBe(true);
    expect(isGoogleStart("https://rigg.design/api/auth/google", APP)).toBe(true);
    expect(isGoogleStart(`${START}/callback?code=x`, APP)).toBe(false);
    expect(isGoogleStart("https://evil.test/api/auth/google", APP)).toBe(false);
  });
});

describe("readReturn", () => {
  it("reads a code or an error, and nothing else", () => {
    expect(readReturn("riggstudio://auth?google_code=abc")).toEqual({ code: "abc" });
    expect(readReturn("riggstudio://auth/?auth_error=No%20luck")).toEqual({ error: "No luck" });
    expect(readReturn("riggstudio://auth")).toBeNull();
    expect(readReturn("riggstudio://other?google_code=abc")).toBeNull();
    expect(readReturn("https://auth/?google_code=abc")).toBeNull();
    expect(readReturn("junk")).toBeNull();
  });
});

describe("createGoogleSignIn", () => {
  it("opens the browser with a challenge and swaps the code with its verifier", async () => {
    let sent: { url: string; body: { code: string; verifier: string } } | null = null;
    const g = createGoogleSignIn(APP, async (url, init) => {
      sent = { url, body: JSON.parse(String(init.body)) };
      return ok();
    });
    const to = new URL(g.start(`${START}?invite=inv1`));
    expect(to.origin + to.pathname).toBe(START);
    expect(to.searchParams.get("client")).toBe("app");
    expect(to.searchParams.get("invite")).toBe("inv1");
    expect(to.searchParams.get("return")).toBe("https://app.rigg.design/desktop-auth");
    expect(await g.finish("riggstudio://auth?google_code=abc")).toBe("https://app.rigg.design/?signed_in=google");
    expect(sent!.url).toBe(`${START}/exchange`);
    expect(sent!.body.code).toBe("abc");
    expect(createHash("sha256").update(sent!.body.verifier).digest("base64url")).toBe(to.searchParams.get("challenge"));
    // The link works once.
    expect(await g.finish("riggstudio://auth?google_code=abc")).toBeNull();
  });
  it("marks a new account", async () => {
    const g = createGoogleSignIn(APP, async () => ok({ user: { onboarded: false } }));
    g.start(START);
    expect(await g.finish("riggstudio://auth?google_code=abc")).toBe("https://app.rigg.design/?signed_in=google_signup");
  });
  it("ignores links it didn't ask for", async () => {
    const g = createGoogleSignIn(APP, async () => { throw new Error("must not be called"); });
    expect(await g.finish("riggstudio://auth?google_code=evil")).toBeNull();
  });
  it("says what went wrong on the sign-in page", async () => {
    let t = 0;
    const g = createGoogleSignIn(APP, async () => new Response("{}", { status: 401 }), () => t);
    const error = async (link: string) => new URL((await g.finish(link))!).searchParams.get("auth_error");
    g.start(START);
    expect(await error("riggstudio://auth?google_code=abc")).toMatch(/expired/);
    g.start(START);
    expect(await error("riggstudio://auth?auth_error=Google+sign-in+was+cancelled.")).toBe("Google sign-in was cancelled.");
    g.start(START);
    t = 11 * 60 * 1000;
    expect(await error("riggstudio://auth?google_code=abc")).toMatch(/expired/);
    const down = createGoogleSignIn(APP, async () => { throw new TypeError("offline"); });
    down.start(START);
    expect(await down.finish("riggstudio://auth?google_code=abc")).toMatch(/auth_error=Couldn/);
  });
});
