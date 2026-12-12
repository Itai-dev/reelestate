import { currentUser, supabaseAdmin } from "@/lib/supabase";
import { expandId } from "@/lib/grow";
import { getT } from "@/lib/i18n-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lets the success page wait until Grow's callback has been processed.
export async function GET(req: Request) {
  const t = await getT();
  const user = await currentUser();
  if (!user) return Response.json({ error: t("צריך להתחבר", "Please sign in") }, { status: 401 });
  const id = expandId(new URL(req.url).searchParams.get("p") ?? "");
  if (!id) return Response.json({ error: t("לא נמצא", "Not found") }, { status: 404 });
  const { data } = await supabaseAdmin()
    .from("re_payments")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return Response.json({ error: t("לא נמצא", "Not found") }, { status: 404 });
  const row = data as { status: string; kind: string; product: string; credits: number; amount: number; provider?: string };
  return Response.json({ status: row.status, kind: row.kind, product: row.product, credits: row.credits, amount: row.amount, provider: row.provider ?? "grow" });
}
