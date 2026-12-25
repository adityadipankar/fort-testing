import { PLANS, usd } from "@signal/core";
import type { Platform } from "./icons";
/**
 * The words of the public website in one place, so the home page, the
 * features page, llms.txt and the structured data all say the same thing.
 * Use the same names everywhere: Rigg, RiggStudio, Rigg Survey, site survey,
 * flowmap (signal flow map), BOM (bill of materials).
 */

/** Rigg's page in Claude's connector directory, live since 2026-12-23. */
export const CLAUDE_LISTING = "https://claude.ai/directory/connectors/rigg";

export const SITE_NAME = "RiggStudio";
/** When the marketing pages last changed (YYYY-MM-DD): sitemap.xml's lastmod. Bump it when you change page copy. */
export const SITE_UPDATED = "2026-12-25";
export const TAGLINE = "From site survey to signed-off bill of materials";
export const DESCRIPTION =
  "RiggStudio is project infrastructure for AV integrators. Survey a room on your phone with Rigg Survey, design every device, port and cable in a signal flowmap, win the job, and give installers one drawing package, all from the same project.";

/** A feature by name only (Aditya, 2026-12-23), linked to its help guide where one covers it. */
export type Feature = { name: string; guide?: string };
/** `id` is the group's #anchor on the Features page: other pages link to it, so keep it. */
export type FeatureGroup = { id: string; title: string; features: Feature[] };

export const STEPS = [
  {
    n: "01",
    title: "Survey the site",
    text: "Sketch the room in Rigg Survey, mark what goes on each wall, floor and ceiling, and add photos and notes. It works with no signal.",
  },
  {
    n: "02",
    title: "Map the signal flow",
    text: "Engineers open the survey in RiggStudio, choose products, and draw every port and cable back to the equipment rack.",
  },
  {
    n: "03",
    title: "Price the BOM",
    text: "The bill of materials builds itself from the flowmap: products, cables, quantities and totals, by area or by product.",
  },
  {
    n: "04",
    title: "Review and approve",
    text: "Share with the client or your team, collect comments on the drawing, and submit the BOM when everyone agrees.",
  },
  {
    n: "05",
    title: "Issue the drawing package",
    text: "Floor plans, wall elevations, signal flow, racks and cable schedules go to the installer as one numbered set of sheets, drawn from the same flowmap.",
  },
] as const;

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    id: "survey",
    title: "Get it right on site",
    features: [
      { name: "Room sketch", guide: "survey-a-room" },
      { name: "iPhone room scan", guide: "scan-a-room-with-iphone" },
      { name: "Offline surveys", guide: "work-offline-and-sync" },
      { name: "Photos, voice and video", guide: "add-objects-photos-and-notes" },
      { name: "PDF survey report" },
      { name: "Sketch versions", guide: "sketch-versions" },
    ],
  },
  {
    id: "drawing",
    title: "Draw to scale",
    features: [
      { name: "Floor plans", guide: "floor-plans-and-coverage" },
      { name: "Speaker and camera coverage", guide: "floor-plans-and-coverage" },
      { name: "Units and typed lengths", guide: "draw-a-sketch-in-the-browser" },
      { name: "Rulers, guides and snapping", guide: "draw-a-sketch-in-the-browser" },
      { name: "Room types", guide: "create-your-first-project" },
    ],
  },
  {
    id: "flowmap",
    title: "Engineer the system",
    features: [
      { name: "Signal flow editor", guide: "explore-the-flowmap-editor" },
      { name: "Automatic cable routing", guide: "connect-devices-with-cables" },
      { name: "Racks and totals", guide: "racks-and-totals" },
      { name: "Checks", guide: "check-your-design" },
      { name: "Cable IDs, schedule and labels", guide: "cable-ids-and-labels" },
      { name: "Templates", guide: "flowmap-templates" },
      { name: "Options per room", guide: "make-a-flowmap" },
    ],
  },
  {
    id: "bom",
    title: "Quote the real design",
    features: [
      { name: "Linked and independent BOMs", guide: "explore-boms" },
      { name: "Cost, margin and labor", guide: "costs-margins-and-labour" },
      { name: "Supplier price lists", guide: "import-a-price-list" },
      { name: "Currency and tax", guide: "currency-and-tax" },
      { name: "CSV and Excel export", guide: "create-a-bom-from-a-flowmap" },
    ],
  },
  {
    id: "proposals",
    title: "Win the job",
    features: [
      { name: "Proposal editor", guide: "explore-the-proposal-editor" },
      { name: "Covers and templates", guide: "build-a-proposal" },
      { name: "Your logo and typeface", guide: "build-a-proposal" },
      { name: "Client link", guide: "send-a-proposal" },
      { name: "Client approval", guide: "get-a-flowmap-approved" },
    ],
  },
  {
    id: "drawing-package",
    title: "Give installers the whole picture",
    features: [
      { name: "Drawing packages" },
      { name: "Floor plan import" },
      { name: "Floor and ceiling plans" },
      { name: "Wall elevations" },
      { name: "Rack layouts" },
      { name: "Site requirements" },
      { name: "Numbered sheets and revisions" },
    ],
  },
  {
    id: "invoicing",
    title: "Send the invoice",
    features: [
      { name: "Deposit, progress and final invoices", guide: "invoice-a-proposal" },
      { name: "Payments and overdue", guide: "invoice-a-proposal" },
      { name: "Client invoice page", guide: "invoice-a-proposal" },
      { name: "Xero and QuickBooks export", guide: "invoice-a-proposal" },
    ],
  },
  {
    id: "collaboration",
    title: "Work as one team",
    features: [
      { name: "Live co-editing", guide: "edit-together" },
      { name: "Comments and @mentions", guide: "comments-and-mentions" },
      { name: "Notifications", guide: "notifications" },
      { name: "View and edit access", guide: "share-a-project" },
    ],
  },
  {
    id: "workspace",
    title: "Run the workspace",
    features: [
      { name: "Editor and viewer seats", guide: "seats" },
      { name: "Admins and activity log", guide: "team-admin" },
      { name: "Recent, favorites and search", guide: "create-your-first-project" },
      { name: "Drawing exports", guide: "export-drawings" },
      { name: "API and webhooks", guide: "api-and-webhooks" },
      { name: "Connect Claude", guide: "connect-claude" },
      { name: "Web, Mac and phone", guide: "rigg-at-a-glance" },
    ],
  },
];

