import express from "express"; import cors from "cors"; import mongoose from "mongoose";
import crypto from "node:crypto"; import fs from "node:fs"; import path from "node:path"; import { Flow, Item, TaskM, Counter, Org, Member, Note, Inbox, FileM, Audit, DailyScore } from "./models.js"; import { planStep, DEFAULT_SCHEDULE, workingMinutesBetween } from "./tat.js"; import { scoreOf } from "./score.js"; import { calc } from "./calc.js"; import { newCode, makeOtp, checkOtp } from "./otp.js"; import { TEMPLATES } from "./templates.js"; import { resolveSetting, resolveGroup } from "./settings.js";
const app = express(); app.set("trust proxy", 1); app.use(cors(), express.json({ limit: "15mb" })); const UP = process.env.UPLOAD_DIR || "uploads"; // trust proxy: so rate limits see the real visitor behind the HTTPS proxy
const SECRET = process.env.SECRET || "change-me-in-production";
const sign = p => crypto.createHmac("sha256", SECRET).update(p).digest("base64url");
const token = u => { const p = Buffer.from(JSON.stringify({ id: u._id, exp: Date.now() + 12 * 36e5 })).toString("base64url"); return p + "." + sign(p); };
const hash = (pw, salt = crypto.randomBytes(8).toString("hex")) => salt + ":" + crypto.scryptSync(pw, salt, 32).toString("hex");
const PERMS = ["editItems", "createFlows", "viewDashboards", "seeScores", "reassign", "manageSettings"], ALL = Object.fromEntries(PERMS.map(p => [p, true]));
const pub = u => ({ _id: u._id, name: u.name, email: u.email, role: u.role, permissions: u.role === "superadmin" ? ALL : u.permissions, status: u.status, mustChange: !!u.mustChange, twoStep: !!u.twoStep });
const A = async (q, r, n) => { try { const [p, s] = (q.headers.authorization || "").slice(7).split("."); if (!p || sign(p) !== s) throw 0; const d = JSON.parse(Buffer.from(p, "base64url"));
  if (d.exp < Date.now()) throw 0; const u = await Member.findById(d.id); if (!u || u.status !== "active") throw 0; q.user = u; q.org = u.org; n(); } catch { r.status(401).json({ error: "Sign in again" }); } };
const hits = new Map(), limit = (n, ms) => (q, r, nx) => { const k = q.ip + q.path, now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < ms); // simple rate limit
  if (a.length >= n) return r.status(429).json({ error: "Too many tries. Wait a minute." }); a.push(now); hits.set(k, a); nx(); };
const need = p => (q, r, n) => q.user.permissions[p] || q.user.role === "superadmin" ? n() : r.status(403).json({ error: "You don't have access to this" });
let Sentry = null; if (process.env.SENTRY_DSN) try { Sentry = await import("@sentry/node"); Sentry.init({ dsn: process.env.SENTRY_DSN }); } catch { console.warn("SENTRY_DSN is set but @sentry/node is not installed"); }
const report = e => { console.error(e); Sentry?.captureException(e); }; process.on("unhandledRejection", report); process.on("uncaughtException", report);
const wrap = f => (q, r) => f(q, r).catch(e => { if (e.constructor !== Error && !/of (null|undefined)/.test(e.message)) report(e); r.status(400).json({ error: e.message }); }); // bugs are reported; "not found" and plain messages are not
const pad = (n, w = 5) => String(n).padStart(w, "0");
const next = async id => (await Counter.findByIdAndUpdate(id, { $inc: { n: 1 } }, { upsert: true, new: true })).n; // atomic IDs

async function openTask(item, flow, stepNo, startMs, plan = {}) {
  const st = stepsFor(item, flow).find(s => s.no === stepNo); if (!st) return null;
  const sched = await resolveSchedule(flow), eff = await effective(flow, st); if (!eff.doer || eff.tatValue == null) throw new Error("This task needs a person and a time to finish");
  const df = eff.tatUnit === "date" ? dateOf(item, { tatField: eff.tatField }) : null, tat = eff.tatUnit === "date" && !df ? { unit: "days", value: 1 } : { unit: eff.tatUnit, value: eff.tatValue, time: eff.tatTime };
  const plannedAt = plan.due ? planStep({ start: +new Date(plan.due), tat: { unit: "minutes", value: 0 }, schedule: sched })
    : planStep({ start: startMs, tat, schedule: sched, dateField: df });
  const prior = await TaskM.countDocuments({ item: item._id, stepNo }); // jump back = run 2, 3...
  const t = await TaskM.create({ org: item.org, code: `${item.code}-S${stepNo}${prior ? `-R${prior + 1}` : ""}`, item: item._id, flow: flow._id, stepNo, stepName: st.name, itemTitle: item.title,
    doer: plan.doer || eff.doer, plannedAt, remindAt: eff.notify.reminder && eff.reminderMinutes > 0 ? new Date(+plannedAt - eff.reminderMinutes * 6e4) : undefined, notes: plan.notes, checklist: [], step: st.toObject(), resolved: { schedule: sched, tat: { value: eff.tatValue, unit: eff.tatUnit }, doer: eff.doer, startFrom: eff.startFrom, notify: eff.notify } });
  if (eff.notify.assigned) await notify(item.org, t.doer, t.code, "assigned", `New task: ${t.stepName} (${item.title}). ${dueTxt(t.plannedAt)}`); emit(item.org, "task.assigned", taskInfo(t)); return t;
}
async function addEvent(item, type, who, note) { const n = item.nextEvent++; item.history.push({ code: `${item.code}-E${pad(n, 3)}`, type, who, note }); await item.save(); }
async function createItem(flow, data, source = "manual", startedBy) { // trigger -> item -> step 1
  if (source === "webhook" && flow.fieldMap?.length) { // match the sender's names to our details; a missing one is logged as a trigger error
    const m = {}; for (const { from, to } of flow.fieldMap) { const v = from.split(".").reduce((o, k) => o?.[k], data); if (v === undefined || v === "") throw new Error(`The incoming data has no "${from}"`); m[to] = v; } data = { ...m, __key: data.__key }; }
  const uniqueKey = data.__key ? String(data.__key) : undefined; delete data.__key;
  if (uniqueKey && await Item.findOne({ flow: flow._id, uniqueKey })) return { duplicate: true };
  const n = await next(flow.org + ":" + flow.code), title = (flow.titleFormat ? flow.titleFormat.replace(/\{([^}]+)\}/g, (_, k) => data[k] ?? "").trim() : "") || data.title || Object.values(data).filter(Boolean).slice(0, 2).join(" - ") || `${flow.itemName} ${n}`;
  const item = await Item.create({ org: flow.org, code: `${flow.code}-${pad(n)}`, flow: flow._id, version: flow.version, title, data, uniqueKey, startedBy });
  await addEvent(item, "started", source, startedBy ? `Started by ${startedBy}` : `Started from ${source}`); emit(item.org, "entry.created", { code: item.code, title: item.title, flow: flow.code, data: item.data }); await openTask(item, flow, 1, Date.now()); return item;
}
app.get("/api/v1/flows", A, wrap(async (q, r) => { const o = await Org.findById(q.org);
  r.json((await Flow.find({ org: q.org }).sort("-createdAt")).map(f => ({ ...f.toObject(), webhookSecret: undefined, hook: q.user.permissions.createFlows ? `/api/v1/hook/${o.slug}/${f.code}?s=${f.webhookSecret}` : undefined }))); }));
