"use client";

import { createContext, useContext, useEffect } from "react";
import { LANG_COOKIE, makeT, type Lang } from "@/lib/i18n";

const Ctx = createContext<Lang>("he");

const remember = (lang: Lang) => {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
};

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  // keep the first answer, so the language doesn't change with the network the visitor is on
  useEffect(() => {
    if (!document.cookie.split("; ").some((c) => c.startsWith(`${LANG_COOKIE}=`))) remember(lang);
  }, [lang]);
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
export const useT = () => makeT(useContext(Ctx));

export function LangSwitch({ className = "lang-switch" }: { className?: string }) {
  const lang = useLang();
  const to: Lang = lang === "he" ? "en" : "he";
  return (
    <button
      type="button"
      className={className}
      lang={to}
      aria-label={to === "en" ? "Switch to English" : "מעבר לעברית"}
      onClick={() => {
        remember(to);
        window.location.reload();
      }}
    >
      {to === "en" ? "English" : "עברית"}
    </button>
  );
}
