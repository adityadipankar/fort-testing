# Privacy basics before launch

This is a working list, not legal advice. Have a lawyer read what you publish.
Never write "GDPR compliant" or "certified" on the strength of it.

## P0 list

- **Roles.** For your customers' accounts you are usually the controller. For what
  they store about their own clients you are usually the processor. The papers differ.
- **Privacy policy**: who you are and a postal address, what you collect, why and on
  which legal basis, who receives it, where it goes, how long you keep it, and rights.
- **Data processing agreement**, public, with a dated list of subprocessors and how
  much notice you give of a new one. List only those that really get personal data.
- **Consent before tracking.** In regions that need it, nothing loads before a yes.
  "No" is as easy as "yes", and can be changed later.
- **Session recordings** mask text and inputs, and stay off on pages that show
  customers' names.
- **Deletion that deletes.** Accounts, rows, files and copies in other services.
  Anonymize the person in the audit log instead of dropping the entries.
- **Breach plan.** As a controller, tell the authority without undue delay and where
  feasible within 72 hours of becoming aware, unless a risk is unlikely. As a
  processor, tell the customer without undue delay; a contract may set hours. Record
  every breach. (Art. 33, https://gdpr-info.eu/art-33/, read December 2026.)
- **Representative.** Without an office in the EU or UK you may need one there.

## Cleaning up files safely

A sweep that removes files nobody refers to can also remove everything, if the query
that finds references has a bug. So:

- Collect references from every table that can hold one, copies and versions too.
- Only take files older than a grace period (7 days here).
- Refuse to run when it would remove more than half.
- Start with a dry run, and keep an off switch.
- Make a one-off backup before the first real run.
- Never delete by folder when files can be shared between records.

Worked example: `apps/api/src/housekeeping.ts`, `packages/db/src/deletion.ts`,
`packages/db/src/mediaRefs.ts`, `packages/analytics/src/index.ts`.