app.post("/api/v1/flows", A, need("createFlows"), wrap(async (q, r) => {
  const b = q.body; if (!b.steps?.length || b.steps.length > 7) throw new Error("Add 1 to 7 steps");
  b.steps.forEach((s, i) => { s.no = i + 1; if (!s.doer && !b.defaults?.doer) throw new Error(`Add who does task ${i + 1}`); if (s.tatValue == null && b.defaults?.tatValue == null) throw new Error(`Add how long task ${i + 1} may take`); }); delete b.schedule;
  r.json(await Flow.create({ ...b, org: q.org }));
}));
app.post("/api/v1/flows/:id/items", A, wrap(async (q, r) => r.json(await createItem(await Flow.findOne({ _id: q.params.id, org: q.org }), q.body))));
app.post("/api/v1/hook/:org/:code", limit(120, 6e4), wrap(async (q, r) => { const o = await Org.findOne({ slug: q.params.org }); const f = await Flow.findOne({ org: o._id, code: q.params.code });
  if (!f || (q.query.s || q.headers["x-secret"]) !== f.webhookSecret) return r.status(401).json({ error: "Wrong secret" });
  await Inbox.create({ org: o._id, flow: f._id, raw: q.body }); r.json({ ok: true }); })); // answer fast; the worker does the rest
app.get("/api/v1/tasks", A, wrap(async (q, r) => { const ts = await TaskM.find({ org: q.org, doer: q.user.name, status: "open" }).sort("plannedAt"), its = await Item.find({ _id: { $in: ts.map(t => t.item) } }).select("data"), dm = Object.fromEntries(its.map(i => [String(i._id), i.data]));
  r.json(ts.map(t => ({ ...t.toObject(), data: dm[String(t.item)] || {} }))); }));
app.get("/api/v1/board/:id", A, wrap(async (q, r) => r.json(await TaskM.find({ org: q.org, flow: q.params.id, status: "open" }).sort("plannedAt"))));
app.get("/api/v1/search", A, wrap(async (q, r) => { const c = String(q.query.q).toUpperCase().split("-S")[0].split("-E")[0]; const it = await Item.findOne({ org: q.org, code: c }); if (!it) return r.json(null);
  r.json({ ...it.toObject(), started: (await Item.find({ org: q.org, startedBy: it.code }).select("code")).map(i => i.code), tasks: await TaskM.find({ item: it._id, $or: [{ status: "done" }, { prevStatus: "done" }] }).sort("actualAt").select("code stepName doer actualAt score answers") }); }));
app.get("/api/v1/items/:id", A, wrap(async (q, r) => r.json(await Item.findOne({ _id: q.params.id, org: q.org }))));
app.post("/api/v1/tasks/:id/done", A, wrap(async (q, r) => {
  const t = await TaskM.findOne({ _id: q.params.id, org: q.org }); if (t.status !== "open") throw new Error("Already done");
  if (t.doer !== q.user.name && !q.user.permissions.reassign) throw new Error("Only the person doing this task can finish it");
  const need = (t.step.checklist || []).filter(c => !(q.body.checklist || []).includes(c)); if (need.length) throw new Error(`Tick "${need[0]}"`);
  const ans = q.body.answers ||= {}; for (const f of t.step.fields || []) if (f.type === "calc") ans[f.label] = calc(f.formula, { ...(await Item.findById(t.item)).data, ...ans }); // the server always does the sums
  const bad = (t.step.fields || []).find(f => ["number", "amount"].includes(f.type) && q.body.answers?.[f.label] && isNaN(+q.body.answers[f.label])); if (bad) throw new Error(`${bad.label} must be a number`);
  const miss = (t.step.fields || []).find(f => f.required && !q.body.answers?.[f.label]); if (miss) throw new Error(`Add ${miss.label}`);
  const plan = t.step.planNext ? { ...(q.body.plan || {}) } : {}, nowMs = Date.now(); // doer may plan the NEXT task only
  if (plan.due && (+new Date(plan.due) < nowMs + 36e5 || +new Date(plan.due) > nowMs + 30 * 864e5)) throw new Error("Pick a due time between 1 hour and 30 days from now");
  if (plan.doer && !await Member.findOne({ org: q.org, name: plan.doer, status: "active" })) throw new Error("No active person with that name");
  if (!plan.due) delete plan.due; if (!plan.doer) delete plan.doer;
  const now = new Date(); t.actualAt = now; t.status = "done"; t.score = scoreOf(+t.plannedAt, +now); // scoring rule 1
  t.delayMinutes = workingMinutesBetween(+t.plannedAt, +now, t.resolved?.schedule || DEFAULT_SCHEDULE); t.answers = q.body.answers; t.checklist = q.body.checklist || []; await t.save(); await touch(t); emit(t.org, "task.done", { ...taskInfo(t), onTime: !!t.score, doneAt: t.actualAt });
  const item = await Item.findById(t.item), flow = await Flow.findById(t.flow);
  for (const f of t.step.fields || []) if (f.save && t.answers?.[f.label]) item.data = { ...item.data, [f.label]: t.answers[f.label] }; item.markModified("data"); // "save to item"
  await addEvent(item, "done", t.doer, `${t.stepName}: ${t.score ? "on time" : "late"}`);
  const ev = (a, op, v) => ({ equals: a == v, not_equals: a != v, contains: String(a ?? "").includes(v), greater: +a > +v, less: +a < +v, empty: !a, not_empty: !!a })[op];
  const rule = (t.step.jumps || []).find(j => ev(t.answers?.[j.field], j.op, j.value)); // first match wins
  const go = rule ? (rule.goto === "end" ? "end" : +rule.goto || t.stepNo + 1) : t.stepNo + 1;
  if (rule?.startFlow) { const f2 = await Flow.findOne({ org: q.org, code: rule.startFlow }); if (f2) { const n = await createItem(f2, { title: item.title, from: item.code }, "flow", item.code); await addEvent(item, "started", t.doer, `Started ${n.code}`); } }
  const target = stepsFor(item, flow).find(s => s.no === go);
  if (go !== "end" && go > t.stepNo) for (let n = t.stepNo + 1; n < go; n++) { const sk = stepsFor(item, flow).find(s => s.no === n); if (sk) { await TaskM.create({ org: item.org, code: `${item.code}-S${n}`, item: item._id, flow: flow._id, stepNo: n, stepName: sk.name, itemTitle: item.title, doer: sk.doer, status: "skipped" }); await addEvent(item, "skipped", t.doer, `Skipped ${sk.name}`); } }
  if (target) await openTask(item, flow, go, await startFor(flow, target, t, item, now), plan);
  else { item.status = "completed"; await item.save(); await addEvent(item, "completed", t.doer, "All done"); emit(item.org, "entry.completed", { code: item.code, title: item.title });
    if (flow.onEndFlow && !rule?.startFlow) { const f2 = await Flow.findOne({ org: q.org, code: flow.onEndFlow }); if (f2) await createItem(f2, { title: item.title, from: item.code }, "flow", item.code); } }
  r.json(t);
}));
app.get("/api/v1/dashboard", A, need("viewDashboards"), wrap(async (q, r) => { // rules 3,6,7: combined = on-time / due, never an average of %
  const now = new Date(), from = new Date(q.query.from || 0);
  const tasks = await TaskM.find({ org: q.org, flow: { $nin: await offFlows(q.org) }, ...(q.user.permissions.seeScores ? {} : { doer: q.user.name }), plannedAt: { $gte: from, $lte: now }, status: { $ne: "skipped" } }), by = {};
  for (const t of tasks) { const m = (by[t.doer] ||= { member: t.doer, due: 0, onTime: 0, late: 0, overdue: 0, delay: 0 });
    m.due++; if (t.status === "open") m.overdue++; else if (t.score) m.onTime++; else { m.late++; m.delay += t.delayMinutes; } }
  const rows = Object.values(by).map(m => ({ ...m, pct: m.due ? Math.round(100 * m.onTime / m.due) : 0, avgDelay: m.late ? Math.round(m.delay / m.late) : 0 })).sort((a, b) => b.pct - a.pct);
  const due = rows.reduce((a, m) => a + m.due, 0), on = rows.reduce((a, m) => a + m.onTime, 0);
  r.json({ rows, due, onTime: on, overdue: rows.reduce((a, m) => a + m.overdue, 0), pct: due ? Math.round(100 * on / due) : 0 });
}));
const wrapA = (...h) => h;
app.post("/api/v1/auth/setup", limit(10, 6e4), wrap(async (q, r) => { const { org, name, email, password } = q.body; if (!org || !name || !email || (password || "").length < 8) throw new Error("Fill every field. Password needs 8+ characters");
  const slug = org.toLowerCase().replace(/[^a-z0-9]+/g, "-"); if (await Org.findOne({ slug })) throw new Error("That company name is taken");
  const o = await Org.create({ name: org, slug }); const u = await Member.create({ org: o._id, name, email: email.toLowerCase(), pass: hash(password), role: "superadmin", permissions: ALL }); r.json({ token: token(u), user: pub(u), slug }); }));
