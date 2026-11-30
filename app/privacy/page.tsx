import type { Metadata } from "next";
import { BUSINESS } from "@/lib/business";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("פרטיות — Reel Estate", "Privacy — Reel Estate") };
}

// Template policy. Have it reviewed by a lawyer before launch.
export default async function PrivacyPage() {
  const t = await getT();
  const b = BUSINESS;
  const contact = b.email || t("כתובת המייל שבעמוד יצירת הקשר", "the email address on the contact page");
  const owner = b.owner || t("בעל העסק", "The business owner");
  const translationNote = t("", "This is a translation for convenience; the Hebrew version is the binding one.");
  return (
    <main className="page narrow legal">
      <h1>{t("מדיניות פרטיות", "Privacy Policy")}</h1>
      <p className="fine">{t(`עודכן ב-${b.updated}`, `Updated ${b.updatedEn}`)}</p>
      {translationNote && <p className="fine">{translationNote}</p>}

      <h2>{t("מה אנחנו שומרים", "What we store")}</h2>
      <ul>
        <li>
          {t(
            "מייל, שם ומספר נייד, כדי לנהל את החשבון ואת התשלומים.",
            "Email, name and mobile number, in order to manage the account and the payments.",
          )}
        </li>
        <li>
          {t(
            "היסטוריית תשלומים, יתרת קרדיטים ורשימת הקליפים שנוצרו.",
            "Payment history, credit balance and the list of clips that were created.",
          )}
        </li>
        <li>
          {t(
            "עוגיות התחברות, כדי שתישארו מחוברים. אין עוגיות פרסום.",
            "Sign-in cookies, so that you stay signed in. There are no advertising cookies.",
          )}
        </li>
      </ul>

      <h2>{t("התמונות שלכם", "Your photos")}</h2>
      <p>
        {t(
          "תמונה שבחרתם ליצור ממנה וידאו נשלחת לספק המודלים fal.ai (ארה״ב), שמייצר את הקליפ. התמונות והקליפים נשמרים בדפדפן שלכם, ואנחנו לא שומרים עותק שלהם בשרתים שלנו.",
          "A photo you choose to create a video from is sent to the model provider fal.ai (USA), which generates the clip. The photos and clips are stored in your browser, and we do not keep a copy of them on our servers.",
        )}
      </p>

      <h2>{t("עם מי אנחנו עובדים", "Who we work with")}</h2>
      <ul>
        <li>{t("Supabase: מסד הנתונים וההתחברות (שרתים באיחוד האירופי).", "Supabase: the database and sign-in (servers in the European Union).")}</li>
        <li>{t("Vercel: אירוח האתר.", "Vercel: website hosting.")}</li>
        <li>{t("fal.ai: יצירת הווידאו.", "fal.ai: video generation.")}</li>
        <li>
          {t(
            "Grow (משולם): סליקה וקבלות. פרטי הכרטיס נמסרים ל-Grow בלבד.",
            "Grow (Meshulam): payment processing and receipts. Card details are given to Grow only.",
          )}
        </li>
      </ul>

      <h2>{t("הזכויות שלכם", "Your rights")}</h2>
      <p>
        {t(
          `אפשר לבקש לעיין במידע עליכם, לתקן אותו או למחוק את החשבון, בפנייה ל-${contact}. נענה תוך 30 יום. מידע שהחוק מחייב לשמור (למשל רשומות תשלום) יישמר לתקופה הנדרשת.`,
          `You may ask to review the information about you, to correct it or to delete the account, by contacting ${contact}. We will respond within 30 days. Information that the law requires us to keep (for example payment records) will be kept for the required period.`,
        )}
      </p>

      <h2>{t("אחריות על המידע", "Responsibility for the information")}</h2>
      <p>
        {t(`${owner}, ${b.brand}. לפניות: ${contact}.`, `${owner}, ${b.brand}. Contact: ${contact}.`)}
      </p>
    </main>
  );
}
