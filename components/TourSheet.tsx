"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Sheet from "./Sheet";
import Thinking from "./Thinking";
import TourViewer from "./TourViewer";
import { overviewOf, type TourApi } from "./useTour";
import { MODELS, TOUR_IMAGES, roomById, type ModelKey } from "@/lib/presets";
import { CREDITS_PER_CLIP, CREDITS_PER_TOUR_IMAGE } from "@/lib/plans";
import { APPROACH, CLOSEUP, PLAN, TOUR_LIGHTS, TOUR_LIGHT_ORDER, isBusy, panoKey, sameEntry, type TourAsset, type TourLight } from "@/lib/tour";
import { IconCheck } from "./Icons";
import type { Media, Shot } from "./types";
import { useLang, useT } from "@/components/Lang";
import { label } from "@/lib/i18n";

type Props = {
  open: boolean;
  onClose: () => void;
  api: TourApi;
  shots: Shot[];
  media: Media;
  imageBlob: (id: string) => Blob | undefined;
  name: string;
  model: ModelKey;
  accounts: boolean;
  signedIn: boolean;
  balance: number;
  // the public link: who may have one, whether the account copy is up to date, and its address
  share: { user: boolean; state: "off" | "saving" | "saved" | "error"; link: string };
};

const EXTRA: TourLight[] = ["morning", "sunset", "night"];
const made = (a?: TourAsset) => Boolean(a && a.status !== "error");

