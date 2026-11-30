import type { Metadata } from "next";
import Link from "next/link";
import LoginForm from "./LoginForm";
import { GoogleButton } from "@/components/Studio";
import AuthReel from "@/components/AuthReel";
import Logo from "@/components/Logo";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("התחברות — Reel Estate", "Sign in — Reel Estate") };
}

const clip = (ts: string, id: string) => `/showcase/hf_${ts}_${id}.mp4`;
const CLIPS = [
  clip("20261118_211435", "1c76d183-e39d-4000-80e8-ce7d26a5baa7"),
  clip("20261118_195406", "42b33b3a-74fc-4592-94ec-e77978c79e7f"),
  clip("20261118_212948", "5ffe1c82-7d18-41c9-978f-200e0fe6c4c5"),
  clip("20261118_184546", "1b19ac0d-116e-4e31-b2b8-c7ab0eccc074"),
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const t = await getT();
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/projects";
  return (
    <main className="auth">
      <section className="auth-form">
        <Link href="/" className="auth-logo" aria-label={t("Reel Estate, לעמוד הבית", "Reel Estate, home page")}>
          <Logo size={30} />
        </Link>
        <div className="auth-body">
          <h1>{t("התחברות", "Sign in")}</h1>
          <p>
            {t(
              "ההרשמה קורית בהתחברות הראשונה. הפרויקטים נשמרים בחשבון ונפתחים מכל מכשיר.",
              "Your account is created the first time you sign in. Projects are saved to your account and open on any device.",
            )}
          </p>
          {sp.error && <p className="error-inline">{t("הקישור לא עבד או שפג תוקפו. שלחו קישור חדש.", "The link didn't work or has expired. Send a new one.")}</p>}
          <GoogleButton next={next} />
          <p className="or">{t("או עם קישור למייל", "or with an email link")}</p>
          <LoginForm next={next} />
          <p className="auth-fine">
            {t("בהתחברות אתם מסכימים ל", "By signing in you agree to the ")}
            <Link href="/terms">{t("תנאי השימוש", "Terms of Use")}</Link>
            {t(" ול", " and the ")}
            <Link href="/privacy">{t("מדיניות הפרטיות", "Privacy Policy")}</Link>.
          </p>
        </div>
      </section>
      <section className="auth-media" aria-hidden>
        <AuthReel clips={CLIPS} />
      </section>
    </main>
  );
}
