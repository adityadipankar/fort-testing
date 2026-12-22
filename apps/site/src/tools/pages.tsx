/**
 * The free AV calculators at rigg.design/tools: an index page and one page per
 * calculator. Each page is static HTML with a worked example already filled in
 * (from views.ts), plus the inlined client.ts that recalculates as you type.
 * The text under each calculator explains the method, for people and for
 * search engines and AI answers.
 */
import type { ReactNode } from "react";
import { Arrow, FieldIcon, type FieldIconName } from "../icons";
import { app, CtaBand, href, type Page, PageHero, type SiteConfig } from "../pages";
import { ASPECTS, AWG, CIRCUITS, gaugeLabel, LAYOUTS, MM2, VIEWING_TASKS } from "./calc";
import { DISPLAY, DROP, fromRecord, type Outputs, SPEAKERS, type ToolView } from "./views";

type Faq = { q: string; a: string };

type ToolMeta = {
  path: string;
  file: string;
  /** Short name for cards and links. */
  name: string;
  title: string;
  description: string;
  blurb: string;
  faq: Faq[];
};

// ------------------------------------------------------------------ form pieces

function NumberField({ name, label, value, unit, lengthUnit = false, hint, step = "any", icon }: { name: string; label: string; value: string; unit?: string; lengthUnit?: boolean; hint?: string; step?: string; icon: FieldIconName }) {
  return (
    <label className="fld">
      <span className="fld-label">{label}</span>
      <span className="fld-input">
        <FieldIcon name={icon} />
        <input type="number" name={name} defaultValue={value} min="0" step={step} inputMode="decimal" required />
        {lengthUnit ? (
          <span className="fld-unit" data-unit="">
            m
          </span>
        ) : (
          unit && <span className="fld-unit">{unit}</span>
        )}
      </span>
      {hint && <span className="fld-hint">{hint}</span>}
    </label>
  );
}

function Units() {
  return (
    <fieldset className="seg">
      <legend className="fld-label">Units</legend>
      <label>
        <input type="radio" name="units" value="metric" defaultChecked />
        <span>Metres</span>
      </label>
      <label>
        <input type="radio" name="units" value="imperial" />
        <span>Feet</span>
      </label>
    </fieldset>
  );
}

