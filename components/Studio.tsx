"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ASPECTS,
  DEFAULT_MODEL,
  EDITS,
  RENDERS,
  type RoomId,
  QUALITIES,
  qualityOf,
  type Quality,
  MODELS,
  modelKeyOf,
  type Family,
  type Resolution,
  PACES,
  ROOMS,
  type Aspect,
  type Pace,
} from "@/lib/presets";
import Link from "next/link";
import { cropToFrame, normalize } from "@/lib/image";
import { CREDITS_PER_CLIP, CREDITS_PER_EDIT, CREDITS_PER_RENDER } from "@/lib/plans";
import { label, makeT } from "@/lib/i18n";
import { useLang, useT } from "./Lang";
import { refreshMe, useMe } from "./SiteNav";
import { load, remove, save } from "@/lib/store";
import {
  checkGeneration,
  startRender,
  fetchVideo,
  getConfig,
  ApiError,
  getPassword,
  setPassword,
  readBrand,
  startEdit,
  understand,
  writeScript,
  makeVoice,
  type SpokenWord,
  type Crew,
  cloneVoice,
  makeMusic,
  type Action,
  startGeneration,
  uploadImage,
  type Config,
} from "@/lib/api";
import ShotCard from "./ShotCard";
import ShotSheet from "./ShotSheet";
import BrandPanel from "./BrandSheet";
import PlayerSheet from "./PlayerSheet";
import AdsSheet from "./AdsSheet";
import TourSheet from "./TourSheet";
import { useTour, type PanoUpload } from "./useTour";
import { cloudName, localKey, tourFiles, tourKeys, type Tour } from "@/lib/tour";
import { takeHandoff } from "@/lib/handoff";
import { IconCheck, IconChevron, IconFrame, IconPlay, IconPlus, IconSpark, IconFacade, IconInterior, IconOutdoor, IconTour } from "./Icons";
import { statusLine } from "./ShotCard";
import Thinking from "./Thinking";
import RenderSheet from "./RenderSheet";
import LogoMaker from "./LogoMaker";
import ChangeBar, { type Change } from "./ChangeBar";
import { loadBrandFonts, type Brand } from "@/lib/brand";
import { download as cloudDownload, getProject, getUser, saveProject, removeFiles, sb, signInWithGoogle, upload as cloudUpload, type CloudProject } from "@/lib/cloud";
import type { User } from "@supabase/supabase-js";
import { promptOf, sigOf, type Info, type Media, type Settings, type Shot } from "./types";

// tour: the interactive tour's files by key, and the version of each that was uploaded
type Files = {
  img: Record<string, string>;
  vid: Record<string, string>;
  vidSrc: Record<string, string>;
  tour: Record<string, string>;
  tourSrc: Record<string, string>;
  logo?: string;
  music?: string;
  voice?: string;
};
type VoiceBy = "f" | "m" | "f2" | "m2" | "mine";
type Saved = { shots: Shot[]; info: Info; settings: Settings; musicName?: string; voiceText?: string; voiceBy?: VoiceBy; voiceWords?: SpokenWord[]; voiceCuts?: { for: string; at: number[] } | null; crew?: Crew | null; brand?: Brand | null; tour?: Tour | null; savedAt?: number; files?: Files };
const NO_FILES = (): Files => ({ img: {}, vid: {}, vidSrc: {}, tour: {}, tourSrc: {} });

// Empties the browser copy of the current project (its photos, clips, logo and music).
async function clearLocal() {
  const saved = await load<Saved>("project");
  for (const s of saved?.shots ?? []) {
    await remove(`img:${s.id}`);
    await remove(`vid:${s.id}`);
  }
  if (saved?.tour) for (const k of tourKeys(saved.tour)) await remove(localKey(k));
  await remove("tour:fresh");
  await remove("logo");
  await remove("music");
  await remove("voice");
  await remove("project");
}

// Copies a project from the account into the browser, then the normal load takes over.
async function importCloud(c: CloudProject) {
  const d = c.data as unknown as Saved;
  const files: Files = { ...NO_FILES(), ...(c.data.files as Partial<Files> | undefined) };
  const shots = (d.shots ?? []) as Shot[];
  await Promise.all(
    shots.map(async (s) => {
      if (files.img[s.id]) await save(`img:${s.id}`, await cloudDownload(files.img[s.id]).catch(() => null));
      if (files.vid[s.id]) {
        const v = await cloudDownload(files.vid[s.id]).catch(() => null);
        if (v) await save(`vid:${s.id}`, v);
      }
    }),
  );
  await Promise.all(
    Object.entries(files.tour).map(async ([key, path]) => {
      const b = await cloudDownload(path).catch(() => null);
      if (b) await save(localKey(key), b);
    }),
  );
  if (files.logo) await save("logo", await cloudDownload(files.logo).catch(() => null));
  if (files.music) await save("music", await cloudDownload(files.music).catch(() => null));
  if (files.voice) await save("voice", await cloudDownload(files.voice).catch(() => null));
  await save("project", { ...d, shots, files, savedAt: new Date(c.updated_at).getTime() });
}

const DEFAULT_INFO: Info = { name: "", location: "", price: "", cta: "", phone: "", brand: "#1d2a3a" };
const DEFAULT_SETTINGS: Settings = { aspect: "9:16", layout: "full", pace: "calm", model: DEFAULT_MODEL, labels: true };

