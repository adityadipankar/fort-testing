/** Rigg's MCP server (apps/api/src/mcp.ts), which AI agents connect to with a team API key. */
export const MCP_URL = "https://api.rigg.design/mcp";
/** Stands in for the key until one is made. */
export const KEY_PLACEHOLDER = "rigg_…";

export type AgentId = "claude-code" | "claude" | "codex" | "cursor";

/**
 * How each agent takes a remote MCP server with a fixed key (checked against
 * their docs, 2026-12-23). ChatGPT on the web is missing because it only takes
 * servers with an OAuth sign-in, which ours doesn't have.
 */
export const AGENTS: { id: AgentId; label: string; how: string; note?: string; setup: (key: string) => string[] }[] = [
  {
    id: "claude-code",
    label: "Claude Code",
    how: "Run this in your terminal.",
    // --header takes every value after it, so it goes last.
    setup: (key) => [`claude mcp add --transport http --scope user rigg ${MCP_URL} --header "Authorization: Bearer ${key}"`],
  },
  {
    id: "claude",
    label: "Claude",
    note: "Claude is still rolling this out. If Add custom connector has no Request headers section, your account doesn't have it yet.",
    how: "In Claude's connector settings, add a custom connector with the address below. Choose No sign-in, then add a request header named authorization with the second value.",
    setup: (key) => [MCP_URL, `Bearer ${key}`],
  },
  {
    id: "codex",
    label: "ChatGPT desktop and Codex",
    note: "ChatGPT in the browser can't connect to Rigg yet.",
    how: "Add this to the file ~/.codex/config.toml, then restart the app.",
    setup: (key) => [`[mcp_servers.rigg]\nurl = "${MCP_URL}"\nhttp_headers = { "Authorization" = "Bearer ${key}" }`],
  },
  {
    id: "cursor",
    label: "Cursor",
    how: "Add this to the file ~/.cursor/mcp.json.",
    setup: (key) => [JSON.stringify({ mcpServers: { rigg: { url: MCP_URL, headers: { Authorization: `Bearer ${key}` } } } }, null, 2)],
  },
];
