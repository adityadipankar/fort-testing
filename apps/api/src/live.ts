import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";

/**
 * Live editing rooms, one per flowmap (option). Everyone who has the same map
 * open shares a room: the server tells each of them who else is there, relays
 * cursors and selections, and pushes every saved version of the design so it
 * appears for everyone without a reload.
 *
 * Edits themselves still go through PUT /options/:id/design (with its version
 * check); the hub only fans the result out. Rooms live in this process's
 * memory, which is right while the API runs as one server. Running several
 * would need a shared bus (e.g. Postgres LISTEN/NOTIFY) behind `broadcast`.
 */

export interface LiveUser {
  id: string;
  name: string;
}

/** What one connection shows the others. Cursor is in map (content) coordinates. */
export interface PeerState {
  /** The connection, so one person in two tabs shows twice. */
  id: string;
  user: LiveUser;
  /** Index into the presence colours, stable for the life of the connection. */
  color: number;
  cursor: { x: number; y: number } | null;
  selection: { kind: string; id: string } | null;
  /** The part of the map on their screen (map coordinates: centre and size), so others can follow them. */
  view: { x: number; y: number; w: number; h: number } | null;
  /** Cursor chat (press / in the editor): up to 30 characters; done once they've finished typing. */
  chat: { text: string; done: boolean } | null;
}

export const CHAT_MAX = 30;

/** Server → client messages. */
export type ServerMessage =
  | { type: "welcome"; id: string; peers: PeerState[] }
  | { type: "join"; peer: PeerState }
  | { type: "leave"; id: string }
  | { type: "peer"; id: string; cursor: PeerState["cursor"]; selection: PeerState["selection"]; view: PeerState["view"]; chat: PeerState["chat"] }
  | { type: "saved"; version: number; design: unknown; status?: string; by: string | null };

/** Client → server: where my pointer is and what I have selected. */
export type ClientMessage = { type: "peer"; cursor: PeerState["cursor"]; selection: PeerState["selection"]; view: PeerState["view"]; chat: PeerState["chat"] };

interface Conn {
  state: PeerState;
  send: (m: ServerMessage) => void;
}

interface Ticket {
  user: LiveUser;
  optionId: string;
  expires: number;
}

const TICKET_MS = 60_000;
export const PRESENCE_COLOURS = 6;

const rid = (bytes: number) => randomBytes(bytes).toString("base64url");

export class LiveHub {
  private rooms = new Map<string, Map<string, Conn>>();
  private tickets = new Map<string, Ticket>();

  /**
   * A one-use pass to join an option's room, handed out over the normal
   * authenticated API so the socket (on another host) needs no cookie.
   */
  issueTicket(user: LiveUser, optionId: string): string {
    const now = Date.now();
    for (const [k, t] of this.tickets) if (t.expires < now) this.tickets.delete(k);
    const ticket = rid(24);
    this.tickets.set(ticket, { user, optionId, expires: now + TICKET_MS });
    return ticket;
  }

  redeem(ticket: string): Ticket | null {
    const t = this.tickets.get(ticket);
    if (!t) return null;
    this.tickets.delete(ticket);
    return t.expires >= Date.now() ? t : null;
  }

  /** Adds a connection to a room; returns its message handler and a leave function. */
  join(optionId: string, user: LiveUser, send: (m: ServerMessage) => void) {
    let room = this.rooms.get(optionId);
    if (!room) this.rooms.set(optionId, (room = new Map()));
    const used = new Set([...room.values()].map((c) => c.state.color));
    let color = 0;
    while (used.has(color) && color < PRESENCE_COLOURS - 1) color++;
    if (used.has(color)) color = room.size % PRESENCE_COLOURS;
    const state: PeerState = { id: rid(9), user, color, cursor: null, selection: null, view: null, chat: null };
    const conn: Conn = { state, send };
    send({ type: "welcome", id: state.id, peers: [...room.values()].map((c) => c.state) });
    for (const c of room.values()) c.send({ type: "join", peer: state });
    room.set(state.id, conn);

    const r = room;
    return {
      id: state.id,
      message: (m: ClientMessage) => {
        if (m.type !== "peer") return;
        state.cursor = m.cursor;
        state.selection = m.selection;
        state.view = m.view;
        state.chat = m.chat;
        for (const c of r.values())
          if (c !== conn) c.send({ type: "peer", id: state.id, cursor: state.cursor, selection: state.selection, view: state.view, chat: state.chat });
      },
      leave: () => {
        if (!r.delete(state.id)) return;
        for (const c of r.values()) c.send({ type: "leave", id: state.id });
        if (r.size === 0 && this.rooms.get(optionId) === r) this.rooms.delete(optionId);
      },
    };
  }

