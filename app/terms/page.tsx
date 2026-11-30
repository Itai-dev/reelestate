import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS } from "@/lib/business";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("תנאי שימוש — Reel Estate", "Terms of Use — Reel Estate") };
}

// Template terms. Have them reviewed by a lawyer before launch.
export default async function TermsPage() {
  const t = await getT();
  const b = BUSINESS;
  const contact = b.email || t("כתובת המייל שבעמוד יצירת הקשר", "the email address on the contact page");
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
            "מנוי מתחדש אוטומטית בכל חודש ומחויב באמצעי התשלום שהזנתם, עד שתבטלו.",
            "A subscription renews automatically every month and is charged to the payment method you entered, until you cancel.",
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

      <h2>{t("ביטול", "Cancellation")}</h2>
      <p>
        {t("אפשר לבטל את המנוי בכל עת מעמוד ", "You may cancel the subscription at any time from the ")}
        <Link href="/account">{t("החשבון", "account")}</Link>
        {t(
          " או בפנייה אלינו. החיוב החודשי נעצר מיד, והקרדיטים זמינים עד סוף התקופה ששולמה. ביטול עסקה והחזר כספי יתבצעו בהתאם להוראות חוק הגנת הצרכן, התשמ״א-1981, ככל שהן חלות על העסקה.",
          " page or by contacting us. Monthly billing stops immediately, and the credits remain available until the end of the period that was paid for. Cancellation of a transaction and refunds will be carried out in accordance with the provisions of the Israeli Consumer Protection Law, 5741-1981, to the extent that they apply to the transaction.",
        )}
      </p>

      <h2>{t("תשלום", "Payment")}</h2>
      <p>
        {t(
          "התשלום מתבצע דרך חברת הסליקה Grow. איננו שומרים פרטי כרטיס אשראי.",
          "Payment is made through the payment processor Grow. We do not store credit card details.",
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
        <Link href="/privacy">{t("מדיניות הפרטיות", "Privacy Policy")}</Link>.
      </p>
    </main>
  );
}
