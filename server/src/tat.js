// TAT engine (PRD s7). Times in/out are UTC ms; maths done in IST (+5:30).
const MIN = 60000, OFF = 330 * MIN;
const toL = ms => new Date(ms + OFF), fromL = d => d.getTime() - OFF;
const key = d => d.toISOString().slice(0, 10), mod = d => d.getUTCHours() * 60 + d.getUTCMinutes();
export const DEFAULT_SCHEDULE = { days: [1,2,3,4,5,6], start: 600, end: 1140, holidays: [] };
const isWork = (d, s) => s.days.includes(d.getUTCDay()) && !s.holidays.includes(key(d));
const step = (d, s, dir = 1) => { d = new Date(d); do d.setUTCDate(d.getUTCDate() + dir); while (!isWork(d, s)); return d; };
const at = (d, m) => { const x = new Date(d); x.setUTCHours(0, m, 0, 0); return x; };
const norm = (d, s) => { // rule 1
  if (isWork(d, s)) { const m = mod(d); if (m < s.start) return at(d, s.start); if (m < s.end) return d; }
  return at(step(d, s), s.start);
};
const days = (d, n, s) => { d = norm(d, s); const m = mod(d); for (let i = 0; i < n; i++) d = step(d, s); return at(d, Math.min(Math.max(m, s.start), s.end)); };
export const addWorkingMinutes = (ms, n, s = DEFAULT_SCHEDULE) => { // rule 2
  let d = norm(toL(ms), s);
  while (true) { const room = s.end - mod(d); if (n <= room) return fromL(new Date(d.getTime() + n * MIN)); n -= room; d = at(step(d, s), s.start); }
};
export const addWorkingDays = (ms, n, s = DEFAULT_SCHEDULE) => fromL(days(toL(ms), n, s)); // rule 3
export const fixedTime = (ms, hhmm, n, s = DEFAULT_SCHEDULE) => { // rule 4
  const [h, m] = hhmm.split(":").map(Number), t = h * 60 + m; let d = norm(toL(ms), s);
  if (n === 0 && t > mod(d) && t <= s.end) return fromL(at(d, t));
  for (let i = 0; i < Math.max(n, 1); i++) d = step(d, s);
  return fromL(at(d, t));
};
export const fromDateField = (ms, hasTime, off = 0, s = DEFAULT_SCHEDULE) => { // rule 7
  let d = toL(ms); if (!hasTime) d = at(d, s.start);
  d = off >= 0 ? days(d, off, s) : (() => { d = norm(d, s); for (let i = 0; i < -off; i++) d = step(d, s, -1); return d; })();
  return fromL(hasTime ? norm(d, s) : at(d, s.end));
};
export const setByPreviousDoer = (ms, s = DEFAULT_SCHEDULE) => fromL(norm(toL(ms), s)); // rule 8
export function planStep({ start, tat, schedule = DEFAULT_SCHEDULE, dateField }) {
  if (tat.unit === "minutes") return addWorkingMinutes(start, tat.value, schedule);
  if (tat.unit === "hours") return addWorkingMinutes(start, tat.value * 60, schedule);
  if (tat.unit === "days") return addWorkingDays(start, tat.value, schedule);
  if (tat.unit === "fixed") return fixedTime(start, tat.time, tat.value, schedule);
  if (tat.unit === "date") return fromDateField(dateField.ms, dateField.hasTime, tat.value || 0, schedule);
  throw new Error("Unknown time to finish");
}
export const workingMinutesBetween = (a, b, s = DEFAULT_SCHEDULE) => { // delay counted in working minutes only
  let d = toL(a), end = toL(b), tot = 0;
  while (d < end) { if (isWork(d, s)) { const lo = Math.max(+d, +at(d, s.start)), hi = Math.min(+end, +at(d, s.end)); if (hi > lo) tot += (hi - lo) / MIN; } d = at(new Date(+d + 864e5), 0); }
  return Math.round(tot);
};