  /** A new version was saved: everyone in the room but the saver gets it. */
  broadcast(optionId: string, saved: { version: number; design: unknown; status?: string }, by: string | null = null) {
    const room = this.rooms.get(optionId);
    if (!room) return;
    const msg: ServerMessage = { type: "saved", ...saved, by };
    for (const c of room.values()) if (c.state.id !== by) c.send(msg);
  }

  /** How many connections are in a room (tests, health). */
  size(optionId: string) {
    return this.rooms.get(optionId)?.size ?? 0;
  }
}

/** Parses a client message, or null for anything malformed. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > 2000) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== "object" || (m as { type?: unknown }).type !== "peer") return null;
  const { cursor, selection, view, chat } = m as { cursor?: unknown; selection?: unknown; view?: unknown; chat?: unknown };
  const point =
    cursor && typeof cursor === "object" && Number.isFinite((cursor as { x?: unknown }).x) && Number.isFinite((cursor as { y?: unknown }).y)
      ? { x: Math.round((cursor as { x: number }).x), y: Math.round((cursor as { y: number }).y) }
      : null;
  const sel =
    selection && typeof selection === "object" && typeof (selection as { kind?: unknown }).kind === "string" && typeof (selection as { id?: unknown }).id === "string"
      ? { kind: (selection as { kind: string }).kind.slice(0, 20), id: (selection as { id: string }).id.slice(0, 80) }
      : null;
  const v = view as { x?: unknown; y?: unknown; w?: unknown; h?: unknown } | null | undefined;
  const area =
    v && typeof v === "object" && [v.x, v.y, v.w, v.h].every(Number.isFinite) && (v.w as number) > 0 && (v.h as number) > 0
      ? { x: Math.round(v.x as number), y: Math.round(v.y as number), w: Math.round(v.w as number), h: Math.round(v.h as number) }
      : null;
  const c = chat as { text?: unknown; done?: unknown } | null | undefined;
  const said = c && typeof c === "object" && typeof c.text === "string" ? { text: [...c.text].slice(0, CHAT_MAX).join(""), done: c.done === true } : null;
  return { type: "peer", cursor: point, selection: sel, view: area, chat: said };
}

/**
 * Serves the hub over WebSockets at `path` (e.g. /live?ticket=…) on a Node
 * HTTP server. Browsers connect straight to the API host, since the web
 * host's /api proxy can't carry a WebSocket.
 */
export function attachLive(server: { on(event: "upgrade", cb: (req: IncomingMessage, socket: Duplex, head: Buffer) => void): unknown }, hub: LiveHub, path = "/live") {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== path && url.pathname !== `/api${path}`) return void socket.destroy();
    const ticket = hub.redeem(url.searchParams.get("ticket") ?? "");
    if (!ticket) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      return void socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
      const me = hub.join(ticket.optionId, ticket.user, (m) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
      });
      // Keep idle connections alive through proxies (they drop silent sockets after ~60s).
      let alive = true;
      ws.on("pong", () => (alive = true));
      const ping = setInterval(() => {
        if (!alive) return void ws.terminate();
        alive = false;
        ws.ping();
      }, 25_000);
      ws.on("message", (data) => {
        const m = parseClientMessage(data.toString());
        if (m) me.message(m);
      });
      ws.on("close", () => {
        clearInterval(ping);
        me.leave();
      });
      ws.on("error", () => ws.terminate());
    });
  });
  return wss;
}
