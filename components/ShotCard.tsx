"use client";

import { ASPECTS, LIGHTS, MOTIONS, roomById, type Aspect } from "@/lib/presets";
import { coverRect } from "@/lib/image";
import { label, type T } from "@/lib/i18n";
import { IconAlert, IconCheck } from "./Icons";
import { useLang, useT } from "./Lang";
import type { Shot } from "./types";

type Props = {
  shot: Shot;
  index: number;
  aspect: Aspect;
  img: string;
  vid?: string;
  stale: boolean;
  onOpen: () => void;
};

// Where the photo sits inside a box of the output's proportions, so the card
// shows exactly the frame the reel will use.
export function objectPosition(shot: Shot, aspect: Aspect) {
  const out = ASPECTS[aspect];
  const r = coverRect(shot.imgW, shot.imgH, out.w, out.h, shot.fx, shot.fy);
  const px = shot.imgW - r.w > 1 ? (r.x / (shot.imgW - r.w)) * 100 : 50;
  const py = shot.imgH - r.h > 1 ? (r.y / (shot.imgH - r.h)) * 100 : 50;
  return `${px.toFixed(1)}% ${py.toFixed(1)}%`;
}

export function statusLine(shot: Shot, stale: boolean, live: boolean, t: T = (he) => he) {
  switch (shot.status) {
    case "preparing":
      return t("מעלה את התמונה", "Uploading the photo");
    case "queued":
      return shot.position ? t(`בתור, מקום ${shot.position}`, `In the queue, position ${shot.position}`) : t("בתור ליצירה", "In the queue");
    case "rendering":
      return t("יוצר וידאו", "Creating the video");
    case "error":
      return t("היצירה נכשלה", "Generation failed");
    case "done":
      return stale ? t("ההגדרות השתנו מאז", "Settings changed since") : t("וידאו מוכן", "Video ready");
    default:
      return live ? t("עוד אין וידאו", "No video yet") : t("תצוגה מקדימה", "Preview");
  }
}

export default function ShotCard({ shot, index, aspect, img, vid, stale, onOpen }: Props) {
  const t = useT();
  const lang = useLang();
  const busy = shot.status === "preparing" || shot.status === "queued" || shot.status === "rendering";
  const room = roomById(shot.room);
  const src = vid ?? shot.videoUrl;
  return (
    <button type="button" className="card" onClick={onOpen} aria-label={t(`צילום ${index + 1}: ${room.he}. לעריכה`, `Shot ${index + 1}: ${room.eng}. Edit`)}>
      <span className="card-media" style={{ aspectRatio: `${ASPECTS[aspect].w} / ${ASPECTS[aspect].h}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img} alt="" draggable={false} style={{ objectPosition: objectPosition(shot, aspect) }} />
        {src && shot.status === "done" && <video src={src} muted loop autoPlay playsInline className="card-video" />}
        {shot.render && <span className="card-render">{t("הדמיה", "Render")}</span>}
        <span className="card-num" aria-hidden>
          {index + 1}
        </span>
        {(busy || shot.status === "done" || shot.status === "error") && (
          <span className={`card-badge${shot.status === "error" ? " is-error" : ""}${stale ? " is-stale" : ""}`}>
            {busy ? <span className="spinner" aria-hidden /> : shot.status === "error" || stale ? <IconAlert /> : <IconCheck />}
            {busy ? (shot.status === "queued" ? t("בתור", "Queued") : t("יוצר", "Creating")) : shot.status === "error" ? t("נכשל", "Failed") : stale ? t("לא מעודכן", "Outdated") : t("וידאו", "Video")}
          </span>
        )}
      </span>
      <span className="card-text">
        <b>{room.id === "other" ? t("חלל", "Space") : label(lang, room)}</b>
        <span>
          {shot.endId ? t("מעבר לתמונה אחרת", "Transition into another image") : <>{label(lang, MOTIONS[shot.motion])}, {label(lang, LIGHTS[shot.light])}</>}
        </span>
      </span>
    </button>
  );
}
