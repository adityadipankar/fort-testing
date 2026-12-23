import type { Platform } from "./icons";
/**
 * The words of the public website in one place, so the home page, the
 * features page, llms.txt and the structured data all say the same thing.
 * Use the same names everywhere: Rigg, RiggStudio, Rigg Survey, site survey,
 * flowmap (signal flow map), BOM (bill of materials).
 */

export const SITE_NAME = "RiggStudio";
/** When the marketing pages last changed (YYYY-MM-DD): sitemap.xml's lastmod. Bump it when you change page copy. */
export const SITE_UPDATED = "2026-12-22";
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
  | "close"
  | "receipt"
  | "currency"
  | "scan"
  | "code"
  | "copy"
  | "image"
  | "type"
  | "bell"
  | "seat"
  | "signature"
  | "table"
  | "upload"
  | "desktop"
  | "ruler"
  | "route"
  | "webhook";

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
    title: "Get it right on the site walk",
    intro:
      "Rigg Survey is the phone app for the person walking the room. Capture the space, drop in what it needs, and it lands in the project for engineering.",
    features: [
      { icon: "pencil", title: "Sketch the room", text: "Walls, areas, doors and windows, with real measurements." },
      { icon: "scan", title: "Scan a room on iPhone", text: "Walk the room with an iPhone that has LiDAR, and its walls, doors and windows draw themselves." },
      { icon: "wifiSlash", title: "Works offline", text: "Everything saves on the phone and syncs when you're back online." },
      { icon: "camera", title: "Photos, audio and video", text: "Attach them to any object, so engineering sees what you saw." },
      { icon: "filePdf", title: "Survey report PDF", text: "The room plan, the object list and your photos in one PDF." },
      { icon: "stack", title: "Sketch versions", text: "Each flowmap remembers which version of the sketch it was drawn from." },
    ],
  },
  {
    id: "drawing",
    eyebrow: "Sketches and plans",
    title: "Draw to scale, on the client's own plan",
    intro: "The same sketch opens in the browser with a full drawing toolset, on top of the client's own floor plan.",
    features: [
      { icon: "image", title: "Floor plans and coverage", text: "Import the client's plan, set its scale, and see speaker and camera coverage." },
      { icon: "ruler", title: "Units and typed lengths", text: "Metric or feet and inches. Type a length or angle as you draw." },
      { icon: "cursor", title: "Rulers, guides and snapping", text: "Snap to the grid and to objects, and nudge with the arrow keys." },
      { icon: "stack", title: "Rooms with types", text: "Stage, venue, meeting room or outdoor, with every drawing grouped by room." },
    ],
  },
  {
    id: "flowmap",
    eyebrow: "Flowmap",
    title: "Every port, every cable, on one map",
    intro:
      "The flowmap is where the engineering happens. Each device from the survey becomes a card with real ports, and cables run between them and back to the rack.",
    features: [
      { icon: "flow", title: "Signal flow editor", text: "Drag from port to port to connect, then pick the cable type." },
      { icon: "route", title: "Automatic cable routing", text: "Cables find their way around devices. Drag one to pin its route." },
      { icon: "rack", title: "Racks and totals", text: "Space, power, heat, weight and PoE, added up for each rack and room." },
      { icon: "checks", title: "Built-in checks", text: "Signal, port, power and cable problems, marked on the map." },
      { icon: "tag", title: "Cable IDs, schedule and labels", text: "Every cable gets an ID. Export the schedule and print the labels." },
      { icon: "copy", title: "Templates", text: "Start from a built-in template, or save your own and reuse it." },
      { icon: "eye", title: "Site panel and options", text: "The survey beside the flowmap, and several options for one room." },
    ],
  },
  {
    id: "bom",
    eyebrow: "Bill of materials",
    title: "Change the design, and the BOM follows",
    intro: "Link a BOM to its flowmap and it counts and prices the design for you. Or start an independent one and use it like a spreadsheet.",
    features: [
      { icon: "table", title: "Linked or independent BOMs", text: "Linked BOMs follow the flowmap. Independent ones work like a spreadsheet." },
      { icon: "currency", title: "Cost, margin and labour", text: "Your team sees the margin. Your client never does." },
      { icon: "upload", title: "Supplier price lists", text: "Import a distributor's CSV or Excel list. Stale prices are flagged." },
      { icon: "stack", title: "Currency and tax", text: "Quote each project in the client's currency, with your tax rates." },
      { icon: "export", title: "Export to CSV and Excel", text: "By area or by product, ready for purchasing or your ERP." },
    ],
  },
  {
    id: "proposals",
    eyebrow: "Proposals",
    title: "Beautiful proposals, no extra effort",
    intro: "A proposal is a document in the project, drawn from the sketch, the flowmap and the BOM, so it never goes out of date.",
    features: [
      { icon: "filePdf", title: "Proposal editor", text: "A cover, a summary, your own pages and full-width drawings." },
      { icon: "image", title: "Covers and templates", text: "Built-in cover pictures and templates, or your own image." },
      { icon: "type", title: "Your logo and typeface", text: "Your logo and your own licensed font, on proposals and invoices." },
      { icon: "share", title: "Client link", text: "Your client opens the proposal without an account." },
      { icon: "signature", title: "Client approval", text: "Clients approve a flowmap version by link. It freezes, and the approval is recorded." },
    ],
  },
  {
    id: "invoicing",
    eyebrow: "Invoicing",
    title: "From yes to invoice, in the same project",
    intro: "Bill the job from the same project, then hand the numbers to your accounts.",
    features: [
      { icon: "receipt", title: "Invoices by stage", text: "Deposit, progress and final, numbered in your own pattern with no gaps." },
      { icon: "checks", title: "Payments and overdue", text: "Outstanding, overdue and paid this month, at a glance." },
      { icon: "share", title: "Client invoice page", text: "A link and a PDF in your branding, stamped PAID or VOID." },
      { icon: "export", title: "Xero and QuickBooks", text: "Export with accounts, tax types and items already mapped." },
    ],
  },
  {
    id: "collaboration",
    eyebrow: "Collaboration",
    title: "Design it together, live",
    intro: "Surveyors, engineers, project managers and clients work on the same drawings, at the same time.",
    features: [
      { icon: "cursor", title: "Live co-editing", text: "See who's working where, follow their view, and chat on the canvas." },
      { icon: "chat", title: "Comments and @mentions", text: "Pin a comment to a spot, reply in a thread, and resolve it." },
      { icon: "bell", title: "Notifications", text: "Mentions, replies, invites and requests in one inbox, with email and desktop alerts." },
      { icon: "users", title: "Share with view or edit access", text: "Invite by email, open a project to your team, or send a link. Viewers can still comment." },
    ],
  },
  {
    id: "workspace",
    eyebrow: "Team and workspace",
    title: "Every project in one calm place",
    intro: "A calm home for every job, with the controls an owner needs.",
    features: [
      { icon: "seat", title: "Editor and viewer seats", text: "Give each person an editor seat or a free viewer seat." },
      { icon: "lock", title: "Admins and activity log", text: "Every team project in one list, and a log of who did what." },
      { icon: "search", title: "Recent, favorites and search", text: "Search projects, rooms, drawings and the objects inside them." },
      { icon: "export", title: "Exports", text: "PDF, PNG, JPEG and SVG on every plan. DXF, Visio, HTML and XML on Pro and Team." },
      { icon: "webhook", title: "API and webhooks", text: "Keep your CRM and your other tools in step." },
      { icon: "desktop", title: "Web, Mac and phone", text: "RiggStudio in the browser or on your Mac. Rigg Survey on iPhone and Android." },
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
    q: "Can I send the client a proposal from RiggStudio?",
    a: "Yes. A proposal puts the sketches, signal flow drawings and BOMs of your rooms together with a cover, a contents page and your own text pages, on the paper size you choose. Print it as a PDF or a folded booklet, and send the client a link to approve.",
  },
  {
    q: "How much does it cost?",
    a: "There is a free plan for one editor and three projects. Pro is $29 and Team $49 per editor a month, billed yearly. Viewers and clients are always free.",
  },
  {
    q: "Is there a free trial?",
    a: "Yes. Every new team gets Pro free for 14 days, with no card needed. When the trial ends your team moves to the Free plan unless you upgrade. Nothing is deleted or locked.",
  },
] as const;

