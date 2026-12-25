# Proposals, invoices and acceptance

## Proposals

- Store the document as ordered **blocks** with validated settings: cover, contents, text,
  drawing, price table, terms, acceptance. Not as HTML.
- Paper size and orientation belong to the document. Offer A5, A4, A3, Letter, Legal and Tabloid,
  and start from the user's region.
- Show page thumbnails that can be reordered.
- Rich text is stored as an editor's JSON and turned into HTML through a list of allowed
  elements. Never print HTML that a person pasted.
- Text that is too long flows onto a next page. Estimate its height with the same rules in the
  editor and in the PDF.
- Drawings and prices are **live** in a draft, and refresh when their source changes.
- When options are offered for the same thing, only the chosen one counts in the total. Show
  which.
- Booklets: pad to a multiple of four pages, and print them in saddle-stitch order.

## Accepting

- A private link, with an expiry and no account needed.
- Record the typed name, signature, time, address it came from, and a hash of the exact
  document. Keep the frozen copy.
- After expiry, answer 410 with a kind page that says whom to contact.
- Approval freezes what was approved. A later change is a **change order**: the difference between
  two priced snapshots, with its own approval.

## Invoices

- Give the number when it is **sent**, not when it is made, so that drafts leave no gaps.
- A sent invoice is never edited or deleted. Void it, and send a new one.
- "Overdue" is worked out from the due date, never stored.
- Money in whole minor units. Round each line first, then add, in one shared function.
- Keep the currency, exchange rate, tax names and rates with the invoice.
- Company details are copied in at sending, so that a later move doesn't change old invoices.
- Rules on numbering and contents differ by country. Ask the owner's accountant.
