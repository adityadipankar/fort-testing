/**
 * Landing pages for the searches AV teams actually type: "AV design software",
 * "AV site survey app", "signal flow diagram software", "AV BOM software".
 * Each page answers its question in the first paragraph (the "quick answer"
 * that search snippets and AI assistants quote), then uses question-style
 * headings, lists and a short FAQ, with FAQPage + BreadcrumbList data.
 * Keep the names the same as everywhere else: Rigg, RiggStudio, Rigg Survey,
 * site survey, flowmap (signal flow map), BOM (bill of materials).
 */
type Faq = { q: string; a: string };

export type Solution = {
  path: string;
  file: string;
  /** Short name for links between these pages. */
  name: string;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  lede: string;
  /** The 40 to 80 word answer at the top of the page. */
  quick: string;
  shot: { name: string; alt: string; w: number; h: number };
  sections: { h2: string; text: string; bullets?: string[] }[];
  /** A feature group from content.ts to show as a grid. */
  group?: string;
  faq: Faq[];
};

export const SOLUTIONS: Solution[] = [
  {
    path: "/av-design-software",
    file: "av-design-software",
    name: "AV design software",
    title: "AV design software for integrators | RiggStudio",
    description:
      "RiggStudio is AV design software for integrators and consultants: survey the site on a phone, draw the signal flow with real ports and cables, and get a priced BOM and proposal from the same drawing.",
    eyebrow: "AV design software",
    h1: "AV design software that keeps the survey, the drawing and the BOM in one place",
    lede: "One shared workspace where surveyors, engineers, project managers and clients work on the same project.",
    quick:
      "RiggStudio is AV design software for audio-visual integrators and consultants. A surveyor sketches the room in the Rigg Survey phone app, an engineer turns it into a signal flowmap with real devices, ports, cables and racks, and the bill of materials, cable schedule and proposal PDF build themselves from that drawing. The whole team edits it together, live, in the browser.",
    shot: {
      name: "flowmap",
      alt: "The RiggStudio flowmap editor: device cards with ports, cables between them, and a rack, with layers on the left and checks on the right",
      w: 1440,
      h: 900,
    },
    sections: [
      {
        h2: "What should AV design software do?",
        text: "Most AV projects still pass through four tools: a survey form, a drawing app, a spreadsheet for the BOM and a word processor for the proposal. Every hand-off is a chance to retype something wrong. AV design software should hold all of it in one model:",
        bullets: [
          "The site survey: rooms, walls, floors and ceilings, and what goes on each",
          "The signal flow: every device, port and cable, back to the equipment rack",
          "The bill of materials: products, cables and rack hardware, counted and priced",
          "The paperwork: cable schedule, labels, drawings and a proposal the client can approve",
        ],
      },
      {
        h2: "How is RiggStudio different from a drawing tool?",
        text: "A drawing tool draws lines. RiggStudio knows what the lines are. A cable joins two real ports, so it has a type, an ID and a length that lands on the BOM. A device has a product with brand, model, ports, power and price, so the rack totals and the quote stay right as the design changes.",
        bullets: [
          "Checks flag missing products, open ports, mismatched signals and cable types",
          "Rack space, power, heat, weight and PoE totals per rack and per room",
          "Options per room, such as Standard and Premium, each with its own BOM",
          "Exports to PNG, SVG and PDF sheets, and DXF for CAD on Pro and Team",
        ],
      },
      {
        h2: "Who uses it?",
        text: "AV integrators, AV consultants and in-house AV teams. Surveyors use the phone app on site, engineers design in the browser, project managers price and send, and clients review and approve by link without making an account.",
      },
    ],
    faq: [
      {
        q: "Is RiggStudio a CAD program?",
        a: "No. RiggStudio is built for AV system design rather than general drafting: it models devices, ports, cables and racks. You can still export any flowmap or room sketch as PNG, SVG and PDF, or as DXF to open in CAD on the Pro and Team plans.",
      },
      {
        q: "Do I need a product catalog to start?",
        a: "No. Every object has its own brand, model, ports and price that you can edit, and your team keeps a private library of the products it uses so you only enter each one once.",
      },
      {
        q: "Can the whole team work on one design at once?",
        a: "Yes. Teammates see each other's cursors and changes live, and anyone with view access can comment on the drawing.",
      },
      {
        q: "Is there a free plan?",
        a: "Yes. The free plan covers one editor and three projects. Viewers and clients never need a paid seat.",
      },
    ],
  },
  {
    path: "/av-site-survey-app",
    file: "av-site-survey-app",
    name: "AV site survey app",
    title: "AV site survey app that works offline | Rigg Survey",
    description:
      "Rigg Survey is a site survey app for AV integrators: sketch the room with measurements, place wall, floor and ceiling devices, add photos and voice notes, and work offline.",
    eyebrow: "AV site survey app",
    h1: "The AV site survey app for the person walking the room",
    lede: "Rigg Survey runs on iPhone and Android. Sketch the space, mark what it needs, and send it straight to the engineers designing it.",
    quick:
      "Rigg Survey is a site survey app for audio-visual teams. On site, you sketch the room with measurements, place devices on the walls, floor and ceiling, and attach photos, voice notes and video to each one. It works with no signal and syncs later. It syncs to RiggStudio as you go, where engineers turn it into a signal flowmap and a bill of materials without retyping anything.",
    shot: {
      name: "survey",
      alt: "A site survey sketch of a conference room with wall, floor and ceiling areas and AV objects placed in each",
      w: 1120,
      h: 780,
    },
    sections: [
      {
        h2: "What should an AV site survey capture?",
        text: "A good AV survey answers the engineer's questions before they ask them. For every room, record:",
        bullets: [
          "The room's shape and measurements, doors and windows",
          "What goes on each wall, on the floor and in the ceiling: displays, cameras, speakers, microphones, touch panels, floor boxes",
          "Where power and network already are",
          "Photos of every wall and the ceiling, with notes on materials and access",
          "Where the equipment rack will live",
        ],
      },
      {
        h2: "Why survey in an app instead of on paper?",
        text: "Paper surveys get retyped, and retyping loses things. In Rigg Survey each object you place becomes a device on the engineer's flowmap and a line on the BOM, so nothing is copied by hand. You can also turn any survey into a clean PDF report for the client.",
        bullets: [
          "Works offline in basements and new builds, syncs when you're back online",
          "Each flowmap keeps the sketch version it was made from, so later changes never overwrite what you saw",
          "Import a floor plan, set its scale, and check speaker and camera coverage",
          "Save a room as a template and start the next similar room from it",
        ],
      },
    ],
    group: "survey",
    faq: [
      {
        q: "Does Rigg Survey work without signal?",
        a: "Yes. Surveys save on the phone and sync to RiggStudio when the phone is back online.",
      },
      {
        q: "Which phones does Rigg Survey run on?",
        a: "Rigg Survey runs on Android and iPhone, and there is a web version for tablets and laptops.",
      },
      {
        q: "Do surveyors need a paid seat?",
        a: "Yes. Anyone who edits, surveyors included, takes an editor seat. Viewers and clients are always free.",
      },
      {
        q: "Can I give the client a survey report?",
        a: "Yes. Any survey can be exported as a PDF report with the room plan, the list of objects and your photos.",
      },
    ],
  },
  {
    path: "/signal-flow-diagram-software",
    file: "signal-flow-diagram-software",
    name: "Signal flow diagram software",
    title: "AV signal flow diagram software | RiggStudio",
    description:
      "Draw AV signal flow diagrams with real devices, ports and cable types. RiggStudio checks every connection, numbers your cables, totals rack power and builds the BOM from the drawing.",
    eyebrow: "Signal flow diagrams",
    h1: "AV signal flow diagrams where every line is a real cable",
    lede: "Drag from one port to another to connect them. RiggStudio keeps the cable's type, ID and label, and counts it on the bill of materials.",
    quick:
      "RiggStudio's flowmap is a signal flow diagram tool for AV systems. Each device is a card with its real input and output ports. You connect ports by dragging, pick the cable type, and lay out equipment racks unit by unit. RiggStudio checks signals and ports as you draw, numbers every cable for the cable schedule and labels, and keeps the BOM and rack power totals in step with the diagram.",
    shot: {
      name: "flowmapzoom",
      alt: "A close-up of a RiggStudio flowmap: device cards with labelled ports, connected by cables with their type shown on the line",
      w: 811,
      h: 750,
    },
    sections: [
      {
        h2: "What makes a good AV signal flow diagram?",
        text: "Installers should be able to wire the system from it, and purchasing should be able to order from it. That means:",
        bullets: [
          "Every device shown with its real ports, named the way the manufacturer names them",
          "Every connection drawn port to port, with its cable type and a unique cable ID",
          "Devices grouped by where they sit: each wall, the floor, the ceiling and the rack",
          "Nothing left open: no unconnected inputs, no mismatched signals",
        ],
      },
      {
        h2: "How does RiggStudio check a signal flow?",
        text: "The Checks panel lists problems and marks them on the map: a connection between mismatched signals, a port used twice, a device with no product, a cable with no type, or a PoE switch asked for more power than it has.",
      },
      {
        h2: "What do I get out of the diagram?",
        text: "More than a picture. From the same flowmap you get:",
        bullets: [
          "A cable schedule with IDs, ends and types, as CSV or Excel",
          "Printable cable labels for common label sheets",
          "Rack space, power, heat, weight and PoE totals",
          "PNG, SVG or a titled PDF sheet, and DXF for CAD on Pro and Team",
          "A priced BOM and a proposal PDF",
        ],
      },
    ],
    group: "flowmap",
    faq: [
      {
        q: "Can I start a flowmap from a site survey?",
        a: "Yes. A new flowmap can be seeded from the room's survey: each surveyed object becomes a device with default ports, grouped by the wall, floor or ceiling it was placed on, with an empty rack ready.",
      },
      {
        q: "Can I export the diagram to CAD?",
        a: "Yes, on the Pro and Team plans. Flowmaps export as DXF there, and as PNG, SVG and a PDF drawing sheet with a title block on every plan.",
      },
      {
        q: "Does RiggStudio number cables automatically?",
        a: "Yes. Every cable gets an ID in your team's pattern. IDs are never renumbered, so labels already printed stay right.",
      },
    ],
  },
  {
    path: "/av-bill-of-materials-software",
    file: "av-bill-of-materials-software",
    name: "AV BOM software",
    title: "AV bill of materials (BOM) software | RiggStudio",
    description:
      "Get an AV bill of materials straight from the design: products, cables and rack hardware with quantities and prices, in your currency with taxes, exported to CSV or Excel and sent as a proposal for approval.",
    eyebrow: "AV bill of materials",
    h1: "An AV bill of materials that builds itself from the design",
    lede: "No separate spreadsheet to keep in step. The BOM is the flowmap, counted and priced.",
    quick:
      "In RiggStudio the AV bill of materials comes straight from the signal flow design. Every product, cable and piece of rack hardware on the flowmap becomes a BOM line with quantity, unit price and total, grouped by area for installers or by product for purchasing. Change the design and the BOM changes with it. Export it to CSV or Excel, or send a proposal PDF that the client can approve by link.",
    shot: {
      name: "bom",
      alt: "A RiggStudio bill of materials grouped by area, with quantities, unit prices and totals",
      w: 1120,
      h: 780,
    },
    sections: [
      {
        h2: "Why build the BOM from the design?",
        text: "When the BOM lives in a separate spreadsheet, every design change has to be made twice, and sooner or later the two disagree. A BOM built from the flowmap can't drift: if a speaker is added to the ceiling, its cable, its amplifier channel and its price are already on the list.",
        bullets: [
          "Anything that can't be priced yet is listed at the top, so it can't slip into a quote",
          "Group by wall, floor, ceiling and rack, or by product",
          "Team currency, exchange rates and tax rates, set per project",
          "Rack space, power and heat totals under the BOM",
        ],
      },
      {
        h2: "How does the client approve it?",
        text: "Send a client approval link. The client sees a frozen copy of the flowmap, the room sketch, the BOM and the proposal PDF, and approves or asks for changes, with no account needed. RiggStudio records who approved what and when.",
      },
    ],
    group: "bom",
    faq: [
      {
        q: "Can I export the BOM to Excel?",
        a: "Yes. BOMs export as CSV or as an Excel workbook with both the by-area and by-product views.",
      },
      {
        q: "Does RiggStudio handle other currencies and taxes?",
        a: "Yes. Set your team's currency, exchange rates and tax rates, then choose a currency and taxes per project. BOMs, exports and proposal PDFs follow them.",
      },
      {
        q: "Can I connect the BOM to our ERP or quoting tool?",
        a: "Yes. Export CSV or Excel, or read projects and BOMs with the RiggStudio API and get signed webhooks when a flowmap is approved.",
      },
    ],
  },
];

