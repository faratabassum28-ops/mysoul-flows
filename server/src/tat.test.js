import test from "node:test"; import assert from "node:assert/strict";
import * as T from "./tat.js";
const S = { ...T.DEFAULT_SCHEDULE, holidays: ["2026-11-30"] };
const ist = s => Date.parse(s.replace(" ", "T") + ":00Z") - 330 * 60000;
const cases = [
 ["1", () => T.addWorkingMinutes(ist("2026-11-24 11:00"), 120, S), "2026-11-24 13:00"],
 ["2", () => T.addWorkingMinutes(ist("2026-11-24 18:00"), 180, S), "2026-11-25 12:00"],
 ["3", () => T.addWorkingMinutes(ist("2026-11-24 21:30"), 120, S), "2026-11-25 12:00"],
 ["4", () => T.addWorkingDays(ist("2026-11-28 11:00"), 1, S), "2026-12-01 11:00"],
 ["5", () => T.addWorkingMinutes(ist("2026-11-28 17:00"), 240, S), "2026-12-01 12:00"],
 ["6", () => T.fixedTime(ist("2026-11-25 15:00"), "11:00", 1, S), "2026-11-26 11:00"],
 ["7", () => T.addWorkingMinutes(ist("2026-11-29 20:00"), 30, S), "2026-12-01 10:30"],
 ["8", () => T.fromDateField(ist("2026-12-03 00:00"), false, 1, S), "2026-12-04 19:00"],
 ["9", () => T.setByPreviousDoer(ist("2026-12-06 11:00"), S), "2026-12-07 10:00"],
];
for (const [n, f, want] of cases) test(`7.4 case ${n}`, () => assert.equal(f(), ist(want)));
test("delay counts only working minutes (Tue 6pm to Wed 11am = 120)", () => assert.equal(T.workingMinutesBetween(ist("2026-11-24 18:00"), ist("2026-11-25 11:00"), S), 120));
test("delay skips Sunday and the Monday holiday", () => assert.equal(T.workingMinutesBetween(ist("2026-11-28 18:00"), ist("2026-12-01 11:00"), S), 120));
