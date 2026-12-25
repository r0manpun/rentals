import { addDays, addMonths, dayInMonth, daysBetween, daysInMonth, maxDate, minDate, monthEnd, monthStart, today } from './dates.js'
import { fromPence, toPence, sum } from './money.js'

export const PRORATION = {
  calendar: 'Calendar month (monthly rent ÷ days in that month)',
  thirty: '30-day month (monthly rent ÷ 30)',
  annual: 'Annual daily rate (monthly rent × 12 ÷ 365)',
  none: 'No proration (any part month is charged in full)',
}

/** Rent for `days` days of the month containing `month`. A full month is always the full rent. */
export function prorate(monthly, month, days, method = 'calendar') {
  const dim = daysInMonth(month)
  if (days <= 0) return 0
  if (days >= dim || method === 'none') return Number(monthly)
  const p = toPence(monthly)
  const part = method === 'thirty' ? (p * Math.min(days, 30)) / 30
    : method === 'annual' ? (p * 12 * days) / 365
    : (p * days) / dim
  return fromPence(Math.min(p, Math.round(part)))
}

/** Agreed rent in force for a month, allowing for later rent changes. */
export function rentFor(tenancy, rentChanges, month) {
  const list = rentChanges
    .filter((r) => r.tenancy_id === tenancy.id && !r.archived_at && monthStart(r.effective_from) <= month)
    .sort((a, b) => a.effective_from.localeCompare(b.effective_from) || String(a.created_at).localeCompare(String(b.created_at)))
  return Number(list.length ? list.at(-1).amount : tenancy.agreed_rent)
}

/** Every rent charge a tenancy should have, from move-in up to the month containing `asOf`. */
export function expectedCharges(tenancy, rentChanges = [], asOf = today(), defaultMethod = 'calendar') {
  if (tenancy.archived_at) return []
  const out = []
  const last = tenancy.end_date ? minDate(monthStart(tenancy.end_date), monthStart(asOf)) : monthStart(asOf)
  for (let month = monthStart(tenancy.start_date); month <= last; month = addMonths(month, 1)) {
    const from = maxDate(tenancy.start_date, month)
    const to = tenancy.end_date ? minDate(tenancy.end_date, monthEnd(month)) : monthEnd(month)
    if (to < from) continue
    const days = daysBetween(from, to)
    out.push({
      tenancy_id: tenancy.id, kind: 'rent', period_start: month, charge_from: from, charge_to: to, days,
      amount: prorate(rentFor(tenancy, rentChanges, month), month, days, tenancy.proration_method || defaultMethod),
      due_date: maxDate(from, dayInMonth(month, tenancy.due_day || 1)),
    })
  }
  return out
}

/** Compare stored rent charges with what they should be. Manual adjustments and fees are left alone. */
export function diffCharges(stored, expected) {
  const rent = stored.filter((c) => c.kind === 'rent')
  const inserts = [], updates = []
  const keys = new Set()
  for (const e of expected) {
    const key = e.tenancy_id + e.period_start
    keys.add(key)
    const cur = rent.find((c) => c.tenancy_id + c.period_start === key)
    if (!cur) { inserts.push(e); continue }
    const changed = ['charge_from', 'charge_to', 'due_date', 'days'].some((f) => String(cur[f]) !== String(e[f]))
      || toPence(cur.amount) !== toPence(e.amount) || cur.archived_at
    if (changed) updates.push({ id: cur.id, patch: { ...e, archived_at: null } })
  }
  for (const c of rent) {
    if (!c.archived_at && !keys.has(c.tenancy_id + c.period_start)) updates.push({ id: c.id, patch: { archived_at: new Date().toISOString() } })
  }
  return { inserts, updates }
}

/**
 * Apply money to the charges of ONE tenancy.
 * A payment naming a charge pays that charge first; everything else pays the oldest charge first.
 * Negative adjustments and overpayments become credit. Refunds reduce credit.
 * `depositApplied` is deposit money moved onto rent.
 */
export function allocate(charges, payments, depositApplied = 0, asOf = today()) {
  const live = charges.filter((c) => !c.archived_at)
  const rows = live.filter((c) => toPence(c.amount) > 0)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .map((c) => ({ ...c, due: toPence(c.amount), got: 0 }))
  let pool = toPence(depositApplied) - live.reduce((t, c) => t + Math.min(0, toPence(c.amount)), 0)
  const give = (row, amt) => { const used = Math.max(0, Math.min(amt, row.due - row.got)); row.got += used; return amt - used }
  for (const p of payments.filter((p) => !p.archived_at)) {
    if (p.kind === 'refund' || p.kind === 'transfer_out') { pool -= toPence(p.amount); continue }
    const target = p.charge_id && rows.find((r) => r.id === p.charge_id)
    pool += target ? give(target, toPence(p.amount)) : toPence(p.amount)
  }
  for (const row of rows) if (pool > 0) pool = give(row, pool)
  // Refunding more than the available credit re-opens the newest paid charges.
  for (let i = rows.length - 1; i >= 0 && pool < 0; i--) {
    const take = Math.min(rows[i].got, -pool); rows[i].got -= take; pool += take
  }
  const result = rows.map(({ due, got, ...c }) => {
    const balance = due - got
    const status = balance === 0 ? 'paid' : c.due_date < asOf ? 'overdue' : got > 0 ? 'partial' : 'unpaid'
    return { ...c, paid: fromPence(got), balance: fromPence(balance), status }
  })
  return {
    charges: result,
    charged: sum(live, (c) => c.amount),
    received: sum(payments.filter((p) => !p.archived_at), (p) => (p.kind === 'refund' || p.kind === 'transfer_out' ? -p.amount : p.amount)),
    outstanding: sum(result, (c) => c.balance),
    overdue: sum(result.filter((c) => c.status === 'overdue'), (c) => c.balance),
    credit: fromPence(Math.max(0, pool)),
  }
}