export const FAQ = [
  {
    q: "What is Rigg?",
    a: "Software for AV integrators. The survey, signal flow drawing, BOM and proposal live in one project.",
  },
  {
    q: "Do surveyors need a paid seat?",
    a: "Anyone who edits needs an editor seat, surveyors included. Viewers and clients are free.",
  },
  {
    q: "Do I need a product catalog to start?",
    a: "No. Add the products you sell, or import a supplier's price list.",
  },
  {
    q: "What happens when the trial ends?",
    a: "You move to the Free plan unless you upgrade. Nothing is deleted or locked.",
  },
] as const;

/**
 * Rigg Survey in the phone stores: on Google Play since 2026-12-20 and on the
 * App Store since 2026-12-23. Only stores with
 * `live` on get a badge.
 */
export const MOBILE_APPS: { store: "App Store" | "Google Play"; platform: string; url: string; live: boolean }[] = [
  { store: "App Store", platform: "iPhone", url: "https://apps.apple.com/app/id6848754571", live: true },
  { store: "Google Play", platform: "Android", url: "https://play.google.com/store/apps/details?id=design.rigg.survey", live: true },
];

/**
 * The four Rigg products, in the order a project uses them. Each has its own
 * page under /products and a place in the Products menu; the homepage pitches
 * them together.
 */
export type Product = {
  slug: string;
  name: string;
  /** Where it runs. */
  kind: string;
  /** The same, as icons. */
  platforms: readonly Platform[];
  /** One line for menus and product pages. */
  line: string;
  /** A few words under the picture on the homepage card. */
  tag: string;
  /** The homepage card's picture: a screen from public/, its dark version, and which part of it to show. */
  shot: { src: string; dark?: string; at: string };
  /** The page's name in search results, with the intro as its description. The page itself shows `h1` and `lede`. */
  title: string;
  intro: string;
  h1: string;
  lede: string;
  /** The page's sections: a heading, one sentence and one picture each (scenes.tsx has the pictures, by slug and in this order). */
  parts: readonly { title: string; text: string }[];
  /** "What's included", as names only. */
  included: readonly string[];
  /** The one link at the end; without a path it goes to sign-up. */
  next: { label: string; path?: string };
  /** The homepage card opens into this, full width on the dot grid (Stripe-style). */
  story?: ProductStory;
};

