import { access } from "@/lib/access";
import { askJson } from "@/lib/llm";
import { errorMessage, fal, mode } from "@/lib/server";
import { CREDITS_PER_VOICE } from "@/lib/plans";
import { supabaseAdmin } from "@/lib/supabase";
import { getLang } from "@/lib/i18n-server";
import { makeT, type Lang } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// ElevenLabs, through fal. v3 is the model that reads Hebrew.
const OWN_TTS = process.env.OWN_VOICE_MODEL || "fal-ai/minimax/speech-2.6-hd"; // reads in a cloned voice
const LISTEN = "fal-ai/elevenlabs/speech-to-text";
const TTS = process.env.VOICE_MODEL || "fal-ai/elevenlabs/tts/eleven-v3";
// Hebrew is read by native Israeli voices from the ElevenLabs library (an
// English-born voice reads Hebrew with an accent); English by ElevenLabs' own.
const VOICES = {
  f: { he: "PhPWomYAknMwwIN7FAh0", en: "Laura", lively: true }, // Sarah, storyteller for social content and commercials
  m: { he: "PBHwEnXdzx0yfhIO2UCH", en: "Liam", lively: true }, // Dorian, young and expressive
  f2: { he: "nuuc5IxOF8nXjwigOQWK", en: "Sarah", lively: false }, // Shani, warm and professional
  m2: { he: "ZiofZHcEBTn5sRySe5h8", en: "George", lively: false }, // Nimrod, warm and confident
} as const;
type VoiceId = keyof typeof VOICES;

export type Word = { w: string; s: number; e: number };
type Stamps = { characters?: string[]; character_start_times_seconds?: number[]; character_end_times_seconds?: number[] }[];

// The model reports when each character is spoken; captions need words. Stage
// directions in [brackets] are not spoken and are left out.
function wordsOf(stamps: Stamps | undefined): Word[] {
  const out: Word[] = [];
  let cur: Word | null = null;
  let tag = false;
  for (const c of stamps ?? []) {
    const chars = c.characters ?? [];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === "[") tag = true;
      if (tag || /\s/.test(ch)) {
        if (ch === "]") tag = false;
        if (cur) out.push(cur);
        cur = null;
        continue;
      }
      const s = c.character_start_times_seconds?.[i] ?? 0;
      const e = c.character_end_times_seconds?.[i] ?? s;
      if (cur) {
        cur.w += ch;
        cur.e = e;
      } else cur = { w: ch, s, e };
    }
  }
  if (cur) out.push(cur);
  return out.filter((w) => /[\p{L}\p{N}]/u.test(w.w)).map((w) => ({ w: w.w, s: Math.round(w.s * 1000) / 1000, e: Math.round(w.e * 1000) / 1000 }));
}

type Body = {
  text?: string; // the narration as edited by the user; without it, one is written
  voice?: VoiceId | "mine";
  cloneId?: string; // the agent's own voice, from /api/voice/clone
  seconds?: number; // length of the reel
  info?: { name?: string; location?: string; price?: string; cta?: string; phone?: string };
  brand?: { name?: string; tone?: string; vibe?: string[] } | null;
  rooms?: string[];
  captions?: string[];
  avoid?: string; // the angle and hook of the version being replaced, so the next one is a different creative
};

