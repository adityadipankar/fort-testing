import type { Context, Hono } from "hono";
import { z } from "zod";
import {
  OAuthGrantError,
  createOAuthGrant,
  disconnectAgent,
  exchangeOAuthCode,
  getOAuthClient,
  listConnectedAgents,
  refreshOAuthTokens,
  registerOAuthClient,
  revokeOAuthToken,
  type AuditAction,
  type AuditTargetKind,
  type Db,
  type OAuthTokens,
  type SessionInfo,
} from "@signal/db";
import { HTTPException } from "hono/http-exception";

/**
 * "Sign in with Rigg" for AI agents: the OAuth 2.1 server in front of /mcp,
 * as the MCP authorization spec (2025-11-25) asks for it. ChatGPT and Claude:
 *  1. call /mcp, get a 401 that points at /.well-known/oauth-protected-resource;
 *  2. read /.well-known/oauth-authorization-server and register (POST /oauth/register);
 *  3. send the person to the web app's /oauth/authorize page, where they log in
 *     and allow it (OAuthPage.tsx, which calls /oauth/request and /oauth/approve);
 *  4. swap the code for tokens at /oauth/token, with PKCE.
 * Tokens read one team as that person. With the "write" scope they can also add
 * new flowmaps where that person can edit; nothing else can be changed.
 */

/** write: adding new flowmaps. offline_access is what ChatGPT and Claude look for before they keep a refresh token. */
export const OAUTH_SCOPES = ["read", "write", "offline_access"] as const;

interface AppPlace {
  /** The app's name when its address proves it. Null for an app on the person's own computer. */
  name: string | null;
  host: string;
}

/**
 * Where an allowed app may send people back to. Anyone can register, with any
 * name, so this list is what stops a made-up "ChatGPT" from collecting codes:
 * the hosted apps' own callbacks, and the person's own computer.
 */
export function appPlace(uri: string): AppPlace | null {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return null;
  }
  if (u.username || u.password || u.hash) return null;
  if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return { name: null, host: u.hostname };
  if (u.protocol !== "https:" || u.port) return null;
  if (u.hostname === "chatgpt.com" && /^\/(connector_platform_oauth_redirect|connector\/oauth\/[\w-]+)$/.test(u.pathname)) return { name: "ChatGPT", host: u.hostname };
  // Where OpenAI's submission dashboard signs in to check a plugin before it's listed.
  if (u.hostname === "platform.openai.com" && u.pathname === "/apps-manage/oauth") return { name: "OpenAI", host: u.hostname };
  if ((u.hostname === "claude.ai" || u.hostname === "claude.com") && u.pathname === "/api/mcp/auth_callback") return { name: "Claude", host: u.hostname };
  return null;
}

/** Exact match, except that an app on the person's computer picks a free port each time (RFC 8252, 7.3). */
export function redirectAllowed(registered: string[], uri: string): boolean {
  if (registered.includes(uri)) return true;
  const place = appPlace(uri);
  if (!place || place.name) return false;
  const portless = (s: string) => {
    const u = new URL(s);
    u.port = "";
    return u.toString();
  };
  return registered.some((r) => appPlace(r)?.name === null && portless(r) === portless(uri));
}

/**
 * The API's own public address, e.g. https://api.rigg.design: MCP_ORIGIN, else
 * the host the request came to. Agents call it directly, not through the web
 * app's /api proxy.
 */
export function mcpOrigin(c: Context): string {
  const set = process.env.MCP_ORIGIN?.trim();
  if (set) return new URL(set).origin;
  const host = c.req.header("host") ?? new URL(c.req.url).host;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}

/** The 403 that asks someone connected before "write" existed to allow it too; Claude then tries the call again. */
export function writeChallenge(c: Context): string {
  return `Bearer realm="rigg", error="insufficient_scope", error_description="This connection can only read. Allow Rigg to add flowmaps too.", resource_metadata="${mcpOrigin(c)}/.well-known/oauth-protected-resource/mcp", scope="read write"`;
}

/** The 401 that starts the sign-in. `sent`: a token came with the request, and it didn't work. */
export function signInChallenge(c: Context, sent: boolean): string {
  return `Bearer realm="rigg", ${sent ? 'error="invalid_token", ' : ""}resource_metadata="${mcpOrigin(c)}/.well-known/oauth-protected-resource/mcp", scope="read write"`;
}

const RegisterInput = z.object({
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
  client_name: z.string().trim().max(200).optional().catch(undefined),
});

/** What the app put in the address of /oauth/authorize, handed over by the page. */
const RequestInput = z.object({
  client_id: z.string().max(200).default(""),
  redirect_uri: z.string().max(500).default(""),
  response_type: z.string().max(50).default(""),
  code_challenge: z.string().max(200).default(""),
  code_challenge_method: z.string().max(20).default(""),
  scope: z.string().max(500).default(""),
  state: z.string().max(4000).optional(),
  resource: z.string().max(500).optional(),
});
type AuthRequest = z.infer<typeof RequestInput>;

