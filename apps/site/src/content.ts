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
 * Rigg Survey in the phone stores. Both were sent for review on 2026-12-20:
 * set `live` once a listing is public (and the App Store link once Apple gives
 * the app its id); until then the site shows the badge as "Coming soon".
 */
export const MOBILE_APPS = [
  { store: "App Store", platform: "iPhone", url: "", live: false },
  { store: "Google Play", platform: "Android", url: "https://play.google.com/store/apps/details?id=design.rigg.survey", live: false },
] as const;
