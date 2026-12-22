/**
 * The help centre's words (rigg.design/help). Layout is in help.tsx.
 *
 * Voice, after Figma's help centre: second person, present tense, short.
 * One task per article. Name UI as it appears on screen, in **bold**; keys in
 * `backticks`. Notes and tips start with "Note:" or "Tip:".
 *
 * Shots: show the step with { shot: "<id>" }, straight after the text it belongs
 * to. The images and what each one shows are in help-shots.ts. When the UI
 * changes, retake the shot and check the steps around it.
 *
 * Inline markup in every string: **bold**, `key`, [text](/path or https://…).
 *
 * Videos: every article can show one video from VIDEOS. Until its file exists
 * the page shows a placeholder. To swap one in, drop the recording into
 * apps/site/public/help-videos/<id>.mp4 (and optionally <id>.jpg as its poster).
 * The build finds it and every page that uses that video plays it. No code change.
 */

import type { ShotId } from "./help-shots";

export type Device = "web" | "phone";

export type Video = {
  title: string;
  device: Device;
  /** Rough running time, shown on the placeholder. */
  length: string;
  /** What to record: the shot list for whoever records it. */
  shows: string;
};

/** Every help video, by file name. Phone videos are recorded on Rigg Survey; web ones in RiggStudio. */
export const VIDEOS = {
  "tour": { title: "Rigg in two minutes", device: "web", length: "2:00", shows: "One room from survey to signed proposal: the phone sketch, the flowmap made from it, its BOM, then the proposal and the client link." },
  "first-project": { title: "Create your first project", device: "web", length: "1:00", shows: "Dashboard, New project, name and site, add a room with a room type, open its sketch." },
  "sample-project": { title: "Explore the sample project", device: "web", length: "0:45", shows: "Explore a sample project from the dashboard, then open its sketch, flowmap, BOM and proposal." },
  "install-survey": { title: "Explore Rigg Survey", device: "phone", length: "0:45", shows: "Install from the App Store or Google Play, log in, the Sketches, Projects and Account tabs." },
  "survey-room": { title: "Survey a room on your phone", device: "phone", length: "1:30", shows: "New sketch, draw the room with a rectangle, type a measured length, add wall, ceiling and floor objects." },
  "scan-room": { title: "Scan a room with iPhone", device: "phone", length: "1:00", shows: "Draw, Scan room, walk the room, finish, and the walls, doors and windows land in the sketch." },
  "objects-photos": { title: "Add objects, photos and notes", device: "phone", length: "1:00", shows: "Place an object, set its mount, add a photo and a note, see it in the room totals." },
  "offline-sync": { title: "Work offline and sync", device: "phone", length: "0:45", shows: "Survey with no signal, the sync status on the Account tab, coming back online and Sync now." },
  "sketch-web": { title: "Draw a sketch in the browser", device: "web", length: "1:30", shows: "Areas and objects, units, typing a length while drawing, rulers and guides, doors and windows." },
  "floor-plan": { title: "Floor plans and coverage", device: "web", length: "1:00", shows: "Drop a floor plan, Set scale on a known length, place speakers and cameras and see coverage." },
  "new-flowmap": { title: "Make a flowmap from a survey", device: "web", length: "1:00", shows: "New flowmap from the room's sketch, devices grouped by area, the empty rack, a starter template." },
  "connect-cables": { title: "Connect devices with cables", device: "web", length: "1:30", shows: "Add ports, drag from port to port, pick the cable type, drag a cable to pin it, Tidy cables." },
  "racks-checks": { title: "Racks, totals and checks", device: "web", length: "1:00", shows: "Move devices into the rack, the space, power and heat totals, the Checks tab and fixing a warning." },
  "export-drawings": { title: "Export drawings", device: "web", length: "0:45", shows: "The file name menu, Export, and the PDF sheet, PNG, SVG, DXF and Visio choices." },
  "client-approval": { title: "Get a flowmap approved", device: "web", length: "1:00", shows: "Client approval from the file name menu, the link, and the client approving it on their phone." },
  "bom-linked": { title: "Create a BOM from a flowmap", device: "web", length: "1:00", shows: "Create BOM from this flowmap, the product lines, extra lines for labour and shipping, export to Excel." },
  "bom-independent": { title: "Use an independent BOM", device: "web", length: "1:00", shows: "A new independent BOM, typing and pasting from Excel, then linking it back to a flowmap." },
  "costs-prices": { title: "Costs, margins and price lists", device: "web", length: "1:30", shows: "Cost and install hours on a product, the margin column, importing a supplier price list into the library." },
  "proposal-build": { title: "Build a proposal", device: "web", length: "1:30", shows: "New proposal, pick the rooms, cover picture, Contents & Summary, a text page, paper size." },
  "proposal-send": { title: "Send a proposal to your client", device: "web", length: "1:00", shows: "Client link, the client's view, signing to accept, and the acceptance in the project." },
  "invoices": { title: "Invoice an accepted proposal", device: "web", length: "1:00", shows: "Billing and invoices on an accepted proposal, a deposit invoice, recording a payment." },
  "share-collaborate": { title: "Share and work together", device: "web", length: "1:00", shows: "Share a project, two people editing one flowmap, a comment with an @mention." },
  "team-seats": { title: "Invite your team and manage seats", device: "web", length: "1:00", shows: "Team page, invite a teammate, editor and viewer seats, a seat request." },
} as const satisfies Record<string, Video>;

export type VideoId = keyof typeof VIDEOS;

export type Platform = "Web" | "Mac app" | "iPhone" | "Android";

/** One block of an article. */
export type Block =
  | { h2: string }
  | { p: string }
  | { steps: string[] }
  | { bullets: string[] }
  | { note: string }
  | { tip: string }
  | { shot: ShotId };

export type Article = {
  slug: string;
  section: SectionId;
  /** The group inside its section, as Figma's help centre groups articles ("Tour the interface", "Import and export"). */
  category: string;
  title: string;
  /** One sentence, for cards, search results and the page description. */
  summary: string;
  /** "Who can use this feature", as in Figma's help centre. */
  who: { plans: string; access: string; on: Platform[] };
  video?: VideoId;
  body: Block[];
};

export type SectionId = "get-started" | "survey" | "sketches" | "flowmaps" | "boms" | "proposals" | "together" | "account" | "teams" | "billing" | "help";

export type Group = "Get started" | "Product documentation" | "For everyone" | "Administration" | "Help";

/**
 * Sections in the order the home page and sidebar show them, grouped as
 * Figma's help centre is: Get started, product documentation, everyone,
 * administration, help. Each lists its categories in order.
 */
