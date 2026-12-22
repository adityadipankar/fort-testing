/**
 * The product itself beside each part of the story, in the homepage's bento
 * format (Aditya, 2026-12-23): a wide picture next to a narrow one on the dot
 * grid, each whole, with one line of text. By feature group (content.ts).
 * Pictures are public/shot-<name>-light.webp, taken from the app with the
 * sample project in the website's palette.
 */
import type { ReactNode } from "react";
import { ASSETS, BentoWindow, bentoShot } from "./pages";
import { Phone } from "./phone";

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
      { size: "narrow", title: "Saved with no signal, synced later", phone: "phone-project", alt: "Rigg Survey: a project's sketches on the phone." },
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
      { size: "narrow", title: "Your price on every device", shot: "price", w: 300, h: 575, alt: "A display's details: brand, model, part number, unit price, cost, margin and install time." },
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
      { size: "narrow", title: "Start where the work starts, on site", bento: "survey" },
      { size: "wide", title: "Built for the whole team", bento: "team" },
    ],
    [
      { size: "wide", title: "Calm, precise tools", bento: "calm" },
      { size: "narrow", title: "One source of truth, down to the rack", bento: "install" },
    ],
  ],
};

function picture(s: Scene): ReactNode {
  if ("bento" in s) return bentoShot(s.bento);
  if ("phone" in s) return <Phone src={`${ASSETS}/shot-${s.phone}.webp`} alt={s.alt} />;
  const img = <img src={`${ASSETS}/shot-${s.shot}-light.webp`} alt={s.alt} width={s.w} height={s.h} loading="lazy" decoding="async" />;
  return s.w >= 1000 ? <BentoWindow>{img}</BentoWindow> : img;
}

/** `hero`: the picture the page opens with, so it isn't shown twice. */
export function Scenes({ id, hero }: { id: string; hero?: string }) {
  return (
    <>
      {(SCENES[id] ?? []).map((row) => (
        <ul key={row[0]!.title} className={`scenes is-${row[0]!.size}-first`}>
          {row.map((x) => {
            const s = x.instead && "shot" in x && x.shot === hero ? { ...x, ...x.instead } : x;
            return (
              <li key={s.title} className={`is-${s.size}`}>
                <div className="scene-pic">{picture(s)}</div>
                <h3>{s.title}</h3>
              </li>
            );
          })}
        </ul>
      ))}
    </>
  );
}
