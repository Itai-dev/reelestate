// PayPal REST API: one-time orders (credit packs) and subscriptions (monthly plans).
// Docs: https://developer.paypal.com/docs/api/orders/v2/ and /subscriptions/v1/
// Server only. PayPal stays hidden on the site until its env vars are set.

import type { PlanId } from "./plans";
import { isPackId, isPlanId } from "./plans";

export const PAYPAL_CURRENCY = "ILS";

const BASE = process.env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";

export function paypalConfigured() {
  return Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && process.env.PAYPAL_WEBHOOK_ID);
}

// The PayPal billing plan created for each of our plans (scripts/paypal-setup.mjs prints these).
const PLAN_ENV: Record<PlanId, string> = {
  starter: "PAYPAL_PLAN_STARTER",
  pro: "PAYPAL_PLAN_PRO",
  studio: "PAYPAL_PLAN_STUDIO",
};
export const paypalPlanId = (id: PlanId) => process.env[PLAN_ENV[id]] || "";

// Whether this product can be paid with PayPal right now.
export function paypalAvailable(productId: string) {
  if (!paypalConfigured()) return false;
  if (isPackId(productId)) return true;
  if (isPlanId(productId)) return Boolean(paypalPlanId(productId));
  return false;
}

let token: { value: string; until: number } | null = null;
async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  const basic = Buffer.from(`${process.env.PAYPAL_CLIENT_ID}:${process.env.PAYPAL_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`${BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!res.ok || !json?.access_token) throw new Error(`PayPal sign-in failed (${res.status})`);
  token = { value: json.access_token, until: Date.now() + Math.max(60, (json.expires_in ?? 300) - 120) * 1000 };
  return token.value;
}

type Json = Record<string, unknown>;
export class PayPalError extends Error {
  constructor(public status: number, public body: Json | null, message: string) {
    super(message);
  }
  get issue() {
    const details = (this.body?.details ?? []) as { issue?: string }[];
    return details[0]?.issue ?? String(this.body?.name ?? "");
  }
}

async function api<R = Json>(method: "GET" | "POST", path: string, body?: unknown, requestId?: string): Promise<R> {
  const headers: Record<string, string> = { authorization: `Bearer ${await accessToken()}`, "content-type": "application/json", prefer: "return=representation" };
  if (requestId) headers["paypal-request-id"] = requestId;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  if (res.status === 204) return {} as R;
  const json = (await res.json().catch(() => null)) as Json | null;
  if (!res.ok) throw new PayPalError(res.status, json, `PayPal ${method} ${path.split("?")[0]}: ${String(json?.message ?? res.status)}`);
  return (json ?? {}) as R;
}

const approveLink = (r: { links?: { rel: string; href: string }[] }) => r.links?.find((l) => l.rel === "approve" || l.rel === "payer-action")?.href;

// ---- one-time orders (credit packs) ----

export type Capture = { id: string; status: string; amount?: { currency_code: string; value: string }; custom_id?: string };
export type Order = {
  id: string;
  status: string;
  purchase_units?: { custom_id?: string; payments?: { captures?: Capture[] } }[];
  links?: { rel: string; href: string }[];
};

export async function createOrder(o: { paymentId: string; amount: number; description: string; returnUrl: string; cancelUrl: string; locale: string }) {
  const order = await api<Order>(
    "POST",
    "/v2/checkout/orders",
    {
      intent: "CAPTURE",
      purchase_units: [
        {
          custom_id: o.paymentId,
          description: o.description.slice(0, 127),
          amount: { currency_code: PAYPAL_CURRENCY, value: o.amount.toFixed(2) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: "Reel Estate",
            locale: o.locale,
            shipping_preference: "NO_SHIPPING",
            user_action: "PAY_NOW",
            return_url: o.returnUrl,
            cancel_url: o.cancelUrl,
          },
        },
      },
    },
    `order-${o.paymentId}`,
  );
  const url = approveLink(order);
  if (!url) throw new Error("PayPal returned no payment page");
  return { id: order.id, url };
}

export const getOrder = (id: string) => api<Order>("GET", `/v2/checkout/orders/${encodeURIComponent(id)}`);

// Takes the money for an approved order. Safe to call twice.
export async function captureOrder(id: string) {
  try {
    return await api<Order>("POST", `/v2/checkout/orders/${encodeURIComponent(id)}/capture`, {}, `capture-${id}`);
  } catch (e) {
    if (e instanceof PayPalError && e.issue === "ORDER_ALREADY_CAPTURED") return getOrder(id);
    throw e;
  }
}

export const orderCapture = (order: Order): Capture | undefined => order.purchase_units?.[0]?.payments?.captures?.[0];

// ---- subscriptions (monthly plans) ----

export type Subscription = {
  id: string;
  status: string; // APPROVAL_PENDING | APPROVED | ACTIVE | SUSPENDED | CANCELLED | EXPIRED
  plan_id: string;
  custom_id?: string;
  links?: { rel: string; href: string }[];
};

export async function createSubscription(o: { planId: string; paymentId: string; email?: string; returnUrl: string; cancelUrl: string; locale: string }) {
  const sub = await api<Subscription>(
    "POST",
    "/v1/billing/subscriptions",
    {
      plan_id: o.planId,
      custom_id: o.paymentId,
      subscriber: o.email ? { email_address: o.email } : undefined,
      application_context: {
        brand_name: "Reel Estate",
        locale: o.locale,
        shipping_preference: "NO_SHIPPING",
        user_action: "SUBSCRIBE_NOW",
        return_url: o.returnUrl,
        cancel_url: o.cancelUrl,
      },
    },
    `sub-${o.paymentId}`,
  );
  const url = approveLink(sub);
  if (!url) throw new Error("PayPal returned no payment page");
  return { id: sub.id, url };
}

export const getSubscription = (id: string) => api<Subscription>("GET", `/v1/billing/subscriptions/${encodeURIComponent(id)}`);

// Stops future monthly charges. Already-cancelled subscriptions count as done.
export async function cancelSubscription(id: string, reason = "Cancelled by the customer") {
  try {
    await api("POST", `/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, { reason });
  } catch (e) {
    if (e instanceof PayPalError && e.status === 422) {
      const sub = await getSubscription(id).catch(() => null);
      if (sub && (sub.status === "CANCELLED" || sub.status === "EXPIRED")) return;
    }
    throw e;
  }
}

// ---- webhooks ----

// Asks PayPal whether a webhook really came from it (for our PAYPAL_WEBHOOK_ID).
export async function verifyWebhook(headers: Headers, event: Json) {
  const h = (k: string) => headers.get(k) ?? "";
  if (!h("paypal-transmission-id") || !h("paypal-transmission-sig")) return false;
  const r = await api<{ verification_status?: string }>("POST", "/v1/notifications/verify-webhook-signature", {
    auth_algo: h("paypal-auth-algo"),
    cert_url: h("paypal-cert-url"),
    transmission_id: h("paypal-transmission-id"),
    transmission_sig: h("paypal-transmission-sig"),
    transmission_time: h("paypal-transmission-time"),
    webhook_id: process.env.PAYPAL_WEBHOOK_ID,
    webhook_event: event,
  });
  return r.verification_status === "SUCCESS";
}
