import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const src = fs.readFileSync(new URL("./index.js", import.meta.url), "utf8");
const PUBLIC = ["/api/v1/auth/setup", "/api/v1/auth/login", "/api/v1/auth/config", "/api/v1/health", "/api/v1/auth/google", "/api/v1/hook/:org/:code", "/api/v1/files/:id/get"]; // everything else must check the signed-in person
test("every route needs sign-in except the public ones", () => { const bad = [];
  for (const m of src.matchAll(/app\.(get|post)\("([^"]+)",([^\n]*)/g)) if (!PUBLIC.includes(m[2]) && !/^\s*A\b/.test(m[3])) bad.push(m[2]);
  assert.deepEqual(bad, []); });
test("a lookup by an id in the web address always includes the company", () => {
  const bad = src.split("\n").filter(l => /findById\(q\.params/.test(l) && !l.includes("FileM")); assert.deepEqual(bad, []); });
test("a // comment never hides code that follows it on the same line (this once switched off JSON reading)", () => {
  const bad = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => { const c = l.indexOf(" // "); return c > -1 && /;\s*(const|let|app\.|await|for|if|export|async|function)\b/.test(l.slice(c)); });
  assert.deepEqual(bad, []); });
test("the server reads JSON bodies", () => assert.ok(src.split("\n").some(l => l.includes("express.json(") && !l.slice(0, l.indexOf("express.json(")).includes("//"))));
