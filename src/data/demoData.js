// Fictional sample data, dated relative to today so the demo always looks current.
import { addMonths, addDays, dayInMonth, monthStart, today } from '../domain/dates.js'
import { expectedCharges } from '../domain/rent.js'
import { dueRecurring } from '../domain/finance.js'

export function demoData() {
  const now = today(), m = (n) => addMonths(monthStart(now), n), stamp = new Date().toISOString()
  const row = (id, o) => ({ id, created_at: stamp, archived_at: null, ...o })
  const categories = [['House deposit paid', 'refundable_deposit'], ['Property rent paid to landlord', 'property'], ['Repairs and maintenance', 'operating'], ['Electricity', 'operating'], ['Water', 'operating'], ['Gas', 'operating'], ['Internet', 'operating'], ['Cleaning', 'operating'], ['Electronics', 'asset'], ['Furniture', 'asset'], ['Appliances', 'asset'], ['Kitchen equipment', 'asset'], ['Building improvements', 'asset'], ['Other expenses', 'operating']]
    .map(([name, cls], i) => row('c' + i, { name, class: cls }))
  const properties = [
    row('pA', { name: 'House A', address: '12 Sample Street, Exampletown', floors: 2, added_on: m(-8), landlord_name: 'Example Lettings Ltd' }),
    row('pB', { name: 'House B', address: '4 Placeholder Road, Exampletown', floors: 3, added_on: m(-8) }),
  ]
  const rooms = [['r1', 'pA', 'Room 1', 650, 'double'], ['r2', 'pA', 'Room 2', 550, 'single'], ['r3', 'pA', 'Room 3', 500, 'single'], ['r4', 'pB', 'Room 1', 700, 'double'], ['r5', 'pB', 'Room 2', 600, 'double']]
    .map(([id, property_id, name, monthly_rent, type]) => row(id, { property_id, name, monthly_rent, type, shared: false, capacity: 1, maintenance: id === 'r5' }))
  const people = ['Alex Sample', 'Jordan Example', 'Sam Demo', 'Priya Placeholder']
  const tenants = people.map((full_name, i) => row('t' + i, { full_name, phone: '07700 90000' + i, email: full_name.split(' ')[0].toLowerCase() + '@example.com' }))
  const tenancy = (i, room_id, start_date, agreed_rent, extra = {}) => row('n' + i, { tenant_id: 't' + i, room_id, start_date, agreed_rent, due_day: 1, ...extra })
  const tenancies = [tenancy(0, 'r1', m(-6), 650), tenancy(1, 'r2', addDays(m(-4), 14), 550), tenancy(2, 'r3', m(-5), 480, { expected_end: addDays(now, 20) }), tenancy(3, 'r4', m(-7), 700, { end_date: addDays(m(-1), 14) })]
  const charges = tenancies.flatMap((t) => expectedCharges(t, [], now).map((c) => row(`${t.id}-${c.period_start}`, c)))
  const payments = []
  for (const c of charges) {
    const current = c.period_start === m(0)
    if ((current && c.tenancy_id === 'n1') || (c.period_start >= m(-1) && c.tenancy_id === 'n2' && current)) continue
    payments.push(row('pay-' + c.id, { tenancy_id: c.tenancy_id, kind: 'payment', amount: current && c.tenancy_id === 'n2' ? 200 : c.amount, paid_on: c.due_date > now ? now : c.due_date, method: 'bank transfer' }))
  }
  const deposits = tenancies.map((t, i) => row('d' + i, { tenancy_id: t.id, expected: t.agreed_rent, protected_on: i === 1 ? null : addDays(t.start_date, 5), scheme: i === 1 ? null : 'Deposit Protection Service' }))
  const tx = (id, tenancy_id, type, amount, txn_date, reason) => row(id, { tenancy_id, type, amount, txn_date, reason })
  const depositTxns = [...tenancies.map((t, i) => tx('dx' + i, t.id, 'received', t.agreed_rent, t.start_date)),
    tx('dx8', 'n3', 'deduction', 100, addDays(m(-1), 18), 'Damaged desk'), tx('dx9', 'n3', 'refund', 600, addDays(m(-1), 20))]
  const rec = (id, title, category_id, property_id, amount, day_of_month) => row(id, { title, category_id, property_id, amount, day_of_month, start_date: m(-6) })
  const recurring = [rec('x1', 'Rent to landlord, House A', 'c1', 'pA', 900, 1), rec('x2', 'Broadband, House A', 'c6', 'pA', 35, 5), rec('x3', 'Broadband, House B', 'c6', 'pB', 35, 5)]
  const exp = (id, title, category_id, property_id, amount, date) => row(id, { title, category_id, property_id, amount, expense_date: date, paid_on: date, method: 'card' })
  const expenses = [exp('e1', 'House deposit', 'c0', 'pA', 900, m(-6)), exp('e2', 'Boiler repair', 'c2', 'pA', 150, dayInMonth(m(-2), 12)), exp('e3', 'Electricity bill', 'c3', 'pB', 120, dayInMonth(m(-1), 8)), exp('e4', 'Beds and desks', 'c9', 'pB', 480, dayInMonth(m(-4), 3))]
  for (const e of dueRecurring({ recurring, expenses }, now)) expenses.push(row('rec-' + e.recurring_id + e.recurring_month, { ...e, paid_on: e.expense_date, method: 'bank transfer' }))
  const compliance = [row('k1', { property_id: 'pA', type: 'Gas safety certificate', expires_on: addDays(now, 25) }), row('k2', { property_id: 'pB', type: 'Electrical report (EICR)', expires_on: addDays(now, 700) })]
  return { categories, properties, rooms, tenants, tenancies, charges, payments, deposits, depositTxns, recurring, expenses, compliance }
}
