import test from "node:test"; import assert from "node:assert/strict"; import { calc } from "./calc.js";
test("balance due = amount minus paid", () => assert.equal(calc("Amount - Paid", { Amount: 1000, Paid: "250.5" }), 749.5));
test("multiplication comes before addition; brackets work", () => { assert.equal(calc("2+3*4", {}), 14); assert.equal(calc("(2+3)*4", {}), 20); assert.equal(calc("-5+2", {}), -3); });
test("the longer detail name wins when names overlap", () => assert.equal(calc("Amount due + Amount", { Amount: 10, "Amount due": 3 }), 13));
test("a missing or non-number detail counts as 0", () => { assert.equal(calc("Amount + Tax", { Amount: 10 }), null); assert.equal(calc("Amount + Tax", { Amount: 10, Tax: "abc" }), 10); });
test("dividing by zero or anything unsafe gives no answer", () => { assert.equal(calc("Total / Count", { Total: 5, Count: 0 }), null); assert.equal(calc("process.exit()", {}), null); assert.equal(calc("1 +", {}), null); });