/** A product's expanded homepage card: a short lede, a live demo, and a few chapters with a picture each. */
export type ProductStory = {
  lede: string;
  /** Phone screens (public/shot-<name>.webp) or desktop pictures (file names in public/) the demo plays through, in order. */
  device: "phone" | "screen";
  demo: readonly string[];
  /** The card's three selling points, each with its picture (same kind as the demo). */
  chapters: readonly { title: string; text: string; shot: string; at?: string }[];
};

/**
 * The last step of planning, on the Features page and Rigg Flowmap's (Aditya, 2026-12-25). Rooms are found on PDFs
 * drawn with closed wall lines, not on scans: don't promise it for every file.
 */
export const PACKAGE_PARTS = [
  { title: "Click a room, get its floor plan", text: "Drop in the architect's PDF and click your room. Rigg crops the sheet to its walls and hides the rest." },
  { title: "Finish with the drawings, not just the quote", text: "Floor plans, elevations, signal flow, racks and cables, in one numbered set your installer can build from." },
] as const;

export const PRODUCTS: Product[] = [
  {
    slug: "rigg-survey",
    tag: "Capture the site right, first time.",
    shot: { src: "shot-phone-sketch.webp", at: "50% 30%" },
    name: "Rigg Survey",
    kind: "iPhone and Android app",
    platforms: ["iphone", "android"],
    line: "Survey the room on your phone, even with no signal.",
    title: "Site surveys that start on site",
    intro:
      "Rigg Survey is the phone app for the person walking the room. Sketch the space with measurements, drop in what goes on each wall, floor and ceiling, add photos and voice notes, and send it to engineering when you're done.",
    h1: "Walk the site once",
    lede: "Sketch, measure and photograph every room on your phone.",
    parts: [
      { title: "Draw it while you're standing in it", text: "Walls, doors and measurements by hand, or scan the room with a LiDAR iPhone." },
      { title: "Survey the basement, sync in the parking lot", text: "Everything saves on the phone until you're back online." },
      { title: "Show engineering what you saw", text: "Photos, voice notes and video stay attached to each object." },
    ],
    included: ["Room sketch", "iPhone room scan", "Wall, floor and ceiling objects", "Photos, voice and video", "Offline surveys", "Sketch versions", "PDF survey report"],
    next: { label: "Turn the survey into a flowmap", path: "/products/rigg-flowmap" },
    story: {
      lede: "What's missed on the site walk is never recovered. Every surveyor captures the room the same structured way, straight into the project.",
      device: "phone",
      demo: ["phone-sketch", "phone-objects", "phone-object", "phone-project"],
      chapters: [
        { title: "Sketch to scale", text: "Rooms and areas drawn to scale on your phone, with real measurements.", shot: "phone-sketch" },
        { title: "Capture every item", text: "Floor, wall and ceiling items, each with photos and notes.", shot: "phone-media" },
        { title: "Works with no signal", text: "Everything saves on the phone, photos too, and syncs when you're back online.", shot: "phone-offline" },
      ],
    },
  },
  {
    slug: "rigg-flowmap",
    tag: "Engineer systems faster, together.",
    shot: { src: "shot-flowmapzoom-light.webp", dark: "shot-flowmapzoom-dark.webp", at: "30% 20%" },
    name: "Rigg Flowmap",
    kind: "Web and Mac",
    platforms: ["web", "mac"],
    line: "Map every device, port and cable back to the rack.",
    title: "Every port, every cable, on one map",
    intro:
      "The flowmap editor is where the engineering happens. Every device from the survey becomes a card with real ports, cables run between them and back to the rack, and checks tell you what's still missing. Then the same design becomes the drawing package your installers work from.",
    h1: "Wire it on the drawing first",
    lede: "Connect every device, port and cable on one map your whole team can edit.",
    parts: [
      { title: "Start with the room already there", text: "The survey's devices are on the map when you open it, grouped by area." },
      { title: "Clean cabling, drawn for you", text: "Cables that run together are drawn as one bundle. Click it to see what's inside." },
      { title: "See what's missing before you quote", text: "Checks flag signal, port, power and cable problems right where they are." },
      ...PACKAGE_PARTS,
    ],
    included: ["Automatic cable routing", "Live co-editing", "Checks", "Racks and totals", "Cable schedule and labels", "Floor plan import", "Drawing packages", "Templates", "Options per room", "Drawing exports"],
    next: { label: "Price it with Rigg BOM", path: "/products/rigg-bom" },
    story: {
      lede: "Your engineers design the system on one canvas the whole team works in, starting from what the surveyor found. No CAD specialist needed.",
      device: "screen",
      demo: ["shot-survey-light.webp", "shot-flowmap-light.webp", "shot-flowmapzoom-light.webp"],
      chapters: [
        { title: "Starts from the survey", text: "Every device from the site is already on the map, grouped by area.", shot: "shot-survey-light.webp", at: "25% 30%" },
        { title: "Cables route themselves", text: "Routes tidy themselves, and Checks flag signal, port and power mistakes.", shot: "shot-flowmapzoom-light.webp", at: "15% 15%" },
        { title: "Edit together, live", text: "Two engineers on one flowmap at once, each change seen as it happens.", shot: "shot-flowmap-light.webp", at: "45% 35%" },
      ],
    },
  },
  {
    slug: "rigg-bom",
    tag: "Quote accurately, every time.",
    shot: { src: "shot-bom-light.webp", dark: "shot-bom-dark.webp", at: "0% 0%" },
    name: "Rigg BOM",
    kind: "Web and Mac",
    platforms: ["web", "mac"],
    line: "A priced bill of materials, built from the drawing.",
    title: "A BOM that is always up to date",
    intro:
      "There is no separate spreadsheet to keep in step. The bill of materials is the flowmap, counted and priced: products, cables and rack hardware, by area or by product, in your currency and with your taxes.",
    h1: "Quote the system you'll actually install",
    lede: "Link a BOM to its flowmap and the design is counted and priced for you.",
    parts: [
      { title: "Swap a display and the BOM follows", text: "Change a product on the flowmap and its linked BOM updates." },
      { title: "Know your margin before you send it", text: "Your team sees cost, labor and markup. The client sees the price." },
      { title: "Price from your own suppliers", text: "Import their price lists, and see which prices have gone stale." },
    ],
    included: ["Linked and independent BOMs", "Labor and shipping lines", "Cost and margin", "Supplier price lists", "Currency and tax", "CSV and Excel export"],
    next: { label: "Send it with Rigg Proposals", path: "/products/rigg-proposals" },
    story: {
      lede: "Every quote comes from the design itself, so the price your client sees is the system you'll install.",
      device: "screen",
      demo: ["shot-flowmap-light.webp", "shot-bom-light.webp"],
      chapters: [
        { title: "Built from the design", text: "Change a product on the map and the BOM follows.", shot: "shot-flowmap-light.webp", at: "55% 30%" },
        { title: "Any currency, your taxes", text: "Exchange rates and tax rates per project.", shot: "shot-bom-light.webp", at: "0% 0%" },
        { title: "Cables, labels and rack totals", text: "A cable schedule, printable labels, and rack power and heat totals.", shot: "shot-flowmapzoom-light.webp", at: "70% 40%" },
      ],
    },
  },
  {
    slug: "rigg-proposals",
    tag: "Win the job, and get it signed.",
    shot: { src: "sheet-proposal-flow.webp", at: "50% 50%" },
    name: "Rigg Proposals",
    kind: "Web and Mac",
    platforms: ["web", "mac"],
    line: "One PDF for the client, and sign-off by link.",
    title: "Proposals your client can approve",
    intro:
      "Put the whole project in one proposal: a cover and contents, your own text pages, and the sketch, signal flow drawing and priced BOM of each room, with Standard and Premium side by side. Choose the paper size, print it as a booklet if you like, and send the client a link to review and approve, with no account needed.",
    h1: "Send the proposal sooner",
    lede: "Build the proposal from the live design, then send the client one link.",
    parts: [
      { title: "Skip the copy and paste", text: "Drawings, rooms and prices come straight from the project." },
      // Not before the app stops adding both options into one total (pull request 207).
      { title: "Show the client two budgets", text: "Put Standard and Premium in one proposal, each with its own price." },
      { title: "Get sign-off from a phone", text: "The client opens a link and accepts. No account needed." },
    ],
    included: ["Cover templates", "Contents and summary", "Text pages", "Your logo and typeface", "Paper sizes", "Booklet printing", "Client link", "Client sign-off"],
    next: { label: "Start your first project free" },
    story: {
      lede: "The proposal is where the job is won. Build it in minutes from the live design, and get sign-off from a link.",
      device: "screen",
      demo: ["sheet-proposal-cover.webp", "sheet-proposal-summary.webp", "sheet-proposal-flow.webp", "sheet-proposal-bom.webp"],
      chapters: [
        { title: "One live document", text: "Cover, contents, drawings and BOM, always up to date with the design.", shot: "sheet-proposal-summary.webp", at: "50% 40%" },
        { title: "Any paper size", text: "Print it as it is, or as a booklet.", shot: "sheet-proposal-flow.webp", at: "50% 50%" },
        { title: "Approved by link", text: "Your client approves from any phone, no account needed.", shot: "sheet-proposal-acceptance.webp", at: "50% 100%" },
      ],
    },
  },
];

