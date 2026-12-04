import test from "node:test"; import assert from "node:assert/strict"; import { HI, tr } from "../../client/src/lang.js";
const slots = s => (s.match(/\{\w+\}/g) || []).sort().join();
test("every Hindi line keeps the same {slots} as its English key", () => { for (const [en, hi] of Object.entries(HI)) { assert.equal(slots(hi), slots(en), en); assert.ok(hi.trim().length, en); } });
test("English text and slots pass through unchanged", () => { assert.equal(tr("Late by {x}", { x: "2 hours" }), "Late by 2 hours"); assert.equal(tr(undefined), undefined); assert.equal(tr("Not in the table"), "Not in the table"); });
