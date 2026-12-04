import test from "node:test"; import assert from "node:assert/strict"; import { newCode, makeOtp, checkOtp } from "./otp.js";
const now = 1e12, o = makeOtp("123456", "s", now);
test("codes are 6 digits", () => assert.match(newCode(), /^\d{6}$/));
test("the right code works, a wrong one does not", () => { assert.equal(checkOtp(o, "123456", "s", now + 1000).ok, true); const w = checkOtp(o, "000000", "s", now + 1000); assert.equal(w.ok, false); assert.equal(w.tries, 1); });
test("a code stops working after 10 minutes", () => assert.equal(checkOtp(o, "123456", "s", now + 10 * 60000 + 1).ok, false));
test("after 5 wrong tries even the right code is refused", () => assert.equal(checkOtp({ ...o, tries: 5 }, "123456", "s", now + 1000).ok, false));
test("no code was asked for means no sign-in", () => assert.equal(checkOtp(undefined, "123456", "s", now).ok, false));
