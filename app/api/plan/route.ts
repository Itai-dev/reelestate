import { access } from "@/lib/access";
import { errorMessage, fal, isFalMediaUrl, mode } from "@/lib/server";
import { ROOMS } from "@/lib/presets";
import { getLang } from "@/lib/i18n-server";
import { makeT } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = process.env.BRAND_VISION_MODEL || "google/gemini-3.8-flash";

// Reads a floor plan and reference images and proposes the spaces to render.
export async function POST(req: Request) {
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const lang = await getLang();
  const t = makeT(lang);
  if (mode() === "demo") return Response.json({ error: t("חסר FAL_KEY", "FAL_KEY is missing") }, { status: 400 });
  const b = (await req.json().catch(() => null)) as { plan?: unknown; refs?: unknown; brief?: unknown } | null;
  const plan = isFalMediaUrl(b?.plan) ? (b!.plan as string) : null;
  const refs = Array.isArray(b?.refs) ? b!.refs.filter(isFalMediaUrl).slice(0, 5) : [];
  const brief = typeof b?.brief === "string" ? b.brief.slice(0, 1200) : "";
  if (!plan && !refs.length && !brief) return Response.json({ error: t("צריך תוכנית, רפרנס או תיאור", "A floor plan, a reference or a description is needed") }, { status: 400 });

  const ids = ROOMS.map((r) => r.id).join(", ");
  const prompt = `You plan photoreal marketing renders for a residential real-estate project that has no photos yet.
${plan ? "The FIRST image is the floor plan." : "There is no floor plan."} ${refs.length ? `The ${plan ? "other" : ""} images are style references (mood, materials, existing renders).` : ""}
Brief from the developer (Hebrew or English): ${brief || "-"}

Return ONLY JSON:
{
 "style": "English, max 60 words: the shared interior/exterior style for all renders (materials, palette, light, furniture style), taken from the references and brief",
 "spaces": [ {"room": one of [${ids}], "title": "${lang === "en" ? "short English name, e.g. Living room opening to the balcony" : "short Hebrew name, e.g. סלון עם יציאה למרפסת"}", "scene": "English, max 50 words: what this render shows, camera position and view direction, key features from the plan (windows, openings, balcony, island), realistic furniture"} ]
}
Propose 6 to 9 spaces in the order a buyer discovers the home. Always open with the building itself (room "exterior": the whole facade from the street or from the air, in the architecture the brief implies) and follow it with the place it stands in (room "area": the street and neighbourhood, true to the city or district named in the brief, with no invented landmarks). Then the interior spaces that exist in the plan or brief, and close on the balcony or the view. Every scene is one photograph from one camera position showing one space: never describe two rooms or two views in one scene. The "area" scene is shot outdoors at street level or from the air, never from inside the home or its balcony.`;

  try {
    const res = await fal().subscribe("openrouter/router/vision", {
      input: { prompt, image_urls: [plan, ...refs].filter(Boolean), model: MODEL, temperature: 0.4, max_tokens: 4000, reasoning: true } as never,
    });
    const out = String((res.data as { output?: string })?.output ?? "");
    const j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)) as { style?: string; spaces?: { room?: string; title?: string; scene?: string }[] };
    const valid = new Set(ROOMS.map((r) => r.id));
    const spaces = (j.spaces ?? [])
      .filter((s) => s && typeof s.scene === "string")
      .slice(0, 10)
      .map((s) => ({ room: valid.has(s.room as never) ? s.room : "other", title: String(s.title ?? "").slice(0, 60), scene: String(s.scene).slice(0, 500) }));
    if (!spaces.length) return Response.json({ error: t("לא הצלחנו לזהות חללים. הוסיפו תיאור קצר ונסו שוב.", "We couldn't identify any spaces. Add a short description and try again.") }, { status: 422 });
    return Response.json({ style: String(j.style ?? "").slice(0, 500), spaces });
  } catch (e) {
    return Response.json({ error: t("לא הצלחנו לקרוא את התוכנית. נסו שוב.", "We couldn't read the plan. Try again."), detail: errorMessage(e, t) }, { status: 502 });
  }
}
