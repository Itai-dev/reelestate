import { currentUser, ensureProfile, supabaseAdmin } from "@/lib/supabase";
import { createPaymentProcess, compactId, growConfigured } from "@/lib/grow";
import { product } from "@/lib/plans";
import { siteOrigin } from "@/lib/access";
import { getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Starts a Grow payment page for a plan or a credit pack and returns its URL.
export async function POST(req: Request) {
  const t = await getT();
  const user = await currentUser();
  if (!user) return Response.json({ error: t("צריך להתחבר", "Please sign in") }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { product?: string; fullName?: string; phone?: string } | null;
  const item = product(body?.product ?? "");
  if (!item) return Response.json({ error: t("מוצר לא קיים", "No such product") }, { status: 400 });

  const fullName = (body?.fullName ?? "").trim().replace(/\s+/g, " ");
  const phone = (body?.phone ?? "").replace(/\D/g, "");
  if (fullName.split(" ").length < 2) return Response.json({ error: t("צריך שם פרטי ושם משפחה", "Enter a first and last name") }, { status: 400 });
  if (!/^05\d{8}$/.test(phone)) return Response.json({ error: t("צריך מספר נייד ישראלי, למשל 0501234567", "Enter an Israeli mobile number, e.g. 0501234567") }, { status: 400 });

  const profile = await ensureProfile(user);
  if (item.kind === "subscription" && profile.plan === item.id && profile.sub_status === "active") {
    return Response.json({ error: t("זה כבר המסלול שלך", "You're already on this plan") }, { status: 409 });
  }

  const db = supabaseAdmin();
  await db.from("re_profiles").update({ full_name: fullName, phone, updated_at: new Date().toISOString() } as never).eq("id", user.id);

  // Until card payments are connected, the order waits as a request: the owner
  // collects the payment directly and approves it on /admin, which grants the credits.
  if (!growConfigured()) {
    const { data: open } = await db.from("re_payments").select("id").eq("user_id", user.id).eq("product", item.id).eq("status", "pending").contains("raw", { manual: true }).limit(1);
    if (!open?.length) {
      const { error: e } = await db
        .from("re_payments")
        .insert({ user_id: user.id, kind: item.kind, product: item.id, amount: item.price, credits: item.credits, raw: { manual: true } } as never);
      if (e) return Response.json({ error: t("לא הצלחנו לפתוח הזמנה", "We couldn't open the order") }, { status: 500 });
    }
    return Response.json({ manual: true });
  }

  const { data: payment, error } = await db
    .from("re_payments")
    .insert({ user_id: user.id, kind: item.kind, product: item.id, amount: item.price, credits: item.credits } as never)
    .select("id")
    .single();
  if (error || !payment) return Response.json({ error: t("לא הצלחנו לפתוח הזמנה", "We couldn't open the order") }, { status: 500 });
  const paymentId = (payment as { id: string }).id;

  const origin = siteOrigin(req);
  const secret = process.env.GROW_NOTIFY_SECRET ?? "";
  try {
    const page = await createPaymentProcess({
      recurring: item.kind === "subscription",
      sum: item.price,
      description: `Reel Estate ${item.name}`,
      fullName,
      phone,
      email: user.email ?? undefined,
      paymentId,
      successUrl: `${origin}/billing/success?p=${compactId(paymentId)}`,
      cancelUrl: `${origin}/pricing`,
      notifyUrl: `${origin}/api/billing/notify?k=${secret}`,
    }, t);
    await db.from("re_payments").update({ process_id: page.processId, process_token: page.processToken } as never).eq("id", paymentId);
    return Response.json({ url: page.url });
  } catch (e) {
    await db.from("re_payments").update({ status: "failed", raw: { error: String(e) } } as never).eq("id", paymentId);
    return Response.json({ error: e instanceof Error ? e.message : t("שגיאה בחברת הסליקה", "Payment provider error") }, { status: 502 });
  }
}
