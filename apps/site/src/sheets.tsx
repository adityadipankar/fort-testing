import { Caret, Icon } from "./icons";

/**
 * The drafting sheets behind the homepage's cards (prototype): a card opens
 * into a sheet drawn on the page's dot grid, with a title block and one moving
 * picture. Rendered closed; sheet-client.ts opens, turns and plays them.
 */
type Piece = { file: string; is: string; alt: string };
type Sheet = { slug: string; name: string; title: string; /** Drafting lines along the pictures, with a crosshair wherever two meet. */ drafted?: boolean; hero?: readonly Piece[]; points?: readonly { title: string; text: string; piece: string }[] };

export const SHEETS: readonly Sheet[] = [
  {
    slug: "speed",
    name: "Speed",
    title: "Proposal sent before you've left the site",
    drafted: true,
    // Every piece is the product's own output for one room: see the note in each file.
    hero: [
      { file: "sheet-sketch", is: "sketch", alt: "A survey sketch of a conference room: camera and display on the north wall, a floor box in the table, speakers in the ceiling." },
      { file: "sheet-prices", is: "prices", alt: "The room's bill of materials on the phone, priced line by line, with a grand total of $5,269.00." },
      { file: "sheet-proposal", is: "proposal", alt: "The cover of the proposal for Frankfurt HQ Refit, prepared by Northline AV." },
      { file: "sheet-link", is: "link", alt: "The proposal's client link, ready to copy: your client reads it and accepts it without an account." },
    ],
    points: [
      { piece: "sketch", title: "Survey on site", text: "Sketch the room and place the gear on your phone, even with no signal." },
      { piece: "prices", title: "Instant pricing", text: "Prices come from your team's own library and price lists." },
      { piece: "proposal", title: "Proposal in minutes", text: "Built from the sketch, flowmap and BOM you already have." },
      { piece: "link", title: "Paperwork done for you", text: "Your client accepts by link. Invoices follow from the same proposal." },
    ],
  },
  { slug: "credibility", name: "Credibility", title: "Every proposal looks like your best work" },
  { slug: "accuracy", name: "Accuracy", title: "Designed right, priced right" },
  { slug: "connection", name: "Connection", title: "Everyone and everything in one flow" },
  { slug: "flexibility", name: "Flexibility", title: "Changes, handled in minutes" },
  { slug: "simplicity", name: "Simplicity", title: "If you can sketch it, you can design it" },
];

const letter = (i: number) => "ABCD"[i];

export function DraftingSheets({ assets }: { assets: string }) {
  return (
    <dialog className="sheet" aria-labelledby={`sheet-${SHEETS[0]!.slug}`}>
      <svg className="sheet-frame" aria-hidden="true" />
      <div className="sheet-page">
        {SHEETS.map((s, n) => (
          <section key={s.slug} className="sheet-body" data-sheet={s.slug} data-name={s.name} data-drafted={s.drafted ? "" : undefined} aria-labelledby={`sheet-${s.slug}`} hidden={n > 0}>
            <svg className="sheet-draft" aria-hidden="true" />
            <h2 id={`sheet-${s.slug}`} tabIndex={-1}>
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
                  <li key={x.title} className={`is-${x.piece}`}>
                    <span className="sheet-letter" aria-hidden="true">{letter(i)}</span>
                    <h3>{x.title}</h3>
                    <p>{x.text}</p>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ))}
      </div>
      <button type="button" className="sheet-btn sheet-close" aria-label="Close">
        <Icon name="close" />
      </button>
      <div className="sheet-block">
        <p aria-live="polite">
          <b>{SHEETS[0]!.name}</b>
          <span>
            Sheet <i>1</i> of {SHEETS.length}
          </span>
        </p>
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
