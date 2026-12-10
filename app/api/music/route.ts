import { access, siteOrigin } from "@/lib/access";
import { fal, mode } from "@/lib/server";
import { CREDITS_PER_MUSIC } from "@/lib/plans";
import { supabaseAdmin } from "@/lib/supabase";
import { getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Music written for the reel. Suno (through sunoapi.org) when its key is set and
// its account has credit; otherwise ElevenLabs Music through fal, which needs no
// key beyond the one the app already has. A track takes up to a minute or two,
// so the browser starts it here and then asks for its status.
const FAL_MUSIC = process.env.MUSIC_MODEL || "fal-ai/elevenlabs/music";
const FAL_ID = "f_"; // marks a track that fal is making
const API = "https://api.sunoapi.org/api/v1";
const MODEL = process.env.SUNO_MODEL || "V6";
const auth = () => ({ authorization: `Bearer ${process.env.SUNO_API_KEY}` });

// The sounds short property videos ride on now: afro house leads, with deep
// house and amapiano behind it; cinematic stays for quiet, high-end listings.
const GENRES: Record<string, string> = {
  afro: "Afro house instrumental at 122 BPM: rolling organic percussion with shakers and congas, deep warm sub bass, a plucked marimba and kalimba hook, wide airy pads, sunset rooftop mood, stylish and aspirational",
  deep: "Deep house instrumental at 120 BPM: four-on-the-floor kick, round groovy bassline, lush electric-piano chords, crisp hi-hats and claps, filtered pads, sleek golden-hour lounge mood",
  amapiano: "Amapiano instrumental at 112 BPM: signature log-drum bass, shakers, jazzy piano chords, a laid-back confident bounce, warm and stylish",
  cinematic: "Modern cinematic instrumental at 85 BPM: a minimal piano motif, soft pads, tight percussion that builds into a swell, quiet luxury",
};

type Body = { genre?: string; style?: string; vibe?: string[]; photoStyle?: string; seconds?: number };
type Track = { audio_url?: string; source_audio_url?: string; stream_audio_url?: string; title?: string; duration?: number };
type Info = { code?: number; msg?: string; data?: { status?: string; errorMessage?: string; response?: { sunoData?: Track[] } } };

const FAILED = new Set(["CREATE_TASK_FAILED", "GENERATE_AUDIO_FAILED", "CALLBACK_EXCEPTION", "SENSITIVE_WORD_ERROR"]);

export async function POST(req: Request) {
  // Suno reports back to a callback address; the browser polls instead, so this only acknowledges it.
  if (new URL(req.url).searchParams.has("cb")) return Response.json({ ok: true });
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const t = await getT();
  const suno = Boolean(process.env.SUNO_API_KEY);
  const viaFal = mode() === "live";
  if (!suno && !viaFal) return Response.json({ error: t("מוזיקה ב-AI זמינה רק כשהמערכת מחוברת", "AI music needs a connected system") }, { status: 400 });
  const b = (await req.json().catch(() => null)) as Body | null;
  const seconds = Math.min(120, Math.max(15, Math.round(Number(b?.seconds) || 30) + 4));
  const vibe = (Array.isArray(b?.vibe) ? b!.vibe : []).filter((v) => typeof v === "string").slice(0, 6).join(", ");
  const genre = GENRES[b?.genre ?? ""] ?? GENRES[b?.style === "calm" ? "cinematic" : "deep"];
  const style = [
    genre,
    "the kind of track a creator would pick for a property tour reel, with a memorable hook rather than stock background music",
    "no vocals, no lyrics",
    vibe ? `brand mood: ${vibe}` : "",
    "the groove starts in the first second and holds, gentle ending",
  ].filter(Boolean).join(". ").slice(0, 900);

  let genId: string | null = null;
  if (gate.user) {
    const { data, error } = await supabaseAdmin().rpc("re_spend_credits" as never, { p_user: gate.user.id, p_amount: CREDITS_PER_MUSIC, p_model: "music" } as never);
    if (error) {
      if (error.message.includes("insufficient_credits")) return Response.json({ error: t("נגמרו הקרדיטים", "You're out of credits"), code: "no_credits" }, { status: 402 });
      return Response.json({ error: t("לא הצלחנו לחייב קרדיטים", "We couldn't charge credits") }, { status: 500 });
    }
    genId = data as unknown as string;
  }

  try {
    let id = "";
    let why = "";
    if (suno) {
      const r = await fetch(`${API}/generate`, {
        method: "POST",
        headers: { ...auth(), "content-type": "application/json" },
        body: JSON.stringify({ customMode: true, instrumental: true, model: MODEL, style, title: "Reel", duration: seconds, negativeTags: "vocals, singing, lyrics, speech", callBackUrl: `${siteOrigin(req)}/api/music?cb=1` }),
      }).catch(() => null);
      const j = ((await r?.json().catch(() => ({}))) ?? {}) as { code?: number; msg?: string; data?: { taskId?: string } };
      id = j.data?.taskId ?? "";
      if (!id) why = j.code === 429 ? t("נגמרה היתרה בחשבון Suno", "The Suno account is out of credits") : j.msg || `Suno ${r?.status ?? ""}`;
    }
    if (!id && viaFal) {
      const res = await fal().queue.submit(FAL_MUSIC, { input: { prompt: style, music_length_ms: seconds * 1000, force_instrumental: true } as never });
      id = FAL_ID + res.request_id;
    }
    if (!id) throw new Error(why || "no music provider");
    if (genId) await supabaseAdmin().from("re_generations").update({ request_id: id, status: "queued", updated_at: new Date().toISOString() } as never).eq("id", genId);
    return Response.json({ id });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (genId) await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: genId, p_error: msg } as never);
    console.error("music", e);
    return Response.json({ error: t("לא הצלחנו ליצור מוזיקה. נסו שוב.", "We couldn't create the music. Try again."), detail: msg }, { status: 502 });
  }
}

