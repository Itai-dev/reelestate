"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { refreshMe } from "@/components/SiteNav";
import { useT } from "@/components/Lang";

type Payment = { status: "pending" | "paid" | "failed"; kind: string; credits: number; provider?: string };

function Waiting() {
  const t = useT();
  const p = useSearchParams().get("p") ?? "";
  const [pay, setPay] = useState<Payment | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (pay?.status === "paid" || pay?.status === "failed" || tries > 40) return;
    const id = setTimeout(async () => {
      const r = await fetch(`/api/billing/payment?p=${encodeURIComponent(p)}`, { cache: "no-store" }).catch(() => null);
      if (r?.ok) {
        const d = (await r.json()) as Payment;
        setPay(d);
        if (d.status === "paid") refreshMe();
      }
      setTries((n) => n + 1);
    }, tries === 0 ? 300 : 2500);
    return () => clearTimeout(id);
  }, [p, pay, tries]);

  if (pay?.status === "paid")
    return (
      <>
        <h1>{t("התשלום התקבל", "Payment received")}</h1>
        <p>
          {pay.provider === "paypal"
            ? t(
                `${pay.credits} קרדיטים נוספו לחשבון. PayPal שולח אישור על התשלום במייל, ואת הקבלה נשלח אליכם אנחנו.`,
                `${pay.credits} credits were added to your account. PayPal emails a payment confirmation, and we'll send you the receipt.`,
              )
            : t(
                `${pay.credits} קרדיטים נוספו לחשבון. קבלה תישלח אליכם במייל מ-Grow.`,
                `${pay.credits} credits were added to your account. Grow will email you a receipt.`,
              )}
        </p>
        <Link className="btn btn-primary" href="/studio">
          {t("לסטודיו", "Go to the studio")}
        </Link>
      </>
    );
  if (pay?.status === "failed")
    return (
      <>
        <h1>{t("התשלום לא עבר", "The payment didn't go through")}</h1>
        <p>{t("לא חויבתם. אפשר לנסות שוב עם אמצעי תשלום אחר.", "You were not charged. You can try again with another payment method.")}</p>
        <Link className="btn btn-primary" href="/pricing">
          {t("חזרה למחירים", "Back to pricing")}
        </Link>
      </>
    );
  return (
    <>
      <h1>{t("מאשרים את התשלום…", "Confirming your payment…")}</h1>
      <p>
        {tries > 40
          ? t(
              "זה לוקח יותר מהרגיל. הקרדיטים יופיעו בחשבון ברגע שהאישור יגיע.",
              "This is taking longer than usual. The credits will appear in your account as soon as the confirmation arrives.",
            )
          : t("זה לוקח כמה שניות.", "This takes a few seconds.")}
      </p>
      {tries > 40 && (
        <Link className="btn btn-outline" href="/account">
          {t("לחשבון", "Go to your account")}
        </Link>
      )}
    </>
  );
}

export default function SuccessPage() {
  return (
    <main className="page narrow center">
      <Suspense>
        <Waiting />
      </Suspense>
    </main>
  );
}
