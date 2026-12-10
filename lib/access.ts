import { authConfigured, currentUser } from "./supabase";
import { guard } from "./server";
import { getT } from "./i18n-server";
import type { User } from "@supabase/supabase-js";

// Who may call a paid endpoint: a signed-in user when accounts are set up,
// otherwise (local/dev) whoever knows APP_PASSWORD.
export async function access(req: Request): Promise<{ user: User | null } | Response> {
  if (authConfigured()) {
    const user = await currentUser();
    if (!user) return Response.json({ error: (await getT())("צריך להתחבר כדי ליצור וידאו", "Sign in to create a video"), code: "auth" }, { status: 401 });
    return { user };
  }
  const denied = guard(req, await getT());
  if (denied) return denied;
  return { user: null };
}

export function siteOrigin(req: Request) {
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || new URL(req.url).origin;
}

// The owner's own pages (/admin): the addresses listed in ADMIN_EMAILS.
export function isAdmin(user: { email?: string | null } | null) {
  const list = (process.env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.email && list.includes(user.email.toLowerCase()));
}
