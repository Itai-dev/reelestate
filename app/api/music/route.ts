import { access, siteOrigin } from "@/lib/access";
import { CREDITS_PER_MUSIC } from "@/lib/plans";
import { supabaseAdmin } from "@/lib/supabase";
import { getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Music from Suno, through sunoapi.org. A track takes a minute or two, so the
// browser starts it here and then asks for its status.
const API = "https://api.sunoapi.org/api/v1";
const MODEL = process.env.SUNO_MODEL || "V6";
const auth = () => ({ authorization: `Bearer ${process.env.SUNO_API_KEY}` });

const MOODS: Record<string, string> = {
  bold: "upbeat modern pop-electronic with a confident beat, bright plucks and warm bass",
  calm: "calm cinematic piano with soft strings and a slow, airy pulse, quiet luxury",
};

type Body = { style?: string; vibe?: string[]; photoStyle?: string; seconds?: number };
type Track = { audio_url?: string; source_audio_url?: string; stream_audio_url?: string; title?: string; duration?: number };
type Info = { code?: number; msg?: string; data?: { status?: string; errorMessage?: string; response?: { sunoData?: Track[] } } };

const FAILED = new Set(["CREATE_TASK_FAILED", "GENERATE_AUDIO_FAILED", "CALLBACK_EXCEPTION", "SENSITIVE_WORD_ERROR"]);

export async function POST(req: Request) {
  // Suno reports back to a callback address; the browser polls instead, so this only acknowledges it.
  if (new URL(req.url).searchParams.has("cb")) return Response.json({ ok: true });
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const t = await getT();
  if (!process.env.SUNO_API_KEY) return Response.json({ error: t("מוזיקה ב-AI עוד לא מחוברת (חסר SUNO_API_KEY)", "AI music isn't connected yet (SUNO_API_KEY is missing)") }, { status: 400 });
  const b = (await req.json().catch(() => null)) as Body | null;
  const seconds = Math.min(120, Math.max(15, Math.round(Number(b?.seconds) || 30) + 4));
  const vibe = (Array.isArray(b?.vibe) ? b!.vibe : []).filter((v) => typeof v === "string").slice(0, 6).join(", ");
  const style = [
    "Instrumental background music for a real-estate property video, no vocals, no lyrics",
    MOODS[b?.style === "calm" ? "calm" : "bold"],
    vibe ? `brand mood: ${vibe}` : "",
    typeof b?.photoStyle === "string" ? `matches visuals that are: ${b.photoStyle.slice(0, 200)}` : "",
    "clean intro that starts right away, steady energy, gentle ending",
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
    const r = await fetch(`${API}/generate`, {
      method: "POST",
      headers: { ...auth(), "content-type": "application/json" },
      body: JSON.stringify({ customMode: true, instrumental: true, model: MODEL, style, title: "Reel", duration: seconds, negativeTags: "vocals, singing, lyrics, speech", callBackUrl: `${siteOrigin(req)}/api/music?cb=1` }),
    });
    const j = (await r.json().catch(() => ({}))) as { code?: number; msg?: string; data?: { taskId?: string } };
    const id = j.data?.taskId;
    if (!id) throw new Error(j.code === 429 ? t("נגמרה היתרה בחשבון Suno", "The Suno account is out of credits") : j.msg || `Suno ${r.status}`);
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
  if (!/^[\w-]{6,80}$/.test(id) || !process.env.SUNO_API_KEY) return Response.json({ error: t("בקשה חסרה", "Incomplete request") }, { status: 400 });

  // With accounts on, a user can only follow their own tracks.
  const gen = gate.user
    ? ((await supabaseAdmin().from("re_generations").select("id,status").eq("request_id", id).eq("user_id", gate.user.id).maybeSingle()).data as { id: string; status: string } | null)
    : null;
  if (gate.user && !gen) return Response.json({ error: t("לא נמצא", "Not found") }, { status: 404 });

  const r = await fetch(`${API}/generate/record-info?taskId=${encodeURIComponent(id)}`, { headers: auth(), cache: "no-store" });
  const j = (await r.json().catch(() => ({}))) as Info;
  const status = j.data?.status ?? "";
  const track = (j.data?.response?.sunoData ?? []).find((x) => x.audio_url || x.source_audio_url);
  const url = track?.audio_url || track?.source_audio_url;

  if (FAILED.has(status) || (!r.ok && r.status !== 429)) {
    const msg = j.data?.errorMessage || j.msg || t("יצירת המוזיקה נכשלה", "The music couldn't be created");
    if (gen && gen.status !== "refunded") await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: gen.id, p_error: msg } as never);
    return Response.json({ status: "error", error: t("יצירת המוזיקה נכשלה. נסו שוב.", "The music couldn't be created. Try again.") });
  }
  if (!url) return Response.json({ status: "working" });

  if (!q.has("file")) {
    if (gen && gen.status !== "done") await supabaseAdmin().from("re_generations").update({ status: "done", updated_at: new Date().toISOString() } as never).eq("id", gen.id);
    return Response.json({ status: "done", title: track?.title ?? "", duration: track?.duration ?? null });
  }
  const up = await fetch(url, { cache: "no-store" });
  if (!up.ok || !up.body) return new Response("upstream error", { status: 502 });
  return new Response(up.body, { headers: { "content-type": up.headers.get("content-type") ?? "audio/mpeg", "cache-control": "private, max-age=86400" } });
}
