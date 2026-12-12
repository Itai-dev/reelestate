"use client";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import Thinking from "./Thinking";
import { normalize } from "@/lib/image";
import { checkGeneration, fetchVideo, readPlan, startRender, uploadImage, type PlanSpace } from "@/lib/api";
import type { RoomId } from "@/lib/presets";
import { roomIdOf, stillFinishPrompt, type Layout } from "@/lib/layout";
import type { PanoUpload } from "./useTour";
import type { Shot } from "./types";
import { useT } from "@/components/Lang";

type Props = {
  open: boolean;
  onClose: () => void;
  aspect: string;
  costLine: string;
  onAdd: (blob: Blob, room: RoomId, extra?: Partial<Shot>, before?: string) => Promise<string>;
  // 360° images of the same rooms, rendered from the 3D model, for the tour
  onPanos?: (panos: PanoUpload[]) => void;
  initialBrief?: string;
};

// id: the room of the layout this space is, when the renders come from a 3D model
type Space = PlanSpace & { id?: string; on: boolean; state?: "wait" | "work" | "done" | "error"; preview?: string };
const uid = () => `u${Math.random().toString(36).slice(2, 10)}`;

// Follows one render to its end and returns the image, with its address at the model's storage.
async function finished(job: { requestId: string; model: Parameters<typeof checkGeneration>[0] }): Promise<{ blob: Blob; url: string }> {
  for (let n = 0; n < 90; n++) {
    await new Promise((r) => setTimeout(r, 3000));
    const st = await checkGeneration(job.model, job.requestId).catch(() => null);
    if (!st || st.status === "queued" || st.status === "rendering") continue;
    if (st.status === "error") throw new Error(st.error);
    return { blob: await fetchVideo(st.videoUrl), url: st.videoUrl };
  }
  throw new Error("timed out");
}

const toRenderAspect: Record<string, string> = { "9:16": "9:16", "4:5": "3:4", "1:1": "1:1", "16:9": "16:9" };

