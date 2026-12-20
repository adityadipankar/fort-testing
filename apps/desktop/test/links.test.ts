import { describe, expect, it } from "vitest";
import { classify, DEFAULT_APP_URL, userAgent } from "../src/links";

describe("classify", () => {
  const app = DEFAULT_APP_URL;
  it("keeps the app's own pages in the window", () => {
    expect(classify("https://app.rigg.design/projects/abc", app)).toBe("app");
    expect(classify("https://rigg.design/api/auth/google/callback?code=x", app)).toBe("app");
  });
  it("lets Google sign-in load in the window", () => {
    expect(classify("https://accounts.google.com/o/oauth2/v2/auth?x=1", app)).toBe("sign-in");
    expect(classify("http://accounts.google.com/", app)).toBe("external");
  });
  it("sends everything else to the browser", () => {
    expect(classify("https://customer-portal.paddle.com/x", app)).toBe("external");
    expect(classify("https://www.rigg.design/", app)).toBe("external");
    expect(classify("mailto:hey@rigg.design", app)).toBe("external");
    expect(classify("http://app.rigg.design/", app)).toBe("external");
  });
  it("refuses other schemes and junk", () => {
    expect(classify("file:///etc/passwd", app)).toBe("blocked");
    expect(classify("javascript:alert(1)", app)).toBe("blocked");
    expect(classify("not a url", app)).toBe("blocked");
  });
  it("allows a local dev server", () => {
    expect(classify("http://localhost:5173/x", "http://localhost:5173/")).toBe("app");
    expect(classify("https://app.rigg.design/", "http://localhost:5173/")).toBe("external");
  });
});

describe("userAgent", () => {
  it("drops the Electron token and adds ours", () => {
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) rigg-desktop/1.0.0 Chrome/142.0.0.0 Electron/45.8.2 Safari/537.36";
    expect(userAgent(ua, "1.0.0")).toBe(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 RiggStudioDesktop/1.0.0",
    );
  });
});
