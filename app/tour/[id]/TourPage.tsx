"use client";

import TourViewer from "@/components/TourViewer";
import { LangSwitch, useT } from "@/components/Lang";
import type { SharedTour } from "./page";

// The page a buyer opens: the tour fills the screen, with the project's name,
// logo and a way to get in touch. Only what the owner entered is shown.
export default function TourPage({ tour }: { tour: SharedTour }) {
  const t = useT();
  const tel = tour.phone.replace(/[^\d+*#]/g, "");
  return (
    <main className="tour-page">
      <TourViewer spaces={tour.spaces} entry={tour.entry} plan={tour.plan} title={[tour.name, tour.location].filter(Boolean).join(" · ") || undefined}>
        {(tour.logo || tel || tour.website) && (
          <aside className="tour-cta">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {tour.logo && <img src={tour.logo} alt={tour.name} />}
            {tel ? (
              <a className="tv-pill tour-cta-main" href={`tel:${tel}`}>
                {tour.cta || t("לתיאום ביקור", "Book a viewing")} <span dir="ltr">{tour.phone}</span>
              </a>
            ) : tour.website ? (
              <a className="tv-pill tour-cta-main" href={tour.website} target="_blank" rel="noreferrer">
                {tour.cta || t("לפרטים נוספים", "More details")}
              </a>
            ) : null}
          </aside>
        )}
        <span style={{ position: "absolute", zIndex: 6, insetBlockStart: 62, insetInlineEnd: 16, fontSize: 13, opacity: 0.85, textShadow: "0 1px 8px rgba(0, 0, 0, 0.6)" }}>
          <LangSwitch />
        </span>
      </TourViewer>
    </main>
  );
}