// "I don't have photos yet": plan + references + a sentence become a set of renders.
export default function RenderSheet(p: Props) {
  const t = useT();
  const [plan, setPlan] = useState<File | null>(null);
  const [refs, setRefs] = useState<File[]>([]);
  const [brief, setBrief] = useState("");
  useEffect(() => {
    if (p.open && p.initialBrief && !brief) setBrief(p.initialBrief);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open, p.initialBrief]);
  const [phase, setPhase] = useState<"input" | "reading" | "choose" | "building" | "rendering">("input");
  // With a layout, a 3D model of the apartment is built first and every render starts
  // from a picture of it, so all the rooms are one apartment. Without, as before.
  const [layout, setLayout] = useState<Layout | null>(null);
  const [panos, setPanos] = useState(true);
  const [panoCount, setPanoCount] = useState(0);
  const [style, setStyle] = useState("");
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [urls, setUrls] = useState<{ plan?: string; refs: string[] }>({ refs: [] });
  const [error, setError] = useState("");
  const [planOpen, setPlanOpen] = useState(true); // open the video on the plan, turning into the first room

  const upload = async (f: File) => uploadImage((await normalize(f, 2000)).blob);

  const read = async () => {
    setError("");
    setPhase("reading");
    try {
      const planUrl = plan ? await upload(plan) : undefined;
      const refUrls = await Promise.all(refs.slice(0, 5).map(upload));
      setUrls({ plan: planUrl, refs: refUrls });
      const r = await readPlan({ plan: planUrl, refs: refUrls, brief });
      setStyle(r.style);
      setLayout(r.layout ?? null);
      if (r.layout) {
        const { shownRooms } = await import("@/lib/plan3d");
        setSpaces(shownRooms(r.layout).map((room) => ({ id: room.id, room: roomIdOf(room.type), title: room.title || room.id, scene: "", on: true })));
      } else setSpaces(r.spaces.map((s) => ({ ...s, on: true })));
      setPhase("choose");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("משהו נכשל", "Something went wrong"));
      setPhase("input");
    }
  };

  // From the 3D model: a picture of every chosen room, each made into a photograph.
  // The first one sets the look, and the others are shown it, so materials match.
  const renderFrom3d = async (plan3d: Layout) => {
    const chosen = spaces.map((s, i) => ({ s, i })).filter((x) => x.s.on && x.s.id);
    if (!chosen.length) return;
    setError("");
    setPhase("building");
    const patch = (i: number, v: Partial<Space>) => setSpaces((xs) => xs.map((x, k) => (k === i ? { ...x, ...v } : x)));
    let shots: import("@/lib/plan3d").PlanShot[];
    try {
      const { renderPlan } = await import("@/lib/plan3d");
      const [aw, ah] = p.aspect.split(":").map(Number);
      shots = await renderPlan(plan3d, { rooms: chosen.map((x) => x.s.id!), aspect: [aw || 9, ah || 16], panos });
    } catch {
      setError(t("המודל התלת-ממדי לא נבנה בדפדפן הזה. נסו דפדפן אחר או מחשב.", "The 3D model could not be built in this browser. Try another browser or a computer."));
      setPhase("choose");
      return;
    }
    chosen.forEach(({ s, i }) => {
      const shot = shots.find((x) => x.id === s.id);
      patch(i, { state: "wait", preview: shot ? URL.createObjectURL(shot.still) : undefined });
    });
    setPhase("rendering");
    const made = new Map<string, string>(); // room of the layout -> its render in the project
    const one = async ({ s, i }: (typeof chosen)[number], guide?: string) => {
      const shot = shots.find((x) => x.id === s.id);
      if (!shot) return patch(i, { state: "error" });
      patch(i, { state: "work" });
      try {
        const base = await uploadImage(shot.still);
        const prompt = stillFinishPrompt({ style, guided: Boolean(guide), refs: urls.refs.length, notes: brief });
        const done = await finished(await startRender(prompt, [...(guide ? [guide] : []), ...urls.refs], p.aspect, base));
        patch(i, { state: "done", preview: URL.createObjectURL(done.blob) });
        made.set(s.id!, await p.onAdd(new File([done.blob], `${s.room}.jpg`, { type: done.blob.type || "image/jpeg" }), s.room as RoomId));
        return done.url;
      } catch {
        patch(i, { state: "error" });
      }
    };
    const first = chosen.find((x) => x.s.room === "living") ?? chosen[0];
    const guide = (await one(first)) || undefined;
    await Promise.all(chosen.filter((x) => x !== first).map((x) => one(x, guide)));
    const forTour: PanoUpload[] = [];
    for (const { s } of chosen) {
      const shot = shots.find((x) => x.id === s.id);
      if (shot?.pano) forTour.push({ id: uid(), title: s.title, blob: shot.pano, finish: true, of: made.get(s.id!), at: shot.at });
    }
    setPanoCount(forTour.length);
    if (forTour.length) p.onPanos?.(forTour);
  };

  const render = async () => {
    if (layout) return renderFrom3d(layout);
    const chosen = spaces.map((s, i) => ({ s, i })).filter((x) => x.s.on);
    if (!chosen.length) return;
    setPhase("rendering");
    const refList = [...urls.refs, ...(urls.plan ? [urls.plan] : [])];
    const patch = (i: number, v: Partial<Space>) => setSpaces((xs) => xs.map((x, k) => (k === i ? { ...x, ...v } : x)));
    const outdoor = new Set(["exterior", "area", "view"]);
    // Renders finish in any order; they join the project in the planned order.
    let queue: Promise<void> = Promise.resolve();
    let opened = false;
    await Promise.all(
      chosen.map(({ s, i }) => {
       const job = (async (): Promise<Blob | null> => {
        patch(i, { state: "work" });
        const prompt = [
          "Photorealistic professional real-estate photograph, as shot by an architectural photographer.",
          "One single continuous photograph from one viewpoint. Never a collage, split screen, grid, diptych or several panels.",
          s.scene,
          style ? `Shared style of the whole project: ${style}` : "",
          urls.refs.length ? "Match the materials, colour palette and mood of the reference photos." : "",
          urls.plan ? "The last image is a floor plan, for layout only: follow its window positions, openings and proportions. Do not draw the plan itself; create a new photograph." : "",
          outdoor.has(s.room) ? "Natural light, straight vertical lines, wide architectural framing, no people, no text, no watermark, no logos." : "Natural light, straight vertical lines, 24mm lens at eye level, tidy and staged, no people, no text, no watermark, no logos.",
          brief ? `Background on the whole property, for style and context only. Show only the one space described above, not the other rooms: ${brief}` : "",
        ]
          .filter(Boolean)
          .join(" ");
        // One more try when a render fails; they do, now and then.
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const { requestId, model } = await startRender(prompt, refList, toRenderAspect[p.aspect] ?? "9:16");
            for (let n = 0; n < 90; n++) {
              await new Promise((r) => setTimeout(r, 3000));
              const st = await checkGeneration(model, requestId).catch(() => null);
              if (!st || st.status === "queued" || st.status === "rendering") continue;
              if (st.status === "error") throw new Error(st.error);
              const blob = await fetchVideo(st.videoUrl);
              patch(i, { state: "done", preview: URL.createObjectURL(blob) });
              return blob;
            }
          } catch {}
        }
        patch(i, { state: "error" });
        return null;
       })();
       queue = queue.then(async () => {
         const blob = await job;
         if (!blob) return;
         const id = await p.onAdd(new File([blob], `${s.room}.jpg`, { type: blob.type || "image/jpeg" }), s.room as RoomId).catch(() => undefined);
         // The first interior opens from the plan: a transition shot placed just before it.
         if (id && plan && planOpen && !opened && !outdoor.has(s.room)) {
           opened = true;
           await p.onAdd(plan, s.room as RoomId, { endId: id, render: false }, id).catch(() => {});
         }
       });
       return queue;
      }),
    );
  };

  const working = spaces.filter((s) => s.on && (s.state === "work" || s.state === "wait")).length;
  const doneCount = spaces.filter((s) => s.state === "done").length;
  const total = spaces.filter((s) => s.on).length;

  return (
    <Sheet open={p.open} onClose={p.onClose} title={t("יצירת הדמיות", "Create renders")}>
      {phase === "input" && (
        <div className="rs">
          <p className="fine">{t("אין עדיין תמונות? מעלים תוכנית ורפרנסים, ונוצרות הדמיות לכל חלל באותו סגנון.", "No photos yet? Upload a floor plan and references, and we'll create renders of every space in one consistent style.")}</p>
          <div className="field">
            <span>{t("תוכנית הדירה או הקומה", "Apartment or floor plan")}</span>
            <label className="file">
              <input type="file" accept="image/*" hidden onChange={(e) => setPlan(e.target.files?.[0] ?? null)} />
              {plan ? plan.name : t("העלאת תוכנית (תמונה או צילום מסך)", "Upload a plan (image or screenshot)")}
            </label>
          </div>
          <div className="field">
            <span>{t("רפרנסים: סגנון, חומרים, הדמיות קיימות", "References: style, materials, existing renders")}</span>
            <label className="file">
              <input type="file" accept="image/*" multiple hidden onChange={(e) => setRefs(Array.from(e.target.files ?? []).slice(0, 5))} />
              {refs.length ? t(`${refs.length} תמונות`, `${refs.length} ${refs.length === 1 ? "image" : "images"}`) : t("העלאת עד 5 תמונות", "Upload up to 5 images")}
            </label>
          </div>
          <label className="field">
            <span>{t("כמה מילים על הנכס", "A few words about the property")}</span>
            <textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder={t("למשל: דירת 4 חדרים בקומה 12, סגנון ים-תיכוני, פרקט אלון, מטבח עם אי, נוף לים", "e.g. 4-room apartment on the 12th floor, Mediterranean style, oak parquet, kitchen with an island, sea view")} />
          </label>
          {plan && (
            <label className="toggle">
              <span>
                <b>{t("פתיחה מהתוכנית", "Open on the plan")}</b>
                <small>{t("הסרטון נפתח בתוכנית שהופכת לחדר הראשון", "The video opens on the plan, which turns into the first room")}</small>
              </span>
              <input type="checkbox" role="switch" checked={planOpen} onChange={(e) => setPlanOpen(e.target.checked)} />
            </label>
          )}
          {error && <p className="error-inline">{error}</p>}
          <button type="button" className="btn btn-primary" onClick={read} disabled={!plan && !refs.length && !brief.trim()}>
            {t("המשך: הצעת חללים", "Next: suggest spaces")}
          </button>
        </div>
      )}

      {phase === "reading" && <Thinking lines={[t("מעלה את הקבצים", "Uploading the files"), t("קורא את התוכנית", "Reading the plan"), t("מזהה חללים, חלונות ופתחים", "Identifying spaces, windows and openings"), t("מסכם את הסגנון מהרפרנסים", "Summarizing the style from the references")]} />}

      {phase === "choose" && (
        <div className="rs">
          {layout && <p className="fine">{t("מהתוכנית נבנה מודל תלת-ממדי של הדירה, וכל הדמיה מצולמת מתוכו. כך כל החדרים הם אותה דירה, מכל זווית.", "A 3D model of the apartment is built from the plan, and every render is photographed inside it. So all the rooms are the same apartment, from every angle.")}</p>}
          {style && <p className="fine" dir="ltr">{style}</p>}
          <ul className="rs-list">
            {spaces.map((s, i) => (
              <li key={i}>
                <label className="toggle">
                  <span>
                    <b>{s.title}</b>
                    {s.scene && <small dir="ltr">{s.scene}</small>}
                  </span>
                  <input type="checkbox" role="switch" checked={s.on} onChange={(e) => setSpaces((xs) => xs.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} />
                </label>
              </li>
            ))}
          </ul>
          {layout && p.onPanos && (
            <label className="toggle">
              <span>
                <b>{t("גם מבט 360° לכל חלל", "Also a 360° view of every space")}</b>
                <small>{t("מאותו מודל, לסיור האינטראקטיבי. מחכה במסך הסיור, בלי עלות עד שיוצרים אותו.", "From the same model, for the interactive tour. It waits in the tour screen, at no cost until you create it.")}</small>
              </span>
              <input id="rs-panos" type="checkbox" role="switch" checked={panos} onChange={(e) => setPanos(e.target.checked)} />
            </label>
          )}
          {error && <p className="error-inline">{error}</p>}
          <p className="fine">{p.costLine.replace("{n}", String(total))}{t(`. ההדמיות מסומנות בסרטון "הדמיה להמחשה בלבד".`, ". Renders are marked “Render for illustration only” in the video.")}</p>
          <button type="button" className="btn btn-primary" onClick={render} disabled={!total}>
            {t(`יצירת ${total} הדמיות`, `Create ${total} ${total === 1 ? "render" : "renders"}`)}
          </button>
        </div>
      )}

      {phase === "building" && <Thinking lines={[t("בונה את הדירה בתלת-ממד", "Building the apartment in 3D"), t("מציב קירות, דלתות וחלונות", "Placing walls, doors and windows"), t("מרהט כל חדר", "Furnishing every room"), t("מצלם כל חלל מתוך המודל", "Photographing every space inside the model")]} />}

      {phase === "rendering" && (
        <div className="rs">
          {working > 0 ? (
            <Thinking lines={[t("יוצר הדמיות", "Creating renders"), t("שומר על אותו סגנון בכל החדרים", "Keeping the same style in every room"), t("מסדר אור וחומרים", "Refining light and materials")]} progress={(doneCount + 0.2) / Math.max(1, total)} />
          ) : (
            <p>
              <b>{t(`${doneCount} הדמיות נוספו לפרויקט.`, `${doneCount} ${doneCount === 1 ? "render" : "renders"} added to the project.`)}</b>
              {panoCount > 0 && t(` ${panoCount} מבטי 360° מחכים במסך הסיור.`, ` ${panoCount} ${panoCount === 1 ? "360° view is" : "360° views are"} waiting in the tour screen.`)}
            </p>
          )}
          <div className="rs-grid">
            {spaces
              .filter((s) => s.on)
              .map((s, i) => (
                <figure key={i} className={`rs-item is-${s.state}`}>
                  {s.preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.preview} alt="" />
                  ) : (
                    <span className="rs-wait">{s.state === "error" ? t("נכשל", "Failed") : <span className="spinner" />}</span>
                  )}
                  <figcaption>{s.title}</figcaption>
                </figure>
              ))}
          </div>
          {working === 0 && (
            <button type="button" className="btn btn-primary" onClick={p.onClose}>
              {t("להמשך עם ההדמיות", "Continue with the renders")}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
