import { api } from "../api";

/** Someone else with the same flowmap open (mirrors apps/api/src/live.ts). */
export interface Peer {
  id: string;
  user: { id: string; name: string };
  /** 0..5, a presence colour (CSS class `peer-N`). */
  color: number;
  /** Pointer position in map coordinates, null when off the map. */
  cursor: { x: number; y: number } | null;
  selection: { kind: string; id: string } | null;
  /** The part of the map on their screen (map coordinates: centre and size), for following them. */
  view: { x: number; y: number; w: number; h: number } | null;
  /** Cursor chat: what they're saying (30 characters at most); done = they've gone idle and it's fading out. */
  chat: { text: string; done: boolean } | null;
}

export const CHAT_MAX = 30;

export type ServerMessage =
  | { type: "welcome"; id: string; peers: Peer[] }
  | { type: "join"; peer: Peer }
  | { type: "leave"; id: string }
  | { type: "peer"; id: string; cursor: Peer["cursor"]; selection: Peer["selection"]; view: Peer["view"]; chat: Peer["chat"] }
  | { type: "saved"; version: number; design: unknown; status?: string; by: string | null };

/** connecting: joining; live: in the room; retrying: lost, trying again; off: this server has no live rooms. */
export type LiveStatus = "connecting" | "live" | "retrying" | "off";

export interface LiveHandlers {
  onStatus?: (s: LiveStatus) => void;
  /** The room's people changed (joined, left, moved, selected). */
  onPeers: (peers: Peer[]) => void;
  /** Someone saved a new version (or changed the status). */
  onSaved: (m: Extract<ServerMessage, { type: "saved" }>) => void;
  /** (Re)connected: catch up on anything saved while the socket was down. */
  onConnected: () => void;
}

const SEND_EVERY_MS = 50;

/**
 * One flowmap's live room: who else is here, their cursors and selections, and
 * every version they save. Reconnects with backoff; sends my cursor at most
 * every 50ms. `id` is this connection, sent with saves so they aren't echoed.
 */
export class LiveRoom {
  id: string | null = null;
  private ws: WebSocket | null = null;
  private peers = new Map<string, Peer>();
  private closed = false;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private mine: { cursor: Peer["cursor"]; selection: Peer["selection"]; view: Peer["view"]; chat: Peer["chat"] } = { cursor: null, selection: null, view: null, chat: null };
  private lastSent = 0;
  private sendTimer: ReturnType<typeof setTimeout> | null = null;
  private unsupported = false;

  constructor(
    private optionId: string,
    private h: LiveHandlers,
  ) {
    void this.connect();
  }

  private emit() {
    this.h.onPeers([...this.peers.values()]);
  }

  private async connect() {
    if (this.closed || this.unsupported) return;
    this.h.onStatus?.(this.retry ? "retrying" : "connecting");
    let url: string;
    try {
      const { ticket, url: base } = await api.liveTicket(this.optionId);
      if (!ticket) {
        // This server has no live rooms (e.g. the serverless demo): plain saves only.
        this.unsupported = true;
        this.h.onStatus?.("off");
        return;
      }
      const apiBase = (import.meta.env.VITE_API_URL ?? "/api").replace(/\/+$/, "");
      const local = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${apiBase}/live`;
      url = `${base ?? import.meta.env.VITE_LIVE_URL ?? local}?ticket=${encodeURIComponent(ticket)}`;
    } catch (e) {
      console.warn("Live editing: couldn't get a ticket", e);
      return this.again();
    }
    if (this.closed) return;
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onmessage = (e) => {
      let m: ServerMessage;
      try {
        m = JSON.parse(String(e.data)) as ServerMessage;
      } catch {
        return;
      }
      if (m.type === "welcome") {
        this.retry = 0;
        this.h.onStatus?.("live");
        this.id = m.id;
        this.peers = new Map(m.peers.map((p) => [p.id, p]));
        this.emit();
        this.flush(true);
        this.h.onConnected();
      } else if (m.type === "join") {
        this.peers.set(m.peer.id, m.peer);
        this.emit();
      } else if (m.type === "leave") {
        this.peers.delete(m.id);
        this.emit();
      } else if (m.type === "peer") {
        const p = this.peers.get(m.id);
        if (p) this.peers.set(m.id, { ...p, cursor: m.cursor, selection: m.selection, view: m.view, chat: m.chat });
        this.emit();
      } else if (m.type === "saved") {
        this.h.onSaved(m);
      }
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      if (!this.closed) console.warn(`Live editing: connection to ${url.split("?")[0]} closed (${e.code})`);
      this.ws = null;
      this.id = null;
      this.peers.clear();
      this.emit();
      this.again();
    };
  }

  private again() {
    if (this.closed) return;
    this.h.onStatus?.("retrying");
    const wait = Math.min(15_000, 1000 * 2 ** this.retry++);
    this.timer = setTimeout(() => void this.connect(), wait);
  }

  /** My pointer (map coordinates), selection and view, for everyone else's screen. */
  update(next: Partial<typeof this.mine>) {
    this.mine = { ...this.mine, ...next };
    this.flush(false);
  }

  private flush(now: boolean) {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const wait = now ? 0 : SEND_EVERY_MS - (Date.now() - this.lastSent);
    if (wait > 0) {
      this.sendTimer ??= setTimeout(() => {
        this.sendTimer = null;
        this.flush(true);
      }, wait);
      return;
    }
    this.lastSent = Date.now();
    ws.send(JSON.stringify({ type: "peer", ...this.mine }));
  }

  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.sendTimer) clearTimeout(this.sendTimer);
    this.ws?.close();
    this.ws = null;
  }
}
