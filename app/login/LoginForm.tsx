"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { SB_ANON, SB_URL } from "@/lib/sb-public";
import { useT } from "@/components/Lang";

export default function LoginForm({ next }: { next: string }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("sending");
    const sb = createBrowserClient(SB_URL, SB_ANON);
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setError(error.status === 429 ? t("נשלחו יותר מדי קישורים. נסו שוב בעוד כמה דקות.", "Too many links were sent. Try again in a few minutes.") : error.message);
      setState("error");
    } else setState("sent");
  };

  if (state === "sent")
    return (
      <div className="panel">
        <h2>{t("בדקו את המייל", "Check your email")}</h2>
        <p>
          {t("שלחנו קישור התחברות ל-", "We sent a sign-in link to ")}
          <b dir="ltr">{email}</b>
          {t(". אפשר לסגור את הלשונית הזו.", ". You can close this tab.")}
        </p>
        <button type="button" className="link" onClick={() => setState("idle")}>
          {t("לא הגיע? שליחה מחדש", "Didn't arrive? Send again")}
        </button>
      </div>
    );

  return (
    <form className="panel form" onSubmit={submit}>
      <label className="field">
        <span>{t("מייל", "Email")}</span>
        <input type="email" dir="ltr" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      {state === "error" && <p className="error-inline">{error}</p>}
      <button className="btn btn-primary" type="submit" disabled={state === "sending"}>
        {state === "sending" ? t("שולח…", "Sending…") : t("שליחת קישור התחברות", "Send sign-in link")}
      </button>
    </form>
  );
}
