// Invite codes: /?ref=CODE is kept in a cookie until the visitor opens an
// account (see proxy.ts and ensureProfile). Codes live in re_referral_codes.
export const REF_COOKIE = "re_ref";
export const REF_MAX_AGE = 60 * 60 * 24 * 60; // 60 days

export function cleanRef(v: string | null | undefined) {
  const code = (v ?? "").trim().toUpperCase();
  return /^[A-Z0-9_-]{2,32}$/.test(code) ? code : null;
}
