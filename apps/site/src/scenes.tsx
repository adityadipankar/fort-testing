/**
 * The product itself beside each part of the story, in the homepage's bento
 * format (Aditya, 2026-12-23): a wide picture next to a narrow one on the dot
 * grid, each whole, with one line of text. By feature group (content.ts).
 * Pictures are public/shot-<name>-light.webp, taken from the app with the
 * sample project in the website's palette.
 */
import type { ReactNode } from "react";
import { ASSETS, BentoWindow, bentoShot, Loop } from "./pages";
import { Phone, PhoneLoop } from "./phone";

type Pic = { shot: string; w: number; h: number; alt: string };
type Scene = { title: string; size: "wide" | "narrow" | "half" } & (Pic | { bento: string } | { phone: string; alt: string }) & {
    /** Shown instead when the page's hero already has this picture. */
    instead?: Pic & { title: string };
  };

const MAP: Pic = { shot: "flowmap", w: 1440, h: 900, alt: "The flowmap editor: layers on the left, devices joined by cables in the middle, and the room's totals on the right." };
const COVERAGE: Pic = { shot: "coverage", w: 1200, h: 760, alt: "A room sketch in the browser, with a camera's view and a speaker's coverage shaded." };

const SCENES: Record<string, Scene[][]> = {
  survey: [
    [
      { size: "narrow", title: "Saved with no signal, synced later", phone: "phone-offline", alt: "The sketch saved on the phone with no signal: a bar at the top says Not synced, offline, with a Sync changes button." },
      { size: "wide", title: "Straight to the engineer's screen", shot: "survey", w: 1120, h: 780, alt: "The same room sketch open in RiggStudio, with its wall, floor and ceiling areas and the devices in each.", instead: { ...COVERAGE, title: "Coverage, checked before anyone drills" } },
    ],
  ],
  drawing: [[{ size: "wide", title: "Camera views and speaker coverage, to scale", ...COVERAGE }, { size: "narrow", title: "Draw it on site or at your desk", phone: "phone-sketch", alt: "Rigg Survey: a room drawn to scale on the phone." }]],
  flowmap: [
    [
      { size: "wide", title: "Every cable runs from port to port", shot: "flowmapzoom", w: 1200, h: 800, alt: "A whole flowmap: devices in their areas, joined by cables from port to port, and the rack.", instead: { ...MAP, title: "The whole room on one canvas" } },
      { size: "narrow", title: "Racks fill up as you design", bento: "install" },
    ],
    [
      { size: "narrow", title: "Mistakes caught on the drawing", shot: "checks", w: 300, h: 560, alt: "The Checks panel: devices with nothing connected, a cable with no type and a device with no product." },
      { size: "wide", title: "A cable schedule, ready for install day", shot: "cables", w: 1200, h: 760, alt: "A cable schedule: each cable's ID, both ends, signal, type and length, with the total length." },
    ],
  ],
  bom: [
    [
      { size: "wide", title: "Quantities and prices from the drawing", shot: "bom", w: 1280, h: 890, alt: "A bill of materials grouped by area, with quantities, unit prices and totals.", instead: { ...MAP, title: "Devices and cables, counted as you draw" } },
      { size: "narrow", title: "Your price on every device", shot: "price", w: 360, h: 556, alt: "A display's price and details: brand, model, part number, unit price, cost, margin and install time." },
    ],
  ],
  proposals: [
    [
      { size: "narrow", title: "A cover from the gallery, or your own", shot: "cover", w: 420, h: 916, alt: "The proposal's cover settings: title, template and a gallery of room pictures." },
      { size: "wide", title: "Your client signs from a link", shot: "accept", w: 1280, h: 860, alt: "A proposal as the client sees it, with the terms and a place to sign, and no account needed." },
    ],
  ],
  invoicing: [
    [
      { size: "half", title: "Bill the job in stages", shot: "billing", w: 540, h: 316, alt: "The Billing dialog: deposit, progress and final stages of an accepted proposal." },
      { size: "half", title: "Invoices in your branding", shot: "invoice", w: 1280, h: 800, alt: "An invoice with the team's logo, the balance due and a place to record payments." },
    ],
  ],
  collaboration: [
    [
      { size: "wide", title: "Everyone on the same drawing, live", bento: "team" },
      { size: "narrow", title: "Questions pinned where they matter", shot: "comment", w: 300, h: 284, alt: "A comment thread on a flowmap: a teammate asks to move a display, and the surveyor answers." },
    ],
  ],
  workspace: [
    [
      { size: "half", title: "Pick up where you left off", shot: "home", w: 1200, h: 760, alt: "The RiggStudio home screen with recent sketches and flowmaps." },
      { size: "half", title: "Start from a room, not a blank page", bento: "calm" },
    ],
  ],
  about: [
    [
      { size: "narrow", title: "Start on site", bento: "survey" },
      { size: "wide", title: "One source of truth", ...MAP },
    ],
    [
      { size: "half", title: "Built for the whole team", bento: "team" },
      { size: "half", title: "Calm, precise tools", bento: "calm" },
    ],
  ],
};

