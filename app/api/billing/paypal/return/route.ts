import { expandId } from "@/lib/grow";
import { paymentById, settleOrder, settleSubscription } from "@/lib/paypal-billing";
import { siteOrigin } from "@/lib/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PayPal sends the customer back here after they approve. We finish the
// purchase right away (take the money for a pack, record an active plan) and
// move on to the page that waits for confirmation. If anything is still
// pending, the webhook finishes it and that page picks it up.
export async function GET(req: Request) {
  const origin = siteOrigin(req);
  const p = new URL(req.url).searchParams.get("p") ?? "";
  const id = expandId(p);
  if (!id) return Response.redirect(`${origin}/pricing`, 303);
  try {
    const payment = await paymentById(id);
    if (payment?.kind === "subscription") await settleSubscription(payment);
    else if (payment) await settleOrder(payment);
  } catch (e) {
    console.error("PayPal return: could not settle yet", e);
  }
  return Response.redirect(`${origin}/billing/success?p=${encodeURIComponent(p)}`, 303);
}
