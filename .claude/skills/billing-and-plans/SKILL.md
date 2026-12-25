---
name: billing-and-plans
description: Design and build subscription billing for a team product, with Paddle or a similar provider. Use for plan matrices, seats, free limits, trials, introductory offers, webhooks, price changes, and wording prices for US customers.
---

# Billing and plans

One file says what each plan costs and includes. The API enforces it, the app explains
it, and the pricing page prints it. If a price or limit is written in a second place,
they will disagree.

## Decide with the owner

- What a **paid seat** is. Here: anyone who may edit anything. Viewers and clients are
  free, so people can share without counting.
- What the free plan is for. It should finish one real job, then meet a limit that a
  growing team reaches naturally.
- Which features are worth a higher plan. Control and administration, more than daily work.
- The trial: which plan, how long, and whether it asks for a card.
- What the provider does. A merchant of record (Paddle and similar) handles sales tax,
  VAT and invoices to your customers, for a higher fee. With a plain processor that is
  your job.

## Rules that keep trust

1. **Nothing that exists is ever locked.** A limit stops new work. People can always
   open, export and delete what they have made.
2. Count what is created, so deleting can't be used to get round a limit.
3. Say the limit before it is reached, and what lifts it.
4. When a payment fails, keep the service on while the provider retries, and tell the
   billing owner.
5. When a trial ends, fall back to free. Don't charge a card nobody gave.
6. Existing subscribers keep their price when prices go up, unless told otherwise in
   good time.
7. Only people who manage billing see prices, invoices and upgrade buttons that act.
   Others get "Ask an admin".

## Build it

1. The plans file and its tests, then `effectivePlan(plan, status, trialEndsAt)`. Every
   check goes through it.
2. Limits in the API, returning `402` with the limit and whether an upgrade helps. Hide
   or explain in the app, but never rely on the app.
3. Provider integration: [references/provider-integration.md](references/provider-integration.md).
4. Seats and plan matrix: [references/seats-and-limits.md](references/seats-and-limits.md).
5. Price wording and offers: [references/price-display.md](references/price-display.md).

## Before taking money

- [ ] Pricing, terms, refund and privacy pages are public. Providers check them.
- [ ] The provider has approved the domain the checkout runs on.
- [ ] In the sandbox: buy, upgrade, add a seat, fail a payment, cancel, resume.
- [ ] One live purchase with a single-use code, then refund and cancel.
- [ ] A webhook delivered twice, and two delivered in the wrong order, do no harm.
- [ ] Limits are on in production, and off on a developer's computer.

The owner enters card details, keys, tax details and legal declarations.

## Worked example

`packages/core/src/plans.ts`, `packages/core/src/seatRights.ts`,
`apps/api/src/paddle.ts`, `apps/api/src/billing.ts`, `apps/api/src/trial.ts`,
`packages/db/src/billing.ts`, `scripts/paddle-setup.mjs`.
