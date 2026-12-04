// The ONE place settings are resolved (PRD 3.7): Step -> Flow default -> Company default. Blank means "use the level above".
const has = v => v !== undefined && v !== null && v !== "";
const order = lv => [lv.step, lv.flow, lv.org];
export const resolveSetting = (key, lv) => order(lv).map(l => l?.[key]).find(has);
export const resolveGroup = (keys, lv) => { const l = order(lv).find(l => has(l?.[keys[0]])); return Object.fromEntries(keys.map(k => [k, l?.[k]])); }; // e.g. TAT value + unit travel together
