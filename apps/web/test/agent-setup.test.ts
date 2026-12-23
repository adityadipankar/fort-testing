import { describe, expect, it } from "vitest";
import { AGENTS, MCP_URL } from "../src/pages/agentSetup";

describe("Connect your agent", () => {
  it("gives agents that sign in with Rigg only the address", () => {
    const signIn = AGENTS.filter((a) => a.signIn);
    expect(signIn.map((a) => a.id)).toEqual(["chatgpt", "claude"]);
    for (const a of signIn) expect(a.setup("rigg_test"), a.label).toEqual([MCP_URL]);
  });

  it("gives the other agents the server address and the key as a bearer token", () => {
    for (const a of AGENTS.filter((x) => !x.signIn)) {
      const text = a.setup("rigg_test").join("\n");
      expect(text, a.label).toContain(MCP_URL);
      expect(text, a.label).toContain("Bearer rigg_test");
    }
  });

  it("gives Cursor valid JSON", () => {
    const [json] = AGENTS.find((a) => a.id === "cursor")!.setup("rigg_test");
    expect(JSON.parse(json!).mcpServers.rigg).toEqual({ url: MCP_URL, headers: { Authorization: "Bearer rigg_test" } });
  });
});
