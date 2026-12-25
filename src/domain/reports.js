import { fmtDate, fmtMonth, maxDate, minDate, dayInMonth, monthsIn, today } from './dates.js'
import { sum } from './money.js'
import { depositSummary, roomStatus, tenancyStatus } from './rent.js'
import { indexData, ledgers, summarise } from './finance.js'

export const REPORTS = {
  rent_monthly: 'Monthly rental income', rent_annual: 'Annual rental income', exp_monthly: 'Monthly expenses', exp_annual: 'Annual expenses',
  pnl_house: 'House-by-house profit and loss', pnl_all: 'Overall profit and loss', cashflow: 'Cash flow', tenant_history: 'Tenant payment history',
  outstanding: 'Outstanding rent', deposits: 'Deposits', vacant: 'Vacant rooms', moves: 'Move-ins and move-outs',
}

// Column types: m = money, d = date, t = text
const col = (label, type = 't') => ({ label, type })
const totals = (columns, rows) => (rows.length ? columns.map((c, i) => (c.type === 'm' ? sum(rows, (r) => r[i]) : i === 0 ? 'Total' : '')) : null)
const make = (columns, rows, withTotals = true) => ({ columns, rows, total: withTotals ? totals(columns, rows) : null })

export function buildReport(id, data, { from, to, propertyId = '', tenantId = '' }) {
  const ix = indexData(data)
  const mine = (pid) => !propertyId || pid === propertyId
  const pname = (pid) => ix.properties.get(pid)?.name || 'Whole business'
  const info = (t) => { const room = ix.rooms.get(t.room_id); return { tenant: ix.tenants.get(t.tenant_id)?.full_name, room: room?.name, house: pname(room?.property_id), pid: room?.property_id } }
  const inRange = (d) => d >= from && d <= to
  const months = monthsIn(from, to).map((m) => ({ m, from: maxDate(m, from), to: minDate(dayInMonth(m, 31), to) }))
  const led = () => ledgers(data).filter((l) => mine(info(l.tenancy).pid) && (!tenantId || l.tenancy.tenant_id === tenantId))
  const expenses = data.expenses.filter((e) => !e.archived_at && mine(e.property_id) && inRange(e.expense_date))

  switch (id) {
    case 'rent_monthly':
      return make([col('Tenant'), col('House'), col('Room'), col('Month'), col('Charged', 'm'), col('Paid / credited', 'm'), col('Balance', 'm'), col('Status')],
        led().flatMap((l) => { const i = info(l.tenancy); return l.charges.filter((c) => inRange(c.period_start || c.charge_from) || inRange(c.charge_from))
          .map((c) => [i.tenant, i.house, i.room, fmtMonth(c.charge_from), c.paid + c.balance, c.paid, c.balance, c.status]) }))
    case 'rent_annual':
      return make([col('Month'), col('Rent charged', 'm'), col('Rent received', 'm'), col('Other income', 'm')],
        months.map((x) => { const s = summarise(data, { ...x, propertyId }); return [fmtMonth(x.m), s.rentCharged, s.rentReceived, s.otherIncome] }))
    case 'exp_monthly':
      return make([col('Date', 'd'), col('Title'), col('Category'), col('House'), col('Supplier'), col('Paid', 'd'), col('Amount', 'm')],
        expenses.sort((a, b) => a.expense_date.localeCompare(b.expense_date)).map((e) => [e.expense_date, e.title, ix.categories.get(e.category_id)?.name, pname(e.property_id), e.supplier || '', e.paid_on || '', Number(e.amount)]))
    case 'exp_annual': {
      const names = [...new Set(expenses.map((e) => ix.categories.get(e.category_id)?.name))].sort()
      return make([col('Month'), ...names.map((n) => col(n, 'm')), col('All', 'm')],
        months.map((x) => { const list = expenses.filter((e) => e.expense_date >= x.from && e.expense_date <= x.to)
          return [fmtMonth(x.m), ...names.map((n) => sum(list.filter((e) => ix.categories.get(e.category_id)?.name === n), (e) => e.amount)), sum(list, (e) => e.amount)] }))
    }
    case 'pnl_house': {
      const rows = data.properties.filter((p) => !p.archived_at && mine(p.id)).map((p) => { const s = summarise(data, { from, to, propertyId: p.id }); return [p.name, s.rentCharged, s.otherIncome, s.operating, s.net] })
      if (!propertyId) {
        const all = summarise(data, { from, to }), col5 = [all.rentCharged, all.otherIncome, all.operating, all.net]
        const rest = col5.map((v, i) => sum([v, -sum(rows, (r) => r[i + 1])]))
        if (rest.some((v) => v)) rows.push(['Business-wide (not tied to a house)', ...rest])
      }
      return make([col('House'), col('Rent income', 'm'), col('Other income', 'm'), col('Operating expenses', 'm'), col('Net profit/loss', 'm')], rows)
    }
    case 'pnl_all': {
      const s = summarise(data, { from, to, propertyId })
      return make([col('Description'), col('Amount', 'm')], [
        ['Total rent income', s.rentCharged], ['Other income', s.otherIncome], ['Total income', s.totalIncome],
        ...Object.entries(s.byCategory).map(([k, v]) => [k, v]), ['Total operating expenses', s.operating], [s.net >= 0 ? 'Net profit' : 'Net loss', s.net],
        ['— Memo: rent received', s.rentReceived], ['— Memo: rent outstanding', s.outstanding], ['— Memo: asset purchases kept out of profit', s.capital],
        ['— Memo: tenant deposits held', s.depositsHeld], ['— Memo: property deposits held by others', s.propertyDepositsHeld]], false)
    }
    case 'cashflow': {
      const s = summarise(data, { from, to, propertyId })
      return make([col('Description'), col('Money in', 'm'), col('Money out', 'm')], [
        ['Rent', s.rentReceived, s.rentRefunded], ['Tenant deposits', s.tenantDepositsIn, s.tenantDepositsOut], ['Other income', s.miscCash, 0],
        ['Expenses paid (including assets and property deposits)', 0, s.expensesPaid], ['Property deposits returned', s.depositsBack, 0], ['Net cash movement', s.netCash, 0]].map((r) => r), false)
    }
    case 'tenant_history':
      return make([col('Date', 'd'), col('Tenant'), col('House'), col('Room'), col('Type'), col('Method'), col('Reference'), col('Amount', 'm')],
        data.payments.filter((p) => !p.archived_at && inRange(p.paid_on)).sort((a, b) => a.paid_on.localeCompare(b.paid_on)).flatMap((p) => {
          const t = ix.tenancies.get(p.tenancy_id); if (!t) return []; const i = info(t)
          return mine(i.pid) && (!tenantId || t.tenant_id === tenantId) ? [[p.paid_on, i.tenant, i.house, i.room, p.kind, p.method || '', p.reference || '', (p.kind === 'refund' || p.kind === 'transfer_out' ? -1 : 1) * p.amount]] : []
        }))
    case 'outstanding':
      return make([col('Tenant'), col('House'), col('Room'), col('Oldest due', 'd'), col('Status'), col('Overdue', 'm'), col('Total owed', 'm')],
        led().filter((l) => l.outstanding > 0).map((l) => { const i = info(l.tenancy); return [i.tenant, i.house, i.room, l.charges.find((c) => c.balance > 0).due_date, tenancyStatus(l.tenancy), l.overdue, l.outstanding] }))
    case 'deposits':
      return make([col('Tenant'), col('House'), col('Room'), col('Status'), col('Expected', 'm'), col('Received', 'm'), col('Deducted', 'm'), col('Used for rent', 'm'), col('Refunded', 'm'), col('Held', 'm')],
        led().map((l) => { const i = info(l.tenancy), d = depositSummary(l.tenancy.id, data); return [i.tenant, i.house, i.room, d.status, d.expected, d.received, d.deducted, d.appliedToRent, d.refunded, d.held] }))
    case 'vacant':
      return make([col('House'), col('Room'), col('Type'), col('Status'), col('Vacant since', 'd'), col('Standard rent', 'm')],
        data.rooms.filter((r) => !r.archived_at && mine(r.property_id)).map((r) => ({ r, s: roomStatus(r, data).status })).filter((x) => x.s !== 'occupied').map(({ r, s }) => [
          pname(r.property_id), r.name, r.type || '', s, data.tenancies.filter((t) => t.room_id === r.id && !t.archived_at && t.end_date && t.end_date < today()).map((t) => t.end_date).sort().at(-1) || '', Number(r.monthly_rent)]))
    case 'moves':
      return make([col('Date', 'd'), col('Event'), col('Tenant'), col('House'), col('Room'), col('Agreed rent', 'm')],
        data.tenancies.filter((t) => !t.archived_at).flatMap((t) => { const i = info(t); if (!mine(i.pid)) return []
          return [['Move in', t.start_date], ['Move out', t.end_date]].filter(([, d]) => d && inRange(d)).map(([e, d]) => [d, e, i.tenant, i.house, i.room, Number(t.agreed_rent)]) })
          .sort((a, b) => a[0].localeCompare(b[0])), false)
    default:
      return make([], [])
  }
}

export const formatCell = (v, type, money) => (type === 'm' ? money(v) : type === 'd' ? (v ? fmtDate(v) : '') : String(v ?? ''))