// ?id= answers with the track's status; with &file=1 it streams the finished
// track through this origin, so the browser can mix and export it.
export async function GET(req: Request) {
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const t = await getT();
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  const viaFal = id.startsWith(FAL_ID);
  if (!/^[\w-]{6,80}$/.test(id) || (!viaFal && !process.env.SUNO_API_KEY)) return Response.json({ error: t("בקשה חסרה", "Incomplete request") }, { status: 400 });

  // With accounts on, a user can only follow their own tracks.
  const gen = gate.user
    ? ((await supabaseAdmin().from("re_generations").select("id,status").eq("request_id", id).eq("user_id", gate.user.id).maybeSingle()).data as { id: string; status: string } | null)
    : null;
  if (gate.user && !gen) return Response.json({ error: t("לא נמצא", "Not found") }, { status: 404 });

  let url: string | undefined;
  let title = "";
  let failed = "";
  if (viaFal) {
    const requestId = id.slice(FAL_ID.length);
    try {
      const st = await fal().queue.status(FAL_MUSIC, { requestId, logs: false });
      if (st.status === "COMPLETED") {
        const res = await fal().queue.result(FAL_MUSIC, { requestId });
        url = (res.data as { audio?: { url?: string } })?.audio?.url;
        if (!url) failed = "no audio";
      }
    } catch (e) {
      failed = e instanceof Error ? e.message : String(e);
    }
  } else {
    const r = await fetch(`${API}/generate/record-info?taskId=${encodeURIComponent(id)}`, { headers: auth(), cache: "no-store" });
    const j = (await r.json().catch(() => ({}))) as Info;
    const status = j.data?.status ?? "";
    const track = (j.data?.response?.sunoData ?? []).find((x) => x.audio_url || x.source_audio_url);
    url = track?.audio_url || track?.source_audio_url;
    title = track?.title ?? "";
    if (FAILED.has(status) || (!r.ok && r.status !== 429)) failed = j.data?.errorMessage || j.msg || "failed";
  }

  if (failed) {
    if (gen && gen.status !== "refunded") await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: gen.id, p_error: failed } as never);
    return Response.json({ status: "error", error: t("יצירת המוזיקה נכשלה. נסו שוב.", "The music couldn't be created. Try again.") });
  }
  if (!url) return Response.json({ status: "working" });

  if (!q.has("file")) {
    if (gen && gen.status !== "done") await supabaseAdmin().from("re_generations").update({ status: "done", updated_at: new Date().toISOString() } as never).eq("id", gen.id);
    return Response.json({ status: "done", title });
  }
  const up = await fetch(url, { cache: "no-store" });
  if (!up.ok || !up.body) return new Response("upstream error", { status: 502 });
  return new Response(up.body, { headers: { "content-type": up.headers.get("content-type") ?? "audio/mpeg", "cache-control": "private, max-age=86400" } });
}
