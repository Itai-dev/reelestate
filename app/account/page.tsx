import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { authConfigured, currentUser, ensureProfile, supabaseAdmin, usableCredits } from "@/lib/supabase";
import { PLANS, ils, isPlanId, planText } from "@/lib/plans";
import { getT, getLang } from "@/lib/i18n-server";
import type { Lang, T } from "@/lib/i18n";
import CancelButton from "./CancelButton";
import { growConfigured } from "@/lib/grow";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("החשבון — Reel Estate", "Account — Reel Estate") };
}
export const dynamic = "force-dynamic";

type Row = { id: string; kind: string; product: string; amount: number; credits: number; status: string; created_at: string };

const dateIn = (lang: Lang) => (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(lang === "en" ? "en-GB" : "he-IL", { day: "numeric", month: "long", year: "numeric" }) : "";
const kinds = (t: T): Record<string, string> => ({
  subscription: t("מנוי", "Subscription"),
  renewal: t("חידוש חודשי", "Monthly renewal"),
  topup: t("קרדיטים", "Credits"),
});
const statuses = (t: T): Record<string, string> => ({ paid: t("שולם", "Paid"), pending: t("ממתין", "Pending"), failed: t("נכשל", "Failed") });

export default async function AccountPage() {
  if (!authConfigured()) redirect("/");
  const user = await currentUser();
  if (!user) redirect("/login?next=/account");
  const lang = await getLang();
  const t = await getT();
  const date = dateIn(lang);
  const KIND = kinds(t);
  const STATUS = statuses(t);
  const p = await ensureProfile(user);
  const credits = usableCredits(p);
  const { data } = await supabaseAdmin()
    .from("re_payments")
    .select("id,kind,product,amount,credits,status,created_at")
    .eq("user_id", user.id)
    .neq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(12);
  const payments = (data ?? []) as Row[];
  const plan = isPlanId(p.plan) ? { ...PLANS[p.plan], name: planText(lang, p.plan).name } : null;
  // A plan paid by transfer or Bit (approved on /admin) has no standing order at Grow, so it doesn't renew.
  // A PayPal plan renews at PayPal, so it isn't manual.
  const manual = !p.paypal_subscription_id && (!p.grow_transaction_token || (p.grow_transaction_id ?? "").startsWith("manual-"));
  const periodOver = !p.current_period_end || new Date(p.current_period_end).getTime() <= Date.now();

  return (
    <main className="page narrow">
      <header className="page-head">
        <h1>{t("החשבון", "Account")}</h1>
        <p dir="ltr" className="account-email">
          {user.email}
        </p>
      </header>

      <section className="panel account-credits" aria-labelledby="credits-h">
        <h2 id="credits-h">{t("קרדיטים", "Credits")}</h2>
        <p className="big-number">{credits.total}</p>
        <p className="fine">
          {t(
            `${credits.plan} מהמסלול${p.current_period_end && credits.plan ? ` (עד ${date(p.current_period_end)})` : ""}, ${credits.extra} נוספים שלא פגים`,
            `${credits.plan} from your plan${p.current_period_end && credits.plan ? ` (until ${date(p.current_period_end)})` : ""}, ${credits.extra} extra that never expire`,
          )}
        </p>
        <Link className="btn btn-outline btn-small" href="/pricing#packs">
          {t("קניית קרדיטים", "Buy credits")}
        </Link>
      </section>

      <section className="panel" aria-labelledby="plan-h">
        <h2 id="plan-h">{t("מנוי", "Subscription")}</h2>
        {plan && p.sub_status === "active" && manual && (
          <>
            <p>
              {periodOver
                ? t(
                    `מסלול ${plan.name}. התקופה ששולמה הסתיימה ב-${date(p.current_period_end)}.`,
                    `${plan.name} plan. The period you paid for ended on ${date(p.current_period_end)}.`,
                  )
                : t(
                    `מסלול ${plan.name}, שולם ישירות לתקופה עד ${date(p.current_period_end)}. התשלום הזה לא מתחדש מעצמו: כדי להמשיך, בוחרים מסלול שוב לפני שהתקופה נגמרת.`,
                    `${plan.name} plan, paid directly for the period until ${date(p.current_period_end)}. This payment doesn't renew by itself: to continue, choose a plan again before the period ends.`,
                  )}
            </p>
            <div className="row-actions">
              <Link className="btn btn-outline btn-small" href="/pricing">
                {periodOver ? t("חידוש מנוי", "Renew subscription") : t("המשך או החלפת מסלול", "Continue or change plan")}
              </Link>
            </div>
          </>
        )}
        {plan && p.sub_status === "active" && !manual && (
          <>
            <p>
              {t(
                `מסלול ${plan.name}, ${ils(plan.price)} לחודש. החיוב הבא בסביבות ${date(p.current_period_end)}.`,
                `${plan.name} plan, ${ils(plan.price)} a month. Next charge around ${date(p.current_period_end)}.`,
              )}
            </p>
            <div className="row-actions">
              <Link className="btn btn-outline btn-small" href="/pricing">
                {t("החלפת מסלול", "Change plan")}
              </Link>
              <CancelButton until={date(p.current_period_end)} />
            </div>
          </>
        )}
        {plan && p.sub_status === "canceled" && (
          <p>
            {t(
              `מסלול ${plan.name} בוטל. הקרדיטים זמינים עד ${date(p.current_period_end)}.`,
              `The ${plan.name} plan was cancelled. Your credits are available until ${date(p.current_period_end)}.`,
            )}{" "}
            <Link href="/pricing">{t("חידוש מנוי", "Renew subscription")}</Link>
          </p>
        )}
        {plan && p.sub_status === "past_due" && (
          <p className="error-inline">
            {t(
              "החיוב החודשי האחרון נכשל, ולכן קרדיטי המסלול מושהים. עדכנו אמצעי תשלום דרך ",
              "The last monthly charge failed, so your plan credits are on hold. Update your payment method by ",
            )}
            <Link href="/pricing">{t("בחירת מסלול מחדש", "choosing a plan again")}</Link>.
          </p>
        )}
        {(!plan || p.sub_status === "none") && (
          <p>
            {t("אין מנוי.", "No subscription.")} <Link href="/pricing">{t("לבחירת מסלול", "Choose a plan")}</Link>
          </p>
        )}
      </section>

      {payments.length > 0 && (
        <section className="panel" aria-labelledby="pay-h">
          <h2 id="pay-h">{t("תשלומים", "Payments")}</h2>
          <table className="payments">
            <tbody>
              {payments.map((r) => (
                <tr key={r.id}>
                  <td>{date(r.created_at)}</td>
                  <td>{KIND[r.kind] ?? r.kind}</td>
                  <td>{ils(Number(r.amount))}</td>
                  <td>{t(`${r.credits} קרדיטים`, `${r.credits} ${r.credits === 1 ? "credit" : "credits"}`)}</td>
                  <td>{STATUS[r.status] ?? r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="fine">
            {growConfigured()
              ? t("קבלות על תשלום בכרטיס נשלחות במייל מחברת הסליקה Grow. קבלה על תשלום בהעברה או ב-Bit נשלחת במייל מאיתנו.", "Receipts for card payments are emailed by the payment processor Grow. A receipt for a bank transfer or Bit payment is emailed by us.")
              : t("הקבלה נשלחת במייל מאיתנו אחרי שהתשלום מתקבל.", "We email the receipt once the payment arrives.")}{" "}
            {t("לשאלות על חיוב: ", "Questions about a charge: ")}
            <Link href="/contact">{t("יצירת קשר", "contact us")}</Link>.
          </p>
        </section>
      )}

      <form action="/auth/signout" method="post">
        <button className="link" type="submit">
          {t("התנתקות", "Sign out")}
        </button>
      </form>
    </main>
  );
}
