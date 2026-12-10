import type { Aspect, EditKey, LightId, ModelKey, MotionId, Pace, RoomId } from "@/lib/presets";
import { buildPrompt } from "@/lib/presets";
import type { ReelInfo } from "@/lib/reel";

export type ShotStatus = "idle" | "preparing" | "queued" | "rendering" | "done" | "error";

export type Shot = {
  id: string;
  room: RoomId;
  motion: MotionId;
  light: LightId;
  life: boolean;
  fx: number;
  fy: number;
  imgW: number;
  imgH: number;
  customPrompt?: string;
  caption?: string; // the on-screen line for this space
  render?: boolean; // an AI render, not a photo of the property
  endId?: string; // the clip ends on this other shot's image: plan to room, building site to building
  status: ShotStatus;
  position?: number;
  error?: string;
  requestId?: string;
  modelKey?: ModelKey | EditKey;
  // edits of a finished clip: every version, the one being made, and the last failure
  versions?: { url: string; label: string }[];
  editLabel?: string;
  editError?: string;
  pendingSig?: string;
  genSig?: string;
  videoUrl?: string;
};

export type Settings = {
  aspect: Aspect;
  layout: "full" | "split";
  pace: Pace;
  model: ModelKey;
  labels: boolean;
  logoOnClips?: boolean;
  musicGenre?: "afro" | "deep" | "amapiano" | "cinematic"; // the sound of music made for the reel
  wordCaptions?: boolean; // with a narration: its words as captions (default on)
  textStyle?: "bold" | "calm";
};

export type Info = ReelInfo;

export type Media = Record<string, { img: string; vid?: string }>;

// style: the brand's photo language, when the brand is applied to the video.
export const TRANSITION_PROMPT =
  "One continuous cinematic shot with no cuts. It starts exactly on the first image and ends exactly on the last image. The camera moves slowly and smoothly while the scene transforms naturally into the final frame: structures rise, surfaces and furniture appear, a drawing becomes the real space. Photorealistic at the end, stable geometry, straight vertical lines. No people, no text, no logos.";

export const promptOf = (s: Shot, style?: string) =>
  s.customPrompt ?? (s.endId ? TRANSITION_PROMPT : style ? `${buildPrompt(s)} Visual style: ${style}` : buildPrompt(s));

// What a clip depends on. If it changes after generation, the clip is out of date.
export const sigOf = (s: Shot, aspect: Aspect, style?: string) =>
  `${aspect}|${s.fx.toFixed(2)}|${s.fy.toFixed(2)}|${promptOf(s, style)}${s.endId ? `|>${s.endId}` : ""}`;