/** Why teams pick Rigg: the homepage's pitch. */
/**
 * The eight beliefs (selling-points doc, framed as infrastructure). Each card
 * shows a small living visual (`art`, a mode of src/living.ts), never the product.
 */
/**
 * The homepage's bento grid: the top six selling points from Aditya's
 * shortlist, in his order (2026-12-22). `art` is the living drawing (living.ts).
 * A card shows only a title: the headline of the sheet it opens (Aditya, 2026-12-23), read from sheets.tsx. `text` is the supporting line.
 */
/** `sheet`: the drafting sheet the card opens (sheets.tsx); its title block links to `path`, and `more` says where that is. */
export const HOME_POINTS: readonly { art: string; text: string; path: string; more: string; sheet: string }[] = [
  { art: "survey", text: "What you miss on site, you pay for on install day.", path: "/products/rigg-survey", more: "See Rigg Survey", sheet: "speed" },
  { art: "proposals", text: "Your client opens something that looks as good as the room you're promising.", path: "/products/rigg-proposals", more: "See Rigg Proposals", sheet: "credibility" },
  { art: "team", text: "Your team works on the same flowmap at once, so nobody has to merge two versions.", path: "/features#collaboration", more: "See all features", sheet: "connection" },
  { art: "install", text: "Cable IDs, labels and rack totals from the same drawing.", path: "/products/rigg-flowmap", more: "See Rigg Flowmap", sheet: "accuracy" },
  { art: "flowmap", text: "Your engineers can draw the system without a CAD specialist.", path: "/features", more: "See all features", sheet: "simplicity" },
  { art: "change", text: "Swap a product on the flowmap, and the BOM and the proposal follow.", path: "/products/rigg-flowmap", more: "See Rigg Flowmap", sheet: "flexibility" },
];