export const SECTIONS: { id: SectionId; title: string; blurb: string; group: Group; categories: string[] }[] = [
  { id: "get-started", title: "Get started", blurb: "Your account, your first project and how Rigg fits together.", group: "Get started", categories: ["Learn the basics", "Plans and the trial"] },
  { id: "survey", title: "Rigg Survey", blurb: "Survey rooms on your phone, on site, with or without signal.", group: "Product documentation", categories: ["Tour the app", "Survey rooms", "Sync and offline"] },
  { id: "sketches", title: "Sketches", blurb: "Draw rooms to scale in the browser, on top of the client's floor plan.", group: "Product documentation", categories: ["Tour the interface", "Create sketches", "Versions"] },
  { id: "flowmaps", title: "Rigg Flowmap", blurb: "Devices, ports, cables and racks on one signal flow map.", group: "Product documentation", categories: ["Tour the interface", "Create flowmaps", "Devices and cables", "Racks and checks", "Import and export", "Client review"] },
  { id: "boms", title: "Rigg BOM", blurb: "Bills of materials, costs, prices and exports.", group: "Product documentation", categories: ["Tour the interface", "Create BOMs", "Prices and costs"] },
  { id: "proposals", title: "Rigg Proposals", blurb: "Proposals, client sign-off and invoices.", group: "Product documentation", categories: ["Tour the interface", "Create proposals", "Send and get paid"] },
  { id: "together", title: "Work together", blurb: "Sharing, live editing, comments and notifications.", group: "For everyone", categories: ["Share files", "Work together live", "Notifications"] },
  { id: "account", title: "Account and files", blurb: "Settings, deleted files and your account.", group: "For everyone", categories: ["Your account", "Manage files"] },
  { id: "teams", title: "Teams", blurb: "People, roles, the Team page and integrations.", group: "Administration", categories: ["People", "Manage the team", "Integrations"] },
  { id: "billing", title: "Billing", blurb: "Plans, seats and payment.", group: "Administration", categories: ["Plans and payment", "Seats"] },
  { id: "help", title: "Get help", blurb: "Common questions, and how to reach us.", group: "Help", categories: ["Common questions", "Work with support"] },
];

const ALL = "All plans";
const PAID = "Pro and Team plans";
const EDIT = "Requires edit access to the file";
const VIEW = "Anyone who can open the file";
const ADMIN = "Team owners and admins";
const DESK: Platform[] = ["Web", "Mac app"];
const PHONE: Platform[] = ["iPhone", "Android"];

