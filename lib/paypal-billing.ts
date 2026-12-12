// What a PayPal payment does to an account. Used by the return page
// (/api/billing/paypal/return) and the webhook, so either one can finish a
// purchase and the second one changes nothing.

import { supabaseAdmin, type Profile } from "./supabase";
import { cancelDirectDebit } from "./grow";
import { PERIOD_DAYS, PLANS, isPlanId } from "./plans";
import {
  PAYPAL_CURRENCY,
  cancelSubscription,
  captureOrder,
  getOrder,
  getSubscription,
  orderCapture,
  paypalPlanId,
  type Order,
  type Subscription,
} from "./paypal";

export type PaymentRow = {
  id: string;
  user_id: string;
  kind: "subscription" | "topup" | "renewal";
  product: string;
  amount: number;
  credits: number;
  status: string;
  process_id: string | null;
  provider?: string;
};

const COLS = "id,user_id,kind,product,amount,credits,status,process_id,provider";

// Our payment row for a PayPal order or subscription id.
export async function paymentByPayPalId(paypalId: string) {
  const { data } = await supabaseAdmin().from("re_payments").select(COLS).eq("process_id", paypalId).eq("provider", "paypal").maybeSingle();
  return data as PaymentRow | null;
}
export async function paymentById(id: string) {
  const { data } = await supabaseAdmin().from("re_payments").select(COLS).eq("id", id).eq("provider", "paypal").maybeSingle();
  return data as PaymentRow | null;
}

async function apply(payment: PaymentRow, transactionId: string, raw: unknown) {
  const { data, error } = await supabaseAdmin().rpc("re_apply_payment" as never, {
    p_payment: payment.id,
    p_transaction_id: transactionId,
    p_transaction_token: "",
    p_asmachta: "",
    p_direct_debit_id: null,
    p_raw: { provider: "paypal", paypal: raw },
    p_period_days: PERIOD_DAYS,
  } as never);
  if (error) throw new Error(`apply payment failed: ${error.message}`);
  return data as unknown as "applied" | "already";
}

// ---- credit packs ----

// Captures an approved order (if needed) and grants the pack once the money is in.
export async function settleOrder(payment: PaymentRow, known?: Order): Promise<"paid" | "pending" | "failed"> {
  if (payment.status === "paid") return "paid";
  if (!payment.process_id) return "pending";
  let order = known ?? (await getOrder(payment.process_id));
  if (order.status === "APPROVED") order = await captureOrder(order.id);
  const capture = orderCapture(order);
  if (!capture || order.status !== "COMPLETED") return "pending";
  if (capture.status === "DECLINED" || capture.status === "FAILED") {
    await supabaseAdmin().from("re_payments").update({ status: "failed", raw: { provider: "paypal", paypal: order } } as never).eq("id", payment.id).eq("status", "pending");
    return "failed";
  }
  if (capture.status !== "COMPLETED") return "pending"; // e.g. held for review; the webhook finishes it
  const unit = order.purchase_units?.[0];
  const okAmount = capture.amount?.currency_code === PAYPAL_CURRENCY && Number(capture.amount.value) === Number(payment.amount);
  if ((unit?.custom_id ?? capture.custom_id) !== payment.id || !okAmount) {
    console.error("PayPal order does not match the payment", payment.id, order.id);
    return "pending";
  }
  await apply(payment, `pp-${capture.id}`, order);
  return "paid";
}

// ---- monthly plans ----

