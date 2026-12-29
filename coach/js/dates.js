// Local-calendar dates as 'YYYY-MM-DD' strings, so time zones never shift a session.
const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const today = () => iso(new Date());
/** 0 = Monday … 6 = Sunday */
export const weekday = s => (toDate(s).getDay() + 6) % 7;
export const weekStart = s => addDays(s, -weekday(s));
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const makeDate = (y, m, d) => {
  const x = new Date(y, m - 1, d);
  return x.getMonth() === m - 1 && x.getDate() === d ? iso(x) : null;
};
