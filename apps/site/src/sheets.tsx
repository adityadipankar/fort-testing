import { Caret, Close } from "./icons";

/**
 * The drafting sheets behind the homepage's cards (prototype): a card opens
 * into a sheet drawn on the page's dot grid, with a title block and one moving
 * picture. Rendered closed; sheet-client.ts opens, turns and plays them.
 */
type Piece = { file: string; is: string; alt: string };
type Sheet = { slug: string; name: string; title: string; /** Two pages that one line sweeps across, plain to branded. */ swept?: boolean; hero?: readonly Piece[]; /** One line under a picture, two at most to each. */ points?: readonly { text: string; piece: string }[] };

export const SHEETS: readonly Sheet[] = [
  {
    slug: "speed",
    name: "Speed",
    title: "Proposal sent before you've left the site",
    // Every piece is the product's own output for one room: see the note in each file.
    hero: [
      { file: "sheet-sketch", is: "sketch", alt: "A survey sketch of a conference room: camera and display on the north wall, a floor box in the table, speakers in the ceiling." },
      { file: "sheet-prices", is: "prices", alt: "The sketch's four devices, each with its symbol, its maker's logo, its model and its price, and a total of $6,090.00." },
      { file: "sheet-proposal", is: "proposal", alt: "The cover of the proposal for Frankfurt HQ Refit, prepared by Northline AV." },
      { file: "sheet-link", is: "link", alt: "The proposal on the client's phone, opened from its link and signed: Accepted on 23 December 2026 by Hanna Vogel." },
    ],
    points: [
      { piece: "sketch", text: "Sketch it on your phone" },
      { piece: "prices", text: "Priced from your own lists" },
      { piece: "proposal", text: "Built from the same design" },
      { piece: "link", text: "Accepted by link" },
    ],
  },
  {
    slug: "credibility",
    name: "Credibility",
    title: "Every proposal looks like your best work",
    swept: true,
    hero: [
      { file: "sheet-cover", is: "cover", alt: "The cover of a proposal for Frankfurt HQ Refit, with a photo of a meeting room and Northline AV's logo." },
      { file: "sheet-bom", is: "bom", alt: "A bill of materials in Rigg BOM's editor, five priced lines, turning into its page in the proposal: the same lines with their makers' logos, under Northline AV's logo, and the same total of $9,490.00." },
    ],
    points: [
      { piece: "cover", text: "Your logo on every page" },
      { piece: "cover", text: "A cover to suit the job" },
      { piece: "bom", text: "Maker logos by the products" },
      { piece: "bom", text: "Priced from your BOM" },
    ],
  },
  { slug: "connection", name: "Connection", title: "Everyone and everything in one flow",
    // One camera, from the site walk to the client's yes: it lights up in the first three in turn.
    hero: [
      { file: "sheet-phone", is: "phone", alt: "Rigg Survey on a phone: a camera, CA-01, placed on the north wall of Conference Room 4.02." },
      { file: "sheet-wired", is: "wired", alt: "The same camera on the flowmap, wired to a port of the network switch, with a teammate's cursor beside it." },
      { file: "sheet-priced", is: "priced", alt: "The same camera on the bill of materials: one AVer CAM-PTZ310 at $1,890.00, among the room's other devices." },
      { file: "sheet-approved", is: "approved", alt: "The client's page for the proposal, showing that Hanna Vogel accepted it on 23 December 2026." },
    ],
    points: [
      { piece: "phone", text: "Placed on site" },
      { piece: "wired", text: "Wired by the engineer" },
      { piece: "priced", text: "Priced on the BOM" },
      { piece: "approved", text: "Accepted by the client" },
    ],
  },
  { slug: "accuracy", name: "Accuracy", title: "Designed right, priced right",
    hero: [
      { file: "sheet-measured", is: "measured", alt: "A survey sketch of a room with the length of every wall typed in, from 0.80 to 8.00 meters." },
      { file: "sheet-check", is: "check", alt: "Two devices on the flowmap. A check marks a cable that joins HDMI to Ethernet; the cable is moved to the HDMI port and no problems are found." },
      { file: "sheet-rack", is: "rack", alt: "An equipment rack with its totals: 3U of 4U used, 341 W, 1,163 BTU/h and 9.7 kg." },
      { file: "sheet-cables", is: "cables", alt: "Cables C-002, C-006 and C-007 run from a display, a camera and an access point and gather into one thick trunk, labeled 3 × 10GXS12, into the rack's network switch. Under it: 9 cables in this room, $430.25." },
    ],
    points: [
      { piece: "measured", text: "Measured on site" },
      { piece: "check", text: "Mistakes caught on the drawing" },
      { piece: "rack", text: "Power, heat and space, added up" },
      { piece: "cables", text: "Clean cabling, drawn and counted" },
    ],
  },
  { slug: "simplicity", name: "Simplicity", title: "If you can sketch it, you can design it",
    // One small room: sketched, turned into cards, and the first cable drawn.
    hero: [
      { file: "sheet-finger", is: "finger", alt: "Rigg Survey on a phone: a finger drags out a rectangle, 2.14 by 1.15 meters, under a wall with a display and a camera." },
      { file: "sheet-becomes", is: "becomes", alt: "The same wall on the flowmap: the display and the camera are now cards with their ports, brand and model not set yet." },
      { file: "sheet-drag", is: "drag", alt: "A cable dragged from a floor box's HDMI port to the display's HDMI IN 1; the ports that fit are lit." },
      { file: "sheet-templates", is: "templates", alt: "Two templates: Residential, with 24 devices and 36 cables, and Network room, with 17 devices and 28 cables." },
    ],
    points: [
      { piece: "finger", text: "Draw it with a finger" },
      { piece: "becomes", text: "It becomes a flowmap" },
      { piece: "drag", text: "Drag to connect" },
      { piece: "templates", text: "Or start from a template" },
    ],
  },
  { slug: "flexibility", name: "Flexibility", title: "Changes, handled once",
    // The swap in the first carries on through the other three.
    hero: [
      { file: "sheet-swap", is: "swap", alt: "A display on the flowmap, changed from an NEC P501 to a Sony FW-65BZ40L picked from the team catalog." },
      { file: "sheet-follows", is: "follows", alt: "The bill of materials linked to the flowmap: the new display at $2,600.00, and the grand total going from $21,690.25 to $21,800.25." },
      { file: "sheet-line", is: "line", alt: "The proposal's bill of materials page, with the same new display on its third line." },
      { file: "sheet-options", is: "options", alt: "The proposal's investment page: Option A, Standard, going from $21,690.25 to $21,800.25 with the new display, and Option B, Premium, at $24,700.25." },
    ],
    points: [
      { piece: "swap", text: "Swap the display" },
      { piece: "follows", text: "The BOM follows" },
      { piece: "line", text: "So does the proposal" },
      { piece: "options", text: "Two options, each with its own total" },
    ],
  },
];

