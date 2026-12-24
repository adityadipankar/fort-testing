import { type Mark, PHONE } from "./phone";

/**
 * The help centre's shots of the real UI. Desktop shots are frameless and show
 * the part an article is about; phone shots are whole screens. Each file is public/help-shots/<id>.webp, saved at two or
 * more times the size below, so it stays sharp.
 * A test fails if a file is missing or changes shape.
 *
 * To retake one, replace its file and update width and height here if they
 * changed. Shots use a made-up team (Northline AV) and its made-up client,
 * never a customer's work.
 */

export type Shot = {
  /** What it shows, for people who can't see it. */
  alt: string;
  /** Size on the page, in CSS pixels: as large as in the app, or a little smaller for phone screens. */
  width: number;
  height: number;
  /** A phone screen: always the whole screen, in the site's phone outline. Its size is the outline's screen. */
  phone?: true;
  /** One small control to ring on that screen, in percent of it. */
  mark?: Mark;
};

export const SHOTS = {
  "signup": { alt: "The sign-up form, with Google, Apple, and email and password.", width: 416, height: 582 },
  "new-project": { alt: "The New project dialog, with project name, client and site.", width: 480, height: 308 },
  "add-room": { alt: "The New room dialog, asking for the room's name.", width: 360, height: 156 },
  "new-menu": { alt: "The menu beside New Room: Room, Sketch, Flowmap, BOM, Proposal, Invoice and From Template.", width: 296, height: 289 },
  "room-row": { alt: "One room in a project: its sketch, and two flowmaps for the options.", width: 1010, height: 371 },
  "home": { alt: "The RiggStudio dashboard, with recent files and the navigation on the left.", width: 1100, height: 560 },
  "room-menu": { alt: "The room options menu, with Room type and Save as Template.", width: 240, height: 188 },
  "save-template": { alt: "The Save as template dialog, asking for a template name.", width: 360, height: 200 },
  "template-strip": { alt: "The strip of starter flowmap templates: meeting room, auditorium, town hall and classroom.", width: 1132, height: 245 },
  "sketch": { alt: "A conference room sketch in RiggStudio, with camera and speaker coverage shown.", width: 1280, height: 800 },
  "sketch-toolbar": { alt: "The sketch toolbar: select, pan, shapes, objects, doors and windows, text, floor plan and coverage.", width: 529, height: 82 },
  "sketch-shape": { alt: "A sketch with one area selected: a length on each side, and its type and name on the right.", width: 1100, height: 760 },
  "sketch-units": { alt: "The right panel of a sketch, with its units set to millimeters.", width: 300, height: 566 },
  "sketch-coverage": { alt: "A camera's coverage shaded across the floor of a sketch.", width: 1100, height: 760 },
  "sketch-file-menu": { alt: "The sketch's file menu, with Show Version History and Export.", width: 240, height: 296 },
  "new-flowmap": { alt: "The New flowmap dialog: a name, Blank from the room's sketch, and starter templates.", width: 880, height: 470 },
  "flowmap": { alt: "A flowmap in RiggStudio: layers on the left, devices and cables on the canvas, totals on the right.", width: 1440, height: 818 },
  "map-cards": { alt: "A whole flowmap: devices in their areas, joined by cables from port to port, and the rack.", width: 1200, height: 780 },
  "map-toolbar": { alt: "The flowmap toolbar in two rows: select, pan, comment and tidy cables, then objects and outlets, then area and rack.", width: 344, height: 82 },
  "map-layers": { alt: "The Layers panel, listing areas, their devices and the equipment racks.", width: 300, height: 700 },
  "map-device": { alt: "A device's properties: its name, type and mounting, the product on each budget tier, and its connections.", width: 299, height: 833 },
  "map-cable": { alt: "A cable's properties: both ends, its cable ID, cable type, length, route and label, with room for a note.", width: 299, height: 461 },
  "map-checks": { alt: "The Checks tab, listing four warnings about connections, cables and products.", width: 300, height: 430 },
  "made-from": { alt: "The Sketch tab on a flowmap, showing the survey it was made from and its version.", width: 420, height: 760 },
  "map-file-menu": { alt: "The flowmap's file menu, with Save to Version History, Create BOM from this flowmap, Export and Send for Client Approval.", width: 240, height: 445 },
  "map-versions": { alt: "Version history beside a flowmap: named versions in a list, and the picked one on the canvas with Save as copy and Restore.", width: 1000, height: 527 },
  "map-export-menu": { alt: "The Export menu for a flowmap, from PNG to AutoCAD and Excel.", width: 238, height: 318 },
  "rack": { alt: "An 18U rack on a flowmap, with its devices in their units and the space left.", width: 208, height: 539 },
  "totals": { alt: "Room totals: rack space, power, heat, weight and PoE.", width: 298, height: 269 },
  "view-menu": { alt: "The View menu: Cable schedule, show, hint or hide cables, and Cable IDs.", width: 240, height: 157 },
  "cables": { alt: "The cable schedule, listing each cable's ID, both ends, signal, cable and length.", width: 1200, height: 620 },
  "cable-labels": { alt: "The Print cable labels panel, with the label sheet and both ends chosen.", width: 300, height: 322 },
  "approval": { alt: "The Client approval dialog, with a link waiting for the client.", width: 540, height: 322 },
  "client-review": { alt: "What the client sees: the flowmap, with Request changes and Approve beside it.", width: 1280, height: 800 },
  "comment": { alt: "A comment thread pinned to a flowmap, with a reply box.", width: 1200, height: 760 },
  "edit-together": { alt: "A shared flowmap, with a teammate's cursor and name on the device they've selected.", width: 1200, height: 800 },
  "bom": { alt: "A BOM grouped by area, with quantities, costs, prices, margins and a grand total.", width: 1280, height: 800 },
  "bom-extras": { alt: "The end of a BOM: labor, delivery and commissioning lines, then tax, total, cost and margin.", width: 1280, height: 378 },
  "project-pricing": { alt: "The Currency and tax dialog for a project.", width: 540, height: 209 },
  "sheet": { alt: "An independent BOM with editable rows, and Link back to flowmap at the top.", width: 1280, height: 640 },
  "relink": { alt: "The differences between a BOM and its flowmap, each with a choice of what to do.", width: 1200, height: 381 },
  "library": { alt: "The team catalog as a spreadsheet, grouped by type, with each item's tier and price.", width: 1702, height: 680 },
  "import-columns": { alt: "The Columns step, matching each column in the file to a field.", width: 720, height: 633 },
  "import-review": { alt: "The Review step, listing price changes and new items before the catalog is updated.", width: 720, height: 392 },
  "team-pricing": { alt: "The team's pricing settings: currency, exchange rates, tax, markup, minimum margin, labor rates, budget tiers and when prices count as old.", width: 792, height: 744 },
  "new-proposal": { alt: "The New proposal dialog, with rooms, sketches, flowmaps and BOMs to tick.", width: 540, height: 792 },
  "proposal": { alt: "A proposal open in RiggStudio: pages on the left, the document in the middle, settings on the right.", width: 1440, height: 900 },
  "proposal-pages": { alt: "Page thumbnails in a proposal, with a plus button to add a page.", width: 262, height: 890 },
  "proposal-doc": { alt: "A proposal's document settings: print as a booklet, valid until and terms.", width: 420, height: 653 },
  "proposal-cover": { alt: "The cover settings: title, template, and a cover image from the gallery.", width: 420, height: 916 },
  "proposal-share": { alt: "The Share menu on a proposal, with the client link, and billing and invoices.", width: 600, height: 166 },
  "client-link": { alt: "The Client link dialog, with Copy link and Withdraw link.", width: 540, height: 230 },
  "client-proposal": { alt: "What the client sees: the proposal, with a form to sign and accept it.", width: 1280, height: 860 },
  "billing-stages": { alt: "The Billing dialog, with deposit, progress and final stages and a Raise invoice button on each.", width: 540, height: 316 },
  "invoice": { alt: "An invoice with its client link and a form to record a payment.", width: 1280, height: 800 },
  "scale-set": { alt: "The Set scale panel, with a wall picked out on the plan and its real distance typed in.", width: 1200, height: 800 },
  "floor-plan": { alt: "An architect's floor plan placed in a sketch, with the steps to set its scale.", width: 1440, height: 900 },
  "share": { alt: "The Share dialog, with people, their access and general access.", width: 540, height: 393 },
  "inbox": { alt: "The notifications inbox, with an accepted proposal and a seat request.", width: 400, height: 221 },
  "settings-account": { alt: "The Account tab of Settings.", width: 720, height: 352 },
  "settings-notifications": { alt: "Phone notification settings, with a choice for file comments.", width: 720, height: 230 },
  "account-menu": { alt: "The account menu, with Appearance, Settings, Team and invites, and Plan and billing.", width: 240, height: 327 },
  "trash": { alt: "Recently Deleted, with a deleted project and a Restore button.", width: 840, height: 220 },
  "invite": { alt: "Invite a teammate, with their email, role, seat and Create invite link.", width: 892, height: 181 },
  "members": { alt: "The team's members, with a seat type and role for each.", width: 892, height: 303 },
  "seats": { alt: "Editor and viewer seats in use, and a request for an editor seat.", width: 892, height: 207 },
  "team-overview": { alt: "The Team page's Overview, with seats, projects and a request waiting.", width: 1280, height: 760 },
  "plan-card": { alt: "The Pro plan during a free trial, with seats, projects and the date the trial ends.", width: 832, height: 161 },
  "api": { alt: "API keys on the Team page, with one key in use.", width: 892, height: 184 },
  "phone-sketches": { alt: "The Sketches tab in Rigg Survey: one sketch to continue, one starred, and the tabs along the bottom.", width: PHONE.w, height: PHONE.h, phone: true },
  "phone-new-sketch": { alt: "New sketch in Rigg Survey, with the project, room, room code and room type.", width: PHONE.w, height: PHONE.h, phone: true },
  "phone-draw": { alt: "A room sketch in Rigg Survey with the Draw sheet open: Rectangle, Polygon, Line and Circle.", width: PHONE.w, height: PHONE.h, phone: true },
  "phone-objects": { alt: "A room sketch in Rigg Survey with the Objects sheet open: technical objects, power outlets, doors and windows, and notes.", width: PHONE.w, height: PHONE.h, phone: true },
  "phone-length": { alt: "A room sketch in Rigg Survey with the floor selected. Each side shows its length, and one is ringed.", width: PHONE.w, height: PHONE.h, phone: true, mark: { x: 43, y: 52.4, w: 14, h: 4 } },
  "phone-object": { alt: "A display's details in Rigg Survey, with its label, type, mount, height and notes.", width: PHONE.w, height: PHONE.h, phone: true },
  "phone-sync": { alt: "The Account tab in Rigg Survey. Synced, beside the title, is ringed.", width: PHONE.w, height: PHONE.h, phone: true, mark: { x: 77, y: 2.6, w: 20, h: 4 } },
} as const satisfies Record<string, Shot>;

export type ShotId = keyof typeof SHOTS;
