import { addMonths, dayInMonth, daysBetween, maxDate, minDate, monthStart, monthsIn, today } from './dates.js'
import { fromPence, sum, toPence } from './money.js'
import { allocate, depositSummary } from './rent.js'

export const EXPENSE_CLASSES = { operating: 'Operating expense', property: 'Property payment (landlord rent etc.)', asset: 'Asset purchase', refundable_deposit: 'Refundable deposit paid' }

/** Lookup helpers: which property does a record belong to? */
export function indexData(data) {
  const by = (list) => new Map(list.map((x) => [x.id, x]))
  const rooms = by(data.rooms), tenancies = by(data.tenancies), tenants = by(data.tenants), properties = by(data.properties), categories = by(data.categories)
  const propertyOfTenancy = (id) => rooms.get(tenancies.get(id)?.room_id)?.property_id
  return { rooms, tenancies, tenants, properties, categories, propertyOfTenancy }
}

export function ledgers(data, asOf = today()) {
  return data.tenancies.filter((t) => !t.archived_at).map((t) => ({
    tenancy: t,
    ...allocate(data.charges.filter((c) => c.tenancy_id === t.id), data.payments.filter((p) => p.tenancy_id === t.id), depositSummary(t.id, data).appliedToRent, asOf),
  }))
}

export function expenseTreatment(e, category, settings) {
  const cls = category?.class || 'operating'
  if (cls === 'refundable_deposit') return 'refundable_deposit'
  if (cls === 'asset') return (e.asset_treatment || settings.asset_treatment || 'expense') === 'capital' ? 'capital' : 'expense'
  return 'expense'
}

export function firstDate(data) {
  const d = [...data.charges.map((c) => c.charge_from), ...data.expenses.map((e) => e.expense_date),
    ...data.otherIncome.map((i) => i.received_on), ...data.payments.map((p) => p.paid_on), ...data.depositTxns.map((t) => t.txn_date)].filter(Boolean).sort()
  return d[0] || monthStart(today())
}

