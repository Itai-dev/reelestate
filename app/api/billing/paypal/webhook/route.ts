import { paypalConfigured, verifyWebhook, type Order, type Subscription } from "@/lib/paypal";
import { paymentById, paymentByPayPalId, renewFromSale, settleOrder, settleSubscription, subscriptionState } from "@/lib/paypal-billing";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Event = { id?: string; event_type?: string; resource?: Record<string, unknown> };

// PayPal webhooks, registered in the PayPal app for this address. Every event
// is checked with PayPal (signature + PAYPAL_WEBHOOK_ID) and handled so that a
// repeat changes nothing. Errors return 500 so PayPal tries again.
export async function POST(req: Request) {
  if (!paypalConfigured()) return new Response("not configured", { status: 404 });
  const raw = await req.text();
  let event: Event;
  try {
    event = JSON.parse(raw) as Event;
  } catch {
    return new Response("bad request", { status: 400 });
  }
  const ok = await verifyWebhook(req.headers, event as Record<string, unknown>).catch((e) => {
    console.error("PayPal webhook verification failed", e);
    return null;
  });
  if (ok === null) return new Response("error", { status: 500 });
  if (!ok) return new Response("forbidden", { status: 403 });

  const r = (event.resource ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  try {
    switch (event.event_type) {
      // a pack: the customer approved, or the money arrived
      case "CHECKOUT.ORDER.APPROVED": {
        const payment = await paymentByPayPalId(str(r.id));
        if (payment) await settleOrder(payment, r as unknown as Order);
        break;
      }
      case "PAYMENT.CAPTURE.COMPLETED":
      case "PAYMENT.CAPTURE.DENIED": {
        const related = (r.supplementary_data as { related_ids?: { order_id?: string } } | undefined)?.related_ids;
        const payment = (related?.order_id && (await paymentByPayPalId(related.order_id))) || (str(r.custom_id) && (await paymentById(str(r.custom_id)))) || null;
        if (!payment || payment.kind === "subscription") break;
        if (event.event_type === "PAYMENT.CAPTURE.DENIED") {
          await supabaseAdmin().from("re_payments").update({ status: "failed" } as never).eq("id", payment.id).eq("status", "pending");
        } else await settleOrder(payment);
        break;
      }
      // a plan
      case "BILLING.SUBSCRIPTION.ACTIVATED": {
        const payment = await paymentByPayPalId(str(r.id));
        if (payment) await settleSubscription(payment, r as unknown as Subscription);
        break;
      }
      case "PAYMENT.SALE.COMPLETED":
        await renewFromSale(r as Parameters<typeof renewFromSale>[0]);
        break;
      case "BILLING.SUBSCRIPTION.PAYMENT.FAILED":
      case "BILLING.SUBSCRIPTION.SUSPENDED":
        await subscriptionState(str(r.id), "past_due");
        break;
      case "BILLING.SUBSCRIPTION.CANCELLED":
      case "BILLING.SUBSCRIPTION.EXPIRED":
        await subscriptionState(str(r.id), "canceled");
        break;
    }
  } catch (e) {
    console.error("PayPal webhook failed", event.event_type, event.id, e);
    return new Response("error", { status: 500 });
  }
  return new Response("ok");
}