app.post("/api/v1/auth/login", limit(10, 6e4), wrap(async (q, r) => { const u = await Member.findOne({ email: String(q.body.email).toLowerCase() }); const [s, h] = (u?.pass || ":").split(":");
  if (!u || u.status !== "active" || hash(q.body.password || "", s) !== u.pass) throw new Error("Wrong email or password");
  if (u.twoStep) { // optional: a WhatsApp code on top of the password
    if (!q.body.code) { const c = newCode(); u.otp = makeOtp(c, SECRET); await u.save(); try { await wa(u.whatsapp, `Your MySoul Flows sign-in code is ${c}. It works for 10 minutes.`); } catch { throw new Error("Could not send the code. Ask your admin for help."); } return r.json({ needCode: true }); }
    const c = checkOtp(u.otp, q.body.code, SECRET); if (!c.ok) { if (c.tries) { u.otp = { ...u.otp, tries: c.tries }; await u.save(); } throw new Error(c.why); } u.otp = undefined; await u.save(); }
  r.json({ token: token(u), user: pub(u) }); }));
app.get("/api/v1/auth/config", (q, r) => r.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || "" }));
app.post("/api/v1/auth/google", limit(20, 6e4), wrap(async (q, r) => { if (!process.env.GOOGLE_CLIENT_ID) throw new Error("Google sign-in is not set up");
  const g = await (await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(q.body.credential))).json(); // Google checks the signature; we check it is for our app
  if (g.aud !== process.env.GOOGLE_CLIENT_ID || g.email_verified !== "true") throw new Error("Google sign-in failed. Try again");
  const u = await Member.findOne({ email: String(g.email).toLowerCase(), status: "active" }); if (!u) throw new Error("No account with that email. Ask your admin to add you."); r.json({ token: token(u), user: pub(u) }); }));
app.post("/api/v1/auth/password", A, limit(10, 6e4), wrap(async (q, r) => { const [s] = q.user.pass.split(":"); if (hash(q.body.old || "", s) !== q.user.pass) throw new Error("Current password is wrong");
  if ((q.body.next || "").length < 8) throw new Error("New password needs 8 or more characters"); q.user.pass = hash(q.body.next); q.user.mustChange = false; await q.user.save(); r.json(pub(q.user)); }));
app.post("/api/v1/members/:id/password", A, need("manageSettings"), wrap(async (q, r) => { const m = await Member.findOne({ _id: q.params.id, org: q.org }); if ((q.body.password || "").length < 8) throw new Error("Password needs 8 or more characters");
  if (m.role === "superadmin" && String(m._id) !== String(q.user._id)) throw new Error("Only the owner can change the owner's password"); m.pass = hash(q.body.password); m.mustChange = true; await m.save(); await audit(q, `Password reset for ${m.name}`, {}, {}); r.json({ ok: true }); }));
app.post("/api/v1/auth/two-step", A, wrap(async (q, r) => { if (q.body.on && !q.user.whatsapp) throw new Error("There is no WhatsApp number on your account. Ask an admin to add it."); q.user.twoStep = !!q.body.on; await q.user.save(); r.json(pub(q.user)); }));
app.post("/api/v1/members/:id/two-step-off", A, need("manageSettings"), wrap(async (q, r) => { const m = await Member.findOne({ _id: q.params.id, org: q.org }); if (!m) throw new Error("Person not found"); // lets an admin rescue someone locked out
  m.twoStep = false; m.otp = undefined; await m.save(); await audit(q, `Two-step sign-in turned off for ${m.name}`, {}, {}); r.json(pub(m)); }));
