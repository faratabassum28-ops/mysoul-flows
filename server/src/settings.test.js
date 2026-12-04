import test from "node:test"; import assert from "node:assert/strict";
import { resolveSetting as R, resolveGroup as G } from "./settings.js";
const lv = { step: { doer: "Asha" }, flow: { doer: "Ravi", startFrom: "planned" }, org: { doer: "Nitin", startFrom: "actual", reminderMinutes: 60 } };
test("a step value beats the flow, which beats the company", () => { assert.equal(R("doer", lv), "Asha"); assert.equal(R("startFrom", lv), "planned"); assert.equal(R("reminderMinutes", lv), 60); });
test("blank or missing means use the level above", () => { assert.equal(R("doer", { ...lv, step: { doer: "" } }), "Ravi"); assert.equal(R("doer", { ...lv, step: {}, flow: {} }), "Nitin"); });
test("nothing set anywhere gives undefined", () => assert.equal(R("nope", lv), undefined));
test("time to finish value and unit come from the same level", () => {
  const g = G(["tatValue", "tatUnit"], { step: { tatUnit: "days" }, flow: { tatValue: 4, tatUnit: "hours" }, org: {} }); assert.deepEqual(g, { tatValue: 4, tatUnit: "hours" }); });
