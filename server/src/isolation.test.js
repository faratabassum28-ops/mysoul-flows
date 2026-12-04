// Proves one company can never read or change another company's data (PRD 13.4).
// Uses an in-memory MongoDB, so nothing to set up:  npm i  &&  npm run test:isolation
import test, { before, after } from "node:test"; import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
let mongo, server, base; const A = {}, B = {};
before(async () => {
  mongo = await MongoMemoryServer.create(); Object.assign(process.env, { MONGO_URL: mongo.getUri(), NO_WORKER: "1", PORT: "0", SECRET: "test-secret" });
  ({ server } = await import("./index.js")); if (!server.listening) await new Promise(r => server.once("listening", r)); base = `http://127.0.0.1:${server.address().port}/api/v1`;
});
after(async () => { server?.close(); await (await import("mongoose")).default.disconnect(); await mongo?.stop(); });
const call = async (path, body, tok) => { const r = await fetch(base + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
const setup = async (who, org, name) => { const r = await call("/auth/setup", { org, name, email: `${name.toLowerCase()}@test.com`, password: "password123" }); assert.equal(r.status, 200); who.tok = r.body.token; who.slug = r.body.slug; who.name = name;
  who.me = (await call("/auth/me", null, who.tok)).body; const f = await call("/flows", { name: "Orders", code: "OR", steps: [{ name: "Pack", doer: name, tatValue: 2, tatUnit: "hours" }] }, who.tok); assert.equal(f.status, 200); who.flow = f.body;
  const it = await call(`/flows/${who.flow._id}/items`, { title: `${org} order` }, who.tok); assert.equal(it.status, 200); who.item = it.body; who.task = (await call("/tasks", null, who.tok)).body[0]; };
test("two companies can be set up, each with the same flow code and its own IDs", async () => {
  await setup(A, "Alpha Co", "Alice"); await setup(B, "Beta Co", "Bob");
  assert.equal(A.item.code, "OR-00001"); assert.equal(B.item.code, "OR-00001"); assert.notEqual(A.item._id, B.item._id); });
test("nobody can use the app without signing in", async () => { assert.equal((await call("/flows")).status, 401); assert.equal((await call("/flows", null, "junk")).status, 401); });
test("Beta cannot see Alpha's flows, items, tasks or people", async () => {
  assert.deepEqual((await call("/flows", null, B.tok)).body.map(f => f.name), ["Orders"]); assert.notEqual((await call("/flows", null, B.tok)).body[0]._id, A.flow._id);
  assert.equal((await call(`/items/${A.item._id}`, null, B.tok)).body, null);
  assert.equal((await call("/search?q=OR-00001", null, B.tok)).body.title, "Beta Co order");
  assert.deepEqual((await call("/tasks", null, B.tok)).body.map(t => t.itemTitle), ["Beta Co order"]);
  assert.deepEqual((await call("/members", null, B.tok)).body.map(m => m.email), ["bob@test.com"]);
  assert.equal((await call(`/board/${A.flow._id}`, null, B.tok)).body.length, 0); });
test("Beta cannot change anything of Alpha's", async () => {
  const steps = [{ name: "X", doer: "Bob", tatValue: 1, tatUnit: "hours" }];
  assert.equal((await call(`/flows/${A.flow._id}/items`, { title: "sneaky" }, B.tok)).status, 400);
  assert.equal((await call(`/flows/${A.flow._id}/edit`, { name: "Hacked", steps }, B.tok)).status, 400);
  assert.equal((await call(`/tasks/${A.task._id}/done`, { answers: {} }, B.tok)).status, 400);
  assert.equal((await call(`/tasks/${A.task._id}/reassign`, { to: "Bob", reason: "x" }, B.tok)).status, 400);
  const a2 = await call(`/flows/${A.flow._id}/items`, { title: "Alpha second order" }, A.tok); assert.equal(a2.status, 200); // a code only Alpha has (both companies own OR-00001)
  assert.equal((await call(`/items/${a2.body.code}/delete`, {}, B.tok)).status, 400);
  assert.equal((await call(`/members/${A.me._id}/password`, { password: "hacked12345" }, B.tok)).status, 400); });
test("Beta's numbers and exports never include Alpha's", async () => {
  const s = (await call("/stats?range=custom&from=2020-01-01&to=2100-01-01", null, B.tok)).body; assert.equal(s.totals.planned, 1);
  const csv = await (await fetch(base + "/export/tasks.csv?range=custom&from=2020-01-01&to=2100-01-01", { headers: { Authorization: "Bearer " + B.tok } })).text(); assert.ok(csv.includes("Beta Co order")); assert.ok(!csv.includes("Alpha Co order")); });
test("Beta cannot open Alpha's files, and a webhook needs the right company and secret", async () => {
  const f = await call("/files", { name: "p.png", type: "image/png", data: "data:image/png;base64,iVBORw0KGgo=" }, A.tok); assert.equal(f.status, 200);
  assert.equal((await call(`/files/${f.body.id}/link`, null, B.tok)).status, 400); assert.equal((await call(`/files/${f.body.id}/link`, null, A.tok)).status, 200);
  assert.equal((await call(`/hook/${B.slug}/OR?s=wrong`, { order_id: "1" })).status, 401);
  assert.equal((await call(`/hook/${B.slug}/NOPE?s=x`, { order_id: "1" })).status, 401); });
test("Alpha's data is untouched after all of that", async () => {
  assert.equal((await call("/search?q=OR-00001", null, A.tok)).body.title, "Alpha Co order"); assert.equal((await call("/tasks", null, A.tok)).body[0].status, "open");
  assert.equal((await call("/flows", null, A.tok)).body[0].name, "Orders"); });

