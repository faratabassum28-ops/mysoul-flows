// Scoring rules (PRD s8). Kept as tiny pure functions so they are easy to test.
export const scoreOf = (planned, actual) => (actual <= planned ? 1 : 0);
export const combined = rows => { // total on time / total due. NEVER average the per-flow percentages
  const due = rows.reduce((a, r) => a + r.due, 0), on = rows.reduce((a, r) => a + r.onTime, 0);
  return due ? Math.round(100 * on / due) : null;
};
