import { access } from "@/lib/access";
import { BrandError, extractBrand } from "@/lib/brand-extract";
import { mode } from "@/lib/server";
import { getLang } from "@/lib/i18n-server";
import { makeT } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Reads a company's website and returns its brand kit (and the logo as a data URL).
export async function POST(req: Request) {
  const gate = await access(req);
  if (gate instanceof Response) return gate;
  const lang = await getLang();
  const t = makeT(lang);
  if (mode() === "demo") return Response.json({ error: t("חסר FAL_KEY", "FAL_KEY is missing") }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  if (typeof body?.url !== "string" || body.url.length > 500) return Response.json({ error: t("חסרה כתובת", "Enter a website address") }, { status: 400 });
  try {
    return Response.json(await extractBrand(body.url, lang));
  } catch (e) {
    const msg = e instanceof BrandError ? e.message : t("לא הצלחנו לקרוא את האתר. נסו את כתובת דף הבית.", "We couldn't read the site. Try the home page address.");
    if (!(e instanceof BrandError)) console.error("brand", e);
    return Response.json({ error: msg }, { status: 422 });
  }
}