/** What happens if the tenant's final chargeable day is `finalDate`. Nothing is saved. */
export function moveOutPreview(tenancy, data, finalDate, defaultMethod = 'calendar') {
  const stored = data.charges.filter((c) => c.tenancy_id === tenancy.id)
  const expected = expectedCharges({ ...tenancy, end_date: finalDate }, data.rentChanges, finalDate, defaultMethod)
  const charges = [...expected.map((e) => ({ ...e, id: stored.find((s) => s.kind === 'rent' && s.period_start === e.period_start)?.id || e.period_start })),
    ...stored.filter((c) => c.kind !== 'rent')]
  const a = allocate(charges, data.payments.filter((p) => p.tenancy_id === tenancy.id), depositSummary(tenancy.id, data).appliedToRent, finalDate)
  return { ...a, finalRentCharge: expected.at(-1) }
}

export function depositSummary(tenancyId, data) {
  const dep = data.deposits.find((d) => d.tenancy_id === tenancyId && !d.archived_at)
  const tx = data.depositTxns.filter((t) => t.tenancy_id === tenancyId && !t.archived_at)
  const of = (type) => sum(tx.filter((t) => t.type === type), (t) => t.amount)
  const expected = Number(dep?.expected || 0)
  const movedIn = of('transfer_in'), movedOut = of('transfer_out')
  const received = sum([of('received'), movedIn]), refunded = of('refund'), deducted = of('deduction'), appliedToRent = of('to_rent')
  const held = fromPence(toPence(received) - toPence(refunded) - toPence(deducted) - toPence(appliedToRent) - toPence(movedOut))
  const due = fromPence(Math.max(0, toPence(expected) - toPence(received)))
  const status = movedOut > 0 && held === 0 ? 'moved to new room' : received === 0 ? (expected > 0 ? 'not received' : 'none')
    : held > 0 ? (refunded + deducted + appliedToRent > 0 ? 'part settled' : due > 0 ? 'part received' : 'held')
    : refunded === 0 ? 'retained' : deducted + appliedToRent > 0 ? 'part refunded' : 'refunded'
  return { dep, tx, expected, received, refunded, deducted, appliedToRent, held, due, status,
    firstReceived: tx.filter((t) => t.type === 'received' || t.type === 'transfer_in').map((t) => t.txn_date).sort()[0] }
}

export function tenancyStatus(t, asOf = today()) {
  if (t.end_date && t.end_date < asOf) return 'moved out'
  if (t.start_date > asOf) return 'upcoming'
  if (t.end_date || t.notice_date) return 'leaving'
  return 'active'
}

const overlaps = (a, b) => a.start_date <= (b.end_date || '9999-12-31') && b.start_date <= (a.end_date || '9999-12-31')

/** Returns an error message, or null if the tenancy is allowed. */
export function validateTenancy(t, data) {
  if (t.end_date && t.end_date < t.start_date) return 'The move-out date is before the move-in date.'
  const others = data.tenancies.filter((o) => o.id !== t.id && !o.archived_at && overlaps(o, t))
  if (others.some((o) => o.tenant_id === t.tenant_id)) return 'This tenant already has a tenancy covering these dates.'
  const room = data.rooms.find((r) => r.id === t.room_id)
  if (!room) return 'Choose a room.'
  const limit = room.shared ? Math.max(1, Number(room.capacity || 1)) : 1
  const same = others.filter((o) => o.room_id === t.room_id)
  // Peak number of existing occupants on any day of the new tenancy
  const starts = [t.start_date, ...same.map((o) => o.start_date).filter((d) => d > t.start_date && d <= (t.end_date || '9999-12-31'))]
  const peak = Math.max(0, ...starts.map((d) => same.filter((o) => o.start_date <= d && (o.end_date || '9999-12-31') >= d).length))
  return peak >= limit ? 'This room is already occupied for some of these dates.' : null
}

export function roomStatus(room, data, asOf = today()) {
  const occupants = data.tenancies.filter((t) => t.room_id === room.id && !t.archived_at && t.start_date <= asOf && (!t.end_date || t.end_date >= asOf))
  return { status: occupants.length ? 'occupied' : room.maintenance ? 'maintenance' : 'vacant', occupants }
}

/** UK (England) deposit cap: 5 weeks' rent, or 6 weeks when annual rent is £50,000 or more. */
export function depositCap(monthly) {
  const annual = toPence(monthly) * 12
  return fromPence(Math.floor((annual * (annual >= 5000000 ? 6 : 5)) / 52))
}
export const nextDay = (s) => addDays(s, 1)
