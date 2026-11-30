import type { Metadata } from "next";
import Link from "next/link";
import LoopVideo from "@/components/LoopVideo";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    robots: { index: false },
    title: t("Reel Estate — Reel לנכס, גם לפני שהבניין קיים", "Reel Estate — a Reel for the property, even before the building exists"),
    description: t(
      "מתוכנית, הדמיה או תמונות של הנכס ל-Reel ממותג. מדביקים לינק לאתר, ומשנים כל דבר במשפט אחד.",
      "From a floor plan, a render or photos of the property to a branded Reel. Paste a link to your website, and change anything in one sentence.",
    ),
  };
}

const clip = (ts: string, id: string) => `/showcase/hf_${ts}_${id}.mp4`;

// renders and models: the pre-sale story
const HERO = [
  clip("20261118_212948", "5ffe1c82-7d18-41c9-978f-200e0fe6c4c5"),
  clip("20261118_195406", "42b33b3a-74fc-4592-94ec-e77978c79e7f"),
  clip("20261118_214750", "618860f1-3ab7-464e-abe1-31ea7e2a3fc4"),
];
const MORE_RENDERS = [
  clip("20261118_142012", "bc31b50b-0fe4-4277-8b10-bb78e572d6c2"),
  clip("20261118_184546", "1b19ac0d-116e-4e31-b2b8-c7ab0eccc074"),
  clip("20261118_143201", "1b4e7d61-b9fc-4f06-8958-b4dab714b264"),
];
// existing homes: the agent story
const HOMES = [
  clip("20261118_211435", "1c76d183-e39d-4000-80e8-ce7d26a5baa7"),
  clip("20261118_152916", "2fe97cfa-03e2-4a64-9303-aa9272b35ff1"),
  clip("20261118_140402", "daa9986e-37b9-490d-b12b-3093a4b7f5e4"),
  clip("20261118_192217", "1ebd669c-e45b-46e3-8a56-c5e0c36353a6"),
];
const KITCHEN = clip("20261118_191047", "c5efb854-490c-4a0f-9ff0-3b3046adc4f2");

