import test from "node:test"; import assert from "node:assert/strict";
import { scoreOf, combined } from "./score.js";
test("on time exactly at the planned time scores 1", () => { assert.equal(scoreOf(100, 100), 1); assert.equal(scoreOf(100, 101), 0); });
test("combined score is total on time / total due (11 of 51 = 22%)", () => { assert.equal(combined([{ due: 1, onTime: 1 }, { due: 50, onTime: 10 }]), 22); });
test("nothing due gives no score", () => { assert.equal(combined([]), null); });
