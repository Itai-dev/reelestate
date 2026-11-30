// Two languages: Hebrew (default in Israel) and English (default elsewhere).
// The visitor's choice is kept in a cookie; without one we go by country.
export type Lang = "he" | "en";
export type T = (he: string, en: string) => string;

export const LANG_COOKIE = "lang";
export const isLang = (v: unknown): v is Lang => v === "he" || v === "en";
export const makeT = (lang: Lang): T => (he, en) => (lang === "en" ? en : he);
export const dirOf = (lang: Lang) => (lang === "he" ? "rtl" : "ltr");

// cookie → country of the request (set by the host) → browser languages
export function resolveLang(cookie?: string | null, country?: string | null, accept?: string | null): Lang {
  if (isLang(cookie)) return cookie;
  if (country) return country.toUpperCase() === "IL" ? "he" : "en";
  if (accept) return /(^|,)\s*(he|iw)\b/i.test(accept) ? "he" : "en";
  return "he";
}

// Data with a Hebrew label in `he` keeps its English label in `eng`.
export const label = (lang: Lang, o: { he: string; eng: string }) => (lang === "en" ? o.eng : o.he);
