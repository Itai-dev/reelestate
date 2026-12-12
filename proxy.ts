// Keeps the Supabase session cookie fresh on every page load, and remembers
// the invite code a visitor arrived with (?ref=CODE) until they open an account.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SB_ANON, SB_URL } from "./lib/sb-public";
import { REF_COOKIE, REF_MAX_AGE, cleanRef } from "./lib/referral";

function remember(request: NextRequest, response: NextResponse) {
  const ref = cleanRef(request.nextUrl.searchParams.get("ref"));
  if (ref) response.cookies.set(REF_COOKIE, ref, { maxAge: REF_MAX_AGE, path: "/", sameSite: "lax", httpOnly: true, secure: request.nextUrl.protocol === "https:" });
  return response;
}

export async function proxy(request: NextRequest) {
  const url = SB_URL;
  const key = SB_ANON;
  let response = NextResponse.next({ request });
  if (!url || !key) return remember(request, response);

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return remember(request, response);
}

export const config = {
  // skip static files, images, the payment provider's server callbacks and the
  // public tour pages and the standalone DW22 picker (their visitors have no session)
  matcher: ["/((?!_next/static|_next/image|icon.svg|mock/|fal-media/|tour/|dw22|api/billing/notify|api/billing/webhook|api/billing/paypal/webhook).*)"],
};
