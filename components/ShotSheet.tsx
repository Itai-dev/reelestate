"use client";

import { useRef, useState } from "react";
import { ASPECTS, LIGHTS, MOTIONS, ROOMS, type Aspect, type LightId, type MotionId } from "@/lib/presets";
import { coverRect } from "@/lib/image";
import Sheet from "./Sheet";
import { statusLine } from "./ShotCard";
import { IconArrow, IconTrash } from "./Icons";
import { promptOf, type Shot } from "./types";
import Thinking from "./Thinking";
import { useLang, useT } from "@/components/Lang";
import { label, type T } from "@/lib/i18n";

type Props = {
  open: boolean;
  shot: Shot;
  index: number;
  count: number;
  aspect: Aspect;
  img: string;
  vid?: string;
  stale: boolean;
  live: boolean;
  canGenerate: boolean;
  style?: string;
  onChange: (patch: Partial<Shot>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onGenerate: () => void;
  onEdit: (prompt: string, label: string) => void;
  onPickVersion: (url: string) => void;
  editCost: string;
  others: { id: string; img: string; room: string }[];
  deriving: string | null;
  onDerive: (kind: "model" | "site") => void;
  renderCost: string;
  onClose: () => void;
};

const quick = (t: T): { label: string; prompt: string }[] => [
  { label: t("שעת זהב", "Golden hour"), prompt: "Relight the scene to golden-hour sunset: warm, low sunlight through the windows and a warm sky." },
  { label: t("ערב, אורות דולקים", "Evening, lights on"), prompt: "Make it blue-hour evening: dusky sky outside and warm interior lights turned on." },
  { label: t("שמיים כחולים", "Blue sky"), prompt: "Make the sky outside a clear bright blue with a few soft clouds." },
  { label: t("בלי בלגן", "No clutter"), prompt: "Remove clutter and small loose items from surfaces so the space looks clean and staged." },
  { label: t("יותר צמחייה", "More greenery"), prompt: "Add a few lush green potted plants that suit the space." },
];

export default function ShotSheet(p: Props) {
  const [view, setView] = useState<"video" | "frame">("video");
  const t = useT();
  return (
    <Sheet open={p.open} onClose={p.onClose} title={t(`צילום ${p.index + 1}`, `Shot ${p.index + 1}`)} wide>
      <Body {...p} view={view} setView={setView} />
    </Sheet>
  );
}

function Body(p: Props & { view: "video" | "frame"; setView: (v: "video" | "frame") => void }) {
  const { shot } = p;
  const t = useT();
  const lang = useLang();
  const src = p.vid ?? shot.videoUrl;
  const showVideo = Boolean(src) && shot.status === "done" && p.view === "video";
  const busy = shot.status === "preparing" || shot.status === "queued" || shot.status === "rendering";

  return (
    <div className="ed">
      <div className="ed-media">
        {showVideo ? (
          <video src={src} muted loop autoPlay playsInline className="ed-video" style={{ aspectRatio: `${ASPECTS[p.aspect].w} / ${ASPECTS[p.aspect].h}` }} />
        ) : (
          <Frame shot={shot} aspect={p.aspect} img={p.img} onFocus={(fx, fy) => p.onChange({ fx, fy })} />
        )}
        {src && shot.status === "done" ? (
          <div className="pills" role="tablist" aria-label={t("תצוגה", "View")}>
            <button role="tab" aria-selected={p.view === "video"} onClick={() => p.setView("video")}>
              {t("וידאו", "Video")}
            </button>
            <button role="tab" aria-selected={p.view === "frame"} onClick={() => p.setView("frame")}>
              {t("מסגור", "Framing")}
            </button>
          </div>
        ) : (
          <p className="hint">{t("גררו על התמונה כדי לבחור מה ייכנס לפריים", "Drag on the photo to choose what's in the frame")}</p>
        )}
      </div>

      <div className="ed-controls">
        {(shot.versions?.length ?? 0) > 1 && (
          <div className="versions" aria-label={t("גרסאות של הקליפ", "Clip versions")}>
            {shot.versions!.map((v, i) => (
              <button key={v.url} type="button" className="chip" aria-pressed={shot.videoUrl === v.url} onClick={() => p.onPickVersion(v.url)} disabled={busy}>
                {i === 0 ? t("מקור", "Original") : v.label}
              </button>
            ))}
          </div>
        )}

        <section className="ed-group" aria-labelledby="ed-room">
          <h3 id="ed-room">{t("איזה חלל זה", "Which space is this")}</h3>
          <div className="chips">
            {ROOMS.map((r) => (
              <button
                key={r.id}
                type="button"
                className="chip"
                aria-pressed={shot.room === r.id}
                onClick={() => p.onChange({ room: r.id, motion: r.motion })}
              >
                {label(lang, r)}
              </button>
            ))}
          </div>
        </section>

        {!shot.endId && (
          <>
        <section className="ed-group" aria-labelledby="ed-motion">
          <h3 id="ed-motion">{t("תנועת מצלמה", "Camera motion")}</h3>
          <div className="chips">
            {(Object.keys(MOTIONS) as MotionId[]).map((m) => (
              <button key={m} type="button" className="chip" aria-pressed={shot.motion === m} onClick={() => p.onChange({ motion: m })}>
                {label(lang, MOTIONS[m])}
              </button>
            ))}
          </div>
        </section>

        <section className="ed-group" aria-labelledby="ed-light">
          <h3 id="ed-light">{t("אור", "Light")}</h3>
          <div className="lights">
            {(Object.keys(LIGHTS) as LightId[]).map((l) => (
              <button key={l} type="button" className="light" aria-pressed={shot.light === l} onClick={() => p.onChange({ light: l })}>
                <span className="sky" style={{ background: `linear-gradient(180deg, ${LIGHTS[l].sky[0]}, ${LIGHTS[l].sky[1]})` }} />
                {label(lang, LIGHTS[l])}
              </button>
            ))}
          </div>
        </section>

        <label className="toggle">
          <span>
            <b>{t("תנועה עדינה בחלל", "Subtle motion in the space")}</b>
            <small>{t("וילונות וצמחים זזים ברוח", "Curtains and plants move in the breeze")}</small>
          </span>
          <input type="checkbox" role="switch" checked={shot.life} onChange={(e) => p.onChange({ life: e.target.checked })} />
        </label>

          </>
        )}

        <details className="prompt">
          <summary>{t("ההנחיה המלאה (למתקדמים)", "Full prompt (advanced)")}{shot.customPrompt ? t(" (נערך ידנית)", " (edited manually)") : ""}</summary>
          <textarea dir="ltr" rows={5} value={promptOf(shot, p.style)} onChange={(e) => p.onChange({ customPrompt: e.target.value })} />
          <div className="prompt-foot">
            <span>{t("באנגלית עובד הכי טוב.", "English works best.")}</span>
            {shot.customPrompt && (
              <button type="button" className="link" onClick={() => p.onChange({ customPrompt: undefined })}>
                {t("חזרה לפרומפט האוטומטי", "Back to the automatic prompt")}
              </button>
            )}
          </div>
        </details>

        {p.others.length > 0 && (
          <details className="prompt" open={Boolean(shot.endId)}>
            <summary>{t("מעבר לתמונה אחרת", "Transition into another image")}</summary>
            <p className="fine">
              {t(
                "הקליפ מתחיל בתמונה הזו ומסתיים בתמונה שבוחרים: תוכנית שהופכת לחדר, מגרש שהופך לבניין, לפני ואחרי.",
                "The clip starts on this image and ends on the one you choose: a plan that becomes a room, a plot that becomes a building, before and after.",
              )}
            </p>
            <div className="ends">
              <button type="button" className="chip" aria-pressed={!shot.endId} onClick={() => p.onChange({ endId: undefined })}>
                {t("בלי מעבר", "No transition")}
              </button>
              {p.others.map((o) => (
                <button key={o.id} type="button" className="end" aria-pressed={shot.endId === o.id} aria-label={label(lang, ROOMS.find((r) => r.id === o.room) ?? ROOMS[0])} onClick={() => p.onChange({ endId: o.id, customPrompt: undefined })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={o.img} alt="" />
                </button>
              ))}
            </div>
          </details>
        )}

        {p.canGenerate && (shot.room === "exterior" || shot.room === "area") && !shot.endId && (
          <details className="prompt">
            <summary>{t("עוד צילומים מהתמונה הזו", "More shots from this image")}</summary>
            <p className="fine">
              {t("מהחזית נוצרת תמונה חדשה שמתווספת לסרטון כצילום.", "A new image is made from the facade and added to the video as a shot.")}
              {p.renderCost && ` ${p.renderCost}.`}
            </p>
            <div className="ed-tools">
              <button type="button" className="btn btn-quiet btn-small" disabled={Boolean(p.deriving)} onClick={() => p.onDerive("model")}>
                {p.deriving === "model" ? t("יוצר מודל…", "Making the model…") : t("מודל אדריכלי של הבניין", "Architectural model of the building")}
              </button>
              <button type="button" className="btn btn-quiet btn-small" disabled={Boolean(p.deriving)} onClick={() => p.onDerive("site")}>
                {p.deriving === "site" ? t("יוצר אתר בנייה…", "Making the building site…") : t("מאתר בנייה לבניין גמור", "From building site to finished building")}
              </button>
            </div>
          </details>
        )}

        <div className={`ed-status${shot.status === "error" ? " is-error" : ""}`} aria-live="polite">
          {busy && <span className="spinner" aria-hidden />}
          <span>
            <b>{statusLine(shot, p.stale, p.live, t)}</b>
            {shot.status === "rendering" && <small>{t("לוקח בין דקה לחמש דקות, לפי האיכות.", "Takes one to five minutes, depending on quality.")}</small>}
            {shot.status === "error" && shot.error && <small>{shot.error}</small>}
            {p.stale && <small>{t("הווידאו נוצר לפני השינוי האחרון.", "The video was created before the latest change.")}</small>}
          </span>
          {p.canGenerate && !busy && (
            <button type="button" className="btn btn-dark btn-small" onClick={p.onGenerate}>
              {shot.status === "done" ? t("יצירה מחדש", "Regenerate") : shot.status === "error" ? t("ניסיון נוסף", "Try again") : t("יצירת וידאו לחלל", "Create video for this space")}
            </button>
          )}
        </div>

        <div className="ed-tools">
          <button type="button" className="btn btn-quiet btn-small" onClick={() => p.onMove(-1)} disabled={p.index === 0}>
            <IconArrow className="flip" /> {t("מוקדם יותר", "Earlier")}
          </button>
          <button type="button" className="btn btn-quiet btn-small" onClick={() => p.onMove(1)} disabled={p.index === p.count - 1}>
            <IconArrow /> {t("מאוחר יותר", "Later")}
          </button>
          <button type="button" className="btn btn-quiet btn-small is-danger" onClick={p.onRemove}>
            <IconTrash /> {t("מחיקה", "Delete")}
          </button>
        </div>
      </div>
    </div>
  );
}

// The photo with the output frame drawn on it. Drag to move the frame.
function Frame(p: { shot: Shot; aspect: Aspect; img: string; onFocus: (fx: number, fy: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { shot } = p;
  const out = ASPECTS[p.aspect];
  const r = coverRect(shot.imgW, shot.imgH, out.w, out.h, shot.fx, shot.fy);
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  const fromEvent = (e: React.PointerEvent) => {
    const box = ref.current!.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    const fy = Math.min(1, Math.max(0, (e.clientY - box.top) / box.height));
    p.onFocus(Math.round(fx * 100) / 100, Math.round(fy * 100) / 100);
  };

  return (
    <div
      ref={ref}
      className="frame"
      style={{
        aspectRatio: `${shot.imgW} / ${shot.imgH}`,
        width: `min(100%, ${((46 * shot.imgW) / shot.imgH).toFixed(1)}vh)`,
        touchAction: r.h >= shot.imgH - 1 ? "pan-y" : r.w >= shot.imgW - 1 ? "pan-x" : "none",
      }}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture?.(e.pointerId);
        fromEvent(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons) fromEvent(e);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.img} alt="" draggable={false} />
      <div className="frame-window" style={{ left: pct(r.x, shot.imgW), top: pct(r.y, shot.imgH), width: pct(r.w, shot.imgW), height: pct(r.h, shot.imgH) }} />
    </div>
  );
}

function EditBox(p: { shot: Shot; busy: boolean; cost: string; onEdit: (prompt: string, label: string) => void; onPick: (url: string) => void }) {
  const [text, setText] = useState("");
  const t = useT();
  const { shot } = p;
  const send = (prompt: string, label: string) => {
    if (!prompt.trim() || p.busy) return;
    p.onEdit(prompt.trim(), label);
    setText("");
  };
  return (
    <section className="editbox" aria-labelledby="ed-edit">
      <h3 id="ed-edit">{t("שינוי בקליפ", "Edit the clip")}</h3>
      <p className="fine">{t(`כותבים מה לשנות, והקליפ נערך בלי לאבד את התנועה. ${p.cost} לכל שינוי, וכל הגרסאות נשמרות.`, `Describe what to change and the clip is edited without losing its motion. ${p.cost} per change, and every version is kept.`)}</p>
      {p.busy ? (
        <Thinking
          lines={[t(`מבצע: ${shot.editLabel ?? "שינוי"}`, `Applying: ${shot.editLabel ?? "change"}`), t("שומר על הקירות, הנוף ותנועת המצלמה", "Keeping the walls, the view and the camera motion"), t("בדרך כלל פחות מדקה", "Usually under a minute")]}
        />
      ) : (
        <>
          <div className="chips">
            {quick(t).map((q) => (
              <button key={q.label} type="button" className="chip" onClick={() => send(q.prompt, q.label)}>
                {q.label}
              </button>
            ))}
          </div>
          <form
            className="editbox-form"
            onSubmit={(e) => {
              e.preventDefault();
              send(text, text.slice(0, 24));
            }}
          >
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("למשל: תחליף את הספה לספה ירוקה", "e.g. swap the sofa for a green one")} aria-label={t("מה לשנות", "What to change")} />
            <button type="submit" className="btn btn-dark btn-small" disabled={!text.trim()}>
              {t("שינוי", "Apply")}
            </button>
          </form>
        </>
      )}
      {shot.editError && <p className="error-inline">{shot.editError}</p>}
      {(shot.versions?.length ?? 0) > 1 && (
        <div className="versions" aria-label={t("גרסאות", "Versions")}>
          {shot.versions!.map((v, i) => (
            <button key={v.url} type="button" className="chip" aria-pressed={shot.videoUrl === v.url} onClick={() => p.onPick(v.url)} disabled={p.busy}>
              {i === 0 ? t("מקור", "Original") : v.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