function picture(s: Scene): ReactNode {
  if ("bento" in s) return bentoShot(s.bento);
  if ("phone" in s) return <Phone src={`${ASSETS}/shot-${s.phone}.webp`} alt={s.alt} />;
  const img = <img src={`${ASSETS}/shot-${s.shot}-light.webp`} alt={s.alt} width={s.w} height={s.h} loading="lazy" decoding="async" />;
  return s.w >= 1000 ? <BentoWindow>{img}</BentoWindow> : img;
}

/** A close view of one screen, drawn as a page so its text stays sharp and it reflows on a phone. */
const part = (file: string, title: string, tall = false) => <iframe className={`part-card${tall ? " is-tall" : ""}`} src={`${ASSETS}/${file}.html`} title={title} loading="lazy" tabIndex={-1} inert />;

const ROOM_ALT = "An architect's floor plan dropped on a sheet. The boardroom is clicked, then Use this room, and the sheet shows only that room, cropped to its walls.";
const PACKAGE_ALT = "Six sheets of one drawing package: floor plan, wall elevations, signal flow, rack layout, cable schedule and site requirements, numbered AV-101 to AV-901.";
/** content.ts's PACKAGE_PARTS. Phones get a closer view of each. */
const PACKAGE: (() => ReactNode)[] = [
  () => (
    <>
      <span className="part-shot">
        <Loop name="floor-plan-room" w={1660} h={1320} alt={ROOM_ALT} />
      </span>
      <span className="part-shot is-small">
        <Loop name="floor-plan-room-small" w={980} h={972} alt={ROOM_ALT} />
      </span>
    </>
  ),
  () => (
    <>
      <span className="part-shot">
        <img src={`${ASSETS}/shot-package-light.webp`} alt={PACKAGE_ALT} width={2400} height={1387} loading="lazy" decoding="async" />
      </span>
      <span className="part-shot is-small">
        <img src={`${ASSETS}/shot-package-small-light.webp`} alt={PACKAGE_ALT} width={1344} height={1745} loading="lazy" decoding="async" />
      </span>
    </>
  ),
];

