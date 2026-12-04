import { createHmac, timingSafeEqual } from "node:crypto";

/** How long a shared recording link keeps working. */
export const SHARE_DAYS = 7;

const sign = (secret: string, callId: string, expires: number) => createHmac("sha256", secret).update(`voice-share:${callId}:${expires}`).digest("base64url");

/** The query part of a link that opens one call's recording without sign-in, until it expires. */
export function shareQuery(secret: string, callId: string, now = Date.now()) {
  const expires = Math.floor(now / 1000) + SHARE_DAYS * 86_400;
  return { expires, query: `e=${expires}&s=${sign(secret, callId, expires)}` };
}

/** True only for an unexpired link signed by this server for this very call. */
export function shareValid(secret: string, callId: string, e: unknown, s: unknown, now = Date.now()) {
  if (typeof e !== "string" || typeof s !== "string" || !/^\d{1,12}$/.test(e)) return false;
  const expires = Number(e);
  if (expires * 1000 <= now) return false;
  const want = Buffer.from(sign(secret, callId, expires));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got);
}
