"use client";

import { useState } from "react";
import { useT } from "@/components/Lang";

export default function CheckoutForm(p: { productId: string; defaultName: string; defaultPhone: string; manual?: boolean; paypal?: boolean }) {
  const t = useT();
  const [busy, setBusy] = useState<"" | "main" | "paypal">("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const via = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "paypal" ? "paypal" : "main";
    setBusy(via);
    setError("");
    try {
      const r = await fetch(via === "paypal" ? "/api/billing/paypal/checkout" : "/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ product: p.productId, fullName: fd.get("fullName"), phone: fd.get("phone") }),
      });
      const data = await r.json();
      if (r.ok && data.manual) {
        setSent(true);
        return;
      }
      if (!r.ok || !data.url) throw new Error(data.error || t("משהו נכשל", "Something went wrong"));
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("משהו נכשל", "Something went wrong"));
      setBusy("");
    }
  };

  if (sent) {
    return (
      <div className="panel" role="status">
        <h2>{t("ההזמנה התקבלה", "We got your order")}</h2>
        <p>
          {t(
            "ניצור איתך קשר בנייד שהשארת, בדרך כלל באותו יום עסקים, עם פרטי התשלום. הקרדיטים נפתחים בחשבון מיד אחרי שהתשלום מתקבל.",
            "We'll contact you on the mobile number you left, usually the same business day, with the payment details. The credits open in your account as soon as the payment arrives.",
          )}
        </p>
      </div>
    );
  }

  return (
    <form className="panel form" onSubmit={submit}>
      <label className="field">
        <span>{t("שם מלא", "Full name")}</span>
        <input name="fullName" required autoComplete="name" defaultValue={p.defaultName} />
      </label>
      <label className="field">
        <span>{t("נייד", "Mobile")}</span>
        <input name="phone" required dir="ltr" inputMode="tel" autoComplete="tel" defaultValue={p.defaultPhone} placeholder="0501234567" />
      </label>
      <p className="fine">
        {p.manual
          ? t("נחזור אליך בנייד הזה עם פרטי התשלום ונפיק קבלה על השם.", "We'll call this number with the payment details and issue a receipt in this name.")
          : t("חברת הסליקה מבקשת שם ונייד כדי להפיק קבלה.", "The payment processor needs a name and mobile number to issue a receipt.")}
      </p>
      {error && <p className="error-inline">{error}</p>}
      <div className="row-actions">
        <button className="btn btn-primary" type="submit" value="main" disabled={busy !== ""}>
          {p.manual
            ? busy === "main" ? t("שולח…", "Sending…") : t("שליחת הזמנה", "Send the order")
            : busy === "main" ? t("פותח את עמוד התשלום…", "Opening the payment page…") : t("המשך לתשלום", "Continue to payment")}
        </button>
        {p.paypal && (
          <button className="btn btn-outline" type="submit" value="paypal" disabled={busy !== ""}>
            {busy === "paypal" ? t("פותח את PayPal…", "Opening PayPal…") : t("תשלום ב-PayPal", "Pay with PayPal")}
          </button>
        )}
      </div>
    </form>
  );
}
