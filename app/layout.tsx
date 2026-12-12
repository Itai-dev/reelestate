import type { Metadata, Viewport } from "next";
import "./globals.css";
import Link from "next/link";
import SiteNav from "@/components/SiteNav";
import Logo from "@/components/Logo";
import { LangProvider, LangSwitch } from "@/components/Lang";
import { dirOf, makeT } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = makeT(await getLang());
  return {
    title: t("Reel Estate — מתמונות של נכס לסרטון", "Reel Estate — from property photos to video"),
    description: t(
      "מעלים תמונות של נכס ומקבלים סרטון שמראה את החלל, עם תנועת מצלמה, אור ומיתוג.",
      "Upload photos of a property and get a video that shows the space, with camera motion, light and branding.",
    ),
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f3efe7",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  const t = makeT(lang);
  return (
    <html lang={lang} dir={dirOf(lang)}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Rubik:wght@400;500;600&family=Frank+Ruhl+Libre:wght@400;500;700&family=Cormorant+Garamond:wght@500;600&family=Heebo:wght@300;400;500;600;700;800&family=Bellefair&family=Gveret+Levin&family=Outfit:wght@500&display=swap"
        />
      </head>
      <body>
        <LangProvider lang={lang}>
        <SiteNav />
        {children}
        <footer className="site-foot">
          <span className="foot-logo"><Logo size={20} /></span>
          <Link href="/pricing">{t("מחירים", "Pricing")}</Link>
          <Link href="/terms">{t("תנאי שימוש", "Terms")}</Link>
          <Link href="/privacy">{t("פרטיות", "Privacy")}</Link>
          <Link href="/contact">{t("יצירת קשר", "Contact")}</Link>
          <LangSwitch />
        </footer>
        </LangProvider>
      </body>
    </html>
  );
}