// Records an active subscription: plan credits for the first month, and stops
// whatever monthly charge the account had before (Grow or another PayPal one).
export async function settleSubscription(payment: PaymentRow, known?: Subscription): Promise<"paid" | "pending" | "failed"> {
  if (payment.status === "paid") return "paid";
  if (!payment.process_id || !isPlanId(payment.product)) return "pending";
  const sub = known ?? (await getSubscription(payment.process_id));
  if (sub.status === "CANCELLED" || sub.status === "EXPIRED") return "pending";
  if (sub.status !== "ACTIVE") return "pending";
  if (sub.id !== payment.process_id || sub.custom_id !== payment.id || sub.plan_id !== paypalPlanId(payment.product)) {
    console.error("PayPal subscription does not match the payment", payment.id, sub.id);
    return "pending";
  }

  const db = supabaseAdmin();
  const { data: before } = await db.from("re_profiles").select("*").eq("id", payment.user_id).maybeSingle();
  const old = before as (Profile & { paypal_subscription_id?: string | null }) | null;

  const result = await apply(payment, `pp-sub-${sub.id}`, sub);
  if (result !== "applied") return "paid";

  // The new plan is in place. Point the account at PayPal first (so a
  // cancellation notice for the old subscription can't touch the new one),
  // then stop the old monthly charge.
  await db
    .from("re_profiles")
    .update({
      paypal_subscription_id: sub.id,
      grow_direct_debit_id: null,
      grow_transaction_id: null,
      grow_transaction_token: null,
      grow_asmachta: null,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", payment.user_id);
  const live = old && (old.sub_status === "active" || old.sub_status === "past_due");
  if (live && old.paypal_subscription_id && old.paypal_subscription_id !== sub.id) {
    await cancelSubscription(old.paypal_subscription_id, "Switched to another plan").catch((e) => console.error("cancel previous PayPal plan failed", e));
  }
  if (live && old.grow_transaction_id && old.grow_transaction_token && old.grow_asmachta) {
    await cancelDirectDebit({ transactionId: old.grow_transaction_id, transactionToken: old.grow_transaction_token, asmachta: old.grow_asmachta }).catch((e) =>
      console.error("cancel previous Grow plan failed", e),
    );
  }
  return "paid";
}

// The first charge of a subscription also arrives as a sale; it's covered by
// settleSubscription. Sales this long after the start are monthly renewals.
const FIRST_SALE_WINDOW_MS = 20 * 86400e3;

export async function renewFromSale(sale: { id: string; billing_agreement_id?: string; amount?: { total?: string; currency?: string }; create_time?: string; state?: string }) {
  const subId = sale.billing_agreement_id;
  if (!subId || (sale.state && sale.state !== "completed")) return "ignored";
  const db = supabaseAdmin();
  const first = await paymentByPayPalId(subId);
  if (!first || first.kind !== "subscription" || !isPlanId(first.product)) {
    console.error("PayPal sale for an unknown subscription", subId);
    return "ignored";
  }
  if (first.status !== "paid") {
    await settleSubscription(first);
    return "first";
  }
  const { data: paid } = await db.from("re_payments").select("paid_at").eq("id", first.id).maybeSingle();
  const paidAt = new Date((paid as { paid_at?: string } | null)?.paid_at ?? 0).getTime();
  const saleAt = new Date(sale.create_time ?? Date.now()).getTime();
  if (saleAt - paidAt < FIRST_SALE_WINDOW_MS) return "first";

  const { data: prof } = await db.from("re_profiles").select("id,plan").eq("paypal_subscription_id", subId).maybeSingle();
  const p = prof as { id: string; plan: string | null } | null;
  if (!p || !isPlanId(p.plan)) {
    console.error("PayPal renewal for a subscription no account uses", subId);
    return "ignored";
  }
  if (sale.amount?.currency && sale.amount.currency !== PAYPAL_CURRENCY) {
    console.error("PayPal renewal in an unexpected currency", subId, sale.amount);
    return "ignored";
  }
  const { error } = await db.rpc("re_renew" as never, {
    p_user: p.id,
    p_plan: p.plan,
    p_credits: PLANS[p.plan].credits,
    p_amount: Number(sale.amount?.total ?? PLANS[p.plan].price),
    p_transaction: `pp-${sale.id}`,
    p_raw: { provider: "paypal", paypal: sale },
    p_period_days: PERIOD_DAYS,
  } as never);
  if (error) throw new Error(`renew failed: ${error.message}`);
  return "renewed";
}

// A failed, suspended, cancelled or expired subscription, as PayPal reports it.
export async function subscriptionState(subId: string, status: "past_due" | "canceled") {
  const db = supabaseAdmin();
  const { data } = await db.from("re_profiles").select("id,sub_status").eq("paypal_subscription_id", subId).maybeSingle();
  const p = data as { id: string; sub_status: string } | null;
  if (!p) return;
  // cancelled from our account page already: keep the paid period as it is
  if (status === "past_due" && p.sub_status !== "active") return;
  if (status === "canceled" && p.sub_status === "canceled") return;
  await db.from("re_profiles").update({ sub_status: status, updated_at: new Date().toISOString() } as never).eq("id", p.id);
}
