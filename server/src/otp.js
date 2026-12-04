// One-time sign-in codes for the optional two-step sign-in (sent by WhatsApp).
import crypto from "node:crypto";
export const newCode = () => String(crypto.randomInt(0, 1e6)).padStart(6, "0");
export const hashCode = (code, secret) => crypto.createHmac("sha256", secret).update(String(code)).digest("hex");
export const makeOtp = (code, secret, now = Date.now()) => ({ hash: hashCode(code, secret), exp: now + 10 * 60000, tries: 0 });
export const checkOtp = (otp, code, secret, now = Date.now()) => {
  if (!otp?.hash || now > otp.exp) return { ok: false, why: "The code has expired. Sign in again to get a new one." };
  if (otp.tries >= 5) return { ok: false, why: "Too many wrong tries. Sign in again to get a new code." };
  const a = Buffer.from(hashCode(code, secret)), b = Buffer.from(otp.hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { ok: true } : { ok: false, why: "That code is wrong", tries: otp.tries + 1 };
};
