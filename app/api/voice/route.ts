import { access } from "@/lib/access";
import { askJson } from "@/lib/llm";
import { errorMessage, fal, mode } from "@/lib/server";
import { CREDITS_PER_VOICE } from "@/lib/plans";
import { supabaseAdmin } from "@/lib/supabase";
import { getLang } from "@/lib/i18n-server";
import { makeT, type Lang } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// ElevenLabs, through fal. v3 is the model that reads Hebrew.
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
  voice?: VoiceId;
  seconds?: number; // length of the reel
  info?: { name?: string; location?: string; price?: string; cta?: string };
  brand?: { name?: string; tone?: string; vibe?: string[] } | null;
  rooms?: string[];
  captions?: string[];
};

// The script follows the structure of a performance creative: hook, promise,
// proof, a re-hook, the offer and one call to action.
const SYSTEM = (lang: Lang, words: number, lively: boolean) => `You write the voice-over for a short ${lang === "en" ? "English" : "Hebrew"} real-estate video ad for Instagram and TikTok. The narrator is the listing agent, speaking in first person, ${lively ? "genuinely excited about this home and eager to show it" : "calm, confident and proud of this home"}. Every word also appears on screen as it is spoken.
Language: ${lang === "en" ? "English only" : "Hebrew only, everyday spoken Israeli Hebrew the way a good agent talks, no niqqud"}. About ${words} words in total, never more.
Structure, in this order:
1. HOOK (first sentence, up to seven words): stops the scroll. Name the single most desirable thing about this home, as a bold claim, a question or a "wait until you see" line. Never open with a greeting or with the room count alone.
2. PROMISE (one short sentence): what the viewer is about to see and why it is worth staying.
3. PROOF (one short sentence per room, in the given order): a benefit the buyer will feel there, not a feature list. Concrete and visual. Vary the sentence length.
4. RE-HOOK (once, in the middle): a short question or "and that's not all" line that keeps them watching.
5. OFFER (only from the facts given): the price or the strongest fact, said briefly. No invented urgency or scarcity.
6. CALL TO ACTION (last sentence): one clear action, taken from the call to action given.
Rules: no invented facts (no sizes, prices or features that were not given), no emojis, no hashtags, no stage directions, no brackets, no section names. Write numbers as words. ${lively ? "Use exclamation marks where the excitement is real." : ""}
Return ONLY JSON: {"text": "..."}`;

// Writes the narration for a reel (or takes the user's text) and reads it aloud.
export async function POST(req: Request) {
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const lang = await getLang();
  const t = makeT(lang);
  if (mode() !== "live") return Response.json({ error: t("קריינות זמינה רק כשהמערכת מחוברת (FAL_KEY)", "Narration needs a connected system (FAL_KEY)") }, { status: 400 });
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b) return Response.json({ error: t("בקשה חסרה", "Incomplete request") }, { status: 400 });
  const voice: VoiceId = b.voice && b.voice in VOICES ? b.voice : "f";
  const { lively } = VOICES[voice];
  const name = VOICES[voice][lang === "en" ? "en" : "he"];
  const seconds = Math.min(90, Math.max(8, Number(b.seconds) || 20));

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
    let text = typeof b.text === "string" ? b.text.trim().slice(0, 1200) : "";
    if (!text) {
      // spoken pace, leaving the last seconds of the end card quiet
      const words = Math.max(12, Math.round((seconds - 4.5) * (lang === "en" ? 2.4 : 1.9)));
      const rooms = (b.rooms ?? []).slice(0, 30);
      const prompt = [
        `Property: ${b.info?.name || "-"}`,
        `Location: ${b.info?.location || "-"}`,
        `Price line: ${b.info?.price || "-"}`,
        `Call to action: ${b.info?.cta || "-"}`,
        `Brand: ${b.brand?.name || "-"}; tone: ${b.brand?.tone || "-"}; vibe: ${(b.brand?.vibe ?? []).join(", ") || "-"}`,
        `Rooms in order, with the line shown on screen: ${rooms.map((r, i) => `${i + 1}. ${r}${b.captions?.[i] ? ` (${b.captions[i]})` : ""}`).join("; ") || "-"}`,
        `Length of the reel: ${Math.round(seconds)} seconds.`,
      ].join("\n");
      const r = await askJson<{ text?: string }>(SYSTEM(lang, words, lively), prompt);
      text = String(r.text ?? "").replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim().slice(0, 1200);
      if (!text) throw new Error(t("לא הצלחנו לכתוב קריינות", "We couldn't write the narration"));
    }
    // delivery cues the model acts on without reading aloud: an agent who is excited to show the home
    const spoken = lively
      ? text
          .split(/(?<=[.!?])\s+/)
          .map((line, i, all) => (i === 0 || /!$/.test(line) ? `[excited] ${line}` : i === all.length - 1 ? `[confident] ${line}` : line))
          .join(" ")
      : text;
    const res = await fal().subscribe(TTS, { input: { text: spoken, voice: name, language_code: lang, timestamps: true, stability: lively ? 0.3 : 0.5 } as never });
    const data = res.data as { audio?: { url?: string }; timestamps?: Stamps };
    const url = data?.audio?.url;
    if (!url) throw new Error(t("לא התקבלה הקלטה", "No recording came back"));
    if (genId) await supabaseAdmin().from("re_generations").update({ request_id: res.requestId, status: "done", updated_at: new Date().toISOString() } as never).eq("id", genId);
    return Response.json({ text, url, words: wordsOf(data.timestamps) });
  } catch (e) {
    const msg = errorMessage(e, t);
    if (genId) await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: genId, p_error: msg } as never);
    console.error("voice", e);
    return Response.json({ error: t("לא הצלחנו ליצור קריינות. נסו שוב.", "We couldn't create the narration. Try again."), detail: msg }, { status: 502 });
  }
}
