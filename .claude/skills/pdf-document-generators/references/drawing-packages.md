# Drawing packages

## Draw in millimeters of paper

Make the SVG's units equal to millimeters on the sheet (`viewBox="0 0 420 297"` with a width of
`420mm`). Line weights, text heights and scale then mean what they say. A drawing at 1:50 is real
millimeters divided by 50.

- Use the trade's standard scales, metric or imperial by the user's units. Take the largest that
  fits.
- Let the drawing fill the sheet, up to the frame and title block.
- Usual text is 2.4 to 3.5 mm high. Smaller can't be read once printed.
- Outlines about 0.3 mm, thin lines 0.18 mm.

## The sheet

- A frame, and a title block in the same place on every sheet: company and logo, project, room,
  sheet title, number, scale, date, revision, drawn by, status.
- Number sheets by kind, so that adding one doesn't renumber the rest. For example cover 001,
  floor plans 101, ceiling plans 201, elevations 301, schematics 401, details 501, schedules 601.
  Follow the trade's own habit where there is one.
- The cover has the project, an index of sheets, and the history of issues.
- A legend only when there is something to explain. It takes no room before that.
- Tags on the drawing match the tags in the schedules, letter for letter.
- Leave out empty sheets. In the editor, show them as a place to add something.
- Split a drawing that would print too small, for example a sheet for each system.

## Things people drew elsewhere

- **The scale printed on a PDF can't be trusted**, since it may have been resized. Ask for two
  points and the distance between them. CAD files carry units, so there a check is enough.
- Keep the original as vectors where possible, in light gray, with new work on top in black.
- When one room is picked, fade what is around it to gray.
- Let people crop, trace, turn and scale in any order, and never move the drawing while they do.
- Very large vector pages are slow. Above about 12 MB of SVG, use a sharp gray image.

## Dimensions

- Store what each end is attached to, not only its position. It then follows when things move.
- Draw ticks at the ends, thin lines to the points, and text read from the bottom or the right.
- When it is too short for its text, put the text past its end.
- Mark a size that is only typical for its kind.

## Learning a trade's drawings

Before the first version, study several real packages from the field. List every sheet type, who it
is for, and what would go wrong without it. Then build the ones your data can already fill.
