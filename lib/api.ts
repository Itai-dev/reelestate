import type { EditKey, ModelKey, RenderKey, TourKey } from "./presets";
import type { Layout } from "./layout";
import type { T } from "./i18n";

const PW_KEY = "reel-estate:pw";

export function getPassword() {
  try {
    return localStorage.getItem(PW_KEY) ?? "";
  } catch {
    return "";
  }
}
export function setPassword(v: string) {
  try {
    localStorage.setItem(PW_KEY, v);
  } catch {}
}

function headers(): Record<string, string> {
  const pw = getPassword();
  return pw ? { "x-app-password": pw } : {};
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

const t: T = (he, en) => (typeof document !== "undefined" && document.documentElement.lang === "en" ? en : he);

async function json<R>(res: Response): Promise<R> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new ApiError(data.error || t(`שגיאת שרת (${res.status})`, `Server error (${res.status})`), data.code);
  return data as R;
}

export type Config = { mode: "live" | "demo" | "mock"; accounts: boolean; protected: boolean };
export const getConfig = () => fetch("/api/config").then((r) => json<Config>(r));

export async function uploadImage(blob: Blob): Promise<string> {
  const fd = new FormData();
  fd.append("file", blob, "shot.jpg");
  const r = await fetch("/api/upload", { method: "POST", body: fd, headers: headers() });
  return (await json<{ url: string }>(r)).url;
}

export async function startGeneration(model: ModelKey, imageUrl: string, prompt: string, endImageUrl?: string): Promise<string> {
  const r = await fetch("/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers() },
    body: JSON.stringify({ model, imageUrl, prompt, endImageUrl }),
  });
  return (await json<{ requestId: string }>(r)).requestId;
}

export type GenStatus =
  | { status: "queued"; position?: number }
  | { status: "rendering" }
  | { status: "done"; videoUrl: string }
  | { status: "error"; error: string; refunded?: boolean };

export async function checkGeneration(model: ModelKey | EditKey | RenderKey | TourKey, id: string): Promise<GenStatus> {
  const q = new URLSearchParams({ model, id });
  const r = await fetch(`/api/status?${q}`, { headers: headers() });
  return json<GenStatus>(r);
}

// Downloads a finished clip as a Blob (direct first, then through our proxy).
export async function fetchVideo(url: string): Promise<Blob> {
  if (url.startsWith("/")) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("clip download failed");
    return r.blob();
  }
  const attempts: (() => Promise<Response>)[] = [() => fetch(url, { mode: "cors" })];
  const u = new URL(url);
  const m = /^(?:(v2|v3|v3b|v3c)\.)?fal\.media$/.exec(u.hostname);
  if (m) attempts.push(() => fetch(`/fal-media/${m[1] ?? "root"}${u.pathname}`));
  attempts.push(() => fetch(`/api/media?url=${encodeURIComponent(url)}`, { headers: headers() }));
  for (const go of attempts) {
    try {
      const r = await go();
      if (r.ok) return await r.blob();
    } catch {
      /* try the next route */
    }
  }
  throw new Error("clip download failed");
}

export async function readBrand(url: string): Promise<{ brand: import("./brand").Brand; logo: string | null }> {
  const r = await fetch("/api/brand", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers() },
    body: JSON.stringify({ url }),
  });
  return json(r);
}

export async function startEdit(videoUrl: string, prompt: string): Promise<string> {
  const r = await fetch("/api/edit", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers() },
    body: JSON.stringify({ model: "edit720", videoUrl, prompt }),
  });
  return (await json<{ requestId: string }>(r)).requestId;
}

export async function writeScript(body: unknown): Promise<{ hook: string; captions: string[]; cta: string }> {
  const r = await fetch("/api/script", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) });
  return json(r);
}

export type Action =
  | { type: "text"; field: "hook" | "name" | "location" | "price" | "cta" | "phone" | "website"; value: string }
  | { type: "caption"; shot: number; value: string }
  | { type: "style"; value: "bold" | "calm" }
  | { type: "labels"; value: boolean }
  | { type: "pace"; value: "calm" | "brisk" }
  | { type: "clip"; shot: number; prompt: string; label?: string };

