import { addDays, addMonths, dayInMonth, fmtDate, monthStart, today } from './dates.js'
import { fmtMoney } from './money.js'
import { depositSummary, tenancyStatus } from './rent.js'
import { indexData, ledgers } from './finance.js'

export const REMINDER_TYPES = { rent_due: 'Upcoming rent due dates', overdue: 'Overdue rent', move_out: 'Expected move-outs and tenancy end dates', deposit: 'Outstanding deposits and deposit protection', recurring: 'Upcoming recurring expenses and unpaid bills', compliance: 'Safety certificates and licences expiring' }

export function reminders(data, asOf = today()) {
  const on = (k) => data.settings.reminders?.[k] !== false
  const ahead = Number(data.settings.reminder_days || 7)
  const ix = indexData(data), out = []
  const name = (t) => ix.tenants.get(t.tenant_id)?.full_name || 'Tenant'
  const money = (v) => fmtMoney(v, data.settings.currency)
  const add = (type, key, level, text, link) => on(type) && out.push({ type, key: `${type}:${key}`, level, text, link })
  for (const l of ledgers(data, asOf)) {
    const t = l.tenancy, link = `/tenants/${t.tenant_id}`
    if (l.overdue > 0) add('overdue', `${t.id}:${l.overdue}`, 'bad', `${name(t)} owes ${money(l.overdue)} overdue rent`, link)
    for (const c of l.charges.filter((c) => c.balance > 0 && c.due_date >= asOf && c.due_date <= addDays(asOf, ahead)))
      add('rent_due', c.id, 'info', `${name(t)}: ${money(c.balance)} due ${fmtDate(c.due_date)}`, link)
    // Next month's rent isn't charged yet, so look ahead from the due day
    const next = addMonths(monthStart(asOf), 1), due = dayInMonth(next, t.due_day || 1)
    if (due <= addDays(asOf, ahead) && (!t.end_date || t.end_date >= due)) add('rent_due', `${t.id}:${next}`, 'info', `${name(t)}: next rent due ${fmtDate(due)}`, link)
    const status = tenancyStatus(t, asOf)
    const leave = t.end_date || t.expected_end
    if (leave && status !== 'moved out' && leave <= addDays(asOf, 30)) add('move_out', t.id + leave, 'warn', `${name(t)} ${t.end_date ? 'moves out' : 'is expected to leave'} ${fmtDate(leave)}`, link)
    const d = depositSummary(t.id, data)
    if (d.due > 0 && status !== 'moved out') add('deposit', `${t.id}:due`, 'warn', `${name(t)}: ${money(d.due)} deposit still to be received`, link)
    if (data.settings.uk_checks && d.firstReceived && d.held > 0 && !d.dep?.protected_on && status !== 'moved out')
      add('deposit', `${t.id}:protect`, 'bad', `${name(t)}: record deposit protection (due by ${fmtDate(addDays(d.firstReceived, 30))})`, '/deposits')
    if (status === 'moved out' && d.held > 0) add('deposit', `${t.id}:settle`, 'bad', `${name(t)} has moved out: ${money(d.held)} deposit needs settling`, link)
  }
  for (const r of data.recurring.filter((r) => !r.archived_at)) {
    let date = dayInMonth(asOf, r.day_of_month)
    if (date <= asOf) date = dayInMonth(addMonths(asOf, 1), r.day_of_month)
    if (date >= r.start_date && date <= addDays(asOf, ahead) && (!r.end_date || date <= r.end_date)) add('recurring', r.id + date, 'info', `${r.title} (${money(r.amount)}) due ${fmtDate(date)}`, '/expenses')
  }
  const unpaid = data.expenses.filter((e) => !e.archived_at && !e.paid_on && e.expense_date <= asOf)
  if (unpaid.length) add('recurring', `unpaid:${unpaid.length}`, 'warn', `${unpaid.length} expense(s) recorded but not marked as paid`, '/expenses')
  for (const c of data.compliance.filter((c) => !c.archived_at && c.expires_on <= addDays(asOf, 60)))
    add('compliance', c.id + c.expires_on, c.expires_on < asOf ? 'bad' : 'warn', `${c.type} for ${ix.properties.get(c.property_id)?.name} ${c.expires_on < asOf ? 'expired' : 'expires'} ${fmtDate(c.expires_on)}`, `/properties/${c.property_id}`)
  return out
}
