"use client";

import { useState } from "react";
import type { Brand } from "@/lib/brand";
import { fontStack } from "@/lib/brand";
import Thinking from "./Thinking";
import { useT } from "@/components/Lang";

type Props = {
  brand: Brand | null;
  logoUrl?: string;
  busy: boolean;
  error: string;
  canRead: boolean;
  onRead: (url: string) => void;
  onChange: (patch: Partial<Brand>) => void;
  onRemove: () => void;
  onLogo: (f: File) => void;
};


export default function BrandPanel(p: Props) {
  const [url, setUrl] = useState("");
  const t = useT();
  const b = p.brand;
  return (
    <div className="brand-panel">
      <form
        className="brand-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) p.onRead(url.trim());
        }}
      >
        <label className="field">
          <span>{t("כתובת האתר", "Website address")}</span>
          <input dir="ltr" inputMode="url" autoCapitalize="none" placeholder="yourcompany.co.il" value={url} onChange={(e) => setUrl(e.target.value)} disabled={p.busy} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={p.busy || !url.trim() || !p.canRead}>
          {b ? t("קריאה מחדש", "Read again") : t("הבאת המיתוג", "Get the branding")}
        </button>
      </form>
      {!p.canRead && <p className="fine">{t("קריאת מותג מאתר זמינה אחרי התחברות.", "Reading a brand from a website is available after signing in.")}</p>}
      {p.error && <p className="error-inline">{p.error}</p>}

      {p.busy && (
        <Thinking
          lines={[t("פותח את האתר", "Opening the website"), t("אוסף לוגו, צבעים ופונטים", "Collecting the logo, colors and fonts"), t("מסתכל על התמונות באתר", "Looking at the photos on the site"), t("מנסח את שפת הצילום של המותג", "Defining the brand's photography style"), t("כמעט מוכן", "Almost ready")]}
        />
      )}

      {!p.busy && !b && (
        <p className="brand-empty">
          {t("מדביקים קישור לאתר החברה, ואנחנו מביאים את הלוגו, הצבעים, הפונטים ושפת הצילום. הסרטון ייצא בשפה של המותג.", "Paste a link to the company website and we'll bring in the logo, colors, fonts and photography style. The video will come out in the brand's look.")}
        </p>
      )}

      {!p.busy && b && (
        <div className="kit">
          <div className="kit-card" style={{ background: b.colors.primary, color: luma(b.colors.primary) }}>
            {p.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.logoUrl} alt={t(`הלוגו של ${b.name}`, `${b.name} logo`)} />
            ) : (
              <b style={{ fontFamily: fontStack(b.fonts.heading, b.fonts.headingKind) }}>{b.name}</b>
            )}
            <span dir="ltr">{b.host}</span>
          </div>

          {b.vibe.length > 0 && (
            <div className="kit-row">
              <h3>{t("הווייב", "The vibe")}</h3>
              <div className="chips">
                {b.vibe.map((v) => (
                  <span key={v} className="chip is-static">
                    {v}
                  </span>
                ))}
              </div>
              {b.tone && <p className="fine">{b.tone}</p>}
            </div>
          )}

          <div className="kit-row">
            <h3>{t("צבעים", "Colors")}</h3>
            <div className="swatches">
              {b.colors.palette.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="swatch"
                  aria-pressed={b.colors.primary === c}
                  aria-label={t(`צבע ראשי ${c}`, `Primary color ${c}`)}
                  style={{ background: c }}
                  onClick={() => p.onChange({ colors: { ...b.colors, primary: c } })}
                />
              ))}
              <label className="swatch swatch-pick" aria-label={t("צבע אחר", "Another color")}>
                <input type="color" value={b.colors.primary} onChange={(e) => p.onChange({ colors: { ...b.colors, primary: e.target.value } })} />+
              </label>
            </div>
            <p className="fine">{t("הצבע המסומן צובע את כרטיס הסיום ואת הסימון ליד שם החלל.", "The selected color is used for the end card and the accent next to the space name.")}</p>
          </div>

          <div className="kit-row">
            <h3>{t("פונטים", "Fonts")}</h3>
            <p className="kit-font" style={{ fontFamily: fontStack(b.fonts.heading, b.fonts.headingKind) }}>
              {b.name}
            </p>
            <p className="fine" dir="ltr">
              {[b.fonts.heading, b.fonts.body].filter((f, i, a) => f && a.indexOf(f) === i).join(" · ") || "—"}
            </p>
            <p className="fine">{t("פונט שלא זמין בעברית או ב-Google Fonts מוחלף בפונט עברי מאותו סגנון.", "A font that isn't available in Hebrew or on Google Fonts is replaced with a Hebrew font in the same style.")}</p>
          </div>

          {b.images.length > 0 && (
            <div className="kit-row">
              <h3>{t("שפת הצילום", "Photography style")}</h3>
              <div className="kit-images">
                {b.images.slice(0, 4).map((src) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
                ))}
              </div>
              {b.photoStyle && (
                <p className="fine" dir="ltr">
                  {b.photoStyle}
                </p>
              )}
            </div>
          )}

          <label className="toggle">
            <span>
              <b>{t("וידאו בשפת הצילום של המותג", "Video in the brand's photography style")}</b>
              <small>{t("האור, הצבע והאווירה נכנסים לווידאו", "The light, color and mood carry into the video")}</small>
            </span>
            <input type="checkbox" role="switch" checked={b.applyPrompt} onChange={(e) => p.onChange({ applyPrompt: e.target.checked })} />
          </label>
          <label className="toggle">
            <span>
              <b>{t("גוון צבע של המותג", "Brand color grade")}</b>
              <small>{t("חם או קר, רווי או עדין, על כל ה-⁠Reel", "Warm or cool, saturated or soft, across the whole Reel")}</small>
            </span>
            <input type="checkbox" role="switch" checked={b.applyGrade} onChange={(e) => p.onChange({ applyGrade: e.target.checked })} />
          </label>

          <div className="ed-tools">
            <label className="btn btn-quiet btn-small">
              <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" hidden onChange={(e) => e.target.files?.[0] && p.onLogo(e.target.files[0])} />
              {t("החלפת לוגו", "Replace logo")}
            </label>
            <button type="button" className="btn btn-quiet btn-small is-danger" onClick={p.onRemove}>
              {t("הסרת המותג", "Remove brand")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function luma(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? "#17181b" : "#fff";
}
