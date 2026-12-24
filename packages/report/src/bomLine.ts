import { formatMoney, type BomLine, type Money } from "@signal/core";
import { esc } from "./svg";

/** What a line someone else supplies says in a client's document. Which contractor it is, is on the drawing package. */
export const suppliedMark = (l: BomLine): string => (l.suppliedBy ? `Supplied by ${l.suppliedBy === "client" ? "client" : "others"}` : "");

/** The longest description a BOM row has room for. */
const DESC_CHARS = 44;

/** A BOM line's description, saying so when someone else supplies it. The name gives way, so the mark always shows. */
export function lineDesc(l: BomLine): string {
  const mark = suppliedMark(l);
  if (!mark) return l.name;
  const room = DESC_CHARS - mark.length - 3;
  return `${l.name.length > room ? `${l.name.slice(0, room - 1)}…` : l.name} · ${mark}`;
}

/** A line's price or total as it prints: a dash for what someone else supplies, which isn't priced. */
export const lineMoney = (l: BomLine, m: Money, locale?: string): string => (l.suppliedBy ? "—" : esc(formatMoney(m, locale)));