app.get("/api/v1/auth/me", A, (q, r) => r.json(pub(q.user)));
app.get("/api/v1/people", A, wrap(async (q, r) => r.json((await Member.find({ org: q.org, status: "active" })).map(m => m.name))));
app.get("/api/v1/members", A, need("manageSettings"), wrap(async (q, r) => r.json((await Member.find({ org: q.org })).map(pub))));
app.post("/api/v1/members", A, need("manageSettings"), wrap(async (q, r) => { const b = q.body; if (!b.name || !b.email || (b.password || "").length < 8) throw new Error("Add name, email and a password of 8+ characters");
  const role = b.role === "admin" ? "admin" : "member"; r.json(pub(await Member.create({ org: q.org, name: b.name, email: b.email.toLowerCase(), pass: hash(b.password), mustChange: true, whatsapp: b.whatsapp, department: b.department, role, permissions: b.permissions || {} }))); }));
app.post("/api/v1/members/:id", A, need("manageSettings"), wrap(async (q, r) => { const m = await Member.findOne({ _id: q.params.id, org: q.org }); if (m.role === "superadmin") throw new Error("The owner always has full access"); const was = { permissions: m.permissions, status: m.status };
  if (q.body.permissions) m.permissions = Object.fromEntries(PERMS.map(p => [p, !!q.body.permissions[p]])); if (q.body.status) m.status = q.body.status; m.markModified("permissions"); await audit(q, `Access changed for ${m.name}`, was, { permissions: m.permissions, status: m.status }); await m.save(); r.json(pub(m)); }));
app.post("/api/v1/tasks/:id/reassign", A, need("reassign"), wrap(async (q, r) => { const t = await TaskM.findOne({ _id: q.params.id, org: q.org, status: "open" }); if (!t) throw new Error("That task is not open");
  if (!await Member.findOne({ org: q.org, name: q.body.to, status: "active" })) throw new Error("No active person with that name");
  const old = t.doer; t.doer = q.body.to; await t.save(); await touch(t); if (+t.plannedAt < bounds({ range: "today" })[0]) await rebuild(t.org, istDay(+t.plannedAt), old, t.flow); await addEvent(await Item.findById(t.item), "reassigned", q.user.name, `${old} to ${t.doer}. Reason: ${q.body.reason || "none"}. Due time unchanged`); r.json(t); }));
app.post("/api/v1/tasks/:id/undo", A, wrap(async (q, r) => { const t = await TaskM.findOne({ _id: q.params.id, org: q.org, status: "done" }); if (!t) throw new Error("Nothing to undo");
  const ok = (t.doer === q.user.name && Date.now() - t.actualAt < 10 * 60000) || q.user.role !== "member"; if (!ok) throw new Error("Undo time is over. Ask an admin");
  const later = { item: t.item, createdAt: { $gt: t.createdAt } }; if (await TaskM.exists({ ...later, status: "done" })) throw new Error("The next task is already done");
  await TaskM.deleteMany({ ...later, status: { $in: ["open", "skipped"] } }); t.set({ status: "open", score: null, actualAt: null, delayMinutes: null }); await t.save(); await touch(t);
  const item = await Item.findById(t.item); item.status = "open"; await addEvent(item, "undo", q.user.name, `Undid ${t.stepName}`); r.json(t); }));
app.get("/api/v1/notifications", A, wrap(async (q, r) => r.json(await Note.find({ org: q.org, member: q.user.name }).sort("-createdAt").limit(40))));
app.post("/api/v1/notifications/read", A, wrap(async (q, r) => { await Note.updateMany({ org: q.org, member: q.user.name, read: false }, { read: true }); r.json({ ok: true }); }));
app.get("/api/v1/trigger-errors", A, need("createFlows"), wrap(async (q, r) => r.json(await Inbox.find({ org: q.org, status: "failed" }).sort("-createdAt").limit(50))));
app.post("/api/v1/trigger-errors/:id/retry", A, need("createFlows"), wrap(async (q, r) => { await Inbox.updateOne({ _id: q.params.id, org: q.org }, { status: "queued", attempts: 0 }); r.json({ ok: true }); }));

const offFlows = async org => (await Flow.find({ org, countsInScores: false }).select("_id")).map(f => f._id); // test flows stay out of scores
function dateOf(item, st) { const v = String(item.data?.[st.tatField] || ""), tm = /T\d|\d:\d/.test(v), ms = Date.parse(tm && !/[Z+]/.test(v.slice(10)) ? v + "+05:30" : v); return isNaN(ms) ? null : { ms, hasTime: tm }; }
const audit = (q, what, old, next) => Audit.create({ org: q.org, who: q.user.name, what, old, next }); // who changed what, old and new
app.get("/api/v1/audit", A, need("manageSettings"), wrap(async (q, r) => r.json(await Audit.find({ org: q.org }).sort("-createdAt").limit(100))));
const itemOf = (q) => Item.findOne({ org: q.org, code: q.params.code });
app.post("/api/v1/items/:code/data", A, need("editItems"), wrap(async (q, r) => { const it = await itemOf(q), { field, value } = q.body, old = it.data?.[field];
  it.data = { ...it.data, [field]: value }; it.markModified("data"); await addEvent(it, "edited", q.user.name, `${field}: "${old ?? ""}" to "${value}"`); r.json(it); }));
app.post("/api/v1/items/:code/delete", A, need("editItems"), wrap(async (q, r) => { const it = await itemOf(q); if (it.status === "deleted") throw new Error("Already deleted"); // soft delete: tasks leave every list and score, kept for restore
  await TaskM.updateMany({ item: it._id }, [{ $set: { prevStatus: "$status", status: "skipped" } }]); it.prevStatus = it.status; it.status = "deleted"; it.deletedAt = new Date(); await addEvent(it, "deleted", q.user.name, "Item deleted"); r.json(it); }));
app.post("/api/v1/items/:code/restore", A, need("editItems"), wrap(async (q, r) => { const it = await itemOf(q); if (it.status !== "deleted") throw new Error("This item is not deleted");
  if (Date.now() - it.deletedAt > 30 * 864e5) throw new Error("It has been more than 30 days, so it cannot be restored");
  await TaskM.updateMany({ item: it._id, prevStatus: { $exists: true } }, [{ $set: { status: "$prevStatus" } }, { $unset: "prevStatus" }]); it.status = it.prevStatus || "open"; await addEvent(it, "restored", q.user.name, "Item restored"); r.json(it); }));
// ---- every setting is read through resolveSetting (step -> flow -> company) ----
async function effective(flow, st) { const o = await Org.findById(flow.org), lv = { step: st, flow: flow.defaults, org: o.defaults }, R = k => resolveSetting(k, lv), tl = resolveGroup(["tatValue", "tatUnit", "tatTime", "tatField"], lv);
  return { doer: R("doer"), startFrom: R("startFrom") || "actual", reminderMinutes: R("reminderMinutes") ?? 60, tatValue: tl.tatValue, tatUnit: tl.tatUnit || "hours", tatTime: tl.tatTime, tatField: tl.tatField,
    notify: { assigned: true, reminder: true, overdue: true, ...(o.defaults?.notify || {}), ...(flow.defaults?.notify || {}) } }; }