/**
 * Rigg Survey in the phone stores: on Google Play since 2026-12-20 and on the
 * App Store since 2026-12-23. A store with `live` off shows its badge as
 * "Coming soon" instead of a link.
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
  /** The heading over the page's pictures. */
  pitch: string;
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
    h1: "AV site surveys, right the first time",
    lede: "Sketch the room, mark what goes on each wall, floor and ceiling, and add photos. It works with no signal.",
    pitch: "Survey it once, retype nothing",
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
    h1: "Every port, every cable, on one map",
    lede: "Each device from the survey becomes a card with real ports. Connect them, and checks tell you what's still missing.",
    pitch: "Problems found on the drawing, not on site",
    group: "flowmap",
    icon: "flow",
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
    h1: "Draw it, and the BOM is ready",
    lede: "Your AV bill of materials: products, cables and rack hardware, counted and priced from the flowmap, in your currency and with your taxes.",
    pitch: "Quote from the design, not from a copy of it",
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
      "Put the whole project in one proposal: a cover and contents, your own text pages, and the sketch, signal flow drawing and priced BOM of each room, with Standard and Premium side by side. Choose the paper size, print it as a booklet if you like, and send the client a link to review and approve, with no account needed.",
    h1: "Beautiful proposals, no extra effort",
    lede: "AV proposals with the cover, the drawings and the priced BOM of every room in one document. Your client approves it by link, with no account.",
    pitch: "From your drawing to your client's signature",
    group: "proposals",
    icon: "filePdf",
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
    features: [
      { icon: "filePdf", title: "One proposal PDF", text: "The sketch, the flowmap drawing and the BOM of every room." },
      { icon: "stack", title: "Options side by side", text: "Standard and Premium for the same room, each with its own total." },
      { icon: "tag", title: "Your currency and taxes", text: "Your exchange rates and tax lines, set per project." },
      { icon: "checks", title: "Client approval by link", text: "Your client approves with no account. The approved version is frozen and logged." },
      { icon: "export", title: "Drawings for every tool", text: "PNG, SVG and PDF sheets on every plan. DXF and Visio on Pro and Team." },
      { icon: "list", title: "Cable schedule and labels", text: "Every cable gets an ID, a line in the schedule and a printable label." },
    ],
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
 * The cards show only the titles (Aditya, 2026-12-22); `text` is the supporting line.
 */
