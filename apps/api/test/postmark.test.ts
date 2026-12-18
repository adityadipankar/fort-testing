import { afterEach, describe, expect, it, vi } from "vitest";
import { postmarkMailer } from "../src/mail";

afterEach(() => vi.unstubAllGlobals());

describe("postmarkMailer", () => {
  it("posts the email to Postmark with the server token", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await postmarkMailer("tok", { email: "hey@rigg.design", name: "RiggStudio" })({ to: "a@b.test", toName: "Ana", subject: "Hi", text: "t", html: "<p>h</p>" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.postmarkapp.com/email");
    expect((init.headers as Record<string, string>)["X-Postmark-Server-Token"]).toBe("tok");
    expect(JSON.parse(init.body as string)).toMatchObject({ From: '"RiggStudio" <hey@rigg.design>', To: '"Ana" <a@b.test>', Subject: "Hi", HtmlBody: "<p>h</p>", TextBody: "t", MessageStream: "outbound" });
  });

  it("throws when Postmark refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"ErrorCode":400}', { status: 422 })));
    await expect(postmarkMailer("tok")({ to: "a@b.test", subject: "Hi", text: "t", html: "h" })).rejects.toThrow(/Postmark refused/);
  });
});
