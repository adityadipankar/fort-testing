/** Rigg's MCP server (apps/api/src/mcp.ts), which AI agents connect to by signing in with Rigg or with a team API key. */
export const MCP_URL = "https://api.rigg.design/mcp";
/** Stands in for the key until one is made. */
export const KEY_PLACEHOLDER = "rigg_…";

export type AgentId = "chatgpt" | "claude" | "claude-code" | "codex" | "cursor";

export interface Agent {
  id: AgentId;
  label: string;
  how: string;
  /** Where the agent lists Rigg, so people can connect it without pasting the address. */
  listing?: { label: string; url: string };
  note?: string;
  /** What to paste, given the key. Agents that sign in with Rigg need only the address, and no key. */
  setup: (key: string) => string[];
  /** Connects with Sign in with Rigg, which anyone in the team can do. The rest take a team API key. */
  signIn?: boolean;
}

/** How each agent takes a remote MCP server (checked against their docs, 2026-12-23). */
export const AGENTS: Agent[] = [
  {
    id: "chatgpt",
    label: "ChatGPT",
    signIn: true,
    note: "Works in ChatGPT on the web. OpenAI offers custom servers on its Pro, Business, Enterprise and Edu plans. On Business, a workspace owner or admin adds it.",
    how: "In ChatGPT, open Plugins, press the plus button and choose Add custom MCP server. Name it Rigg, paste this address under Connection, and choose OAuth for authentication.",
    setup: () => [MCP_URL],
  },
  {
    id: "claude",
    label: "Claude",
    signIn: true,
    listing: { label: "Open Rigg in Claude's directory", url: "https://claude.ai/directory/connectors/rigg" },
    how: "Open Rigg in Claude's connector directory and press Connect. Or add a custom connector in Claude with this address.",
    setup: () => [MCP_URL],
  },
  {
    id: "claude-code",
    label: "Claude Code",
    how: "Run this in your terminal.",
    // --header takes every value after it, so it goes last.
    setup: (key) => [`claude mcp add --transport http --scope user rigg ${MCP_URL} --header "Authorization: Bearer ${key}"`],
  },
  {
    id: "codex",
    label: "ChatGPT desktop and Codex",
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
