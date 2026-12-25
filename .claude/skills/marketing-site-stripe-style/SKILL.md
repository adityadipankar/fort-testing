---
name: marketing-site-stripe-style
description: Build or edit a product marketing site with little text and strong visuals, in the spirit of stripe.com. Use for landing pages, feature and pricing pages, website copy, SEO and structured data, consent-first analytics, product screenshots and a help center.
---

# Marketing site, Stripe style

What to take from Stripe is the restraint: less text, more to look at, and results
before features. Don't take its visual design.

## Structure

- Static pages, built from components to plain HTML. They load fast, can be crawled,
  and need no server.
- **Copy lives in one content file.** Pages, structured data, the sitemap and
  `llms.txt` all read it, so facts can't disagree.
- Legal pages have a single source, shared with the app.
- Small scripts per page, only where something moves.
- Tests hold the rules below, so a later edit can't quietly break them.

## Working on a page

1. Write what the visitor should believe and do after reading it, in one sentence.
2. Write the headlines alone, in order. They should tell the whole story.
3. Give each section one visual that proves its headline.
4. Then add the least text that still makes sense. Cut it once more.
5. Check every claim against the product as it is **today**.
6. Look at it on a phone, a laptop and a very wide screen.

Rules for text: [references/copy.md](references/copy.md).
Rules for pictures and layout: [references/visuals.md](references/visuals.md).
Search and analytics: [references/seo-and-analytics.md](references/seo-and-analytics.md).
Help pages: [references/help-center.md](references/help-center.md).

## Never

- Invent a number, a quote, a customer or a logo.
- Claim a certification, partnership or compliance you don't have.
- Promise a demo, a call or a support channel nobody runs.
- Show a feature that isn't live.
- Load tracking before consent where consent is needed.

## Timing

Features first, film last. Record videos and retake pictures only when the owner calls
the features final. Until then a drawn or live CSS version of the interface is cheaper
to change.

## Worked example

`apps/site/build.tsx`, `apps/site/src/content.ts`, `apps/site/src/pages.tsx`,
`apps/site/test/site.test.ts`, `packages/analytics/src/index.ts`,
`apps/site/src/help-content.ts`, `apps/site/src/help-shots.ts`.
