# Provider integration (Paddle)

Field names were read from Paddle's docs in December 2026. Check them again.

## Catalog

- A script creates products, prices and discounts in each environment. Run it once each.
- Live price ids can sit in code, so that a new price ships together with the page that
  shows it. Sandbox ids go in the environment.
- Keep a list of **old** price ids. Without it, a subscriber on last year's price looks
  like someone with no plan.

## Checkout

- Start it on the server, which knows the team, the seats and the price. The browser
  only opens it.
- Put a **signed** team id in the custom data. Otherwise anyone can pay for, or attach a
  subscription to, another team.
- The provider's reviewers must be able to see the page. A checkout only behind a login
  can be turned down; the marketing domain works.

## Webhooks

- Verify the signature over the raw body, before parsing. Compare in constant time,
  refuse old timestamps, and accept any of several signatures, since there are two
  while a secret is being changed.
- Order by the time the event **occurred**. Ignore one older than what you have stored.
- Ignore events for teams you don't know, and answer 200 so they aren't sent forever.
- Handling the same event twice changes nothing.
- The webhook is the truth. The page after checkout waits for it instead of assuming.

## Seats

After someone joins, leaves or changes role, send the new count. Never let that call fail
the join: try again later. One seat is the least.

## Discounts

A discount is one-time unless `recur` is true. `maximum_recurring_intervals` limits the
billing periods it covers, counting the first. `restrict_to` ties it to products or
prices. So a first-year offer on a yearly price is a one-time discount restricted to the
yearly price.
https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/

Give the end date a clear time, and stop showing the offer from the same constant.

## Failed payments

Look up how often and how long the provider retries, and what it does at the end: cancel
or pause. Treat "past due" as active until then, and show the billing owner a notice.
