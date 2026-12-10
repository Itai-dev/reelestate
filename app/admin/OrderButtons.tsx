"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Action = { action: "approve" | "decline"; paymentId: string } | { action: "renew"; userId: string };

export default function OrderButtons(p: { main: Action; mainLabel: string; decline?: Action; askNote?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const run = async (a: Action) => {
    setBusy(true);
    setError("");
    const r = await fetch("/api/admin/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...a, note }) }).catch(() => null);
    const data = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (!r?.ok) return setError(data?.error || "הפעולה נכשלה");
    router.refresh();
  };

  return (
    <div className="row-actions">
      {p.askNote && <input aria-label="אסמכתא" placeholder="אסמכתא (לא חובה)" value={note} onChange={(e) => setNote(e.target.value)} />}
      <button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(p.main)}>
        {p.mainLabel}
      </button>
      {p.decline && (
        <button className="btn btn-outline btn-small" disabled={busy} onClick={() => run(p.decline!)}>
          ביטול ההזמנה
        </button>
      )}
      {error && <p className="error-inline">{error}</p>}
    </div>
  );
}
