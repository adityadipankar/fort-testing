import type { Platform } from "./icons";
/**
 * The words of the public website in one place, so the home page, the
 * features page, llms.txt and the structured data all say the same thing.
 * Use the same names everywhere: Rigg, RiggStudio, Rigg Survey, site survey,
 * flowmap (signal flow map), BOM (bill of materials).
 */

export const SITE_NAME = "RiggStudio";
/** When the marketing pages last changed (YYYY-MM-DD): sitemap.xml's lastmod. Bump it when you change page copy. */
export const SITE_UPDATED = "2026-12-19";
export const TAGLINE = "From site survey to signed-off bill of materials";
export const DESCRIPTION =
  "RiggStudio is project infrastructure for AV integrators. Survey a room on your phone with Rigg Survey, design every device, port and cable in a signal flowmap, and quote and win the job from the same project.";

export type Feature = { icon: IconName; title: string; text: string };
export type FeatureGroup = { id: string; eyebrow: string; title: string; intro: string; features: Feature[] };

/** Icons the site draws (Phosphor names, mapped in icons.tsx). */
export type IconName =
  | "phone"
  | "wifiSlash"
  | "pencil"
  | "camera"
  | "filePdf"
  | "flow"
  | "plug"
  | "rack"
  | "tag"
  | "list"
  | "checks"
  | "export"
  | "users"
  | "chat"
  | "share"
  | "stack"
  | "clock"
  | "search"
  | "moon"
  | "lock"
  | "eye"
  | "cursor"
  | "close";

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
] as const;

export const FEATURE_GROUPS: FeatureGroup[] = [
  {
    id: "survey",
    eyebrow: "Rigg Survey",
    title: "Site surveys that start on site",
    intro:
      "Rigg Survey is the phone app for the person walking the room. Draw the space, drop in what it needs, and send it to engineering when you're done.",
    features: [
      { icon: "pencil", title: "Sketch the room", text: "Draw walls, floors, ceilings and furniture as rectangles, shapes, lines and circles, with measurements." },
      { icon: "plug", title: "Place AV objects", text: "Wall, ceiling and floor devices, power outlets, doors, windows, text and info notes, each with a default name you can change." },
      { icon: "wifiSlash", title: "Works offline", text: "Basements and new builds rarely have signal. Everything saves on the phone and syncs when you're back online." },
      { icon: "camera", title: "Photos, audio and video", text: "Attach site photos, voice notes and clips to any object, so engineering sees what you saw." },
      { icon: "filePdf", title: "Survey report PDF", text: "Turn a survey into a clean PDF report with the room plan, the object list and your photos." },
      { icon: "stack", title: "Survey versions", text: "Each time a flowmap is made from a survey, that sketch is kept as a version, and the flowmap remembers which one it was drawn from." },
    ],
  },
  {
    id: "flowmap",
    eyebrow: "Flowmap",
    title: "Every port, every cable, on one map",
    intro:
      "The flowmap is where the engineering happens. Each device from the survey becomes a card with real ports, and cables run between them and back to the rack.",
    features: [
      { icon: "flow", title: "Signal flow editor", text: "Drag from one port to another to connect them. Pick the cable type, see its label on the line, and rearrange freely." },
      { icon: "rack", title: "Equipment racks", text: "Lay out racks unit by unit. Add DSPs, switchers and network gear, and see how many U are left." },
      { icon: "tag", title: "Your product library", text: "Give every object a real brand, model, ports and price, and keep the products you use in your team's private library." },
      { icon: "checks", title: "Built-in checks", text: "RiggStudio lists what is still missing, such as an object with no product or a connection with no cable." },
      { icon: "stack", title: "Options per room", text: "Draw a Standard and a Premium option for the same room and let the client choose." },
      { icon: "eye", title: "Site panel", text: "Keep the survey sketch, notes and photos open beside the flowmap while you work." },
    ],
  },
  {
    id: "bom",
    eyebrow: "Bill of materials",
    title: "A BOM that is always up to date",
    intro: "There is no separate spreadsheet to keep in step. The BOM is the flowmap, counted and priced.",
    features: [
      { icon: "list", title: "Automatic line items", text: "Products, cables and rack hardware become BOM lines with quantity, unit price and total." },
      { icon: "stack", title: "By area or by product", text: "Group lines by wall, floor, ceiling and rack for installers, or by product for purchasing." },
      { icon: "checks", title: "Know what's unpriced", text: "Anything that can't be priced yet is listed at the top, so nothing slips into a quote by accident." },
      { icon: "export", title: "Export to CSV", text: "Take the BOM into your quoting or ERP system with one click." },
    ],
  },
  {
    id: "collaboration",
    eyebrow: "Collaboration",
    title: "Built for the whole project team",
    intro: "Surveyors, engineers, project managers and clients work on the same drawings, at the same time.",
    features: [
      { icon: "cursor", title: "Live co-editing", text: "See teammates' cursors and selections as they work, follow their view, and chat right on the canvas." },
      { icon: "chat", title: "Comments on the drawing", text: "Pin a comment to an object or a spot on the map, reply in threads, and resolve when it's done." },
      { icon: "share", title: "Share with view or edit access", text: "Invite people by email, open a project to your whole team, or share a link. Viewers can still comment." },
      { icon: "users", title: "Teams and invites", text: "Owners and admins invite teammates with one-use links and decide who can do what." },
    ],
  },
  {
    id: "workspace",
    eyebrow: "Workspace",
    title: "Find any project in seconds",
    intro: "A calm home for every job your team is running.",
    features: [
      { icon: "clock", title: "Recent, projects and favorites", text: "Pick up where you left off, star what matters, and browse projects room by room." },
      { icon: "search", title: "Search everything", text: "Search projects, rooms, sketches, flowmaps and the objects inside them." },
      { icon: "moon", title: "Light and dark", text: "Every screen, in the web app and on the phone, follows your system theme or your choice." },
      { icon: "lock", title: "Secure sign-in", text: "Sign in with Google or with a password checked against known breaches. Sessions can be ended any time." },
    ],
  },
];