/** Accrual P&L plus cash flow for a date range, for one property or the whole business. */
export function summarise(data, { from, to, propertyId = '' }) {
  const ix = indexData(data)
  const live = (list) => list.filter((x) => !x.archived_at)
  const inRange = (d) => d && d >= from && d <= to
  const mine = (pid) => !propertyId || pid === propertyId
  const tenancyMine = (id) => mine(ix.propertyOfTenancy(id))

  // A charge spanning the edge of the range is shared out by days.
  let rentCharged = 0, fees = 0
  for (const c of live(data.charges)) {
    if (!tenancyMine(c.tenancy_id)) continue
    const a = c.charge_from, b = c.charge_to || c.charge_from
    const lo = maxDate(a, from), hi = minDate(b, to)
    if (lo > hi) continue
    const share = Math.round((toPence(c.amount) * daysBetween(lo, hi)) / daysBetween(a, b))
    if (c.kind === 'fee') fees += share; else rentCharged += share
  }
  rentCharged = fromPence(rentCharged); fees = fromPence(fees)

  const payments = live(data.payments).filter((p) => tenancyMine(p.tenancy_id) && inRange(p.paid_on))
  const dtx = live(data.depositTxns).filter((t) => tenancyMine(t.tenancy_id) && inRange(t.txn_date))
  const dtype = (k) => sum(dtx.filter((t) => t.type === k), (t) => t.amount)
  const misc = live(data.otherIncome).filter((i) => mine(i.property_id) && inRange(i.received_on))
  const retained = dtype('deduction')
  const otherIncome = sum([fees, retained, sum(misc, (i) => i.amount)])

  const expenses = live(data.expenses).filter((e) => mine(e.property_id))
  const byCategory = {}
  let operating = 0, capital = 0, depositsOut = 0, depositsBack = 0, cashOut = 0
  for (const e of expenses) {
    const cat = ix.categories.get(e.category_id)
    const treat = expenseTreatment(e, cat, data.settings)
    if (inRange(e.expense_date)) {
      if (treat === 'expense') { operating += toPence(e.amount); const n = cat?.name || 'Other'; byCategory[n] = fromPence(toPence(byCategory[n]) + toPence(e.amount)) }
      if (treat === 'capital') capital += toPence(e.amount)
      if (treat === 'refundable_deposit') depositsOut += toPence(e.amount)
    }
    if (inRange(e.returned_on)) {
      depositsBack += toPence(e.returned_amount)
      // Part of a property deposit that will never come back is a real cost.
      if (toPence(e.written_off)) { operating += toPence(e.written_off); byCategory['Deposit not returned'] = fromPence(toPence(byCategory['Deposit not returned']) + toPence(e.written_off)) }
    }
    if (inRange(e.paid_on)) cashOut += toPence(e.amount)
  }
  operating = fromPence(operating)

  const rentReceived = sum(payments.filter((p) => p.kind === 'payment'), (p) => p.amount)
  const rentRefunded = sum(payments.filter((p) => p.kind === 'refund'), (p) => p.amount)
  const miscCash = sum(misc, (i) => i.amount)
  const cashIn = sum([rentReceived, dtype('received'), miscCash, fromPence(depositsBack)])
  const paidOut = sum([fromPence(cashOut), rentRefunded, dtype('refund')])

  const led = ledgers(data).filter((l) => tenancyMine(l.tenancy.id))
  const openCharges = led.flatMap((l) => l.charges).filter((c) => c.kind === 'rent' || c.kind === 'fee').filter((c) => c.due_date <= to)
  const totalIncome = sum([rentCharged, otherIncome])
  const net = fromPence(toPence(totalIncome) - toPence(operating))

  // Balances "as at" the end date
  const upto = (d) => d && d <= to
  const sign = { received: 1, refund: -1, deduction: -1, to_rent: -1, transfer_in: 1, transfer_out: -1 }
  const depositsHeld = sum(live(data.depositTxns).filter((t) => tenancyMine(t.tenancy_id) && upto(t.txn_date)), (t) => sign[t.type] * t.amount)
  const propertyDepositsHeld = sum(expenses.filter((e) => ix.categories.get(e.category_id)?.class === 'refundable_deposit' && upto(e.expense_date)),
    (e) => e.amount - (upto(e.returned_on) ? Number(e.returned_amount || 0) + Number(e.written_off || 0) : 0))

  return {
    rentCharged, rentReceived, rentRefunded, otherIncome, totalIncome, operating, byCategory, net,
    profit: Math.max(0, net), loss: Math.max(0, -net),
    capital: fromPence(capital), depositsOut: fromPence(depositsOut), depositsBack: fromPence(depositsBack),
    tenantDepositsIn: dtype('received'), tenantDepositsOut: dtype('refund'), miscCash, expensesPaid: fromPence(cashOut),
    cashIn, cashOut: paidOut, netCash: fromPence(toPence(cashIn) - toPence(paidOut)),
    unpaidBills: sum(expenses.filter((e) => !e.paid_on && upto(e.expense_date)), (e) => e.amount),
    outstanding: sum(openCharges, (c) => c.balance), overdue: sum(openCharges.filter((c) => c.status === 'overdue'), (c) => c.balance),
    depositsHeld, propertyDepositsHeld,
  }
}

export function monthlySeries(data, { from, to, propertyId }) {
  const months = monthsIn(from, to).slice(-60)
  return months.map((m) => {
    const s = summarise(data, { from: maxDate(m, from), to: minDate(dayInMonth(m, 31), to), propertyId })
    return { month: m, income: s.totalIncome, expenses: s.operating, profit: s.net, received: s.rentReceived, cashIn: s.cashIn, cashOut: s.cashOut }
  })
}

/** Recurring bills that should exist by `asOf` but don't yet. */
export function dueRecurring(data, asOf = today()) {
  const out = []
  for (const r of data.recurring.filter((r) => !r.archived_at)) {
    for (let m = monthStart(r.start_date); m <= asOf; m = addMonths(m, 1)) {
      const date = dayInMonth(m, r.day_of_month)
      if (date < r.start_date || date > asOf || (r.end_date && date > r.end_date)) continue
      if (data.expenses.some((e) => e.recurring_id === r.id && e.recurring_month === m)) continue
      out.push({ recurring_id: r.id, recurring_month: m, title: r.title, category_id: r.category_id, property_id: r.property_id || null, amount: r.amount, expense_date: date, supplier: r.supplier || null })
    }
  }
  return out
}