/** The picture beside each section of a product page, in the order of its `parts` (content.ts). None is the one the page opens with. */
const PARTS: Record<string, (() => ReactNode)[]> = {
  "rigg-survey": [
    () => picture({ size: "narrow", title: "", phone: "phone-draw", alt: "A room half drawn on the phone: the north wall and the floor are done, and the ceiling is being dragged out, its size showing as it grows." }),
    () => <PhoneLoop src={`${ASSETS}/survey-sync.html`} title="A sketch on the phone. With no signal, a bar says Not synced, offline. Back online it says Syncing, then All synced." />,
    () => picture({ size: "narrow", title: "", phone: "phone-media", alt: "A display on the north wall with what was captured on site: two photos, a voice note and a video." }),
  ],
  "rigg-flowmap": [
    () => picture({ size: "wide", title: "", shot: "map-survey", w: 960, h: 672, alt: "A new flowmap made from a survey: a camera and an access point on the North Wall and a projector on the Ceiling, each with its ports, before any cables." }),
    cables,
    () => picture({ size: "narrow", title: "", shot: "checks", w: 300, h: 560, alt: "The Checks panel: devices with nothing connected, a cable with no type and a device with no product." }),
    ...PACKAGE,
  ],
  "drawing-package": PACKAGE,
  "rigg-bom": [
    () => part("bom-swap", "The display's card on a flowmap and its lines on the linked bill of materials, before and after: NEC P501 at $2,490.00 becomes Sony FW-65BZ40L at $2,600.00, and the grand total goes from $21,690.25 to $21,800.25.", true),
    () => part("bom-margin", "A bill of materials with costs shown: unit cost, unit price and margin on each line, one line under the team's minimum margin marked in red, and the whole room's cost and margin."),
    () => part("bom-library", "The team catalog: each product's price, how old it is and the price list it came from, with two old prices flagged."),
  ],
  "rigg-proposals": [
    () => part("proposal-from-bom", "A bill of materials in Rigg BOM beside the page it becomes in the proposal: the same lines and prices, with the makers' logos and Northline AV's own.", true),
    () => <iframe className="part-page" src={`${ASSETS}/proposal-options.html`} title="The proposal's Investment page: Option A, Standard, at $21,690.25 and Option B, Premium, at $24,700.25." loading="lazy" tabIndex={-1} inert />,
    () => picture({ size: "narrow", title: "", phone: "phone-accept", alt: "Accept proposal, filling a phone's screen: the terms, the client's name and signature typed in, and the Accept and sign button." }),
  ],
};

/** The flowmap itself, its cables routing and bundling: a row as wide as the window. */
function cables(): ReactNode {
  return (
    <iframe
      src={`${ASSETS}/band-cables.html`}
      title="A flowmap of a room's devices and its equipment rack. Each cable finds its own way, cables going the same way gather into thick bundles with their names, and one bundle opens to show the cables inside."
      loading="lazy"
      tabIndex={-1}
      inert
    />
  );
}

function help(name: string, w: number, h: number, alt: string): ReactNode {
  return (
    <span className="part-shot">
      <img src={`${ASSETS}/help-shots/${name}.webp`} alt={alt} width={w} height={h} loading="lazy" decoding="async" />
    </span>
  );
}

/** A product page's sections: a heading and one sentence beside one whole picture. `sub`: under a heading of its own. */
export function Parts({ slug, parts, sub = false }: { slug: string; parts: readonly { title: string; text: string }[]; sub?: boolean }) {
  const Title = sub ? "h3" : "h2";
  return (
    <div className="parts">
      {parts.map((x, i) =>
        PARTS[slug]![i] === cables ? (
          <div key={x.title} className="cable-band">
            {cables()}
            <div>
              <h2 className="section-title">{x.title}</h2>
              <p>{x.text}</p>
            </div>
          </div>
        ) : (
          <div key={x.title} className="part">
            <div className="part-copy">
              <Title className="section-title">{x.title}</Title>
              <p>{x.text}</p>
            </div>
            <div className="scene-pic">{PARTS[slug]![i]!()}</div>
          </div>
        ),
      )}
    </div>
  );
}

/** `hero`: the picture the page opens with, so it isn't shown twice. `plain`: pictures without their line of text. */
export function Scenes({ id, hero, plain = false }: { id: string; hero?: string; plain?: boolean }) {
  return (
    <>
      {(SCENES[id] ?? []).map((row) => (
        <ul key={row[0]!.title} className={`scenes is-${row[0]!.size}-first${plain ? " is-plain" : ""}`}>
          {row.map((x) => {
            const s = x.instead && "shot" in x && x.shot === hero ? { ...x, ...x.instead } : x;
            return (
              <li key={s.title} className={`is-${s.size}`}>
                <div className="scene-pic">{picture(s)}</div>
                {plain ? null : <h3>{s.title}</h3>}
              </li>
            );
          })}
        </ul>
      ))}
    </>
  );
}