export const FAQ = [
  {
    q: "What is RiggStudio?",
    a: "RiggStudio is software for audio-visual (AV) integrators and design teams. It connects the site survey, the signal flow design and the bill of materials, so a project moves from a walk-through on site to an approved BOM without retyping anything.",
  },
  {
    q: "What is the difference between Rigg Survey and RiggStudio?",
    a: "Rigg Survey is the phone app a surveyor uses on site to sketch the room and place equipment. RiggStudio is the web app where engineers turn that survey into a signal flowmap and a priced bill of materials. They share one account and one project.",
  },
  {
    q: "Does Rigg Survey work without signal?",
    a: "Yes. Surveys are saved on the phone and sync to RiggStudio when the phone is back online.",
  },
  {
    q: "Can several people edit the same flowmap?",
    a: "Yes. Teammates see each other's cursors and changes live, and anyone with view access can leave comments on the drawing.",
  },
  {
    q: "Can I export the bill of materials?",
    a: "Yes. Every BOM can be exported as a CSV file, grouped by area or by product.",
  },
  {
    q: "How much does it cost?",
    a: "There is a free plan for one editor and three projects. Pro is $29 and Team $49 per editor a month, billed yearly. Viewers, surveyors and clients are always free. Paid plans open soon; until then every feature is free.",
  },
] as const;

/**
 * Rigg Survey in the phone stores. Google Play is live (checked 2026-12-20);
 * the App Store is in review: set its link and `live` once Apple publishes it.
 * Until then the site shows that badge as "Coming soon".
 */