export const ARTICLES: Article[] = [
  // ---------------------------------------------------------------- get started
  {
    slug: "rigg-at-a-glance",
    section: "get-started",
    category: "Learn the basics",
    title: "Explore Rigg",
    summary: "How surveys, sketches, flowmaps, BOMs and proposals fit together in one project.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    video: "tour",
    body: [
      { p: "Rigg keeps everything about an AV job in one project, from the first site walk to the signed proposal. Each part builds on the one before it, so nothing is typed twice." },
      { h2: "How a project is organized" },
      { bullets: [
        "A **project** is one job, usually one client site. It has a name, a client, a site and a cover picture.",
        "A project has **rooms**. Each room has a room type, such as a meeting room or an auditorium, and one **sketch**.",
        "A **sketch** is the room drawn to scale, with the AV objects the surveyor marked on the floor, walls and ceiling.",
        "A room can have several **flowmaps**. A flowmap is the signal flow design: devices, their ports, the cables between them, and racks. Draw two flowmaps to offer the client options, such as Standard and Premium.",
        "A **BOM** (bill of materials) counts and prices a design. It can follow a flowmap, or stand on its own like a spreadsheet.",
        "A **proposal** is a document in the project that pulls in sketches, flowmaps and BOMs from any room and stays up to date with them.",
      ] },
      { shot: "room-row" },
      { h2: "Where you work" },
      { bullets: [
        "**Rigg Survey** is the phone app for iPhone and Android. Surveyors sketch rooms on site, even with no signal.",
        "**RiggStudio** is the desktop app, in your browser at app.rigg.design or as the Mac app. Engineers, sales and project managers work here.",
      ] },
      { p: "Everything syncs between the two. A room sketched on a phone is on the engineer's screen as soon as the phone is back online." },
      { tip: "Not sure where to start? [Explore the sample project](/help/explore-the-sample-project). It has a finished room you can take apart." },
    ],
  },
  {
    slug: "create-your-account",
    section: "get-started",
    category: "Learn the basics",
    title: "Create your account",
    summary: "Sign up for RiggStudio, set up your team, and start your free Pro trial.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { p: "You need one account for RiggStudio and Rigg Survey. Sign up on the web first, then log in on your phone with the same email." },
      { h2: "Sign up" },
      { steps: [
        "Go to [rigg.design](/) and click **Get started free**.",
        "Sign up with your email and a password, or with Google or Apple.",
        "Answer a few short questions about your team. They help us set up your first design. You can click **Skip for now** on any of them.",
        "Pick a room type to create your first design. Rigg makes a project with that room, its sketch and a flowmap, and opens it.",
      ] },
      { shot: "signup" },
      { p: "Your new team starts on a free 14-day trial of the Pro plan. You don't need a card. When the trial ends, your team moves to the Free plan and keeps everything it made. [Learn about plans and the trial](/help/plans-and-the-free-trial)." },
      { note: "If a teammate invited you, open the invite link they sent you. You join their team and skip the questions." },
    ],
  },
  {
    slug: "create-your-first-project",
    section: "get-started",
    category: "Learn the basics",
    title: "Create a project and add rooms",
    summary: "Start a project for a job, add its rooms, and open each room's sketch.",
    who: { plans: "All plans. The Free plan has up to 3 active projects.", access: "Requires an editor seat", on: [...DESK, ...PHONE] },
    video: "first-project",
    body: [
      { p: "A project holds one job. Add a room for each space you'll design, and each room gets its own sketch." },
      { h2: "Create a project" },
      { steps: [
        "From the dashboard, click **New project**.",
        "Enter a **Project name**, for example \"Frankfurt HQ Refit\". Add the **Client** and the **Site** if you know them.",
        "Click **Create project**.",
      ] },
      { shot: "new-project" },
      { h2: "Add a room" },
      { steps: [
        "In the project, click **New Room**.",
        "Enter a **Room name** and click **Add room**.",
        "To say what kind of room it is, open the room's options menu and choose **Room type**, such as meeting room, classroom or auditorium.",
      ] },
      { shot: "add-room" },
      { p: "The arrow beside **New Room** adds everything else a project holds: a sketch, a flowmap, a BOM, a proposal or an invoice." },
      { shot: "new-menu" },
      { tip: "To reuse a room your team has designed before, choose **From Template…** in the same menu. [Learn about room templates](/help/flowmap-templates)." },
      { h2: "Find your work again" },
      { p: "The dashboard opens on **Recent**. **Projects** lists every job, and anything you star stays in **Favorites**. Use **Search** to find projects, rooms, drawings and even the objects inside them." },
      { shot: "home" },
    ],
  },
  {
    slug: "explore-the-sample-project",
    section: "get-started",
    category: "Learn the basics",
    title: "Explore the sample project",
    summary: "Open a finished sample project to see a full room from survey to proposal.",
    who: { plans: ALL, access: "Requires an editor seat", on: DESK },
    video: "sample-project",
    body: [
      { p: "The sample project is a finished job you can open, change and delete. It's the quickest way to see how the parts of Rigg connect." },
      { steps: [
        "On the dashboard, click **Explore a sample project**.",
        "Open the room's **Sketch** to see the survey.",
        "Open its **Flowmap** to see the devices, cables and rack designed from that survey.",
        "Open the BOM and the proposal to see how they're built from the flowmap.",
      ] },
      { note: "The sample counts as one of your active projects on the Free plan. Delete it when you're done to free the space." },
    ],
  },
  {
    slug: "plans-and-the-free-trial",
    section: "get-started",
    category: "Plans and the trial",
    title: "Plans and the free trial",
    summary: "What the Free, Pro and Team plans include, and what happens when your trial ends.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { p: "Rigg charges only for editors: people who draw and change files. Viewers and clients are always free." },
      { h2: "The free trial" },
      { p: "Every new team gets 14 days of the Pro plan, with no card needed. Three days before the end, team owners and admins get an email. When the trial ends, the team moves to the Free plan. Nothing is deleted and nothing is locked: you can still open everything you made." },
      { shot: "plan-card" },
      { h2: "What each plan includes" },
      { bullets: [
        "**Free**: 1 editor, 3 active projects and 3 new proposals a month. Proposals carry a small \"Made with Rigg\" mark.",
        "**Pro**: up to 10 editors, unlimited projects and proposals, plus cost and margin, supplier price-list import, signed client acceptance and invoicing.",
        "**Team**: everything in Pro, with no limit on editors.",
      ] },
      { p: "See prices on the [Pricing](/pricing) page. To upgrade, an owner or admin opens **Plan and billing** from the account menu. [Learn how to change your plan](/help/change-your-plan)." },
      { note: "On the Free plan, the new-proposal count resets at midnight UTC on the 1st of each month. Duplicating a proposal counts as a new one." },
    ],
  },

  // ---------------------------------------------------------------- Rigg Survey
  {
    slug: "get-started-with-rigg-survey",
    section: "survey",
    category: "Tour the app",
    title: "Explore Rigg Survey",
    summary: "Install the phone app, log in, and find your way around its three tabs.",
    who: { plans: ALL, access: "Requires an editor seat to sketch", on: PHONE },
    video: "install-survey",
    body: [
      { p: "Rigg Survey is the phone app for site surveys. It's free to download for iPhone and Android." },
      { steps: [
        "Install Rigg Survey from the [App Store or Google Play](/download).",
        "Log in with your RiggStudio email and password, or with Google or Apple.",
        "If someone sent you an invite link, tap **I have an invite link** and paste it.",
      ] },
      { shot: "phone-sketches" },
      { h2: "The three tabs" },
      { bullets: [
        "**Sketches**: the rooms you're surveying, newest first. Tap **+** to start a new one.",
        "**Projects**: every project you can open, with its rooms. Flowmaps and BOMs are shown here too, view only.",
        "**Account**: your profile, appearance, notifications, sync status and **Recently Deleted**.",
      ] },
    ],
  },
  {
    slug: "survey-a-room",
    section: "survey",
    category: "Survey rooms",
    title: "Survey a room",
    summary: "Draw a room to scale on your phone and mark where the AV goes.",
    who: { plans: ALL, access: "Requires an editor seat", on: PHONE },
    video: "survey-room",
    body: [
      { p: "A survey sketch is the room drawn to scale, with every AV item marked on the floor, the walls or the ceiling." },
      { h2: "Start a sketch" },
      { steps: [
        "On the **Sketches** tab, tap **+** at the top right.",
        "Pick the project, or type a name under **New project** and tap **Create project**.",
        "Name the **Room**, and set its **Room code** and **Room type**. Rigg suggests a code from the name.",
        "Tap **Create sketch**. The empty sketch opens.",
      ] },
      { shot: "phone-new-sketch" },
      { h2: "Draw the room" },
      { steps: [
        "Tap the pencil and choose a shape: **Rectangle**, **Polygon**, **Line** or **Circle**.",
        "Drag on the canvas to draw it.",
        "Tap a side to type its **Measured length**. The drawing keeps its shape, and the measurement is what goes to the office.",
        "Set the shape's **Type** to **Area** for a space, such as the room or a stage, or **Object** for furniture, such as a table.",
      ] },
      { shot: "phone-draw" },
      { shot: "phone-length" },
      { p: "Doors and windows are in the **Objects** sheet, behind the cube. They snap to the wall you place them on." },
      { tip: "On an iPhone with LiDAR, you can scan the room instead of drawing it. [Learn how to scan a room](/help/scan-a-room-with-iphone)." },
    ],
  },
  {
    slug: "scan-a-room-with-iphone",
    section: "survey",
    category: "Survey rooms",
    title: "Scan a room with iPhone",
    summary: "Walk the room with your iPhone and get its walls, doors and windows as sketch areas.",
    who: { plans: ALL, access: "Requires an editor seat", on: ["iPhone"] },
    video: "scan-room",
    body: [
      { p: "Rigg Survey uses Apple RoomPlan to turn a short walk around the room into a floor plan, wall elevations, doors and windows, all to scale." },
      { note: "Scanning needs an iPhone with a LiDAR sensor, such as an iPhone Pro or Pro Max. On other phones the **Scan room** option doesn't appear, and you draw the room instead." },
      { steps: [
        "Open the room's sketch and tap the pencil.",
        "Tap **Scan room**.",
        "Point the phone at the walls and walk slowly around the room. Follow the prompts on screen.",
        "When the outline is complete, tap **Done**.",
      ] },
      { p: "The scan lands to the right of anything already in the sketch: the floor as an area with its measured lengths, the ceiling beside it, and each wall as an elevation below. Tables become areas. Other furniture becomes labelled outlines." },
      { tip: "Scan with the lights on and doors open. Glass walls and mirrors can confuse the scan, so check those lengths with a tape." },
    ],
  },
  {
    slug: "add-objects-photos-and-notes",
    section: "survey",
    category: "Survey rooms",
    title: "Add objects, photos and notes",
    summary: "Mark AV items on the floor, walls or ceiling, and attach photos, video and notes to them.",
    who: { plans: ALL, access: "Requires an editor seat", on: PHONE },
    video: "objects-photos",
    body: [
      { p: "Objects are the AV items the room needs: displays, speakers, cameras, microphones, floor boxes and more. Each one keeps its photos and notes, so the engineer sees what you saw." },
      { steps: [
        "Tap the cube and pick what you're placing: a **Technical object** for the **Wall**, **Ceiling** or **Floor**, or a **Power outlet**.",
        "Tap where it goes in the sketch.",
        "Tap the object, then the pencil. Set its **Type**, such as a display or a camera, its **Mount** and its **Height AFF** (above finished floor).",
        "Add **Photos**, **Audio** or **Video**, and type any **Notes**, for example \"Existing conduit behind wall\". Then tap **Save**.",
      ] },
      { shot: "phone-objects" },
      { shot: "phone-object" },
      { tip: "Drag an object to move it. To delete it, drag it onto the bin that appears at the bottom of the screen." },
    ],
  },
  {
    slug: "work-offline-and-sync",
    section: "survey",
    category: "Sync and offline",
    title: "Work offline and sync",
    summary: "Keep surveying with no signal, and see when your changes have reached the office.",
    who: { plans: ALL, access: "Everyone", on: PHONE },
    video: "offline-sync",
    body: [
      { p: "Basements and new builds rarely have signal. Rigg Survey saves rooms, edits and photos on your phone as you work, and sends them when you're back online." },
      { h2: "Check your sync status" },
      { p: "Open the **Account** tab. Next to the title you'll see **Synced** when everything has reached RiggStudio, or how many changes are still waiting. Tap **Sync now** to send them straight away." },
      { shot: "phone-sync" },
      { note: "You need a connection to create a new project. Once a project is on your phone, you can add rooms, draw and take photos in it offline." },
      { tip: "Before you log out, make sure everything is **Synced**. Changes still on the phone are lost when you log out." },
    ],
  },

  // ---------------------------------------------------------------- sketches (web)
  {
    slug: "draw-a-sketch-in-the-browser",
    section: "sketches",
    category: "Create sketches",
    title: "Draw a sketch in the browser",
    summary: "Draw areas and objects to scale, type lengths as you draw, and use rulers and guides.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "sketch-web",
    body: [
      { p: "The sketch a surveyor drew on site opens in RiggStudio with a full drawing toolset. You can also start one here from scratch." },
      { h2: "Draw shapes" },
      { steps: [
        "Pick a shape tool in the toolbar: rectangle, polygon, circle or line.",
        "Click and drag on the canvas. With the polygon tool, click each corner and click the first one to close the shape.",
        "While drawing, type a number to set the length of the side you're drawing, then press `Enter`.",
      ] },
      { p: "Each shape has a **Type**: **Area** for spaces, which are drawn dashed and hatched, or **Object** for things like furniture, drawn as a plain outline. Only areas carry devices into a flowmap." },
      { shot: "sketch-shape" },
      { h2: "Units" },
      { p: "Each sketch has its own units: millimetres, centimetres, metres, feet and inches, decimal feet or inches. Change them in the right panel. Lengths are stored exactly, so switching units never rounds your drawing." },
      { shot: "sketch-units" },
      { h2: "Rulers, guides and snapping" },
      { bullets: [
        "Press `Shift` `R` to show rulers. Drag from a ruler to add a guide.",
        "Open the **View** menu to turn snapping to the grid or to objects on or off, and to set how far the arrow keys nudge.",
        "Double-click a dimension to edit it in place.",
      ] },
      { tip: "Press `?` to see every keyboard shortcut." },
    ],
  },
  {
    slug: "floor-plans-and-coverage",
    section: "sketches",
    category: "Create sketches",
    title: "Use a floor plan and check coverage",
    summary: "Put the client's floor plan under a sketch, set its scale, and see speaker and camera coverage.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "floor-plan",
    body: [
      { p: "Draw on top of the client's own drawings instead of tracing them by hand." },
      { shot: "floor-plan" },
      { h2: "Add a floor plan" },
      { steps: [
        "In the sketch's right panel, click **Import floor plan** and pick an image or a PDF. You can also drag the file onto the sketch, or paste it, and choose **Use as floor plan**.",
        "Click both ends of a length you know, such as a door or a wall.",
        "Type the real **Distance** and click **Apply scale**.",
      ] },
      { shot: "scale-set" },
      { p: "The plan sits under your areas and devices. To fix the scale later, choose **Set scale again**." },
      { h2: "See coverage" },
      { p: "Place speakers and cameras on the plan to see their coverage as a soft shaded area. Press `C` to show or hide it. Adjust a device's height and angle in the right panel and the coverage updates as you go." },
      { shot: "sketch-coverage" },
    ],
  },
  {
    slug: "sketch-versions",
    section: "sketches",
    category: "Versions",
    title: "View sketch versions",
    summary: "How Rigg keeps versions of a sketch, and which version a flowmap was made from.",
    who: { plans: ALL, access: VIEW, on: DESK },
    body: [
      { p: "Sketches save as you draw. There's no submit button." },
      { p: "Rigg keeps a version of the sketch automatically whenever a flowmap is made from it, if the sketch has changed since the last version. Each flowmap remembers which version it was drawn from, and shows it as **Made from v2** (for example) on its **Sketch** tab." },
      { shot: "made-from" },
      { steps: [
        "To see earlier versions, click the file name at the top of the sketch.",
        "Choose **Show Version History**.",
      ] },
      { shot: "sketch-file-menu" },
      { note: "If the sketch changes after you make a flowmap, the flowmap's **Sketch** tab says so. Click **Mark as reviewed** once you've checked the change." },
    ],
  },

  // ---------------------------------------------------------------- flowmaps
  {
    slug: "make-a-flowmap",
    section: "flowmaps",
    category: "Create flowmaps",
    title: "Make a flowmap from a survey",
    summary: "Start a flowmap with every surveyed device already on it, grouped by area.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "new-flowmap",
    body: [
      { p: "A flowmap is the signal flow design for a room. When you make one from the room's sketch, Rigg places every surveyed device on it for you." },
      { steps: [
        "Open the project and find the room.",
        "Click the arrow beside **New Room** and choose **Flowmap**. If the project has several rooms, pick the room.",
        "Give it a **Flowmap name**, such as \"Option A\".",
        "Click **Blank** to start from the room's sketch. The flowmap opens.",
      ] },
      { shot: "new-flowmap" },
      { p: "Each surveyed object arrives as a device with its usual ports, inside the area it was placed in. Identical items share one product, so changing the product changes them all. An empty 24U rack is added if the room doesn't have one." },
      { shot: "map-cards" },
      { p: "Keep the survey beside the flowmap with the **Sketch** tab in the right panel. It shows the version the flowmap was made from." },
      { tip: "Need options for the client? Make a second flowmap for the same room, such as \"Premium\"." },
    ],
  },
  {
    slug: "flowmap-templates",
    section: "flowmaps",
    category: "Create flowmaps",
    title: "Start from a template",
    summary: "Use a built-in flowmap template, or save a room as your team's own template.",
    who: { plans: ALL, access: "Requires an editor seat", on: DESK },
    body: [
      { h2: "Built-in templates" },
      { p: "Rigg has 12 starter flowmaps for common rooms. You'll find them in the strip of pictures at the top of a project, on the **Templates** page of the dashboard, and in the **New flowmap** dialog." },
      { shot: "template-strip" },
      { h2: "Your team's room templates" },
      { p: "Save any finished room to reuse its design on the next job." },
      { steps: [
        "Open the options menu of the room you want to reuse.",
        "Choose **Save as Template…**, enter a **Template name** and click **Save template**.",
        "In any project, click the arrow beside **New Room**, choose **From Template…** and pick it.",
      ] },
      { shot: "room-menu" },
      { shot: "save-template" },
      { note: "Templates leave out things that belong to one job, such as comments, client approvals and photos." },
    ],
  },
  {
    slug: "connect-devices-with-cables",
    section: "flowmaps",
    category: "Devices and cables",
    title: "Connect devices with cables",
    summary: "Add ports, drag cables from port to port, and let routes tidy themselves.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "connect-cables",
    body: [
      { h2: "Devices and ports" },
      { p: "Select a device to see its brand, model, ports and price in the right panel. Add, rename or remove ports there. Inputs sit on one side of the device and outputs on the other." },
      { shot: "map-device" },
      { h2: "Draw a cable" },
      { steps: [
        "Hover a port until its dot appears.",
        "Drag from the dot to a port on another device.",
        "Pick the cable type, such as HDMI, Cat6 or speaker cable.",
      ] },
      { p: "Cables route themselves around devices. Each port's colour shows its signal type, so a mismatch stands out." },
      { shot: "map-cable" },
      { h2: "Shape a route" },
      { bullets: [
        "Drag part of a cable to move it. It stays where you put it.",
        "Click **Tidy cables** (`Shift` `T`) to let every cable route itself again.",
        "In the file menu, use **View** > **Cables** to show, hint or hide cables when the map gets busy.",
      ] },
    ],
  },
  {
    slug: "racks-and-totals",
    section: "flowmaps",
    category: "Racks and checks",
    title: "Lay out racks and see totals",
    summary: "Lay out racks unit by unit and see space, power, heat, weight and PoE totals.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "racks-checks",
    body: [
      { p: "Racks show their units, so you can place equipment exactly where it will go." },
      { steps: [
        "Drag a rack-mounted device into the rack. It snaps to the nearest free units.",
        "Drag it up or down to move it.",
        "Select the rack to change its size or add another.",
      ] },
      { shot: "rack" },
      { p: "Each rack and room shows its totals: rack units used, power draw, heat in BTU, weight and PoE budget. Totals come from each product's fields, so fill in power and weight on your products to keep them right." },
      { shot: "totals" },
    ],
  },
  {
    slug: "check-your-design",
    section: "flowmaps",
    category: "Racks and checks",
    title: "Check your design",
    summary: "Find signal, port, power and cable-type mistakes before the install.",
    who: { plans: ALL, access: VIEW, on: DESK },
    video: "racks-checks",
    body: [
      { p: "Rigg checks the flowmap as you work and marks each problem on the map, where it is." },
      { steps: [
        "Open the **Checks** tab in the right panel.",
        "Click a problem to zoom to it.",
        "Fix it on the map. The check clears on its own.",
      ] },
      { shot: "map-checks" },
      { p: "Checks look for things like a signal type going into the wrong kind of port, a port with two cables, a device that needs PoE with no powered port feeding it, and a cable type that doesn't suit its ports." },
    ],
  },
  {
    slug: "cable-ids-and-labels",
    section: "flowmaps",
    category: "Devices and cables",
    title: "Label cables and export the cable schedule",
    summary: "Give every cable an ID, export the cable schedule, and print labels for the install.",
    who: { plans: ALL, access: VIEW, on: DESK },
    body: [
      { p: "Every cable gets an ID automatically, following your team's pattern. To show IDs on the map, click the file name and choose **View** > **Cable IDs** (`Shift` `L`)." },
      { shot: "view-menu" },
      { h2: "Cable schedule" },
      { p: "Click the file name and choose **View** > **Cable schedule**. It lists every cable with its ID, both ends, signal, type and length. Click **CSV** or **Excel** to take it to the install team." },
      { shot: "cables" },
      { h2: "Labels" },
      { p: "On the cable schedule, click **Labels** and pick your **Label sheet**. Choose **Both ends** or **One per cable**, then **Print or save as PDF**." },
      { shot: "cable-labels" },
      { note: "Printing labels locks the cable and device IDs, so the labels stay right when the design changes." },
      { tip: "Owners and admins set the **Cable ID pattern** on the Team page." },
    ],
  },
  {
    slug: "export-drawings",
    section: "flowmaps",
    category: "Import and export",
    title: "Export drawings",
    summary: "Export flowmaps and sketches as PDF, PNG, SVG, DXF, Visio and more.",
    who: { plans: ALL, access: VIEW, on: DESK },
    video: "export-drawings",
    body: [
      { steps: [
        "Click the file name at the top of the sketch or flowmap.",
        "Choose **Export**.",
        "Pick a format.",
      ] },
      { shot: "map-export-menu" },
      { bullets: [
        "**PDF sheet**: the drawing on a titled sheet, ready to print.",
        "**PNG**, **JPEG** and **SVG**: pictures for documents and slides.",
        "**AutoCAD (DXF)**: for AutoCAD and other CAD tools.",
        "**Visio (VSDX)**: for teams that still work in Visio.",
        "**HTML page** and **XML data**: for other tools and archives.",
        "**BOM as CSV** and **BOM as Excel**: the flowmap's bill of materials.",
      ] },
    ],
  },
  {
    slug: "get-a-flowmap-approved",
    section: "flowmaps",
    category: "Client review",
    title: "Get a flowmap approved by your client",
    summary: "Send a link so your client can approve a flowmap without an account.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "client-approval",
    body: [
      { p: "Your client can review a flowmap and approve it from a link, on any phone or computer, with no account." },
      { steps: [
        "Click the file name at the top of the flowmap and choose **Send for Client Approval…**.",
        "Add the client's name and email, and click **Create and copy link**.",
        "Send the link to your client, or click **Email link** and Rigg sends it.",
      ] },
      { shot: "approval" },
      { p: "The client sees the flowmap, the room sketch and the BOM as they were when you made the link. They choose **Approve** or **Request changes**. You get an email either way, and the decision is kept in the project's activity log. Approving locks the flowmap." },
      { shot: "client-review" },
      { note: "A link belongs to one version. If you change the flowmap after sending it, the link can no longer approve, and you send a new one." },
    ],
  },

  // ---------------------------------------------------------------- BOMs
  {
    slug: "create-a-bom-from-a-flowmap",
    section: "boms",
    category: "Create BOMs",
    title: "Create a BOM from a flowmap",
    summary: "Count and price a flowmap's devices and cables, and add your own extra lines.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "bom-linked",
    body: [
      { p: "A BOM linked to a flowmap counts every product on the map for you. When the map changes, the BOM follows." },
      { steps: [
        "Open the flowmap and click its file name.",
        "Choose **Create BOM from this flowmap**.",
      ] },
      { shot: "bom" },
      { p: "Product lines come from the map, so you change them on the map, not in the BOM. Add the things that aren't on the map, such as shipping, labour and services, under **Other items**." },
      { shot: "bom-extras" },
      { h2: "Export" },
      { p: "Choose **By area** or **By product**, then click **CSV** or **Excel** to take the BOM into purchasing or your accounts." },
    ],
  },
  {
    slug: "independent-boms",
    section: "boms",
    category: "Create BOMs",
    title: "Use an independent BOM",
    summary: "Work on a BOM like a spreadsheet, and link it back to a flowmap later.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "bom-independent",
    body: [
      { p: "An independent BOM isn't tied to a flowmap. Type in its cells, paste rows from Excel, and look up products from your team library. Totals update as you go." },
      { shot: "sheet" },
      { h2: "Unlink a BOM" },
      { p: "To change a linked BOM's product lines by hand, open the BOM and click **Unlink**. It becomes its own file in the project and no longer follows the map." },
      { h2: "Link it back" },
      { steps: [
        "Open the independent BOM and click **Link back to flowmap**.",
        "Rigg shows a table of the differences between the BOM and the map.",
        "For each difference, choose whether to change the flowmap. New quantities and product swaps apply straight away. A product that's only in the BOM lands on the map, unplaced and unconnected.",
        "Click **Link back**. The flowmap's own BOM takes over, and the independent one is removed.",
      ] },
      { shot: "relink" },
      { note: "Anything you leave different stays as a warning on the BOM and in the flowmap's **Checks**. It doesn't block you." },
    ],
  },
  {
    slug: "costs-margins-and-labour",
    section: "boms",
    category: "Prices and costs",
    title: "Add costs, margins and labour",
    summary: "Add cost, sell price and install hours to products, and see your margin.",
    who: { plans: PAID, access: EDIT, on: DESK },
    video: "costs-prices",
    body: [
      { p: "Give each product a cost, a sell price and an install time. Rigg works out labour from your team's labour rates and shows the margin on every line." },
      { steps: [
        "Select a product and fill in its **Unit price**, **Unit cost** and **Install time** in the right panel.",
        "Owners and admins set labour rates, markup and a minimum margin on the Team page, under **Settings** > **Pricing**.",
        "Open the BOM to see the labour lines and the margin.",
      ] },
      { shot: "team-pricing" },
      { note: "Costs and margins are only shown to your team. They never appear on client links, proposals or exports meant for clients." },
    ],
  },
  {
    slug: "import-a-price-list",
    section: "boms",
    category: "Prices and costs",
    title: "Import a supplier price list",
    summary: "Bring a distributor's CSV or Excel price list into your team library.",
    who: { plans: PAID, access: "Requires an editor seat", on: DESK },
    video: "costs-prices",
    body: [
      { p: "Keep prices current by importing them straight from your suppliers. Every price carries its date, and old ones are flagged." },
      { steps: [
        "Open **Library** from the dashboard and click **Import price list**.",
        "Drop a CSV or Excel file where it says **Drop a CSV or Excel file here**.",
        "Pick the **Header row**, then match each **Column in the file** to a field, such as **Model** and **Sell price**. Click **Review changes**.",
        "Check what's new, what changed and what's skipped, then click **Update library**.",
      ] },
      { shot: "library" },
      { shot: "import-columns" },
      { shot: "import-review" },
    ],
  },
  {
    slug: "currency-and-tax",
    section: "boms",
    category: "Prices and costs",
    title: "Set currency and tax",
    summary: "Quote in your client's currency with your own exchange rates and tax lines.",
    who: { plans: ALL, access: "Team owners and admins set rates. Editors pick them per project.", on: DESK },
    body: [
      { p: "Set your team's currency, exchange rates and tax rates once, on the Team page under **Settings** > **Pricing**." },
      { p: "To choose the currency and taxes for one project, open any BOM in it and click the currency button at the top, such as **EUR · VAT 19%**." },
      { shot: "project-pricing" },
      { p: "BOMs, exports and proposals in that project use its currency, converted at your rates, with the tax lines added to the totals." },
    ],
  },

  // ---------------------------------------------------------------- proposals
  {
    slug: "build-a-proposal",
    section: "proposals",
    category: "Create proposals",
    title: "Build a proposal",
    summary: "Make a proposal from the project's sketches, flowmaps and BOMs, with your cover and pages.",
    who: { plans: "All plans. The Free plan has 3 new proposals a month.", access: EDIT, on: DESK },
    video: "proposal-build",
    body: [
      { p: "A proposal is a document in the project. Its drawings and BOMs stay live, so it's never out of date with the design." },
      { steps: [
        "In the project, click the arrow beside **New Room** and choose **Proposal**.",
        "Tick the rooms, sketches, flowmaps and BOMs to include, and pick the page size and orientation.",
        "Click **Create proposal**.",
        "Rigg builds the pages: a **Cover**, **Contents & Summary**, then the drawings and BOM for each room.",
      ] },
      { shot: "new-proposal" },
      { h2: "Make it yours" },
      { bullets: [
        "Pick a **Cover template** and a cover picture: upload your own or choose one **From gallery**.",
        "Add text pages with **Add a page**. Click any paragraph on a page to edit it.",
        "Drag page thumbnails on the left to reorder them.",
        "Change the paper size and orientation in the document settings.",
      ] },
      { shot: "proposal-cover" },
      { p: "Proposals use your team's logo and, if you've uploaded one, your own typeface." },
      { tip: "To print as a booklet, tick **Print as a booklet** in the document settings. Rigg pads the pages to a multiple of four and prints two to a sheet in the right order." },
    ],
  },
  {
    slug: "send-a-proposal",
    section: "proposals",
    category: "Send and get paid",
    title: "Send a proposal to your client",
    summary: "Share a proposal by link so your client can read it, and sign to accept it.",
    who: { plans: "All plans. Signed acceptance is on the Pro and Team plans.", access: EDIT, on: DESK },
    video: "proposal-send",
    body: [
      { steps: [
        "Open the proposal. In its document settings, under **Acceptance**, set **Valid until** and write your **Terms**.",
        "Click **Share** and choose **Client link…**.",
        "Click **Create link**, then **Copy link**, and send it to your client.",
      ] },
      { shot: "client-link" },
      { p: "Your client opens it on any device without an account. On Pro and Team, they can accept by typing their name and signing. The acceptance is recorded with the date and a copy of exactly what they accepted." },
      { shot: "client-proposal" },
      { p: "If the design changes after acceptance, add a **Change order** page to show the client what's different and what it costs." },
      { tip: "Sent it by mistake? Choose **Withdraw link** in the same dialog and the link stops working." },
      { note: "On the Free plan, client links are read-only." },
    ],
  },
  {
    slug: "invoice-a-proposal",
    section: "proposals",
    category: "Send and get paid",
    title: "Invoice an accepted proposal",
    summary: "Raise deposit, progress and final invoices, and record payments.",
    who: { plans: PAID, access: EDIT, on: DESK },
    video: "invoices",
    body: [
      { steps: [
        "Open an accepted proposal, click **Share** and choose **Billing and invoices…**.",
        "Set the stages, such as a 50% deposit, and click **Raise invoice** on each one as the job goes on.",
        "Send each invoice by its link or as a PDF in your branding.",
        "Open the invoice and click **Record payment** as payments come in.",
      ] },
      { shot: "proposal-share" },
      { shot: "billing-stages" },
      { shot: "invoice" },
      { p: "To write an invoice by hand, open **Invoices** on the dashboard and click **New invoice**." },
      { p: "Invoices are numbered in your own pattern, with no gaps. Paid and void invoices are stamped **PAID** or **VOID**." },
      { p: "Connect Xero or QuickBooks under **Accounting** on the Team page to send invoices and payments to your books." },
    ],
  },

  // ---------------------------------------------------------------- together
  {
    slug: "share-a-project",
    section: "together",
    category: "Share files",
    title: "Share a project",
    summary: "Invite people to a project with view or edit access, or share it by link.",
    who: { plans: ALL, access: "Requires edit access to the project", on: DESK },
    video: "share-collaborate",
    body: [
      { steps: [
        "Open the project and click **Share**.",
        "Enter an email, choose **Can view** or **Can edit**, and click **Invite**.",
        "Under **General access**, choose who else can open it: only people invited, anyone in your team, or anyone with the link.",
        "Click **Copy link** to send it.",
      ] },
      { shot: "share" },
      { p: "People outside your team can be invited too. Projects shared with you from another team appear under **Shared with me** on your dashboard." },
      { note: "Viewers can open everything and comment on flowmaps, but can't change anything." },
    ],
  },
  {
    slug: "edit-together",
    section: "together",
    category: "Work together live",
    title: "Edit files together",
    summary: "Work on the same flowmap or sketch at the same time as your teammates.",
    who: { plans: ALL, access: EDIT, on: DESK },
    video: "share-collaborate",
    body: [
      { p: "Everyone in a file sees each other's cursors and selections as they work. Changes appear for everyone straight away." },
      { shot: "edit-together" },
      { bullets: [
        "Click a teammate's picture at the top of the file to follow their view.",
        "Press `/` to chat with everyone on the map, right at your cursor.",
      ] },
    ],
  },
  {
    slug: "comments-and-mentions",
    section: "together",
    category: "Work together live",
    title: "Add comments and @mentions",
    summary: "Pin comments to the drawing, mention teammates, and resolve threads.",
    who: { plans: ALL, access: "Anyone who can view the file", on: DESK },
    body: [
      { steps: [
        "Press `C`, or pick the comment tool, and click the spot on the drawing.",
        "Type your comment. Type `@` and a name to mention a teammate.",
        "Press `Enter` to post it.",
      ] },
      { shot: "comment" },
      { p: "Reply in the thread, and resolve it when it's done. People you mention get a notification." },
    ],
  },
  {
    slug: "notifications",
    section: "together",
    category: "Notifications",
    title: "Manage notifications",
    summary: "See mentions, replies, invites and requests, and choose how you're told.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { p: "The bell on the dashboard opens your inbox: mentions, replies, invites and seat requests." },
      { shot: "inbox" },
      { p: "Choose what reaches you on your desktop, on your phone and by email in **Settings** > **Notifications**. For file comments, pick all comments, only mentions and replies, or none." },
      { shot: "settings-notifications" },
    ],
  },

  // ---------------------------------------------------------------- account
  {
    slug: "account-settings",
    section: "account",
    category: "Your account",
    title: "Change your account settings",
    summary: "Change your name, picture, theme and password, and sign out of other devices.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { p: "Open the account menu on the dashboard and choose **Settings**." },
      { shot: "account-menu" },
      { bullets: [
        "**Account**: your picture, name, email, role and theme (light, dark or system), and your team's own fonts.",
        "**Notifications**: desktop, phone and email alerts.",
        "**Security**: your password and the devices you're signed in on.",
      ] },
      { shot: "settings-account" },
      { tip: "You can also switch between light and dark with **Appearance** in the account menu." },
    ],
  },
  {
    slug: "recently-deleted",
    section: "account",
    category: "Manage files",
    title: "Restore deleted files",
    summary: "Bring back a deleted project, room or file within 30 days.",
    who: { plans: ALL, access: EDIT, on: [...DESK, ...PHONE] },
    body: [
      { p: "Deleted projects, rooms and files go to **Recently Deleted**, where they're kept for 30 days." },
      { steps: [
        "On the dashboard, open **Recently Deleted**. On your phone, it's on the **Account** tab.",
        "Find the item and choose **Restore**.",
      ] },
      { shot: "trash" },
      { note: "A deleted project takes its rooms, flowmaps and proposals with it, and restoring it brings them all back." },
    ],
  },
  {
    slug: "delete-your-account",
    section: "account",
    category: "Your account",
    title: "Delete your account",
    summary: "Permanently delete your Rigg account from the web or the phone app.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { steps: [
        "On the web, open **Settings** > **Account** and choose **Delete account…**. On your phone, it's on the **Account** tab.",
        "Type `DELETE` to confirm.",
      ] },
      { p: "If you own projects in a team, hand them over to someone else first. [See what gets deleted](/delete-account)." },
    ],
  },

  // ---------------------------------------------------------------- admin
  {
    slug: "invite-your-team",
    section: "teams",
    category: "People",
    title: "Invite your team",
    summary: "Add people to your team and choose what they can do.",
    who: { plans: ALL, access: ADMIN, on: DESK },
    video: "team-seats",
    body: [
      { steps: [
        "Open the account menu and choose **Team and invites**.",
        "Open **People** and find **Invite a teammate**.",
        "Pick a role and a seat. The email is optional, to remind you who the link is for.",
        "Click **Create invite link**, and send it to them however you like.",
      ] },
      { shot: "invite" },
      { p: "Each link works once and expires after 14 days. Once your teammate signs up, they skip the setup questions and land in your team." },
      { h2: "Roles" },
      { bullets: [
        "**Owner** and **Admin**: everything, including people, seats, billing and the team's settings. They always have an editor seat.",
        "**Member**: works in projects with the access their seat gives them.",
      ] },
      { shot: "members" },
    ],
  },
  {
    slug: "seats",
    section: "billing",
    category: "Seats",
    title: "Manage editor and viewer seats",
    summary: "How paid editor seats and free viewer seats work, and how to handle seat requests.",
    who: { plans: ALL, access: ADMIN, on: DESK },
    video: "team-seats",
    body: [
      { p: "You pay only for editor seats. Viewer seats are free." },
      { bullets: [
        "**Editor seat** (paid): can create projects and edit the files their seat type allows.",
        "**Viewer seat** (free): can open and comment, but not change anything.",
      ] },
      { p: "Four seat types cover most teams: **Design** edits everything, **Finance** edits BOMs and proposals, **Survey** edits sketches, and **Viewer** opens and comments." },
      { p: "Seat types decide which kinds of file a person can edit, view or not see at all: sketches, flowmaps, BOMs and proposals. Any edit right needs an editor seat." },
      { h2: "Seat requests" },
      { p: "When a viewer asks for an editor seat, owners and admins see the request on the Team page and in their inbox. Choose **Give editor seat** or decline it." },
      { shot: "seats" },
      { note: "Each plan has a limit on editor seats. When you reach it, upgrade or move someone to a viewer seat." },
    ],
  },
  {
    slug: "change-your-plan",
    section: "billing",
    category: "Plans and payment",
    title: "Change your plan",
    summary: "Upgrade, switch between monthly and yearly, or manage payment details.",
    who: { plans: ALL, access: ADMIN, on: DESK },
    body: [
      { steps: [
        "Open the account menu and choose **Plan and billing**.",
        "Click **Upgrade** or **Switch plan**, and choose **Monthly** or **Yearly**.",
        "Pay on the secure checkout page. Your plan updates in a minute or two.",
      ] },
      { p: "To change your card, download invoices or cancel, click **Manage billing**." },
      { p: "Seats follow your team: adding an editor adds a seat to your bill, prorated for the rest of the period. [Read the refund policy](/refunds)." },
    ],
  },
  {
    slug: "team-admin",
    section: "teams",
    category: "Manage the team",
    title: "Manage your team",
    summary: "See every team project, hand over work, read the activity log, and set security.",
    who: { plans: ALL, access: ADMIN, on: DESK },
    body: [
      { p: "The Team page is where owners and admins look after the whole team. Open the account menu and choose **Team and invites**." },
      { shot: "team-overview" },
      { bullets: [
        "**Overview**: what needs you, such as seat requests, and the state of every project.",
        "**Project tracker**: where each job is, from survey to invoiced.",
        "**People**: everyone in the team, their seat, their projects and when they were last active.",
        "**Projects**: every team project, including ones you weren't invited to. When someone leaves, hand their projects to another owner.",
        "**Reports**: export people and projects as CSV or Excel.",
        "**Security**: allowed email domains, and a switch to turn off link sharing for the whole team.",
        "**Activity log**: who did what, and when.",
      ] },
    ],
  },
  {
    slug: "api-and-webhooks",
    section: "teams",
    category: "Integrations",
    title: "Connect other tools with the API",
    summary: "Read your projects from other tools, and get told when things change.",
    who: { plans: ALL, access: ADMIN, on: DESK },
    body: [
      { p: "Create a team API key under **API and webhooks** on the Team page. Use it to read projects, sketches, flowmaps and BOMs, and add webhooks so your CRM or other tools hear when a sketch version is kept or a flowmap is approved." },
      { shot: "api" },
      { p: "The full reference is on the [API and webhooks](/developers) page." },
    ],
  },
  // ---------------------------------------------------------------- tours (Figma's "Tour the interface")
  {
    slug: "explore-the-sketch-editor",
    section: "sketches",
    category: "Tour the interface",
    title: "Explore the sketch editor",
    summary: "Find your way around a sketch in RiggStudio: the toolbar, the canvas and the side panels.",
    who: { plans: ALL, access: VIEW, on: DESK },
    video: "sketch-web",
    body: [
      { p: "A sketch is a room drawn to scale. It's the same sketch the surveyor drew in Rigg Survey, opened on a bigger screen." },
      { shot: "sketch" },
      { h2: "Across the top" },
      { p: "The file name sits at the top left. Click it for the file menu: **Rename**, **Show Version History**, **Export**, **Duplicate**, **Move to Project…** and **Delete**. On the right are the people in the file and **Share**." },
      { h2: "The toolbar" },
      { p: "Tools for selecting (`V`), panning (`H`), drawing shapes, and placing doors, windows, text and notes. Turn on **Coverage** (`C`) to see what speakers and cameras reach." },
      { shot: "sketch-toolbar" },
      { h2: "The canvas" },
      { p: "Scroll to pan, and pinch or press `+` and `-` to zoom. Press `Shift` `1` to fit everything on screen. The scale bar shows real distances at the current zoom." },
      { h2: "The right panel" },
      { p: "Select something to see its properties: its **Type**, measured lengths, mount and height. With nothing selected, the panel shows the sketch's units and floor plan settings." },
      { tip: "Press `?` at any time to see every keyboard shortcut." },
    ],
  },
  {
    slug: "explore-the-flowmap-editor",
    section: "flowmaps",
    category: "Tour the interface",
    title: "Explore the flowmap editor",
    summary: "Find your way around a flowmap: layers, the toolbar, the canvas and the right panel tabs.",
    who: { plans: ALL, access: VIEW, on: DESK },
    video: "new-flowmap",
    body: [
      { p: "A flowmap is a room's signal flow design: its areas, devices, ports, cables and racks." },
      { shot: "flowmap" },
      { h2: "Across the top" },
      { p: "Click the file name for the file menu: **Rename**, **View**, **Show Version History**, **Create BOM from this flowmap**, **Export**, **Send for Client Approval…** and more. On the right are the people in the file and **Share**." },
      { shot: "map-file-menu" },
      { h2: "Layers" },
      { p: "The left panel lists every area, device, rack and cable. Click one to select it on the map, or double-click to rename it." },
      { shot: "map-layers" },
      { h2: "The toolbar" },
      { p: "At the bottom of the map: **Select** (`V`), **Pan** (`H`), **Comment** (`C`), the technical objects you add most, **Area** (`A`) and **Rack** (`R`)." },
      { shot: "map-toolbar" },
      { h2: "The right panel" },
      { bullets: [
        "With something selected: its **Properties**, such as a device's brand, model, ports and price.",
        "With nothing selected: **Overview** for room totals, **Checks** for problems in the design, and **Sketch** for the survey the flowmap was made from.",
      ] },
      { h2: "Help and shortcuts" },
      { p: "Click **?** at the bottom right for keyboard shortcuts, the help centre and support. Press `Mod` `\\` to hide the panels and see more of the map." },
    ],
  },
  {
    slug: "explore-boms",
    section: "boms",
    category: "Tour the interface",
    title: "Explore BOMs",
    summary: "How a BOM is laid out, grouped and totalled, and the two kinds of BOM.",
    who: { plans: ALL, access: VIEW, on: DESK },
    video: "bom-linked",
    body: [
      { p: "A BOM lists everything a design needs, with quantities, prices and totals." },
      { shot: "bom" },
      { h2: "Two kinds of BOM" },
      { bullets: [
        "**Linked**: made from a flowmap. Its product lines are counted from the map and change when the map changes. [Create a BOM from a flowmap](/help/create-a-bom-from-a-flowmap).",
        "**Independent**: its own file, edited like a spreadsheet. [Use an independent BOM](/help/independent-boms).",
      ] },
      { h2: "Grouping" },
      { p: "Group a BOM by area, to see what goes where, or by product, to see each product once wherever it's used. Extra lines, such as shipping, labour and services, sit under **Other items**." },
      { h2: "Totals" },
      { p: "The bottom of the BOM shows the subtotal, your taxes and the total, in the project's currency. On Pro and Team, your team also sees cost and margin." },
    ],
  },
  {
    slug: "explore-the-proposal-editor",
    section: "proposals",
    category: "Tour the interface",
    title: "Explore the proposal editor",
    summary: "Find your way around a proposal: page thumbnails, the page preview and the inspector.",
    who: { plans: ALL, access: VIEW, on: DESK },
    video: "proposal-build",
    body: [
      { p: "A proposal is a document made of pages, like a deck you print. It pulls in sketches, flowmaps and BOMs, and keeps them up to date." },
      { shot: "proposal" },
      { h2: "Page thumbnails" },
      { p: "The left panel shows every page. Drag a thumbnail to move the page. Use **Add a page** to add a text page, a blank page, a drawing, a BOM or an acceptance page." },
      { shot: "proposal-pages" },
      { h2: "The page preview" },
      { p: "The middle shows the page as it will print. Click a paragraph to edit it in place." },
      { h2: "The inspector" },
      { p: "The right panel shows the selected page's settings, such as the cover layout or which flowmap a drawing page shows. Go **Back to document settings** for the paper size, orientation, booklet printing, and how long the offer is valid." },
      { shot: "proposal-doc" },
    ],
  },

  // ---------------------------------------------------------------- help
  {
    slug: "common-questions",
    section: "help",
    category: "Common questions",
    title: "Common questions",
    summary: "Quick answers about accounts, plans, data and the apps.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { h2: "Do I need a card to try Rigg?" },
      { p: "No. New teams get 14 days of Pro with no card. When it ends, you move to the Free plan and keep everything. [Plans and the free trial](/help/plans-and-the-free-trial)." },
      { h2: "Who do I pay for?" },
      { p: "Only editors. Viewers and clients are free. [Manage editor and viewer seats](/help/seats)." },
      { h2: "Does Rigg Survey work without signal?" },
      { p: "Yes. Everything saves on the phone and syncs when you're back online. [Work offline and sync](/help/work-offline-and-sync)." },
      { h2: "Can my client see my costs?" },
      { p: "No. Costs and margins are only shown to your team, never on client links or proposals." },
      { h2: "Does Rigg come with a product catalog?" },
      { p: "No. You add the products you use, with your own brands, models, ports and prices, and your team reuses them from its library. On Pro and Team you can [import supplier price lists](/help/import-a-price-list)." },
      { h2: "What happens to my files if I stop paying?" },
      { p: "Nothing is deleted. Your team moves to the Free plan and can still open everything." },
      { h2: "Can I use Rigg on a Mac?" },
      { p: "Yes, in any modern browser or with the [Mac app](/download)." },
    ],
  },
  {
    slug: "contact-support",
    section: "help",
    category: "Work with support",
    title: "Contact support",
    summary: "How to reach us, and what to send so we can help quickly.",
    who: { plans: ALL, access: "Everyone", on: [...DESK, ...PHONE] },
    body: [
      { p: "Email [hey@rigg.design](mailto:hey@rigg.design). We read every message." },
      { p: "In a flowmap, you can also click **?** at the bottom right and choose **Contact support**. Your email opens with the page you were on filled in." },
      { h2: "What to include" },
      { bullets: [
        "What you were trying to do, and what happened instead.",
        "The link to the project or file.",
        "A screenshot or a short screen recording, if you can.",
        "For Rigg Survey: your phone model.",
      ] },
    ],
  },
];
