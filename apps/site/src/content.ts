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
    title: "Site surveys that start on site",
    intro:
      "Rigg Survey is the phone app for the person walking the room. Capture the space, drop in what it needs, and it lands in the project for engineering.",
    features: [
      { icon: "pencil", title: "Sketch the room", text: "Draw walls, areas and furniture with measurements, and place doors, windows, notes and AV objects on wall, ceiling or floor." },
      { icon: "scan", title: "Scan a room on iPhone", text: "Walk the room with Apple RoomPlan and get its walls, doors and windows as sketch areas, ready to measure and mark up." },
      { icon: "wifiSlash", title: "Works offline", text: "Basements and new builds rarely have signal. Everything saves on the phone and syncs when you're back online." },
      { icon: "camera", title: "Photos, audio and video", text: "Attach site photos, voice notes and clips to any object, so engineering sees what you saw." },
      { icon: "filePdf", title: "Survey report PDF", text: "Turn a survey into a clean PDF report with the room plan, the object list and your photos." },
      { icon: "stack", title: "Sketch versions", text: "A version of the sketch is kept whenever a flowmap is made from it, and the flowmap remembers which one it was drawn from." },
    ],
  },
  {
    id: "drawing",
    eyebrow: "Sketches and plans",
    title: "Drawings to scale, in the units you work in",
    intro: "The same sketch opens in the browser with a full drawing toolset, on top of the client's own floor plan.",
    features: [
      { icon: "image", title: "Floor plans and coverage", text: "Import a floor plan, set its scale, and see speaker and camera coverage as you place devices." },
      { icon: "ruler", title: "Units and typed lengths", text: "Millimetres, centimetres, metres, feet and inches or decimal feet. Type a length or angle while you draw." },
      { icon: "cursor", title: "Rulers, guides and snapping", text: "Rulers and guides saved with the sketch, snapping to grid and objects, and arrow-key nudging." },
      { icon: "stack", title: "Rooms with types", text: "Stage, venue, meeting room, outdoor: every room has a type, and each project groups its sketches, flowmaps and BOMs by room." },
    ],
  },
  {
    id: "flowmap",
    eyebrow: "Flowmap",
    title: "Every port, every cable, on one map",
    intro:
      "The flowmap is where the engineering happens. Each device from the survey becomes a card with real ports, and cables run between them and back to the rack.",
    features: [
      { icon: "flow", title: "Signal flow editor", text: "Drag from port to port to connect, pick the cable type, then align, group and arrange with snapping and multi-select." },
      { icon: "route", title: "Automatic cable routing", text: "Cables route themselves around devices. Pin a route by dragging, or tidy them all at once." },
      { icon: "rack", title: "Racks and totals", text: "Lay out racks unit by unit and see space, power, heat, weight and PoE totals for each rack and room." },
      { icon: "checks", title: "Built-in checks", text: "Signal, port, power and cable-type checks, marked on the map where the problem is." },
      { icon: "tag", title: "Cable IDs, schedule and labels", text: "Every cable gets an ID. Export the cable schedule to CSV or Excel and print label sheets for the install." },
      { icon: "copy", title: "Templates", text: "Start from a built-in flowmap template, or save any room as your team's own template and reuse it." },
      { icon: "eye", title: "Site panel and options", text: "Keep the survey beside the flowmap while you work, and draw several options for the same room." },
    ],
  },
  {
    id: "bom",
    eyebrow: "Bill of materials",
    title: "A BOM that is always up to date",
    intro: "Link a BOM to its flowmap and it counts and prices the design for you. Or start an independent one and use it like a spreadsheet.",
    features: [
      { icon: "table", title: "Linked or independent BOMs", text: "Linked BOMs follow the flowmap and take extra lines like labour and shipping. Independent ones take typing and pasting from Excel." },
      { icon: "currency", title: "Cost, margin and labour", text: "Cost, sell price and install hours per product, team labour rates and markup, with margin shown to your team and never to clients." },
      { icon: "upload", title: "Supplier price lists", text: "Import a distributor's CSV or Excel price list into your team library. Every price carries its date, and stale ones are flagged." },
      { icon: "stack", title: "Currency and tax", text: "Set a team currency, exchange rates and tax rates, and quote each project in the client's currency." },
      { icon: "export", title: "Export to CSV and Excel", text: "Group by area or by product and take the BOM into purchasing or your ERP." },
    ],
  },
  {
    id: "proposals",
    eyebrow: "Proposals",
    title: "Proposals built from the live design",
    intro: "A proposal is a document in the project, drawn from the sketch, the flowmap and the BOM, so it never goes out of date.",
    features: [
      { icon: "filePdf", title: "Proposal editor", text: "Paper sizes, a cover, Contents and Summary, text pages and full-width drawing pages, with booklet printing." },
      { icon: "image", title: "Covers and templates", text: "Built-in cover pictures and cover templates, or your own image." },
      { icon: "type", title: "Your logo and typeface", text: "Proposals and invoices carry your team's logo and your own licensed font." },
      { icon: "share", title: "Client link", text: "Send the proposal as a link the client opens without an account." },
      { icon: "signature", title: "Client approval", text: "Clients approve a flowmap version by link. The version freezes, and the approval is recorded." },
    ],
  },
  {
    id: "invoicing",
    eyebrow: "Invoicing",
    title: "From the accepted job to the invoice",
    intro: "Bill the job from the same project, then hand the numbers to your accounts.",
    features: [
      { icon: "receipt", title: "Invoices by stage", text: "Deposit, progress and final invoices, or one written by hand, numbered in your own pattern with no gaps." },
      { icon: "checks", title: "Payments and overdue", text: "Record payments as they come in. Outstanding, overdue and paid this month at a glance." },
      { icon: "share", title: "Client invoice page", text: "Each invoice has a link and a PDF in your branding, stamped PAID or VOID." },
      { icon: "export", title: "Xero and QuickBooks", text: "Export invoices for Xero or QuickBooks with accounts, tax types and items already mapped." },
    ],
  },
  {
    id: "collaboration",
    eyebrow: "Collaboration",
    title: "Built for the whole project team",
    intro: "Surveyors, engineers, project managers and clients work on the same drawings, at the same time.",
    features: [
      { icon: "cursor", title: "Live co-editing", text: "See teammates' cursors and selections as they work, follow their view, and chat right on the canvas." },
      { icon: "chat", title: "Comments and @mentions", text: "Pin a comment to a spot on the drawing, mention a teammate, reply in threads and resolve." },
      { icon: "bell", title: "Notifications", text: "An inbox for mentions, replies, invites and requests, with your choice of email and desktop alerts." },
      { icon: "users", title: "Share with view or edit access", text: "Invite people by email, open a project to your team, or share a link. Viewers can still comment." },
    ],
  },
  {
    id: "workspace",
    eyebrow: "Team and workspace",
    title: "Run the team, find any project in seconds",
    intro: "A calm home for every job, with the controls an owner needs.",
    features: [
      { icon: "seat", title: "Editor and viewer seats", text: "Admins give each person an editor or a free viewer seat, and handle seat requests." },
      { icon: "lock", title: "Admins and activity log", text: "Project owners, hand-over when someone leaves, every team project in one list, and a log of who did what." },
      { icon: "search", title: "Recent, favorites and search", text: "Pick up where you left off, star what matters, and search projects, rooms, drawings and the objects inside them." },
      { icon: "export", title: "Exports", text: "Drawings as PDF, PNG, JPEG or SVG on every plan, and as DXF, Visio, HTML or XML on Pro and Team." },
      { icon: "webhook", title: "API and webhooks", text: "Team API keys, a read API and signed webhooks, so your CRM and tools stay in step." },
      { icon: "desktop", title: "Web, Mac and phone", text: "RiggStudio in the browser or as a Mac app, Rigg Survey on iPhone and Android, in light or dark." },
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
      { icon: "filePdf", title: "One proposal PDF", text: "The sketch, the flowmap drawing and the BOM for every room, in portrait or landscape, ready to send." },
      { icon: "stack", title: "Options side by side", text: "Standard and Premium flowmaps for the same room go in as alternatives, each with its own total." },
      { icon: "tag", title: "Your currency and taxes", text: "Quote in your team's currency with your exchange rates and tax lines, per project." },
      { icon: "checks", title: "Client approval by link", text: "Clients review and approve a flowmap version from a link, with no account. The approved version is frozen and logged." },
      { icon: "export", title: "Drawings for every tool", text: "Export flowmaps and sketches as PNG, SVG or a PDF sheet, and the BOM as CSV or Excel. Pro and Team add DXF and Visio." },
      { icon: "list", title: "Cable schedule and labels", text: "Every cable gets an ID, a schedule you can export, and printable label sheets for the install." },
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
export const HOME_POINTS: readonly { art: string; title: string; text: string; path: string }[] = [
  { art: "chain", title: "Keep everyone on the same job", text: "Sales, engineers and project managers work from one live project.", path: "/features#workspace" },
  { art: "flowmap", title: "Do your own drawings", text: "Your engineers can draw the system without a CAD specialist.", path: "/products/rigg-flowmap" },
  { art: "survey", title: "Get it right on the site walk", text: "What you miss on site, you pay for on install day.", path: "/products/rigg-survey" },
  { art: "approval", title: "Get a clear yes", text: "Your client approves from a link, with no account.", path: "/products/rigg-proposals" },
  { art: "proposals", title: "Beautiful proposals, no designer needed", text: "Your client opens something that looks as good as the room you're promising.", path: "/features#proposals" },
  { art: "team", title: "Design it together, live", text: "Your team works on the same flowmap at once, so nobody has to merge two versions.", path: "/features#collaboration" },
];

export const WHY = [
  { art: "chain", title: "One source of truth per job", text: "Survey, design, quote and proposal stay in step. Nothing is retyped." },
  { art: "survey", title: "Get it right on site", text: "The survey is part of the project, even with no signal." },
  { art: "team", title: "Your whole team on it", text: "Engineers, sales and PMs in one file, live." },
  { art: "seats", title: "Only editors pay", text: "Reviewers and clients are free." },
  { art: "bom", title: "Your gear, your prices", text: "No stale catalog in charge of your quotes." },
  { art: "flowmap", title: "No CAD specialist needed", text: "Drawings that route and check themselves." },
  { art: "proposals", title: "Win more work", text: "Proposals in minutes, signed from a link." },
  { art: "install", title: "A design installers can use", text: "Cable IDs, labels and rack totals from the same drawing." },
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