export default async function Landing() {
  const t = await getT();
  return (
    <main className="lp">
      {/* hero: the result first */}
      <section className="lp-hero">
        <div className="lp-hero-text">
          <h1>{t("Reel לנכס, גם לפני שהבניין קיים", "A Reel for the property, even before the building exists")}</h1>
          <p>
            {t(
              "מתוכנית, מהדמיה או מתמונות של הנכס, לסרטון ממותג לסושיאל. בלי צלם, בלי עורך, באותו יום.",
              "From a floor plan, a render or photos of the property to a branded video for social. No photographer, no editor, the same day.",
            )}
          </p>
          <div className="lp-cta">
            <Link className="btn btn-primary btn-lg" href="/studio">
              {t("מתחילים בחינם", "Start free")}
            </Link>
            <span className="lp-note">{t("תצוגה מקדימה בלי כרטיס אשראי", "Preview with no credit card")}</span>
          </div>
        </div>
        <div className="lp-hero-reels">
          {HERO.map((src, i) => (
            <div key={src} className={`lp-phone lp-phone-${i}`}>
              <LoopVideo src={src} className="lp-video" />
            </div>
          ))}
        </div>
      </section>

      <section className="lp-strip" aria-label={t("עוד הדמיות", "More renders")}>
        {MORE_RENDERS.map((src) => (
          <LoopVideo key={src} src={src} className="lp-strip-video" />
        ))}
      </section>

      {/* how it works, as the product itself */}
      <section className="lp-how" aria-labelledby="how-title">
        <h2 id="how-title">{t("שלושה צעדים, עשר דקות", "Three steps, ten minutes")}</h2>

        <div className="lp-step">
          <div className="lp-step-text">
            <span className="lp-num">1</span>
            <h3>{t("מעלים מה שיש", "Upload what you have")}</h3>
            <p>
              {t(
                "תמונות של הנכס, או תוכנית ורפרנסים אם עוד אין. כל תמונה הופכת לחלל בסיור.",
                "Photos of the property, or a floor plan and references if there are none yet. Every photo becomes a space in the tour.",
              )}
            </p>
          </div>
          <div className="lp-mock lp-mock-cards" aria-hidden>
            <div className="m-card">
              <LoopVideo src={HOMES[1]} className="m-thumb" />
              <b>{t("סלון", "Living room")}</b>
              <small>{t("דולי פנימה, יום", "Dolly in, day")}</small>
            </div>
            <div className="m-card">
              <LoopVideo src={KITCHEN} className="m-thumb" />
              <b>{t("מבואה", "Entrance hall")}</b>
              <small>{t("הליכה פנימה, יום", "Walk in, day")}</small>
            </div>
            <div className="m-card m-plan">
              <div className="m-thumb m-plan-art">
                <i />
                <i />
                <i />
                <i />
              </div>
              <span className="m-tag">{t("הדמיה", "Render")}</span>
              <b>{t("מתוכנית", "From a floor plan")}</b>
              <small>{t("6 חללים מוצעים", "6 suggested spaces")}</small>
            </div>
          </div>
        </div>

        <div className="lp-step">
          <div className="lp-step-text">
            <span className="lp-num">2</span>
            <h3>{t("מדביקים לינק לאתר", "Paste a link to your website")}</h3>
            <p>
              {t(
                "הלוגו, הצבעים, הפונטים ושפת הצילום של המותג נכנסים לסרטון לבד. גם הטקסטים נכתבים בטון שלכם.",
                "Your brand's logo, colours, fonts and photographic style go into the video on their own. The captions are written in your tone, too.",
              )}
            </p>
          </div>
          <div className="lp-mock lp-mock-brand" aria-hidden>
            <div className="m-input">
              <span dir="ltr">yourcompany.co.il</span>
              <b>{t("הבאת המיתוג", "Fetch branding")}</b>
            </div>
            <div className="m-kit">
              <div className="m-logo">
                <span className="m-logo-mark" />
                <b dir="ltr">Sela Living</b>
              </div>
              <div className="m-swatches">
                <i style={{ background: "#2f4a3a" }} />
                <i style={{ background: "#c8a46a" }} />
                <i style={{ background: "#e9e2d4" }} />
                <i style={{ background: "#1d1c19" }} />
              </div>
              <div className="m-vibe">
                <span>{t("יוקרתי", "Luxurious")}</span>
                <span>{t("חם", "Warm")}</span>
                <span>{t("ים-תיכוני", "Mediterranean")}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lp-step">
          <div className="lp-step-text">
            <span className="lp-num">3</span>
            <h3>{t("מקבלים Reel, ומשנים במשפט", "Get a Reel, and change it in a sentence")}</h3>
            <p>
              {t(
                "טקסט שעוצר גלילה, תנועת מצלמה לכל חלל וכרטיס סיום עם קריאה לפעולה. רוצים שינוי? כותבים או אומרים אותו.",
                "Copy that stops the scroll, camera motion for every space and an end card with a call to action. Want a change? Type it or say it.",
              )}
            </p>
          </div>
          <div className="lp-mock lp-mock-reel" aria-hidden>
            <div className="m-phone">
              <LoopVideo src={HOMES[0]} className="m-phone-video" />
              <span className="m-hook">{t("4 חדרים מול הים", "4 rooms facing the sea")}</span>
              <span className="m-line">{t("סלון פתוח לשקיעה", "Living room open to the sunset")}</span>
            </div>
            <div className="m-change">
              <b>{t("מה לשנות?", "What should change?")}</b>
              <div className="m-bar">
                <span>{t("שקיעה במטבח, והמחיר 4.8 מיליון", "Sunset in the kitchen, and the price is 4.8 million")}</span>
                <i className="m-mic" />
              </div>
              <p>
                <span className="m-ok" /> {t("מטבח בשקיעה, מחיר עודכן", "Kitchen at sunset, price updated")}
              </p>
            </div>
          </div>
        </div>

        <div className="lp-cta lp-cta-center">
          <Link className="btn btn-primary btn-lg" href="/studio">
            {t("מנסים על נכס שלכם", "Try it on your own property")}
          </Link>
        </div>
      </section>

      {/* who it is for */}
      <section className="lp-who">
        <article className="lp-who-card lp-who-dev">
          <h3>{t("ליזמים", "For developers")}</h3>
          <p>
            {t(
              "שיווק במכירה מוקדמת, לפני שיש מה לצלם. מתוכנית ורפרנסים לסרטון לכל דירה, מסומן \"הדמיה להמחשה בלבד\".",
              "Pre-sale marketing, before there is anything to photograph. From a floor plan and references to a video for every apartment, marked \"Render for illustration only\".",
            )}
          </p>
          <Link className="btn btn-light" href="/studio">
            {t("יוצרים הדמיות מתוכנית", "Create renders from a floor plan")}
          </Link>
        </article>
        <article className="lp-who-card">
          <h3>{t("לסוכנים ולמשרדים", "For agents and brokerages")}</h3>
          <p>
            {t(
              "כל נכס שנכנס לבלעדיות יוצא לאוויר עם Reel באותו יום, בשפה של המשרד.",
              "Every new exclusive listing goes live with a Reel the same day, in your office's look.",
            )}
          </p>
          <div className="lp-who-reels">
            {HOMES.slice(2).map((src) => (
              <LoopVideo key={src} src={src} className="lp-who-video" />
            ))}
          </div>
        </article>
      </section>

      <section className="lp-end">
        <h2>{t("הנכס הבא שלכם יכול לצאת לאוויר היום", "Your next property can go live today")}</h2>
        <Link className="btn btn-primary btn-lg" href="/studio">
          {t("מתחילים בחינם", "Start free")}
        </Link>
        <Link className="link" href="/pricing">
          {t("או רואים מחירים", "or see pricing")}
        </Link>
      </section>

      <div className="lp-sticky">
        <Link className="btn btn-primary" href="/studio">
          {t("מתחילים בחינם", "Start free")}
        </Link>
      </div>
    </main>
  );
}
