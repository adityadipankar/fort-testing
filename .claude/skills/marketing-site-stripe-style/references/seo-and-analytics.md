# Search, AI answers and analytics

## Every page, held by a test

- a unique title (90 characters at most) and a description (50 at least)
- one `h1`, and a canonical address
- valid structured data: `Organization` and `WebSite`, plus `FAQPage` and breadcrumbs
  where the page really has them
- links only to pages that exist, and pictures that exist
- a place in the sitemap, with the date the **content** last changed
- none of the banned words

The app, previews and staging send `noindex`.

## Pages people search for

One page for each kind of customer or job. Open with a short direct answer, use the
questions people ask as headings, and answer in the first sentence under each. AI
answers quote the same pages. Say in `robots.txt` which AI crawlers may read the site,
and publish `llms.txt` with the facts. A small free tool, such as a calculator the trade
needs, earns more links than an article.

After launch: add the site to Google Search Console and Bing Webmaster Tools, submit the
sitemap, and look at real queries after a month.

## Analytics

- Where opt-in is needed (the EEA, UK and Switzerland), **nothing** loads before a yes.
  Time zone is a workable hint for where someone is, without looking up their address.
- Respect Global Privacy Control everywhere.
- Turn off advertising features unless you advertise.
- Run only on the live hosts, never on previews or a developer's computer.
- Take ids, tokens and emails out of page addresses and event values.
- Keep recordings away from pages with customers' names, and mask the rest.
- Name events by what the person did: `project_created`. Fire them where the API call
  succeeds, not on the click.
- Mark conversions only after the event has shown up once.
- One consent for the site and the app, on the parent domain.
- Test all of it with consent given, refused, and not yet answered.