// The script is made the way a performance crew would make it: the creative
// lead picks the angle and the hook, the director gives every shot its line, and
// the editor's notes say how it is cut. One line per shot keeps the voice on the
// picture: the reel cuts to a shot when its line begins.
const SYSTEM = (lang: Lang, shots: number, lively: boolean) => `You are the production crew behind a short ${lang === "en" ? "English" : "Hebrew"} real-estate video ad for Instagram and TikTok, built to convert: a performance creative lead, a director and an editor. The narrator is the listing agent, in first person, ${lively ? "genuinely excited about this home and eager to show it" : "calm, confident and proud of this home"}. Every word also appears on screen as it is spoken.
Language of everything you write: ${lang === "en" ? "English" : "everyday spoken Israeli Hebrew, the way a good agent talks, no niqqud"}.

First pick ONE creative format and build the whole script in it:
- "question": a question the viewer answers yes to, then the home as the answer.
- "day": a day in this home, shot by shot, in the present tense (morning coffee here, dinner there, the evening on the balcony).
- "reasons": a numbered countdown of reasons to want this home, one per shot.
- "secret": the agent shows what listings never show, like a tip between friends.
- "price": lead with what this budget gets you here, then prove it room by room.
The format changes the wording of every line, not just the first.

The video has ${shots} shots, in a fixed order. Write exactly ${shots} lines, one per shot, spoken while that shot is on screen, and then one closing line spoken over the end card. A line must be about what its shot shows.
- Line 1 (first shot): the HOOK and nothing else before it: up to seven words that stop the scroll, naming the most desirable thing about this home as a bold claim, a question or a "wait until you see" line; never a greeting, never the room count alone. Then a few words on the first shot. At most ten words in the line.
- A shot of the building, the street or the neighbourhood: speak about the building and the area, using only the location and facts given.
- Every other shot line: PROOF. One benefit the buyer will feel in that room, concrete and visual, not a feature list. Four to eight words. Vary the length.
- One line in the middle starts with a RE-HOOK in the words of the chosen format (the next reason, the next moment of the day, a short question); avoid the stock phrase "and that's not all".
- Closing line: the OFFER from the facts given (the price, said briefly, if there is one; no invented urgency) and then ONE call to action. If a phone number is given, the line ends with it, written out the way it is said aloud (a leading * is said as ${lang === "en" ? "star" : "כוכבית"}, then the digits in natural spoken groups); the number does not count toward the length. At most twelve words.
Rules: no invented facts (no sizes, prices or features that were not given), no emojis, no hashtags, no brackets, no stage directions. Write numbers as words. ${lang === "en" ? "" : "The Hebrew must be flawless and natural: correct grammar and gender agreement, complete idiomatic phrases a native speaker would actually say, no translated-from-English wording, no abbreviations, acronyms or gershayim, no foreign words, and no word whose reading aloud is ambiguous without niqqud when a clearer synonym exists. Read every line back as a native editor before returning it."} ${lively ? "Exclamation marks where the excitement is real." : ""}

Also return, each as one short sentence for the client to read: "angle" (creative lead: who this ad speaks to and the single selling idea), "director" (how the shots carry the story), "editor" (how it is cut and paced), and "music": the one of afro, deep, amapiano, cinematic that fits this home and audience.
Return ONLY JSON: {"format": "day", "angle": "...", "lines": ["...", "..."], "closing": "...", "director": "...", "editor": "...", "music": "deep"}`;

// A second pair of eyes on the Hebrew: a language editor reads every line before it is recorded.
const EDITOR_MODEL = process.env.HEBREW_EDITOR_MODEL || "anthropic/claude-sonnet-5.5";
const EDITOR = `You are a senior Hebrew copy editor at an Israeli advertising agency. You receive the lines of a real-estate video ad, to be read aloud by a narrator and shown as captions. Fix every line so a native Israeli reader finds nothing wrong with it:
- grammar, gender and number agreement, prepositions, definite articles;
- wording that sounds translated or that no Israeli would say; replace it with the natural idiom;
- abbreviations, acronyms and gershayim: write the words in full;
- the text is read by a speech engine without niqqud: where a word is likely to be misread (a heteronym, a rare word, a foreign name), use an unambiguous synonym or rephrase;
- spelling in standard ktiv male, correct punctuation.
Keep the meaning, the tone, the order, the number of lines and roughly the length of each line. Do not add facts. Leave a line that is already right exactly as it is.
Return ONLY JSON: {"lines": ["..."], "fixes": ["short Hebrew note for each change: what was wrong"]}`;

const bare = (w: string) => w.normalize("NFKD").replace(/[\u0591-\u05C7]/g, "").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
// How much of the script is heard back, in order, when the recording is transcribed.
function heardShare(script: string[], heard: string[]) {
  const a = script.map(bare).filter(Boolean);
  const b = heard.map(bare).filter(Boolean);
  if (!a.length) return 1;
  const row = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
      prev = keep;
    }
  }
  return row[b.length] / a.length;
}
async function listen(url: string, lang: Lang) {
  const heard = await fal().subscribe(LISTEN, { input: { audio_url: url, language_code: lang === "en" ? "eng" : "heb", tag_audio_events: false, diarize: false } as never });
  return ((heard.data as { words?: { text?: string; start?: number; end?: number; type?: string }[] })?.words ?? []).filter((w) => w.type === "word" && w.text);
}