/** A sheet's headline, which is also the title of the card that opens it. */
export const sheetTitle = (slug: string) => SHEETS.find((s) => s.slug === slug)!.title;

/** Between a sheet's subject and its headline. */
const BETWEEN = "/";

const letter = (i: number) => "ABCD"[i];

/** `pages`: the page behind each sheet's card, linked from the title block. */
export function DraftingSheets({ assets, pages }: { assets: string; pages: Record<string, { href: string; more: string }> }) {
  const first = pages[SHEETS[0]!.slug];
  return (
    <dialog className="sheet" aria-labelledby={`sheet-${SHEETS[0]!.slug}`}>
      <svg className="sheet-frame" aria-hidden="true" />
      <div className="sheet-page">
        {SHEETS.map((s, n) => (
          <section key={s.slug} className="sheet-body" data-sheet={s.slug} data-name={s.name} data-page={pages[s.slug]?.href} data-more={pages[s.slug]?.more} data-swept={s.swept ? "" : undefined} aria-labelledby={`sheet-${s.slug}`} hidden={n > 0}>
            <svg className="sheet-draft" aria-hidden="true" />
            <h2 id={`sheet-${s.slug}`} tabIndex={-1}>
              <span className="sheet-lead">
                {s.name}
                <span className="sr-only">:</span> <i aria-hidden="true">{BETWEEN}</i>
              </span>{" "}
              {s.title}
            </h2>
            {s.hero ? (
              <div className="sheet-hero">
                  {s.hero.map((h, i) => (
                    <div key={h.file} className={`sheet-piece is-${h.is}`} role="img" aria-label={h.alt}>
                      <iframe src={`${assets}/${h.file}.html`} title={h.alt} loading="lazy" tabIndex={-1} inert aria-hidden="true" />
                    </div>
                  ))}
              </div>
            ) : null}
            {s.points ? (
              <ol className="sheet-points">
                {s.points.map((x, i) => (
                  <li key={x.text} className={`is-${x.piece}`}>
                    <span className="sheet-letter" aria-hidden="true">{letter(i)}</span>
                    <h3>{x.text}</h3>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ))}
      </div>
      <button type="button" className="sheet-btn sheet-close" aria-label="Close">
        <Close />
      </button>
      <div className="sheet-block">
        <div className="sheet-title">
          <p aria-live="polite">
            <b>{SHEETS[0]!.name}</b>
            <span>
              Sheet <i>1</i> of {SHEETS.length}
            </span>
          </p>
          <a href={first?.href}>{first?.more}</a>
        </div>
        <button type="button" className="sheet-btn is-back" aria-label="Previous sheet">
          <Caret />
        </button>
        <button type="button" className="sheet-btn is-next" aria-label="Next sheet">
          <Caret />
        </button>
      </div>
    </dialog>
  );
}