async function startFor(flow, st, prev, item, now) { const sf = (await effective(flow, st)).startFrom; return sf === "planned" ? +prev.plannedAt : sf === "trigger" ? +item.createdAt : +now; }
app.get("/api/v1/export/tasks.csv", A, need("viewDashboards"), wrap(async (q, r) => { const [f] = await taskFilter(q), nm = Object.fromEntries((await Flow.find({ org: q.org })).map(x => [String(x._id), x.name])), ts = await TaskM.find(f).sort("plannedAt").limit(50000);
  const t = ms => ms ? new Date(+ms + IST).toISOString().replace("T", " ").slice(0, 16) : "", c = v => `"${String(v ?? "").replace(/"/g, '""')}"`; // times in IST, for comparing with the old sheet
  const rows = [["Task ID", "Flow", "Task", "Item", "Person", "Due (IST)", "Done at (IST)", "On time", "Working minutes late", "Status"], ...ts.map(x => [x.code, nm[String(x.flow)], x.stepName, x.itemTitle, x.doer, t(x.plannedAt), t(x.actualAt), x.status === "done" ? (x.score ? "Yes" : "No") : "", x.delayMinutes ?? "", x.status])];
  r.setHeader("Content-Type", "text/csv"); r.setHeader("Content-Disposition", "attachment; filename=tasks.csv"); r.send("\ufeff" + rows.map(a => a.map(c).join(",")).join("\n")); }));
