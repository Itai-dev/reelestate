"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/Lang";

type Props = { name: string; color: string; onLogo: (blob: Blob) => void };

const STYLES = ["mark", "serif", "frame"] as const;
type Style = (typeof STYLES)[number];

const SANS = '"Heebo", "Assistant", "Rubik", Arial, sans-serif';
const SERIF = '"Frank Ruhl Libre", "David Libre", "Times New Roman", serif';

// A wordmark for a client with no logo: the name, an optional second line, three looks.
// Drawn on a transparent canvas so it sits on the clips and on the end card.
function draw(c: HTMLCanvasElement, style: Style, name: string, sub: string, color: string) {
  const W = (c.width = 1200);
  const H = (c.height = 800);
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, W, H);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = g.strokeStyle = color;
  const fit = (font: (px: number) => string, text: string, max: number, start: number) => {
    let px = start;
    do {
      g.font = font(px);
      px -= 4;
    } while (g.measureText(text).width > max && px > 24);
  };
  const subLine = (y: number) => {
    if (!sub) return;
    g.font = `500 44px ${SANS}`;
    try {
      (g as unknown as { letterSpacing: string }).letterSpacing = "10px";
    } catch {}
    g.fillText(sub.toUpperCase(), W / 2, y);
    try {
      (g as unknown as { letterSpacing: string }).letterSpacing = "0px";
    } catch {}
  };
  if (style === "mark") {
    // a small roof line over the name
    g.lineWidth = 14;
    g.lineJoin = "miter";
    g.beginPath();
    g.moveTo(W / 2 - 120, 250);
    g.lineTo(W / 2, 150);
    g.lineTo(W / 2 + 120, 250);
    g.stroke();
    fit((px) => `700 ${px}px ${SANS}`, name, W - 160, 170);
    g.fillText(name, W / 2, 420);
    subLine(560);
  } else if (style === "serif") {
    fit((px) => `500 ${px}px ${SERIF}`, name, W - 160, 190);
    g.fillText(name, W / 2, 360);
    g.fillRect(W / 2 - 70, 480, 140, 6);
    subLine(560);
  } else {
    g.lineWidth = 10;
    g.strokeRect(110, 170, W - 220, H - 340);
    fit((px) => `600 ${px}px ${SANS}`, name, W - 340, 150);
    g.fillText(name, W / 2, sub ? 360 : 400);
    subLine(480);
  }
}

// The logo sits on the end card, so it starts in the colour that reads on it.
function contrast(hex: string) {
  const n = parseInt((hex || "#17181b").slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? "#17181b" : "#ffffff";
}

export default function LogoMaker(p: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(p.name);
  const [sub, setSub] = useState("");
  const [color, setColor] = useState(() => contrast(p.color));
  const [style, setStyle] = useState<Style>("mark");
  const refs = useRef<Partial<Record<Style, HTMLCanvasElement | null>>>({});

  useEffect(() => {
    if (!open) return;
    let off = false;
    const paint = () => {
      if (!off) for (const s of STYLES) if (refs.current[s]) draw(refs.current[s]!, s, name.trim() || t("שם העסק", "Business name"), sub.trim(), color);
    };
    paint();
    document.fonts?.ready.then(paint);
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, name, sub, color]);

  if (!open)
    return (
      <button
        type="button"
        className="link"
        onClick={() => {
          setName((n) => n || p.name);
          setOpen(true);
        }}
      >
        {t("אין לוגו? יוצרים אחד כאן", "No logo? Make one here")}
      </button>
    );

  return (
    <div className="lm">
      <label className="field">
        <span>{t("שם העסק או הפרויקט", "Business or project name")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
      </label>
      <label className="field">
        <span>{t("שורה שנייה (לא חובה)", "Second line (optional)")}</span>
        <input value={sub} onChange={(e) => setSub(e.target.value)} maxLength={40} placeholder={t("נדל״ן יוקרה", "Luxury real estate")} />
      </label>
      <label className="field">
        <span>{t("צבע", "Color")}</span>
        <span className="color">
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          <code dir="ltr">{color}</code>
        </span>
      </label>
      <div className="lm-styles">
        {STYLES.map((s) => (
          <button key={s} type="button" className="lm-style" style={{ background: p.color }} aria-pressed={style === s} aria-label={t(`סגנון ${STYLES.indexOf(s) + 1}`, `Style ${STYLES.indexOf(s) + 1}`)} onClick={() => setStyle(s)}>
            <canvas
              ref={(el) => {
                refs.current[s] = el;
              }}
            />
          </button>
        ))}
      </div>
      <div className="ed-tools">
        <button
          type="button"
          className="btn btn-dark btn-small"
          disabled={!name.trim()}
          onClick={() =>
            refs.current[style]?.toBlob((b) => {
              if (b) p.onLogo(b);
              setOpen(false);
            }, "image/png")
          }
        >
          {t("שימוש בלוגו הזה", "Use this logo")}
        </button>
        <button type="button" className="btn btn-quiet btn-small" onClick={() => setOpen(false)}>
          {t("ביטול", "Cancel")}
        </button>
      </div>
    </div>
  );
}