interface Deps {
  db: Db;
  /** A per-address limit on the endpoints anyone can call. */
  allow: (key: string) => boolean;
  clientIp: (c: Context) => string;
  appUrl: (c: Context) => string;
  auditTeam: (teamId: string, who: { id: string; name: string; email: string }, action: AuditAction, target: { kind: AuditTargetKind; id?: string; name?: string }) => Promise<void>;
  /** Throws when the team's plan doesn't let it connect an agent. Agents already connected keep working. */
  limitAccess: (teamId: string) => Promise<void>;
}

export function oauthRoutes({ db, allow, clientIp, appUrl, auditTeam, limitAccess }: Deps) {
  const oauthError = (c: Context, error: string, description: string, status: 400 | 429 = 400) => c.json({ error, error_description: description }, status);

  /**
   * Checks a sign-in request. A request whose app or return address is wrong
   * throws: nobody may be sent there. Any other problem goes back to the app.
   */
  const check = async (r: AuthRequest) => {
    const client = r.client_id ? await getOAuthClient(db, r.client_id) : null;
    if (!client) throw new HTTPException(400, { message: "Rigg doesn't know this app any more. Remove Rigg from the app, then add it again." });
    const place = redirectAllowed(client.redirectUris, r.redirect_uri) ? appPlace(r.redirect_uri) : null;
    if (!place) throw new HTTPException(400, { message: "This sign-in link has a return address that Rigg doesn't recognize. Start again from the app." });
    const back = (params: Record<string, string>) => {
      const u = new URL(r.redirect_uri);
      for (const [k, v] of Object.entries({ ...params, ...(r.state !== undefined ? { state: r.state } : {}), iss: client.issuer })) u.searchParams.set(k, v);
      return u.toString();
    };
    const fail = (error: string, error_description: string) => back({ error, error_description });
    let problem: string | null = null;
    if (r.response_type !== "code") problem = fail("unsupported_response_type", "Only response_type=code is supported.");
    else if (r.code_challenge_method !== "S256" || !/^[\w-]{43}$/.test(r.code_challenge)) problem = fail("invalid_request", "PKCE with an S256 code_challenge is required.");
    else if (r.resource !== undefined && r.resource.replace(/\/+$/, "") !== `${client.issuer}/mcp` && r.resource.replace(/\/+$/, "") !== client.issuer)
      problem = fail("invalid_target", `The resource is ${client.issuer}/mcp.`);
    return { client, place, back, fail, problem, write: r.scope.split(/\s+/).includes("write"), name: place.name ?? (client.name || "An app on your computer") };
  };

  return {
    /** Endpoints the apps call themselves, without a Rigg session. */
    publicRoutes(app: Hono<any>) {
      const resource = (c: Context) =>
        c.json({
          resource: `${mcpOrigin(c)}/mcp`,
          resource_name: "Rigg",
          authorization_servers: [mcpOrigin(c)],
          scopes_supported: OAUTH_SCOPES,
          bearer_methods_supported: ["header"],
          resource_documentation: "https://rigg.design/developers",
        });
      // Proves to OpenAI that this server is ours: the token its dashboard gives, as plain text and nothing else.
      app.get("/.well-known/openai-apps-challenge", (c) => {
        const token = process.env.OPENAI_APPS_CHALLENGE?.trim();
        return token ? c.text(token) : c.json({ error: "Not found" }, 404);
      });
      app.get("/.well-known/oauth-protected-resource", resource);
      app.get("/.well-known/oauth-protected-resource/mcp", resource);
      app.get("/.well-known/oauth-authorization-server", (c) => {
        const at = mcpOrigin(c);
        return c.json({
          issuer: at,
          authorization_endpoint: `${appUrl(c)}/oauth/authorize`,
          token_endpoint: `${at}/oauth/token`,
          registration_endpoint: `${at}/oauth/register`,
          revocation_endpoint: `${at}/oauth/revoke`,
          scopes_supported: OAUTH_SCOPES,
          response_types_supported: ["code"],
          response_modes_supported: ["query"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          token_endpoint_auth_methods_supported: ["none"],
          revocation_endpoint_auth_methods_supported: ["none"],
          code_challenge_methods_supported: ["S256"],
          authorization_response_iss_parameter_supported: true,
          service_documentation: "https://rigg.design/developers",
        });
      });

      app.use("/oauth/:step{register|token|revoke}", async (c, next) => {
        if (!allow(`oauth:${clientIp(c)}`)) return oauthError(c, "temporarily_unavailable", "Too many requests. Try again in a minute.", 429);
        await next();
      });
      app.post("/oauth/register", async (c) => {
        const input = RegisterInput.safeParse(await c.req.json().catch(() => null));
        if (!input.success) return oauthError(c, "invalid_client_metadata", "Send JSON with redirect_uris, 1 to 10 addresses.");
        const { redirect_uris, client_name } = input.data;
        if (!redirect_uris.every(appPlace)) return oauthError(c, "invalid_redirect_uri", "Rigg signs people in to ChatGPT, Claude and apps on their own computer (http://localhost).");
        const client = await registerOAuthClient(db, { name: (client_name ?? "").slice(0, 60), redirectUris: redirect_uris, issuer: mcpOrigin(c) });
        return c.json(
          {
            client_id: client.id,
            client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
            client_name: client.name,
            redirect_uris,
            grant_types: ["authorization_code", "refresh_token"],
            response_types: ["code"],
            token_endpoint_auth_method: "none",
            scope: OAUTH_SCOPES.join(" "),
          },
          201,
        );
      });

      const form = async (c: Context) => new URLSearchParams(await c.req.text());
      const answer = (c: Context, t: OAuthTokens) =>
        c.json({ access_token: t.accessToken, token_type: "Bearer", expires_in: t.expiresIn, refresh_token: t.refreshToken, scope: t.scope });
      app.post("/oauth/token", async (c) => {
        const f = await form(c);
        const clientId = f.get("client_id") ?? "";
        try {
          switch (f.get("grant_type")) {
            case "authorization_code": {
              const { tokens, grant } = await exchangeOAuthCode(db, {
                code: f.get("code") ?? "",
                clientId,
                redirectUri: f.get("redirect_uri") ?? "",
                verifier: f.get("code_verifier") ?? "",
              });
              await auditTeam(grant.teamId, grant.user, "team.agent_connected", { kind: "agent", id: grant.id, name: grant.appName });
              return answer(c, tokens);
            }
            case "refresh_token":
              return answer(c, await refreshOAuthTokens(db, { refreshToken: f.get("refresh_token") ?? "", clientId }));
            default:
              return oauthError(c, "unsupported_grant_type", "Use authorization_code or refresh_token.");
          }
        } catch (e) {
          if (e instanceof OAuthGrantError) return oauthError(c, "invalid_grant", e.message);
          throw e;
        }
      });
      // Always 200, so it can't be used to test tokens (RFC 7009).
      app.post("/oauth/revoke", async (c) => {
        const f = await form(c);
        await revokeOAuthToken(db, f.get("token") ?? "", f.get("client_id") ?? "");
        return c.json({});
      });
    },

    /** What the web app's approval page and Connect your agent call, signed in. */
    routes(app: Hono<any>) {
      const session = (c: Context) => c.get("session") as SessionInfo;
      const input = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> => {
        const parsed = schema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) throw new HTTPException(400, { message: "This sign-in link is incomplete. Start again from the app." });
        return parsed.data;
      };
      app.post("/oauth/request", async (c) => {
        const r = await check(await input(c, RequestInput));
        return c.json({ name: r.name, host: r.place.host, local: !r.place.name, write: r.write, redirect: r.problem });
      });
      app.post("/oauth/approve", async (c) => {
        const { request, teamId, allow: yes } = await input(c, z.object({ request: RequestInput, teamId: z.string().max(100), allow: z.boolean() }));
        const r = await check(request);
        if (r.problem) return c.json({ redirect: r.problem });
        if (!yes) return c.json({ redirect: r.fail("access_denied", "The person didn't allow it.") });
        const { user, teams } = session(c);
        if (!teams.some((t) => t.id === teamId)) throw new HTTPException(403, { message: "You aren't in that team any more." });
        await limitAccess(teamId);
        const asked = request.scope.split(/\s+/);
        const code = await createOAuthGrant(db, {
          clientId: r.client.id,
          userId: user.id,
          teamId,
          appName: r.name,
          scope: ["read", ...(r.write ? ["write"] : []), ...(asked.includes("offline_access") ? ["offline_access"] : [])].join(" "),
          redirectUri: request.redirect_uri,
          codeChallenge: request.code_challenge,
        });
        return c.json({ redirect: r.back({ code }) });
      });
      app.get("/me/agents", async (c) => c.json(await listConnectedAgents(db, session(c).user.id)));
      app.delete("/me/agents/:id", async (c) => {
        const { user } = session(c);
        const gone = await disconnectAgent(db, user.id, c.req.param("id"));
        await auditTeam(gone.teamId, user, "team.agent_disconnected", { kind: "agent", id: gone.id, name: gone.name });
        return c.body(null, 204);
      });
    },
  };
}
