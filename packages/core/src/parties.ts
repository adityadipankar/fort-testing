import type { OtherParty } from "./model";

/**
 * Who supplies and installs things (Aditya, 2026-12-24): the integrator unless
 * a device says otherwise. Set on the flowmap, not in the catalog, because it
 * is the project that decides it.
 */
export const PARTIES: readonly { id: OtherParty; label: string }[] = [
  { id: "electrical", label: "Electrical contractor" },
  { id: "general", label: "General contractor" },
  { id: "it", label: "IT or telecom team" },
  { id: "client", label: "Client" },
];
export const INTEGRATOR = "AV integrator";

export const partyLabel = (p?: OtherParty): string => PARTIES.find((x) => x.id === p)?.label ?? INTEGRATOR;

/** As it reads inside a sentence. */
const inText = (p?: OtherParty) => {
  const name = partyLabel(p);
  return /^[A-Z]{2}/.test(name) ? name : name[0]!.toLowerCase() + name.slice(1);
};

/** "Supplied by client". Empty for what the integrator supplies. */
export const suppliedText = (x: { suppliedBy?: OtherParty }): string => (x.suppliedBy ? `Supplied by ${inText(x.suppliedBy)}` : "");

/** Where a price would be, as drawings say it. */
export const suppliedShort = (p: OtherParty): string => (p === "client" ? "By client" : "By others");

/** Everything the integrator doesn't do for a line: "Supplied and installed by client". Empty when it does both. */
export function partiesText(x: { suppliedBy?: OtherParty; installedBy?: OtherParty }): string {
  if (x.suppliedBy && x.suppliedBy === x.installedBy) return `Supplied and installed by ${inText(x.suppliedBy)}`;
  const installed = x.installedBy ? `installed by ${inText(x.installedBy)}` : "";
  return x.suppliedBy ? [suppliedText(x), installed].filter(Boolean).join(", ") : installed && `I${installed.slice(1)}`;
}
