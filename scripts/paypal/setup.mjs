// One-time PayPal setup for Reel Estate. Run it yourself, once per environment
// (sandbox first, then live):
//
//   PAYPAL_ENV=sandbox PAYPAL_CLIENT_ID=... PAYPAL_CLIENT_SECRET=... \
//     node scripts/paypal/setup.mjs --webhook https://<domain>/api/billing/paypal/webhook
//
// It creates a "Reel Estate" product, one monthly billing plan for each plan in
// lib/plans.ts (same ILS price), and, with --webhook, the webhook for the site.
// It prints the env vars to add on Vercel. Running it again creates new plans,
// so run it once per environment. Add --dry-run to see what it would create.
// Needs Node 22.18 or newer (it reads lib/plans.ts directly).

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const webhookUrl = args.includes("--webhook") ? args[args.indexOf("--webhook") + 1] : "";

const { PLANS } = await import(new URL("../../lib/plans.ts", import.meta.url).href).catch((e) => {
  console.error("Couldn't read lib/plans.ts. This script needs Node 22.18 or newer.\n", e.message);
  process.exit(1);
});

const live = process.env.PAYPAL_ENV === "live";
const BASE = live ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const ENV_NAMES = { starter: "PAYPAL_PLAN_STARTER", pro: "PAYPAL_PLAN_PRO", studio: "PAYPAL_PLAN_STUDIO" };
const EVENTS = [
  "CHECKOUT.ORDER.APPROVED",
  "PAYMENT.CAPTURE.COMPLETED",
  "PAYMENT.CAPTURE.DENIED",
  "BILLING.SUBSCRIPTION.ACTIVATED",
  "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
  "BILLING.SUBSCRIPTION.SUSPENDED",
  "BILLING.SUBSCRIPTION.CANCELLED",
  "BILLING.SUBSCRIPTION.EXPIRED",
  "PAYMENT.SALE.COMPLETED",
];

console.log(`PayPal ${live ? "LIVE" : "sandbox"}${dry ? " (dry run, nothing is created)" : ""}`);
for (const [id, p] of Object.entries(PLANS)) console.log(`  plan ${id}: ${p.nameEn}, ₪${p.price} a month, ${p.credits} credits`);
if (webhookUrl) console.log(`  webhook: ${webhookUrl}`);
if (dry) process.exit(0);

const id = process.env.PAYPAL_CLIENT_ID;
const secret = process.env.PAYPAL_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET (and PAYPAL_ENV=live for live).");
  process.exit(1);
}

const tok = await fetch(`${BASE}/v1/oauth2/token`, {
  method: "POST",
  headers: { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
  body: "grant_type=client_credentials",
}).then((r) => r.json());
if (!tok.access_token) {
  console.error("PayPal sign-in failed:", tok.error_description ?? tok);
  process.exit(1);
}

async function post(path, body) {
  const r = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${tok.access_token}`, "content-type": "application/json", prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error(`PayPal ${path} failed (${r.status}):`, JSON.stringify(json, null, 2));
    process.exit(1);
  }
  return json;
}

const product = await post("/v1/catalogs/products", {
  name: "Reel Estate",
  description: "AI property reels: monthly credits",
  type: "SERVICE",
  category: "SOFTWARE",
});

const out = [`PAYPAL_ENV=${live ? "live" : "sandbox"}`];
for (const [key, p] of Object.entries(PLANS)) {
  const plan = await post("/v1/billing/plans", {
    product_id: product.id,
    name: `Reel Estate ${p.nameEn}`,
    description: `${p.credits} credits a month`,
    status: "ACTIVE",
    billing_cycles: [
      {
        frequency: { interval_unit: "MONTH", interval_count: 1 },
        tenure_type: "REGULAR",
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: { fixed_price: { value: p.price.toFixed(2), currency_code: "ILS" } },
      },
    ],
    payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 2 },
  });
  out.push(`${ENV_NAMES[key]}=${plan.id}`);
}

if (webhookUrl) {
  const hook = await post("/v1/notifications/webhooks", { url: webhookUrl, event_types: EVENTS.map((name) => ({ name })) });
  out.push(`PAYPAL_WEBHOOK_ID=${hook.id}`);
} else {
  out.push("PAYPAL_WEBHOOK_ID=<create the webhook, or run again with --webhook>");
}

console.log("\nAdd these on Vercel (with PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET):\n");
console.log(out.join("\n"));
