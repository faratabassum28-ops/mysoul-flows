import { useEffect, useState } from "react"; import { calc } from "./calc.js"; import { tr, LANG } from "./lang.js";
const api = async (p, o) => { const r = await fetch("/api/v1" + p, { method: o ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (localStorage.tok || "") }, body: o ? JSON.stringify(o) : undefined }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const when = d => { const m = Math.round((new Date(d) - Date.now()) / 60000), a = Math.abs(m), x = a < 60 ? tr("{n} min", { n: a }) : a < 1440 ? tr("{n} hours", { n: Math.round(a / 60) }) : tr("{n} days", { n: Math.round(a / 1440) }); return m < 0 ? [tr("Late by {x}", { x }), "late"] : [tr("Due in {x}", { x }), m < 120 ? "soon" : "ok"]; };
const FRE = /^(.*?)(?::(\w+))?(?:\(([^)]*)\))?([*^]*)$/;
const parseField = x => { const m = x.trim().match(FRE), c = m[2] === "calc"; return { label: m[1].trim(), type: m[2] || "text", options: m[3] && !c ? m[3].split("|") : [], formula: c ? m[3] : undefined, required: !c && m[4].includes("*"), save: m[4].includes("^") }; };
const showField = z => z.label + (z.type && z.type !== "text" ? ":" + z.type : "") + (z.type === "calc" ? `(${z.formula})` : z.options?.length ? `(${z.options.join("|")})` : "") + (z.required ? "*" : "") + (z.save ? "^" : "");
function FileBox({ f, v, on }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), accept = f.type === "pdf" ? "application/pdf" : f.type === "image" ? "image/*" : undefined;
  const up = file => { if (!file) return; if (file.size > 10485760) return setErr("File is too big. Max 10 MB"); setBusy(true); setErr("");
    const rd = new FileReader(); rd.onload = async () => { try { on(await api("/files", { name: file.name || "screenshot.png", type: file.type, data: rd.result })); } catch (e) { setErr(e.message); } setBusy(false); }; rd.readAsDataURL(file); };
  return <div className="drop" tabIndex={0} onPaste={e => up(e.clipboardData.files[0])} onDrop={e => { e.preventDefault(); up(e.dataTransfer.files[0]); }} onDragOver={e => e.preventDefault()}>
    <b>{f.label}{f.required ? "" : " (" + tr("optional") + ")"}</b><small>{busy ? "Uploading…" : v ? `✅ ${v.name}` : "Drop a file here, paste a screenshot, or choose one"}</small>
    <label className="ghost">{v ? "Change file" : "Choose file"}<input hidden type="file" accept={accept} onChange={e => up(e.target.files[0])} /></label>{err && <small className="lateTxt" role="alert">{err}</small>}</div>;
}
function Field({ f, v, on, vals }) {
  if (["file", "image", "pdf"].includes(f.type)) return <FileBox f={f} v={v} on={on} />;
  if (f.type === "calc") return <label>{f.label} (worked out for you)<input readOnly value={calc(f.formula, vals || {}) ?? "–"} /></label>;
  const p = { placeholder: f.label, value: v ?? "", onChange: e => on(e.target.value) }, t = { number: "number", amount: "number", date: "date", datetime: "datetime-local", phone: "tel", email: "email", url: "url" }[f.type] || "text";
  const pick = list => <select {...p}><option value="">{tr("Choose")}</option>{list.map(o => <option key={o} value={o}>{o === "Yes" || o === "No" ? tr(o) : o}</option>)}</select>;
  return <label>{f.label}{f.required ? "" : " (optional)"}{f.type === "amount" ? " in ₹" : ""}
    {f.type === "long" ? <textarea rows={3} {...p} /> : f.type === "yesno" ? pick(["Yes", "No"]) : f.type === "dropdown" ? pick(f.options || []) : f.type === "rating" ? pick([1, 2, 3, 4, 5]) : <input type={t} step={f.type === "amount" ? "0.01" : undefined} {...p} />}</label>;
}
export default function App() {
  const [tab, setTab] = useState("tasks"), [user, setUser] = useState(null), [askS, setAskS] = useState(null), [ready, setReady] = useState(false), [unread, setUnread] = useState(0), [toast, setToast] = useState("");
  const say = m => { setToast(m); setTimeout(() => setToast(""), 3500); };
  useEffect(() => { api("/auth/me").then(setUser).catch(() => {}).finally(() => setReady(true)); }, []);
  useEffect(() => { if (!user) return; const f = () => api("/notifications").then(l => setUnread(l.filter(n => !n.read).length)).catch(() => {}); f(); const i = setInterval(f, 30000); return () => clearInterval(i); }, [user]);
  useEffect(() => { window.ask = cfg => new Promise(res => setAskS({ cfg, res, vals: Object.fromEntries((cfg.fields || []).map(f => [f.key, f.value || ""])) })); }, []);
  if (!ready) return null; if (!user) return <Login onIn={setUser} />; if (user.mustChange) return <ChangePw onDone={setUser} />;
  const P = user.permissions;
  return <div className="app">
    <aside><h1>MySoul<br />Flows</h1>
      {[["tasks", "My tasks"], ["alerts", "Alerts"], ["score", "My score"], ...(P.viewDashboards ? [["home", "Team scores"]] : []), ["board", "Step board"], ["flows", "Flows"], ...(P.manageSettings ? [["team", "Team"], ["settings", "Settings"]] : [])].map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{tr(l)}{k === "alerts" && unread > 0 && <span className="badge">{unread}</span>}</button>)}
      <Search can={P.editItems} /><label>{tr("Language")}<select value={LANG} onChange={e => { localStorage.lang = e.target.value; location.reload(); }}><option value="en">English</option><option value="hi">हिन्दी</option></select></label><label>{tr("Signed in as")}<b>{user.name}</b><button className="ghost" onClick={async () => { const v = await window.ask({ title: "Change password", ok: "Save", fields: [{ key: "old", label: "Current password", type: "password" }, { key: "next", label: "New password", type: "password", placeholder: "8 or more characters" }] }); if (v) try { await api("/auth/password", v); say("Password changed."); } catch (e) { say(e.message); } }}>{tr("Change password")}</button>{user.role !== "member" && <button className="ghost" onClick={async () => { try { setUser(await api("/auth/two-step", { on: !user.twoStep })); say(user.twoStep ? "Two-step sign-in is off." : "Two-step sign-in is on. You will get a WhatsApp code at sign-in."); } catch (e) { say(e.message); } }}>{user.twoStep ? "Turn off two-step sign-in" : "Turn on two-step sign-in"}</button>}<button className="ghost" onClick={() => { localStorage.tok = ""; setUser(null); }}>{tr("Sign out")}</button></label></aside>
    <main>{tab === "tasks" && <Tasks user={user} say={say} />}{tab === "team" && <Team say={say} />}{tab === "alerts" && <Alerts onRead={() => setUnread(0)} />}{tab === "score" && <MyScore />}{tab === "settings" && <Settings say={say} />}{tab === "home" && <Dash />}{tab === "board" && <Board />}{tab === "flows" && <Flows say={say} />}</main>
    {askS && <AskModal s={askS} set={setAskS} />}{toast && <div className="toast" role="status">{toast}</div>}</div>;
}
function Tasks({ user, say }) { const me = user.name;
  const [list, setList] = useState([]), [open, setOpen] = useState(null), [ans, setAns] = useState({}), [ticks, setTicks] = useState([]);
  const [plan, setPlan] = useState({}), [people, setPeople] = useState([]), [last, setLast] = useState(null), load = () => api("/tasks").then(setList);
  const reassign = async t => { const v = await window.ask({ title: "Give this task to someone else", ok: "Give task", fields: [{ key: "to", label: "Who should do it", options: people.filter(p => p !== user.name) }, { key: "reason", label: "Why", placeholder: "On leave today" }] }); if (!v || !v.to) return; const { to, reason } = v; try { await api(`/tasks/${t._id}/reassign`, { to, reason }); say("Task moved."); load(); } catch (e) { say(e.message); } };
  const undo = async () => { try { await api(`/tasks/${last}/undo`, {}); say("Undone."); load(); } catch (e) { say(e.message); } setLast(null); };
  const bar = last && <div className="toast">{tr("Task done. ")}<button className="ghost" onClick={undo}>{tr("Undo")}</button></div>; useEffect(() => { load(); api("/people").then(setPeople); }, [me]);
  const done = async t => { try { await api(`/tasks/${t._id}/done`, { answers: ans, checklist: ticks, plan: { ...plan, due: plan.due ? new Date(plan.due).toISOString() : undefined } }); say("Done. Next task is ready."); setLast(t._id); setTimeout(() => setLast(null), 10000); setOpen(null); setPlan({}); setAns({}); setTicks([]); load(); } catch (e) { say(e.message); } };
  if (!me) return <Empty line="Type your name on the left to see your tasks." />;
  if (!list.length) return <>{bar}<Empty line={tr("Nothing to do right now. New tasks show up here.")} /></>;
  return <>{bar}<h2>{tr("My tasks")}</h2><div className="list">{list.map(t => { const [w, c] = when(t.plannedAt), o = open === t._id; return <article key={t._id} className={`card ${c}`}>
    <div className="row"><div><b>{t.stepName}</b><small>{t.itemTitle} · {t.code}</small>{t.notes && <p className="note">📝 {t.notes}</p>}</div><span className={`tag ${c}`}>{c === "late" ? "❌" : c === "soon" ? "⏰" : "✅"} {w}</span></div>
    {!o && <button className="big" onClick={() => setOpen(t._id)}>{tr("Open task")}</button>}{!o && user.permissions.reassign && <button className="ghost" onClick={() => reassign(t)}>{tr("Give to someone else")}</button>}
    {o && <div className="form">{(t.step.checklist || []).map(c => <label key={c} className="chk"><input type="checkbox" checked={ticks.includes(c)} onChange={e => setTicks(e.target.checked ? [...ticks, c] : ticks.filter(x => x !== c))} />{c}</label>)}
      {(t.step.fields || []).map(f => <Field key={f.label} f={f} v={ans[f.label]} on={v => setAns({ ...ans, [f.label]: v })} vals={{ ...t.data, ...ans }} />)}
      {t.step.planNext && <fieldset><legend>{tr("What happens next")}</legend><label>{tr("When it is due")}<input type="datetime-local" onChange={e => setPlan({ ...plan, due: e.target.value })} /></label>
        <label>{tr("Who does it")}<select onChange={e => setPlan({ ...plan, doer: e.target.value })}><option value="">{tr("Usual person")}</option>{people.map(p => <option key={p}>{p}</option>)}</select></label>
        <label>{tr("Note for the next person")}<input placeholder="Call after 3 pm" onChange={e => setPlan({ ...plan, notes: e.target.value })} /></label></fieldset>}
      <button className="big go" onClick={() => done(t)}>{t.step.fields?.length ? tr("Done + fill details") : tr("Mark done")}</button></div>}</article>; })}</div></>;
}
function Home() {
  const [d, setD] = useState(null), [r, setR] = useState("week");
  useEffect(() => { const n = new Date(), f = new Date(n); r === "today" ? f.setHours(0, 0, 0, 0) : f.setDate(n.getDate() - 7); api("/dashboard?from=" + f.toISOString()).then(setD); }, [r]);
  if (!d) return null; if (!d.due) return <Empty line="No tasks have come due yet. Scores appear here once they do." />;
  return <><div className="row"><h2>Team scores</h2><button className="ghost" onClick={download}>Download list (CSV)</button><div className="seg">{["today", "week"].map(k => <button key={k} className={r === k ? "on" : ""} onClick={() => setR(k)}>{k === "today" ? "Today" : "Last 7 days"}</button>)}</div></div>
    <div className="hero"><div className="pct">{d.pct}%</div><p>on time<br /><small>{d.onTime} of {d.due} tasks</small></p><p className={d.overdue ? "lateTxt" : ""}><b>{d.overdue}</b> late right now</p></div>
    <table><thead><tr><th>Person</th><th>{tr("Due")}</th><th>{tr("On time ✅")}</th><th>Late ❌</th><th>Still open</th><th>{tr("On-time %")}</th><th>Avg delay</th></tr></thead>
      <tbody>{d.rows.map(m => <tr key={m.member}><td><b>{m.member}</b></td><td>{m.due}</td><td>{m.onTime}</td><td>{m.late}</td><td>{m.overdue}</td><td><i className="bar"><u style={{ width: m.pct + "%" }} /></i>{m.pct}%</td><td>{m.avgDelay} min</td></tr>)}</tbody></table></>;
}
function Flows({ say }) {
  const blank = { name: "", doer: "", tatValue: "", tatUnit: "" };
  const [flows, setFlows] = useState([]), [cfg, setCfg] = useState({ businesses: [], departments: [] }), [mk, setMk] = useState(false), [eid, setEid] = useState(null), [f, setF] = useState({ name: "", code: "", itemName: "Order", steps: [{ ...blank }] });
  const load = () => api("/flows").then(setFlows); useEffect(() => { load(); api("/settings").then(setCfg); }, []);
  const fromTemplate = async () => { const ts = await api("/templates");
    const v = await window.ask({ title: "Start from a template", text: ts.map(t => `${t.name}: ${t.description}`).join("  ·  "), ok: "Create flow", fields: [{ key: "t", label: "Template", options: ts.map(t => t.name) }, { key: "name", label: "Name of your flow", placeholder: "New orders" }, { key: "code", label: "Short code (2–4 letters)", placeholder: "NO" }] });
    if (!v?.t) return; try { await api("/flows/from-template", { id: ts.find(t => t.name === v.t).id, name: v.name, code: v.code }); say("Flow created. Press Edit to set who does each task."); load(); } catch (e) { say(e.message); } };
  const copy = async x => { const v = await window.ask({ title: `Copy ${x.name}`, ok: "Make a copy", fields: [{ key: "name", label: "Name of the copy", value: x.name + " copy" }, { key: "code", label: "Short code (2–4 letters)", placeholder: "NO2" }] });
    if (v) try { await api(`/flows/${x._id}/duplicate`, v); say("Copy created."); load(); } catch (e) { say(e.message); } };
  const edit = x => { const j = s => s.jumps?.[0] || {}; setEid(x._id); setF({ name: x.name, code: x.code, itemName: x.itemName, onEndFlow: x.onEndFlow, ugh: x.useGlobalHolidays !== false, cis: x.countsInScores !== false, df: x.defaults || {}, tf: x.titleFormat, mt: (x.fieldMap || []).map(m => `${m.from}=${m.to}`).join("\n"), bz: x.business, pf: x.parent, dd: x.dedupeField, xh: (x.extraHolidays || []).join(", "),
    steps: x.steps.map(s => ({ name: s.name, doer: s.doer, tatValue: s.tatValue, tatUnit: s.tatUnit, tatTime: s.tatTime, tatField: s.tatField, sf: s.startFrom, pn: s.planNext, cl: (s.checklist || []).join(", "), fl: (s.fields || []).map(showField).join(", "), jf: j(s).field, jo: j(s).op, jv: j(s).value, jg: j(s).goto, js: j(s).startFlow })) }); setMk(true); };
  const clean = s => ({ name: s.name, doer: s.doer, tatValue: s.tatValue === "" ? undefined : s.tatValue, tatUnit: s.tatUnit || undefined, startFrom: s.sf || undefined,
    tatTime: s.tatTime, tatField: s.tatField, planNext: !!s.pn, checklist: (s.cl || "").split(",").map(x => x.trim()).filter(Boolean),
    fields: (s.fl || "").match(/[^,()]+(\([^)]*\))?/g)?.map(parseField).filter(f => f.label) || [],
    jumps: s.jf ? [{ field: s.jf, op: s.jo || "equals", value: s.jv, goto: s.jg || "end", startFlow: s.js }] : [] });
  const save = async () => { try { await api(eid ? `/flows/${eid}/edit` : "/flows", { ...f, defaults: f.df || {}, titleFormat: f.tf, fieldMap: (f.mt || "").split("\n").map(l => l.split("=")).filter(p => p[0]?.trim() && p[1]?.trim()).map(p => ({ from: p[0].trim(), to: p.slice(1).join("=").trim() })), business: f.bz, parent: f.pf || undefined, countsInScores: f.cis !== false, dedupeField: f.dd, useGlobalHolidays: f.ugh !== false, extraHolidays: (f.xh || "").split(",").map(x => x.trim()).filter(Boolean), steps: f.steps.map(clean) }); say(eid ? "Saved. Changes apply to new items." : "Flow created."); setEid(null); setMk(false); load(); } catch (e) { say(e.message); } };
  const setDf = o => setF({ ...f, df: { ...f.df, ...o } }), setNotify = (k, v) => setDf({ notify: { ...f.df?.notify, [k]: v } });
  const setS = (i, k, v) => setF({ ...f, steps: f.steps.map((s, j) => j === i ? { ...s, [k]: v } : s) });
  const start = async fl => { const v = await window.ask({ title: `Add ${fl.itemName.toLowerCase()}`, ok: "Add", fields: [{ key: "title", label: "Name", placeholder: "Priya - 1042" }] }); const title = v?.title; if (title) { await api(`/flows/${fl._id}/items`, { title }); say(`${fl.itemName} started.`); } };
  if (mk) return <><h2>{eid ? "Edit flow" : "Create flow"}</h2><div className="form wide">
    <label>Flow name<input placeholder="New orders" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
    <label>Short code (2–4 letters)<input placeholder="NO" maxLength={4} disabled={!!eid} value={f.code} onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} /></label>
    {f.steps.map((s, i) => <fieldset key={i}><legend>Task {i + 1}</legend>
      <label>What to do<input placeholder="Pack the order" value={s.name} onChange={e => setS(i, "name", e.target.value)} /></label>
      <label>{tr("Who does it")}<input placeholder={f.df?.doer ? `${f.df.doer} (flow default)` : "Rahul"} value={s.doer} onChange={e => setS(i, "doer", e.target.value)} /></label>
      <label>Time to finish<span className="two"><input type="number" placeholder={f.df?.tatValue ?? ""} value={s.tatValue ?? ""} onChange={e => setS(i, "tatValue", e.target.value === "" ? "" : +e.target.value)} />
        <select value={s.tatUnit} onChange={e => setS(i, "tatUnit", e.target.value)}><option value="">Flow default</option><option value="minutes">minutes</option><option value="hours">working hours</option><option value="days">working days</option><option value="fixed">set time, Nth working day</option><option value="date">from a date detail</option></select></span></label>
      {s.tatUnit === "fixed" && <label>At what time<input type="time" value={s.tatTime || "11:00"} onChange={e => setS(i, "tatTime", e.target.value)} /></label>}
      {s.tatUnit === "date" && <label>Which date detail (number above = working days after it)<input placeholder="Delivery date" value={s.tatField || ""} onChange={e => setS(i, "tatField", e.target.value)} /></label>}<details><summary>More options</summary>
        <label>Checklist (comma separated)<input placeholder="Amount matches, Details complete" value={s.cl || ""} onChange={e => setS(i, "cl", e.target.value)} /></label>
        <label>Details to fill (type after : · * required · ^ save to item · Balance:calc(Amount-Paid))<input placeholder="Payment verified:yesno*, Amount:amount*, Courier:dropdown(DTDC|Delhivery), Delivery date:date^" value={s.fl || ""} onChange={e => setS(i, "fl", e.target.value)} /></label>
        <label>If this detail…<input placeholder="Payment verified" value={s.jf || ""} onChange={e => setS(i, "jf", e.target.value)} /></label>
        <label>…is<select value={s.jo || "equals"} onChange={e => setS(i, "jo", e.target.value)}>{["equals", "not_equals", "contains", "greater", "less", "empty", "not_empty"].map(o => <option key={o}>{o}</option>)}</select></label>
        <label>…this value<input placeholder="No" value={s.jv || ""} onChange={e => setS(i, "jv", e.target.value)} /></label>
        <label>…then go to task number (or "end")<input placeholder="end" value={s.jg || ""} onChange={e => setS(i, "jg", e.target.value)} /></label>
        <label>…and start flow with code<input placeholder="PI" value={s.js || ""} onChange={e => setS(i, "js", e.target.value.toUpperCase())} /></label>
        <label>Time starts from<select value={s.sf || ""} onChange={e => setS(i, "sf", e.target.value)}><option value="">Flow default</option><option value="actual">When the last task was done</option><option value="planned">When the last task was due</option><option value="trigger">When the item started</option></select></label>
        <label className="chk"><input type="checkbox" checked={!!s.pn} onChange={e => setS(i, "pn", e.target.checked)} />Let the person set the next task's due time, doer and note</label></details></fieldset>)}
    <label className="chk"><input type="checkbox" checked={f.ugh !== false} onChange={e => setF({ ...f, ugh: e.target.checked })} />Skip company holidays</label><label>Extra days off for this flow<input placeholder="2026-12-25, 2027-01-26" value={f.xh || ""} onChange={e => setF({ ...f, xh: e.target.value })} /></label>
    <label>Business<select value={f.bz || ""} onChange={e => setF({ ...f, bz: e.target.value })}><option value="">None</option>{cfg.businesses.map(b => <option key={b}>{b}</option>)}</select></label><label>This is a sub-flow of<select value={f.pf || ""} onChange={e => setF({ ...f, pf: e.target.value })}><option value="">Nothing (main flow)</option>{flows.filter(x => x._id !== eid).map(x => <option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
    <details><summary>Settings for this flow</summary>
      <label>Usual person for tasks<input placeholder="Rahul" value={f.df?.doer || ""} onChange={e => setDf({ doer: e.target.value })} /></label>
      <label>Usual time to finish<span className="two"><input type="number" value={f.df?.tatValue ?? ""} onChange={e => setDf({ tatValue: e.target.value === "" ? undefined : +e.target.value })} />
        <select value={f.df?.tatUnit || "hours"} onChange={e => setDf({ tatUnit: e.target.value })}><option value="minutes">minutes</option><option value="hours">working hours</option><option value="days">working days</option></select></span></label>
      <label>Time starts from<select value={f.df?.startFrom || ""} onChange={e => setDf({ startFrom: e.target.value })}><option value="">Company default</option><option value="actual">When the last task was done</option><option value="planned">When the last task was due</option><option value="trigger">When the item started</option></select></label>
      <label>Remind this many minutes before due<input type="number" placeholder="60" value={f.df?.reminderMinutes ?? ""} onChange={e => setDf({ reminderMinutes: e.target.value === "" ? undefined : +e.target.value })} /></label>
      {[["assigned", "Tell people when a task is assigned"], ["reminder", "Send reminders"], ["overdue", "Send late alerts"]].map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={f.df?.notify?.[k] !== false} onChange={e => setNotify(k, e.target.checked)} />{l}</label>)}</details>
    <details><summary>Start from another app (admins)</summary><label>Match their names to your details (one per line: theirName=Your detail)<textarea rows={4} placeholder={"customer.name=Customer Name\norder_id=Order ID"} value={f.mt || ""} onChange={e => setF({ ...f, mt: e.target.value })} /></label>
      <label>Item name<input placeholder="{Customer Name} - {Order ID}" value={f.tf || ""} onChange={e => setF({ ...f, tf: e.target.value })} /></label></details>
    <label className="chk"><input type="checkbox" checked={f.cis !== false} onChange={e => setF({ ...f, cis: e.target.checked })} />Count this flow in scores (turn off for practice)</label><label>Block duplicates using this detail<input placeholder="payment_id" value={f.dd || ""} onChange={e => setF({ ...f, dd: e.target.value })} /></label>
    <label>When all tasks finish, start flow with code<input placeholder="DI" value={f.onEndFlow || ""} onChange={e => setF({ ...f, onEndFlow: e.target.value.toUpperCase() })} /></label>
    {f.steps.length < 7 && <button className="ghost" onClick={() => setF({ ...f, steps: [...f.steps, { ...blank }] })}>Add a task</button>}
    <button className="big go" onClick={save}>Create flow</button></div></>;
  return <><div className="row"><h2>Flows</h2><button className="big" onClick={() => { setEid(null); setF({ name: "", code: "", itemName: "Order", steps: [{ ...blank }] }); setMk(true); }}>Create new flow</button><button className="ghost" onClick={fromTemplate}>Start from a template</button></div>
    {!flows.length ? <Empty line="No flows yet. Create your first flow." /> : <div className="list">{flows.map(x => <article className="card" key={x._id}><div className="row"><div><b>{x.name}</b><small>{x.code} · {x.steps.length} tasks</small></div>{x.hook && <button className="ghost" onClick={() => edit(x)}>Edit</button>} {x.hook && <button className="ghost" onClick={() => copy(x)}>Copy</button>} <button className="ghost" onClick={() => start(x)}>Add {x.itemName.toLowerCase()}</button></div>{x.hook && <small className="hook">Start from another app (admins only): {location.origin + x.hook}</small>}</article>)}</div>}<Problems say={say} /></>;
}
function Search({ can }) {
  const [q, setQ] = useState(""), [it, setIt] = useState(null);
  useEffect(() => { const h = async e => setIt(await api("/search?q=" + encodeURIComponent(e.detail))); window.addEventListener("openitem", h); return () => window.removeEventListener("openitem", h); }, []);
  const open = c => window.dispatchEvent(new CustomEvent("openitem", { detail: c }));
  const act = async (path, body) => { const code = it.code; setIt(null); try { await api(`/items/${code}/${path}`, body || {}); } catch (e) { window.ask({ title: "Could not do that", text: e.message, ok: "OK", hideCancel: true }); } open(code); };
  const change = async k => { const v = await window.ask({ title: `Change ${k}`, ok: "Save", fields: [{ key: "value", label: k, value: String(it.data[k]) }] }); if (v) act("data", { field: k, value: v.value }); };
  const remove = async () => (await window.ask({ title: "Delete this item?", text: "You can restore it for 30 days.", ok: "Delete" })) && act("delete");
  const go = async e => { e.preventDefault(); const r = await api("/search?q=" + encodeURIComponent(q)); r ? setIt(r) : window.ask({ title: "No item with that ID", text: "Check the ID and try again.", ok: "OK", hideCancel: true }); };
  return <><form onSubmit={go}><label>Find by ID<input value={q} placeholder="NO-00042" onChange={e => setQ(e.target.value)} /></label></form>
    {it && <div className="modal" onClick={() => setIt(null)}><div className="card" onClick={e => e.stopPropagation()}><h2>{it.title}</h2><small>{it.code} · {it.status === "deleted" ? "deleted ❌" : it.status}</small>
      {it.startedBy && <p><small>Started by </small><button className="ghost" onClick={() => open(it.startedBy)}>{it.startedBy}</button></p>}
      {it.started?.length > 0 && <p><small>Started </small>{it.started.map(c => <button key={c} className="ghost" onClick={() => open(c)}>{c}</button>)}</p>}
      <h3 className="gap">Details</h3>{Object.entries(it.data || {}).filter(([k]) => k !== "from").map(([k, v]) => <p key={k}>{k}: {String(v)} {can && <button className="ghost" onClick={() => change(k)}>Change</button>}</p>)}
      {can && (it.status === "deleted" ? <button className="ghost" onClick={() => act("restore")}>Restore</button> : <button className="ghost" onClick={remove}>Delete this item</button>)}
      <ul>{it.history.map(h => <li key={h.code}><b>{h.code}</b> {h.note} <small>{h.who} · {new Date(h.at).toLocaleString()}</small></li>)}</ul><h3 className="gap">Details filled in</h3>{!it.tasks?.length ? <small>Nothing yet.</small> : it.tasks.map(t => <div key={t.code} className="ans"><b>{t.stepName}</b> <small>{t.doer}</small>
        {Object.entries(t.answers || {}).map(([k, v]) => <p key={k}>{k}: {v?.id ? <button className="ghost" onClick={async () => window.open((await api(`/files/${v.id}/link`)).url)}>Open {v.name}</button> : String(v)}</p>)}</div>)}<button className="big" onClick={() => setIt(null)}>Close</button></div></div>}</>;
}
function Board() {
  const [flows, setFlows] = useState([]), [id, setId] = useState(""), [tasks, setTasks] = useState([]), [who, setWho] = useState(""), [lateOnly, setLateOnly] = useState(false);
  useEffect(() => { api("/flows").then(f => { setFlows(f); f[0] && setId(f[0]._id); }); }, []);
  useEffect(() => { id && api("/board/" + id).then(setTasks); }, [id]);
  const fl = flows.find(f => f._id === id); if (!fl) return <Empty line="No flows yet. Create your first flow." />;
  return <><div className="row"><h2>Step board</h2><select value={id} onChange={e => setId(e.target.value)}>{flows.map(f => <option key={f._id} value={f._id}>{f.name}</option>)}</select></div>
    <div className="filters"><label>Person<select value={who} onChange={e => setWho(e.target.value)}><option value="">Everyone</option>{[...new Set(tasks.map(t => t.doer))].map(p => <option key={p}>{p}</option>)}</select></label>
      <label className="chk"><input type="checkbox" checked={lateOnly} onChange={e => setLateOnly(e.target.checked)} />Late only ❌</label></div>
    <div className="cols">{fl.steps.map(s => { const ts = tasks.filter(t => t.stepNo === s.no && (!who || t.doer === who) && (!lateOnly || new Date(t.plannedAt) < Date.now())), late = ts.filter(t => new Date(t.plannedAt) < Date.now()).length;
      return <section key={s.no}><h3>{s.name} <small>{ts.length} waiting{late ? <b className="lateTxt"> · {late} late</b> : ""}</small></h3>
        {ts.map(t => { const [w, c] = when(t.plannedAt); return <div key={t._id} role="button" tabIndex={0} className={`card click ${c}`} onClick={() => window.dispatchEvent(new CustomEvent("openitem", { detail: t.code }))}><b>{t.itemTitle}</b><small>{t.doer} · {w}</small></div>; })}</section>; })}</div></>;
}
function AskModal({ s, set }) {
  const { cfg, res, vals } = s, close = v => { res(v); set(null); }, put = (k, v) => set({ ...s, vals: { ...vals, [k]: v } });
  return <div className="modal top" onClick={() => close(null)}><div className="card form" role="dialog" aria-label={cfg.title} onClick={e => e.stopPropagation()}><h2>{tr(cfg.title)}</h2>{cfg.text && <p>{tr(cfg.text)}</p>}
    {(cfg.fields || []).map((f, i) => <label key={f.key}>{tr(f.label)}{f.options ? <select autoFocus={i === 0} value={vals[f.key]} onChange={e => put(f.key, e.target.value)}><option value="">{tr("Choose")}</option>{f.options.map(o => <option key={o}>{o}</option>)}</select>
      : <input autoFocus={i === 0} type={f.type || "text"} placeholder={tr(f.placeholder)} value={vals[f.key]} onChange={e => put(f.key, e.target.value)} />}</label>)}
    <button className="big go" onClick={() => close(cfg.fields ? vals : true)}>{tr(cfg.ok || "OK")}</button>{!cfg.hideCancel && <button className="ghost" onClick={() => close(null)}>{tr("Cancel")}</button>}</div></div>;
}
function ChangePw({ onDone }) {
  const [f, setF] = useState({}), [err, setErr] = useState(""), go = async () => { try { onDone(await api("/auth/password", f)); } catch (e) { setErr(e.message); } };
  return <div className="login"><div className="card form"><h1>{tr("Choose your own password")}</h1><p>{tr("You are using a starting password. Pick a new one to continue.")}</p>
    <label>{tr("Starting password")}<input type="password" onChange={e => setF({ ...f, old: e.target.value })} /></label><label>{tr("New password")}<input type="password" placeholder={tr("8 or more characters")} onChange={e => setF({ ...f, next: e.target.value })} /></label>
    {err && <p className="lateTxt" role="alert">{err}</p>}<button className="big go" onClick={go}>{tr("Save password")}</button></div></div>;
}
function Login({ onIn }) {
  const [mode, setMode] = useState("in"), [f, setF] = useState({}), [err, setErr] = useState(""), [need, setNeed] = useState(false), [info, setInfo] = useState("");
  const go = async () => { try { const r = await api(mode === "in" ? "/auth/login" : "/auth/setup", f); if (r.needCode) { setNeed(true); setErr(""); setInfo("We sent a 6-digit code to your WhatsApp. Type it below."); return; } localStorage.tok = r.token; onIn(r.user); } catch (e) { setErr(e.message); } };
  const set = k => e => setF({ ...f, [k]: e.target.value });
  useEffect(() => { api("/auth/config").then(c => { if (!c.googleClientId) return; const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client";
    s.onload = () => { window.google.accounts.id.initialize({ client_id: c.googleClientId, callback: async r => { try { const x = await api("/auth/google", { credential: r.credential }); localStorage.tok = x.token; onIn(x.user); } catch (e) { setErr(e.message); } } });
      window.google.accounts.id.renderButton(document.getElementById("gbtn"), { theme: "outline", size: "large", text: "signin_with" }); }; document.head.appendChild(s); }).catch(() => {}); }, []);
  return <div className="login"><div className="card form"><h1>MySoul Flows</h1>
    {mode === "up" && <><label>{tr("Company name")}<input placeholder="MySoul" onChange={set("org")} /></label><label>{tr("Your name")}<input placeholder="Nitin" onChange={set("name")} /></label></>}
    <label>{tr("Email")}<input type="email" placeholder="you@company.com" onChange={set("email")} /></label>
    <label>{tr("Password")}<input type="password" placeholder={tr("8 or more characters")} onChange={set("password")} /></label>
    {need && <label>{tr("6-digit code")}<input inputMode="numeric" autoComplete="one-time-code" placeholder="123456" onChange={set("code")} /></label>}{info && <p role="status">{info}</p>}
    {err && <p className="lateTxt" role="alert">{err}</p>}
    <button className="big go" onClick={go}>{tr(mode === "in" ? "Sign in" : "Create company")}</button>{mode === "in" && <div id="gbtn" />}
    <button className="ghost" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); }}>{tr(mode === "in" ? "Set up a new company" : "I already have an account")}</button></div></div>;
}
const PL = [["editItems", "Edit or delete items"], ["createFlows", "Create flows"], ["viewDashboards", "See the scores page"], ["seeScores", "See everyone's scores"], ["reassign", "Give tasks to others"], ["manageSettings", "Manage the team"]];
function Team({ say }) {
  const [cfg, setCfg] = useState({}), [list, setList] = useState([]), [f, setF] = useState({ role: "member", permissions: {} }); useEffect(() => { api("/settings").then(setCfg); }, []);
  const load = () => api("/members").then(setList); useEffect(() => { load(); }, []);
  const add = async () => { try { await api("/members", f); say("Person added."); setF({ role: "member", permissions: {} }); load(); } catch (e) { say(e.message); } };
  const tog = async (m, k) => { try { await api("/members/" + m._id, { permissions: { ...m.permissions, [k]: !m.permissions[k] } }); load(); } catch (e) { say(e.message); } };
  const text = (k, l, ph, type = "text") => <label>{l}<input type={type} placeholder={ph} value={f[k] || ""} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  return <><h2>Team</h2><div className="list">{list.map(m => <article className="card" key={m._id}><b>{m.name}</b><small>{m.email} · {m.role}</small><button className="ghost" onClick={async () => { const v = await window.ask({ title: `New starting password for ${m.name}`, ok: "Set password", fields: [{ key: "password", label: "Starting password", type: "password", placeholder: "8 or more characters" }] }); if (v) try { await api(`/members/${m._id}/password`, v); say("Password set. They will be asked to change it."); } catch (e) { say(e.message); } }}>Reset password</button>{m.twoStep && <button className="ghost" onClick={async () => { try { await api(`/members/${m._id}/two-step-off`, {}); say("Two-step sign-in turned off for " + m.name); load(); } catch (e) { say(e.message); } }}>Turn off two-step</button>}
    <div className="perms">{PL.map(([k, l]) => <label key={k} className="chk"><input type="checkbox" disabled={m.role === "superadmin"} checked={!!m.permissions[k]} onChange={() => tog(m, k)} />{l}</label>)}</div></article>)}</div>
    <h2 className="gap">Add a person</h2><div className="form wide">{text("name", "Name", "Rahul")}{text("email", "Email", "rahul@company.com", "email")}<label>Department<select value={f.department || ""} onChange={e => setF({ ...f, department: e.target.value })}><option value="">None</option>{(cfg.departments || []).map(d => <option key={d}>{d}</option>)}</select></label>{text("whatsapp", "WhatsApp number (optional)", "+91 98765 43210")}{text("password", "Starting password", "8 or more characters", "password")}
      <div className="perms">{PL.map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={!!f.permissions[k]} onChange={() => setF({ ...f, permissions: { ...f.permissions, [k]: !f.permissions[k] } })} />{l}</label>)}</div>
      <button className="big go" onClick={add}>Add person</button></div></>;
}
function Dash() {
  const [f, setF] = useState({ range: "today", flow: "", member: "", step: "", from: "", to: "", business: "", department: "", splits: "" }), [d, setD] = useState(null), [flows, setFlows] = useState([]), [people, setPeople] = useState([]), [list, setList] = useState(null), [cfg, setCfg] = useState({ businesses: [], departments: [] });
  const qs = (o = {}) => new URLSearchParams(Object.entries({ ...f, ...o }).filter(([, v]) => v)).toString();
  useEffect(() => { api("/flows").then(setFlows); api("/people").then(setPeople); api("/settings").then(setCfg); }, []);
  useEffect(() => { api("/stats?" + qs()).then(setD).catch(() => setD(null)); }, [f]);
  const open = async (kind, label) => setList({ label, rows: await api("/stats/list?" + qs({ kind })) });
  const set = o => setF({ ...f, ...o }), fl = flows.find(x => x._id === f.flow), T = d?.totals;
  const download = async () => { const r = await fetch("/api/v1/export/tasks.csv?" + qs(), { headers: { Authorization: "Bearer " + localStorage.tok } }); const u = URL.createObjectURL(await r.blob()); Object.assign(document.createElement("a"), { href: u, download: "tasks.csv" }).click(); URL.revokeObjectURL(u); };
  const Stat = ({ n, label, kind, cls }) => <button className={`stat ${cls || ""}`} onClick={() => open(kind, label)}><b>{n}</b>{label}</button>;
  return <><div className="row"><h2>Team scores</h2><div className="seg">{[["yesterday", "Yesterday"], ["today", "Today"], ["tomorrow", "Tomorrow"], ["week", "This week"], ["custom", "Custom"]].map(([k, l]) => <button key={k} className={f.range === k ? "on" : ""} onClick={() => set({ range: k })}>{l}</button>)}</div></div>
    <div className="filters">{f.range === "custom" && <><label>From<input type="date" value={f.from} onChange={e => set({ from: e.target.value })} /></label><label>To<input type="date" value={f.to} onChange={e => set({ to: e.target.value })} /></label></>}
      <label>{tr("Flow")}<select value={f.flow} onChange={e => set({ flow: e.target.value, step: "" })}><option value="">All flows</option>{flows.map(x => <option key={x._id} value={x._id}>{x.name}</option>)}</select></label>
      <label>Person<select value={f.member} onChange={e => set({ member: e.target.value })}><option value="">Everyone</option>{people.map(p => <option key={p}>{p}</option>)}</select></label>
      {!f.flow && cfg.businesses.length > 0 && <label>Business<select value={f.business} onChange={e => set({ business: e.target.value })}><option value="">All</option>{cfg.businesses.map(b => <option key={b}>{b}</option>)}</select></label>}
      {cfg.departments.length > 0 && <label>Department<select value={f.department} onChange={e => set({ department: e.target.value })}><option value="">All</option>{cfg.departments.map(b => <option key={b}>{b}</option>)}</select></label>}
      {fl && flows.some(x => x.parent === fl._id) && <label className="chk"><input type="checkbox" checked={!!f.splits} onChange={e => set({ splits: e.target.checked ? "1" : "" })} />Include sub-flows</label>}
      {fl && <label>Task<select value={f.step} onChange={e => set({ step: e.target.value })}><option value="">All tasks</option>{fl.steps.map(s => <option key={s.no} value={s.no}>{s.name}</option>)}</select></label>}</div>
    {!d ? <Empty line="Loading…" /> : !T.planned ? <Empty line="No tasks in this period. Pick another day or flow." /> : <>
      <div className="hero"><div className="pct">{T.pct === null ? "–" : T.pct + "%"}</div><p>on time<br /><small>{T.onTime} of {T.due} tasks that were due</small></p>{d.companyOverdue !== undefined && <p className={d.companyOverdue ? "lateTxt" : ""}><b>{d.companyOverdue}</b> late right now, all flows</p>}</div>
      <div className="stats"><Stat n={T.due} label="Due" kind="due" /><Stat n={T.onTime} label="On time ✅" kind="onTime" /><Stat n={T.late} label="Done late ❌" kind="late" /><Stat n={T.overdue} label="Late, still open" kind="overdue" cls={T.overdue ? "bad" : ""} /><Stat n={T.upcoming} label="Coming up" kind="upcoming" /><div className="stat"><b>{T.avgDelay}</b>Avg working minutes late</div></div>
      <h2 className="gap">By person</h2><table><thead><tr><th>Person</th><th>{tr("Due")}</th><th>{tr("On time ✅")}</th><th>Late ❌</th><th>Still open</th><th>Coming up</th><th>{tr("On-time %")}</th><th>Avg delay</th></tr></thead>
        <tbody>{d.members.map(m => <tr key={m.name} className="click" onClick={() => set({ member: m.name })}><td><b>{m.name}</b></td><td>{m.due}</td><td>{m.onTime}</td><td>{m.late}</td><td>{m.overdue}</td><td>{m.upcoming}</td><td><i className="bar"><u style={{ width: (m.pct || 0) + "%" }} /></i>{m.pct ?? "–"}%</td><td>{m.avgDelay} min</td></tr>)}</tbody></table>
      {!f.flow && <><h2 className="gap">{f.member ? `${f.member}'s score by flow` : "How each flow is doing"}</h2><table><thead><tr><th>{tr("Flow")}</th>{!f.member && <><th>Started</th><th>Finished</th></>}<th>Late now</th><th>{tr("On-time %")}</th></tr></thead>
        <tbody>{(f.member ? d.flows.map(x => ({ ...x, started: 0 })) : d.health).map(x => <tr key={x.name}><td><b>{x.name}</b></td>{!f.member && <><td>{x.started}</td><td>{x.completed}</td></>}<td>{x.overdue}</td><td>{x.pct ?? "–"}%</td></tr>)}</tbody></table></>}
      {f.flow && <><h2 className="gap">Where items get stuck</h2><table><thead><tr><th>Task</th><th>{tr("Due")}</th><th>Still open</th><th>{tr("On-time %")}</th></tr></thead><tbody>{d.steps.map(s => <tr key={s.name}><td><b>{s.name}</b></td><td>{s.due}</td><td>{s.overdue}</td><td>{s.pct ?? "–"}%</td></tr>)}</tbody></table>
        <h2 className="gap">Open items</h2>{!d.entries?.length ? <Empty line="Nothing open in this flow." /> : <table><thead><tr><th>ID</th><th>Name</th><th>Now at</th><th>Days open</th></tr></thead><tbody>{d.entries.map(e => <tr key={e.code}><td>{e.code}</td><td>{e.title}</td><td>{e.step}</td><td>{e.days}</td></tr>)}</tbody></table>}</>}
      {d.perDay.length > 1 && <><h2 className="gap">Day by day</h2><div className="days">{d.perDay.map(x => <div key={x.name} title={`${x.onTime} of ${x.due}`}><i style={{ height: (x.pct || 0) + "%" }} /><small>{x.name.slice(5)}<br />{x.pct ?? "–"}%</small></div>)}</div></>}</>}
    {list && <div className="modal" onClick={() => setList(null)}><div className="card" onClick={e => e.stopPropagation()}><h2>{list.label}</h2>{!list.rows.length ? <Empty line="Nothing here." /> : <ul>{list.rows.map(t => <li key={t._id}><b>{t.code}</b> {t.stepName} · {t.itemTitle}<small>{t.doer} · {when(t.plannedAt)[0]}{t.status === "done" ? (t.score ? " · on time ✅" : " · late ❌") : ""}</small></li>)}</ul>}<button className="big" onClick={() => setList(null)}>Close</button></div></div>}</>;
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], hm = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"), mm = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
function Settings({ say }) {
  const [log, setLog] = useState([]), [lists, setLists] = useState({}), [s, setS] = useState(null), [h, setH] = useState({ date: "", name: "" }), load = () => { api("/settings").then(setS); api("/audit").then(setLog); }; useEffect(() => { load(); }, []);
  const save = async n => { try { await api("/settings", n); say("Saved. New tasks will use this."); load(); } catch (e) { say(e.message); } };
  const dl = async k => { const r = await fetch(`/api/v1/export/all/${k}`, { headers: { Authorization: "Bearer " + localStorage.tok } }); const u = URL.createObjectURL(await r.blob()); Object.assign(document.createElement("a"), { href: u, download: k + ".csv" }).click(); URL.revokeObjectURL(u); };
  if (!s) return null; const sc = s.schedule;
  return <><h2>Settings for all flows</h2><h3>Working days</h3><div className="perms">{DAYS.map((d, i) => <label key={d} className="chk"><input type="checkbox" checked={sc.days.includes(i)} onChange={() => save({ schedule: { ...sc, days: sc.days.includes(i) ? sc.days.filter(x => x !== i) : [...sc.days, i] } })} />{d}</label>)}</div>
    <div className="form wide"><label>Work starts<input type="time" value={hm(sc.start)} onChange={e => e.target.value && save({ schedule: { ...sc, start: mm(e.target.value) } })} /></label>
      <label>Work ends<input type="time" value={hm(sc.end)} onChange={e => e.target.value && save({ schedule: { ...sc, end: mm(e.target.value) } })} /></label></div>
    <h2 className="gap">Reminders and alerts</h2><div className="form wide"><label>Remind this many minutes before due<input type="number" placeholder="60" defaultValue={s.defaults?.reminderMinutes ?? ""} onBlur={e => save({ defaults: { ...s.defaults, reminderMinutes: e.target.value === "" ? undefined : +e.target.value } })} /></label>
      {[["assigned", "Tell people when a task is assigned"], ["reminder", "Send reminders"], ["overdue", "Send late alerts"]].map(([k, l]) => <label key={k} className="chk"><input type="checkbox" checked={s.defaults?.notify?.[k] !== false} onChange={e => save({ defaults: { ...s.defaults, notify: { ...s.defaults?.notify, [k]: e.target.checked } } })} />{l}</label>)}</div>
    {s.hooks && <><h2 className="gap">Tell other apps (admins)</h2><div className="form wide"><label>Web addresses, one per line (Zapier, Pabbly, Make…)<textarea rows={3} placeholder={"https://hooks.zapier.com/..."} value={lists.h ?? s.hooks.map(h => h.url).join("\n")} onChange={e => setLists({ ...lists, h: e.target.value })} /></label>
      <small>Sent when: an item starts, a task is assigned, a task is done, a task is late, an item finishes. Each call is signed in the X-FMS-Signature header with this secret: <b>{s.hookSecret || "(shown after you save)"}</b></small>
      <button className="big go" onClick={() => { save({ hooks: (lists.h ?? s.hooks.map(h => h.url).join("\n")).split("\n").map(x => x.trim()).filter(Boolean).map(url => ({ url, events: [] })) }); setLists({ ...lists, h: undefined }); }}>Save addresses</button></div></>}
    <h2 className="gap">Businesses and departments</h2><div className="form wide">
      <label>Businesses (comma separated)<input placeholder="Store, School" value={lists.b ?? (s.businesses || []).join(", ")} onChange={e => setLists({ ...lists, b: e.target.value })} /></label>
      <label>Departments (comma separated)<input placeholder="Sales, Ops, Support" value={lists.d ?? (s.departments || []).join(", ")} onChange={e => setLists({ ...lists, d: e.target.value })} /></label>
      <button className="big go" onClick={() => { const sp = (v, c) => v === undefined ? c : v.split(",").map(x => x.trim()).filter(Boolean); save({ businesses: sp(lists.b, s.businesses), departments: sp(lists.d, s.departments) }); setLists({}); }}>Save lists</button></div>
    <h2 className="gap">Holidays</h2>{!s.holidays.length && <Empty line="No holidays yet. Add the first one below." />}
    <div className="list">{s.holidays.map(x => <article className="card row" key={x.date}><span><b>{x.name}</b> <small>{x.date}</small></span><button className="ghost" onClick={() => save({ holidays: s.holidays.filter(y => y.date !== x.date) })}>Remove</button></article>)}</div>
    <div className="form wide"><label>Date<input type="date" value={h.date} onChange={e => setH({ ...h, date: e.target.value })} /></label><label>Name<input placeholder="Diwali" value={h.name} onChange={e => setH({ ...h, name: e.target.value })} /></label>
      <button className="big go" onClick={() => { if (!h.date) return say("Pick a date"); save({ holidays: [...s.holidays.filter(y => y.date !== h.date), h] }); setH({ date: "", name: "" }); }}>Add holiday</button></div>
    <h2 className="gap">Download everything</h2><div className="row">{[["items", "Items and details"], ["tasks", "Tasks and answers"], ["history", "Full history"], ["people", "People"]].map(([k, l]) => <button key={k} className="ghost" onClick={() => dl(k)}>{l} (CSV)</button>)}</div>
    <h2 className="gap">Change log</h2>{!log.length ? <Empty line="No changes yet." /> : <ul className="log">{log.map(a => <li key={a._id}><b>{a.what}</b><small>{a.who} · {new Date(a.createdAt).toLocaleString()}</small></li>)}</ul>}</>;
}
function MyScore() {
  const [d, setD] = useState(null); useEffect(() => { api("/myscore").then(setD); }, []); if (!d) return null;
  const Box = ({ t, s }) => <div className="card"><small>{t}</small><div className="pct sm">{s.pct === null ? "–" : s.pct + "%"}</div><small>{tr("{a} of {b} on time ✅", { a: s.onTime, b: s.due })}</small></div>;
  return <><h2>{tr("My score")}</h2><div className="cols3"><Box t={tr("Yesterday")} s={d.yesterday} /><Box t={tr("Today so far")} s={d.today} /><Box t={tr("Last 7 days")} s={d.week} /></div>
    <h2 className="gap">{tr("By flow")}</h2>{!d.flows.length ? <Empty line={tr("No tasks have come due yet. Your score shows up here.")} /> : <table><thead><tr><th>{tr("Flow")}</th><th>{tr("Due")}</th><th>{tr("On time ✅")}</th><th>{tr("On-time %")}</th></tr></thead><tbody>{d.flows.map(f => <tr key={f.name}><td><b>{f.name}</b></td><td>{f.due}</td><td>{f.onTime}</td><td>{f.pct}%</td></tr>)}</tbody></table>}</>;
}
const ICON = { assigned: "📌 New task", reminder: "⏰ Due soon", overdue: "❌ Late", trigger_error: "⚠️ Problem", daily: "☀️ Today" };
function Alerts({ onRead }) {
  const [l, setL] = useState(null);
  useEffect(() => { api("/notifications").then(x => { setL(x); api("/notifications/read", {}).then(onRead); }); }, []);
  if (!l) return null; if (!l.length) return <Empty line={tr("No alerts yet. Reminders and late warnings show up here.")} />;
  return <><h2>{tr("Alerts")}</h2><div className="list">{l.map(n => <article key={n._id} className={`card ${["overdue", "trigger_error"].includes(n.event) ? "late" : n.event === "reminder" ? "soon" : "ok"}`}>
    <div className="row"><b>{tr(ICON[n.event])}</b><small>{new Date(n.createdAt).toLocaleString()}</small></div><p>{n.text}</p>{n.taskCode && <small>{n.taskCode}</small>}</article>)}</div></>;
}
function Problems({ say }) {
  const [l, setL] = useState([]), load = () => api("/trigger-errors").then(setL).catch(() => {}); useEffect(() => { load(); }, []);
  if (!l.length) return null;
  return <><h2 className="gap">Problems starting items</h2><div className="list">{l.map(x => <article key={x._id} className="card late"><b>❌ Could not start</b><small>{x.error}</small>
    <button className="ghost" onClick={async () => { await api(`/trigger-errors/${x._id}/retry`, {}); say("Trying again."); load(); }}>Try again</button></article>)}</div></>;
}
const Empty = ({ line }) => <div className="empty"><p>{line}</p></div>;
