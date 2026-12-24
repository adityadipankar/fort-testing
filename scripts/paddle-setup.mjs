#!/usr/bin/env node
/**
 * Creates RiggStudio's catalog in Paddle Billing: the Pro and Team products,
 * a monthly and a yearly price for each (per editor, quantity 1-1000), the
 * launch discount, and the webhook destination. Prints the env lines for the API at the end.
 *
 *   PADDLE_API_KEY=pdl_sdbx_... node scripts/paddle-setup.mjs [--production] [--webhook https://app.rigg.design/api/billing/webhook]
 *
 * Run it once per environment (sandbox, then live). It doesn't check for
 * existing products, so running it twice makes duplicates.
 */
const args = process.argv.slice(2);
const production = args.includes("--production");
const webhook = args[args.indexOf("--webhook") + 1] && args.includes("--webhook") ? args[args.indexOf("--webhook") + 1] : "https://app.rigg.design/api/billing/webhook";
const key = process.env.PADDLE_API_KEY;
if (!key) {
  console.error("Set PADDLE_API_KEY first (Paddle > Developer tools > Authentication).");
  process.exit(1);
}
const base = production ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";

async function paddle(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${JSON.stringify(json.error)}`);
  return json.data;
}

// Keep in step with packages/core/src/plans.ts (USD per editor per month).
const PLANS = [
  { id: "pro", name: "RiggStudio Pro", description: "Unlimited projects, live co-editing, proposals and a team catalog. Billed per editor.", month: 49, year: 39 },
  { id: "team", name: "RiggStudio Team", description: "Everything in Pro, with unlimited editors, seat rights and an activity log. Billed per editor.", month: 79, year: 69 },
];

const yearly = [];
const env = [`PADDLE_ENV=${production ? "production" : "sandbox"}`];
for (const plan of PLANS) {
  const product = await paddle("POST", "/products", { name: plan.name, description: plan.description, tax_category: "saas", custom_data: { plan: plan.id } });
  for (const interval of ["month", "year"]) {
    const perMonth = plan[interval];
    const price = await paddle("POST", "/prices", {
      product_id: product.id,
      description: `${plan.name} ${interval === "month" ? "monthly" : "yearly"} (per editor)`,
      name: `${plan.name.replace("RiggStudio ", "")}, billed ${interval === "month" ? "monthly" : "yearly"} (per editor)`,
      unit_price: { amount: String((interval === "month" ? perMonth : perMonth * 12) * 100), currency_code: "USD" },
      billing_cycle: { interval, frequency: 1 },
      quantity: { minimum: 1, maximum: 1000 },
      tax_mode: "account_setting",
      custom_data: { plan: plan.id, interval },
    });
    if (interval === "year") yearly.push(price.id);
    env.push(`PADDLE_PRICE_${plan.id.toUpperCase()}_${interval.toUpperCase()}=${price.id}`);
    console.log(`Created ${plan.name} ${interval}ly: ${price.id}`);
  }
}

// LAUNCH_OFFER in plans.ts: one billing period of a yearly price, so the renewal is at full price.
// No public code: the API attaches it to the checkout. The API stops offering it first.
const discount = await paddle("POST", "/discounts", {
  description: "Launch offer: 20% off the first year (yearly plans, attached by Rigg)",
  type: "percentage",
  amount: "20",
  enabled_for_checkout: false,
  recur: true,
  maximum_recurring_intervals: 1,
  restrict_to: yearly,
  expires_at: "2027-04-01T23:59:00Z",
});
env.push(`PADDLE_LAUNCH_DISCOUNT=${discount.id}`);
console.log(`Created launch discount: ${discount.id}`);

const dest = await paddle("POST", "/notification-settings", {
  description: "RiggStudio API",
  destination: webhook,
  type: "url",
  api_version: 1,
  traffic_source: "all",
  subscribed_events: [
    "subscription.created",
    "subscription.updated",
    "subscription.activated",
    "subscription.canceled",
    "subscription.past_due",
    "subscription.paused",
    "subscription.resumed",
    "subscription.trialing",
  ],
});
console.log(`Created webhook destination ${dest.id} -> ${webhook}`);
env.push(`PADDLE_WEBHOOK_SECRET=${dest.endpoint_secret_key}`);
env.push("PADDLE_API_KEY=<the key you used>", "PADDLE_CLIENT_TOKEN=<Developer tools > Authentication > client-side token>");
if (production) console.log("\nLive price and discount ids go in LIVE_CATALOG in apps/api/src/paddle.ts, not the environment.");
console.log("\nAdd these to the API's environment:\n" + env.join("\n"));
