import type { Metadata } from "next";
import Link from "next/link";
import { BUSINESS, hasContact } from "@/lib/business";
import { getT } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("יצירת קשר — Reel Estate", "Contact — Reel Estate") };
}

// Where customers reach the business: support, billing questions and
// cancellations. The details come from lib/business.ts.
export default async function ContactPage() {
  const t = await getT();
  const b = BUSINESS;
  const phoneDigits = b.phone.replace(/\D/g, "");
  const whatsapp = phoneDigits.startsWith("0") ? `972${phoneDigits.slice(1)}` : phoneDigits;
  return (
    <main className="page narrow legal">
      <h1>{t("יצירת קשר", "Contact")}</h1>
      <p>
        {t(
          "לשאלות על השירות, על חיוב או על קרדיטים, ולביטול מנוי או עסקה.",
          "For questions about the service, a charge or credits, and to cancel a subscription or a purchase.",
        )}
      </p>
      {hasContact() ? (
        <ul>
          {b.email && (
            <li>
              {t("מייל: ", "Email: ")}
              <a href={`mailto:${b.email}`} dir="ltr">
                {b.email}
              </a>
            </li>
          )}
          {b.phone && (
            <li>
              {t("טלפון ווואטסאפ: ", "Phone and WhatsApp: ")}
              <a href={`https://wa.me/${whatsapp}`} dir="ltr">
                {b.phone}
              </a>
            </li>
          )}
        </ul>
      ) : (
        <p>{t("פרטי הקשר יופיעו כאן בקרוב.", "Contact details will appear here soon.")}</p>
      )}
      <p>
        {t("אפשר גם לבטל מנוי בעצמכם בעמוד ", "You can also cancel a subscription yourself on the ")}
        <Link href="/account">{t("החשבון", "account")}</Link>
        {t(". ", " page. ")}
        {t("תנאי הביטול וההחזרים מפורטים ב", "Cancellation and refund terms are in the ")}
        <Link href="/terms#cancel">{t("תנאי השימוש", "Terms of Use")}</Link>.
      </p>
      {(b.owner || b.businessId) && (
        <p className="fine">
          {[b.owner, t(b.status, b.statusEn), b.businessId && t(`מספר ${b.businessId}`, `no. ${b.businessId}`), t(b.address, b.addressEn)].filter(Boolean).join(", ")}
        </p>
      )}
    </main>
  );
}
