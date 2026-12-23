import { parseMoneyText, type Money, type RoomType } from "@signal/core";
import { ApiError, isNetworkError, type QuickProposal } from "@signal/client";
import type { Store } from "./store";

/** The budget proposal made from a sketch on this phone, so its list can be gone on with. */
export interface Draft {
  optionId: string;
  proposalId: string;
  roomType: RoomType;
  /** The tiers the client sees; none when there is only one budget. */
  tiers: string[];
  /** The sketch it was worked out from. */
  surveyVersion: number;
  /** The client has its link: a new one is made instead of working this one out again. */
  sent?: boolean;
}

/** Something to tell the person, in words. */
export class Told extends Error {}

/** What went wrong, in a sentence for the person. */
export function problem(e: unknown): string {
  if (e instanceof Told) return e.message;
  if (isNetworkError(e)) return "A proposal needs a connection. Your sketch is safe on this phone; try again when you're online.";
  // The server's own words offer an upgrade, which the app can't sell.
  if (e instanceof ApiError && e.status === 402) return "This team has no new proposals left this month. You can still open and change the ones you have.";
  if (e instanceof ApiError && e.status === 401) return "Please log in again to create a proposal.";
  return e instanceof Error ? e.message : String(e);
}

/** The sketch as it is on this phone, on the server: the proposal is worked out there. */
export async function sendSketch(store: Store, roomId: string): Promise<void> {
  const waiting = () => {
    const r = store.getState().rooms[roomId];
    return !r || r.dirty || r.pendingCreate || r.pendingName !== undefined;
  };
  for (let i = 0; i < 2 && waiting(); i++) await store.sync();
  if (!waiting()) return;
  const { state, message } = store.getState().sync;
  throw new Told(state === "error" && message ? message : problem(new TypeError("Network request failed")));
}

/** Whether a draft's list no longer matches the sketch it came from. */
export function sketchChanged(store: Pick<Store, "getState">, roomId: string, draft: Draft): boolean {
  const room = store.getState().rooms[roomId];
  return !!room && (room.dirty || room.meta.surveyVersion !== draft.surveyVersion);
}

/**
 * Make the proposal, or work an unsent one out again in place. Edits to the unsent one's list are
 * replaced. One that was sent or deleted elsewhere meanwhile is left alone, and a new one is made.
 */
export async function createFromSketch(store: Store, roomId: string, input: { roomType: RoomType; tiers: string[]; paper: "A4" | "Letter" }): Promise<Draft> {
  await sendSketch(store, roomId);
  const surveyVersion = store.getState().rooms[roomId]!.meta.surveyVersion;
  const before = store.getState().drafts[roomId];
  const make = (replace?: { optionId: string; proposalId: string }) => store.api().quickProposal(roomId, { ...input, replace });
  let made: QuickProposal;
  if (before && !before.sent) {
    made = await make({ optionId: before.optionId, proposalId: before.proposalId }).catch((e: unknown) => {
      if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return make();
      throw e;
    });
  } else made = await make();
  store.keepOption(made.option);
  const draft: Draft = { optionId: made.option.id, proposalId: made.proposalId, roomType: input.roomType, tiers: made.tiers.length > 1 ? made.tiers.map((t) => t.id).filter((t) => input.tiers.includes(t)) : [], surveyVersion };
  store.setDraft(roomId, draft);
  return draft;
}

/** Change which tiers the client sees, leaving the list as it is. */
export async function changeTiers(store: Store, roomId: string, draft: Draft, tiers: string[]): Promise<void> {
  if (tiers.join() === draft.tiers.join()) return;
  const { doc } = await store.api().proposal(draft.proposalId);
  await store.api().saveProposal(draft.proposalId, { doc: { ...doc, budgetTiers: { show: tiers.length > 1, shown: tiers } } });
  store.setDraft(roomId, { ...draft, tiers });
}

/** The paper people print on where the phone is. */
export function phonePaper(locale = Intl.DateTimeFormat().resolvedOptions().locale): "A4" | "Letter" {
  const region = /[-_]([A-Z]{2})\b/.exec(locale)?.[1];
  return region && ["US", "CA", "MX", "PH", "CL", "CO", "VE", "GT", "CR", "PA", "DO", "PR"].includes(region) ? "Letter" : "A4";
}

/** A price as a field holds it: "1600", "8.50". */
export const priceText = (m: Money): string => (m.amount ? (m.amount / 100).toFixed(m.amount % 100 ? 2 : 0) : "");

/** A price typed in a field. Empty is no price yet; null can't be read. */
export function readPrice(text: string, currency: string): Money | null {
  const amount = text.trim() ? parseMoneyText(text) : 0;
  return amount === null ? null : { amount, currency };
}

/** An amount typed in a field, above zero; null can't be read. */
export function readQuantity(text: string): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) && n > 0 ? n : null;
}

