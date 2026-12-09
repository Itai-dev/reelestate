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
const VOICES = { f: "Sarah", m: "George" } as const;

type Body = {
  text?: string; // the narration as edited by the user; without it, one is written
  voice?: "f" | "m";
  seconds?: number; // length of the reel
  info?: { name?: string; location?: string; price?: string; cta?: string };
  brand?: { name?: string; tone?: string; vibe?: string[] } | null;
  rooms?: string[];
  captions?: string[];
};

const SYSTEM = (lang: Lang, words: number) => `You write the voice-over for a short ${lang === "en" ? "English" : "Hebrew"} real-estate reel. It is read aloud by one narrator over the video.
Rules: ${lang === "en" ? "English only" : "Hebrew only, everyday spoken Hebrew, no niqqud"}. About ${words} words in total, never more. One flowing paragraph of short sentences, in the order of the rooms. Warm and concrete, like a good agent walking a buyer through the home. No invented facts (no sizes, prices or features that were not given), no emojis, no exclamation marks, no stage directions. Write numbers as words. End with the call to action.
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
  const voice = b.voice === "m" ? "m" : "f";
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
      const words = Math.max(12, Math.round((seconds - 2.5) * (lang === "en" ? 2.4 : 1.9)));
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
      const r = await askJson<{ text?: string }>(SYSTEM(lang, words), prompt);
      text = String(r.text ?? "").trim().slice(0, 1200);
      if (!text) throw new Error(t("לא הצלחנו לכתוב קריינות", "We couldn't write the narration"));
    }
    const res = await fal().subscribe(TTS, { input: { text, voice: VOICES[voice], language_code: lang } as never });
    const url = (res.data as { audio?: { url?: string } })?.audio?.url;
    if (!url) throw new Error(t("לא התקבלה הקלטה", "No recording came back"));
    if (genId) await supabaseAdmin().from("re_generations").update({ request_id: res.requestId, status: "done", updated_at: new Date().toISOString() } as never).eq("id", genId);
    return Response.json({ text, url });
  } catch (e) {
    const msg = errorMessage(e, t);
    if (genId) await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: genId, p_error: msg } as never);
    console.error("voice", e);
    return Response.json({ error: t("לא הצלחנו ליצור קריינות. נסו שוב.", "We couldn't create the narration. Try again."), detail: msg }, { status: 502 });
  }
}