export const MOBILE_APPS: { store: "App Store" | "Google Play"; platform: string; url: string; live: boolean }[] = [
  { store: "App Store", platform: "iPhone", url: "", live: false },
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
  title: string;
  intro: string;
  /** The FEATURE_GROUPS entry with its features, or its own list. */
  group?: string;
  features?: Feature[];
  icon: IconName;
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
    group: "survey",
    icon: "phone",
    story: {
      lede: "What's missed on the site walk is never recovered. Every surveyor captures the room the same structured way, straight into the project.",
      device: "phone",
      demo: ["phone-sketch", "phone-objects", "phone-object", "phone-project"],
      chapters: [
        { title: "Sketch to scale", text: "Rooms and areas drawn to scale on your phone, with real measurements.", shot: "phone-sketch" },
        { title: "Capture every item", text: "Floor, wall and ceiling items, each with photos and notes.", shot: "phone-object" },
        { title: "Works with no signal", text: "Everything saves on the phone, photos too, and syncs when you're back online.", shot: "phone-project" },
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
      "The flowmap editor is where the engineering happens. Every device from the survey becomes a card with real ports, cables run between them and back to the rack, and checks tell you what's still missing.",
    group: "flowmap",
    icon: "flow",
    story: {
      lede: "Your engineers design the system on one canvas the whole team works in, starting from what the surveyor found. No CAD specialist needed.",
      device: "screen",
      demo: ["shot-survey-light.webp", "shot-flowmap-light.webp", "shot-flowmapzoom-light.webp"],
      chapters: [
        { title: "Starts from the survey", text: "Every device from the site is already on the map, grouped by area.", shot: "shot-survey-light.webp", at: "25% 30%" },
        { title: "Cables route themselves", text: "Routes tidy themselves, and Checks flag signal, port and power mistakes.", shot: "shot-flowmapzoom-light.webp", at: "15% 15%" },
        { title: "Edit together, live", text: "Two engineers on one flowmap at once, like Figma.", shot: "shot-flowmap-light.webp", at: "45% 35%" },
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
    group: "bom",
    icon: "list",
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
      "Turn a project into one clean proposal: the room sketch, the signal flow drawing and the priced BOM, with Standard and Premium side by side. Then send the client a link to review and approve, no account needed.",
    icon: "filePdf",
    story: {
      lede: "The proposal is where the job is won. Build it in minutes from the live design, and get sign-off from a link.",
      device: "screen",
      demo: ["sheet-proposal-cover.webp", "sheet-proposal-summary.webp", "sheet-proposal-flow.webp", "sheet-proposal-bom.webp"],
      chapters: [
        { title: "One live document", text: "Cover, contents, drawings and BOM, always up to date with the design.", shot: "sheet-proposal-summary.webp", at: "50% 40%" },
        { title: "Any paper size", text: "Print it as it is, or as a booklet.", shot: "sheet-proposal-flow.webp", at: "50% 50%" },
        { title: "Approved by link", text: "Your client approves from any phone, no account needed.", shot: "sheet-proposal-bom.webp", at: "50% 60%" },
      ],
    },
    features: [
      { icon: "filePdf", title: "One proposal PDF", text: "The sketch, the flowmap drawing and the BOM for every room, in portrait or landscape, ready to send." },
      { icon: "stack", title: "Options side by side", text: "Standard and Premium flowmaps for the same room go in as alternatives, each with its own total." },
      { icon: "tag", title: "Your currency and taxes", text: "Quote in your team's currency with your exchange rates and tax lines, per project." },
      { icon: "checks", title: "Client approval by link", text: "Clients review and approve a flowmap version from a link, with no account. The approved version is frozen and logged." },
      { icon: "export", title: "Drawings for every tool", text: "Export flowmaps and sketches as PNG, SVG, a PDF sheet, DXF or Visio, and the BOM as CSV or Excel." },
      { icon: "list", title: "Cable schedule and labels", text: "Every cable gets an ID, a schedule you can export, and printable label sheets for the install." },
    ],
  },
];

/** Why teams pick Rigg: the homepage's pitch. */
/**
 * The eight beliefs (selling-points doc, framed as infrastructure). Each card
 * shows a small living visual (`art`, a mode of src/living.ts), never the product.
 */
export const WHY = [
  { art: "chain", title: "One source of truth per job", text: "Survey, design, quote and proposal stay in step. Nothing is retyped." },
  { art: "survey", title: "Get it right on site", text: "The survey is part of the project, even with no signal." },
  { art: "team", title: "Your whole team on it", text: "Engineers, sales and PMs in one file, live." },
  { art: "seats", title: "Only designers pay", text: "Reviewers and clients are free." },
  { art: "bom", title: "Your gear, your prices", text: "No stale catalog in charge of your quotes." },
  { art: "flowmap", title: "No CAD specialist needed", text: "Drawings that route and check themselves." },
  { art: "proposals", title: "Win more work", text: "Proposals in minutes, signed from a link." },
  { art: "install", title: "A design installers can use", text: "Cable IDs, labels and rack totals from the same drawing." },
] as const;

/** The homepage headline (Aditya, 2026-12-21). */
export const HERO_TITLE = "Project infrastructure for AV integrators, from site walk to sign-off.";
/** Other wordings of the one-line hero, to compare on the page with ?h=2 or ?h=3 (Aditya choosing, 2026-12-21). */
export const HERO_TITLE_ALTS = [
  "The project infrastructure AV integrators run every job on.",
  "Project infrastructure for AV integrators. Win more work, send fewer mistakes to site.",
];

export const HERO_LEDE =
  "Run every job on one foundation, from the first site walk to the client's sign-off. Win more work, and send fewer mistakes to site.";

/**
 * Canvas comments pinned on the hero screens, where the thing they talk about
 * is. x and y are percentages of the screen they sit on; `flip` opens the
 * bubble to the left of its pin.
 */
export const HERO_NOTES = [
  { on: "flowmap", x: 80, y: 34, flip: true, who: "Checks", text: "The wireless AP has no PoE port. Caught on the drawing, not up a ladder." },
  { on: "flowmap", x: 46, y: 80, flip: false, who: "3 people here", text: "Engineer, sales and PM in one flowmap, live. No file called final-v7." },
  { on: "phone", x: 74, y: 22, flip: false, who: "Site walk", text: "Sketched on site, already on the engineer's screen." },
] as const;
