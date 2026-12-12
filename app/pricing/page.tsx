import Link from "next/link";
import type { Metadata } from "next";
import { CREDITS_PER_CLIP, CREDITS_PER_REEL, PACKS, PLANS, ils, packName, planText, type PackId, type PlanId } from "@/lib/plans";
import { QUALITIES, type Quality } from "@/lib/presets";
import { authConfigured, currentUser, ensureProfile } from "@/lib/supabase";
import { getT, getLang } from "@/lib/i18n-server";
import { growConfigured } from "@/lib/grow";
import { label } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("מחירים — Reel Estate", "Pricing — Reel Estate") };
}
export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const lang = await getLang();
  const t = await getT();
  let currentPlan: string | null = null;
  if (authConfigured()) {
    const user = await currentUser().catch(() => null);
    if (user) {
      const p = await ensureProfile(user).catch(() => null);
      if (p && (p.sub_status === "active" || p.sub_status === "past_due")) currentPlan = p.plan;
    }
  }

  return (
    <main className="page pricing">
      <header className="page-head">
        <h1>{t("משלמים לפי כמה סרטונים מייצרים", "Pay for the number of videos you make")}</h1>
        <p>
          {t(
            `כל מסלול כולל קרדיטים לחודש. Reel של 6 חללים עם קריינות ומוזיקה לוקח בערך ${CREDITS_PER_REEL} קרדיטים. התצוגה המקדימה בסטודיו חינמית, גם בלי מנוי.`,
            `Every plan includes monthly credits. A Reel of 6 spaces with narration and music takes about ${CREDITS_PER_REEL} credits. The preview in the studio is free, even without a subscription.`,
          )}
        </p>
      </header>

      <section className="plans" aria-label={t("מסלולים", "Plans")}>
        {(Object.keys(PLANS) as PlanId[]).map((id) => {
          const p = PLANS[id];
          const x = planText(lang, id);
          const reels = Math.floor(p.credits / CREDITS_PER_REEL);
          const isCurrent = currentPlan === id;
          return (
            <article key={id} className={`plan${p.featured ? " plan-featured" : ""}`}>
              <h2>{x.name}</h2>
              <p className="plan-who">{x.who}</p>
              <p className="plan-price">
                <b>{ils(p.price)}</b> <span>{t("לחודש", "a month")}</span>
              </p>
              <p className="plan-reel">
                {t(
                  `כ-${reels} Reels בחודש, ${ils(Math.round(p.price / reels))} ל-⁠Reel`,
                  `About ${reels} Reels a month, ${ils(Math.round(p.price / reels))} per Reel`,
                )}
              </p>
              <ul>
                {x.perks.map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
              </ul>
              {isCurrent ? (
                <span className="btn btn-current">{t("המסלול שלך", "Your plan")}</span>
              ) : (
                <Link className={`btn ${p.featured ? "btn-primary" : "btn-outline"}`} href={`/checkout?product=${id}`}>
                  {currentPlan
                    ? t(`מעבר למסלול ${x.name}`, `Switch to the ${x.name} plan`)
                    : t(`הצטרפות למסלול ${x.name}`, `Get the ${x.name} plan`)}
                </Link>
              )}
            </article>
          );
        })}
      </section>

      <p className="fine">
        {growConfigured()
          ? t("מנוי מתחדש כל חודש עד שמבטלים, וכל אחד יכול לבטל בעמוד החשבון. ", "A subscription renews every month until you cancel, and you can cancel on your account page. ")
          : t("כרגע משלמים בהעברה או ב-Bit, וכל תשלום מכסה חודש אחד. ", "For now, payment is by bank transfer or Bit, and each payment covers one month. ")}
        <Link href="/terms#cancel">{t("תנאי ביטול והחזרים", "Cancellation and refund terms")}</Link>
      </p>

      <section className="packs" id="packs" aria-labelledby="packs-title">
        <div>
          <h2 id="packs-title">{t("קרדיטים נוספים", "Extra credits")}</h2>
          <p>
            {t(
              "לא פגים. נכנסים לשימוש אחרי שקרדיטי המסלול של החודש נגמרים.",
              "They never expire. They are used once the month's plan credits run out.",
            )}
          </p>
        </div>
        <div className="pack-list">
          {(Object.keys(PACKS) as PackId[]).map((id) => (
            <div key={id} className="pack">
              <b>{packName(lang, id)}</b>
              <span>{ils(PACKS[id].price)}</span>
              <Link className="btn btn-outline btn-small" href={`/checkout?product=${id}`}>
                {t("קנייה", "Buy")}
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="credit-table" aria-labelledby="credits-title">
        <h2 id="credits-title">{t("מה עולה כמה", "What costs what")}</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">{t("איכות", "Quality")}</th>
              <th scope="col">{t("מתי לבחור בה", "When to choose it")}</th>
              <th scope="col">{t("קרדיטים לחלל (5 שניות)", "Credits per space (5 seconds)")}</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(QUALITIES) as Quality[]).map((q) => (
              <tr key={q}>
                <td className="cell-start">
                  <b>{label(lang, QUALITIES[q])}</b>
                </td>
                <td>{t(QUALITIES[q].note, QUALITIES[q].noteEn)}</td>
                <td>{CREDITS_PER_CLIP[QUALITIES[q].model]}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="fine">
          {t(
            "קליפ שנכשל לא יורד מהיתרה: הקרדיטים חוזרים אוטומטית.",
            "A failed clip is not deducted from your balance: the credits are returned automatically.",
          )}
        </p>
      </section>

      <section className="faq" id="faq" aria-labelledby="faq-title">
        <h2 id="faq-title">{t("שאלות", "Questions")}</h2>
        <details>
          <summary>{t("מה קורה לקרדיטים שלא השתמשתי בהם?", "What happens to credits I don't use?")}</summary>
          <p>
            {t(
              "קרדיטי המסלול מתחדשים בכל חודש ולא מצטברים. קרדיטים שקניתם בנפרד נשארים עד שתשתמשו בהם.",
              "Plan credits renew every month and do not roll over. Credits you bought separately stay until you use them.",
            )}
          </p>
        </details>
        <details>
          <summary>{t("איך מבטלים?", "How do I cancel?")}</summary>
          <p>
            {t(
              "בעמוד החשבון, בלחיצה אחת. החיוב החודשי נעצר מיד, והקרדיטים נשארים זמינים עד סוף התקופה ששולמה.",
              "On the account page, in one click. Monthly billing stops immediately, and your credits stay available until the end of the period you paid for.",
            )}{" "}
            <Link href="/terms#cancel">{t("תנאי ביטול והחזרים", "Cancellation and refund terms")}</Link>
          </p>
        </details>
        <details>
          <summary>{t("איך משלמים?", "How do I pay?")}</summary>
          <p>
            {growConfigured()
              ? t(
                  "בעמוד התשלום המאובטח של Grow (משולם). אנחנו לא רואים ולא שומרים את פרטי הכרטיס.",
                  "On the secure payment page of Grow (Meshulam). We never see or store your card details.",
                )
              : t(
                  "כרגע בהעברה בנקאית או ב-Bit, מולנו ישירות. אחרי ההזמנה ניצור קשר עם פרטי התשלום, והקבלה נשלחת במייל.",
                  "For now by bank transfer or Bit, directly with us. After you order we'll get in touch with the payment details, and the receipt is emailed to you.",
                )}
          </p>
        </details>
        <details>
          <summary>{t("אפשר להחליף מסלול?", "Can I switch plans?")}</summary>
          <p>
            {t(
              "כן. בוחרים מסלול אחר כאן, והמנוי הקודם מתבטל ברגע שהחדש מתחיל.",
              "Yes. Choose another plan here, and the previous subscription is cancelled the moment the new one starts.",
            )}
          </p>
        </details>
        <details>
          <summary>{t("הסרטונים שלי?", "Are the videos mine?")}</summary>
          <p>
            {t(
              "הסרטונים שלכם, לשימוש מסחרי ללא הגבלה. הקליפים נשמרים בדפדפן שבו יצרתם אותם, אז כדאי לייצא ולשמור את ה-⁠Reel.",
              "The videos are yours, for unlimited commercial use. Clips are kept in the browser you created them in, so it's worth exporting and saving the Reel.",
            )}
          </p>
        </details>
      </section>
    </main>
  );
}
