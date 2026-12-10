// What we sell. Change prices and credit amounts here; the pricing page,
// checkout and billing all read from this file.
import type { EditKey, ModelKey } from "./presets";
import type { Lang } from "./i18n";

export type PlanId = "starter" | "pro" | "studio";
export type PackId = "pack30" | "pack100";

// Prices in ILS. Itai is an עוסק פטור, so there is no VAT on top.
export const PLANS: Record<
  PlanId,
  { name: string; nameEn: string; price: number; credits: number; who: string; whoEn: string; perks: string[]; perksEn: string[]; featured?: boolean }
> = {
  starter: {
    name: "סוכן",
    nameEn: "Agent",
    price: 349,
    credits: 90,
    who: "לסוכן שמשווק כמה נכסים בחודש",
    whoEn: "For an agent marketing a few properties a month",
    perks: ["90 קרדיטים בחודש", "כל הפורמטים: Reel, פיד, אתר", "מיתוג מלינק ושינויים בשורה אחת"],
    perksEn: ["90 credits a month", "Every format: Reel, feed, website", "Branding from a link and one-line changes"],
  },
  pro: {
    name: "משרד",
    nameEn: "Office",
    price: 790,
    credits: 210,
    who: "למשרד תיווך עם כמה סוכנים",
    whoEn: "For a brokerage with several agents",
    perks: ["210 קרדיטים בחודש", "כל מה שבמסלול סוכן", "הדמיות מתוכנית לנכסים שעוד לא נבנו"],
    perksEn: ["210 credits a month", "Everything in the Agent plan", "Renders from a floor plan for properties not built yet"],
    featured: true,
  },
  studio: {
    name: "יזם",
    nameEn: "Developer",
    price: 1690,
    credits: 480,
    who: "ליזמים ולמשווקי פרויקטים",
    whoEn: "For developers and project marketers",
    perks: ["480 קרדיטים בחודש", "כל מה שבמסלול משרד", "עדיפות בתמיכה"],
    perksEn: ["480 credits a month", "Everything in the Office plan", "Priority support"],
  },
};

export const PACKS: Record<PackId, { name: string; nameEn: string; price: number; credits: number }> = {
  pack30: { name: "30 קרדיטים", nameEn: "30 credits", price: 129, credits: 30 },
  pack100: { name: "100 קרדיטים", nameEn: "100 credits", price: 390, credits: 100 },
};

// Credits charged for one 5-second clip. One credit ≈ $0.47–0.50 of AI cost.
export const CREDITS_PER_CLIP: Record<ModelKey, number> = {
  seedance720: 5,
  seedance1080: 12,
  wan720: 1,
  wan1080: 2,
};

// Credits charged for one chat edit of a 5-second clip.
export const CREDITS_PER_EDIT: Record<EditKey, number> = { edit720: 1, edit1080: 2 };

// Credits charged for one interior render.
export const CREDITS_PER_RENDER = 1;
// A narration track (ElevenLabs) and a music track (Suno) for a reel.
export const CREDITS_PER_VOICE = 1;
export const CREDITS_PER_MUSIC = 1;
// Turning a recording of the agent into a voice the narration can use.
export const CREDITS_PER_VOICE_CLONE = 3;

// Credits charged for one image of the interactive tour: a 360° panorama, one
// lighting of it, or the close view the camera approach ends on.
export const CREDITS_PER_TOUR_IMAGE = 1;

// A typical reel: about 6 spaces at standard quality, with narration and music.
export const CREDITS_PER_REEL = 6 * CREDITS_PER_CLIP.wan720 + CREDITS_PER_VOICE + CREDITS_PER_MUSIC;

export const PERIOD_DAYS = 31;

export const isPlanId = (v: unknown): v is PlanId => typeof v === "string" && v in PLANS;
export const isPackId = (v: unknown): v is PackId => typeof v === "string" && v in PACKS;

export function product(id: string, lang: Lang = "he") {
  const en = lang === "en";
  if (isPlanId(id)) return { kind: "subscription" as const, id, name: en ? `${PLANS[id].nameEn} plan` : `מסלול ${PLANS[id].name}`, price: PLANS[id].price, credits: PLANS[id].credits };
  if (isPackId(id)) return { kind: "topup" as const, id, name: en ? PACKS[id].nameEn : PACKS[id].name, price: PACKS[id].price, credits: PACKS[id].credits };
  return null;
}

export const ils = (n: number) => `₪${n.toLocaleString("he-IL")}`;

// A plan or pack in the visitor's language.
export const planText = (lang: Lang, id: PlanId) =>
  lang === "en" ? { name: PLANS[id].nameEn, who: PLANS[id].whoEn, perks: PLANS[id].perksEn } : { name: PLANS[id].name, who: PLANS[id].who, perks: PLANS[id].perks };
export const packName = (lang: Lang, id: PackId) => (lang === "en" ? PACKS[id].nameEn : PACKS[id].name);
