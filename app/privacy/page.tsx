import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS } from "@/lib/business";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("פרטיות — Reel Estate", "Privacy — Reel Estate") };
}

// Template policy. Have it reviewed by a lawyer before launch.
// Keep it in step with the code: what is stored (re_* tables, the re-media
// bucket) and every outside service a request goes to.
export default async function PrivacyPage() {
  const t = await getT();
  const b = BUSINESS;
  const contact = b.email || t("הפרטים שבעמוד יצירת הקשר (/contact)", "the details on the contact page (/contact)");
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
            "פרטי החשבון: מייל, ואם נכנסתם עם Google גם השם שמופיע שם. בתשלום נשמרים גם שם מלא ומספר נייד.",
            "Account details: your email, and if you signed in with Google, the name shown there. When you pay, your full name and mobile number are stored too.",
          )}
        </li>
        <li>
          {t(
            "היסטוריית תשלומים, יתרת קרדיטים ורשימת מה שנוצר בחשבון.",
            "Payment history, credit balance and a list of what was created in the account.",
          )}
        </li>
        <li>
          {t(
            "הפרויקטים שלכם: התמונות, הקליפים, הלוגו, המוזיקה והטקסטים של כל פרויקט נשמרים בחשבון, בתיקייה פרטית שרק אתם יכולים לגשת אליה, כדי שהפרויקטים ייפתחו מכל מכשיר. עותק נשמר גם בדפדפן שבו עבדתם.",
            "Your projects: the photos, clips, logo, music and texts of each project are saved to your account, in a private folder only you can access, so your projects open on any device. A copy is also kept in the browser you worked in.",
          )}
        </li>
        <li>
          {t(
            "הקלטת קול: אם הקלטתם את הקול שלכם לקריינות, ההקלטה נשלחת ליצירת קול שישמש רק לקריינות בפרויקטים שלכם.",
            "Voice recording: if you recorded your voice for narration, the recording is sent to create a voice that is used only for narration in your projects.",
          )}
        </li>
        <li>
          {t(
            "עוגיות: עוגיות התחברות כדי שתישארו מחוברים, עוגייה ששומרת את שפת האתר, ועוגייה ששומרת קוד הזמנה של שותף ל-60 יום אם הגעתם מקישור כזה. אין עוגיות פרסום.",
            "Cookies: sign-in cookies so you stay signed in, a cookie that keeps the site's language, and a cookie that keeps a partner's invite code for 60 days if you arrived through such a link. There are no advertising cookies.",
          )}
        </li>
      </ul>

      <h2>{t("מה נשלח לשירותי AI", "What is sent to AI services")}</h2>
      <p>
        {t(
          "כדי ליצור וידאו, תמונות, סיור 360°, קריינות ומוזיקה, התמונות, הטקסטים וההקלטות שבחרתם נשלחים לספק המודלים fal.ai (ארה״ב), שמריץ מודלים של כמה חברות AI. טקסטים קצרים (למשל בקשת שינוי או תסריט) מעובדים במודל שפה דרך אותו ספק. מוזיקה עשויה להיווצר גם ב-Suno, שמקבל רק תיאור טקסט של סגנון המוזיקה. אנחנו משתמשים בתוכן שלכם רק כדי ליצור את מה שביקשתם.",
          "To create video, images, a 360° tour, narration and music, the photos, texts and recordings you chose are sent to the model provider fal.ai (USA), which runs models from several AI companies. Short texts (such as a change request or a script) are processed by a language model through the same provider. Music may also be created by Suno, which receives only a text description of the music style. We use your content only to create what you asked for.",
        )}
      </p>
      <p>
        {t(
          "כשאתם מבקשים מיתוג מקישור, אנחנו קוראים את האתר שנתתם כדי לחלץ לוגו, צבעים וגופנים.",
          "When you ask for branding from a link, we read the website you gave to pick up its logo, colours and fonts.",
        )}
      </p>

      <h2>{t("קישור ציבורי לסיור", "Public tour link")}</h2>
      <p>
        {t(
          "אם הדלקתם קישור ציבורי לסיור, כל מי שיש לו את הקישור יכול לצפות בסיור עד שתכבו אותו.",
          "If you turned on a public link for a tour, anyone with the link can view the tour until you turn it off.",
        )}
      </p>

      <h2>{t("עם מי אנחנו עובדים", "Who we work with")}</h2>
      <ul>
        <li>{t("Supabase: מסד הנתונים, ההתחברות ושמירת הפרויקטים.", "Supabase: the database, sign-in and project storage.")}</li>
        <li>{t("Google: התחברות, אם בחרתם להיכנס עם Google.", "Google: sign-in, if you chose to sign in with Google.")}</li>
        <li>{t("Vercel: אירוח האתר.", "Vercel: website hosting.")}</li>
        <li>{t("fal.ai: יצירת וידאו, תמונות, קריינות, מוזיקה ועיבוד טקסט.", "fal.ai: creating video, images, narration and music, and processing text.")}</li>
        <li>{t("Suno: יצירת מוזיקה מתיאור טקסט.", "Suno: creating music from a text description.")}</li>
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
          `אפשר למחוק פרויקט בכל עת, וגם את הקבצים שלו. אפשר לבקש לעיין במידע עליכם, לתקן אותו או למחוק את החשבון, בפנייה ${b.email ? `ל-${b.email}` : "אלינו בפרטים שבעמוד יצירת הקשר"}. נענה תוך 30 יום. מידע שהחוק מחייב לשמור (למשל רשומות תשלום) יישמר לתקופה הנדרשת.`,
          `You can delete a project, with its files, at any time. You may ask to review the information about you, to correct it or to delete the account, by contacting ${contact}. We will respond within 30 days. Information that the law requires us to keep (for example payment records) will be kept for the required period.`,
        )}
      </p>

      <h2>{t("אחריות על המידע", "Responsibility for the information")}</h2>
      <p>
        {t(`${owner}, ${b.brand}. לפניות: `, `${owner}, ${b.brand}. Contact: `)}
        <Link href="/contact">{t("עמוד יצירת הקשר", "the contact page")}</Link>.
      </p>
    </main>
  );
}