/** `sheet`: the drafting sheet the card opens (sheets.tsx); its title block links to `path`. */
export const HOME_POINTS: readonly { art: string; title: string; text: string; path: string; sheet?: string }[] = [
  { art: "survey", title: "Get it right on the site walk", text: "What you miss on site, you pay for on install day.", path: "/products/rigg-survey", sheet: "speed" },
  { art: "proposals", title: "Beautiful proposals, no extra effort", text: "Your client opens something that looks as good as the room you're promising.", path: "/features#proposals", sheet: "credibility" },
  { art: "team", title: "Design it together, live", text: "Your team works on the same flowmap at once, so nobody has to merge two versions.", path: "/features#collaboration", sheet: "connection" },
  { art: "install", title: "A design installers can use", text: "Cable IDs, labels and rack totals from the same drawing.", path: "/features#flowmap", sheet: "accuracy" },
  { art: "flowmap", title: "Do your own drawings", text: "Your engineers can draw the system without a CAD specialist.", path: "/products/rigg-flowmap", sheet: "flexibility" },
  { art: "calm", title: "Software your team will want to open", text: "Calm, clear screens, so the work happens in it and not around it.", path: "/features", sheet: "simplicity" },
];

export const WHY = [
  { art: "seats", title: "Only editors pay", text: "Reviewers and clients are free." },
  { art: "bom", title: "Your gear, your prices", text: "No stale catalog in charge of your quotes." },
] as const;

/** The homepage headline (Aditya, 2026-12-21). */
export const HERO_TITLE = "Project infrastructure for AV teams, from site walk to sign-off.";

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
/** Three claims above the table, each backed by rows below. */
export const COMPARE_CLAIMS: { title: string; text: string }[] = [
  { title: "One project from site walk to invoice", text: "A survey app with room drawing, the design, the BOM, the proposal and the invoice. Neither of the others draws on site." },
  { title: "Only editors pay", text: "Viewers, clients and field staff who only look are free. The others charge for every user, or for every field user." },
  { title: "A team of 10 for $3,480 a year", text: "Against $9,528 for D-Tools Cloud and $13,440 for XTEN-AV, before their setup fees. Rigg has none, and a free plan to start." },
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
  rigg: "$29 per editor a month billed yearly, or $36 monthly. Viewers and clients free.",
  xten: "$104 to $149 per user a month",
  dtools: "From $99 a month, plus a $250 to $2,500 setup fee",
};
/**
 * What a team of 10 people who all design and quote pays a year,
 * on each company's cheapest yearly list price that covers 10 such users.
 */
export const COMPARE_TEAM = {
  rigg: { total: "$3,480", how: "Pro, 10 editors at $29 a month. Viewers and clients free on top." },
  xten: { total: "$13,440", how: "Business, 10 users at $112 a month (Basic is for one user)." },
  dtools: { total: "$9,528", how: "Team plan at $314 a month plus 6 office users at $80. A $750 setup fee and $50 a month accounting sync come on top." },
};
