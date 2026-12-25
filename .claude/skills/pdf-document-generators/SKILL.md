---
name: pdf-document-generators
description: Generate professional PDFs and drawing files from app data, such as proposals, invoices, reports and drawing packages with title blocks. Use for paper sizes, page layout, scaled SVG drawings, legends, issuing and freezing documents, and DXF, Visio, CSV or Excel exports.
---

# Documents and drawings

A document leaves the product and is judged by people who never see the app. It has to look
right on paper, be right in every number, and never claim more than is known.

## Approach

1. **Pure functions from data to HTML and SVG strings**, in a shared package. Web, phone and
   server draw the same page. The browser or phone prints it to PDF.
2. **One paper stylesheet** for every kind of document, on a print ramp: type in points,
   spacing in millimeters.
3. **Lay out pages yourself.** Put each page in its own box with its real size, so the preview,
   the page numbers and the print agree.
4. **The preview is the document**, not a picture of it. Clicking text on the page edits it.
5. **Totals come from one place.** Page, summary, invoice and export call the same function.
6. Embed the fonts, and wait for fonts and images to load before printing.

## Rules for honest documents

- Never print a dimension, scale or date that is a guess. Draw it dashed or write "Not set".
- "Not to scale" until someone has set the scale.
- An **issued** document is a frozen copy, with its number, date and revision. Later edits make
  the next issue. Drafts say "Draft".
- When the look changes, keep a flag with each issued copy, so old ones still print the way
  they were sent.
- Costs, margins and internal notes are removed from the data before drawing, not hidden with
  CSS.
- Warn about what is missing. Don't block, unless the document would be wrong.

## Details

- Proposals, invoices and acceptance: [references/business-documents.md](references/business-documents.md)
- Drawing packages and scale: [references/drawing-packages.md](references/drawing-packages.md)
- Printing, DXF, CSV and Excel: [references/printing-and-exports.md](references/printing-and-exports.md)

## Check every document

- [ ] Printed to PDF from Chrome, Safari and a phone, not only looked at on screen
- [ ] A4 and US Letter, both orientations
- [ ] No data, one row, and enough rows for four pages
- [ ] Very long names, and accents and symbols
- [ ] Tails of letters (g, y, p) not cut off
- [ ] Page numbers and contents agree
- [ ] A ruler on the printed page agrees with the scale
- [ ] Exports opened in the real program they are meant for

## Worked example

All in `packages/report/src/`: `proposalDoc.ts`, `richText.ts`, `invoice.ts`,
`drawingPackage.ts`, `export.ts`, `floorPlan.ts`, `dims.ts`, `elevation.ts`, `dxf.ts`,
`vsdx.ts`, `sheet.ts`, `invoiceExport.ts`.
