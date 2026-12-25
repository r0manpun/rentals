// All dates are 'YYYY-MM-DD' strings handled in UTC so time zones never shift a day.
export const toDate = (s) => new Date(s + 'T00:00:00Z')
export const iso = (d) => d.toISOString().slice(0, 10)
export const today = () => { const n = new Date(); return iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))) }
export const addDays = (s, n) => { const d = toDate(s); d.setUTCDate(d.getUTCDate() + n); return iso(d) }
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000) + 1 // inclusive
export const daysInMonth = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0)).getUTCDate()
export const monthStart = (s) => s.slice(0, 7) + '-01'
export const monthEnd = (s) => s.slice(0, 7) + '-' + String(daysInMonth(s)).padStart(2, '0')
export const addMonths = (s, n) => { const d = toDate(monthStart(s)); d.setUTCMonth(d.getUTCMonth() + n); return iso(d) }
export const dayInMonth = (month, day) => month.slice(0, 7) + '-' + String(Math.min(day, daysInMonth(month))).padStart(2, '0')
export const monthsIn = (from, to) => { const out = []; for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) out.push(m); return out }
export const maxDate = (a, b) => (a > b ? a : b)
export const minDate = (a, b) => (a < b ? a : b)
export const fmtDate = (s) => (s ? toDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—')
export const fmtMonth = (s) => toDate(monthStart(s)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
// UK tax year runs 6 April to 5 April. taxYear(2026) = 2026/27
export const taxYear = (y) => ({ from: `${y}-04-06`, to: `${y + 1}-04-05` })
