// The reel compositor: lays clips on a timeline with quick cuts, draws the
// project's titles, room labels and end card on a canvas, plays it, and
// records it to a video file in the browser.
import { coverRect } from "./image";
import { MOTIONS, type MotionId } from "./presets";
import { gradeFilter, gradeWash, inkOn, luminance, type Grade } from "./brand";
import { makeT, type Lang, type T } from "./i18n";

export type ReelClip = {
  photo: HTMLCanvasElement; // the photo, already cropped to the output frame
  video?: HTMLVideoElement; // the AI clip, when one exists
  motion: MotionId;
  label: string;
  caption?: string;
  render?: boolean;
};

export type ReelInfo = {
  name: string;
  location: string;
  price: string;
  cta: string;
  phone: string;
  brand: string;
  website?: string;
  hook?: string;
};

// The brand's look on the reel: its fonts, accent colour and colour grade.
export type ReelLook = { heading: string; body: string; accent: string; grade?: Grade };

export type ReelSpec = {
  width: number;
  height: number;
  clips: ReelClip[];
  info: ReelInfo;
  logo?: ImageBitmap;
  layout: "full" | "split";
  labels: boolean;
  logoOnClips?: boolean; // keep the logo in the corner over the clips; by default it shows on the end card only
  clipSeconds: number;
  look?: ReelLook;
  textStyle?: "bold" | "calm";
  stills?: boolean; // draw photos unmoved, for image ads
  lang?: Lang; // language of the text the reel draws itself, and the side text starts from (default "he")
  words?: SpokenWord[]; // the narration, word by word; drawn as captions that follow the voice
  cuts?: number[]; // when the narration reaches each clip's line, and last the closing line: the reel cuts on them
};

// One spoken word, in seconds from the start of the narration.
export type SpokenWord = { w: string; s: number; e: number };

export const FONT_DISPLAY = '"Bellefair", "Frank Ruhl Libre", serif';
export const FONT_UI = '"Rubik", "Heebo", system-ui, sans-serif';

const XF = 0.6; // fade into the end card
const CUT = 0.34; // overlap between clips: a quick cut that settles, not a dissolve
const END = 3.6; // end card length
const INTRO_END = 3.2;
export const VOICE_AT = 0.5; // the narration starts just after the first frame
const DUCK = 0.28; // music level under the narration

type Seg = { start: number; len: number; clip: ReelClip };
type Cue = { words: SpokenWord[]; start: number; end: number };

