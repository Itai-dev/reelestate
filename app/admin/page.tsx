import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { authConfigured, currentUser, supabaseAdmin } from "@/lib/supabase";
import { isAdmin } from "@/lib/access";
import { ils, product } from "@/lib/plans";
import OrderButtons from "./OrderButtons";

export const metadata: Metadata = { title: "הזמנות — Reel Estate", robots: { index: false } };
export const dynamic = "force-dynamic";

type Order = { id: string; user_id: string; product: string; amount: number; credits: number; created_at: string };
type Person = { id: string; email: string | null; full_name: string | null; phone: string | null; plan: string | null; current_period_end: string | null; referral_code: string | null };

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "long" }) : "");

// The owner's desk while payments are collected directly: orders that wait for
// a payment, and plans paid by hand whose month is about to end.
export default async function AdminPage() {
  if (!authConfigured()) notFound();
  const user = await currentUser();
  if (!user) redirect("/login?next=/admin");
  if (!isAdmin(user)) notFound();
  const db = supabaseAdmin();

  const { data: o } = await db.from("re_payments").select("id,user_id,product,amount,credits,created_at").eq("status", "pending").contains("raw", { manual: true }).order("created_at", { ascending: true }).limit(100);
  const orders = (o ?? []) as Order[];
  const soon = new Date(Date.now() + 5 * 86400e3).toISOString();
  const { data: d } = await db.from("re_profiles").select("*").eq("sub_status", "active").is("grow_direct_debit_id", null).lt("current_period_end", soon).order("current_period_end", { ascending: true }).limit(100);
  const due = ((d ?? []) as (Person & { paypal_subscription_id?: string | null })[]).filter((x) => !x.paypal_subscription_id);
  const ids = [...new Set(orders.map((x) => x.user_id))];
  const { data: ppl } = ids.length ? await db.from("re_profiles").select("id,email,full_name,phone,plan,current_period_end,referral_code").in("id", ids) : { data: [] };
  const who = new Map(((ppl ?? []) as Person[]).map((x) => [x.id, x]));

  return (
    <main className="page narrow" dir="rtl">
      <header className="page-head">
        <h1>הזמנות</h1>
        <p>מאשרים הזמנה רק אחרי שהתשלום התקבל. האישור פותח את הקרדיטים בחשבון של הלקוח מיד.</p>
      </header>

      <section className="panel" aria-labelledby="wait-h">
        <h2 id="wait-h">ממתינות לתשלום ({orders.length})</h2>
        {!orders.length && <p className="fine">אין הזמנות פתוחות.</p>}
        {orders.map((x) => {
          const c = who.get(x.user_id);
          return (
            <article key={x.id} className="admin-order">
              <p>
                <b>{product(x.product)?.name ?? x.product}</b>, {ils(Number(x.amount))}, {x.credits} קרדיטים. הוזמן ב-{day(x.created_at)}.
              </p>
              <p>
                {c?.full_name || "ללא שם"} · <span dir="ltr">{c?.phone || "-"}</span> · <span dir="ltr">{c?.email || "-"}</span>
                {c?.referral_code ? ` · הגיע דרך ${c.referral_code}` : ""}
              </p>
              <OrderButtons askNote main={{ action: "approve", paymentId: x.id }} mainLabel="התשלום התקבל, לפתוח" decline={{ action: "decline", paymentId: x.id }} />
            </article>
          );
        })}
      </section>

      <section className="panel" aria-labelledby="due-h">
        <h2 id="due-h">מנויים לחידוש ({due.length})</h2>
        <p className="fine">מנויים ששילמו ישירות והחודש שלהם נגמר בחמישה הימים הקרובים או כבר נגמר. בלי חידוש, קרדיטי המסלול נסגרים בסוף התקופה.</p>
        {due.map((c) => (
          <article key={c.id} className="admin-order">
            <p>
              <b>{product(c.plan ?? "")?.name ?? c.plan}</b>, {ils(product(c.plan ?? "")?.price ?? 0)}. התקופה עד {day(c.current_period_end)}.
            </p>
            <p>
              {c.full_name || "ללא שם"} · <span dir="ltr">{c.phone || "-"}</span> · <span dir="ltr">{c.email || "-"}</span>
            </p>
            <OrderButtons askNote main={{ action: "renew", userId: c.id }} mainLabel="התשלום התקבל, לחדש חודש" />
          </article>
        ))}
      </section>
    </main>
  );
}
