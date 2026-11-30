"use client";

import { useState } from "react";
import { useT } from "@/components/Lang";

export default function CheckoutForm(p: { productId: string; defaultName: string; defaultPhone: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ product: p.productId, fullName: fd.get("fullName"), phone: fd.get("phone") }),
      });
      const data = await r.json();
      if (!r.ok || !data.url) throw new Error(data.error || t("משהו נכשל", "Something went wrong"));
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("משהו נכשל", "Something went wrong"));
      setBusy(false);
    }
  };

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
      <p className="fine">{t("חברת הסליקה מבקשת שם ונייד כדי להפיק קבלה.", "The payment processor needs a name and mobile number to issue a receipt.")}</p>
      {error && <p className="error-inline">{error}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy}>
        {busy ? t("פותח את עמוד התשלום…", "Opening the payment page…") : t("המשך לתשלום", "Continue to payment")}
      </button>
    </form>
  );
}
