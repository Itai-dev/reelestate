import { currentUser, ensureProfile, supabaseAdmin } from "@/lib/supabase";
import { compactId } from "@/lib/grow";
import { createOrder, createSubscription, paypalAvailable, paypalPlanId } from "@/lib/paypal";
import { isPlanId, product } from "@/lib/plans";
import { siteOrigin } from "@/lib/access";
import { getLang, getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Opens a PayPal payment page: a subscription for a monthly plan, or a
// one-time order for a credit pack. Returns the page's URL.
export async function POST(req: Request) {
  const t = await getT();
  const lang = await getLang();
  const user = await currentUser();
  if (!user) return Response.json({ error: t("צריך להתחבר", "Please sign in") }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { product?: string; fullName?: string; phone?: string } | null;
  const item = product(body?.product ?? "");
  if (!item) return Response.json({ error: t("מוצר לא קיים", "No such product") }, { status: 400 });
  if (!paypalAvailable(item.id)) return Response.json({ error: t("PayPal לא זמין כרגע", "PayPal isn't available right now") }, { status: 400 });

  // The receipt is issued in this name, so we still ask for it. PayPal customers
  // may be abroad, so any phone number works here.
  const fullName = (body?.fullName ?? "").trim().replace(/\s+/g, " ");
  const phone = (body?.phone ?? "").replace(/[^\d+]/g, "");
  if (fullName.split(" ").length < 2) return Response.json({ error: t("צריך שם פרטי ושם משפחה", "Enter a first and last name") }, { status: 400 });
  if (!/^\+?\d{7,15}$/.test(phone)) return Response.json({ error: t("צריך מספר טלפון תקין", "Enter a valid phone number") }, { status: 400 });

  const profile = await ensureProfile(user);
  if (item.kind === "subscription" && profile.plan === item.id && profile.sub_status === "active") {
    return Response.json({ error: t("זה כבר המסלול שלך", "You're already on this plan") }, { status: 409 });
  }

  const db = supabaseAdmin();
  await db.from("re_profiles").update({ full_name: fullName, phone, updated_at: new Date().toISOString() } as never).eq("id", user.id);

  const { data: payment, error } = await db
    .from("re_payments")
    .insert({ user_id: user.id, kind: item.kind, product: item.id, amount: item.price, credits: item.credits, provider: "paypal", raw: { provider: "paypal" } } as never)
    .select("id")
    .single();
  if (error || !payment) return Response.json({ error: t("לא הצלחנו לפתוח הזמנה", "We couldn't open the order") }, { status: 500 });
  const paymentId = (payment as { id: string }).id;

  const origin = siteOrigin(req);
  const p = compactId(paymentId);
  const urls = { returnUrl: `${origin}/api/billing/paypal/return?p=${p}`, cancelUrl: `${origin}/pricing`, locale: lang === "en" ? "en-US" : "he-IL" };
  try {
    const page =
      item.kind === "subscription" && isPlanId(item.id)
        ? await createSubscription({ planId: paypalPlanId(item.id), paymentId, email: user.email ?? undefined, ...urls })
        : await createOrder({ paymentId, amount: item.price, description: `Reel Estate ${item.name}`, ...urls });
    await db.from("re_payments").update({ process_id: page.id } as never).eq("id", paymentId);
    return Response.json({ url: page.url });
  } catch (e) {
    console.error("PayPal checkout failed", e);
    await db.from("re_payments").update({ status: "failed", raw: { provider: "paypal", error: String(e) } } as never).eq("id", paymentId);
    return Response.json({ error: t("PayPal לא הצליח לפתוח את עמוד התשלום", "PayPal couldn't open the payment page") }, { status: 502 });
  }
}