export const WHY = [
  { art: "seats", title: "Only editors pay", text: "Reviewers and clients are free." },
  { art: "bom", title: "Your gear, your prices", text: "No stale catalog in charge of your quotes." },
] as const;

/** The homepage headline (Aditya, 2026-12-21): this part stays. */
export const HERO_LEAD = "Project infrastructure for AV teams,";
/**
 * Its endings, shown one after the other (Aditya, 2026-12-23). The first is the one in the page, for search,
 * screen readers and reduced motion. Each reads "from X to Y.": narrow screens break it before the "to".
 */
export const HERO_LINES = [
  "from site walk to sign-off.",
  "from site survey to signed proposal.",
  "from first sketch to priced BOM.",
  "from rack to room.",
  "from floor plan to drawing package.",
  "from first walkthrough to final invoice.",
] as const;

export const HERO_LEDE =
  "Run every job on one foundation, from the first site walk to the client's sign-off. Win more work, and send fewer mistakes to site.";

/**
 * Canvas comments pinned on the hero screens, where the thing they talk about
 * is. x and y are percentages of the screen they sit on; `flip` opens the
 * bubble to the left of its pin.
 */
export const HERO_NOTES = [
  { on: "flowmap", x: 80, y: 34, flip: true, who: "Checks", text: "The wireless access point needs PoE, and no switch port on this flowmap gives it power yet." },
  { on: "flowmap", x: 46, y: 80, flip: false, who: "3 people here", text: "An engineer, a salesperson and the project manager are working in this flowmap now." },
  { on: "phone", x: 74, y: 22, flip: false, who: "Site walk", text: "Sketched on site and already open on the engineer's screen." },
] as const;

