import { CABLE_TYPES, ITEM_TYPES, isItemType } from "./itemTypes";
import type { Product, ProductCategory } from "./model";

/**
 * Which built-in item type a product is, told from its category and name.
 *
 * Price lists and hand-typed items only say "65in UHD commercial display";
 * grouping like with like (tiers, the shared catalog) needs "type_display_65".
 * Only clear matches count: a wrong type is worse than none, so anything
 * unsure stays undefined and the category alone is used.
 */

const BY_ID = new Map([...ITEM_TYPES, ...CABLE_TYPES].map((t) => [t.id, t]));
const BY_NAME = new Map([...ITEM_TYPES, ...CABLE_TYPES].map((t) => [`${t.category}|${t.name.toLowerCase()}`, t.id]));

/** The built-in type with this id. */
export const itemTypeOf = (id: string | undefined): Product | undefined => (id ? BY_ID.get(id) : undefined);

/** Screen size in inches from a name: 65", 65-inch, 65 in, 65” . */
function inches(text: string): number | undefined {
  const m = /(\d{1,3}(?:\.\d)?)\s*-?\s*(?:"|”|″|''|inch(?:es)?\b|in\b)/i.exec(text);
  return m ? Number(m[1]) : undefined;
}

/** Screen diagonal of a display or projection screen: its own field, or read from the name. */
export function guessScreenInches(p: Pick<Product, "name" | "category" | "screenInches">): number | undefined {
  if (p.category !== "display" && p.category !== "screen") return undefined;
  const size = p.screenInches ?? inches(p.name);
  return size && size >= 5 ? size : undefined;
}

/** A built-in size within `slack` inches of the real one ("64.5in class" is a 65). */
function nearest(size: number | undefined, sizes: readonly number[], slack: number): number | undefined {
  if (size === undefined) return undefined;
  const best = [...sizes].sort((a, b) => Math.abs(a - size) - Math.abs(b - size))[0]!;
  return Math.abs(best - size) <= slack ? best : undefined;
}

const DISPLAY_SIZES = [32, 43, 55, 65, 75, 86, 98, 110];

/** Kinds told by a word or two, tried in order within the product's category. */
const RULES: [ProductCategory, RegExp, string][] = [
  ["projector", /ultra.?short|\bust\b/i, "projector_ust"],
  ["camera", /video ?bar|all.in.one/i, "video_bar"],
  ["camera", /document camera|visuali[sz]er/i, "document_camera"],
  ["camera", /\bptz\b.*\bndi\b|\bndi\b.*\bptz\b/i, "ptz_camera_ndi"],
  ["camera", /\bptz\b.*\bsdi\b|\bsdi\b.*\bptz\b/i, "ptz_camera_sdi"],
  ["camera", /\bptz\b.*\bhdmi\b|\bhdmi\b.*\bptz\b/i, "ptz_camera_hdmi"],
  ["microphone", /ceiling.*(array|mic)|(array|mic).*ceiling/i, "ceiling_mic_array"],
  ["microphone", /table.*array|array.*table/i, "table_mic_array"],
  ["microphone", /gooseneck/i, "gooseneck_mic"],
  ["microphone", /boundary/i, "boundary_mic"],
  ["microphone", /speakerphone/i, "usb_speakerphone"],
  ["microphone", /wireless.*handheld|handheld.*wireless/i, "handheld_wireless_mic"],
  ["microphone", /wireless.*(lavalier|bodypack)|(lavalier|bodypack).*wireless/i, "lavalier_wireless_mic"],
  ["microphone", /paging/i, "paging_station"],
  ["speaker", /sound ?bar/i, "soundbar"],
  ["speaker", /pendant/i, "pendant_speaker"],
  ["speaker", /column/i, "column_speaker"],
  ["speaker", /line array/i, "line_array"],
  ["speaker", /surface.?mount/i, "surface_speaker"],
  ["extender", /av.?over.?ip.*(encoder|transmitter)|(encoder|transmitter).*av.?over.?ip/i, "av_over_ip_encoder"],
  ["extender", /av.?over.?ip.*(decoder|receiver)|(decoder|receiver).*av.?over.?ip/i, "av_over_ip_decoder"],
  ["extender", /hdbaset.*transmitter|transmitter.*hdbaset/i, "hdbaset_tx"],
  ["extender", /hdbaset.*receiver|receiver.*hdbaset/i, "hdbaset_rx"],
  ["network", /router|firewall/i, "router_firewall"],
  ["network", /media converter/i, "media_converter"],
  ["network", /injector/i, "poe_injector"],
  ["wireless_ap", /high.?density/i, "wireless_ap_high_density"],
  ["wireless_ap", /access point|wi-?fi/i, "wireless_ap"],
  ["control", /schedul/i, "room_scheduler"],
  ["control", /control processor/i, "control_processor"],
  ["control", /occupancy/i, "occupancy_sensor"],
  ["mount", /video ?wall/i, "mount_video_wall"],
  ["mount", /projector/i, "mount_projector"],
  ["mount", /articulating|full.?motion/i, "mount_display_articulating"],
  ["mount", /\btilt/i, "mount_display_tilt"],
  ["mount", /\bcart\b|floor stand/i, "mount_display_floor"],
  ["mount", /fixed/i, "mount_display_fixed"],
  ["accessory", /\bups\b/i, "ups_1500"],
  ["accessory", /\b(blank(ing)?|filler) (panel|plate)\b/i, "rack_blank_1u"],
];

/** What a product's own name calls it, tried in order: "display mount" is a mount and "HDMI cable" a cable, whatever else they mention. */
const NOUNS: [ProductCategory, RegExp][] = [
  ["mount", /\bmount(s|ing)?\b(?!ed)|\bbrackets?\b|\bfloor stand\b/i],
  ["cable", /\bcables?\b|\bpatch (lead|cord)s?\b/i],
  ["screen", /\bprojection screens?\b/i],
  ["projector", /\bprojectors?\b/i],
  ["microphone", /\bmic(rophone)?s?\b|\bspeakerphones?\b/i],
  ["speaker", /\bspeakers?\b|\bsubwoofers?\b|\bsound ?bars?\b/i],
  ["camera", /\bcameras?\b|\bptz\b|\bvideo ?bars?\b/i],
  ["control", /\btouch ?(panel|screen)s?\b|\bcontrol processors?\b|\bkeypads?\b/i],
  ["wireless_ap", /\baccess points?\b/i],
  ["floor_box", /\b(floor|table|wall) ?box(es)?\b/i],
  ["extender", /\bextenders?\b|\bhdbaset\b/i],
  ["network", /\b(network|poe|ethernet) switch(es)?\b|\brouters?\b|\bfirewalls?\b/i],
  ["switcher", /\bswitchers?\b/i],
  ["dsp", /\bdsp\b|\bmixers?\b/i],
  ["display", /\bdisplays?\b|\bmonitors?\b|\btvs?\b/i],
];

/** The category an item's name gives away, for new items nobody filed yet. */
export const guessCategory = (name: string): ProductCategory | undefined => NOUNS.find(([, re]) => re.test(name))?.[0];

export function guessItemType(p: Pick<Product, "id" | "name" | "category" | "itemType" | "description" | "screenInches">): string | undefined {
  if (itemTypeOf(p.itemType)?.category === p.category) return p.itemType;
  // Started from a built-in type and saved under its id.
  if (isItemType(p.id) && itemTypeOf(p.id)?.category === p.category) return p.id;
  const exact = BY_NAME.get(`${p.category}|${p.name.trim().toLowerCase()}`);
  if (exact) return exact;
  const type = (key: string) => (BY_ID.has(`type_${key}`) ? `type_${key}` : undefined);
  const text = `${p.name} ${p.description ?? ""}`;

  if (p.category === "display") {
    if (/\bled wall|video ?wall|cabinet|outdoor|teleprompter|clock|processor/i.test(text)) return undefined;
    const size = nearest(guessScreenInches(p) ?? inches(text), DISPLAY_SIZES, 1.5);
    if (!size) return undefined;
    if (/touch|interactive/i.test(text)) return type(`display_${size}_touch`);
    return type(`display_${size}`);
  }
  if (p.category === "control" && /touch ?(panel|screen)/i.test(text)) {
    const size = nearest(inches(text), [7, 10], 0.5);
    return size ? type(`touch_panel_${size}`) : undefined;
  }
  if (p.category === "network" && /\bpoe\b|power over ethernet/i.test(text) && /switch/i.test(text)) {
    const n = /\b(8|16|24|48)\s*-?\s*ports?\b/i.exec(text)?.[1];
    return n ? type(`poe_switch_${n}`) : undefined;
  }
  for (const [category, re, key] of RULES) if (p.category === category && re.test(text)) return type(key);
  return undefined;
}
