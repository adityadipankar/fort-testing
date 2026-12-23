import { describe, expect, it } from "vitest";
import { AGENTS, MCP_URL } from "../src/pages/agentSetup";

describe("Connect your agent", () => {
  it("gives every agent the server address and the key as a bearer token", () => {
    for (const a of AGENTS) {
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