/**
 * Rigg next to XTEN-AV and D-Tools Cloud, on the Features page (Aditya,
 * 2026-12-21). Facts from their public sites and help pages, checked December
 * 2026 (the competitor studies in the project). Keep it factual and dated, show
 * where they lead too, and re-check prices before changing anything.
 */
export const COMPARE_CHECKED = "December 2026";
/** Built in, an add-on at extra cost, not available, or no public mention found. */
export type Verdict = "built" | "addon" | "none" | "unknown";
export const VERDICT: Record<Verdict, string> = { built: "Built in", addon: "Add-on", none: "Not available", unknown: "Not listed" };
type Cell = { v: Verdict; note?: string };
/** What ten editors on Pro pay for a year. */
const TEAM_OF_10 = usd(PLANS.pro.price.year * 12 * 10);
/** Three claims above the table, each backed by rows below. */
export const COMPARE_CLAIMS: { title: string; text: string }[] = [
  { title: "One project from site walk to invoice", text: "A survey app with room drawing, the design, the BOM, the proposal and the invoice. Neither of the others draws on site." },
  { title: "Only editors pay", text: "Viewers, clients and field staff who only look are free. The others charge for every user, or for every field user." },
  { title: `A team of 10 for ${TEAM_OF_10} a year`, text: "Against $9,528 for D-Tools Cloud and $13,440 for XTEN-AV, before their setup fees. Rigg has none, and a free plan to start." },
];
/** Rows where Rigg differs; rows where all three do the same are left out. */
export const COMPARE: { area: string; rigg: Cell; xten: Cell; dtools: Cell }[] = [
  {
    area: "Survey app that draws the room on site",
    rigg: { v: "built", note: "iPhone and Android, offline, room scanning on iPhone" },
    xten: { v: "none", note: "Its mobile app views and updates projects" },
    dtools: { v: "none", note: "Photo quotes and markup" },
  },
  {
    area: "Live co-editing on the drawing",
    rigg: { v: "built", note: "Cursors, comments and @mentions" },
    xten: { v: "none", note: "Version history only" },
    dtools: { v: "unknown" },
  },
  {
    area: "Free seats for viewers and clients",
    rigg: { v: "built", note: "Only editors pay" },
    xten: { v: "none", note: "Every user is paid" },
    dtools: { v: "none", note: "Field users $12 to $25 a month each" },
  },
  {
    area: "Free plan",
    rigg: { v: "built", note: "Plus a 14-day Pro trial, no card" },
    xten: { v: "none", note: "15-day trial" },
    dtools: { v: "none" },
  },
  {
    area: "Mac app",
    rigg: { v: "built" },
    xten: { v: "none", note: "Browser" },
    dtools: { v: "none", note: "Browser; its desktop SI is Windows only" },
  },
  {
    area: "Xero and QuickBooks",
    rigg: { v: "built", note: "Invoice export" },
    xten: { v: "built", note: "Integrations" },
    dtools: { v: "addon", note: "$50 a month" },
  },
];
/** Public list prices, US dollars, checked December 2026. */
export const COMPARE_PRICE = {
  rigg: `$${PLANS.pro.price.year} per editor a month billed yearly, or $${PLANS.pro.price.month} monthly. Viewers and clients free.`,
  xten: "$104 to $149 per user a month",
  dtools: "From $99 a month, plus a $250 to $2,500 setup fee",
};
/**
 * What a team of 10 people who all design and quote pays a year,
 * on each company's cheapest yearly list price that covers 10 such users.
 */
export const COMPARE_TEAM = {
  rigg: { total: TEAM_OF_10, how: `Pro, 10 editors at $${PLANS.pro.price.year} a month. Viewers and clients free on top.` },
  xten: { total: "$13,440", how: "Business, 10 users at $112 a month (Basic is for one user)." },
  dtools: { total: "$9,528", how: "Team plan at $314 a month plus 6 office users at $80. A $750 setup fee and $50 a month accounting sync come on top." },
};
