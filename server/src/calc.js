// Calculated details, e.g.  Balance due = Amount - Paid.  A tiny safe calculator: no eval, only numbers and + - * / ( ).
// (A copy of this file lives in client/src so the screen can show the answer live; the server always recalculates.)
export function calc(formula, vals) {
  let s = String(formula || ""); for (const l of Object.keys(vals).sort((a, b) => b.length - a.length)) s = s.split(l).join(`(${Number(vals[l]) || 0})`); // longest names first
  if (!/^[\d\s+\-*/().]+$/.test(s)) return null; let i = 0;
  const ws = () => { while (s[i] === " ") i++; };
  const num = () => { ws(); if (s[i] === "(") { i++; const v = expr(); ws(); i++; return v; } if (s[i] === "-") { i++; return -num(); } const m = /^\d*\.?\d+/.exec(s.slice(i)); if (!m) throw 0; i += m[0].length; return +m[0]; };
  const term = () => { let v = num(); for (ws(); s[i] === "*" || s[i] === "/"; ws()) { const o = s[i++], r = num(); v = o === "*" ? v * r : v / r; } return v; };
  const expr = () => { let v = term(); for (ws(); s[i] === "+" || s[i] === "-"; ws()) { const o = s[i++], r = term(); v = o === "+" ? v + r : v - r; } return v; };
  try { const v = expr(); ws(); return i === s.length && Number.isFinite(v) ? Math.round(v * 100) / 100 : null; } catch { return null; }
}
