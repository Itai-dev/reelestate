// Language of the current request, for server components and route handlers.
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, makeT, resolveLang, type Lang } from "./i18n";

export async function getLang(): Promise<Lang> {
  const [c, h] = await Promise.all([cookies(), headers()]);
  return resolveLang(c.get(LANG_COOKIE)?.value, h.get("x-vercel-ip-country"), h.get("accept-language"));
}

export const getT = async () => makeT(await getLang());
