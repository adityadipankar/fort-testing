# Skills for building platforms like this one

What this project taught us, written so that the next product can start from it.
Each folder is a skill: `SKILL.md` says when to use it and what to do, and
`references/` holds the detail to open when a step needs it.

| Skill | What it covers |
| --- | --- |
| [launch-a-product](launch-a-product/SKILL.md) | Domains, web and API hosting, database, backups, masked staging, monitoring, GDPR basics, runbook |
| [ship-mobile-apps](ship-mobile-apps/SKILL.md) | Expo builds, signing, TestFlight and Play, store listings, App Review |
| [design-system-ramps](design-system-ramps/SKILL.md) | Token ramps, light and dark, a guard in CI, interface rules |
| [marketing-site-stripe-style](marketing-site-stripe-style/SKILL.md) | A static site, result-first copy, SEO, consent-first analytics, help center |
| [billing-and-plans](billing-and-plans/SKILL.md) | Plans, seats, limits, trials, offers, price wording |
| [collaboration-workflow](collaboration-workflow/SKILL.md) | How the owner and Claude work: checkpoints, live previews, batched merges, memory |
| [canvas-editor-patterns](canvas-editor-patterns/SKILL.md) | Selection, snapping, keys, rotation, undo and live editing on a canvas |
| [pdf-document-generators](pdf-document-generators/SKILL.md) | Proposals, invoices and drawing packages as PDFs, plus DXF, CSV and Excel |

## Using them in another product

Claude Code loads these from `.claude/skills/` of the repository it works in.
Copy the folders you need into the new repository. Paths under "Worked example"
point into this repository, so keep it at hand, or copy that code too.

## Keeping them alive

1. When work teaches a lesson that would save the next product time, change the
   skill in the same pull request as the work.
2. Say what to do and why, in the general case. Put this product's own details
   under "Worked example" only.
3. Replace what turned out wrong. Don't leave both versions.
4. Date any fact that belongs to someone else (store rules, prices, limits, law)
   and link its source. Check it again before relying on it.
5. Keep `SKILL.md` short enough to read in full. Move detail to `references/`.
6. **This repository is public.** Never write in secrets, account or project ids,
   server addresses, email addresses, customer names, private plans, or the
   brand voice guide. Use placeholders such as `<product>` and `<bucket>`.