const spokenWords = (line: string) => line.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w.replace(/\[[^\]]*\]/g, ""))).length;

// Writes the narration for a reel (or takes the user's text) and reads it aloud.
export async function POST(req: Request) {
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const lang = await getLang();
  const t = makeT(lang);
  if (mode() !== "live") return Response.json({ error: t("קריינות זמינה רק כשהמערכת מחוברת (FAL_KEY)", "Narration needs a connected system (FAL_KEY)") }, { status: 400 });
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b) return Response.json({ error: t("בקשה חסרה", "Incomplete request") }, { status: 400 });
  const mine = b.voice === "mine" && typeof b.cloneId === "string" && /^[\w-]{8,200}$/.test(b.cloneId) ? b.cloneId : "";
  const voice: VoiceId = b.voice && b.voice !== "mine" && b.voice in VOICES ? b.voice : "f";
  const { lively } = VOICES[voice];
  const name = VOICES[voice][lang === "en" ? "en" : "he"];

  let genId: string | null = null;
  if (gate.user) {
    const { data, error } = await supabaseAdmin().rpc("re_spend_credits" as never, { p_user: gate.user.id, p_amount: CREDITS_PER_VOICE, p_model: "voice" } as never);
    if (error) {
      if (error.message.includes("insufficient_credits")) return Response.json({ error: t("נגמרו הקרדיטים", "You're out of credits"), code: "no_credits" }, { status: 402 });
      return Response.json({ error: t("לא הצלחנו לחייב קרדיטים", "We couldn't charge credits") }, { status: 500 });
    }
    genId = data as unknown as string;
  }

  try {
    // one line per shot and a closing line; the user can edit them and record again
    const shots = Math.min(30, (b.rooms ?? []).length);
    let lines = typeof b.text === "string" ? b.text.split(/\n+/).map((l) => l.replace(/\[[^\]]*\]/g, "").trim()).filter(Boolean).slice(0, 40) : [];
    let crew: { angle: string; director: string; editor: string; music: string } | null = null;
    let fixes: string[] = [];
    let edited_ = false;
    let heard: number | null = null;
    if (!lines.length) {
      const rooms = (b.rooms ?? []).slice(0, 30);
      const prompt = [
        `Property: ${b.info?.name || "-"}`,
        `Location: ${b.info?.location || "-"}`,
        `Price line: ${b.info?.price || "-"}`,
        `Call to action: ${b.info?.cta || "-"}`,
        `Phone: ${b.info?.phone || "-"}`,
        `Brand: ${b.brand?.name || "-"}; tone: ${b.brand?.tone || "-"}; vibe: ${(b.brand?.vibe ?? []).join(", ") || "-"}`,
        `Shots in order: ${rooms.map((r, i) => `${i + 1}. ${r}${b.captions?.[i] ? ` (${b.captions[i]})` : ""}`).join("; ") || "-"}`,
        typeof b.avoid === "string" && b.avoid.trim()
          ? `A version already exists; make a completely different creative: another audience or selling idea, a different creative format from the list, another type of hook, different wording in every line, and other music. The existing version: ${b.avoid.slice(0, 500)}`
          : "",
      ].filter(Boolean).join("\n");
      const r = await askJson<{ format?: string; angle?: string; lines?: string[]; closing?: string; director?: string; editor?: string; music?: string }>(SYSTEM(lang, Math.max(1, shots), lively), prompt);
      const clean = (x: unknown) => String(x ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim().slice(0, 240);
      lines = [...(Array.isArray(r.lines) ? r.lines : []).map(clean), clean(r.closing)].filter(Boolean);
      if (!lines.length) throw new Error(t("לא הצלחנו לכתוב קריינות", "We couldn't write the narration"));
      if (lang !== "en") {
        // the language editor's pass; if it fails, the crew's own lines stand
        try {
          const e = await askJson<{ lines?: string[]; fixes?: string[] }>(EDITOR, lines.map((l, i) => `${i + 1}. ${l}`).join("\n"), EDITOR_MODEL);
          const edited = (Array.isArray(e.lines) ? e.lines : []).map((l) => clean(String(l).replace(/^\d+\.\s*/, "")));
          if (edited.length === lines.length && edited.every(Boolean)) {
            fixes = (Array.isArray(e.fixes) ? e.fixes : []).map((x) => clean(x)).filter(Boolean).slice(0, 8);
            if (edited.every((l, i) => l === lines[i])) fixes = [];
            lines = edited;
            edited_ = true;
          }
        } catch (err) {
          console.error("hebrew editor", err);
        }
      }
      crew = { angle: clean(r.angle), director: clean(r.director), editor: clean(r.editor), music: ["afro", "deep", "amapiano", "cinematic"].includes(String(r.music)) ? String(r.music) : "deep" };
    }
    const text = lines.join("\n").slice(0, 1500);
    // delivery cues the model acts on without reading aloud: an agent who is excited to show the home
    const spoken = lines.map((line, i) => (!lively ? line : i === 0 || /!/.test(line) ? `[excited] ${line}` : i === lines.length - 1 ? `[confident] ${line}` : line)).join(" ");
    let url: string | undefined;
    let words: Word[];
    let requestId: string;
    if (mine) {
      // the agent's own voice: read by the cloned voice, then listened to for when each word is said
      const tts = await fal().subscribe(OWN_TTS, { input: { prompt: lines.join("\n"), voice_setting: { voice_id: mine, speed: 1.05, emotion: "happy" }, language_boost: lang === "en" ? "English" : "Hebrew" } as never });
      url = (tts.data as { audio?: { url?: string } })?.audio?.url;
      if (!url) throw new Error(t("לא התקבלה הקלטה", "No recording came back"));
      requestId = tts.requestId;
      const said = await listen(url, lang);
      const script = lines.flatMap((l) => l.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)));
      // the captions show the script's own spelling whenever the words line up
      heard = heardShare(script, said.map((x) => String(x.text)));
      words = said.map((w, i) => ({ w: said.length === script.length ? script[i] : String(w.text), s: Number(w.start) || 0, e: Number(w.end) || 0 }));
    } else {
      // record, then listen back: if too little of the script is heard in the recording, record once more and keep the better take
      const script = lines.flatMap((l) => l.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)));
      const take = async () => {
        const res = await fal().subscribe(TTS, { input: { text: spoken, voice: name, language_code: lang, timestamps: true, stability: lively ? 0.3 : 0.5 } as never });
        const data = res.data as { audio?: { url?: string }; timestamps?: Stamps };
        if (!data?.audio?.url) throw new Error(t("לא התקבלה הקלטה", "No recording came back"));
        const share = await listen(data.audio.url, lang).then((w) => heardShare(script, w.map((x) => String(x.text)))).catch(() => null);
        return { url: data.audio.url, words: wordsOf(data.timestamps), requestId: res.requestId, share };
      };
      let best = await take();
      if (best.share !== null && best.share < 0.85) {
        const again = await take().catch(() => null);
        if (again && (again.share ?? 0) > best.share) best = again;
      }
      url = best.url;
      requestId = best.requestId;
      words = best.words;
      heard = best.share;
    }
    // when each line begins: the reel cuts to a shot as its line starts, and to the end card on the closing line
    let cuts: number[] | null = null;
    if (shots > 0 && lines.length === shots + 1) {
      const counts = lines.map(spokenWords);
      const total = counts.reduce((a, c) => a + c, 0);
      // when the heard words do not match the script one for one, a line starts at its share of the words
      const scale = total === words.length ? 1 : words.length / Math.max(1, total);
      if (words.length && (scale === 1 || mine)) {
        let at = 0;
        cuts = counts.map((c) => {
          const s = words[Math.min(words.length - 1, Math.round(at * scale))]?.s ?? 0;
          at += c;
          return s;
        });
      }
    }
    if (genId) await supabaseAdmin().from("re_generations").update({ request_id: requestId, status: "done", updated_at: new Date().toISOString() } as never).eq("id", genId);
    return Response.json({ text, url, words, cuts, crew, check: { edited: edited_, fixes, heard: heard === null ? null : Math.round(heard * 100) } });
  } catch (e) {
    const msg = errorMessage(e, t);
    if (genId) await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: genId, p_error: msg } as never);
    console.error("voice", e);
    return Response.json({ error: t("לא הצלחנו ליצור קריינות. נסו שוב.", "We couldn't create the narration. Try again."), detail: msg }, { status: 502 });
  }
}