// The interactive tour of a project: choose the spaces and lightings, optionally
// open from the facade, then try the result, place the labels and share a link.
export default function TourSheet(p: Props) {
  const { tour } = p.api;
  const t = useT();
  const lang = useLang();
  const [setup, setSetup] = useState(!tour);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [lights, setLights] = useState<Set<TourLight>>(new Set());
  const [entry, setEntry] = useState({ use: true, x: 0.5, y: 0.4, video: true });
  const [overview, setOverview] = useState<{ blob: Blob; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [placing, setPlacing] = useState<string | null>(null); // the space whose point on the plan is being set

  const facade = p.shots.find((s) => s.room === "exterior");

  // every space the tour can have: the project's photos (the facade opens the
  // tour instead), and spaces of the tour whose photo has since been removed
  const candidates = useMemo(() => {
    const list: { id: string; title: string; img?: string }[] = p.shots
      .filter((s) => s.room !== "exterior")
      .map((s, i) => ({ id: s.id, title: tour?.spaces.find((x) => x.id === s.id)?.title ?? (s.room === "other" ? t(`חלל ${i + 1}`, `Space ${i + 1}`) : label(lang, roomById(s.room))), img: p.media[s.id]?.img }));
    for (const s of tour?.spaces ?? []) if (!list.some((x) => x.id === s.id)) list.push({ id: s.id, title: s.title, img: undefined });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.shots, p.media, tour, lang]);

  // the form starts from the tour as it is, or from everything when there is none
  useEffect(() => {
    if (!p.open) return;
    setSetup(!tour);
    setOn(new Set(tour ? tour.spaces.map((s) => s.id) : candidates.map((c) => c.id)));
    setLights(new Set(tour ? EXTRA.filter((l) => tour.spaces.some((s) => s.panos[l])) : EXTRA));
    setEntry(tour ? { use: Boolean(tour.entry), x: tour.entry?.x ?? 0.5, y: tour.entry?.y ?? 0.4, video: tour.entry ? Boolean(tour.entry.video) : true } : { use: true, x: 0.5, y: 0.4, video: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open]);

  // the facade as the tour's opening frame, to mark the apartment on
  useEffect(() => {
    if (!p.open || !facade) return;
    const blob = p.imageBlob(facade.id);
    if (!blob) return;
    let alive = true;
    let url = "";
    overviewOf(blob, facade.fx, facade.fy)
      .then((b) => {
        if (!alive) return;
        url = URL.createObjectURL(b);
        setOverview({ blob: b, url });
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
      setOverview(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, facade?.id, facade?.fx, facade?.fy]);

  // ---------- what the chosen tour costs: only what does not exist yet ----------
  const chosen = candidates.filter((c) => on.has(c.id));
  const withEntry = Boolean(facade && overview && entry.use);
  const kept = Boolean(tour?.entry && facade && sameEntry(tour.entry, { shot: facade.id, fx: facade.fx, fy: facade.fy, x: entry.x, y: entry.y }));
  let images = 0;
  for (const c of chosen) {
    const old = tour?.spaces.find((s) => s.id === c.id);
    for (const l of ["day", ...lights] as TourLight[]) if (!made(old?.panos[l])) images++;
  }
  const flight = withEntry && entry.video;
  if (flight && !(kept && made(tour?.entry?.closeup))) images++;
  const clip = flight && !(kept && made(tour?.entry?.video)) ? 1 : 0;
  const credits = images * CREDITS_PER_TOUR_IMAGE + clip * CREDITS_PER_CLIP[p.model];
  const dollars = images * TOUR_IMAGES.pano.pricePerImage + clip * MODELS[p.model].pricePerClip;
  const costLine =
    credits === 0
      ? t("בלי עלות נוספת", "No extra cost")
      : p.accounts
        ? t(`${credits} קרדיטים${p.signedIn ? `, יתרה ${p.balance}` : ""}`, `${credits} ${credits === 1 ? "credit" : "credits"}${p.signedIn ? `, balance ${p.balance}` : ""}`)
        : t(`כ-$${dollars.toFixed(2)}`, `About $${dollars.toFixed(2)}`);

  const start = async () => {
    setStarting(true);
    try {
      await p.api.make({
        spaces: chosen.map((c) => c.id),
        lights: EXTRA.filter((l) => lights.has(l)),
        entry: withEntry && facade && overview ? { shot: facade.id, fx: facade.fx, fy: facade.fy, x: entry.x, y: entry.y, overview: overview.blob, video: entry.video } : undefined,
      });
      setSetup(false);
    } finally {
      setStarting(false);
    }
  };

  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setEntry((v) => ({ ...v, x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) }));
  };
  const nudge = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!d) return;
    e.preventDefault();
    setEntry((v) => ({ ...v, x: clamp01(v.x + d[0]), y: clamp01(v.y + d[1]) }));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.share.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* the address stays selectable in the field */
    }
  };

  let action: React.ReactNode;
  if (p.accounts && !p.signedIn && credits > 0)
    action = (
      <Link className="btn btn-primary" href="/login?next=/studio">
        {t("התחברות כדי ליצור סיור", "Sign in to create a tour")}
      </Link>
    );
  else if (p.accounts && credits > p.balance)
    action = (
      <Link className="btn btn-primary" href="/pricing">
        {t(`חסרים ${credits - p.balance} קרדיטים`, `${credits - p.balance} more ${credits - p.balance === 1 ? "credit" : "credits"} needed`)}
      </Link>
    );
  else
    action = (
      <button type="button" className="btn btn-primary" onClick={start} disabled={!chosen.length || starting}>
        {tour ? t("עדכון הסיור", "Update tour") : t("יצירת הסיור", "Create tour")}
      </button>
    );

  const { view, busy, ready, total, failed } = p.api;

  return (
    <Sheet
      open={p.open}
      onClose={p.onClose}
      title={t("סיור אינטראקטיבי", "Interactive tour")}
      wide
      footer={
        setup ? (
          <div className="ts-foot">
            <span className="ts-cost">{costLine}</span>
            <span className="ts-foot-actions">
              {tour && (
                <button type="button" className="btn btn-quiet" onClick={() => setSetup(false)}>
                  {t("ביטול", "Cancel")}
                </button>
              )}
              {action}
            </span>
          </div>
        ) : undefined
      }
    >
      {setup ? (
        <div className="ts">
          <p className="sheet-lead">
            {t("מהתמונות של הנכס נבנה סיור שהקונים מסתובבים בו בעצמם: מבט 360° בכל חלל, תוויות שמובילות מחלל לחלל ותצוגת תאורה מבוקר עד לילה. בסוף מקבלים קישור לשיתוף.", "We turn the property's photos into a tour buyers walk through on their own: a 360° view of every space, labels that lead from one space to the next, and a lighting preview from morning to night. You get a link to share at the end.")}
          </p>

          <h3>{t("החללים בסיור", "Spaces in the tour")}</h3>
          {candidates.length ? (
            <ul className="ts-spaces">
              {candidates.map((c) => (
                <li key={c.id}>
                  <label className="toggle">
                    <span className="ts-space">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {c.img ? <img src={c.img} alt="" /> : <i aria-hidden />}
                      <b>{c.title}</b>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={on.has(c.id)}
                      onChange={(e) =>
                        setOn((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(c.id);
                          else next.delete(c.id);
                          return next;
                        })
                      }
                    />
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="fine">{t("בפרויקט יש רק תמונת חזית. מוסיפים תמונות של חללי הפנים כדי לבנות מהן סיור.", "This project only has an exterior photo. Add photos of the interior spaces to build a tour from them.")}</p>
          )}

          <h3>{t("תאורה", "Lighting")}</h3>
          <div className="chips">
            <span className="chip is-static">{t("יום", "Day")}</span>
            {EXTRA.map((l) => (
              <button
                key={l}
                type="button"
                className="chip"
                aria-pressed={lights.has(l)}
                onClick={() =>
                  setLights((prev) => {
                    const next = new Set(prev);
                    if (next.has(l)) next.delete(l);
                    else next.add(l);
                    return next;
                  })
                }
              >
                {label(lang, TOUR_LIGHTS[l])}
              </button>
            ))}
          </div>
          <p className="fine">{t("כל תאורה היא תמונת 360° נוספת לכל חלל. החדר עצמו לא משתנה, רק האור.", "Each lighting is one more 360° image per space. The room itself doesn't change, only the light.")}</p>

          {facade && (
            <>
              <h3>{t("כניסה מהחזית", "Entry from the exterior")}</h3>
              <label className="toggle">
                <span>
                  <b>{t("הסיור נפתח בבניין", "The tour opens at the building")}</b>
                  <small>{t("הקונה לוחץ על הדירה ונכנס אליה", "The buyer clicks the apartment to step inside")}</small>
                </span>
                <input type="checkbox" role="switch" checked={entry.use} onChange={(e) => setEntry({ ...entry, use: e.target.checked })} />
              </label>
              {entry.use && (
                <>
                  <div className="ts-pick" onClick={pick}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {overview && <img src={overview.url} alt={t("חזית הבניין", "The building exterior")} draggable={false} />}
                    <button
                      type="button"
                      className="ts-pin"
                      style={{ left: `${entry.x * 100}%`, top: `${entry.y * 100}%` }}
                      onKeyDown={nudge}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={t("מיקום הדירה בתמונה. מזיזים עם מקשי החיצים", "Apartment position in the photo. Move it with the arrow keys")}
                    />
                  </div>
                  <p className="fine">{t("לוחצים על הדירה בתמונה כדי לסמן אותה.", "Click the apartment in the photo to mark it.")}</p>
                  <label className="toggle">
                    <span>
                      <b>{t("מעוף מצלמה אל הדירה", "Camera flight to the apartment")}</b>
                      <small>{t("קליפ של 5 שניות מהבניין אל הדירה שסומנה, באיכות שנבחרה לסרטון", "A 5-second clip from the building to the marked apartment, at the quality chosen for the video")}</small>
                    </span>
                    <input type="checkbox" role="switch" checked={entry.video} onChange={(e) => setEntry({ ...entry, video: e.target.checked })} />
                  </label>
                </>
              )}
            </>
          )}

          <p className="fine ts-fine">
            {t("תמונות ה-360° נוצרות ב-AI מתוך התמונה: מה שלא נראה בה הוא השלמה ולא צילום של הנכס. לכן הסיור מסומן תמיד ״הדמיה להמחשה בלבד״.", "The 360° images are AI-generated from the photo: anything not visible in it is filled in, not a photograph of the property. That's why the tour is always marked “Render for illustration only”.")}
          </p>
        </div>
      ) : (
        tour && (
          <div className="ts">
            {view.spaces.length > 0 ? (
              <div className="ts-stage">
                <TourViewer
                  spaces={view.spaces}
                  entry={view.entry}
                  plan={view.plan}
                  title={p.name || undefined}
                  editable
                  wheel={false}
                  onLinks={p.api.setLinks}
                  onStart={p.api.setStart}
                />
              </div>
            ) : (
              <div className="ts-wait">
                {busy > 0 ? (
                  <Thinking lines={[t("יוצר מבט 360° לכל חלל", "Creating a 360° view of each space"), t("ממשיך את החדר מעבר לפריים", "Extending the room beyond the frame"), t("מחבר את קצוות התמונה", "Joining the edges of the image"), t("כל תמונה לוקחת כדקה", "Each image takes about a minute")]} progress={(ready + 0.3) / Math.max(1, total)} />
                ) : (
                  <p>{t("עוד אין חלל מוכן בסיור.", "No space in the tour is ready yet.")}</p>
                )}
              </div>
            )}

            {view.spaces.length > 0 && busy > 0 && <Thinking compact lines={[t(`יוצר עוד ${busy} חלקים של הסיור`, `Creating ${busy} more ${busy === 1 ? "part" : "parts"} of the tour`), t("אפשר לסגור את המסך, היצירה ממשיכה", "You can close this screen, the work continues")]} progress={(ready + 0.3) / Math.max(1, total)} />}
            {view.spaces.length > 0 && (
              <p className="fine">
                {t("גוררים כל תווית אל הפתח שמוביל לחלל שלה. ״זה המבט הראשון״ קובע לאן מסתכלים כשנכנסים לחלל.", "Drag each label to the doorway that leads to its space. “Set as first view” sets where visitors look when they enter the space.")}
              </p>
            )}

            <ul className="ts-status">
              {tour.spaces.map((s) => (
                <li key={s.id}>
                  <b>{s.title}</b>
                  <span className="ts-chips">
                    {TOUR_LIGHT_ORDER.filter((l) => s.panos[l]).map((l) => (
                      <Part key={l} label={label(lang, TOUR_LIGHTS[l])} asset={s.panos[l]!} onAgain={() => p.api.again(panoKey(s.id, l))} />
                    ))}
                  </span>
                </li>
              ))}
              {tour.entry?.video && (
                <li>
                  <b>{t("כניסה מהחזית", "Entry from the exterior")}</b>
                  <span className="ts-chips">
                    {tour.entry.closeup && <Part label={t("מבט קרוב", "Close-up")} asset={tour.entry.closeup} onAgain={() => p.api.again(CLOSEUP)} />}
                    <Part label={t("מעוף מצלמה", "Camera flight")} asset={tour.entry.video} onAgain={() => p.api.again(APPROACH)} />
                  </span>
                </li>
              )}
            </ul>
            {failed > 0 && <p className="fine">{t("יצירה שנכשלה לא מחויבת. ״ניסיון נוסף״ יוצר את החלק שוב.", "A failed generation isn't charged. “Try again” creates the part again.")}</p>}

            <div className="ts-plan">
              <h3>{t("תוכנית הדירה כמפה", "The floor plan as a map")}</h3>
              {!tour.plan ? (
                <>
                  <p className="fine">{t("מעלים את תוכנית הדירה ומסמנים עליה כל חלל. בסיור היא הופכת למפה: לחיצה על נקודה מעבירה לחלל.", "Upload the apartment's floor plan and mark each space on it. In the tour it becomes a map: a click on a point takes the visitor to that space.")}</p>
                  <label className="btn btn-outline btn-small">
                    {t("העלאת תוכנית", "Upload a plan")}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        await p.api.setPlan(f);
                        setPlacing(tour.spaces.find((s) => s.room !== "area" && s.room !== "lobby")?.id ?? tour.spaces[0]?.id ?? null);
                      }}
                    />
                  </label>
                </>
              ) : (
                <>
                  <p className="fine">{t("בוחרים חלל ולוחצים על המקום שלו בתוכנית. חלל בלי נקודה פשוט לא מופיע במפה.", "Choose a space, then click its place on the plan. A space without a point simply isn't on the map.")}</p>
                  <div className="chips">
                    {tour.spaces.map((s) => (
                      <button key={s.id} type="button" className="chip" aria-pressed={placing === s.id} onClick={() => setPlacing(placing === s.id ? null : s.id)}>
                        {tour.plan!.points[s.id] ? "● " : ""}
                        {s.title}
                      </button>
                    ))}
                  </div>
                  <div
                    className={`ts-plan-map${placing ? " is-placing" : ""}`}
                    onClick={(e) => {
                      if (!placing) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      p.api.setPoint(placing, [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)]);
                      // on to the next space that has no point yet
                      const rest = tour.spaces.filter((s) => s.id !== placing && !tour.plan!.points[s.id] && s.room !== "area" && s.room !== "lobby");
                      setPlacing(rest[0]?.id ?? null);
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.api.urls[PLAN] && <img src={p.api.urls[PLAN]} alt={t("תוכנית הדירה", "The floor plan")} draggable={false} />}
                    {tour.spaces.map((s) => {
                      const at = tour.plan!.points[s.id];
                      if (!at) return null;
                      return (
                        <span key={s.id} className={`ts-plan-pt${placing === s.id ? " is-on" : ""}`} style={{ left: `${at[0] * 100}%`, top: `${at[1] * 100}%` }}>
                          {s.title}
                        </span>
                      );
                    })}
                  </div>
                  <div className="row-actions">
                    {placing && tour.plan.points[placing] && (
                      <button type="button" className="link" onClick={() => p.api.setPoint(placing, null)}>
                        {t("הסרת הנקודה", "Remove this point")}
                      </button>
                    )}
                    <button type="button" className="link ts-remove" onClick={() => (setPlacing(null), p.api.setPlan(null))}>
                      {t("הסרת התוכנית", "Remove the plan")}
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="ts-share">
              {!p.share.user ? (
                <p>
                  <b>{t("קישור לשיתוף", "Share link")}</b>
                  <small>
                    {p.accounts ? (
                      <>
                        <Link href="/login?next=/studio">{t("מתחברים", "Sign in")}</Link>
                        {t(" כדי לקבל קישור שאפשר לשלוח לקונים ולשלב באתר.", " to get a link you can send to buyers and embed on your site.")}
                      </>
                    ) : (
                      t("קישור לשיתוף זמין כשהפרויקט נשמר בחשבון.", "A share link is available once the project is saved to an account.")
                    )}
                  </small>
                </p>
              ) : (
                <>
                  <label className="toggle">
                    <span>
                      <b>{t("קישור ציבורי", "Public link")}</b>
                      <small>{t("כל מי שמקבל את הקישור רואה את הסיור, בלי להתחבר", "Anyone with the link can view the tour, no sign-in needed")}</small>
                    </span>
                    <input type="checkbox" role="switch" checked={Boolean(tour.published)} onChange={(e) => p.api.publish(e.target.checked)} />
                  </label>
                  {tour.published && (
                    <>
                      <div className="ts-link">
                        <input readOnly dir="ltr" value={p.share.link} onFocus={(e) => e.currentTarget.select()} aria-label={t("הקישור לסיור", "Tour link")} />
                        <button type="button" className="btn btn-dark btn-small" onClick={copy}>
                          {copied ? t("הועתק", "Copied") : t("העתקה", "Copy")}
                        </button>
                        <a className="btn btn-outline btn-small" href={p.share.link} target="_blank" rel="noreferrer">
                          {t("פתיחה", "Open")}
                        </a>
                      </div>
                      <p className="fine" role="status">
                        {p.share.state === "saving"
                          ? t("שומר בחשבון. הקישור יתעדכן בעוד רגע.", "Saving to your account. The link will update in a moment.")
                          : p.share.state === "error"
                            ? t("השמירה בחשבון נכשלה, ננסה שוב. עד אז הקישור מציג את הגרסה הקודמת.", "Saving to your account failed; we'll try again. Until then the link shows the previous version.")
                            : busy > 0
                              ? t("הקישור פעיל. מה שעוד נוצר יתווסף אליו כשיסתיים.", "The link is live. Whatever is still being created will be added when it's done.")
                              : t("הקישור פעיל ומעודכן.", "The link is live and up to date.")}
                      </p>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="ts-foot">
              <button type="button" className="btn btn-outline btn-small" onClick={() => setSetup(true)}>
                {t("שינוי חללים ותאורה", "Change spaces and lighting")}
              </button>
              <button
                type="button"
                className="link ts-remove"
                onClick={async () => {
                  if (!confirm(t("למחוק את הסיור? התמונות שלו יימחקו והקישור יפסיק לעבוד.", "Delete the tour? Its images will be deleted and the link will stop working."))) return;
                  await p.api.discard();
                  setSetup(true);
                }}
              >
                {t("מחיקת הסיור", "Delete tour")}
              </button>
            </div>
          </div>
        )
      )}
    </Sheet>
  );
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

// One part of the tour and where it stands.
function Part({ label, asset, onAgain }: { label: string; asset: TourAsset; onAgain: () => void }) {
  const t = useT();
  if (asset.status === "error")
    return (
      <span className="ts-chip is-error" title={asset.error}>
        {t(`${label}: נכשל`, `${label}: failed`)}
        <button type="button" className="link" onClick={onAgain}>
          {t("ניסיון נוסף", "Try again")}
        </button>
      </span>
    );
  return (
    <span className={`ts-chip${asset.status === "done" ? " is-done" : ""}`}>
      {isBusy(asset) ? <span className="spinner" aria-label={t("בעבודה", "In progress")} /> : <IconCheck />}
      {label}
    </span>
  );
}
