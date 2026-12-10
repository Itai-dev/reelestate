import { access } from "@/lib/access";
import { errorMessage, fal, mode } from "@/lib/server";
import { CREDITS_PER_VOICE_CLONE } from "@/lib/plans";
import { supabaseAdmin } from "@/lib/supabase";
import { getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const CLONE = process.env.VOICE_CLONE_MODEL || "fal-ai/minimax/voice-clone";

// Takes a recording of the agent's own voice and returns a voice the narration
// can be read in. The person must confirm the voice is theirs to use.
export async function POST(req: Request) {
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const t = await getT();
  if (mode() !== "live") return Response.json({ error: t("זמין רק כשהמערכת מחוברת", "Needs a connected system") }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || !file.size) return Response.json({ error: t("לא התקבלה הקלטה", "No recording received") }, { status: 400 });
  if (form?.get("consent") !== "yes") return Response.json({ error: t("צריך לאשר שזה הקול שלכם או שיש לכם רשות להשתמש בו", "Confirm the voice is yours or that you have permission to use it") }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return Response.json({ error: t("ההקלטה גדולה מדי (עד 20MB)", "The recording is too large (up to 20MB)") }, { status: 413 });

  let genId: string | null = null;
  if (gate.user) {
    const { data, error } = await supabaseAdmin().rpc("re_spend_credits" as never, { p_user: gate.user.id, p_amount: CREDITS_PER_VOICE_CLONE, p_model: "voice-clone" } as never);
    if (error) {
      if (error.message.includes("insufficient_credits")) return Response.json({ error: t("נגמרו הקרדיטים", "You're out of credits"), code: "no_credits" }, { status: 402 });
      return Response.json({ error: t("לא הצלחנו לחייב קרדיטים", "We couldn't charge credits") }, { status: 500 });
    }
    genId = data as unknown as string;
  }
  try {
    const url = await fal().storage.upload(file);
    const res = await fal().subscribe(CLONE, { input: { audio_url: url, model: "speech-02-hd", noise_reduction: true, need_volume_normalization: true } as never });
    const id = (res.data as { custom_voice_id?: string })?.custom_voice_id;
    if (!id) throw new Error("no voice id");
    if (genId) await supabaseAdmin().from("re_generations").update({ request_id: res.requestId, status: "done", updated_at: new Date().toISOString() } as never).eq("id", genId);
    return Response.json({ id });
  } catch (e) {
    const msg = errorMessage(e, t);
    if (genId) await supabaseAdmin().rpc("re_refund_generation" as never, { p_gen: genId, p_error: msg } as never);
    console.error("voice clone", e);
    return Response.json({ error: t("לא הצלחנו ליצור את הקול. נסו הקלטה נקייה של 30 שניות עד שתי דקות.", "We couldn't create the voice. Try a clean recording of 30 seconds to two minutes."), detail: msg }, { status: 502 });
  }
}
