import type { Metadata } from "next";
import Link from "next/link";
import LoopVideo from "@/components/LoopVideo";
import HeroPrompt from "@/components/HeroPrompt";
import { getT } from "@/lib/i18n-server";
import type { T } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Reel Estate — סרטוני נדל״ן שמוכרים", "Reel Estate — real-estate videos that sell"),
    description: t(
      "מעלים תמונות או תוכנית, מדביקים לינק לאתר, ומקבלים Reel לנכס בשפה של המותג. שינויים בשורה אחת, גם בקול.",
      "Upload photos or a floor plan, paste a link to your website, and get a Reel for the property in your brand's look. Changes in one line, by voice too.",
    ),
  };
}

const steps = (t: T) => [
  {
    t: t("מעלים 4 עד 10 תמונות", "Upload 4 to 10 photos"),
    d: t(
      "גם כאלה שצולמו בטלפון. עוד אין תמונות? מעלים תוכנית ורפרנסים, ונוצרות הדמיות.",
      "Phone photos work too. No photos yet? Upload a floor plan and references, and we create renders.",
    ),
  },
  {
    t: t("מדביקים לינק לאתר שלכם", "Paste a link to your website"),
    d: t(
      "הלוגו, הצבעים והפונטים נכנסים לסרטון לבד. בלי להעלות קבצים.",
      "Your logo, colours and fonts go into the video on their own. No files to upload.",
    ),
  },
  {
    t: t("מקבלים Reel מוכן לפרסום", "Get a Reel ready to post"),
    d: t(
      "תנועת מצלמה לכל חלל, טקסטים כתובים, וכרטיס סיום עם הטלפון שלכם.",
      "Camera motion for every space, written captions, and an end card with your phone number.",
    ),
  },
];

const clip = (ts: string, id: string) => `/showcase/hf_${ts}_${id}.mp4`;

const SHOWCASE = [
  clip("20261118_212948", "5ffe1c82-7d18-41c9-978f-200e0fe6c4c5"),
  clip("20261118_211435", "1c76d183-e39d-4000-80e8-ce7d26a5baa7"),
  clip("20261118_195406", "42b33b3a-74fc-4592-94ec-e77978c79e7f"),
  clip("20261118_192217", "1ebd669c-e45b-46e3-8a56-c5e0c36353a6"),
  clip("20261118_152916", "2fe97cfa-03e2-4a64-9303-aa9272b35ff1"),
  clip("20261118_140402", "daa9986e-37b9-490d-b12b-3093a4b7f5e4"),
  clip("20261118_184546", "1b19ac0d-116e-4e31-b2b8-c7ab0eccc074"),
  clip("20261118_214028", "87424936-b72f-41d4-ba21-4e14e9903ba0"),
];

const PLAN_CLIP = clip("20261118_214750", "618860f1-3ab7-464e-abe1-31ea7e2a3fc4");

const features = (t: T) => [
  {
    t: t("שינויים בשורה אחת", "Changes in one line"),
    d: t(
      "\"שקיעה במטבח, והמחיר 4.8 מיליון\". בכתב או בקול, וכל שינוי ניתן לביטול.",
      "\"Sunset in the kitchen, and the price is 4.8 million\". Typed or spoken, and every change can be undone.",
    ),
  },
  {
    t: t("טקסט שעובד בסושיאל", "Copy that works on social"),
    d: t(
      "משפט פתיחה שעוצר גלילה, שורה לכל חלל, ושום דבר מתחת לכפתורים של אינסטגרם.",
      "An opening line that stops the scroll, a line for every space, and nothing hidden under Instagram's buttons.",
    ),
  },
  {
    t: t("גם מודעות תמונה", "Image ads too"),
    d: t(
      "כל פרויקט יוצא גם עם מודעות תמונה ממותגות לפיד, לסטורי ולמודעות, בלי עלות נוספת.",
      "Every project also comes with branded image ads for the feed, Stories and paid ads, at no extra cost.",
    ),
  },
];

export default async function Landing() {
  const t = await getT();
  const STEPS = steps(t);
  const FEATURES = features(t);
  return (
    <main className="land">
      <section className="land-hero">
        <h1 className="reveal">
          <span className="h1-hand h1-pulse">{t("סרטוני נדל״ן שמוכרים.", "Real-estate videos that sell.")}</span>
        </h1>
        <p className="rise land-sub" style={{ animationDelay: "0.65s" }}>
          {t(
            "מתמונה, הדמיה או תוכנית לסרטון ממותג של הנכס, תוך דקות.",
            "From a photo, a render or a floor plan to a branded video of the property, in minutes.",
          )}
        </p>
        <div className="rise hp-wrap" style={{ animationDelay: "0.8s" }}>
          <HeroPrompt />
        </div>
      </section>


      <section className="land-show" aria-label={t("סרטונים שנוצרו", "Videos made with Reel Estate")}>
        <div className="marquee">
          <div className="marquee-track">
            {[...SHOWCASE, ...SHOWCASE].map((src, i) => (
              <LoopVideo key={i} src={src} className="land-reel" />
            ))}
          </div>
        </div>
      </section>

      <section className="land-steps" aria-labelledby="steps-title">
        <h2 id="steps-title">{t("איך זה עובד", "How it works")}</h2>
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.t}>
              <span className="land-num">{i + 1}</span>
              <b>{s.t}</b>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="land-renders">
        <div>
          <h2>{t("עוד אין תמונות?", "No photos yet?")}</h2>
          <p>
            {t(
              "מעלים תוכנית דירה, כמה תמונות השראה ומשפט על הנכס. אנחנו מציעים חללים ויוצרים הדמיה לכל אחד, באותו סגנון. על הסרטון יופיע \"הדמיה להמחשה בלבד\", כמו שצריך.",
              "Upload a floor plan, a few inspiration photos and a sentence about the property. We suggest the spaces and create a render for each, all in one style. The video is marked \"Render for illustration only\", as it should be.",
            )}
          </p>
          <Link className="btn btn-light" href="/projects">
            {t("מעלים תוכנית", "Upload a floor plan")}
          </Link>
        </div>
        <div className="land-pair">
          <figure>
            <video className="land-plan" src={`${PLAN_CLIP}#t=0.1`} muted playsInline preload="metadata" aria-hidden />
            <figcaption>{t("התוכנית", "The floor plan")}</figcaption>
          </figure>
          <figure>
            <LoopVideo src={PLAN_CLIP} className="land-plan" />
            <figcaption>{t("הסרטון", "The video")}</figcaption>
          </figure>
        </div>
      </section>

      <section className="land-features">
        {FEATURES.map((f) => (
          <div key={f.t}>
            <b>{f.t}</b>
            <p>{f.d}</p>
          </div>
        ))}
      </section>

      <section className="land-end">
        <h2>{t("הנכס הבא שלכם יכול לעלות לאוויר כבר היום", "Your next property can go live today")}</h2>
        <a className="btn btn-primary btn-breathe" href="#start">
          {t("התחילו בחינם", "Start free")}
        </a>
        <p className="fine">{t("התצוגה המקדימה בסטודיו חינמית, גם בלי מנוי.", "The preview in the studio is free, even without a subscription.")}</p>
      </section>
    </main>
  );
}
