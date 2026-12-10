import { currentUser, supabaseAdmin } from "@/lib/supabase";
import { isAdmin } from "@/lib/access";
import { PERIOD_DAYS, isPlanId, PLANS } from "@/lib/plans";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The owner's actions on orders paid directly (bank transfer, Bit): approve an
// order once its payment arrived, decline it, or renew a month of a plan.
export async function POST(req: Request) {
  const user = await currentUser();
  if (!isAdmin(user)) return Response.json({ error: "Not found" }, { status: 404 });
  const b = (await req.json().catch(() => null)) as { action?: string; paymentId?: string; userId?: string; note?: string } | null;
  const note = String(b?.note ?? "").trim().slice(0, 80) || null;
  const db = supabaseAdmin();
  const raw = { manual: true, by: user!.email, note };
  const uuid = /^[0-9a-f-]{36}$/i;

  if ((b?.action === "approve" || b?.action === "decline") && uuid.test(b.paymentId ?? "")) {
    const { data: pay } = await db.from("re_payments").select("id,status").eq("id", b.paymentId!).contains("raw", { manual: true }).maybeSingle();
    if (!pay) return Response.json({ error: "ההזמנה לא נמצאה" }, { status: 404 });
    if (b.action === "decline") {
      await db.from("re_payments").update({ status: "failed", raw: { ...raw, declined: true } } as never).eq("id", b.paymentId!).eq("status", "pending");
      return Response.json({ ok: true });
    }
    const { data, error } = await db.rpc("re_apply_payment" as never, {
      p_payment: b.paymentId,
      p_transaction_id: `manual-${b.paymentId}`,
      p_transaction_token: null,
      p_asmachta: note,
      p_direct_debit_id: null,
      p_raw: raw,
      p_period_days: PERIOD_DAYS,
    } as never);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true, result: data });
  }

  if (b?.action === "renew" && uuid.test(b.userId ?? "")) {
    const { data: p } = await db.from("re_profiles").select("plan,current_period_end").eq("id", b.userId!).maybeSingle();
    const row = p as { plan?: string; current_period_end?: string } | null;
    const plan = row?.plan;
    if (!isPlanId(plan)) return Response.json({ error: "אין מסלול לחדש" }, { status: 400 });
    // one renewal per paid period, even if the button is pressed twice
    const period = String(row?.current_period_end ?? "").slice(0, 10);
    const { data, error } = await db.rpc("re_renew" as never, {
      p_user: b.userId,
      p_plan: plan,
      p_credits: PLANS[plan].credits,
      p_amount: PLANS[plan].price,
      p_transaction: `manual-renew-${b.userId}-${period}`,
      p_raw: raw,
      p_period_days: PERIOD_DAYS,
    } as never);
    if (error) return Response.json({ error: error.message }, { status: 500 });
    return Response.json({ ok: true, result: data });
  }
  return Response.json({ error: "בקשה לא תקינה" }, { status: 400 });
}
