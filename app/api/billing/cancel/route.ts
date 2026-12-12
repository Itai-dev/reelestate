import { currentUser, ensureProfile, supabaseAdmin } from "@/lib/supabase";
import { cancelDirectDebit } from "@/lib/grow";
import { cancelSubscription } from "@/lib/paypal";
import { getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stops the monthly charge. Credits stay usable until the end of the paid period.
export async function POST() {
  const t = await getT();
  const user = await currentUser();
  if (!user) return Response.json({ error: t("צריך להתחבר", "Please sign in") }, { status: 401 });
  const p = await ensureProfile(user);
  if (p.sub_status !== "active" && p.sub_status !== "past_due") return Response.json({ error: t("אין מנוי פעיל", "No active subscription") }, { status: 400 });
  // a plan billed by PayPal is stopped there
  if (p.paypal_subscription_id) {
    try {
      await cancelSubscription(p.paypal_subscription_id);
    } catch (e) {
      console.error("PayPal cancel failed", e);
      return Response.json({ error: t("הביטול ב-PayPal נכשל", "The cancellation at PayPal failed") }, { status: 502 });
    }
  } else if (p.grow_transaction_id && p.grow_transaction_token && p.grow_asmachta) {
    try {
      await cancelDirectDebit({ transactionId: p.grow_transaction_id, transactionToken: p.grow_transaction_token, asmachta: p.grow_asmachta }, t);
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : t("הביטול נכשל", "The cancellation failed") }, { status: 502 });
    }
  }
  await supabaseAdmin().from("re_profiles").update({ sub_status: "canceled", updated_at: new Date().toISOString() } as never).eq("id", user.id);
  return Response.json({ ok: true, until: p.current_period_end });
}