const uid = () => Math.random().toString(36).slice(2, 10);
const BUSY = new Set(["preparing", "queued", "rendering"]);
const pl = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function Studio() {
  const lang = useLang();
  const t = useMemo(() => makeT(lang), [lang]);
  const [hydrated, setHydrated] = useState(false);
  const [config, setConfig] = useState<Config | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [info, setInfo] = useState<Info>(DEFAULT_INFO);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [media, setMedia] = useState<Media>({});
  const [logo, setLogo] = useState<{ blob: Blob; url: string } | null>(null);
  const [music, setMusic] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const [voice, setVoice] = useState<{ blob: Blob; url: string } | null>(null);
  const [voiceText, setVoiceText] = useState("");
  const [voiceBy, setVoiceBy] = useState<VoiceBy>("f");
  const [voiceWords, setVoiceWords] = useState<SpokenWord[]>([]);
  // when the narration reaches each shot's line, for the shots it was written for
  const [voiceCuts, setVoiceCuts] = useState<{ for: string; at: number[] } | null>(null);
  const [crew, setCrew] = useState<Crew | null>(null);
  // the agent's own voice, kept in this browser across projects
  const [myVoice, setMyVoice] = useState("");
  const [myVoiceOk, setMyVoiceOk] = useState(false);
  const [cloning, setCloning] = useState(false);
  useEffect(() => {
    try {
      setMyVoice(localStorage.getItem("re_my_voice") ?? "");
    } catch {}
  }, []);
  const makeMyVoice = async (file: File) => {
    setCloning(true);
    try {
      const id = await cloneVoice(file);
      setMyVoice(id);
      setVoiceBy("mine");
      try {
        localStorage.setItem("re_my_voice", id);
      } catch {}
      refreshMe();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : t("לא הצלחנו ליצור את הקול", "We couldn't create the voice"));
    }
    setCloning(false);
  };
  const [crewStep, setCrewStep] = useState(0); // 1 creative, 2 director, 3 voice, 4 editor
  const [sounding, setSounding] = useState<"" | "music" | "voice">("");
  const [adding, setAdding] = useState(0);
  const [player, setPlayer] = useState(false);
  const [pw, setPw] = useState("");
  const [notice, setNotice] = useState<React.ReactNode>("");
  const me = useMe();
  const [drag, setDrag] = useState(false);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [brandBusy, setBrandBusy] = useState(false);
  const [brandError, setBrandError] = useState("");
  const [step, setStep] = useState<"photos" | "brand" | "video">("photos");
  const [openShot, setOpenShot] = useState<string | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [renderOpen, setRenderOpen] = useState(false);
  const [renderBrief, setRenderBrief] = useState("");
  const [adsOpen, setAdsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourSeeds, setTourSeeds] = useState<PanoUpload[]>();
  const [writing, setWriting] = useState(false);
  const scriptTried = useRef(false);
  const snapshots = useRef(new Map<string, { info: Info; settings: Settings; captions: Record<string, string | undefined>; videos: Record<string, string | undefined> }>());
  const [lastShot, setLastShot] = useState<string | null>(null);
  const style = brand?.applyPrompt ? brand.photoStyle : undefined;
  const styleRef = useRef(style);
  styleRef.current = style;

  const blobs = useRef(new Map<string, Blob>());
  const shotsRef = useRef<Shot[]>([]);
  shotsRef.current = shots;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const mediaRef = useRef(media);
  mediaRef.current = media;
  const logoRef = useRef(logo);
  logoRef.current = logo;
  const musicRef = useRef(music);
  musicRef.current = music;
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const downloading = useRef(new Set<string>());
  const downloadedFrom = useRef(new Map<string, string>()); // shot id -> clip url already saved locally
  const polling = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [user, setUser] = useState<User | null>(null);
  const [cloud, setCloud] = useState<"off" | "saving" | "saved" | "error">("off");
  const pid = useRef("");
  const files = useRef<Files>(NO_FILES());
  const dirty = useRef({ logo: false, music: false, voice: false });

  // the interactive tour: made here so it keeps going while its sheet is closed
  const tourApi = useTour({
    live: config?.mode === "live" || config?.mode === "mock",
    shots: () => shotsRef.current,
    imageBlob: (id) => blobs.current.get(id),
    model: () => settingsRef.current.model,
    style: () => styleRef.current,
    onBlocked: (code) =>
      setNotice(
        code === "no_credits" ? (
          <>
            {t("נגמרו הקרדיטים.", "You're out of credits.")} <Link href="/pricing">{t("להוספת קרדיטים", "Add credits")}</Link>
          </>
        ) : (
          <>
            {t("צריך להתחבר כדי ליצור סיור.", "Sign in to create a tour.")} <Link href="/login?next=/studio">{t("התחברות", "Sign in")}</Link>
          </>
        ),
      ),
  });
  const tour = tourApi.tour;
  const tourRef = useRef(tour);
  tourRef.current = tour;

  // ---------- load saved project (from the account when signed in) ----------
  useEffect(() => {
    (async () => {
      const q = new URLSearchParams(location.search);
      let id = (await load<string>("projectId")) || "";
      const want = q.get("p");
      if (q.has("new") || (want && want !== id)) {
        await clearLocal();
        id = want || crypto.randomUUID();
        history.replaceState(null, "", "/studio");
      }
      if (!id) id = crypto.randomUUID();
      pid.current = id;
      const prev = await load<string>("projectId");
      await save("projectId", id);
      if (prev !== id && typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("reel-estate");
        ch.postMessage({ type: "project", id });
        ch.close();
      }

      const u = await getUser().catch(() => null);
      setUser(u);
      if (u) {
        try {
          const c = await getProject(id);
          const local = await load<Saved>("project");
          if (c && (!local?.shots?.length || new Date(c.updated_at).getTime() > (local.savedAt ?? 0) + 1000)) await importCloud(c);
          setCloud("saved");
        } catch {
          setCloud("error");
        }
      }

      const saved = await load<Saved>("project");
      files.current = { ...NO_FILES(), ...saved?.files };
      if (saved) {
        const m: Media = {};
        for (const s of saved.shots) {
          const img = await load<Blob>(`img:${s.id}`);
          if (!img) continue;
          blobs.current.set(s.id, img);
          m[s.id] = { img: URL.createObjectURL(img) };
          const vid = await load<Blob>(`vid:${s.id}`);
          if (vid) {
            m[s.id].vid = URL.createObjectURL(vid);
            if (s.videoUrl) downloadedFrom.current.set(s.id, s.videoUrl);
          }
        }
        // older saves may name models that no longer exist
        setShots(
          saved.shots
            .filter((s) => m[s.id])
            .map((s) =>
              s.status === "preparing" || (BUSY.has(s.status) && !(s.modelKey && (s.modelKey in MODELS || s.modelKey.startsWith("edit")))) ? { ...s, status: "idle" } : s,
            ),
        );
        setMedia(m);
        setInfo({ ...DEFAULT_INFO, ...saved.info });
        const st = { ...DEFAULT_SETTINGS, ...saved.settings };
        if (!(st.model in MODELS)) st.model = DEFAULT_MODEL;
        setSettings(st);
        if (saved.brand) {
          setBrand(saved.brand);
          loadBrandFonts(saved.brand);
        }
        const lg = await load<Blob>("logo");
        if (lg) setLogo({ blob: lg, url: URL.createObjectURL(lg) });
        const mu = await load<Blob>("music");
        if (mu) setMusic({ blob: mu, url: URL.createObjectURL(mu), name: saved.musicName ?? t("מוזיקה", "Music") });
        const vo = await load<Blob>("voice");
        if (vo) setVoice({ blob: vo, url: URL.createObjectURL(vo) });
        if (saved.voiceText) setVoiceText(saved.voiceText);
        if (saved.voiceBy) setVoiceBy(saved.voiceBy);
        if (vo && saved.voiceWords) setVoiceWords(saved.voiceWords);
        if (vo && saved.voiceCuts) setVoiceCuts(saved.voiceCuts);
        if (saved.crew) setCrew(saved.crew);
        await tourApi.open(saved.tour);
      }
      setHydrated(true);
    })();
    getConfig()
      .then(setConfig)
      .catch(() => setConfig({ mode: "demo", accounts: false, protected: false }));
    setPw(getPassword());
  }, []);

  // ---------- save on change (and right away when the app is backgrounded) ----------
  const latest = useRef<Saved | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    latest.current = { shots, info, settings, musicName: music?.name, voiceText, voiceBy, voiceWords, voiceCuts, crew, brand, tour, savedAt: Date.now(), files: files.current };
    const id = setTimeout(async () => {
      if ((await load<string>("projectId")) === pid.current) save("project", latest.current);
    }, 400);
    return () => clearTimeout(id);
  }, [hydrated, shots, info, settings, music, voiceText, voiceBy, voiceWords, voiceCuts, crew, brand, tour]);
  useEffect(() => {
    const flush = () => {
      if (latest.current && document.visibilityState === "hidden") save("project", latest.current);
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  const update = useCallback((id: string, patch: Partial<Shot>) => {
    setShots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);

  // ---------- photos ----------
  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (!list.length) return;
    setAdding(list.length);
    let failed = 0;
    for (const f of list) {
      try {
        const { blob, w, h } = await normalize(f);
        const id = uid();
        blobs.current.set(id, blob);
        await save(`img:${id}`, blob);
        const url = URL.createObjectURL(blob);
        setMedia((m) => ({ ...m, [id]: { img: url } }));
        setShots((prev) => [
          ...prev,
          { id, room: "other", motion: "push_in", light: "day", life: false, fx: 0.5, fy: 0.5, imgW: w, imgH: h, status: "idle" },
        ]);
      } catch {
        failed++;
      }
      setAdding((n) => n - 1);
    }
    setAdding(0);
    if (failed) setNotice(t(`${failed} תמונות לא נפתחו. HEIC נפתח רק בספארי; אפשר לשמור כ-JPG ולנסות שוב.`, `${pl(failed, "photo", "photos")} couldn't be opened. HEIC only opens in Safari; save as JPG and try again.`));
  };

  // something typed or attached on the landing page starts the project
  useEffect(() => {
    if (!hydrated) return;
    const h = takeHandoff();
    if (!h) return;
    if (h.text) setRenderBrief(h.text);
    if (h.files.length) addFiles(h.files);
    else if (h.text) setRenderOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // A render made from the plan joins the project like a photo, marked as a render.
  const addRender = async (file: Blob, room: RoomId, extra?: Partial<Shot>, before?: string) => {
    const { blob, w, h } = await normalize(file);
    const id = uid();
    blobs.current.set(id, blob);
    await save(`img:${id}`, blob);
    const url = URL.createObjectURL(blob);
    const motion = ROOMS.find((r) => r.id === room)?.motion ?? "push_in";
    setMedia((m) => ({ ...m, [id]: { img: url } }));
    const shot: Shot = { id, room, motion, light: "day", life: false, fx: 0.5, fy: 0.5, imgW: w, imgH: h, status: "idle", render: true, ...extra };
    setShots((prev) => {
      const at = before ? prev.findIndex((x) => x.id === before) : -1;
      return at < 0 ? [...prev, shot] : [...prev.slice(0, at), shot, ...prev.slice(at)];
    });
    return id;
  };

  // From one photo of the building, two more shots the product sells: an
  // architectural scale model of it, and the building site that grows into it.
  const [deriving, setDeriving] = useState<string | null>(null);
  const derive = async (id: string, kind: "model" | "site") => {
    const s = shotsRef.current.find((x) => x.id === id);
    const blob = blobs.current.get(id);
    if (!s || !blob || deriving) return;
    setDeriving(kind);
    try {
      const { w, h } = ASPECTS[settingsRef.current.aspect];
      const ref = await uploadImage(await (await cropToFrame(blob, w, h, s.fx, s.fy)).blob());
      const prompt =
        kind === "model"
          ? "A physical architectural scale model of exactly the building in the reference image: same massing, facade, balconies and proportions, built as a finely crafted white and pale wood maquette with tiny model trees. It stands alone on a clean stone plinth in a calm presentation studio with soft warm light and a plain blurred backdrop. No city around it, no other buildings, no people, no text, no logos. Photorealistic product photograph, shallow depth of field."
          : "The same place from exactly the same camera viewpoint and framing as the reference image, but before the building was built: an active construction site on the same plot, with foundations, a concrete frame rising only a few floors, scaffolding and a tower crane. Keep the surroundings, street, sky and light of the reference unchanged. No people, no text, no logos. Photorealistic photograph.";
      const { requestId, model } = await startRender(prompt, [ref], { "9:16": "9:16", "4:5": "3:4", "1:1": "1:1", "16:9": "16:9" }[settingsRef.current.aspect] ?? "9:16");
      refreshMe();
      for (let n = 0; n < 90; n++) {
        await new Promise((r) => setTimeout(r, 3000));
        const st = await checkGeneration(model, requestId).catch(() => null);
        if (!st || st.status === "queued" || st.status === "rendering") continue;
        if (st.status === "error") throw new Error(st.error);
        const out = await fetchVideo(st.videoUrl);
        if (kind === "model")
          await addRender(out, s.room, {
            motion: "orbit",
            customPrompt:
              "Photorealistic video of an architectural scale model on a plinth. The camera orbits slowly and smoothly around the model, shallow depth of field, soft warm studio light. Keep the model exactly as in the photo. It stays a miniature model throughout. No people, no text.",
          });
        else await addRender(out, s.room, { endId: id }, id);
        setNotice(kind === "model" ? t("נוסף צילום של מודל הבניין.", "A shot of the building model was added.") : t("נוסף צילום מעבר: מאתר הבנייה לבניין הגמור.", "A transition shot was added: from the building site to the finished building."));
        return;
      }
      throw new Error(t("היצירה לקחה יותר מדי זמן", "The render took too long"));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      setNotice(code === "no_credits" ? t("נגמרו הקרדיטים.", "You're out of credits.") : code === "auth" ? t("צריך להתחבר כדי ליצור הדמיה.", "Sign in to create a render.") : e instanceof Error ? e.message : t("היצירה נכשלה", "Generation failed"));
    } finally {
      setDeriving(null);
    }
  };

  const removeShot = (id: string) => {
    setShots((prev) => prev.filter((s) => s.id !== id).map((s) => (s.endId === id ? { ...s, endId: undefined } : s)));
    const m = media[id];
    if (m) {
      URL.revokeObjectURL(m.img);
      if (m.vid) URL.revokeObjectURL(m.vid);
    }
    blobs.current.delete(id);
    remove(`img:${id}`);
    remove(`vid:${id}`);
  };

  const move = (id: string, dir: -1 | 1) => {
    setShots((prev) => {
      const i = prev.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = prev.slice();
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };

  useEffect(() => {
    if (step !== "video" || !hydrated || scriptTried.current) return;
    if (!(config?.mode === "live") || locked || !shots.length) return;
    if (info.hook || shots.some((s) => s.caption)) return;
    scriptTried.current = true;
    writeTexts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, hydrated, config]);

  // ---------- account sync ----------
  useEffect(() => {
    const { data } = sb().auth.onAuthStateChange((_e: string, session: { user: User } | null) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, []);

  const hadShots = useRef(false);
  if (shots.length) hadShots.current = true;

  // Another tab switched projects: this tab's copy is stale, so reload it.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("reel-estate");
    ch.onmessage = (e) => {
      if (e.data?.type === "project" && e.data.id !== pid.current) location.reload();
    };
    return () => ch.close();
  }, []);

  const syncing = useRef(false);
  const syncAgain = useRef(false);
  useEffect(() => {
    if (!hydrated || !user) return;
    if (!shots.length && !hadShots.current) return;
    const run = async () => {
      if (syncing.current) {
        syncAgain.current = true;
        return;
      }
      if ((await load<string>("projectId")) !== pid.current) return;
      syncing.current = true;
      setCloud("saving");
      try {
        const base = `${user.id}/${pid.current}`;
        const f = files.current;
        for (const sh of shotsRef.current) {
          const img = blobs.current.get(sh.id);
          if (img && !f.img[sh.id]) f.img[sh.id] = await cloudUpload(`${base}/img-${sh.id}.jpg`, img);
          const vidUrl = mediaRef.current[sh.id]?.vid;
          if (vidUrl && sh.videoUrl && f.vidSrc[sh.id] !== sh.videoUrl) {
            const blob = await fetch(vidUrl).then((r) => r.blob());
            f.vid[sh.id] = await cloudUpload(`${base}/vid-${sh.id}.mp4`, blob);
            f.vidSrc[sh.id] = sh.videoUrl;
          }
        }
        const ids = new Set(shotsRef.current.map((x) => x.id));
        for (const k of Object.keys(f.img)) if (!ids.has(k)) delete f.img[k];
        for (const k of Object.keys(f.vid)) if (!ids.has(k)) (delete f.vid[k], delete f.vidSrc[k]);
        // the tour's finished files; one that was made again is uploaded again
        const tourNow = tourRef.current ? tourFiles(tourRef.current) : [];
        for (const { key, v } of tourNow) {
          if (f.tour[key] && f.tourSrc[key] === v) continue;
          const blob = await load<Blob>(localKey(key));
          if (!blob) continue;
          f.tour[key] = await cloudUpload(`${base}/${cloudName(key)}`, blob);
          f.tourSrc[key] = v;
        }
        const tourKept = new Set(tourNow.map((x) => x.key));
        // what left the tour leaves the account too (uploads have ids of their own, so nothing would overwrite them)
        const gone = Object.keys(f.tour).filter((k) => !tourKept.has(k));
        await removeFiles(gone.map((k) => f.tour[k])).catch(() => {});
        for (const k of gone) (delete f.tour[k], delete f.tourSrc[k]);
        if (logoRef.current && (dirty.current.logo || !f.logo)) {
          f.logo = await cloudUpload(`${base}/logo`, logoRef.current.blob);
          dirty.current.logo = false;
        }
        if (!logoRef.current) f.logo = undefined;
        if (musicRef.current && (dirty.current.music || !f.music)) {
          f.music = await cloudUpload(`${base}/music`, musicRef.current.blob);
          dirty.current.music = false;
        }
        if (!musicRef.current) f.music = undefined;
        if (voiceRef.current && (dirty.current.voice || !f.voice)) {
          f.voice = await cloudUpload(`${base}/voice`, voiceRef.current.blob);
          dirty.current.voice = false;
        }
        if (!voiceRef.current) f.voice = undefined;
        const l = latest.current;
        const first = shotsRef.current[0];
        await saveProject({
          id: pid.current,
          userId: user.id,
          name: l?.info.name ?? "",
          data: { ...l, files: f },
          cover: first ? f.img[first.id] ?? null : null,
        });
        setCloud("saved");
      } catch {
        setCloud("error");
      } finally {
        syncing.current = false;
        if (syncAgain.current) {
          syncAgain.current = false;
          setTimeout(run, 500);
        }
      }
    };
    const t = setTimeout(run, 2000);
    return () => clearTimeout(t);
  }, [hydrated, user, shots, info, settings, brand, media, logo, music, voice, tour]);

  // ---------- brand ----------
  const setLogoBlob = (blob: Blob) => {
    dirty.current.logo = true;
    setLogo((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return { blob, url: URL.createObjectURL(blob) };
    });
    save("logo", blob);
  };

  const fetchBrand = async (url: string) => {
    setBrandBusy(true);
    setBrandError("");
    try {
      const { brand: b, logo: data } = await readBrand(url);
      setBrand(b);
      loadBrandFonts(b);
      setInfo((i) => ({ ...i, brand: b.colors.primary, website: b.host }));
      if (data) setLogoBlob(await (await fetch(data)).blob());
    } catch (e) {
      setBrandError(e instanceof Error ? e.message : t("לא הצלחנו לקרוא את האתר", "We couldn't read the website"));
    }
    setBrandBusy(false);
  };

  const patchBrand = (patch: Partial<Brand>) => {
    setBrand((b) => (b ? { ...b, ...patch } : b));
    if (patch.colors) setInfo((i) => ({ ...i, brand: patch.colors!.primary }));
  };

  const removeBrand = () => {
    setBrand(null);
    setInfo((i) => ({ ...i, website: "" }));
  };

  const sortByTour = () => {
    const order = (s: Shot) => ROOMS.findIndex((r) => r.id === s.room);
    setShots((prev) => prev.map((s, i) => ({ s, i })).sort((a, b) => order(a.s) - order(b.s) || a.i - b.i).map((x) => x.s));
  };

  // ---------- generation ----------
  const live = config?.mode === "live" || config?.mode === "mock";
  const locked = Boolean(config?.protected && !pw);

  // A clip made at a lower quality than the one now chosen is made again; choosing a lower one keeps what exists.
  const RANK = { standard: 0, hd: 1, premium: 2 } as const;
  const belowQuality = (s: Shot) => {
    const k = s.modelKey;
    return s.status === "done" && Boolean(k) && !String(k).startsWith("edit") && RANK[qualityOf(k as Parameters<typeof qualityOf>[0])] < RANK[qualityOf(settings.model)];
  };
  const needsGeneration = (s: Shot) =>
    !BUSY.has(s.status) && (s.status === "idle" || s.status === "error" || (s.status === "done" && s.genSig !== sigOf(s, settings.aspect, style)) || belowQuality(s));

  const generate = async (id: string) => {
    const s = shotsRef.current.find((x) => x.id === id);
    const blob = blobs.current.get(id);
    if (!s || !blob) return;
    const { aspect, model } = settingsRef.current;
    const sig = sigOf(s, aspect, styleRef.current);
    update(id, { status: "preparing", error: undefined });
    try {
      const { w, h } = ASPECTS[aspect];
      const cropped = await (await cropToFrame(blob, w, h, s.fx, s.fy)).blob();
      const imageUrl = await uploadImage(cropped);
      // A transition shot ends on another shot's image, framed the same way.
      const end = s.endId ? shotsRef.current.find((x) => x.id === s.endId) : undefined;
      const endBlob = end && blobs.current.get(end.id);
      const endUrl = end && endBlob ? await uploadImage(await (await cropToFrame(endBlob, w, h, end.fx, end.fy)).blob()) : undefined;
      const requestId = await startGeneration(model, imageUrl, promptOf(s, styleRef.current), endUrl);
      update(id, { status: "queued", requestId, modelKey: model, pendingSig: sig, position: undefined });
      refreshMe();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === "no_credits")
        setNotice(
          <>
            {t("נגמרו הקרדיטים.", "You're out of credits.")} <Link href="/pricing">{t("להוספת קרדיטים", "Add credits")}</Link>
          </>,
        );
      if (code === "auth")
        setNotice(
          <>
            {t("צריך להתחבר כדי ליצור וידאו.", "Sign in to create video.")} <Link href="/login?next=/studio">{t("התחברות", "Sign in")}</Link>
          </>,
        );
      update(id, { status: code === "no_credits" || code === "auth" ? "idle" : "error", error: e instanceof Error ? e.message : t("היצירה נכשלה", "Generation failed") });
    }
  };

  // Changes a finished clip from one sentence; the earlier versions stay one tap away.
  const editClip = async (id: string, prompt: string, label: string) => {
    const s = shotsRef.current.find((x) => x.id === id);
    if (!s?.videoUrl) return;
    const versions = s.versions?.length ? s.versions : [{ url: s.videoUrl, label: t("מקור", "Original") }];
    update(id, { versions, editError: undefined });
    try {
      const requestId = await startEdit(s.videoUrl, prompt);
      update(id, { status: "queued", requestId, modelKey: "edit720", pendingSig: s.genSig, editLabel: label, position: undefined });
      refreshMe();
    } catch (e) {
      update(id, { editError: e instanceof Error ? e.message : t("העריכה נכשלה", "The edit failed") });
    }
  };

  // ---------- on-screen copy ----------
  const writeTexts = async () => {
    setWriting(true);
    try {
      const list = shotsRef.current;
      const r = await writeScript({
        info: { name: info.name, location: info.location, price: info.price, cta: info.cta, phone: info.phone },
        brand: brand ? { name: brand.name, tone: brand.tone, vibe: brand.vibe } : null,
        rooms: list.map((s) => (s.room === "other" ? t("חלל", "Space") : label(lang, ROOMS.find((x) => x.id === s.room)!))),
        style: settingsRef.current.textStyle ?? "bold",
      });
      setInfo((i) => ({ ...i, hook: r.hook || i.hook, cta: i.cta || r.cta }));
      setShots((prev) => prev.map((s) => {
        const k = list.findIndex((x) => x.id === s.id);
        return k >= 0 && r.captions[k] ? { ...s, caption: r.captions[k] } : s;
      }));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : t("לא הצלחנו לכתוב טקסטים", "We couldn't write the text"));
    }
    setWriting(false);
  };

  // ---------- sound: narration (ElevenLabs) and music (Suno) ----------
  const reelSeconds = () => {
    const n = shotsRef.current.length;
    return Math.max(8, n * PACES[settingsRef.current.pace].seconds - Math.max(0, n - 1) * 0.6 + 3.6);
  };
  const soundError = (e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.code === "no_credits") setNotice(t("נגמרו הקרדיטים. אפשר להוסיף בעמוד המחירים.", "You're out of credits. You can add more on the pricing page."));
    else setNotice(e instanceof Error ? e.message : fallback);
  };
  // rewrite: a new text is written for the reel; otherwise the text in the box is read as it is
  const createVoice = async (rewrite: boolean): Promise<Crew | null> => {
    if (sounding) return null;
    setSounding("voice");
    let made: Crew | null = null;
    try {
      const list = shotsRef.current;
      const r = await makeVoice({
        text: rewrite ? "" : voiceText.trim(),
        avoid: rewrite && (crew || voiceText) ? `angle: ${crew?.angle ?? "-"}; music: ${crew?.music ?? "-"}; script: ${voiceText.replace(/\n/g, " / ")}` : undefined,
        voice: voiceBy === "mine" && !myVoice ? "f" : voiceBy,
        cloneId: voiceBy === "mine" ? myVoice : undefined,
        seconds: reelSeconds(),
        info: { name: info.name, location: info.location, price: info.price, cta: info.cta, phone: info.phone },
        brand: brand ? { name: brand.name, tone: brand.tone, vibe: brand.vibe } : null,
        rooms: list.map((s) => (s.room === "other" ? t("חלל", "Space") : label(lang, ROOMS.find((x) => x.id === s.room)!))),
        captions: list.map((s) => s.caption ?? ""),
      });
      if (voiceRef.current) URL.revokeObjectURL(voiceRef.current.url);
      setVoice({ blob: r.blob, url: URL.createObjectURL(r.blob) });
      setVoiceText(r.text);
      setVoiceWords(r.words);
      setVoiceCuts(r.cuts ? { for: list.map((x) => x.id).join(","), at: r.cuts } : null);
      if (r.crew) setCrew(r.crew);
      made = r.crew;
      dirty.current.voice = true;
      save("voice", r.blob);
      refreshMe();
    } catch (e) {
      soundError(e, t("לא הצלחנו ליצור קריינות", "We couldn't create the narration"));
    }
    setSounding("");
    return made;
  };
  // The whole crew in one go: the script shot by shot, the recording, then music picked for it.
  const produce = async () => {
    if (sounding) return;
    setCrewStep(1);
    const tick = setTimeout(() => setCrewStep((x) => (x === 1 ? 2 : x)), 2500);
    const tock = setTimeout(() => setCrewStep((x) => (x === 2 ? 3 : x)), 6000);
    const made = await createVoice(true);
    clearTimeout(tick);
    clearTimeout(tock);
    if (made) {
      setCrewStep(4);
      const genre = made.music as Settings["musicGenre"];
      setSettings((x) => ({ ...x, musicGenre: genre }));
      await createMusic(genre);
    }
    setCrewStep(0);
  };
  const createMusic = async (genre?: Settings["musicGenre"]) => {
    if (sounding) return;
    setSounding("music");
    try {
      const r = await makeMusic({ genre: genre ?? settingsRef.current.musicGenre ?? (settingsRef.current.textStyle === "calm" ? "cinematic" : "deep"), style: settingsRef.current.textStyle ?? "bold", vibe: brand?.vibe, photoStyle: brand?.photoStyle, seconds: reelSeconds() });
      if (musicRef.current) URL.revokeObjectURL(musicRef.current.url);
      setMusic({ blob: r.blob, url: URL.createObjectURL(r.blob), name: t("מוזיקה שנוצרה לסרטון", "Music made for this reel") });
      dirty.current.music = true;
      save("music", r.blob);
      refreshMe();
    } catch (e) {
      soundError(e, t("לא הצלחנו ליצור מוזיקה", "We couldn't create the music"));
    }
    setSounding("");
  };

  // ---------- one-line changes ----------
  const runChange = async (text: string) => {
    const id = uid();
    const snap = {
      info: { ...info },
      settings: { ...settings },
      captions: Object.fromEntries(shots.map((s) => [s.id, s.caption])),
      videos: Object.fromEntries(shots.map((s) => [s.id, s.videoUrl])),
    };
    snapshots.current.set(id, snap);
    setChanges((c) => [{ id, text, reply: "", state: "working", canUndo: false }, ...c]);
    const setC = (patch: Partial<Change>) => setChanges((c) => c.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    try {
      const list = shotsRef.current;
      const state = {
        textStyle: settings.textStyle ?? "bold",
        pace: settings.pace,
        labels: settings.labels,
        texts: { hook: info.hook, name: info.name, location: info.location, price: info.price, cta: info.cta, phone: info.phone, website: info.website },
        shots: list.map((s, i) => ({ shot: i + 1, room: label(lang, ROOMS.find((x) => x.id === s.room) ?? ROOMS[ROOMS.length - 1]), caption: s.caption, hasVideo: s.status === "done" })),
      };
      const { actions, reply } = await understand(text, state);
      let clips = 0;
      for (const a of actions as Action[]) {
        if (a.type === "text") setInfo((i) => ({ ...i, [a.field]: a.value }));
        else if (a.type === "caption") {
          const target = list[a.shot - 1];
          if (target) update(target.id, { caption: a.value });
        } else if (a.type === "style") setSettings((st) => ({ ...st, textStyle: a.value }));
        else if (a.type === "labels") setSettings((st) => ({ ...st, labels: a.value }));
        else if (a.type === "pace") setSettings((st) => ({ ...st, pace: a.value }));
        else if (a.type === "clip") {
          const target = list[a.shot - 1];
          if (target?.videoUrl && target.status === "done") {
            clips++;
            editClip(target.id, a.prompt, a.label || text.slice(0, 20));
          }
        }
      }
      if (!actions.length) setC({ state: "error", reply: reply || t("לא הבנתי מה לשנות. נסו לנסח אחרת.", "I didn't catch what to change. Try rephrasing.") });
      else setC({ state: "done", reply: (reply || t("עודכן", "Updated")) + (clips ? t(` (${clips} קליפים בעריכה, כדקה)`, ` (editing ${pl(clips, "clip", "clips")}, about a minute)`) : ""), canUndo: true });
    } catch (e) {
      setC({ state: "error", reply: e instanceof Error ? e.message : t("השינוי נכשל", "The change failed") });
    }
  };

  const undoChange = (id: string) => {
    const snap = snapshots.current.get(id);
    if (!snap) return;
    setInfo(snap.info);
    setSettings(snap.settings);
    setShots((prev) => prev.map((s) => ({ ...s, caption: snap.captions[s.id], videoUrl: snap.videos[s.id] ?? s.videoUrl })));
    setChanges((c) => c.map((x) => (x.id === id ? { ...x, canUndo: false, reply: t("בוטל", "Undone") } : x)));
  };

  const generateAll = () => {
    shots.filter(needsGeneration).forEach((s) => generate(s.id));
  };

  // poll queued clips and download finished ones
  useEffect(() => {
    if (!live) return;
    const tick = async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const pending = shotsRef.current.filter((s) => (s.status === "queued" || s.status === "rendering") && s.requestId && s.modelKey);
        await Promise.all(
          pending.map(async (s) => {
            try {
              const st = await checkGeneration(s.modelKey!, s.requestId!);
              if (st.status === "queued") update(s.id, { status: "queued", position: st.position });
              else if (st.status === "rendering") update(s.id, { status: "rendering" });
              else if (st.status === "done") {
                const isEdit = s.modelKey!.startsWith("edit");
                update(s.id, {
                  status: "done",
                  videoUrl: st.videoUrl,
                  genSig: s.pendingSig,
                  editError: undefined,
                  versions: isEdit ? [...(s.versions ?? []), { url: st.videoUrl, label: s.editLabel ?? t("עריכה", "Edit") }] : [{ url: st.videoUrl, label: t("מקור", "Original") }],
                });
              } else if (s.modelKey!.startsWith("edit")) {
                update(s.id, { status: "done", editError: st.refunded ? t(`${st.error}. הקרדיט הוחזר.`, `${st.error}. Your credit was refunded.`) : st.error });
                if (st.refunded) refreshMe();
              } else {
                update(s.id, { status: "error", error: st.refunded ? t(`${st.error}. הקרדיטים הוחזרו.`, `${st.error}. Your credits were refunded.`) : st.error });
                if (st.refunded) refreshMe();
              }
            } catch {
              /* network hiccup: try again next tick */
            }
          }),
        );
      } finally {
        polling.current = false;
      }
    };
    tick();
    const iv = setInterval(tick, 4000);
    return () => clearInterval(iv);
  }, [live, update, t]);

  // download finished clips once, keep them in the browser for export
  useEffect(() => {
    for (const s of shots) {
      if (s.status !== "done" || !s.videoUrl) continue;
      if (downloadedFrom.current.get(s.id) === s.videoUrl || downloading.current.has(s.id)) continue;
      const url = s.videoUrl;
      downloading.current.add(s.id);
      fetchVideo(url)
        .then(async (blob) => {
          await save(`vid:${s.id}`, blob);
          downloadedFrom.current.set(s.id, url);
          setMedia((m) => {
            const prev = m[s.id];
            if (!prev) return m;
            if (prev.vid) URL.revokeObjectURL(prev.vid);
            return { ...m, [s.id]: { ...prev, vid: URL.createObjectURL(blob) } };
          });
        })
        .catch(() => setNotice(t("קליפ אחד לא ירד למכשיר. רעננו את העמוד כדי לנסות שוב.", "One clip didn't download to this device. Refresh the page to try again.")))
        .finally(() => downloading.current.delete(s.id));
    }
  }, [shots]);

  // ---------- derived ----------
  const toGenerate = shots.filter(needsGeneration);
  const busyCount = shots.filter((s) => BUSY.has(s.status)).length;
  const cost = toGenerate.length * MODELS[settings.model].pricePerClip;
  const accounts = Boolean(config?.accounts);
  const signedIn = Boolean(me?.user);
  const creditsNeeded = toGenerate.length * CREDITS_PER_CLIP[settings.model];
  const balance = me?.credits?.total ?? 0;
  const readyCount = shots.filter((s) => media[s.id]?.vid).length;
  const totalSeconds = useMemo(() => {
    const per = PACES[settings.pace].seconds;
    return shots.length ? Math.round(shots.length * (per - 0.6) + 0.6 + 3.6) : 0;
  }, [shots.length, settings.pace]);

  // ---------- render ----------
  const brandReady = live && !locked && (!accounts || signedIn);
  const shown = shots.find((s) => s.id === (openShot ?? lastShot));
  const shownIndex = shown ? shots.indexOf(shown) : 0;
  const roomName = (id: RoomId) => {
    const r = ROOMS.find((x) => x.id === id);
    return r ? label(lang, r) : undefined;
  };
  const isStale = (s: Shot) => (s.status === "done" && s.genSig !== sigOf(s, settings.aspect, style)) || belowQuality(s);
  const openCard = (id: string) => {
    setLastShot(id);
    setOpenShot(id);
  };
  const go = (st: typeof step) => {
    setStep(st);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(true);
    },
    onDragLeave: () => setDrag(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDrag(false);
      addFiles(e.dataTransfer.files);
    },
  };
  const picker = (
    <input
      ref={fileInput}
      type="file"
      accept="image/*"
      multiple
      hidden
      onChange={(e) => {
        if (e.target.files) addFiles(e.target.files);
        e.target.value = "";
      }}
    />
  );

  const done = { photos: shots.length > 0, brand: Boolean(brand || info.name || logo), video: shots.length > 0 && readyCount === shots.length };
  const STEPS = [
    { id: "photos", label: t("תמונות", "Photos"), sub: shots.length ? t(`${shots.length} חללים`, pl(shots.length, "space", "spaces")) : t("מעלים את הנכס", "Upload the property") },
    { id: "brand", label: t("מותג ופרטים", "Brand & details"), sub: brand ? brand.name : info.name || t("לוגו, צבעים, טקסט", "Logo, colors, text") },
    { id: "video", label: t("סרטון", "Video"), sub: live ? t(`${readyCount}/${shots.length || 0} קליפים`, `${readyCount}/${shots.length || 0} clips`) : t("תצוגה מקדימה", "Preview") },
  ] as const;

  const stepIndex = STEPS.findIndex((x) => x.id === step);
  const genTotal = shots.filter((s) => BUSY.has(s.status) || (s.status === "done" && s.genSig === sigOf(s, settings.aspect, style))).length;
  const genProgress = genTotal ? (genTotal - busyCount + 0.15) / genTotal : 0;
  const GEN_LINES = useMemo(
    () => [
      t(`יוצר וידאו ל-${busyCount} חללים`, `Creating video for ${pl(busyCount, "space", "spaces")}`),
      t("לומד את עומק החלל", "Reading the depth of the space"),
      t("מתכנן את תנועת המצלמה", "Planning the camera move"),
      t("מרנדר אור וצללים", "Rendering light and shadow"),
      t("שומר על קווים ישרים ועל הרהיטים במקום", "Keeping lines straight and furniture in place"),
      t("כל קליפ לוקח בין דקה לחמש דקות", "Each clip takes one to five minutes"),
    ],
    [busyCount, t],
  );

  // one main action per step
  let primary: React.ReactNode = null;
  if (step === "photos") {
    primary = shots.length ? (
      <button type="button" className="btn btn-primary" onClick={() => go("brand")}>
        {t("המשך למותג", "Continue to brand")} <IconChevron />
      </button>
    ) : (
      <button type="button" className="btn btn-primary" onClick={() => fileInput.current?.click()}>
        {t("בחירת תמונות", "Choose photos")}
      </button>
    );
  } else if (step === "brand") {
    primary = (
      <button type="button" className="btn btn-primary" onClick={() => go("video")} disabled={!shots.length}>
        {t("המשך לסרטון", "Continue to video")} <IconChevron />
      </button>
    );
  } else if (!live || !toGenerate.length) {
    primary = (
      <button type="button" className="btn btn-primary" onClick={() => setPlayer(true)} disabled={!shots.length || busyCount > 0}>
        {busyCount ? t(`יוצר ${busyCount} קליפים…`, `Creating ${pl(busyCount, "clip", "clips")}…`) : readyCount ? t("צפייה וייצוא", "Watch & export") : t("צפייה בתצוגה מקדימה", "Watch the preview")}
      </button>
    );
  } else if (accounts && !signedIn) {
    primary = (
      <Link className="btn btn-primary" href="/login?next=/studio">
        {t("התחברות כדי ליצור וידאו", "Sign in to create video")}
      </Link>
    );
  } else if (accounts && creditsNeeded > balance) {
    primary = (
      <Link className="btn btn-primary" href="/pricing">
        {t(`חסרים ${creditsNeeded - balance} קרדיטים`, `${pl(creditsNeeded - balance, "credit", "credits")} short`)}
      </Link>
    );
  } else {
    primary = (
      <button type="button" className="btn btn-primary" onClick={generateAll} disabled={locked}>
        {t(`יצירת וידאו ל-${toGenerate.length} חללים`, `Create video for ${pl(toGenerate.length, "space", "spaces")}`)}
      </button>
    );
  }
  const costNote =
    step === "video" && live && toGenerate.length > 0 ? (accounts ? t(`${creditsNeeded} קרדיטים${signedIn ? `, יתרה ${balance}` : ""}`, `${pl(creditsNeeded, "credit", "credits")}${signedIn ? `, balance ${balance}` : ""}`) : `~$${cost.toFixed(2)}`) : null;

  return (
    <div className="app">
      {config?.mode === "demo" && <p className="mode">{t("מצב דמו: התצוגה המקדימה מזיזה את התמונות בלבד. כדי לייצר וידאו AI מוסיפים מפתח FAL_KEY בהגדרות השרת.", "Demo mode: the preview only moves the photos. To generate AI video, add a FAL_KEY in the server settings.")}</p>}
      {config?.mode === "mock" && <p className="mode">{t("מצב בדיקה: הקליפים מדומים ולא עולים כסף.", "Test mode: clips are simulated and cost nothing.")}</p>}

      {locked && (
        <form
          className="gate"
          onSubmit={(e) => {
            e.preventDefault();
            const v = (new FormData(e.currentTarget).get("pw") as string).trim();
            setPassword(v);
            setPw(v);
          }}
        >
          <label className="field">
            <span>{t("סיסמת גישה ליצירת וידאו", "Access password for video generation")}</span>
            <input name="pw" type="password" autoComplete="current-password" />
          </label>
          <button className="btn btn-dark" type="submit">
            {t("כניסה", "Enter")}
          </button>
        </form>
      )}

      {hydrated && !user && shots.length > 0 && (
        <div className="notice notice-save">
          <span>{t("הפרויקט נשמר כרגע רק בדפדפן הזה. התחברו כדי לשמור אותו בחשבון ולפתוח מכל מכשיר.", "This project is saved only in this browser for now. Sign in to keep it in your account and open it on any device.")}</span>
          <GoogleButton small />
        </div>
      )}

      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button type="button" className="link" onClick={() => setNotice("")}>
            {t("הבנתי", "Got it")}
          </button>
        </div>
      )}

      <main className={`layout${shots.length ? "" : " is-empty"}`}>
        <div className="col-main">
          {picker}
          <div className="project-bar">
            <p className="project-name">
              <a href="/projects">{t("כל הפרויקטים", "All projects")}</a> / <b>{hydrated ? info.name || t("ללא שם", "Untitled") : ""}</b>
            </p>
            <a className="new-project" href="/studio?new=1">
              <IconPlus /> {t("פרויקט חדש", "New project")}
            </a>
          </div>
          <nav className="progress-head" aria-label={t("שלבים", "Steps")}>
            <div className="progress-top">
              {stepIndex > 0 ? (
                <button type="button" className="back" onClick={() => go(STEPS[stepIndex - 1].id)}>
                  <IconChevron className="flip" /> {STEPS[stepIndex - 1].label}
                </button>
              ) : (
                <span />
              )}
              <span className="progress-count">
                {t(`שלב ${stepIndex + 1} מתוך 3`, `Step ${stepIndex + 1} of 3`)}
              </span>
            </div>
            <ol className="progress-steps">
              {STEPS.map((st, i) => (
                <li key={st.id} className={i < stepIndex || (done[st.id] && i !== stepIndex) ? "is-done" : i === stepIndex ? "is-now" : ""}>
                  <button type="button" onClick={() => go(st.id)} aria-current={step === st.id ? "step" : undefined}>
                    <i />
                    <span>{st.label}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>

          {!hydrated && <Thinking lines={[t("פותח את הפרויקט", "Opening the project")]} />}

          {hydrated && busyCount > 0 && step !== "video" && (
            <button type="button" className="live-strip" onClick={() => go("video")}>
              <Thinking compact lines={GEN_LINES} progress={genProgress} />
              <span>{t("לסרטון", "To the video")}</span>
            </button>
          )}

          {hydrated && step === "photos" && (
            <section className="stage" aria-labelledby="t-photos">
              <header className="stage-head">
                <h1 id="t-photos">{t("תמונות הנכס", "Property photos")}</h1>
                <p>{t("כל תמונה הופכת לקליפ של חלל אחד. לוחצים על תמונה כדי לבחור חלל, תנועת מצלמה ואור.", "Each photo becomes a clip of one space. Tap a photo to choose the space, camera move and light.")}</p>
              </header>
              {shots.length === 0 ? (
                <div className="start">
                  <div className={`drop-empty${drag ? " is-drag" : ""}`} {...dropProps} onClick={() => fileInput.current?.click()} role="button" tabIndex={0}>
                    <span className="drop-art" aria-hidden>
                      <i>
                        <IconFacade />
                        <em>{t("חזית", "Exterior")}</em>
                      </i>
                      <i>
                        <IconInterior />
                        <em>{t("פנים", "Interior")}</em>
                      </i>
                      <i>
                        <IconOutdoor />
                        <em>{t("חוץ", "Outdoor")}</em>
                      </i>
                    </span>
                    <span className="drop-title">{t("גוררים לכאן תמונות של הנכס", "Drag photos of the property here")}</span>
                    <span className="drop-sub">{t("או לוחצים כדי לבחור מהטלפון או מהמחשב. 4 עד 10 תמונות הן Reel של 20–40 שניות.", "Or click to choose from your phone or computer. 4 to 10 photos make a 20–40 second Reel.")}</span>
                  </div>
                  {live && !locked && (
                    <button type="button" className="start-alt" onClick={() => setRenderOpen(true)}>
                      <IconSpark />
                      <span>
                        <b>{t("עוד אין תמונות?", "No photos yet?")}</b>
                        <small>{t("מעלים תוכנית ורפרנסים, ונוצרות הדמיות לכל חלל", "Upload a floor plan and references, and get a render of every space")}</small>
                      </span>
                      <IconChevron className="row-go" />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {adding > 0 && <Thinking compact lines={[t(`מוסיף ${adding} תמונות`, `Adding ${pl(adding, "photo", "photos")}`), t("מקטין ומיישר אותן", "Resizing and straightening them")]} />}
                  {shots.length >= 3 && !shots.some((x) => x.room === "exterior" || x.room === "area") && (
                    <p className="fine">{t("חסרים הבניין והסביבה. סרטון שפותח בחזית הבניין וברחוב מוכר טוב יותר: הוסיפו תמונה של הבניין מבחוץ ותמונה מהשכונה, או צרו להן הדמיה.", "The building and its surroundings are missing. A video that opens on the facade and the street sells better: add a photo of the building from outside and one of the neighbourhood, or render them.")}</p>
                  )}
                  <div className="toolbar">
                    <span>{t(`${shots.length} חללים, לפי סדר ההופעה בסרטון`, `${pl(shots.length, "space", "spaces")}, in the order they appear in the video`)}</span>
                    <span className="toolbar-links">
                      {live && !locked && (
                        <button type="button" className="link" onClick={() => setRenderOpen(true)}>
                          {t("הוספת הדמיות מתוכנית", "Add renders from a floor plan")}
                        </button>
                      )}
                      {shots.length > 1 && (
                        <button type="button" className="link" onClick={sortByTour}>
                          {t("סידור לפי מסלול סיור", "Sort in tour order")}
                        </button>
                      )}
                    </span>
                  </div>
                  <div className={`grid grid-${settings.aspect.replace(":", "x")}`}>
                    {shots.map((s, i) => (
                      <ShotCard
                        key={s.id}
                        shot={s}
                        index={i}
                        aspect={settings.aspect}
                        img={media[s.id]?.img ?? ""}
                        vid={media[s.id]?.vid}
                        stale={isStale(s)}
                        onOpen={() => openCard(s.id)}
                      />
                    ))}
                    <button type="button" className={`card card-add${drag ? " is-drag" : ""}`} {...dropProps} onClick={() => fileInput.current?.click()}>
                      <span className="card-media" style={{ aspectRatio: `${ASPECTS[settings.aspect].w} / ${ASPECTS[settings.aspect].h}` }}>
                        <IconPlus />
                        <b>{adding > 0 ? t(`מוסיף ${adding}…`, `Adding ${adding}…`) : t("הוספת תמונות", "Add photos")}</b>
                      </span>
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {step === "brand" && (
            <section className="stage" aria-labelledby="t-brand">
              <header className="stage-head">
                <h1 id="t-brand">{t("מותג ופרטים", "Brand & details")}</h1>
                <p>{t("מה יופיע על הסרטון ובאיזו שפה הוא ייראה.", "What appears on the video, and the look it will have.")}</p>
              </header>

              <div className="block">
                <div className="block-head">
                  <IconSpark className="assist-star" />
                  <div>
                    <h2>{t("המותג", "Brand")}</h2>
                    <p>{t("מדביקים קישור לאתר החברה ומקבלים לוגו, צבעים, פונטים ושפת צילום. אפשר גם לדלג ולהעלות לוגו ידנית למטה.", "Paste a link to the company website and get the logo, colors, fonts and photo style. Or skip it and upload a logo yourself below.")}</p>
                  </div>
                </div>
                <BrandPanel
                  brand={brand}
                  logoUrl={logo?.url}
                  busy={brandBusy}
                  error={brandError}
                  canRead={brandReady}
                  onRead={fetchBrand}
                  onChange={patchBrand}
                  onRemove={removeBrand}
                  onLogo={setLogoBlob}
                />
              </div>

              <div className="block">
                <h2>{t("פורמט", "Format")}</h2>
                <p className="block-sub">{t("איפה הסרטון יתפרסם. אפשר לייצא שוב בפורמט אחר בכל שלב.", "Where the video will be posted. You can export again in another format at any time.")}</p>
                <FormatTabs value={settings.aspect} onChange={(aspect) => setSettings({ ...settings, aspect })} />
              </div>

              <div className="block">
                <h2>{t("טקסט על הסרטון", "On-screen text")}</h2>
                <p className="block-sub">{t("שם ומיקום בפתיחה. מחיר, קריאה לפעולה וטלפון בכרטיס הסיום.", "Name and location at the opening. Price, call to action and phone on the end card.")}</p>
                <div className="row-2">
                  <label className="field">
                    <span>{t("שם הפרויקט", "Project name")}</span>
                    <input value={info.name} onChange={(e) => setInfo({ ...info, name: e.target.value })} placeholder="Olive Residences" />
                  </label>
                  <label className="field">
                    <span>{t("מיקום", "Location")}</span>
                    <input value={info.location} onChange={(e) => setInfo({ ...info, location: e.target.value })} placeholder={t("זכרון יעקב", "Zichron Yaakov")} />
                  </label>
                </div>
                <label className="field">
                  <span>{t("שורת מחיר", "Price line")}</span>
                  <input value={info.price} onChange={(e) => setInfo({ ...info, price: e.target.value })} placeholder={t("4 חדרים החל מ-2,890,000 ₪", "3 bedrooms from ₪2,890,000")} />
                </label>
                <label className="field">
                  <span>{t("קריאה לפעולה", "Call to action")}</span>
                  <input value={info.cta} onChange={(e) => setInfo({ ...info, cta: e.target.value })} placeholder={t("לתיאום סיור בדירה לדוגמה", "Book a visit to the show apartment")} />
                </label>
                <div className="row-2">
                  <label className="field">
                    <span>{t("טלפון", "Phone")}</span>
                    <input dir="ltr" inputMode="tel" value={info.phone} onChange={(e) => setInfo({ ...info, phone: e.target.value })} placeholder="*5555" />
                  </label>
                  <label className="field">
                    <span>{t("אתר", "Website")}</span>
                    <input dir="ltr" inputMode="url" value={info.website ?? ""} onChange={(e) => setInfo({ ...info, website: e.target.value })} placeholder="yourcompany.co.il" />
                  </label>
                </div>
                <div className="row-2">
                  <div className="field">
                    <span>{t("לוגו", "Logo")}</span>
                    <label className="file">
                      <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" hidden onChange={(e) => e.target.files?.[0] && setLogoBlob(e.target.files[0])} />
                      {logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logo.url} alt={t("הלוגו", "The logo")} />
                      ) : (
                        t("העלאת לוגו", "Upload logo")
                      )}
                    </label>
                  </div>
                  <label className="field">
                    <span>{t("צבע כרטיס הסיום", "End card color")}</span>
                    <span className="color">
                      <input type="color" value={info.brand} onChange={(e) => setInfo({ ...info, brand: e.target.value })} />
                      <code dir="ltr">{info.brand}</code>
                    </span>
                  </label>
                </div>
                <LogoMaker name={info.name || brand?.name || ""} color={info.brand} onLogo={setLogoBlob} />
              </div>
            </section>
          )}

          {step === "video" && (
            <section className="stage" aria-labelledby="t-video">
              <header className="stage-head">
                <h1 id="t-video">{t("הסרטון", "The video")}</h1>
                <p>{live ? t("יוצרים וידאו AI לכל חלל, צופים ומייצאים.", "Create AI video for every space, watch and export.") : t("צופים בתצוגה המקדימה ומייצאים.", "Watch the preview and export.")}</p>
              </header>

              {shots.length === 0 ? (
                <div className="block empty-block">
                  <p>{t("עוד אין תמונות.", "No photos yet.")}</p>
                  <button type="button" className="btn btn-outline" onClick={() => go("photos")}>
                    {t("להוספת תמונות", "Add photos")}
                  </button>
                </div>
              ) : (
                <>
                  {busyCount > 0 && (
                    <div className="block">
                      <Thinking lines={GEN_LINES} progress={genProgress} />
                      <p className="fine">
                        {t(`${genTotal - busyCount} מתוך ${genTotal} קליפים מוכנים. אפשר לסגור את המסך, היצירה ממשיכה ונשמרת.`, `${genTotal - busyCount} of ${genTotal} clips ready. You can close this screen; generation continues and is saved.`)}
                      </p>
                    </div>
                  )}
                  <button type="button" className="poster" onClick={() => setPlayer(true)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={media[shots[0].id]?.img} alt="" />
                    <span className="poster-play">
                      <IconPlay />
                    </span>
                    <span className="poster-text">
                      <b>{info.name || t("צפייה ב-⁠Reel", "Watch the Reel")}</b>
                      <small>
                        {t(`כ-${totalSeconds} שניות, ${ASPECTS[settings.aspect].hint}`, `About ${totalSeconds} seconds, ${ASPECTS[settings.aspect].hintEn}`)}
                      </small>
                    </span>
                  </button>

                  {live && (
                    <ChangeBar busy={false} disabled={locked} log={changes} onSend={runChange} onUndo={undoChange} />
                  )}

                  <button type="button" className="ads-entry" onClick={() => setAdsOpen(true)} disabled={!shots.length}>
                    <span className="ads-entry-thumbs" aria-hidden>
                      {shots.slice(0, 3).map((s) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={s.id} src={media[s.id]?.img} alt="" />
                      ))}
                    </span>
                    <span className="ads-entry-text">
                      <b>{t("גם מודעות תמונה", "Image ads too")}</b>
                      <small>{t("אותו מיתוג וטקסטים, לפיד, לסטורי ולמודעות. בלי עלות נוספת.", "Same branding and text, for feed, stories and ads. No extra cost.")}</small>
                    </span>
                  </button>

                  {live && (
                    <button type="button" className="ads-entry tour-entry" onClick={() => setTourOpen(true)} disabled={locked}>
                      <span className="tour-entry-art" aria-hidden>
                        <IconTour />
                      </span>
                      <span className="ads-entry-text">
                        <b>{t("גם סיור אינטראקטיבי", "An interactive tour too")}</b>
                        <small>
                          {tour
                            ? tourApi.busy
                              ? t(`${tourApi.ready} מתוך ${tourApi.total} חלקים מוכנים`, `${tourApi.ready} of ${tourApi.total} parts ready`)
                              : t(`${tour.spaces.length} חללים${tour.published ? " · קישור פעיל" : ""}`, `${pl(tour.spaces.length, "space", "spaces")}${tour.published ? " · link is live" : ""}`)
                            : t("הקונים מסתובבים בנכס: מבט 360° בכל חלל, מעבר בין חללים ותאורה מבוקר עד לילה.", "Buyers walk through the property: a 360° view of every space, moving between spaces, and lighting from morning to night.")}
                        </small>
                      </span>
                    </button>
                  )}

                  <div className="block texts">
                    <h2>{t("טקסט על הסרטון", "On-screen text")}</h2>
                    <p className="block-sub">{t("משפט פתיחה שעוצר גלילה, שורה אחת לכל חלל, וקריאה לפעולה בסוף.", "A scroll-stopping opening line, one line per space, and a call to action at the end.")}</p>
                    <div className="field">
                      <span>{t("סגנון", "Style")}</span>
                      <div className="seg">
                        <button type="button" aria-pressed={(settings.textStyle ?? "bold") === "bold"} onClick={() => setSettings({ ...settings, textStyle: "bold" })}>
                          <b>{t("פרפורמנס", "Performance")}</b>
                          <small>{t("טקסט בולט על משטחי צבע", "Bold text on color blocks")}</small>
                        </button>
                        <button type="button" aria-pressed={settings.textStyle === "calm"} onClick={() => setSettings({ ...settings, textStyle: "calm" })}>
                          <b>{t("יוקרה שקטה", "Quiet luxury")}</b>
                          <small>{t("טקסט עדין על התמונה", "Subtle text over the photo")}</small>
                        </button>
                      </div>
                    </div>
                    {writing ? (
                      <Thinking lines={[t("כותב משפט פתיחה", "Writing the opening line"), t("מנסח שורה לכל חלל", "Wording a line for each space"), t("בוחר קריאה לפעולה", "Choosing a call to action")]} />
                    ) : (
                      <>
                        <label className="field">
                          <span>{t("משפט פתיחה", "Opening line")}</span>
                          <input value={info.hook ?? ""} onChange={(e) => setInfo({ ...info, hook: e.target.value })} placeholder={t("למשל: 4 חדרים מול הים ביפו", "e.g. 3 bedrooms facing the sea in Jaffa")} />
                        </label>
                        {shots.map((s, i) => (
                          <div key={s.id} className="texts-row">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={media[s.id]?.img} alt="" />
                            <input
                              value={s.caption ?? ""}
                              onChange={(e) => update(s.id, { caption: e.target.value })}
                              placeholder={s.room === "other" ? t(`חלל ${i + 1}`, `Space ${i + 1}`) : roomName(s.room)}
                              aria-label={t(`השורה של חלל ${i + 1}`, `Line for space ${i + 1}`)}
                            />
                          </div>
                        ))}
                        <label className="field">
                          <span>{t("קריאה לפעולה", "Call to action")}</span>
                          <input value={info.cta} onChange={(e) => setInfo({ ...info, cta: e.target.value })} placeholder={t("לתיאום סיור בנכס", "Book a viewing")} />
                        </label>
                        {live && (
                          <button type="button" className="btn btn-outline btn-small" onClick={writeTexts} disabled={locked}>
                            {t("כתיבה מחדש לפי המותג", "Rewrite to match the brand")}
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {live && (
                    <div className="block">
                      <h2>{t("קליפים", "Clips")}</h2>
                      <ul className="clips">
                        {shots.map((s, i) => {
                          const busy = BUSY.has(s.status);
                          return (
                            <li key={s.id}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={media[s.id]?.img} alt="" />
                              <span className="clip-text">
                                <b>
                                  {i + 1}. {roomName(s.room)}
                                </b>
                                <small className={s.status === "error" ? "is-error" : ""}>{statusLine(s, isStale(s), live, t)}</small>
                              </span>
                              {busy ? (
                                <span className="spinner" aria-label={t("בעבודה", "Working")} />
                              ) : s.status === "done" && !isStale(s) ? (
                                <IconCheck className="clip-ok" />
                              ) : (
                                <button type="button" className="btn btn-quiet btn-small" onClick={() => generate(s.id)} disabled={locked || (accounts && !signedIn)}>
                                  {s.status === "error" ? t("ניסיון נוסף", "Try again") : s.status === "done" ? t("יצירה מחדש", "Regenerate") : t("יצירה", "Generate")}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  <div className="block">
                    <h2>{t("עריכה", "Editing")}</h2>
                    <div className="field">
                      <span>{t("תצוגה", "Layout")}</span>
                      <div className="seg">
                        <button type="button" aria-pressed={settings.layout === "full"} onClick={() => setSettings({ ...settings, layout: "full" })}>
                          <b>{t("מסך מלא", "Full screen")}</b>
                          <small>{t("סיור בנכס", "Property tour")}</small>
                        </button>
                        <button type="button" aria-pressed={settings.layout === "split"} onClick={() => setSettings({ ...settings, layout: "split" })}>
                          <b>{t("לפני ואחרי", "Before & after")}</b>
                          <small>{t("תמונה מול וידאו", "Photo next to video")}</small>
                        </button>
                      </div>
                    </div>
                    <div className="field">
                      <span>{t("קצב", "Pace")}</span>
                      <div className="seg">
                        {(Object.keys(PACES) as Pace[]).map((k) => (
                          <button key={k} type="button" aria-pressed={settings.pace === k} onClick={() => setSettings({ ...settings, pace: k })}>
                            <b>{label(lang, PACES[k])}</b>
                            <small>{t(`${PACES[k].seconds} שניות לחלל`, `${PACES[k].seconds} seconds per space`)}</small>
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="toggle">
                      <span>
                        <b>{t("שמות החללים על המסך", "Space names on screen")}</b>
                      </span>
                      <input type="checkbox" role="switch" checked={settings.labels} onChange={(e) => setSettings({ ...settings, labels: e.target.checked })} />
                    </label>
                    {logo && (
                      <label className="toggle">
                        <span>
                          <b>{t("לוגו לאורך הסרטון", "Logo throughout the video")}</b>
                          <small>{t("כבוי: הלוגו מופיע רק במסך הסיום", "Off: the logo shows on the end card only")}</small>
                        </span>
                        <input type="checkbox" role="switch" checked={!!settings.logoOnClips} onChange={(e) => setSettings({ ...settings, logoOnClips: e.target.checked })} />
                      </label>
                    )}
                    <div className="toggle">
                      <span>
                        <b>{t("מוזיקה", "Music")}</b>
                        <small dir="auto">{music ? music.name : t("בלי מוזיקה", "No music")}</small>
                      </span>
                      <span className="music">
                        {music && (
                          <button
                            type="button"
                            className="link"
                            onClick={() => {
                              URL.revokeObjectURL(music.url);
                              setMusic(null);
                              remove("music");
                            }}
                          >
                            {t("הסרה", "Remove")}
                          </button>
                        )}
                        <label className="btn btn-outline btn-small">
                          <input
                            type="file"
                            accept="audio/*"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              if (music) URL.revokeObjectURL(music.url);
                              setMusic({ blob: f, url: URL.createObjectURL(f), name: f.name });
                              dirty.current.music = true;
                              save("music", f);
                            }}
                          />
                          {music ? t("החלפה", "Replace") : t("העלאה", "Upload")}
                        </label>
                        {live && (
                          <>
                          <select className="voice-pick" value={settings.musicGenre ?? (settings.textStyle === "calm" ? "cinematic" : "deep")} onChange={(e) => setSettings((x) => ({ ...x, musicGenre: e.target.value as Settings["musicGenre"] }))} aria-label={t("סגנון מוזיקה", "Music style")}>
                            <option value="deep">{t("דיפ האוס", "Deep house")}</option>
                            <option value="afro">{t("אפרו האוס", "Afro house")}</option>
                            <option value="amapiano">{t("אמפיאנו", "Amapiano")}</option>
                            <option value="cinematic">{t("סינמטי", "Cinematic")}</option>
                          </select>
                          <button type="button" className="btn btn-outline btn-small" disabled={!!sounding || !shots.length} onClick={() => createMusic()}>
                            {sounding === "music" ? <span className="spinner" /> : null}
                            {sounding === "music" ? t("יוצר, כדקה…", "Creating, about a minute…") : t("יצירה ב-AI", "Create with AI")}
                          </button>
                          </>
                        )}
                      </span>
                    </div>
                    {live && (
                      <div className="field crew">
                        <div className="toggle">
                          <span>
                            <b>{t("צוות ההפקה", "The production crew")}</b>
                            <small>{t("קריאייטיב פרפורמנס, במאי ועורך, כולם AI: הוק שעוצר גלילה, שורה לכל שוט, חיתוך על המילים, כתוביות ומוזיקה", "A performance creative, a director and an editor, all AI: a scroll-stopping hook, a line per shot, cuts on the words, captions and music")}</small>
                          </span>
                          <button type="button" className="btn btn-primary btn-small" disabled={!!sounding || !!crewStep || !shots.length} onClick={produce}>
                            {crewStep ? <span className="spinner" /> : null}
                            {crewStep ? t("הצוות עובד…", "The crew is working…") : crew ? t("הפקה מחדש", "Produce again") : t("הפקה מלאה", "Full production")}
                          </button>
                        </div>
                        {crewStep > 0 && (
                          <ol className="crew-steps">
                            {[
                              t("קריאייטיב: זווית מכירה והוק", "Creative: the selling angle and the hook"),
                              t("במאי: שורה לכל שוט", "Director: a line for every shot"),
                              t("עורך לשון: בדיקת העברית, מילה במילה", "Language editor: the Hebrew is checked, word by word"),
                              t("קריינות: המתווך מקליט, ומאזינים להקלטה", "Narration: the agent records, and the take is listened to"),
                              t("עורך: חיתוך על המילים ומוזיקה", "Editor: cuts on the words, and music"),
                            ].map((x, i) => (
                              <li key={i} data-state={crewStep > [1, 2, 3, 3, 4][i] || (i === 2 && crewStep === 3) ? "done" : crewStep === [1, 2, 3, 3, 4][i] ? "now" : "next"}>{x}</li>
                            ))}
                          </ol>
                        )}
                        {crew && !crewStep && (
                          <dl className="crew-notes">
                            <dt>{t("קריאייטיב", "Creative")}</dt>
                            <dd>{crew.angle}</dd>
                            <dt>{t("במאי", "Director")}</dt>
                            <dd>{crew.director}</dd>
                            <dt>{t("עורך", "Editor")}</dt>
                            <dd>{crew.editor}</dd>
                            {crew.check && (
                              <>
                                <dt>{t("עורך לשון", "Language editor")}</dt>
                                <dd>
                                  {crew.check.edited ? (crew.check.fixes.length ? t(`תוקנו ${crew.check.fixes.length} ניסוחים: ${crew.check.fixes.join(" · ")}`, `${crew.check.fixes.length} fixes: ${crew.check.fixes.join(" · ")}`) : t("העברית נבדקה, לא נדרשו תיקונים.", "Checked, nothing to fix.")) : t("הבדיקה לא רצה הפעם.", "The check did not run this time.")}
                                  {crew.check.heard !== null ? t(` בהאזנה חוזרת להקלטה זוהו ${crew.check.heard}% מהמילים.`, ` Listening back, ${crew.check.heard}% of the words were heard.`) : ""}
                                </dd>
                              </>
                            )}
                          </dl>
                        )}
                      </div>
                    )}
                    {live && (
                      <div className="field narration">
                        <div className="toggle">
                          <span>
                            <b>{t("קריינות", "Narration")}</b>
                            <small>{voice ? t("קריינות מוכנה, מתנגנת מעל המוזיקה", "Narration is ready and plays over the music") : t("קריין שמלווה את הסיור, בקול אנושי", "A narrator walks through the home, in a human voice")}</small>
                          </span>
                          <span className="music">
                            <select className="voice-pick" value={voiceBy} onChange={(e) => setVoiceBy(e.target.value as VoiceBy)} aria-label={t("קול", "Voice")}>
                              <option value="f">{t("שרה · מתווכת נלהבת", "Woman, lively")}</option>
                              <option value="m">{t("דוריאן · מתווך נלהב", "Man, lively")}</option>
                              <option value="f2">{t("שני · מתווכת רגועה", "Woman, calm")}</option>
                              {myVoice && <option value="mine">{t("הקול שלי", "My voice")}</option>}
                              <option value="m2">{t("נמרוד · מתווך רגוע", "Man, calm")}</option>
                            </select>
                            {voice && (
                              <button
                                type="button"
                                className="link"
                                onClick={() => {
                                  URL.revokeObjectURL(voice.url);
                                  setVoice(null);
                                  setVoiceWords([]);
                                  setVoiceCuts(null);
                                  remove("voice");
                                }}
                              >
                                {t("הסרה", "Remove")}
                              </button>
                            )}
                            <button type="button" className="btn btn-outline btn-small" disabled={!!sounding || !shots.length} onClick={() => createVoice(true)}>
                              {sounding === "voice" ? <span className="spinner" /> : null}
                              {sounding === "voice" ? t("מקליט…", "Recording…") : voice ? t("כתיבה והקלטה מחדש", "Rewrite and record") : t("יצירת קריינות", "Create narration")}
                            </button>
                          </span>
                        </div>
                        <details className="my-voice">
                          <summary>{myVoice ? t("הקול שלי מוכן. החלפת ההקלטה", "My voice is ready. Replace the recording") : t("רוצים שהסרטון ידבר בקול שלכם?", "Want the video to speak in your own voice?")}</summary>
                          <p className="fine">{t("מעלים הקלטה נקייה שלכם מדברים, 30 שניות עד שתי דקות (הקלטה מהטלפון מספיקה), בלי מוזיקה ורעש ברקע. הקול נשמר בדפדפן הזה ומשמש רק לסרטונים שלכם.", "Upload a clean recording of you speaking, 30 seconds to two minutes (a phone recording is enough), with no music or background noise. The voice is kept in this browser and used only for your videos.")}</p>
                          <label className="check">
                            <input type="checkbox" checked={myVoiceOk} onChange={(e) => setMyVoiceOk(e.target.checked)} />
                            <span>{t("זה הקול שלי, או שיש לי רשות מבעל הקול להשתמש בו", "This is my voice, or I have the owner's permission to use it")}</span>
                          </label>
                          <label className={`btn btn-outline btn-small${!myVoiceOk || cloning ? " disabled" : ""}`}>
                            <input
                              type="file"
                              accept="audio/*,.m4a,.mp3,.wav"
                              hidden
                              disabled={!myVoiceOk || cloning}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (f) makeMyVoice(f);
                              }}
                            />
                            {cloning ? <span className="spinner" /> : null}
                            {cloning ? t("יוצר את הקול…", "Creating the voice…") : t("העלאת הקלטה", "Upload a recording")}
                          </label>
                        </details>
                        {(voice || voiceText) && (
                          <>
                            {voiceWords.length > 0 && (
                              <label className="check">
                                <input type="checkbox" checked={settings.wordCaptions !== false} onChange={(e) => setSettings((x) => ({ ...x, wordCaptions: e.target.checked }))} />
                                <span>{t("כתוביות שעוקבות אחרי הקריינות, מילה אחרי מילה", "Captions that follow the narration, word by word")}</span>
                              </label>
                            )}
                            <small className="fine">{t("שורה לכל שוט לפי הסדר, והשורה האחרונה למסך הסיום. כך הקריינות נשארת על התמונה.", "One line per shot, in order, and the last line for the end card. That keeps the voice on the picture.")}</small>
                            <textarea rows={7} value={voiceText} onChange={(e) => setVoiceText(e.target.value)} aria-label={t("טקסט הקריינות", "Narration text")} />
                            <div className="narration-row">
                              <audio controls src={voice?.url} preload="none" />
                              <button type="button" className="link" disabled={!!sounding || !voiceText.trim()} onClick={() => createVoice(false)}>
                                {t("הקלטה מחדש של הטקסט הזה", "Record this text again")}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {live && (
                    <div className="block">
                      <h2>{t("איכות", "Quality")}</h2>
                      <div className="field">
                        <div className="seg seg-quality">
                          {(Object.keys(QUALITIES) as Quality[]).map((q) => {
                            const k = QUALITIES[q].model;
                            return (
                              <button key={q} type="button" aria-pressed={qualityOf(settings.model) === q} onClick={() => setSettings({ ...settings, model: k })}>
                                <b>{label(lang, QUALITIES[q])}</b>
                                <small>{lang === "en" ? QUALITIES[q].noteEn : QUALITIES[q].note}</small>
                                <small className="q-cost">
                                  {accounts ? t(`${CREDITS_PER_CLIP[k]} קרדיטים לחלל`, `${pl(CREDITS_PER_CLIP[k], "credit", "credits")} per space`) : <span dir="ltr">~${MODELS[k].pricePerClip.toFixed(2)} {t("לחלל", "per space")}</span>}
                                </small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        {shots.length > 0 && <aside className="col-side">
          <section
            className="sum"
            aria-label={t("ה-⁠Reel", "The Reel")}
            style={shots[0] && media[shots[0].id] ? ({ "--photo": `url(${media[shots[0].id].img})` } as React.CSSProperties) : undefined}
          >
            <p className="sum-head">
              <b>{info.name || t("ה-⁠Reel", "The Reel")}</b>
            </p>
            <p className="sum-sub">{shots.length ? t(`${shots.length} חללים, כ-${totalSeconds} שניות, ${ASPECTS[settings.aspect].hint}`, `${pl(shots.length, "space", "spaces")}, about ${totalSeconds} seconds, ${ASPECTS[settings.aspect].hintEn}`) : t("מתחילים מתמונות של הנכס", "Start with photos of the property")}</p>
            <SaveState cloud={cloud} user={user} />
            {shots.length > 0 && (
              <div className="sum-thumbs" aria-hidden>
                {shots.slice(0, 8).map((s) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={s.id} src={media[s.id]?.img} alt="" className={s.status === "done" ? "is-ready" : ""} />
                ))}
              </div>
            )}
            <div className="sum-actions">
              {costNote && <p className="sum-total">{costNote}</p>}
              {primary}
              {shots.length > 0 && step !== "video" && (
                <button type="button" className="btn btn-outline" onClick={() => setPlayer(true)}>
                  <IconPlay /> {t("תצוגה מקדימה", "Preview")}
                </button>
              )}
            </div>
          </section>
        </aside>}
      </main>

      <div className="bar">
        {busyCount > 0 && (
          <span className="bar-progress" aria-hidden>
            <span style={{ width: `${genProgress * 100}%` }} />
          </span>
        )}
        <div className="bar-info">
          <b>
            {t(`שלב ${stepIndex + 1}/3 · ${STEPS[stepIndex].label}`, `Step ${stepIndex + 1}/3 · ${STEPS[stepIndex].label}`)}
          </b>
          <small>{busyCount ? t(`${genTotal - busyCount}/${genTotal} קליפים מוכנים`, `${genTotal - busyCount}/${genTotal} clips ready`) : costNote ?? STEPS[stepIndex].sub}</small>
        </div>
        <div className="bar-actions">{primary}</div>
      </div>

      {shown && (
        <ShotSheet
          open={Boolean(openShot)}
          shot={shown}
          index={shownIndex}
          count={shots.length}
          aspect={settings.aspect}
          img={media[shown.id]?.img ?? ""}
          vid={media[shown.id]?.vid}
          stale={isStale(shown)}
          live={live}
          canGenerate={live && !locked}
          style={style}
          onChange={(patch) => update(shown.id, patch)}
          onMove={(d) => move(shown.id, d)}
          onRemove={() => {
            setOpenShot(null);
            setLastShot(null);
            removeShot(shown.id);
          }}
          onGenerate={() => generate(shown.id)}
          onEdit={(prompt, label) => editClip(shown.id, prompt, label)}
          onPickVersion={(url) => update(shown.id, { videoUrl: url })}
          others={shots.filter((x) => x.id !== shown.id && !x.endId).map((x) => ({ id: x.id, img: media[x.id]?.img ?? "", room: x.room }))}
          deriving={deriving}
          onDerive={(kind) => derive(shown.id, kind)}
          renderCost={accounts ? t(`${CREDITS_PER_RENDER} קרדיט`, pl(CREDITS_PER_RENDER, "credit", "credits")) : ""}
          editCost={accounts ? t(`${CREDITS_PER_EDIT.edit720} קרדיט`, pl(CREDITS_PER_EDIT.edit720, "credit", "credits")) : `~$${EDITS.edit720.pricePerClip.toFixed(2)}`}
          onClose={() => setOpenShot(null)}
        />
      )}

      <RenderSheet
        open={renderOpen}
        onClose={() => setRenderOpen(false)}
        aspect={settings.aspect}
        costLine={accounts ? t(`{n} קרדיטים (${CREDITS_PER_RENDER} להדמיה)`, `{n} credits (${CREDITS_PER_RENDER} per render)`) : t(`כ-$${RENDERS.render.pricePerImage.toFixed(2)} להדמיה`, `About $${RENDERS.render.pricePerImage.toFixed(2)} per render`)}
        onAdd={addRender}
        onPanos={setTourSeeds}
        initialBrief={renderBrief}
      />

      <AdsSheet
        open={adsOpen}
        onClose={() => setAdsOpen(false)}
        shots={shots}
        imageBlob={(id) => blobs.current.get(id)}
        info={info}
        settings={settings}
        logo={logo?.blob}
        brand={brand}
      />

      <TourSheet
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        api={tourApi}
        shots={shots}
        media={media}
        imageBlob={(id) => blobs.current.get(id)}
        name={info.name}
        model={settings.model}
        accounts={accounts}
        signedIn={signedIn}
        balance={balance}
        seeds={tourSeeds}
        onSeeded={() => setTourSeeds(undefined)}
        share={{ user: Boolean(user), state: cloud, link: typeof location === "undefined" ? "" : `${location.origin}/tour/${pid.current}` }}
      />

      {player && (
        <PlayerSheet
          shots={shots}
          media={media}
          imageBlob={(id) => blobs.current.get(id)}
          info={info}
          settings={settings}
          logo={logo?.blob}
          brand={brand}
          musicUrl={music?.url}
          voiceUrl={voice?.url}
          words={voice && settings.wordCaptions !== false ? voiceWords : undefined}
          cuts={voice && voiceCuts && voiceCuts.for === shots.map((x) => x.id).join(",") ? voiceCuts.at : undefined}
          onClose={() => setPlayer(false)}
        />
      )}
    </div>
  );
}

function SaveState({ cloud, user }: { cloud: "off" | "saving" | "saved" | "error"; user: User | null }) {
  const t = useT();
  if (!user) return <p className="save-state">{t("נשמר רק בדפדפן הזה", "Saved only in this browser")}</p>;
  return (
    <p className={`save-state is-${cloud}`}>
      {cloud === "saving" ? t("שומר בחשבון…", "Saving to your account…") : cloud === "error" ? t("השמירה בחשבון נכשלה, ננסה שוב", "Saving to your account failed, we'll try again") : t("נשמר בחשבון", "Saved to your account")}
    </p>
  );
}

export function GoogleButton({ small, next = "/studio" }: { small?: boolean; next?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={`btn btn-google${small ? " btn-small" : ""}`}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const { error } = await signInWithGoogle(next);
        if (error) {
          setBusy(false);
          alert(t("ההתחברות עם Google עוד לא מוגדרת. נסו שוב בהמשך.", "Google sign-in isn't set up yet. Try again later."));
        }
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden className="g-logo">
        <path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8z" />
        <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2.1v2.8A11 11 0 0 0 12 23z" />
        <path fill="#FBBC05" d="M5.7 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z" />
        <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.1-3.1A11 11 0 0 0 2.1 7.1l3.6 2.8C6.6 7.4 9.1 5.4 12 5.4z" />
      </svg>
      {busy ? t("מעביר ל-Google…", "Taking you to Google…") : t("התחברות עם Google", "Sign in with Google")}
    </button>
  );
}

// Output formats as tabs; the underline slides to the chosen one.
function FormatTabs({ value, onChange }: { value: Aspect; onChange: (a: Aspect) => void }) {
  const t = useT();
  const lang = useLang();
  const ref = useRef<HTMLDivElement>(null);
  const [line, setLine] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (el) setLine({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [value]);
  return (
    <div className="tabs" role="tablist" aria-label={t("פורמט", "Format")} ref={ref}>
      {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
        <button key={a} type="button" role="tab" aria-selected={value === a} onClick={() => onChange(a)}>
          <IconFrame w={ASPECTS[a].w} h={ASPECTS[a].h} />
          <span>{lang === "en" ? ASPECTS[a].hintEn : ASPECTS[a].hint}</span>
        </button>
      ))}
      {line && <i className="tabs-line" style={{ width: line.w, transform: `translateX(${line.x}px)` }} />}
    </div>
  );
}
