"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/Lang";

export default function CancelButton({ until }: { until: string }) {
  const router = useRouter();
  const t = useT();
  const [step, setStep] = useState<"idle" | "confirm" | "busy">("idle");
  const [error, setError] = useState("");

  const cancel = async () => {
    setStep("busy");
    const r = await fetch("/api/billing/cancel", { method: "POST" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      setError(d.error || t("הביטול נכשל", "Cancellation failed"));
      setStep("confirm");
      return;
    }
    router.refresh();
  };

  if (step === "idle")
    return (
      <button type="button" className="link" onClick={() => setStep("confirm")}>
        {t("ביטול המנוי", "Cancel subscription")}
      </button>
    );
  return (
    <div className="confirm" role="alertdialog" aria-label={t("אישור ביטול", "Confirm cancellation")}>
      <p>
        {t(
          `החיוב החודשי ייעצר. הקרדיטים שנשארו זמינים עד ${until}.`,
          `Monthly billing will stop. Your remaining credits stay available until ${until}.`,
        )}
      </p>
      {error && <p className="error-inline">{error}</p>}
      <div className="row-actions">
        <button type="button" className="btn btn-outline btn-small" onClick={cancel} disabled={step === "busy"}>
          {step === "busy" ? t("מבטל…", "Cancelling…") : t("כן, לבטל", "Yes, cancel")}
        </button>
        <button type="button" className="link" onClick={() => setStep("idle")}>
          {t("השארת המנוי", "Keep subscription")}
        </button>
      </div>
    </div>
  );
}
