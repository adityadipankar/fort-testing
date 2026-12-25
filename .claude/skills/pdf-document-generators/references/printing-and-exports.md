# Printing and exports

## Printing HTML to PDF

- Set the page size and zero margins with `@page`, and draw the margins inside your own page box.
- Turn on exact colors (`print-color-adjust: exact`), or backgrounds disappear.
- Make a page box a hair shorter than the paper if blank pages appear between pages.
- Chrome, Safari and phones differ in shadows, gradients with transparency and blend modes. Use
  flat colors, or test each.
- iOS prints web pages at a different scale: in our measurements 1 CSS px came out as 0.8 pt, which
  left an empty strip beside each page. Lay out iOS pages in pixels to match, and check each new
  iOS version.
- Shrink photos before putting them in, or a phone runs out of memory.
- Give the file a name a client can recognize: project, document, revision.

## Images

- Limit PNG exports (here 8000 px on a side and 16 megapixels). Browsers fail silently above their
  own limit.
- An SVG that leaves the app carries its fonts and pictures inside it.
- Clean uploaded SVGs before drawing them into a document.

## DXF

A small writer for the R12 format needs no library, and nearly every CAD program reads it.

- CAD's y axis points up. Flip y in the writer, once.
- Set `$INSUNITS` (4 is millimeters), and draw in real sizes.
- R12 text is plain ASCII. Write other characters as `\U+XXXX`.
- Layer names: capitals, digits, `-` and `_`, up to 31 characters. One layer for each kind of thing.
- Line endings are CRLF.
- Check files with `ezdxf` (its audit), then open one in a real CAD program.

Draw through a small "pen" interface (line, polyline, circle, text). The same drawing code can then
write DXF and Visio.

## CSV and Excel

- One table shape, `{ name, header, rows }`, for both.
- Quote properly, use CRLF, and start with a byte-order mark so that Excel reads accents.
- **Cells that start with `=`, `+`, `-` or `@` can run as formulas.** Put an apostrophe before them,
  except for real numbers.
- Write numbers as numbers in Excel, and freeze the header row.
- For accounting imports, use that program's exact headings and a date that can't be misread, such as
  `21 Dec 2026`. Test with a real import: programs differ in how they read encoding and tax names.

## Reading files in

- Set limits on rows, columns and bytes before parsing.
- Work out the delimiter, since European Excel writes semicolons.
- With pdf.js, turning pages into SVG needs `fontExtraProperties: true`, or letters go missing after
  the page has been shown once.
- Do heavy parsing in a worker, and show progress.