function Choices({ name, legend, value, options }: { name: string; legend: string; value: string; options: Record<string, { label: string; hint: string }> }) {
  return (
    <fieldset className="choices">
      <legend className="fld-label">{legend}</legend>
      {Object.entries(options).map(([k, o]) => (
        <label key={k} className="choice">
          <input type="radio" name={name} value={k} defaultChecked={k === value} />
          <span className="choice-body">
            <b>{o.label}</b>
            <span>{o.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Select({ name, label, value, icon, children }: { name: string; label: string; value: string; icon: FieldIconName; children: ReactNode }) {
  return (
    <label className="fld">
      <span className="fld-label">{label}</span>
      <span className="fld-input fld-select">
        <FieldIcon name={icon} />
        <select name={name} defaultValue={value}>
          {children}
        </select>
      </span>
    </label>
  );
}

/** One line of the result panel. */
function Stat({ label, out, o }: { label: string; out: string; o: Outputs }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd data-out={out}>{o[out]}</dd>
    </div>
  );
}

function DesignInRigg({ c, text }: { c: SiteConfig; text: string }) {
  return (
    <div className="calc-cta">
      <p>{text}</p>
      <a className="btn btn-primary btn-block" href={app(c, "/?signup")}>
        Design this in Rigg <Arrow />
      </a>
    </div>
  );
}

function initial(view: ToolView): Outputs {
  return view.outputs(fromRecord(view.defaults), "metric")!;
}

function ToolShell({ meta, view, form, result, after }: { meta: ToolMeta; view: ToolView; form: ReactNode; result: ReactNode; after?: ReactNode }) {
  return (
    <>
      <PageHero eyebrow="Free AV tool" title={meta.name + " calculator"} intro={meta.blurb} />
      <div className="wrap" data-tool="">
        <section className="calc cards" aria-label={meta.name + " calculator"}>
          <form className="calc-form" data-calc={view.id} noValidate>
            <Units />
            {form}
          </form>
          <div className="calc-result" aria-live="polite">
            <div className="calc-out">
              <p className="calc-invalid">Enter positive numbers in every field to see the result.</p>
              {result}
            </div>
          </div>
        </section>
        {after}
      </div>
    </>
  );
}

function Explainer({ c, meta, children }: { c: SiteConfig; meta: ToolMeta; children: ReactNode }) {
  return (
    <>
      <section className="section wrap prose">{children}</section>
      <section className="section wrap" aria-labelledby="tool-faq">
        <p className="eyebrow">Questions</p>
        <h2 id="tool-faq" className="section-title">
          {meta.name}: common questions
        </h2>
        <dl className="faq">
          {meta.faq.map((f) => (
            <div key={f.q}>
              <dt>{f.q}</dt>
              <dd>{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="section wrap" aria-labelledby="more-tools">
        <h2 id="more-tools" className="section-title">
          More free AV tools
        </h2>
        <ToolCards c={c} except={meta.path} />
      </section>
      <CtaBand c={c} />
    </>
  );
}

// ------------------------------------------------------------------ the calculators

const DISPLAY_META: ToolMeta = {
  path: "/tools/display-size-calculator",
  file: "tools-display-size",
  name: "Display size and viewing distance",
  title: "Display size and viewing distance calculator | RiggStudio",
  description:
    "Free calculator: how big a screen a meeting room or classroom needs for its farthest viewer. Uses the 200x element-height (DISCAS) method and the 4-6-8 rule, in metres or feet.",
  blurb: "How big does the screen need to be for the person at the back to read it? Enter the farthest seat and what people will look at.",
  faq: [
    {
      q: "How do I work out what size screen a room needs?",
      a: "Measure from the screen to the farthest seat. For presentations, the image height should be at least one sixth of that distance; for detailed work like spreadsheets, one quarter; for video, one eighth. Then pick the smallest display whose image height meets it.",
    },
    {
      q: "What is the 4-6-8 rule?",
      a: "An old AV rule of thumb: image height should be at least 1/4 of the farthest viewing distance for detailed inspection, 1/6 for reading general content and 1/8 for passive viewing. It matches the 200x element-height method with the smallest element at 2%, 3% and 4% of the image height.",
    },
    {
      q: "What is DISCAS?",
      a: "DISCAS is ANSI/AVIXA V202.01, the AV industry standard for display image size. Its basic decision-making method says the farthest viewer should be no more than 200 times the height of the smallest element they need to read. This calculator uses that method; for analytical decision making (reading every detail of a dense image), use the full standard.",
    },
    {
      q: "How close can the front row sit?",
      a: "A common rule of thumb is no closer than about twice the image height, so the whole picture fits in a comfortable field of view without looking up too steeply.",
    },
  ],
};

function DisplayPage(c: SiteConfig) {
  const o = initial(DISPLAY);
  const d = DISPLAY.defaults;
  return (
    <>
      <ToolShell
        meta={DISPLAY_META}
        view={DISPLAY}
        form={
          <>
            <NumberField name="farthest" icon="distance" label="Farthest viewer from the screen" value={d.farthest!} lengthUnit />
            <Choices
              name="task"
              legend="What will people look at?"
              value={d.task!}
              options={Object.fromEntries(Object.entries(VIEWING_TASKS).map(([k, t]) => [k, { label: t.label, hint: `${t.hint}. Smallest text ${t.pct}% of screen height.` }]))}
            />
            <Select name="aspect" icon="screen" label="Aspect ratio" value={d.aspect!}>
              {Object.keys(ASPECTS).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
          </>
        }
        result={
          <>
            <p className="calc-kicker">Recommended display</p>
            <p className="calc-big" data-out="panel">
              {o.panel}
            </p>
            <p className="calc-note" data-out="panelNote">
              {o.panelNote}
            </p>
            <dl className="stats">
              <Stat label="Minimum image height" out="height" o={o} />
              <Stat label="Minimum image width" out="width" o={o} />
              <Stat label="Minimum diagonal" out="diagonal" o={o} />
              <Stat label="Closest comfortable seat" out="closest" o={o} />
            </dl>
            <DesignInRigg c={c} text="Place this display in a room, wire its ports back to the rack and get a priced BOM, all in one drawing." />
          </>
        }
        after={
          <section className="section calc-table-wrap" aria-labelledby="sizes">
            <h2 id="sizes" className="section-title">
              Common display sizes for this room
            </h2>
            <p className="body-lg measure">How far back each size can be read for the viewing task you chose.</p>
            <div className="table-scroll">
              <table className="calc-table">
                <thead>
                  <tr>
                    <th scope="col">Diagonal</th>
                    <th scope="col">Image height</th>
                    <th scope="col">Farthest seat</th>
                    <th scope="col">For this room</th>
                  </tr>
                </thead>
                <tbody data-out="tableHtml" dangerouslySetInnerHTML={{ __html: o.tableHtml! }} />
              </table>
            </div>
          </section>
        }
      />
      <Explainer c={c} meta={DISPLAY_META}>
        <h2>How the display size is calculated</h2>
        <p>
          The calculator follows the 200x rule from the basic decision-making method in ANSI/AVIXA V202.01 (DISCAS): the farthest viewer should sit
          no more than <b>200 times the height of the smallest element</b> they need to read, such as a line of text on a slide.
        </p>
        <ul>
          <li>Element height = farthest viewer distance ÷ 200</li>
          <li>Image height = element height ÷ the element's share of the screen (2%, 3% or 4%)</li>
          <li>Image width = image height × aspect ratio, and the diagonal follows from the two</li>
        </ul>
        <p>
          For a 6 m (20 ft) room showing slides, text at 3% of the screen gives a minimum image height of 6 ÷ (200 × 0.03) = 1 m, which is a 16:9
          diagonal of about 80″, so an 85″ display. These results are a starting point: check sightlines, mounting height and ambient light on
          site.
        </p>
      </Explainer>
    </>
  );
}

const SPEAKER_META: ToolMeta = {
  path: "/tools/speaker-spacing-calculator",
  file: "tools-speaker-spacing",
  name: "Ceiling speaker spacing",
  title: "Ceiling speaker spacing and coverage calculator | RiggStudio",
  description:
    "Free calculator: how many ceiling speakers a room needs and how far apart to space them, from ceiling height, ear height and coverage angle. Edge-to-edge, minimum overlap and edge-to-centre layouts, with SPL and amplifier power.",
  blurb: "How many ceiling speakers does a room need, and how far apart? Enter the room, the ceiling height and the speaker's coverage angle.",
  faq: [
    {
      q: "How far apart should ceiling speakers be?",
      a: "It depends on the ceiling height, the listeners' ear height and the speaker's coverage angle. Each speaker covers a circle at ear height of radius (ceiling height − ear height) × tan(coverage angle ÷ 2). Space them at twice that radius for edge-to-edge coverage, 1.4 times it for minimum overlap, or once it for edge-to-centre coverage.",
    },
    {
      q: "Which coverage pattern should I use?",
      a: "Edge to edge uses the fewest speakers but leaves quieter spots between them, which is fine for background music. Minimum overlap leaves no gaps and suits paging and foreground music. Edge to centre is the most even and is the usual choice for speech, conferencing and voice lift.",
    },
    {
      q: "What ear height should I use?",
      a: "About 1.2 m (4 ft) for seated listeners and 1.7 m (5.5 ft) for standing ones, such as in retail, lobbies and bars.",
    },
    {
      q: "How loud will it be?",
      a: "The calculator estimates the level directly under one speaker: sensitivity + 10 × log10(tap power) − 20 × log10(distance to the ear). Room reflections and neighbouring speakers usually add a few dB on top.",
    },
  ],
};

function SpeakerPage(c: SiteConfig) {
  const o = initial(SPEAKERS);
  const d = SPEAKERS.defaults;
  return (
    <>
      <ToolShell
        meta={SPEAKER_META}
        view={SPEAKERS}
        form={
          <>
            <div className="fld-row">
              <NumberField name="length" icon="length" label="Room length" value={d.length!} lengthUnit />
              <NumberField name="width" icon="width" label="Room width" value={d.width!} lengthUnit />
            </div>
            <div className="fld-row">
              <NumberField name="ceiling" icon="height" label="Ceiling height" value={d.ceiling!} lengthUnit />
              <NumberField name="ear" icon="ear" label="Ear height" value={d.ear!} lengthUnit hint="Seated 1.2 m (4 ft), standing 1.7 m (5.5 ft)" />
            </div>
            <Choices name="layout" legend="Coverage" value={d.layout!} options={LAYOUTS} />
            <div className="fld-row fld-row-3">
              <NumberField name="angle" icon="angle" label="Coverage angle" value={d.angle!} unit="°" />
              <NumberField name="sensitivity" icon="sensitivity" label="Sensitivity" value={d.sensitivity!} unit="dB" hint="1 W / 1 m" />
              <NumberField name="tap" icon="power" label="Tap power" value={d.tap!} unit="W" />
            </div>
          </>
        }
        result={
          <>
            <p className="calc-kicker">Speakers needed</p>
            <p className="calc-big" data-out="count">
              {o.count}
            </p>
            <p className="calc-note" data-out="grid">
              {o.grid}
            </p>
            <dl className="stats">
              <Stat label="Maximum spacing" out="spacing" o={o} />
              <Stat label="Spacing in this room" out="actual" o={o} />
              <Stat label="First row from the walls" out="fromWall" o={o} />
              <Stat label="Coverage radius at ear height" out="radius" o={o} />
              <Stat label="Level under each speaker" out="spl" o={o} />
              <Stat label="Amplifier power (taps)" out="amp" o={o} />
            </dl>
            <DesignInRigg c={c} text="Drop these speakers on the ceiling of a site survey, wire them to the amplifier in the rack, and the BOM counts them for you." />
          </>
        }
      />
      <Explainer c={c} meta={SPEAKER_META}>
        <h2>How the speaker spacing is calculated</h2>
        <p>
          A ceiling speaker with a conical coverage angle covers a circle at ear height. Its radius is <b>(ceiling height − ear height) × tan(angle ÷ 2)</b>.
          The speakers sit on a square grid, spaced by the coverage pattern you choose:
        </p>
        <ul>
          <li>Edge to edge: spacing = 2 × radius. Circles just touch, with gaps at the corners of each square.</li>
          <li>Minimum overlap: spacing = √2 × radius. Circles meet at the corners, so there are no gaps.</li>
          <li>Edge to centre: spacing = radius. Each speaker's edge reaches its neighbours' centres, for the most even sound.</li>
        </ul>
        <p>
          The room is divided into equal cells no larger than that spacing, with a speaker at the centre of each, so the first row sits half a
          spacing from the walls. For a 10 × 8 m room with a 3 m ceiling, seated listeners and 90° speakers, the radius is 1.8 m and minimum
          overlap needs a 4 × 4 grid of 16 speakers.
        </p>
      </Explainer>
    </>
  );
}

const DROP_META: ToolMeta = {
  path: "/tools/voltage-drop-calculator",
  file: "tools-voltage-drop",
  name: "Cable voltage drop",
  title: "Cable voltage drop calculator for AV: DC, 70 V / 100 V and speaker cable | RiggStudio",
  description:
    "Free voltage drop calculator for AV cable runs: DC power and PoE, 70 V and 100 V speaker lines and 4 or 8 ohm speaker cable. Shows the drop, dB loss, the longest run and the thinnest AWG or mm² wire that works.",
  blurb: "Will this cable run deliver enough voltage at the far end? Check DC power, 70 V / 100 V speaker lines and 4 or 8 Ω speaker cable, in AWG or mm².",
  faq: [
    {
      q: "How do you calculate voltage drop?",
      a: "Work out the cable's round-trip resistance, R = 2 × length × resistivity ÷ cross-section (copper: 0.0172 Ω·mm²/m), then the drop is current × R. The calculator treats the load as a resistance, so the share of the voltage lost in the cable is R ÷ (load impedance + R).",
    },
    {
      q: "How much voltage drop is acceptable?",
      a: "A common target is 5% or less for DC power, so devices stay inside their input range. For speaker runs, keep the loss under about 0.5 dB, which is roughly a 5% voltage drop.",
    },
    {
      q: "What size speaker cable do I need for a 70 V or 100 V line?",
      a: "Add up the tap power of every speaker on the line, enter the run length to the farthest speaker and pick a gauge: the calculator shows the loss and the thinnest wire that stays within your limit. Treating all the load at the far end, as here, gives a safe answer.",
    },
    {
      q: "Is the length one-way or the total loop?",
      a: "One-way: the distance from the amplifier or power supply to the load. The calculator doubles it for the return conductor.",
    },
  ],
};

function DropPage(c: SiteConfig) {
  const o = initial(DROP);
  const d = DROP.defaults;
  return (
    <>
      <ToolShell
        meta={DROP_META}
        view={DROP}
        form={
          <>
            <Choices name="circuit" legend="What is the cable for?" value={d.circuit!} options={CIRCUITS} />
            <div className="fld-row" data-show-when="circuit=dc">
              <NumberField name="volts" icon="power" label="Supply voltage" value={d.volts!} unit="V" />
              <NumberField name="watts" icon="load" label="Load" value={d.watts!} unit="W" />
            </div>
            <div className="fld-row" data-show-when="circuit=cv" hidden>
              <Select name="line" icon="power" label="Line voltage" value={d.line!}>
                <option value="70.7">70 V</option>
                <option value="100">100 V</option>
              </Select>
              <NumberField name="lineWatts" icon="power" label="Total tap power" value={d.lineWatts!} unit="W" />
            </div>
            <div className="fld-row" data-show-when="circuit=lowz" hidden>
              <Select name="ohms" icon="sensitivity" label="Speaker impedance" value={d.ohms!}>
                <option value="8">8 Ω</option>
                <option value="6">6 Ω</option>
                <option value="4">4 Ω</option>
                <option value="2">2 Ω</option>
              </Select>
            </div>
            <div className="fld-row fld-row-3">
              <NumberField name="length" icon="run" label="Run length (one way)" value={d.length!} lengthUnit />
              <Select name="gauge" icon="run" label="Wire size" value={d.gauge!}>
                <optgroup label="Metric">
                  {MM2.map((m) => (
                    <option key={m} value={`mm2:${m}`}>
                      {gaugeLabel(`mm2:${m}`)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="AWG">
                  {AWG.map((a) => (
                    <option key={a} value={`awg:${a}`}>
                      {gaugeLabel(`awg:${a}`)}
                    </option>
                  ))}
                </optgroup>
              </Select>
              <NumberField name="maxPct" icon="percent" label="Allowed drop" value={d.maxPct!} unit="%" />
            </div>
          </>
        }
        result={
          <>
            <p className="calc-kicker">Voltage drop</p>
            <p className="calc-big">
              <span data-out="dropPct">{o.dropPct}</span> <span className="calc-verdict" data-out="verdictHtml" dangerouslySetInnerHTML={{ __html: o.verdictHtml! }} />
            </p>
            <p className="calc-note" data-out="thinnest">
              {o.thinnest}
            </p>
            <dl className="stats">
              <Stat label="Voltage lost" out="drop" o={o} />
              <Stat label="Voltage at the load" out="atLoad" o={o} />
              <Stat label="Level lost at the speaker" out="lossDb" o={o} />
              <Stat label="Power lost in the cable" out="lost" o={o} />
              <Stat label="Current" out="current" o={o} />
              <Stat label="Cable resistance (both ways)" out="resistance" o={o} />
              <Stat label="Longest run on this wire" out="maxLength" o={o} />
            </dl>
            <DesignInRigg c={c} text="Draw this cable on a flowmap with its type and length, and it lands on the BOM with every other run." />
          </>
        }
      />
      <Explainer c={c} meta={DROP_META}>
        <h2>How the voltage drop is calculated</h2>
        <p>
          A two-conductor copper cable has a round-trip resistance of <b>R = 2 × length × 0.0172 ÷ cross-section</b> (in ohms, with the length in
          metres and the cross-section in mm²). AWG sizes are converted to mm² first: 14 AWG is 2.08 mm², 16 AWG is 1.31 mm² and 18 AWG is 0.82 mm².
        </p>
        <ul>
          <li>DC power: the load is treated as a resistance of V² ÷ P. Current = V ÷ (load + R), and the drop is current × R.</li>
          <li>70 V / 100 V lines: the same, with the line voltage and the total of the speaker taps.</li>
          <li>4 or 8 Ω speakers: the share of the amplifier's voltage lost is R ÷ (impedance + R).</li>
          <li>Level lost at a speaker, in dB = 20 × log10(1 − drop share).</li>
        </ul>
        <p>
          A 24 V, 60 W load at the end of 30 m of 1.5 mm² cable sees 0.69 Ω of cable resistance and loses about 6.7% of its voltage, so it needs
          2.5 mm² to stay within 5%. The figures assume copper at 20 °C; warm cable runs and constant-power loads (such as switch-mode supplies)
          draw a little more current, so leave some margin.
        </p>
      </Explainer>
    </>
  );
}

// ------------------------------------------------------------------ index

const TOOLS = [DISPLAY_META, SPEAKER_META, DROP_META];

function ToolCards({ c, except }: { c: SiteConfig; except?: string }) {
  return (
    <div className={`contact-grid cards ${except ? "cards-2" : "cards-3"}`}>
      {TOOLS.filter((t) => t.path !== except).map((t) => (
        <a key={t.path} className="contact-card" href={href(c, t.path)}>
          <h2>{t.name}</h2>
          <p>{t.blurb}</p>
          <span className="text-link">
            Open calculator <Arrow />
          </span>
        </a>
      ))}
    </div>
  );
}

function ToolsIndex(c: SiteConfig) {
  return (
    <>
      <PageHero
        eyebrow="Free AV tools"
        title="Free calculators for AV designers"
        intro="Quick answers to the sums every AV design needs: screen size, speaker spacing and cable voltage drop. Free, no sign-up, in metres or feet."
      />
      <section className="section wrap">
        <ToolCards c={c} />
      </section>
      <CtaBand c={c} />
    </>
  );
}

// ------------------------------------------------------------------ registry

function toolJsonLd(meta: ToolMeta) {
  return (c: SiteConfig) => [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: `${meta.name} calculator`,
      url: `${c.origin}${meta.path}`,
      description: meta.description,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: "RiggStudio", url: `${c.origin}/` },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: meta.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Free AV tools", item: `${c.origin}/tools` },
        { "@type": "ListItem", position: 2, name: `${meta.name} calculator`, item: `${c.origin}${meta.path}` },
      ],
    },
  ];
}

const page = (meta: ToolMeta, render: (c: SiteConfig) => ReactNode): Page => ({
  path: meta.path,
  file: meta.file,
  title: meta.title,
  description: meta.description,
  render,
  script: "tools",
  jsonLd: toolJsonLd(meta),
});

export const TOOL_PAGES: Page[] = [
  {
    path: "/tools",
    file: "tools",
    title: "Free AV calculators: display size, speaker spacing, voltage drop | RiggStudio",
    description:
      "Free calculators for AV designers and integrators: display size and viewing distance, ceiling speaker spacing and coverage, and cable voltage drop for DC, 70 V / 100 V and speaker runs.",
    render: ToolsIndex,
  },
  page(DISPLAY_META, DisplayPage),
  page(SPEAKER_META, SpeakerPage),
  page(DROP_META, DropPage),
];
