# Starter product library

Products and ports for the base catalog, the part of the Rigg catalog that comes
with Rigg (Aditya, 2026-12-25). `../baseCatalog.ts` adds each product's size,
weight, power and the day it was checked, and never reads the prices here. A new
product needs an entry in both. When you check one again, change its `checked`
date there.

Real products from leading AV brands, shipped in the built-in catalog next to
the generic library. Each brand has a `BrandLibrary` in this folder.

## Rules for adding products

- Take facts only from the manufacturer's own public product pages, user
  guides and spec sheets. Never from AV-iQ, distributors or other aggregators.
- Store facts in our own format: model, short name in our words, category,
  ports (one per physical connector), rack units, capacity, max power.
  Never copy descriptions, marketing text, images or spec-sheet tables.
- Check the site's robots.txt first and skip sites that block automated
  access or whose terms forbid it. Skipped so far: Extron (bot defence
  rejects automated requests), Crestron (terms forbid reproducing product
  information without consent), Samsung (robots.txt asks crawlers to stay
  out), Netgear's www site (robots.txt; the downloads site was used instead),
  Ubiquiti and Panasonic pro-av (robots.txt could not be read), ViewSonic
  (robots.txt blocks Claude by name). Jabra, Huddly, Crown/JBL, Vaddio
  and AVer were tried but their public pages did not list connectors.
- Link every entry to the page or document it was checked against, and set
  the brand's `checked` date.
- `price` is our rough budget estimate in whole USD, not a list price or a
  quote. Products are saved with `priceBasis: "estimate"`.

## Port conventions

- One RJ45 that carries PoE, Dante and control is a single `dante` port
  (the Ethernet family is compatible, so it connects to a switch port).
- PoE sources on switches and DSPs are `poe` ports with direction `out`.
- Fractional-rack devices (1/3 U) have no `rackUnits`; they go on a tray.
