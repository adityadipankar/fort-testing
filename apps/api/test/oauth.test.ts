import { createHash, randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { openDb, pruneOAuth, seed, type DbHandle } from "@signal/db";
import { createApp } from "../src/app";
import { appPlace, redirectAllowed } from "../src/oauth";

const API = "https://api.rigg.test";
const CHATGPT = "https://chatgpt.com/connector_platform_oauth_redirect";

let h: DbHandle;
let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  h = await openDb();
  await seed(h.db);
  app = createApp(h.db, { media: false, mailer: false, appUrl: "https://app.rigg.test" });
});
afterAll(() => h.close());
afterEach(() => void vi.useRealTimers());
/** Move the clock on, for tokens that run out. */
const later = (minutes: number) => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + minutes * 60_000 });

const req = (method: string, path: string, token: string | null, body?: unknown) =>
  app.request(`${API}${path}`, {
    method,
    headers: { host: "api.rigg.test", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (method: string, path: string, token: string | null, body?: unknown): Promise<any> => (await req(method, path, token, body)).json();
const form = (path: string, fields: Record<string, string>) =>
  app.request(`${API}${path}`, { method: "POST", headers: { host: "api.rigg.test", "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });

async function signUp(email: string, extra: Record<string, unknown> = {}) {
  const res = await app.request("/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": email },
    body: JSON.stringify({ email, password: "plum kettle orbit 42", name: email.split("@")[0], client: "app", ...extra }),
  });
  const out = (await res.json()) as { token: string; session: { user: { id: string }; team: { id: string } } };
  return { token: out.token, userId: out.session.user.id, teamId: out.session.team.id };
}

const register = async (redirect_uris = [CHATGPT], client_name = "ChatGPT") => (await json("POST", "/oauth/register", null, { redirect_uris, client_name })).client_id as string;

function request(clientId: string, over: Record<string, string> = {}) {
  const verifier = randomBytes(32).toString("base64url");
  return {
    verifier,
    params: {
      response_type: "code",
      client_id: clientId,
      redirect_uri: CHATGPT,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "read offline_access",
      state: "st&te=1",
      resource: `${API}/mcp`,
      ...over,
    } as Record<string, string>,
  };
}

/** Log in, allow it, swap the code: what ChatGPT ends up with. */
async function connect(who: { token: string; teamId: string }, clientId?: string) {
  const client = clientId ?? (await register());
  const { verifier, params } = request(client);
  const { redirect } = await json("POST", "/oauth/approve", who.token, { request: params, teamId: who.teamId, allow: true });
  const code = new URL(redirect).searchParams.get("code")!;
  const fields = { grant_type: "authorization_code", code, client_id: client, redirect_uri: CHATGPT, code_verifier: verifier };
  const res = await form("/oauth/token", fields);
  expect(res.status).toBe(200);
  const tokens = (await res.json()) as { access_token: string; refresh_token: string; token_type: string; expires_in: number; scope: string };
  return { client, fields, redirect: new URL(redirect), tokens };
}
const refresh = (client: string, refresh_token: string) => form("/oauth/token", { grant_type: "refresh_token", refresh_token, client_id: client });
const call = async (token: string, name: string, args: Record<string, unknown> = {}) =>
  (await json("POST", "/mcp", token, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })).result;
const works = async (token: string) => (await req("POST", "/mcp", token, { jsonrpc: "2.0", id: 1, method: "ping" })).status === 200;

describe("finding the sign-in", () => {
  it("points a 401 at metadata that leads to the approval page", async () => {
    const res = await req("POST", "/mcp", null, { jsonrpc: "2.0", id: 1, method: "initialize" });
    expect(res.status).toBe(401);
    const url = /resource_metadata="([^"]+)"/.exec(res.headers.get("WWW-Authenticate")!)![1]!;
    expect(url).toBe(`${API}/.well-known/oauth-protected-resource/mcp`);
    const resource = await json("GET", new URL(url).pathname, null);
    expect(resource).toMatchObject({ resource: `${API}/mcp`, authorization_servers: [API] });
    expect(await json("GET", "/.well-known/oauth-protected-resource", null)).toEqual(resource);
    expect(await json("GET", "/.well-known/oauth-authorization-server", null)).toMatchObject({
      issuer: API,
      authorization_endpoint: "https://app.rigg.test/oauth/authorize",
      token_endpoint: `${API}/oauth/token`,
      registration_endpoint: `${API}/oauth/register`,
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      authorization_response_iss_parameter_supported: true,
    });
  });

  it("tells ChatGPT that every tool needs the sign-in", async () => {
    const who = await signUp("tools@oauth.test", { teamName: "Tools" });
    const { tokens } = await connect(who);
    const { result } = await json("POST", "/mcp", tokens.access_token, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(result.tools.length).toBe(7);
    for (const t of result.tools) expect(t.securitySchemes).toEqual([{ type: "oauth2", scopes: ["read"] }]);
  });
});

describe("registering", () => {
  it("only knows the hosted apps' own callbacks and the person's computer", () => {
    expect(appPlace(CHATGPT)?.name).toBe("ChatGPT");
    expect(appPlace("https://chatgpt.com/connector/oauth/abc_12-3")?.name).toBe("ChatGPT");
    expect(appPlace("https://claude.ai/api/mcp/auth_callback")?.name).toBe("Claude");
    expect(appPlace("http://localhost:3118/callback")).toEqual({ name: null, host: "localhost" });
    for (const bad of [
      "https://evil.test/callback",
      "https://chatgpt.com.evil.test/connector_platform_oauth_redirect",
      "https://chatgpt.com@evil.test/connector_platform_oauth_redirect",
      "https://chatgpt.com/share/abc",
      "https://chatgpt.com/connector/oauth/../../share/abc",
      "http://chatgpt.com/connector_platform_oauth_redirect",
      "https://chatgpt.com:8443/connector_platform_oauth_redirect",
      "http://localhost.evil.test/callback",
      "javascript:alert(1)",
      "nonsense",
    ])
      expect(appPlace(bad), bad).toBeNull();
  });

  it("matches exactly, except the port of an app on the person's computer", () => {
    expect(redirectAllowed(["http://localhost/callback"], "http://localhost:51234/callback")).toBe(true);
    expect(redirectAllowed(["http://localhost/callback"], "http://localhost:51234/other")).toBe(false);
    expect(redirectAllowed([CHATGPT], "https://chatgpt.com/connector/oauth/abc")).toBe(false);
  });

  it("refuses other addresses, and malformed registrations", async () => {
    const bad = await req("POST", "/oauth/register", null, { redirect_uris: [CHATGPT, "https://evil.test/cb"], client_name: "ChatGPT" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("invalid_redirect_uri");
    expect((await json("POST", "/oauth/register", null, { client_name: "x" })).error).toBe("invalid_client_metadata");
  });
});

describe("the approval page", () => {
  it("needs a Rigg session", async () => {
    const { params } = request(await register());
    expect((await req("POST", "/oauth/request", null, params)).status).toBe(401);
    expect((await req("POST", "/oauth/approve", null, { request: params, teamId: "t", allow: true })).status).toBe(401);
  });

  it("names the app by where it goes back to, not by what it calls itself", async () => {
    const who = await signUp("names@oauth.test", { teamName: "Names" });
    const hosted = request(await register([CHATGPT], "Totally Rigg"));
    expect(await json("POST", "/oauth/request", who.token, hosted.params)).toEqual({ name: "ChatGPT", host: "chatgpt.com", local: false, redirect: null });
    const local = request(await register(["http://localhost/callback"], "ChatGPT"), { redirect_uri: "http://localhost:5000/callback" });
    expect(await json("POST", "/oauth/request", who.token, local.params)).toMatchObject({ local: true, host: "localhost" });
  });

  it("sends nobody to an unknown app or address, and other problems back to the app", async () => {
    const who = await signUp("bad@oauth.test", { teamName: "Bad" });
    const client = await register();
    expect((await req("POST", "/oauth/request", who.token, request("app_nope").params)).status).toBe(400);
    expect((await req("POST", "/oauth/request", who.token, request(client, { redirect_uri: "https://evil.test/" }).params)).status).toBe(400);
    const errorOf = async (over: Record<string, string>) => {
      const { redirect } = await json("POST", "/oauth/approve", who.token, { request: request(client, over).params, teamId: who.teamId, allow: true });
      const u = new URL(redirect);
      expect(u.origin).toBe("https://chatgpt.com");
      expect(u.searchParams.get("state")).toBe("st&te=1");
      expect(u.searchParams.get("iss")).toBe(API);
      expect(u.searchParams.get("code")).toBeNull();
      return u.searchParams.get("error");
    };
    expect(await errorOf({ code_challenge: "" })).toBe("invalid_request");
    expect(await errorOf({ code_challenge_method: "plain" })).toBe("invalid_request");
    expect(await errorOf({ response_type: "token" })).toBe("unsupported_response_type");
    expect(await errorOf({ resource: "https://elsewhere.test/mcp" })).toBe("invalid_target");
    const no = await json("POST", "/oauth/approve", who.token, { request: request(client).params, teamId: who.teamId, allow: false });
    expect(new URL(no.redirect).searchParams.get("error")).toBe("access_denied");
  });

  it("only gives teams the person is in", async () => {
    const a = await signUp("mine@oauth.test", { teamName: "Mine" });
    const b = await signUp("theirs@oauth.test", { teamName: "Theirs" });
    const { params } = request(await register());
    expect((await req("POST", "/oauth/approve", a.token, { request: params, teamId: b.teamId, allow: true })).status).toBe(403);
  });
});

describe("tokens", () => {
  it("connects, shows in the list and the activity log, and disconnects", async () => {
    const who = await signUp("flow@oauth.test", { teamName: "Flow" });
    const { tokens, redirect } = await connect(who);
    expect(redirect.searchParams.get("state")).toBe("st&te=1");
    expect(redirect.searchParams.get("iss")).toBe(API);
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "read offline_access" });
    const p = await json("POST", "/projects", who.token, { name: "Hotel" });
    expect((await call(tokens.access_token, "list_projects")).structuredContent.data.map((x: { id: string }) => x.id)).toEqual([p.id]);

    const list = await json("GET", "/me/agents", who.token);
    expect(list).toMatchObject([{ name: "ChatGPT", team: { name: "Flow" } }]);
    expect(list[0].lastUsedAt).not.toBeNull();
    const other = await signUp("nosy@oauth.test", { teamName: "Nosy" });
    expect((await req("DELETE", `/me/agents/${list[0].id}`, other.token)).status).toBe(404);
    expect((await req("DELETE", `/me/agents/${list[0].id}`, who.token)).status).toBe(204);
    expect(await works(tokens.access_token)).toBe(false);
    const actions = (await json("GET", "/team/audit", who.token)).events.map((e: { action: string }) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["team.agent_connected", "team.agent_disconnected"]));
  });

  it("opens /mcp and nothing else", async () => {
    const { tokens } = await connect(await signUp("scope@oauth.test", { teamName: "Scope" }));
    for (const path of ["/projects", "/me/agents", "/v1/projects"]) expect((await req("GET", path, tokens.access_token)).status, path).toBe(401);
    expect(await works(tokens.refresh_token)).toBe(false);
  });

  it("wants the right verifier, address and app for a code, and ends the connection if a code is used twice", async () => {
    const who = await signUp("code@oauth.test", { teamName: "Code" });
    const client = await register();
    const { verifier, params } = request(client);
    const { redirect } = await json("POST", "/oauth/approve", who.token, { request: params, teamId: who.teamId, allow: true });
    const good = { grant_type: "authorization_code", code: new URL(redirect).searchParams.get("code")!, client_id: client, redirect_uri: CHATGPT, code_verifier: verifier };
    expect(await json("GET", "/me/agents", who.token)).toEqual([]);
    for (const over of [{ code_verifier: "x".repeat(43) }, { redirect_uri: "https://chatgpt.com/connector/oauth/x" }, { client_id: await register() }, { code: "riggac_no" }]) {
      const res = await form("/oauth/token", { ...good, ...over });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("invalid_grant");
    }
    const tokens = await (await form("/oauth/token", good)).json();
    expect(await works(tokens.access_token)).toBe(true);
    expect((await form("/oauth/token", good)).status).toBe(400);
    expect(await works(tokens.access_token)).toBe(false);
    expect((await (await form("/oauth/token", { grant_type: "password" })).json()).error).toBe("unsupported_grant_type");
  });

  it("changes refresh tokens, forgives a quick repeat, and ends the connection on a late one", async () => {
    const { client, tokens } = await connect(await signUp("refresh@oauth.test", { teamName: "Refresh" }));
    const second = await (await refresh(client, tokens.refresh_token)).json();
    expect(second.refresh_token).not.toBe(tokens.refresh_token);
    expect(await works(second.access_token)).toBe(true);
    expect((await refresh(await register(), second.refresh_token)).status).toBe(400);
    expect((await refresh(client, tokens.refresh_token)).status).toBe(200);
    later(10);
    expect((await (await refresh(client, tokens.refresh_token)).json()).error).toBe("invalid_grant");
    expect(await works(second.access_token)).toBe(false);
  });

  it("stops when an access token expires, and the app can give up its access", async () => {
    const { client, tokens } = await connect(await signUp("expire@oauth.test", { teamName: "Expire" }));
    later(61);
    const res = await req("POST", "/mcp", tokens.access_token, { jsonrpc: "2.0", id: 1, method: "ping" });
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain('error="invalid_token"');
    await pruneOAuth(h.db);
    const next = await (await refresh(client, tokens.refresh_token)).json();
    expect(await works(next.access_token)).toBe(true);
    expect((await form("/oauth/revoke", { token: next.refresh_token, client_id: client })).status).toBe(200);
    expect(await works(next.access_token)).toBe(false);
  });

  it("replaces the old connection when the same app connects again", async () => {
    const who = await signUp("again@oauth.test", { teamName: "Again" });
    const first = await connect(who);
    const second = await connect(who, first.client);
    expect(await works(first.tokens.access_token)).toBe(false);
    expect(await works(second.tokens.access_token)).toBe(true);
    expect((await json("GET", "/me/agents", who.token)).length).toBe(1);
  });
});

describe("what a person's agent can read", () => {
  it("is what they can open: not teammates' private projects, not kinds their seat hides, nothing after leaving", async () => {
    const owner = await signUp("owner@oauth.test", { teamName: "Studio" });
    const invite = await json("POST", "/team/invites", owner.token, { role: "member" });
    const member = await signUp("member@oauth.test", { inviteCode: invite.code });
    expect(member.teamId).toBe(owner.teamId);
    const make = async (name: string) => {
      const p = await json("POST", "/projects", owner.token, { name });
      const room = await json("POST", `/projects/${p.id}/rooms`, owner.token, { name: "Ballroom" });
      const opt = await json("POST", `/rooms/${room.id}/options`, owner.token, { name: "Option A" });
      return { id: p.id as string, room: room.id as string, flowmap: opt.id as string };
    };
    const open = await make("Open");
    const secret = await make("Secret");
    expect((await req("PUT", `/projects/${secret.id}/share`, owner.token, { generalAccess: "invited", generalRole: "view" })).status).toBeLessThan(300);

    const theirs = (await connect(member)).tokens.access_token;
    const bosses = (await connect(owner)).tokens.access_token;
    const ids = async (t: string) => (await call(t, "list_projects")).structuredContent.data.map((p: { id: string }) => p.id).sort();
    expect(await ids(bosses)).toEqual([open.id, secret.id].sort());
    expect(await ids(theirs)).toEqual([open.id]);
    const reads = (p: typeof open): [string, Record<string, string>][] => [
      ["get_project", { project_id: p.id }],
      ["get_sketch", { room_id: p.room }],
      ["get_flowmap", { flowmap_id: p.flowmap }],
      ["get_bom", { flowmap_id: p.flowmap }],
      ["get_cable_schedule", { flowmap_id: p.flowmap }],
    ];
    for (const [tool, args] of reads(open)) expect((await call(theirs, tool, args)).isError, tool).toBe(false);
    for (const [tool, args] of reads(secret)) {
      expect((await call(theirs, tool, args)).content[0].text, tool).toContain("not found");
      expect((await call(bosses, tool, args)).isError, tool).toBe(false);
    }

    // A seat that hides BOMs hides them from the agent too.
    expect((await req("PUT", `/team/members/${member.userId}/rights`, owner.token, { rights: { sketch: "none", flowmap: "view", bom: "none", proposal: "none" } })).status).toBe(200);
    expect((await call(theirs, "get_flowmap", { flowmap_id: open.flowmap })).isError).toBe(false);
    expect((await call(theirs, "get_bom", { flowmap_id: open.flowmap })).isError).toBe(true);
    expect((await call(theirs, "get_sketch", { room_id: open.room })).isError).toBe(true);

    expect((await req("DELETE", `/team/members/${member.userId}`, owner.token)).status).toBeLessThan(300);
    expect(await works(theirs)).toBe(false);
  });
});