export async function understand(text: string, state: unknown): Promise<{ actions: Action[]; reply: string }> {
  const r = await fetch("/api/intent", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify({ text, state }) });
  return json(r);
}

export type PlanSpace = { room: string; title: string; scene: string };
export async function readPlan(body: { plan?: string; refs: string[]; brief: string }): Promise<{ style: string; spaces: PlanSpace[]; layout?: Layout | null }> {
  const r = await fetch("/api/plan", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) });
  return json(r);
}

// base: a picture of this room from the 3D model; the render keeps what it shows.
export async function startRender(prompt: string, refs: string[], aspect: string, base?: string): Promise<{ requestId: string; model: RenderKey }> {
  const r = await fetch("/api/render", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify({ prompt, refs, aspect, base }) });
  return json(r);
}

// One image of the interactive tour: a 360° panorama from a photo, a relit copy
// of a panorama, or the close view the camera approach ends on.
export async function startTourImage(body: { kind: TourKey; imageUrl: string; room?: string; light?: string; style?: string }): Promise<{ requestId: string; model: TourKey }> {
  const r = await fetch("/api/tour", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) });
  return json(r);
}

// Narration: the text is written for the reel (or taken as edited) and read aloud by ElevenLabs.
export type SpokenWord = { w: string; s: number; e: number };
// Turns a recording of the agent's voice into a voice the narration can be read in.
export async function cloneVoice(file: Blob): Promise<string> {
  const fd = new FormData();
  fd.append("file", file, (file as File).name || "voice.m4a");
  fd.append("consent", "yes");
  const r = await fetch("/api/voice/clone", { method: "POST", body: fd, headers: headers() });
  return (await json<{ id: string }>(r)).id;
}

export type Crew = { angle: string; director: string; editor: string; music: string; check?: { edited: boolean; fixes: string[]; heard: number | null } };
export async function makeVoice(body: unknown): Promise<{ text: string; blob: Blob; words: SpokenWord[]; cuts: number[] | null; crew: Crew | null }> {
  const r = await fetch("/api/voice", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) });
  const { text, url, words, cuts, crew, check } = await json<{ text: string; url: string; words?: SpokenWord[]; cuts?: number[] | null; crew?: Crew | null; check?: Crew["check"] }>(r);
  const a = await fetch(`/api/media?url=${encodeURIComponent(url)}`, { headers: headers() });
  if (!a.ok) throw new ApiError(t("ההקלטה לא ירדה", "The recording couldn't be downloaded"));
  return { text, blob: await a.blob(), words: words ?? [], cuts: cuts ?? null, crew: crew ? { ...crew, check } : null };
}

// Music from Suno to fit the reel. Takes a minute or two.
export async function makeMusic(body: unknown, alive: () => boolean = () => true): Promise<{ blob: Blob; title: string }> {
  const r = await fetch("/api/music", { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) });
  const { id } = await json<{ id: string }>(r);
  for (let i = 0; i < 90 && alive(); i++) {
    await new Promise((res) => setTimeout(res, 4000));
    const st = await json<{ status: "working" | "done" | "error"; error?: string; title?: string }>(await fetch(`/api/music?id=${encodeURIComponent(id)}`, { headers: headers() }));
    if (st.status === "error") throw new ApiError(st.error || t("יצירת המוזיקה נכשלה", "The music couldn't be created"));
    if (st.status === "done") {
      const a = await fetch(`/api/music?id=${encodeURIComponent(id)}&file=1`, { headers: headers() });
      if (!a.ok) throw new ApiError(t("המוזיקה לא ירדה", "The music couldn't be downloaded"));
      return { blob: await a.blob(), title: st.title || "" };
    }
  }
  throw new ApiError(t("לקח יותר מדי זמן", "It took too long"));
}