// Captions show two or three words at a time, the way they are said. A phrase
// (up to a pause or the end of a sentence) is split evenly, so no word is left alone.
function cuesOf(words: SpokenWord[]): Cue[] {
  const phrases: SpokenWord[][] = [[]];
  words.forEach((raw, i) => {
    const w = { ...raw, w: raw.w.replace(/[.,;:"„“”()\u05F4]+/g, "").trim() };
    if (w.w) phrases[phrases.length - 1].push(w);
    const next = words[i + 1];
    if (next && (/[.!?…]$/.test(raw.w) || next.s - raw.e > 0.4)) phrases.push([]);
  });
  const cues: Cue[] = [];
  for (const ph of phrases) {
    const groups = Math.ceil(ph.length / 3);
    for (let g = 0; g < groups; g++) {
      const part = ph.slice(Math.round((g * ph.length) / groups), Math.round(((g + 1) * ph.length) / groups));
      if (part.length) cues.push({ words: part, start: part[0].s, end: part[part.length - 1].e });
    }
  }
  // a group stays up until the next one, but not through a long silence
  cues.forEach((c, i) => (c.end = Math.min(cues[i + 1]?.start ?? Infinity, c.end + 0.6)));
  return cues;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => 0.5 - Math.cos(Math.PI * clamp(t)) / 2;
// 0 → 1 → 0 window with soft edges
const windowed = (t: number, a: number, b: number, f: number) =>
  clamp(Math.min((t - a) / f, (b - t) / f));

export class Reel {
  readonly segs: Seg[];
  readonly endStart: number;
  readonly total: number;
  private ctx: CanvasRenderingContext2D;
  private u: number; // 1% of the short side
  private tall: boolean;
  private fDisplay: string;
  private fUi: string;
  private accent: string;
  private filter: string | null;
  private wash: string | null;
  private rtl: boolean;
  private tr: T;
  private cues: Cue[];

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly spec: ReelSpec,
  ) {
    canvas.width = spec.width;
    canvas.height = spec.height;
    this.ctx = canvas.getContext("2d")!;
    this.u = Math.min(spec.width, spec.height) / 100;
    this.tall = spec.height / spec.width > 1.5;
    this.fDisplay = spec.look?.heading ?? FONT_DISPLAY;
    this.fUi = spec.look?.body ?? FONT_UI;
    this.accent = spec.look?.accent ?? "#1d1c19";
    this.filter = spec.look?.grade ? gradeFilter(spec.look.grade) : null;
    this.wash = spec.look?.grade ? gradeWash(spec.look.grade) : null;
    this.rtl = (spec.lang ?? "he") === "he";
    this.tr = makeT(spec.lang ?? "he");
    this.cues = cuesOf(spec.words ?? []);
    // With a narration written shot by shot, each clip is on screen exactly while
    // its line is spoken, and the end card arrives with the closing line.
    const cuts = spec.cuts;
    const voiced = cuts && cuts.length === spec.clips.length + 1 && cuts.every((c, i) => i === 0 || c > cuts[i - 1]) ? cuts : null;
    if (voiced) {
      const at = (i: number) => (i === 0 ? 0 : VOICE_AT + voiced[i] - 0.12);
      this.segs = spec.clips.map((clip, i) => ({ start: at(i), len: at(i + 1) - at(i) + (i === spec.clips.length - 1 ? XF : CUT), clip }));
      this.endStart = at(spec.clips.length);
      const spokenEnd = VOICE_AT + (spec.words?.[spec.words.length - 1]?.e ?? 0);
      this.total = Math.max(this.endStart + END, spokenEnd + 2.2);
      return;
    }
    let t = 0;
    this.segs = spec.clips.map((clip) => {
      const vd = clip.video && Number.isFinite(clip.video.duration) ? clip.video.duration - 0.08 : Infinity;
      const len = Math.max(1.6, Math.min(spec.clipSeconds, vd));
      const seg = { start: t, len, clip };
      t += len - CUT;
      return seg;
    });
    const last = this.segs[this.segs.length - 1];
    this.endStart = last ? last.start + last.len - XF : 0;
    this.total = this.endStart + END;
  }

  // ---------- playback sync for <video> elements ----------

  sync(t: number, playing: boolean) {
    this.segs.forEach((seg, i) => {
      const v = seg.clip.video;
      if (!v) return;
      const local = t - seg.start;
      const isLast = i === this.segs.length - 1;
      const target = clamp(local, 0, Math.max(0, v.duration - 0.05) || 0);
      if (local >= 0 && (local <= seg.len + 0.05 || isLast)) {
        if (playing && local < v.duration - 0.05) {
          if (v.paused) {
            v.currentTime = target;
            v.play().catch(() => {});
          } else if (Math.abs(v.currentTime - target) > 0.35) {
            v.currentTime = target;
          }
        } else {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - target) > 0.008) v.currentTime = target;
        }
      } else if (local < 0 && local > -0.8) {
        // about to start: park on the first frame
        if (!v.paused) v.pause();
        if (v.currentTime > 0.05) v.currentTime = 0;
      } else if (!v.paused) {
        v.pause();
      }
    });
  }

  // Redraw when a paused clip finishes seeking, so scrubbing shows the real frame.
  onFrameReady(cb: () => void) {
    for (const seg of this.segs) {
      seg.clip.video?.addEventListener("seeked", cb);
      seg.clip.video?.addEventListener("loadeddata", cb);
    }
  }

  pauseAll() {
    this.segs.forEach((s) => s.clip.video?.pause());
  }

  // ---------- drawing ----------

  render(t: number) {
    const { ctx, spec } = this;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, spec.width, spec.height);
    if (spec.layout === "split") this.renderSplit(t);
    else this.renderFull(t);
    this.renderWords(t);
    this.renderEnd(t);
    ctx.restore();
  }

  private active(t: number) {
    const out: { seg: Seg; local: number; alpha: number; zoom: number; index: number }[] = [];
    this.segs.forEach((seg, i) => {
      const local = t - seg.start;
      const isLast = i === this.segs.length - 1;
      if (local < 0 || (!isLast && local > seg.len)) return;
      // the next clip lands almost at once and eases back from a slight push-in
      out.push({ seg, local, alpha: i === 0 ? 1 : clamp(local / 0.07), zoom: i === 0 ? 1 : 1 + 0.07 * (1 - clamp(local / 0.5)) ** 3, index: i });
    });
    return out;
  }

  private drawMedia(seg: Seg, local: number, x: number, y: number, w: number, h: number, still = false, zoom = 1) {
    const { ctx } = this;
    const { photo, video, motion } = seg.clip;
    if (this.spec.stills) still = true;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (zoom !== 1) {
      ctx.translate(x + w / 2, y + h / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-(x + w / 2), -(y + h / 2));
    }
    if (this.filter) ctx.filter = this.filter;
    if (!still && video && video.readyState >= 2 && video.videoWidth) {
      const r = coverRect(video.videoWidth, video.videoHeight, w, h);
      ctx.drawImage(video, r.x, r.y, r.w, r.h, x, y, w, h);
    } else {
      // a clip that is still seeking falls back to the unmoved photo (≈ its first frame)
      if (video) still = true;
      const r = coverRect(photo.width, photo.height, w, h);
      let s = 1;
      let ox = 0;
      let oy = 0;
      if (!still) {
        const kb = MOTIONS[motion].kb;
        const e = ease(local / seg.len);
        s = lerp(kb.s0, kb.s1, e);
        const room = (s - 1) / 2;
        ox = clamp(lerp(kb.x0, kb.x1, e), -room, room);
        oy = clamp(lerp(kb.y0, kb.y1, e), -room, room);
      }
      const dw = w * s;
      const dh = h * s;
      const cx = x + w / 2 + ox * w;
      const cy = y + h / 2 + oy * h;
      ctx.drawImage(photo, r.x, r.y, r.w, r.h, cx - dw / 2, cy - dh / 2, dw, dh);
    }
    ctx.filter = "none";
    if (this.wash) {
      ctx.globalCompositeOperation = "soft-light";
      ctx.fillStyle = this.wash;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }

  private text(
    str: string,
    x: number,
    y: number,
    size: number,
    opts: { font?: string; weight?: number; align?: CanvasTextAlign; color?: string; dir?: CanvasDirection; maxW?: number; shadow?: boolean } = {},
  ) {
    const { ctx } = this;
    let px = size;
    const font = opts.font ?? this.fUi;
    const weight = opts.weight ?? 400;
    ctx.font = `${weight} ${px}px ${font}`;
    if (opts.maxW) {
      const w = ctx.measureText(str).width;
      if (w > opts.maxW) {
        px = Math.max(size * 0.5, (px * opts.maxW) / w);
        ctx.font = `${weight} ${px}px ${font}`;
      }
    }
    ctx.direction = opts.dir ?? (this.rtl ? "rtl" : "ltr");
    ctx.textAlign = opts.align ?? (this.rtl ? "right" : "left");
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = opts.color ?? "#fff";
    if (opts.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = this.u * 2;
    }
    ctx.fillText(str, x, y);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    return px;
  }

  private drawLogo(x: number, y: number, maxW: number, maxH: number, align: "right" | "center") {
    const logo = this.spec.logo;
    if (!logo) return 0;
    const k = Math.min(maxW / logo.width, maxH / logo.height);
    const w = logo.width * k;
    const h = logo.height * k;
    this.ctx.drawImage(logo, align === "right" ? x - w : x - w / 2, y, w, h);
    return h;
  }

  // ---------- social typography ----------

  // Where text may sit: platforms cover the top and bottom of vertical video.
  private safe() {
    const H = this.spec.height;
    return this.tall ? { top: H * 0.12, bottom: H * 0.76 } : { top: H * 0.07, bottom: H * 0.9 };
  }

  private wrap(str: string, px: number, weight: number, font: string, maxW: number, maxLines = 3) {
    const { ctx } = this;
    ctx.font = `${weight} ${px}px ${font}`;
    const words = str.trim().split(/\s+/);
    const out: string[] = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > maxW && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out.slice(0, maxLines);
  }

  // A block of text on a coloured plate (bold) or with a soft shadow (calm).
  private textBlock(
    lines: string[],
    opts: { x: number; y: number; px: number; weight: number; font: string; align: "right" | "left" | "center"; plate?: string; ink: string; lead?: number },
  ) {
    const { ctx, u } = this;
    const lead = opts.lead ?? 1.18;
    ctx.font = `${opts.weight} ${opts.px}px ${opts.font}`;
    const widths = lines.map((l) => ctx.measureText(l).width);
    const lh = opts.px * lead;
    let y = opts.y;
    lines.forEach((l, i) => {
      const w = widths[i];
      const padX = opts.px * 0.42;
      const padY = opts.px * 0.2;
      const right = opts.align === "right" ? opts.x : opts.align === "left" ? opts.x + w : opts.x + w / 2;
      if (opts.plate) {
        ctx.fillStyle = opts.plate;
        ctx.beginPath();
        ctx.roundRect(right - w - padX, y - opts.px * 0.92 - padY, w + padX * 2, opts.px * 1.12 + padY * 2, 0.9 * u);
        ctx.fill();
      }
      this.text(l, opts.align === "right" ? opts.x : opts.x, y, opts.px, {
        font: opts.font,
        weight: opts.weight,
        align: opts.align,
        color: opts.ink,
        shadow: !opts.plate,
      });
      y += lh + (opts.plate ? opts.px * 0.34 : 0);
    });
    return y;
  }

  private logoPlate(right: number, top: number, maxW: number, maxH: number, bg = "rgba(251,249,244,0.94)", fromLeft = false) {
    const logo = this.spec.logo;
    if (!logo) return 0;
    const { ctx, u } = this;
    const k = Math.min(maxW / logo.width, maxH / logo.height);
    const w = logo.width * k;
    const h = logo.height * k;
    const pad = 1.6 * u;
    if (fromLeft) right += w + pad * 2;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(right - w - pad * 2, top, w + pad * 2, h + pad * 2, 1.4 * u);
    ctx.fill();
    ctx.drawImage(logo, right - w - pad, top + pad, w, h);
    return h + pad * 2;
  }

  private renderFull(t: number) {
    const { ctx, spec, u } = this;
    const W = spec.width;
    const H = spec.height;
    for (const a of this.active(t)) {
      ctx.globalAlpha = a.alpha;
      this.drawMedia(a.seg, a.local, 0, 0, W, H, false, a.zoom);
    }
    ctx.globalAlpha = 1;
    if (t >= this.endStart + XF) return;

    const info = spec.info;
    const bold = (spec.textStyle ?? "bold") === "bold";
    const accent = this.accent;
    const plateInk = inkOn(/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#000000");
    const sf = this.safe();
    const m = 6 * u;
    const right = W - m;
    const rtl = this.rtl;
    const edge = rtl ? right : m;
    const side = rtl ? "right" : "left";
    const maxW = W - 2 * m;
    const hook = (info.hook || info.name || "").trim();
    const hookEnd = hook ? INTRO_END : 0;

    // gentle shade at the bottom so lines read on any frame
    const g = ctx.createLinearGradient(0, H * 0.45, 0, H);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, `rgba(0,0,0,${spec.stills ? 0.68 : bold ? 0.35 : 0.5})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.45, W, H * 0.55);

    // An image ad stands alone: every one carries the price and the call to action.
    const offer = spec.stills && (info.price || info.cta) ? 13 * u : 0;
    if (offer) {
      const base = sf.bottom;
      let pillW = 0;
      if (info.cta) {
        const px = 3.5 * u;
        ctx.font = `700 ${px}px ${this.fUi}`;
        pillW = Math.min(maxW * 0.55, ctx.measureText(info.cta).width + 8 * u);
        const x = rtl ? m : right - pillW;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.roundRect(x, base - 8 * u, pillW, 8 * u, 4 * u);
        ctx.fill();
        this.text(info.cta, x + pillW / 2, base - 2.8 * u, px, { align: "center", color: "#17181b", weight: 700, maxW: pillW - 5 * u });
      }
      if (info.price) this.text(info.price, edge, base - 2.6 * u, 4.3 * u, { weight: 700, align: side, color: "#ffffff", shadow: true, maxW: maxW - pillW - 4 * u });
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.fillRect(m, base - 10.6 * u, maxW, Math.max(1, 0.12 * u));
    }

    let logoH = 0;
    if (spec.logo && spec.logoOnClips) {
      ctx.globalAlpha = clamp((this.endStart - t) / 0.4);
      // a stacked logo needs height to be read; a light logo sits on a dark plate
      const stacked = spec.logo.width / spec.logo.height < 2;
      this.logoNeedsPlate("#fbf9f4");
      const lightLogo = (this.logoLum ?? 0) > 0.35;
      logoH = this.logoPlate(edge, sf.top, 22 * u, (stacked ? 14 : 6) * u, lightLogo ? "rgba(20,23,28,0.86)" : undefined, !rtl);
      ctx.globalAlpha = 1;
    }

    // the hook: the first thing seen
    const k = windowed(t, 0.15, hookEnd, 0.45);
    // with a narration, its words are the text on screen
    const spoken = this.cues.length > 0;
    if (k > 0 && hook && !spoken) {
      ctx.globalAlpha = k;
      const lift = (1 - ease(k)) * 3 * u;
      const px = (bold ? 9.6 : 9) * u;
      const lines = this.wrap(hook, px, bold ? 700 : 500, this.fDisplay, maxW * (bold ? 0.92 : 1), 3);
      const blockH = lines.length * px * (bold ? 1.52 : 1.18);
      const y0 = (bold ? H * 0.5 : H * 0.6) - blockH / 2 + px + lift;
      const y = this.textBlock(lines, {
        x: bold ? edge : W / 2,
        y: y0,
        px,
        weight: bold ? 700 : 500,
        font: this.fDisplay,
        align: bold ? side : "center",
        plate: bold ? accent : undefined,
        ink: bold ? plateInk : "#ffffff",
      });
      if (info.location) {
        this.text(info.location, bold ? edge : W / 2, y + 1.2 * u, 3.8 * u, {
          weight: 500,
          align: bold ? side : "center",
          color: "rgba(255,255,255,0.95)",
          shadow: true,
        });
      }
      ctx.globalAlpha = 1;
    }

    // renders are marked as such for as long as they are on screen
    const onScreen = this.active(t).filter((a) => a.seg.clip.render);
    if (onScreen.length) {
      ctx.globalAlpha = Math.max(...onScreen.map((a) => a.alpha));
      this.text(this.tr("הדמיה להמחשה בלבד", "Render for illustration only"), edge, sf.top + (logoH ? logoH + 4 * u : 3 * u), 2.6 * u, { weight: 500, color: "rgba(255,255,255,0.9)", shadow: true });
      ctx.globalAlpha = 1;
    }

    // one line per space
    if (spec.labels && !spoken) {
      this.segs.forEach((seg, i) => {
        const text = (seg.clip.caption || seg.clip.label || "").trim();
        if (!text) return;
        const start = i === 0 ? Math.max(seg.start + 0.45, hookEnd + 0.05) : seg.start + 0.45;
        const end = seg.start + seg.len - 0.3;
        const a = windowed(t, start, end, 0.3);
        if (a <= 0) return;
        ctx.globalAlpha = a;
        const slide = (1 - ease(a)) * 4 * u;
        const px = (bold ? 6.4 : 5.6) * u;
        const lines = this.wrap(text, px, bold ? 700 : 500, this.fDisplay, maxW * 0.86, 2);
        const blockH = lines.length * px * (bold ? 1.52 : 1.18);
        const y0 = sf.bottom - offer - blockH + px;
        if (!bold) {
          ctx.fillStyle = accent;
          ctx.fillRect(rtl ? right - 7 * u : m, y0 - px - 2.4 * u, 7 * u, Math.max(3, 0.45 * u));
        }
        this.textBlock(lines, {
          x: rtl ? right + slide : m - slide,
          y: y0,
          px,
          weight: bold ? 700 : 500,
          font: this.fDisplay,
          align: side,
          plate: bold ? "rgba(251,249,244,0.96)" : undefined,
          ink: bold ? "#17181b" : "#ffffff",
        });
        ctx.globalAlpha = 1;
      });
    }
  }

  // The narration as captions: a few words at a time, the one being said marked.
  private renderWords(t: number) {
    if (!this.cues.length || this.spec.stills) return;
    // the closing line is spoken over the end card, which carries its own text
    const fade = clamp((this.endStart - t) / 0.2);
    if (fade <= 0) return;
    const at = t - VOICE_AT;
    const cue = this.cues.find((c) => at >= c.start - 0.04 && at < c.end);
    if (!cue) return;
    const { ctx, spec, u } = this;
    const W = spec.width;
    const H = spec.height;
    const font = this.fUi;
    let px = (this.tall ? 10.5 : 8) * u;
    const measure = () => {
      ctx.font = `800 ${px}px ${font}`;
      const ws = cue.words.map((w) => ctx.measureText(w.w).width);
      const gap = px * 0.3;
      return { ws, gap, total: ws.reduce((a, b) => a + b, 0) + gap * (ws.length - 1) };
    };
    let m = measure();
    const maxW = W - 14 * u;
    if (m.total > maxW) {
      px *= maxW / m.total;
      m = measure();
    }
    const accent = this.accent;
    const ink = inkOn(/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#000000");
    const y = this.tall ? H * 0.68 : this.safe().bottom - 3 * u;
    const pop = 0.9 + 0.1 * ease(clamp((at - cue.start + 0.04) / 0.12));
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(W / 2, y - px * 0.35);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -(y - px * 0.35));
    ctx.direction = this.rtl ? "rtl" : "ltr";
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    let x = this.rtl ? W / 2 + m.total / 2 : W / 2 - m.total / 2;
    cue.words.forEach((w, i) => {
      const ww = m.ws[i];
      const cx = this.rtl ? x - ww / 2 : x + ww / 2;
      x += (this.rtl ? -1 : 1) * (ww + m.gap);
      const until = cue.words[i + 1]?.s ?? cue.end;
      const on = at >= w.s - 0.04 && at < until;
      ctx.save();
      if (on) {
        const k = 1 + 0.08 * (1 - clamp((at - w.s + 0.04) / 0.14));
        ctx.translate(cx, y - px * 0.35);
        ctx.scale(k, k);
        ctx.translate(-cx, -(y - px * 0.35));
        ctx.shadowColor = "rgba(0,0,0,0.35)";
        ctx.shadowBlur = 2 * u;
        ctx.shadowOffsetY = 0.5 * u;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(cx - ww / 2 - px * 0.2, y - px * 0.98, ww + px * 0.4, px * 1.34, px * 0.22);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = ink;
        ctx.fillText(w.w, cx, y);
      } else {
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.lineWidth = px * 0.16;
        ctx.strokeText(w.w, cx, y);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(w.w, cx, y);
      }
      ctx.restore();
    });
    ctx.restore();
  }

  private renderSplit(t: number) {
    const { ctx, spec, u } = this;
    const W = spec.width;
    const H = spec.height;
    const m = 2.4 * u;
    const g = 1.2 * u;
    const paneW = (W - 2 * m - g) / 2;
    const paneH = (paneW * H) / W;
    const py = (H - paneH) / 2;
    const rightX = W - m - paneW; // before: the photo (read first in RTL)
    const leftX = m; // after: the video
    const photoX = this.rtl ? rightX : leftX;
    const videoX = this.rtl ? leftX : rightX;

    for (const a of this.active(t)) {
      ctx.globalAlpha = a.alpha;
      this.drawMedia(a.seg, a.local, photoX, py, paneW, paneH, true);
      this.drawMedia(a.seg, a.local, videoX, py, paneW, paneH, false, a.zoom);
    }
    ctx.globalAlpha = 1;

    // pills above the panes
    const pill = (label: string, cx: number) => {
      ctx.font = `600 ${3 * u}px ${this.fUi}`;
      const w = ctx.measureText(label).width + 4 * u;
      const h = 5.2 * u;
      const y = py - h - 2 * u;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.roundRect(cx - w / 2, y, w, h, 0.8 * u);
      ctx.fill();
      this.text(label, cx, y + h * 0.68, 3 * u, { weight: 600, color: "#111", align: "center" });
    };
    pill(this.tr("התמונה", "Photo"), photoX + paneW / 2);
    pill(this.tr("הסרטון", "Video"), videoX + paneW / 2);

    const info = spec.info;
    if (info.name) this.text(info.name, W / 2, py - 14 * u, 6.6 * u, { font: this.fDisplay, align: "center", maxW: W - 10 * u });

    this.segs.forEach((seg, i) => {
      const a = windowed(t, seg.start + 0.3, seg.start + seg.len - 0.25, 0.3);
      if (a <= 0 || !seg.clip.label || !spec.labels) return;
      ctx.globalAlpha = a;
      this.text(seg.clip.label, W / 2, py + paneH + 7 * u, 3.8 * u, { weight: 500, align: "center" });
      ctx.globalAlpha = 1;
      void i;
    });
    if (info.location)
      this.text(info.location, W / 2, py + paneH + 12.5 * u, 2.9 * u, { align: "center", color: "rgba(255,255,255,0.7)" });
  }

  private renderEnd(t: number) {
    if (t < this.endStart) return;
    const { ctx, spec, u } = this;
    const W = spec.width;
    const H = spec.height;
    const info = spec.info;
    const brand = /^#[0-9a-f]{6}$/i.test(info.brand) ? info.brand : "#1d1e22";
    const ink = inkOn(brand);
    const local = t - this.endStart;

    ctx.globalAlpha = clamp(local / XF);
    ctx.fillStyle = brand;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;

    const items: { h: number; at: number; draw: (y: number) => void }[] = [];
    const gap = (h: number) => items.push({ h, at: 0, draw: () => {} });
    const maxW = W - 16 * u;
    if (spec.logo) {
      // a stacked logo needs height to be read; a wide one needs width
      const ar = spec.logo.width / spec.logo.height;
      const lw = Math.min(60 * u, ar * (ar < 2 ? 34 : 20) * u);
      const lh = (lw * spec.logo.height) / spec.logo.width;
      const plate = this.logoNeedsPlate(brand);
      items.push({
        h: lh + (plate ? 3.2 * u : 0),
        at: 0.2,
        draw: (y) => {
          if (plate) this.logoPlate(W / 2 + lw / 2 + 1.6 * u, y, lw, lh, "#fbf9f4");
          else ctx.drawImage(spec.logo!, W / 2 - lw / 2, y, lw, lh);
        },
      });
      gap(6 * u);
    }
    if (info.name) {
      const lines = this.wrap(info.name, 8.6 * u, 600, this.fDisplay, maxW, 2);
      items.push({
        h: lines.length * 10 * u,
        at: 0.35,
        draw: (y) => lines.forEach((l, i) => this.text(l, W / 2, y + 7.6 * u + i * 10 * u, 8.6 * u, { font: this.fDisplay, weight: 600, align: "center", color: ink })),
      });
    }
    if (info.location) {
      items.push({ h: 5 * u, at: 0.45, draw: (y) => this.text(info.location, W / 2, y + 4 * u, 3.8 * u, { align: "center", color: ink, weight: 400 }) });
    }
    if (info.price) {
      gap(5 * u);
      // the price is the offer: the largest line on the card
      items.push({ h: 10 * u, at: 0.55, draw: (y) => this.text(info.price, W / 2, y + 8 * u, 7.4 * u, { align: "center", color: ink, weight: 700, maxW }) });
    }
    if (info.cta) {
      gap(6 * u);
      items.push({
        h: 12 * u,
        at: 0.7,
        draw: (y) => {
          const px = 4.8 * u;
          ctx.font = `700 ${px}px ${this.fUi}`;
          const w = Math.min(maxW, ctx.measureText(info.cta).width + 14 * u);
          // the button breathes, so the eye lands on it
          const beat = spec.stills ? 0 : Math.max(0, Math.sin((local - 0.7) * Math.PI * 2 * 1.1));
          const k = 1 + 0.045 * beat;
          ctx.save();
          ctx.translate(W / 2, y + 6 * u);
          ctx.scale(k, k);
          ctx.globalAlpha *= 0.28 * (1 - beat);
          ctx.strokeStyle = ink;
          ctx.lineWidth = 0.5 * u;
          ctx.beginPath();
          ctx.roundRect(-w / 2 - (1 + 2.4 * beat) * u, -6 * u - (1 + 2.4 * beat) * u, w + (2 + 4.8 * beat) * u, 12 * u + (2 + 4.8 * beat) * u, 8 * u);
          ctx.stroke();
          ctx.restore();
          ctx.save();
          ctx.translate(W / 2, y + 6 * u);
          ctx.scale(k, k);
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.roundRect(-w / 2, -6 * u, w, 12 * u, 6 * u);
          ctx.fill();
          this.text(info.cta, 0, 1.7 * u, px, { align: "center", color: brand, weight: 700, maxW: w - 8 * u });
          ctx.restore();
        },
      });
    }
    if (info.phone) {
      gap(3.4 * u);
      items.push({ h: 7 * u, at: 0.85, draw: (y) => this.text(info.phone, W / 2, y + 5.8 * u, 6.4 * u, { align: "center", color: ink, weight: 700, dir: "ltr" }) });
    }
    if (info.website) {
      gap(1.6 * u);
      items.push({ h: 4 * u, at: 0.95, draw: (y) => this.text(info.website!, W / 2, y + 3.2 * u, 3.2 * u, { align: "center", color: ink, dir: "ltr", maxW }) });
    }

    const total = items.reduce((s, i) => s + i.h, 0);
    let y = H / 2 - total / 2;
    for (const it of items) {
      const a = clamp((local - it.at) / 0.45);
      if (a > 0 && it.at > 0) {
        ctx.globalAlpha = a;
        it.draw(y + (1 - ease(a)) * 2 * u);
        ctx.globalAlpha = 1;
      }
      y += it.h;
    }
  }

  // A logo whose own colours are close to the background gets a light plate.
  private logoLum: number | null = null;
  private logoNeedsPlate(bg: string) {
    const logo = this.spec.logo;
    if (!logo) return false;
    if (this.logoLum === null) {
      const c = document.createElement("canvas");
      c.width = 48;
      c.height = Math.max(1, Math.round((48 * logo.height) / logo.width));
      const x = c.getContext("2d")!;
      x.drawImage(logo, 0, 0, c.width, c.height);
      const d = x.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        const ch = [d[i], d[i + 1], d[i + 2]].map((v) => {
          const cc = v / 255;
          return cc <= 0.03928 ? cc / 12.92 : ((cc + 0.055) / 1.055) ** 2.4;
        });
        sum += 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
        n++;
      }
      // an opaque logo (photo-like, no transparency) always sits on its own background
      this.logoLum = n > d.length / 4 - 2 ? -1 : n ? sum / n : 0;
    }
    if (this.logoLum < 0) return false;
    const b = luminance(bg);
    const [hi, lo] = [Math.max(b, this.logoLum), Math.min(b, this.logoLum)];
    return (hi + 0.05) / (lo + 0.05) < 2.6;
  }
}

// ---------- player + recorder ----------

export class ReelPlayer {
  t = 0;
  playing = false;
  loop = true;
  onTime?: (t: number) => void;
  onState?: (playing: boolean) => void;
  private raf = 0;
  private clockStart = 0;
  private clockT = 0;
  // music loops under the whole reel; the narration plays once from VOICE_AT and the music ducks under it
  private audio?: { ctx: AudioContext; out: GainNode; el?: HTMLAudioElement; gain?: GainNode; voice?: HTMLAudioElement; dest?: MediaStreamAudioDestinationNode };
  private duck = 1;
  private endResolve?: () => void;

  constructor(
    readonly reel: Reel,
    private musicUrl?: string,
    private voiceUrl?: string,
  ) {
    reel.sync(0, false);
    reel.render(0);
    reel.onFrameReady(() => {
      if (!this.playing) reel.render(this.t);
    });
  }

  private ensureAudio() {
    if ((!this.musicUrl && !this.voiceUrl) || this.audio) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const out = ctx.createGain();
      out.connect(ctx.destination);
      this.audio = { ctx, out };
      if (this.musicUrl) {
        const el = new Audio(this.musicUrl);
        el.preload = "auto";
        el.loop = true;
        const gain = ctx.createGain();
        ctx.createMediaElementSource(el).connect(gain).connect(out);
        this.audio.el = el;
        this.audio.gain = gain;
      }
      if (this.voiceUrl) {
        const voice = new Audio(this.voiceUrl);
        voice.preload = "auto";
        ctx.createMediaElementSource(voice).connect(out);
        this.audio.voice = voice;
      }
    } catch {
      this.audio = undefined;
    }
  }

  private audioGain(t: number) {
    const total = this.reel.total;
    return clamp(Math.min(t / 0.6, (total - t) / 1.8));
  }

  // Keeps the narration in step with the reel's clock.
  private syncVoice(start: boolean) {
    const v = this.audio?.voice;
    if (!v) return;
    const at = this.t - VOICE_AT;
    const inside = at >= 0 && at < (v.duration || Infinity) - 0.05;
    if (!inside || !this.playing) {
      if (!v.paused) v.pause();
      return;
    }
    if (start || v.paused) {
      v.currentTime = at;
      v.play().catch(() => {});
    }
  }

  private voiceOn() {
    const v = this.audio?.voice;
    if (!v) return false;
    const at = this.t - VOICE_AT;
    return at >= -0.3 && at < (v.duration || 0) + 0.2;
  }

  play() {
    if (this.playing) return;
    if (this.t >= this.reel.total - 0.05) this.t = 0;
    this.ensureAudio();
    if (this.audio) {
      this.audio.ctx.resume().catch(() => {});
      if (this.audio.el) {
        this.audio.el.currentTime = this.t % (this.audio.el.duration || Infinity) || 0;
        this.audio.el.play().catch(() => {});
      }
    }
    this.playing = true;
    this.syncVoice(true);
    this.clockStart = performance.now();
    this.clockT = this.t;
    this.onState?.(true);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.audio?.el?.pause();
    this.audio?.voice?.pause();
    this.reel.sync(this.t, false);
    this.onState?.(false);
  }

  seek(t: number) {
    this.t = clamp(t, 0, this.reel.total);
    this.clockStart = performance.now();
    this.clockT = this.t;
    if (this.audio?.el) this.audio.el.currentTime = this.t % (this.audio.el.duration || Infinity) || 0;
    this.syncVoice(true);
    this.reel.sync(this.t, this.playing);
    this.reel.render(this.t);
    this.onTime?.(this.t);
  }

  private tick = (now: number) => {
    this.t = this.clockT + (now - this.clockStart) / 1000;
    const total = this.reel.total;
    if (this.t >= total) {
      this.reel.render(total);
      this.onTime?.(total);
      if (this.endResolve) {
        const r = this.endResolve;
        this.endResolve = undefined;
        this.pause();
        r();
        return;
      }
      if (this.loop) {
        this.t = 0;
        this.clockStart = now;
        this.clockT = 0;
        if (this.audio?.el) this.audio.el.currentTime = 0;
        this.syncVoice(true);
      } else {
        this.pause();
        return;
      }
    }
    if (this.audio) {
      this.syncVoice(false);
      // ease the music down while the narrator speaks
      this.duck += ((this.voiceOn() ? DUCK : 1) - this.duck) * 0.08;
      if (this.audio.gain) this.audio.gain.gain.value = this.audioGain(this.t) * this.duck;
    }
    this.reel.sync(this.t, true);
    this.reel.render(this.t);
    this.onTime?.(this.t);
    this.raf = requestAnimationFrame(this.tick);
  };

  destroy() {
    this.pause();
    this.reel.pauseAll();
    if (this.audio) {
      this.audio.el?.pause();
      this.audio.voice?.pause();
      this.audio.ctx.close().catch(() => {});
    }
  }

  // Plays the reel once from the start in real time and records the canvas.
  async record(): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
    this.pause();
    this.seek(0);
    this.ensureAudio();
    const canvas = this.reel.canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream };
    const stream = canvas.captureStream(30);
    if (this.audio) {
      if (!this.audio.dest) {
        this.audio.dest = this.audio.ctx.createMediaStreamDestination();
        this.audio.out.connect(this.audio.dest);
      }
      this.audio.dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }
    const mime = pickMime(Boolean(this.audio));
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 10_000_000 } : { videoBitsPerSecond: 10_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    const ended = new Promise<void>((r) => (this.endResolve = r));
    rec.start(500);
    this.play();
    await ended;
    await new Promise((r) => setTimeout(r, 200));
    rec.stop();
    await stopped;
    stream.getVideoTracks().forEach((tr) => tr.stop());
    const type = rec.mimeType || mime || "video/webm";
    return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm" };
  }

  cancelRecording() {
    if (this.endResolve) {
      const r = this.endResolve;
      this.endResolve = undefined;
      this.pause();
      r();
    }
  }
}

function pickMime(withAudio: boolean) {
  if (typeof MediaRecorder === "undefined") return "";
  const v = [
    withAudio ? "video/mp4;codecs=avc1.640028,mp4a.40.2" : "video/mp4;codecs=avc1.640028",
    withAudio ? "video/mp4;codecs=avc1,mp4a.40.2" : "video/mp4;codecs=avc1",
    "video/mp4",
    withAudio ? "video/webm;codecs=vp9,opus" : "video/webm;codecs=vp9",
    "video/webm",
  ];
  return v.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export function canRecord() {
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof (HTMLCanvasElement.prototype as unknown as { captureStream?: unknown }).captureStream === "function"
  );
}

// Image ads from the same project: the cover with the hook, one per space with its line, and the end card.
export type Still = { kind: "cover" | "space" | "end"; label: string; t: number };

export function stillTimes(reel: Reel): Still[] {
  const tr = makeT(reel.spec.lang ?? "he");
  const out: Still[] = [{ kind: "cover", label: tr("פתיחה", "Cover"), t: Math.min(1.8, reel.endStart - 0.2) }];
  reel.segs.forEach((seg, i) => {
    if (!(seg.clip.caption || seg.clip.label)) return;
    const from = i === 0 ? Math.max(seg.start + 0.45, INTRO_END + 0.05) : seg.start + 0.45;
    const to = seg.start + seg.len - 0.3;
    if (to - from < 0.7) return;
    out.push({ kind: "space", label: seg.clip.caption || seg.clip.label, t: (from + to) / 2 });
  });
  out.push({ kind: "end", label: tr("סיום", "End card"), t: reel.total - 0.05 });
  return out;
}
