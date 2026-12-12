import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { authConfigured, currentUser, ensureProfile } from "@/lib/supabase";
import { growConfigured } from "@/lib/grow";
import { paypalAvailable } from "@/lib/paypal";
import { CREDITS_PER_REEL, ils, product } from "@/lib/plans";
import { getT, getLang } from "@/lib/i18n-server";
import CheckoutForm from "./CheckoutForm";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("תשלום — Reel Estate", "Checkout — Reel Estate") };
}
export const dynamic = "force-dynamic";

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const sp = await searchParams;
  const lang = await getLang();
  const t = await getT();
  const item = product(sp.product ?? "", lang);
  if (!item) redirect("/pricing");
  if (!authConfigured()) {
    return (
      <main className="page narrow">
        <h1>{t("התשלום עוד לא פתוח", "Checkout isn't open yet")}</h1>
        <p>{t("החשבונות עוד לא מחוברים בשרת.", "Accounts aren't connected on the server yet.")}</p>
      </main>
    );
  }
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/checkout?product=${item.id}`)}`);
  const profile = await ensureProfile(user);
  const manual = !growConfigured();
  const paypal = paypalAvailable(item.id);

  return (
    <main className="page narrow">
      <header className="page-head">
        <h1>{item.name}</h1>
        <p>
          {item.kind === "subscription"
            ? t(
                `${ils(item.price)} לחודש, ${item.credits} קרדיטים בכל חודש (כ-${Math.floor(item.credits / CREDITS_PER_REEL)} Reels). מבטלים מתי שרוצים.`,
                `${ils(item.price)} a month, ${item.credits} credits every month (about ${Math.floor(item.credits / CREDITS_PER_REEL)} Reels). Cancel any time.`,
              )
            : t(
                `${ils(item.price)} בתשלום אחד, ${item.credits} קרדיטים שלא פגים.`,
                `${ils(item.price)} in a single payment, ${item.credits} credits that never expire.`,
              )}
        </p>
      </header>
      <CheckoutForm productId={item.id} defaultName={profile.full_name ?? ""} defaultPhone={profile.phone ?? ""} manual={manual} paypal={paypal} />
      <p className="fine">
        {manual
          ? t("התשלום כרגע בהעברה או ב-Bit, מולנו ישירות. ההזמנה כפופה ל", "Payment is by bank transfer or Bit for now, directly with us. Your order is subject to the ")
          : t("בלחיצה עוברים לעמוד התשלום המאובטח של Grow. ההזמנה כפופה ל", "Clicking takes you to Grow's secure payment page. Your order is subject to the ")}
        <Link href="/terms">{t("תנאי השימוש", "Terms of Use")}</Link>.
        {paypal && (
          <>
            {" "}
            {item.kind === "subscription"
              ? t(
                  "ב-PayPal המנוי מתחדש כל חודש בחשבון PayPal שלכם, ואפשר לבטל אותו מעמוד החשבון כאן או ב-PayPal.",
                  "With PayPal, the plan renews every month from your PayPal account, and you can cancel it from your account page here or in PayPal.",
                )
              : t("אפשר לשלם גם ב-PayPal, בחשבון PayPal או בכרטיס.", "You can also pay with PayPal, from a PayPal account or with a card.")}
          </>
        )}
      </p>
    </main>
  );
}