async function wa(to, text) { if (!to || !process.env.WHATSAPP_URL) throw new Error("WhatsApp is not set up"); const x = await fetch(process.env.WHATSAPP_URL, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.WHATSAPP_KEY }, body: JSON.stringify({ to, text }) }); if (!x.ok) throw new Error("send failed"); }
// ---- everything the company has, as CSV files (people own their data) ----
app.get("/api/v1/export/all/:what", A, need("manageSettings"), wrap(async (q, r) => { const org = q.org, w = q.params.what, fl = Object.fromEntries((await Flow.find({ org })).map(x => [String(x._id), x.name]));
  const t = ms => ms ? new Date(+ms + IST).toISOString().replace("T", " ").slice(0, 16) : "", v = x => x && typeof x === "object" ? (x.name || JSON.stringify(x)) : x; let rows;
  if (w === "items") { const its = await Item.find({ org }).sort("createdAt"), keys = [...new Set(its.flatMap(i => Object.keys(i.data || {})))];
    rows = [["Item ID", "Name", "Flow", "Status", "Started (IST)", "Started by", ...keys], ...its.map(i => [i.code, i.title, fl[String(i.flow)], i.status, t(i.createdAt), i.startedBy, ...keys.map(k => v(i.data?.[k]))])]; }
  else if (w === "tasks") rows = [["Task ID", "Flow", "Task", "Item", "Person", "Due (IST)", "Done at (IST)", "On time", "Working minutes late", "Status", "Answers"], ...(await TaskM.find({ org }).sort("plannedAt")).map(x => [x.code, fl[String(x.flow)], x.stepName, x.itemTitle, x.doer, t(x.plannedAt), t(x.actualAt), x.status === "done" ? (x.score ? "Yes" : "No") : "", x.delayMinutes ?? "", x.status, JSON.stringify(x.answers || {})])];
  else if (w === "history") rows = [["Event ID", "Item ID", "What", "Who", "Note", "When (IST)"], ...(await Item.find({ org }).sort("createdAt")).flatMap(i => i.history.map(h => [h.code, i.code, h.type, h.who, h.note, t(h.at)]))];
  else if (w === "people") rows = [["Name", "Email", "Role", "Department", "WhatsApp", "Status"], ...(await Member.find({ org })).map(m => [m.name, m.email, m.role, m.department, m.whatsapp, m.status])];
  else throw new Error("Unknown export");
  await audit(q, `Exported ${w}`, {}, {}); r.setHeader("Content-Type", "text/csv"); r.setHeader("Content-Disposition", `attachment; filename=${w}.csv`);
  r.send("\ufeff" + rows.map(a => a.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")); }));
// ---- copy a flow, or start from a ready-made template ----
const okCode = c => { c = String(c || "").toUpperCase(); if (!/^[A-Z]{2,4}$/.test(c)) throw new Error("Short code needs 2 to 4 letters"); return c; };
const saveFlow = async doc => { try { return await Flow.create(doc); } catch (e) { throw new Error(e.code === 11000 ? "That name or short code is already used by another flow" : e.message); } };
app.get("/api/v1/templates", A, need("createFlows"), wrap(async (q, r) => r.json(TEMPLATES.map(t => ({ id: t.id, name: t.name, description: t.description, tasks: t.steps.length })))));
app.post("/api/v1/flows/from-template", A, need("createFlows"), wrap(async (q, r) => { const t = TEMPLATES.find(x => x.id === q.body.id); if (!t) throw new Error("Pick a template"); if (!q.body.name?.trim()) throw new Error("Give your flow a name");
  const { id, description, ...rest } = t; const f = await saveFlow({ ...JSON.parse(JSON.stringify(rest)), name: q.body.name.trim(), code: okCode(q.body.code), org: q.org }); await audit(q, `Flow ${f.code} created from template ${t.name}`, {}, {}); r.json(f); }));
app.post("/api/v1/flows/:id/duplicate", A, need("createFlows"), wrap(async (q, r) => { const o = await Flow.findOne({ _id: q.params.id, org: q.org }).lean(); if (!o) throw new Error("Flow not found"); if (!q.body.name?.trim()) throw new Error("Give the copy a name");
  const { _id, createdAt, updatedAt, __v, versions, webhookSecret, version, ...rest } = o; const f = await saveFlow({ ...rest, name: q.body.name.trim(), code: okCode(q.body.code), status: "live" }); await audit(q, `Flow ${f.code} copied from ${o.code}`, {}, {}); r.json(f); }));
// ---- tell other apps (Zapier, Pabbly, Make) when things happen; each call is signed with the company secret ----
function taskInfo(t) { return { code: t.code, task: t.stepName, item: t.itemTitle, person: t.doer, due: t.plannedAt }; }
async function emit(org, event, data) { try { const o = await Org.findById(org);
  for (const h of o?.hooks || []) { if (h.events?.length && !h.events.includes(event)) continue; const body = JSON.stringify({ event, at: new Date(), data });
    fetch(h.url, { method: "POST", headers: { "Content-Type": "application/json", "X-FMS-Signature": "sha256=" + crypto.createHmac("sha256", o.hookSecret || "").update(body).digest("hex") }, body, signal: AbortSignal.timeout(5000) }).catch(e => console.warn("outgoing webhook failed", h.url, e.message)); }
  } catch (e) { console.warn("emit failed", e.message); } }
// ---- files: private, opened through short-lived signed links ----
app.post("/api/v1/files", A, wrap(async (q, r) => { const { name, type, data } = q.body, buf = Buffer.from(String(data).split(",").pop(), "base64");
  if (buf.length > 10 * 1048576) throw new Error("File is too big. Max 10 MB");
  if (!(type?.startsWith("image/") || type?.startsWith("application/vnd.") || ["application/pdf", "text/csv", "application/msword"].includes(type))) throw new Error("This file type is not allowed");
  const f = await FileM.create({ org: q.org, name: String(name).slice(0, 120), type, size: buf.length, by: q.user.name }); fs.mkdirSync(path.join(UP, String(q.org)), { recursive: true });
  fs.writeFileSync(path.join(UP, String(q.org), String(f._id)), buf); r.json({ id: f._id, name: f.name, type }); }));
app.get("/api/v1/files/:id/link", A, wrap(async (q, r) => { const f = await FileM.findOne({ _id: q.params.id, org: q.org }); if (!f) throw new Error("File not found"); const exp = Date.now() + 5 * 6e4;
  r.json({ url: `/api/v1/files/${f._id}/get?exp=${exp}&sig=${sign(f._id + ":" + exp)}` }); }));
app.get("/api/v1/files/:id/get", wrap(async (q, r) => { const { exp, sig } = q.query; if (Date.now() > +exp || sign(q.params.id + ":" + exp) !== sig) return r.status(403).send("This link has expired. Open the file again from the app.");
  const f = await FileM.findById(q.params.id); r.setHeader("Content-Type", f.type); r.setHeader("Content-Disposition", `inline; filename="${f.name.replace(/"/g, "")}"`); r.send(fs.readFileSync(path.join(UP, String(f.org), String(f._id)))); }));
// ---- settings, versions, score ----
const stepsFor = (item, flow) => item.version === flow.version ? flow.steps : (flow.versions.find(v => v.no === item.version)?.steps || flow.steps); // running items keep their version
async function resolveSchedule(flow) { const o = await Org.findById(flow.org); // company defaults -> this flow
  return { ...DEFAULT_SCHEDULE, ...(o.schedule || {}), ...(flow.schedule || {}), holidays: [...(flow.useGlobalHolidays === false ? [] : (o.holidays || []).map(h => h.date)), ...(flow.extraHolidays || [])] }; }
app.get("/api/v1/settings", A, wrap(async (q, r) => { const o = await Org.findById(q.org); const { days, start, end } = { ...DEFAULT_SCHEDULE, ...(o.schedule || {}) };
  r.json({ ...(q.user.permissions.manageSettings || q.user.role === "superadmin" ? { hooks: o.hooks || [], hookSecret: o.hookSecret } : {}), defaults: o.defaults || {}, businesses: o.businesses || [], departments: o.departments || [], schedule: { days, start, end }, holidays: [...(o.holidays || [])].sort((a, b) => a.date.localeCompare(b.date)) }); }));
app.post("/api/v1/settings", A, need("manageSettings"), wrap(async (q, r) => { const o = await Org.findById(q.org), b = q.body, old = { schedule: o.schedule, holidays: (o.holidays || []).length, businesses: o.businesses, departments: o.departments };
  if (b.schedule) { if (!b.schedule.days?.length) throw new Error("Pick at least one working day"); if (b.schedule.start >= b.schedule.end) throw new Error("Closing time must be after opening time"); o.schedule = b.schedule; }
  if (b.hooks) { const bad = h => !/^https:\/\/[^/]+/.test(h.url) || /^https:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/i.test(h.url); if (b.hooks.some(bad)) throw new Error("Web addresses must start with https:// and be public");
    o.hooks = b.hooks.map(h => ({ url: h.url, events: h.events || [] })); o.hookSecret ||= crypto.randomBytes(16).toString("hex"); }
  if (b.defaults) o.defaults = b.defaults; if (b.businesses) o.businesses = b.businesses; if (b.departments) o.departments = b.departments;
  if (b.holidays) o.holidays = b.holidays.filter(h => /^\d{4}-\d{2}-\d{2}$/.test(h.date)); await audit(q, "Settings for all flows changed", old, { schedule: o.schedule, holidays: o.holidays.length, businesses: o.businesses, departments: o.departments }); await o.save(); r.json({ ok: true }); }));
app.post("/api/v1/flows/:id/edit", A, need("createFlows"), wrap(async (q, r) => { const f = await Flow.findOne({ _id: q.params.id, org: q.org }), b = q.body;
  if (!b.steps?.length || b.steps.length > 7) throw new Error("Add 1 to 7 tasks"); b.steps.forEach((s, i) => { s.no = i + 1; if (!s.doer && !b.defaults?.doer) throw new Error(`Add who does task ${i + 1}`); if (s.tatValue == null && b.defaults?.tatValue == null) throw new Error(`Add how long task ${i + 1} may take`); });
  f.versions.push({ no: f.version, steps: f.steps.map(s => s.toObject()) }); f.version++; f.steps = b.steps; f.name = b.name || f.name; f.itemName = b.itemName || f.itemName;
  f.onEndFlow = b.onEndFlow; f.defaults = b.defaults || {}; f.countsInScores = b.countsInScores !== false; f.dedupeField = b.dedupeField; f.fieldMap = b.fieldMap || []; f.titleFormat = b.titleFormat; f.business = b.business; f.parent = b.parent || undefined; f.useGlobalHolidays = b.useGlobalHolidays !== false; f.extraHolidays = b.extraHolidays || []; await audit(q, `Flow ${f.code} edited (now version ${f.version})`, { version: f.version - 1 }, { tasks: f.steps.length }); await f.save(); r.json(f); }));
app.get("/api/v1/myscore", A, wrap(async (q, r) => { const now = new Date(), l = new Date(+now + 330 * 6e4), t0 = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - 330 * 6e4;
  const ts = await TaskM.find({ org: q.org, flow: { $nin: await offFlows(q.org) }, doer: q.user.name, status: { $ne: "skipped" }, plannedAt: { $gte: new Date(t0 - 6 * 864e5), $lte: now } }), nm = Object.fromEntries((await Flow.find({ org: q.org })).map(f => [String(f._id), f.name]));
  const S = a => { const on = a.filter(t => t.status === "done" && t.score).length; return { due: a.length, onTime: on, pct: a.length ? Math.round(100 * on / a.length) : null }; }, inR = (a, b) => ts.filter(t => +t.plannedAt >= a && +t.plannedAt < b), by = {};
  ts.forEach(t => (by[nm[String(t.flow)]] ||= []).push(t));
  r.json({ yesterday: S(inR(t0 - 864e5, t0)), today: S(inR(t0, +now + 1)), week: S(ts), flows: Object.entries(by).map(([n, a]) => ({ name: n, ...S(a) })) }); }));

// ---- dashboards (all numbers come from stored task fields, rules from PRD section 8) ----
const IST = 330 * 6e4, DAY = 864e5;
function bounds(b) { const l = new Date(Date.now() + IST), t0 = Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - IST;
  if (b.range === "custom" && b.from && b.to) return [Date.parse(b.from + "T00:00:00+05:30"), Date.parse(b.to + "T00:00:00+05:30") + DAY];
  return { yesterday: [t0 - DAY, t0], today: [t0, t0 + DAY], tomorrow: [t0 + DAY, t0 + 2 * DAY], week: [t0 - ((l.getUTCDay() + 6) % 7) * DAY, t0 + DAY] }[b.range] || [t0, t0 + DAY]; }
async function taskFilter(q) { const [a, b] = bounds(q.query), f = { org: q.org, status: { $ne: "skipped" }, plannedAt: { $gte: new Date(a), $lt: new Date(b) }, flow: { $nin: await offFlows(q.org) } };
  let ids = null; // which flows: one flow (+ its sub-flows), or every flow of a business
  if (q.query.flow) { ids = [q.query.flow]; if (q.query.splits === "1") ids.push(...(await Flow.find({ org: q.org, parent: q.query.flow }).distinct("_id")).map(String)); }
  else if (q.query.business) ids = (await Flow.find({ org: q.org, business: q.query.business }).distinct("_id")).map(String);
  if (ids) f.flow = q.query.flow ? { $in: ids } : { $in: ids, $nin: f.flow.$nin }; if (q.query.step) f.stepNo = +q.query.step; const who = q.user.permissions.seeScores ? q.query.member : q.user.name; if (who) f.doer = who; else if (q.query.department) f.doer = { $in: await Member.find({ org: q.org, department: q.query.department }).distinct("name") }; return [f, a, b]; }
app.get("/api/v1/stats", A, need("viewDashboards"), wrap(async (q, r) => { const [f, a, b] = await taskFilter(q), now = new Date();
  const day = ms => new Date(ms + IST).toISOString().slice(0, 10);
  let useDS = !q.query.flow && !q.query.step && b <= bounds({ range: "today" })[0], rows = []; // finished days come from the daily_scores table
  if (useDS) { const ds = { org: q.org, date: { $gte: day(a), $lt: day(b) } }; if (f.flow) ds.flow = f.flow; if (f.doer) ds.member = f.doer;
    rows = (await DailyScore.find(ds)).map(d => ({ doer: d.member, flow: d.flow, day: d.date, planned: d.due, due: d.due, onTime: d.onTime, late: d.late, overdue: d.overdue, upcoming: 0, delay: d.delay })); useDS = rows.length > 0; }
  if (!useDS) rows = (await TaskM.find(f).limit(20000)).map(t => { const dn = t.plannedAt <= now, done = t.status === "done"; return { doer: t.doer, flow: t.flow, day: day(+t.plannedAt), stepNo: t.stepNo, stepName: t.stepName,
    due: +dn, onTime: +(dn && done && !!t.score), late: +(dn && done && !t.score), overdue: +(dn && t.status === "open"), upcoming: +!dn, delay: dn && done && !t.score ? t.delayMinutes || 0 : 0 }; });
  const agg = key => { const m = {}; for (const t of rows) { const k = key(t), x = m[k] ||= { name: k, planned: 0, due: 0, onTime: 0, late: 0, overdue: 0, upcoming: 0, delay: 0 };
    x.planned += t.planned ?? 1; for (const c of ["due", "onTime", "late", "overdue", "upcoming", "delay"]) x[c] += t[c]; }
    return Object.values(m).map(x => ({ ...x, pct: x.due ? Math.round(100 * x.onTime / x.due) : null, avgDelay: x.late ? Math.round(x.delay / x.late) : 0 })); };
  const flows = await Flow.find({ org: q.org }), nm = Object.fromEntries(flows.map(x => [String(x._id), x.name])), byPct = (x, y) => (y.pct ?? -1) - (x.pct ?? -1);
  const out = { range: [a, b], totals: agg(() => "all")[0] || { planned: 0, due: 0, onTime: 0, late: 0, overdue: 0, upcoming: 0, pct: null, avgDelay: 0 }, // combined = on time / due, never an average of percentages
    members: agg(t => t.doer).sort(byPct), flows: agg(t => nm[String(t.flow)]).sort(byPct), steps: useDS ? [] : agg(t => `${t.stepNo}. ${t.stepName}`).sort((x, y) => x.name.localeCompare(y.name)),
    perDay: agg(t => t.day).sort((x, y) => x.name.localeCompare(y.name)) };
  if (q.user.permissions.seeScores) out.companyOverdue = await TaskM.countDocuments({ org: q.org, status: "open", plannedAt: { $lt: now } });
  if (!q.query.flow) out.health = await Promise.all(flows.map(async x => ({ name: x.name, started: await Item.countDocuments({ flow: x._id, createdAt: { $gte: new Date(a), $lt: new Date(b) } }),
    completed: await Item.countDocuments({ flow: x._id, status: "completed", updatedAt: { $gte: new Date(a), $lt: new Date(b) } }), overdue: await TaskM.countDocuments({ flow: x._id, status: "open", plannedAt: { $lt: now } }),
    pct: (out.flows.find(y => y.name === x.name) || {}).pct ?? null })));
  else { const open = await TaskM.find({ flow: q.query.flow, status: "open" }), step = Object.fromEntries(open.map(t => [String(t.item), t.stepName]));
    out.entries = (await Item.find({ flow: q.query.flow, status: "open" }).sort("createdAt").limit(100)).map(i => ({ code: i.code, title: i.title, step: step[String(i._id)] || "–", days: Math.floor((now - i.createdAt) / DAY) })); }
  r.json(out); }));
app.get("/api/v1/stats/list", A, need("viewDashboards"), wrap(async (q, r) => { const [f] = await taskFilter(q), now = new Date(), k = q.query.kind;
  const w = { due: { plannedAt: { ...f.plannedAt, $lte: now } }, onTime: { status: "done", score: 1 }, late: { status: "done", score: 0 }, overdue: { status: "open", plannedAt: { ...f.plannedAt, $lt: now } }, upcoming: { plannedAt: { ...f.plannedAt, $gt: now } } }[k] || {};
  r.json(await TaskM.find({ ...f, ...w, plannedAt: { ...f.plannedAt, ...(w.plannedAt || {}) } }).sort("plannedAt").limit(200).select("code stepName itemTitle doer plannedAt actualAt score status"));
}));

// ---- daily_scores: rebuilt every night and whenever a past task changes ----
function istDay(ms) { return new Date(ms + IST).toISOString().slice(0, 10); }
async function rebuild(org, d, member, flow) { const a = Date.parse(d + "T00:00:00+05:30"), f = { org, status: { $ne: "skipped" }, plannedAt: { $gte: new Date(a), $lt: new Date(a + DAY) } };
  if (member) f.doer = member; if (flow) f.flow = flow; const m = {}, now = new Date();
  for (const t of await TaskM.find(f)) { if (t.plannedAt > now) continue; const x = m[t.doer + "|" + t.flow] ||= { member: t.doer, flow: t.flow, due: 0, onTime: 0, late: 0, overdue: 0, delay: 0 }; x.due++;
    if (t.status === "open") x.overdue++; else if (t.score) x.onTime++; else { x.late++; x.delay += t.delayMinutes || 0; } }
  await DailyScore.deleteMany({ org, date: d, ...(member ? { member } : {}), ...(flow ? { flow } : {}) }); const rows = Object.values(m); if (rows.length) await DailyScore.insertMany(rows.map(x => ({ org, date: d, ...x }))); }
async function touch(t) { if (+t.plannedAt < bounds({ range: "today" })[0]) await rebuild(t.org, istDay(+t.plannedAt), t.doer, t.flow); }
async function backfill() { for (const o of await Org.find()) for (let i = 1; i <= 30; i++) await rebuild(o._id, istDay(Date.now() - i * DAY), null, null); }
async function nightly(now) { const l = new Date(+now + IST), hm = l.getUTCHours() * 60 + l.getUTCMinutes(); if (hm < 5 || hm > 60) return; const key = "nightly:" + l.toISOString().slice(0, 10);
  if (await Counter.findById(key)) return; await Counter.create({ _id: key }); for (const o of await Org.find()) for (let i = 1; i <= 3; i++) await rebuild(o._id, istDay(+now - i * DAY), null, null); }
// ---- background worker: runs every minute ----
function dueTxt(d) { return "Due " + new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }); }
async function notify(org, who, taskCode, event, text) { if (who) await Note.create({ org, member: who, taskCode, event, text }); }
async function admins(org) { return (await Member.find({ org, status: "active", "permissions.manageSettings": true })).map(m => m.name); }
async function send(n) { // WhatsApp via any provider that accepts {to,text}; the in-app alert always exists
  const m = await Member.findOne({ org: n.org, name: n.member }); n.attempts++;
  try { if (m?.whatsapp && process.env.WHATSAPP_URL) { const x = await fetch(process.env.WHATSAPP_URL, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.WHATSAPP_KEY }, body: JSON.stringify({ to: m.whatsapp, text: n.text }) }); if (!x.ok) throw new Error("send failed"); } n.status = "sent"; }
  catch { n.status = n.attempts >= 3 ? "failed" : "queued"; } await n.save();
}
async function daily(now) { const l = new Date(+now + 330 * 6e4), hm = l.getUTCHours() * 60 + l.getUTCMinutes(); if (l.getUTCDay() === 0 || hm < 570 || hm > 600) return; // 9:30 IST, Mon-Sat
  for (const m of await Member.find({ status: "active" })) { const id = `daily:${m._id}:${l.toISOString().slice(0, 10)}`; if (await Counter.findById(id)) continue; await Counter.create({ _id: id });
    const n = await TaskM.countDocuments({ org: m.org, doer: m.name, status: "open", plannedAt: { $lt: new Date(+now + 864e5) } });
    const yd = new Date(+l - 864e5).toISOString().slice(0, 10), sum = a => ({ due: a.reduce((s, x) => s + x.due, 0), on: a.reduce((s, x) => s + x.onTime, 0) }), pc = x => x.due ? `${Math.round(100 * x.on / x.due)}% on time (${x.on} of ${x.due})` : "no tasks were due";
    await notify(m.org, m.name, "", "daily", `Good morning. You have ${n} task${n === 1 ? "" : "s"} due in the next day or already late. Yesterday: ${pc(sum(await DailyScore.find({ org: m.org, date: yd, member: m.name })))}.`);
    if (m.role === "superadmin" || m.permissions?.manageSettings) { const all = sum(await DailyScore.find({ org: m.org, date: yd, flow: { $nin: await offFlows(m.org) } })), late = await TaskM.countDocuments({ org: m.org, status: "open", plannedAt: { $lt: now } });
      await notify(m.org, m.name, "", "daily", `Team yesterday: ${pc(all)}. ${late} task${late === 1 ? " is" : "s are"} late right now.`); } } }
async function tick() { const now = new Date();
  for (const x of await Inbox.find({ status: "queued", attempts: { $lt: 3 } }).limit(50)) { if (x.attempts && now - x.updatedAt < x.attempts * 12e4) continue; x.attempts++; // retry with growing gaps
    try { const f = await Flow.findById(x.flow), raw = { ...x.raw }; raw.__key ||= (f.dedupeField && raw[f.dedupeField]) || raw.payment_id || raw.order_id || raw.id || raw.row_id || raw.response_id; await createItem(f, raw, "webhook"); x.status = "processed"; }
    catch (e) { x.error = e.message; if (x.attempts >= 3) { x.status = "failed"; for (const a of await admins(x.org)) await notify(x.org, a, "", "trigger_error", `A flow could not start an item: ${e.message}`); } } await x.save(); }
  for (const t of await TaskM.find({ status: "open", plannedAt: { $lt: now }, overdueAt: null }).limit(200)) { t.overdueAt = now; await t.save(); emit(t.org, "task.overdue", taskInfo(t)); if (t.resolved?.notify?.overdue === false) continue;
    for (const w of new Set([t.doer, ...await admins(t.org)])) await notify(t.org, w, t.code, "overdue", `Late: ${t.stepName} (${t.itemTitle}). ${dueTxt(t.plannedAt)}`); }
  for (const t of await TaskM.find({ status: "open", remindAt: { $lte: now }, plannedAt: { $gt: now }, remindedAt: null }).limit(200)) { t.remindedAt = now; await t.save(); await notify(t.org, t.doer, t.code, "reminder", `Reminder: ${t.stepName} (${t.itemTitle}). ${dueTxt(t.plannedAt)}`); }
  for (const n of await Note.find({ status: "queued", attempts: { $lt: 3 } }).limit(100)) await send(n);
  await nightly(now); await daily(now);
}
await mongoose.connect(process.env.MONGO_URL || "mongodb://127.0.0.1:27017/mysoul_fms");
if (!process.env.NO_WORKER) { backfill().catch(report); setInterval(() => tick().catch(report), 60000); } // tests switch the worker off
app.get("/api/v1/health", (q, r) => mongoose.connection.readyState === 1 ? r.json({ ok: true }) : r.status(503).json({ ok: false })); // for uptime monitors
const DIST = path.resolve(process.env.CLIENT_DIST || "../client/dist"); // in production one server serves the screens and the API
if (fs.existsSync(DIST)) { app.use(express.static(DIST)); app.get(/^\/(?!api\/).*/, (q, r) => r.sendFile(path.join(DIST, "index.html"))); }
export const server = app.listen(Number(process.env.PORT ?? 5000), () => console.log("API running"));
