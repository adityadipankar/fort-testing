/**
 * The words of the public website in one place, so the home page, the
 * features page, llms.txt and the structured data all say the same thing.
 * Use the same names everywhere: Rigg, RiggStudio, Rigg Survey, site survey,
 * flowmap (signal flow map), BOM (bill of materials).
 */

export const SITE_NAME = "RiggStudio";
/** When the marketing pages last changed (YYYY-MM-DD): sitemap.xml's lastmod. Bump it when you change page copy. */
export const SITE_UPDATED = "2026-12-20";
export const TAGLINE = "From site survey to signed-off bill of materials";
export const DESCRIPTION =
  "RiggStudio is the shared workspace for audio-visual projects. Survey a room on your phone with Rigg Survey, map every device, port and cable in a signal flowmap, and get a priced bill of materials from the same drawing.";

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
  | "cursor";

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
      { icon: "camera", title: "Photos, audio and video", text: "Attach site photos, voice notes and clips to any object, so engineering sees what you saw." },
      { icon: "wifiSlash", title: "Works offline", text: "Basements and new builds rarely have signal. Everything saves on the phone and syncs when you're back online." },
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
      { icon: "export", title: "Drawings for every tool", text: "Export flowmaps and sketches as PNG, SVG, a PDF sheet, DXF or Visio, and the BOM as CSV or Excel." },
      { icon: "list", title: "Cable schedule and labels", text: "Every cable gets an ID, a schedule you can export, and printable label sheets for the install." },
    ],
  },
  {
    id: "proposals",
    eyebrow: "Proposals",
    title: "Proposals your client can approve",
    intro:
      "A proposal is a file in the project, like a sketch or a flowmap. It puts the sketches, signal flow drawings and priced BOMs of your rooms together with your own pages, and it always shows the latest version of each.",
    features: [
      { icon: "filePdf", title: "Any paper size", text: "A5, A4, A3, US Letter, Legal or Tabloid, in portrait or landscape. The layout follows the page." },
      { icon: "pencil", title: "Your own text pages", text: "Write the introduction, scope and terms with headings, lists, links and pictures. Long text runs on to the next page." },
      { icon: "stack", title: "Cover and contents", text: "A cover with your title and a picture or the room sketch, and a contents page with the real page numbers." },
      { icon: "list", title: "Pages in any order", text: "Drag pages to reorder them, and see the printed proposal change as you type." },
      { icon: "export", title: "Print as a booklet", text: "Print two pages to a sheet in folding order, with sections starting on a right-hand page if you want." },
      { icon: "checks", title: "Client approval by link", text: "Clients review and approve a flowmap version from a link, with no account. The approved version is frozen and logged." },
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
    q: "Can I send the client a proposal from RiggStudio?",
    a: "Yes. A proposal puts the sketches, signal flow drawings and BOMs of your rooms together with a cover, a contents page and your own text pages, on the paper size you choose. Print it as a PDF or a folded booklet, and send the client a link to approve.",
  },
  {
    q: "How much does it cost?",
    a: "There is a free plan for one editor and three projects. Pro is $29 and Team $49 per editor a month, billed yearly. Viewers, surveyors and clients are always free.",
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
  /** One line for menus and cards. */
  line: string;
  title: string;
  intro: string;
  /** The FEATURE_GROUPS entry with its features, or its own list. */
  group?: string;
  features?: Feature[];
  icon: IconName;
};

export const PRODUCTS: Product[] = [
  {
    slug: "rigg-survey",
    name: "Rigg Survey",
    kind: "iPhone and Android app",
    line: "Survey the room on your phone, even with no signal.",
    title: "Site surveys that start on site",
    intro:
      "Rigg Survey is the phone app for the person walking the room. Sketch the space with measurements, drop in what goes on each wall, floor and ceiling, add photos and voice notes, and send it to engineering when you're done.",
    group: "survey",
    icon: "phone",
  },
  {
    slug: "rigg-flowmap",
    name: "Rigg Flowmap",
    kind: "Web and Mac",
    line: "Map every device, port and cable back to the rack.",
    title: "Every port, every cable, on one map",
    intro:
      "The flowmap editor is where the engineering happens. Every device from the survey becomes a card with real ports, cables run between them and back to the rack, and checks tell you what's still missing.",
    group: "flowmap",
    icon: "flow",
  },
  {
    slug: "rigg-bom",
    name: "Rigg BOM",
    kind: "Web and Mac",
    line: "A priced bill of materials, built from the drawing.",
    title: "A BOM that is always up to date",
    intro:
      "There is no separate spreadsheet to keep in step. The bill of materials is the flowmap, counted and priced: products, cables and rack hardware, by area or by product, in your currency and with your taxes.",
    group: "bom",
    icon: "list",
  },
  {
    slug: "rigg-proposals",
    name: "Rigg Proposals",
    kind: "Web and Mac",
    line: "A proposal for the client, with sign-off by link.",
    title: "Proposals your client can approve",
    intro:
      "Put the whole project in one proposal: a cover and contents, your own text pages, and the sketch, signal flow drawing and priced BOM of each room, with Standard and Premium side by side. Choose the paper size, print it as a booklet if you like, and send the client a link to review and approve, with no account needed.",
    group: "proposals",
    icon: "filePdf",
  },
];

/** Why teams pick Rigg: the homepage's pitch. */
export const WHY = [
  { icon: "stack" as IconName, title: "One model, not four files", text: "The survey, the drawing, the BOM and the proposal are the same project. Change a device once and every one of them follows." },
  { icon: "plug" as IconName, title: "Built for AV, down to the port", text: "Real products with real ports, cable types, racks by the unit, and checks for signal, power and anything left unconnected." },
  { icon: "wifiSlash" as IconName, title: "From the site to the office", text: "Survey on your phone with no signal, then design on a canvas in the browser or on your Mac. It all syncs." },
  { icon: "checks" as IconName, title: "Sign-off without the email chain", text: "Send the client a link. They review the drawing, comment and approve, and the approved version is frozen." },
  { icon: "cursor" as IconName, title: "Work on it together, live", text: "Engineers, surveyors and sales on the same drawing, with live cursors, comments on the canvas and shared libraries." },
  { icon: "export" as IconName, title: "Fits the tools you already use", text: "PDF, DXF, Visio, CSV and Excel out, a read API and webhooks for your other systems." },
];

/**
 * The homepage pitch, drawn as a signal chain: each line is a node on the
 * page's dot grid, joined by one cable, with the product that does it as its
 * port label.
 */
export const HERO_CHAIN = [
  { line: "Survey the site.", port: "Rigg Survey · on site" },
  { line: "Map the system.", port: "Rigg Flowmap · in the studio" },
  { line: "Quote the job.", port: "Rigg BOM + Proposals · to the client" },
] as const;

export const HERO_LEDE =
  "Rigg is a design tool for AV teams. The site survey, the signal flow drawing, the bill of materials and the proposal are one project, so nothing is drawn or typed twice.";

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
