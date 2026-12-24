import type { TourId } from "@signal/core";
import type { ArtId } from "./art";

/**
 * The guided tours' words, and what each step points at.
 *
 * A step finds its place by `data-tour` names on the page, not by classes or
 * position, so a toolbar or header can move without breaking it: carry the
 * attribute along with the control. A step whose control isn't on the page
 * (a view-only file, a tab that isn't open) is left out.
 *
 * Voice: the result first, then how, in one or two short sentences. Name the
 * UI as it reads on screen. When a control changes, check its step, as with
 * the help centre's articles.
 */
/** "inside" is for a whole canvas, so the popup doesn't cover the panels around it. */
export type Side = "top" | "right" | "bottom" | "left" | "inside";
export interface TourStep {
  title: string;
  body: string;
  art: ArtId;
  /** `data-tour` names; the first one on screen is used. */
  target: string[];
  side: Side;
  /** Only for people who can change this file. */
  edit?: boolean;
  /** Scroll the page to it (never on a canvas, which pans instead). Set it on every step of a page that scrolls, as an earlier step may have scrolled past it. */
  scroll?: boolean;
}

export const TOURS: Record<TourId, TourStep[]> = {
  dashboard: [
    {
      title: "Keep the whole job in one project",
      body: "Its rooms, sketches, flowmaps, BOMs and proposals stay together. Click New project under Projects to start one.",
      art: "newProject",
      target: ["new-project", "nav-projects"],
      side: "right",
      edit: true,
    },
    {
      title: "Start from a finished design",
      body: "Pick a template for a common room, then change what's different on your job.",
      art: "template",
      target: ["nav-templates"],
      side: "right",
      edit: true,
    },
    {
      title: "Enter a product once",
      body: "Save it to your team's catalog with its ports and price, and use it in every project.",
      art: "library",
      target: ["nav-library"],
      side: "right",
    },
  ],
  project: [
    {
      title: "See each room from survey to BOM",
      body: "A room holds its sketch, the flowmaps made from it, and their BOMs. Double-click one to open it.",
      art: "roomFiles",
      target: ["room-files"],
      side: "bottom",
      scroll: true,
    },
    {
      title: "Add what the job needs next",
      body: "New Room starts a room. The arrow beside it adds a sketch, flowmap, BOM, proposal, drawing package or invoice.",
      art: "addMenu",
      target: ["project-new"],
      side: "bottom",
      edit: true,
    },
    {
      title: "Go from design to invoice",
      body: "Proposals take their pages from the project's rooms. Once your client accepts, bill it under Invoices.",
      art: "proposalInvoice",
      target: ["project-tabs"],
      side: "bottom",
      scroll: true,
    },
  ],
  sketch: [
    {
      title: "Draw the room to scale",
      body: "Pick a shape and drag on the canvas. Type a number while you draw to set the exact length.",
      art: "drawArea",
      target: ["sketch-draw"],
      side: "top",
      edit: true,
    },
    {
      title: "Mark what goes where",
      body: "Pick a wall, ceiling or floor object, then click inside an area to place it.",
      art: "placeObject",
      target: ["sketch-objects"],
      side: "top",
      edit: true,
    },
    {
      title: "Draw over the client's floor plan",
      body: "Import an image or PDF, click both ends of a length you know, and the plan is to scale.",
      art: "floorPlan",
      target: ["sketch-plan"],
      side: "top",
      edit: true,
    },
    {
      title: "Get the details right",
      body: "Select anything on the sketch, and its name, size and notes show here.",
      art: "sketchPanel",
      target: ["sketch-panel"],
      side: "left",
    },
  ],
  flowmap: [
    {
      title: "Put the room's devices on the map",
      body: "Add an area, then drop in wall, ceiling and floor devices. Racks are here too.",
      art: "addDevices",
      target: ["flowmap-add"],
      side: "top",
      edit: true,
    },
    {
      title: "Connect port to port",
      body: "Drag from a port on one device to a port on another. The cable finds its own route.",
      art: "connectPorts",
      target: ["flowmap-device", "flowmap-canvas"],
      side: "right",
      edit: true,
    },
    {
      title: "Catch mistakes before the install",
      body: "Checks lists wrong signals, missing power and ports used twice. Click one to go to it on the map.",
      art: "checks",
      target: ["flowmap-checks"],
      side: "left",
    },
    {
      title: "Turn the map into a BOM",
      body: "Open the menu beside the name to create a BOM, export drawings, or send the map for client approval.",
      art: "fileMenu",
      target: ["file-menu"],
      side: "bottom",
    },
  ],
  // A BOM is linked to a flowmap or stands on its own: each has only its own steps on the page.
  bom: [
    {
      title: "Let the flowmap do the counting",
      body: "Every device and cable on the map is a line here. Change the map, and the BOM follows.",
      art: "counted",
      target: ["bom-linked"],
      side: "bottom",
    },
    {
      title: "Add what isn't on the map",
      body: "Type shipping, labor and services under Other items. They count towards the total.",
      art: "extraLine",
      target: ["bom-extras"],
      side: "top",
      scroll: true,
      edit: true,
    },
    {
      title: "Work as you do in a spreadsheet",
      body: "Type in any cell, or paste rows straight from Excel or Google Sheets.",
      art: "pasteRows",
      target: ["bom-sheet"],
      side: "bottom",
      edit: true,
    },
    {
      title: "Send it to purchasing",
      body: "Download the BOM as an Excel workbook or a CSV file, ready to order from.",
      art: "exportBom",
      target: ["bom-export"],
      side: "bottom",
      scroll: true,
    },
  ],
  proposal: [
    {
      title: "Put the pages in your order",
      body: "Drag a page to move it. The plus adds a sketch, flowmap, BOM or a page of your own.",
      art: "movePages",
      target: ["proposal-pages"],
      side: "right",
      edit: true,
    },
    {
      title: "Click a page to change it",
      body: "Its settings open on the right, with room for a note. Drawings and prices stay up to date with the project.",
      art: "pageNote",
      target: ["proposal-stage"],
      side: "inside",
      edit: true,
    },
    {
      title: "Set the look of every page",
      body: "Choose the paper size, and what goes in the header and footer, once for the whole proposal.",
      art: "pageLook",
      target: ["proposal-settings"],
      side: "left",
      edit: true,
    },
    {
      title: "Get it signed online",
      body: "Under Share, Client link lets your client read the proposal and accept it. They don't need an account.",
      art: "clientLink",
      target: ["proposal-share"],
      side: "bottom",
    },
  ],
  invoice: [
    {
      title: "Skip the retyping",
      body: "Choose From flowmap or From BOM to fill the lines at your client's prices. You can still change any of them.",
      art: "fillLines",
      target: ["invoice-source"],
      side: "left",
      edit: true,
    },
    {
      title: "Say who it's for",
      body: "Fill in the client, dates and taxes here. The page beside it shows what your client will see.",
      art: "billTo",
      target: ["invoice-details"],
      side: "left",
      edit: true,
    },
    {
      title: "Send it and get paid",
      body: "Email the invoice, or mark it as sent and copy its link. Then record payments as they come in.",
      art: "sendInvoice",
      target: ["invoice-send"],
      side: "bottom",
      edit: true,
    },
  ],
};
