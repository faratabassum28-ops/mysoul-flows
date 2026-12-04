import test from "node:test"; import assert from "node:assert/strict"; import { TEMPLATES } from "./templates.js";
for (const t of TEMPLATES) test(`template "${t.name}" is complete`, () => {
  assert.match(t.code, /^[A-Z]{2,4}$/); assert.ok(t.steps.length >= 1 && t.steps.length <= 7);
  t.steps.forEach((s, i) => { assert.equal(s.no, i + 1); assert.ok(s.name && s.doer, `task ${s.no} needs a name and a person`); assert.ok(s.tatValue != null, `task ${s.no} needs a time to finish`);
    const labels = s.fields.map(f => f.label); for (const j of s.jumps) { assert.ok(labels.includes(j.field), `jump uses a detail that exists (${j.field})`); assert.ok(j.goto === "end" || (+j.goto > s.no && +j.goto <= t.steps.length), "jump goes forward to a task that exists"); } });
});
test("template ids and codes are unique", () => { assert.equal(new Set(TEMPLATES.map(t => t.id)).size, TEMPLATES.length); assert.equal(new Set(TEMPLATES.map(t => t.code)).size, TEMPLATES.length); });
