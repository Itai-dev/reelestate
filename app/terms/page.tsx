import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS, REFUNDS } from "@/lib/business";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("תנאי שימוש — Reel Estate", "Terms of Use — Reel Estate") };
}

// Template terms. Have them reviewed by a lawyer before launch.
export default async function TermsPage() {
  const t = await getT();
  const b = BUSINESS;
  const contact = b.email || t("בעמוד יצירת הקשר", "see the contact page");
  const owner = b.owner || t("בעל העסק", "the business owner");
  const status = t(b.status, b.statusEn);
  const address = t(b.address, b.addressEn);
  const translationNote = t("", "This is a translation for convenience; the Hebrew version is the binding one.");
  return (
    <main className="page narrow legal">
      <h1>{t("תנאי שימוש", "Terms of Use")}</h1>
      <p className="fine">{t(`עודכן ב-${b.updated}`, `Updated ${b.updatedEn}`)}</p>
      {translationNote && <p className="fine">{translationNote}</p>}

      <h2>{t("מי אנחנו", "Who we are")}</h2>
      <p>
        {t(
          `${b.brand} הוא שירות להפקת סרטוני נכסים מתמונות בעזרת בינה מלאכותית, המופעל על ידי ${owner}, ${status}${b.businessId ? ` מספר ${b.businessId}` : ""}, ${address}. לפניות: ${contact}.`,
          `${b.brand} is a service for producing property videos from photos using artificial intelligence, operated by ${owner}, ${status}${b.businessId ? `, no. ${b.businessId}` : ""}, ${address}. Contact: ${contact}.`,
        )}
      </p>

      <h2>{t("השירות", "The service")}</h2>
      <p>
        {t(
          "מעלים תמונות, והשירות מייצר מהן קליפים ו-⁠Reel. התוצאה נוצרת על ידי מודלים של בינה מלאכותית, ולכן היא עשויה לכלול אי-דיוקים בפרטי החלל. באחריותכם לבדוק שהסרטון מציג את הנכס באופן נאמן לפני שמפרסמים אותו, ולא להשתמש בו כדי להטעות קונים או שוכרים.",
          "You upload photos, and the service generates clips and a Reel from them. The result is created by artificial intelligence models, and may therefore include inaccuracies in the details of the space. It is your responsibility to check that the video represents the property faithfully before publishing it, and not to use it to mislead buyers or tenants.",
        )}
      </p>

      <h2>{t("התמונות והסרטונים שלכם", "Your photos and videos")}</h2>
      <p>
        {t(
          "אתם מצהירים שיש לכם זכות להשתמש בתמונות שאתם מעלים. הסרטונים שנוצרים שייכים לכם, ומותר להשתמש בהם לכל מטרה מסחרית. אנחנו משתמשים בתמונות רק כדי לייצר את הסרטונים שביקשתם.",
          "You declare that you have the right to use the photos you upload. The videos that are created belong to you, and you may use them for any commercial purpose. We use the photos only to generate the videos you requested.",
        )}
      </p>

      <h2>{t("מנויים וקרדיטים", "Subscriptions and credits")}</h2>
      <ul>
        <li>
          {t(
            "מנוי ששולם בכרטיס אשראי מתחדש אוטומטית בכל חודש ומחויב באמצעי התשלום שהזנתם, עד שתבטלו. מנוי ששולם בהעברה או ב-Bit מכסה חודש אחד ואינו מתחדש מעצמו.",
            "A subscription paid by card renews automatically every month and is charged to the payment method you entered, until you cancel. A subscription paid by bank transfer or Bit covers one month and does not renew by itself.",
          )}
        </li>
        <li>
          {t(
            "קרדיטי המנוי מתחדשים בכל חודש ואינם מצטברים. קרדיטים שנקנו בנפרד אינם פגים.",
            "Subscription credits renew every month and do not accumulate. Credits purchased separately do not expire.",
          )}
        </li>
        <li>
          {t(
            "קליפ שנכשל ביצירה לא מחויב, והקרדיטים חוזרים לחשבון אוטומטית.",
            "A clip that fails to generate is not charged, and the credits are returned to the account automatically.",
          )}
        </li>
        <li>
          {t(
            `המחירים בשקלים. העסק הוא ${status}, ולכן לא נגבה מע״מ.`,
            `Prices are in Israeli shekels (ILS). The business is a ${status}, and therefore no VAT is charged.`,
          )}
        </li>
      </ul>

      <h2 id="cancel">{t("ביטול והחזרים", "Cancellation and refunds")}</h2>
      {/* Draft that follows the Consumer Protection Law defaults (lib/business.ts REFUNDS). Have a lawyer confirm before launch. */}
      <ul>
        <li>
          {t("ביטול מנוי: אפשר לבטל בכל עת בעמוד ", "Cancelling a subscription: you may cancel at any time on the ")}
          <Link href="/account">{t("החשבון", "account")}</Link>
          {t(
            `, או בפנייה אלינו בפרטים שבעמוד יצירת הקשר. החיוב החודשי נעצר תוך ${REFUNDS.noticeBusinessDays} ימי עסקים לכל היותר, והקרדיטים של התקופה ששולמה נשארים זמינים עד סופה.`,
            ` page, or by contacting us using the details on the contact page. Monthly billing stops within ${REFUNDS.noticeBusinessDays} business days at the latest, and the credits of the period you paid for stay available until it ends.`,
          )}
        </li>
        <li>
          {t(
            `ביטול עסקה תוך ${REFUNDS.cancelDays} יום: אפשר לבטל רכישה של מנוי או של חבילת קרדיטים תוך ${REFUNDS.cancelDays} יום מיום הרכישה. נחזיר את התשלום על הקרדיטים שלא נוצלו, בניכוי דמי ביטול של ${REFUNDS.feePct}% מהמחיר או ₪${REFUNDS.feeMax}, הסכום הנמוך מביניהם. קרדיטים שכבר נוצלו ליצירת וידאו, תמונה, קריינות או מוזיקה הם שירות שניתן, ולא יוחזרו.`,
            `Cancelling within ${REFUNDS.cancelDays} days: you may cancel the purchase of a subscription or a credit pack within ${REFUNDS.cancelDays} days of buying it. We will refund the payment for the credits not yet used, less a cancellation fee of ${REFUNDS.feePct}% of the price or ₪${REFUNDS.feeMax}, whichever is lower. Credits already used to create a video, image, narration or music are a service already provided and are not refunded.`,
          )}
        </li>
        <li>
          {t(
            "ההחזר יבוצע לאמצעי התשלום שבו שילמתם, תוך 14 יום מקבלת הודעת הביטול.",
            "The refund is made to the payment method you used, within 14 days of receiving the cancellation notice.",
          )}
        </li>
        <li>
          {t(
            "כל האמור כפוף להוראות חוק הגנת הצרכן, התשמ״א-1981, ככל שהן חלות על העסקה, ואינו גורע מזכויות שהחוק מעניק לכם.",
            "All of the above is subject to the Israeli Consumer Protection Law, 5741-1981, to the extent that it applies to the transaction, and does not limit any right the law gives you.",
          )}
        </li>
      </ul>

      <h2>{t("תשלום", "Payment")}</h2>
      <p>
        {t(
          "התשלום בכרטיס אשראי מתבצע דרך חברת הסליקה Grow, ואיננו שומרים פרטי כרטיס. עד שהסליקה מחוברת אפשר לשלם גם בהעברה בנקאית או ב-Bit, ואז הקבלה נשלחת במייל אחרי שהתשלום מתקבל.",
          "Card payments are made through the payment processor Grow, and we do not store card details. Until card payments are connected, you may also pay by bank transfer or Bit, and the receipt is then emailed once the payment arrives.",
        )}
      </p>

      <h2>{t("אחריות", "Liability")}</h2>
      <p>
        {t(
          "השירות ניתן כמות שהוא. נעשה מאמץ סביר שיהיה זמין ותקין, אך ייתכנו תקלות והפסקות. האחריות שלנו מוגבלת לסכום ששילמתם בשלושת החודשים שקדמו לאירוע.",
          "The service is provided as is. We will make a reasonable effort to keep it available and working properly, but faults and interruptions may occur. Our liability is limited to the amount you paid in the three months preceding the event.",
        )}
      </p>

      <h2>{t("שינויים", "Changes")}</h2>
      <p>
        {t(
          "נעדכן על שינוי מהותי בתנאים או במחירים במייל, לפחות 14 יום מראש.",
          "We will give notice of any material change to the terms or prices by email, at least 14 days in advance.",
        )}
      </p>

      <p>
        {t("ראו גם את ", "See also the ")}
        <Link href="/privacy">{t("מדיניות הפרטיות", "Privacy Policy")}</Link>
        {t(" ואת עמוד ", " and the ")}
        <Link href="/contact">{t("יצירת הקשר", "contact page")}</Link>.
      </p>
    </main>
  );
}
