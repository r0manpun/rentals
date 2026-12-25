// The record forms used by several pages.
import { useStore } from '../data/store.jsx'
import { FormButton } from './ui.jsx'
import { PRORATION, depositCap, depositSummary, moveOutPreview, roomStatus, tenancyStatus, validateTenancy } from '../domain/rent.js'
import { indexData, ledgers, EXPENSE_CLASSES } from '../domain/finance.js'
import { addDays, fmtDate, fmtMonth, monthStart, today } from '../domain/dates.js'

export const METHODS = ['bank transfer', 'cash', 'card', 'other'].map((m) => [m, m])
export const active = (list) => list.filter((x) => !x.archived_at)
const opts = (list, label) => list.map((x) => [x.id, label(x)])

export function useOptions() {
  const { data } = useStore(), ix = indexData(data)
  const roomLabel = (r) => `${ix.properties.get(r.property_id)?.name} – ${r.name}`
  const tenancyLabel = (t) => `${ix.tenants.get(t.tenant_id)?.full_name} – ${roomLabel(ix.rooms.get(t.room_id))}${tenancyStatus(t) === 'moved out' ? ' (moved out)' : ''}`
  return { ix, roomLabel, tenancyLabel, properties: opts(active(data.properties), (p) => p.name), tenants: opts(active(data.tenants), (t) => t.full_name),
    rooms: opts(active(data.rooms), roomLabel), tenancies: opts(active(data.tenancies), tenancyLabel), categories: opts(active(data.categories), (c) => c.name) }
}

const editProps = (record, label) => ({ label: record ? 'Edit' : label, variant: record ? 'ghost' : 'primary', title: record ? 'Edit' : label, initial: record || undefined })

export function PropertyForm({ record }) {
  const { save } = useStore()
  return <FormButton {...editProps(record, 'Add house')} onSubmit={(v) => save('properties', v, record?.id)} fields={[
    { name: 'name', label: 'House name or reference', required: true }, { name: 'added_on', label: 'Date added', type: 'date', value: today(), required: true },
    { name: 'address', label: 'Full address', type: 'textarea', required: true }, { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'floors', label: 'Number of floors', type: 'number', min: 0 }, { name: 'purchase_price', label: 'Purchase price (if bought)', type: 'money' },
    { name: 'landlord_name', label: 'Owner / landlord (if rented)' }, { name: 'notes', label: 'Notes and other information', type: 'textarea' }]} />
}

export function RoomForm({ record, propertyId }) {
  const { save } = useStore(), o = useOptions()
  return <FormButton {...editProps(record, 'Add room')} initial={record || { property_id: propertyId }} onSubmit={(v) => save('rooms', { ...v, capacity: v.shared ? v.capacity || 2 : 1 }, record?.id)} fields={[
    { name: 'property_id', label: 'House', type: 'select', options: o.properties, required: true }, { name: 'name', label: 'Room number or name', required: true },
    { name: 'monthly_rent', label: 'Standard monthly rent', type: 'money', required: true, hint: 'Changing this does not change existing tenancies.' },
    { name: 'type', label: 'Room type', type: 'select', value: 'single', options: ['single', 'double', 'ensuite', 'studio', 'shared'].map((x) => [x, x]) },
    { name: 'shared', label: 'Shared room (more than one tenant allowed)', type: 'checkbox' }, { name: 'capacity', label: 'Places (shared rooms)', type: 'number', min: 1, value: 1 },
    { name: 'maintenance', label: 'Under maintenance', type: 'checkbox', hint: 'Occupied / vacant is worked out from tenancies.' },
    { name: 'description', label: 'Description', type: 'textarea' }, { name: 'notes', label: 'Notes', type: 'textarea' }]} />
}

export function TenantForm({ record }) {
  const { save } = useStore()
  return <FormButton {...editProps(record, 'Register tenant')} onSubmit={(v) => save('tenants', v, record?.id)} fields={[
    { name: 'full_name', label: 'Full name', required: true }, { name: 'phone', label: 'Contact number', type: 'tel', required: true },
    { name: 'email', label: 'Email', type: 'email' }, { name: 'emergency_contact', label: 'Emergency contact (name and number)' },
    { name: 'address', label: 'Current / previous address', type: 'textarea' }, { name: 'id_details', label: 'Identification / right-to-rent check (optional)', type: 'textarea' },
    { name: 'notes', label: 'Notes', type: 'textarea' }]} />
}

/** Start a tenancy. With `from`, it is a room move: the old tenancy ends the day before. */
export function TenancyForm({ tenantId, from, label = 'New tenancy' }) {
  const { data, run, money } = useStore(), o = useOptions()
  const submit = async (v) => {
    const { deposit, ...t } = v
    const tenancy = { ...t, tenant_id: from?.tenant_id || t.tenant_id }
    if (from) {
      if (tenancy.start_date <= from.start_date) throw new Error('The move date must be after the current move-in date.')
      const ended = { ...from, end_date: addDays(tenancy.start_date, -1) }
      const problem = validateTenancy({ ...tenancy, id: 'new' }, { ...data, tenancies: data.tenancies.map((x) => (x.id === from.id ? ended : x)) })
      if (problem) throw new Error(problem)
    }
    await run(async (api) => {
      if (from) await api.update('tenancies', from.id, { end_date: addDays(tenancy.start_date, -1) })
      try {
        const [made] = await api.insert('tenancies', [tenancy])
        const old = from ? depositSummary(from.id, data) : null
        const held = old?.held || 0
        if (deposit > 0 || held > 0) await api.insert('deposits', [{ tenancy_id: made.id, expected: deposit || 0,
          scheme: old?.dep?.scheme || null, scheme_ref: old?.dep?.scheme_ref || null, protected_on: held ? old.dep?.protected_on || null : null }])
        // Deposit held and prepaid rent follow the tenant. No money changes hands, so this is not cash or income.
        const reason = 'Room move'
        if (held > 0) await api.insert('depositTxns', [
          { tenancy_id: from.id, type: 'transfer_out', amount: held, txn_date: tenancy.start_date, reason },
          { tenancy_id: made.id, type: 'transfer_in', amount: held, txn_date: tenancy.start_date, reason }])
        const credit = from ? moveOutPreview(from, data, addDays(tenancy.start_date, -1), data.settings.proration_method).credit : 0
        if (credit > 0) await api.insert('payments', [
          { tenancy_id: from.id, kind: 'transfer_out', amount: credit, paid_on: tenancy.start_date, method: 'other', notes: reason },
          { tenancy_id: made.id, kind: 'transfer_in', amount: credit, paid_on: tenancy.start_date, method: 'other', notes: reason }])
      } catch (e) { if (from) await api.update('tenancies', from.id, { end_date: from.end_date || null }); throw e }
    })
  }
  return <FormButton label={label} title={from ? 'Move to another room' : 'New tenancy'} variant={from ? 'ghost' : 'primary'} onSubmit={submit}
    initial={{ tenant_id: tenantId }} derive={(changed, v) => {
      if (changed !== 'room_id') return
      const r = o.ix.rooms.get(v.room_id)
      return r ? { agreed_rent: r.monthly_rent, deposit: data.settings.uk_checks ? Math.min(Number(r.monthly_rent), depositCap(r.monthly_rent)) : r.monthly_rent } : {}
    }}
    note={(v) => {
      const r = o.ix.rooms.get(v.room_id)
      if (!r) return null
      const over = data.settings.uk_checks && Number(v.deposit) > depositCap(v.agreed_rent)
      return <>Room standard rent: {money(r.monthly_rent)}. Currently {roomStatus(r, data).status}. {over && <strong className="text-amber-700">Deposit is above the England 5-week cap of {money(depositCap(v.agreed_rent))}.</strong>}</>
    }}
    fields={[
      ...(from ? [] : [{ name: 'tenant_id', label: 'Tenant', type: 'select', options: o.tenants, required: true }]),
      { name: 'room_id', label: 'Room', type: 'select', options: o.rooms, required: true },
      { name: 'start_date', label: from ? 'Date of move (first day in new room)' : 'Move-in date', type: 'date', value: today(), required: true },
      { name: 'expected_end', label: 'Expected move-out date', type: 'date' },
      { name: 'agreed_rent', label: 'Agreed monthly rent', type: 'money', required: true, hint: 'Filled from the room. Change it for this tenancy only.' },
      { name: 'deposit', label: 'Deposit expected', type: 'money' },
      { name: 'due_day', label: 'Rent due day of month', type: 'number', min: 1, max: 31, value: data.settings.default_due_day, required: true },
      { name: 'proration_method', label: 'Part-month calculation', type: 'select', value: data.settings.proration_method, options: Object.entries(PRORATION) },
      { name: 'notes', label: 'Notes', type: 'textarea' }]} />
}

export function PaymentForm({ tenancyId, chargeId, amount, label = 'Record payment', variant }) {
  const { data, save, money } = useStore(), o = useOptions()
  const open = (id) => ledgers(data).find((l) => l.tenancy.id === id)
  return <FormButton label={label} title="Record rent payment" variant={variant} initial={{ tenancy_id: tenancyId, charge_id: chargeId, amount }}
    onSubmit={(v) => save('payments', { ...v, kind: 'payment' })} derive={(n) => (n === 'tenancy_id' ? { charge_id: '' } : undefined)}
    validate={(v) => (!(v.amount > 0) ? 'Enter an amount above zero.' : null)}
    note={(v) => { const l = open(v.tenancy_id); return l ? `Owed now: ${money(l.outstanding)}${l.credit ? `, credit held: ${money(l.credit)}` : ''}. Anything extra is kept as credit.` : null }}
    fields={[
      { name: 'tenancy_id', label: 'Tenant', type: 'select', options: o.tenancies, required: true, full: true },
      { name: 'charge_id', label: 'For rental period', type: 'select', options: data.charges.filter((c) => !c.archived_at && c.amount > 0 && c.tenancy_id === (tenancyId || c.tenancy_id)).map((c) => [c.id, `${tenancyId ? '' : o.ix.tenants.get(o.ix.tenancies.get(c.tenancy_id)?.tenant_id)?.full_name + ' – '}${fmtMonth(c.charge_from)} (${money(c.amount)})`]), hint: 'Leave empty to pay the oldest debt first.' },
      { name: 'amount', label: 'Amount received', type: 'money', required: true }, { name: 'paid_on', label: 'Payment date', type: 'date', value: today(), required: true },
      { name: 'method', label: 'Payment method', type: 'select', value: 'bank transfer', options: METHODS, required: true },
      { name: 'reference', label: 'Transaction reference' }, { name: 'notes', label: 'Notes', type: 'textarea' }]} />
}

export function RentChangeForm({ tenancy }) {
  const { data, save } = useStore()
  return <FormButton label="Change rent" variant="ghost" onSubmit={(v) => save('rentChanges', { ...v, tenancy_id: tenancy.id, effective_from: monthStart(v.effective_from) })}
    note={(v) => {
      const last = data.rentChanges.filter((r) => r.tenancy_id === tenancy.id && !r.archived_at).map((r) => r.effective_from).sort().at(-1) || tenancy.start_date
      const early = v.effective_from && v.effective_from < String(+last.slice(0, 4) + 1) + last.slice(4)
      return <>Applies from the 1st of the chosen month. Earlier months keep the old rent.{data.settings.uk_checks && early && <strong className="block text-amber-700">Less than a year since {fmtDate(last)}. In England, increases are limited to once a year with 2 months' notice. Ignore this if you are correcting a mistake.</strong>}</>
    }}
    fields={[{ name: 'effective_from', label: 'From month', type: 'date', required: true }, { name: 'amount', label: 'New monthly rent', type: 'money', required: true }, { name: 'note', label: 'Reason / notice given', type: 'textarea' }]} />
}

export function ChargeForm({ tenancy }) {
  const { save } = useStore()
  return <FormButton label="Add charge or credit" variant="ghost"
    onSubmit={(v) => save('charges', { tenancy_id: tenancy.id, kind: v.kind, amount: v.kind === 'fee' ? v.amount : v.direction === 'add' ? v.amount : -v.amount, charge_from: v.date, charge_to: v.date, due_date: v.date, note: v.note })}
    validate={(v) => (!(v.amount > 0) ? 'Enter an amount above zero.' : null)}
    fields={[
      { name: 'kind', label: 'Type', type: 'select', required: true, value: 'adjustment', options: [['adjustment', 'Rent adjustment'], ['fee', 'Other charge (damage, lost key…)']] },
      { name: 'direction', label: 'Adjustment direction', type: 'select', value: 'reduce', options: [['reduce', 'Reduce what is owed (waive / credit)'], ['add', 'Add to what is owed']] },
      { name: 'amount', label: 'Amount', type: 'money', required: true }, { name: 'date', label: 'Date', type: 'date', value: today(), required: true },
      { name: 'note', label: 'Agreed reason', type: 'textarea', required: true }]} />
}

export function DepositTxnForm({ tenancy, label = 'Deposit entry' }) {
  const { data, save, money } = useStore()
  const d = depositSummary(tenancy.id, data)
  return <FormButton label={label} title="Deposit entry" variant="ghost" onSubmit={(v) => save('depositTxns', { ...v, tenancy_id: tenancy.id })}
    validate={(v) => !(v.amount > 0) ? 'Enter an amount above zero.' : v.type !== 'received' && v.amount > d.held ? `Only ${money(d.held)} is held.` : v.type === 'deduction' && !v.reason ? 'Give a reason for the deduction.' : null}
    note={() => `Expected ${money(d.expected)} · received ${money(d.received)} · deducted ${money(d.deducted)} · used for rent ${money(d.appliedToRent)} · refunded ${money(d.refunded)} · held ${money(d.held)}`}
    fields={[
      { name: 'type', label: 'What happened', type: 'select', required: true, value: d.due > 0 ? 'received' : 'refund', options: [['received', 'Deposit received'], ['deduction', 'Deduction / retained (becomes income)'], ['to_rent', 'Used to clear unpaid rent'], ['refund', 'Refunded to tenant']] },
      { name: 'amount', label: 'Amount', type: 'money', required: true, value: d.due || d.held || '' }, { name: 'txn_date', label: 'Date', type: 'date', value: today(), required: true },
      { name: 'method', label: 'Method', type: 'select', options: METHODS }, { name: 'reason', label: 'Reason / reference', type: 'textarea' }]} />
}

export function DepositDetailsForm({ tenancy }) {
  const { data, save } = useStore()
  const dep = data.deposits.find((d) => d.tenancy_id === tenancy.id)
  return <FormButton label="Protection details" variant="ghost" initial={dep} onSubmit={(v) => save('deposits', dep ? v : { ...v, tenancy_id: tenancy.id }, dep?.id)} fields={[
    { name: 'expected', label: 'Deposit expected', type: 'money', required: true }, { name: 'scheme', label: 'Protection scheme', type: 'select', options: ['Deposit Protection Service', 'MyDeposits', 'Tenancy Deposit Scheme', 'Not required'].map((x) => [x, x]) },
    { name: 'scheme_ref', label: 'Certificate reference' }, { name: 'protected_on', label: 'Date protected', type: 'date' }]} />
}

export function ExpenseForm({ record, propertyId }) {
  const { data, save, run } = useStore(), o = useOptions()
  return <FormButton {...editProps(record, 'Add expense')} initial={record || { property_id: propertyId }}
    validate={(v) => !(v.amount > 0) ? 'Enter an amount above zero.' : v.room_id && o.ix.rooms.get(v.room_id).property_id !== v.property_id ? 'That room is not in the chosen house.' : Number(v.returned_amount) + Number(v.written_off) > v.amount ? 'Returned plus written off is more than the amount.' : (v.returned_amount || v.written_off) && !v.returned_on ? 'Enter the date the deposit was returned or written off.' : null}
    onSubmit={async ({ file, ...v }) => run(async (api) => {
      const id = record ? (await api.update('expenses', record.id, v), record.id) : (await api.insert('expenses', [v]))[0].id
      if (file) await api.insert('documents', [{ entity_type: 'expense', entity_id: id, name: file.name, path: await api.upload(file, 'expense') }])
    })}
    fields={[
      { name: 'title', label: 'Title', required: true }, { name: 'category_id', label: 'Category', type: 'select', options: o.categories, required: true },
      { name: 'property_id', label: 'House (empty = whole business)', type: 'select', options: o.properties }, { name: 'room_id', label: 'Room (optional)', type: 'select', options: o.rooms },
      { name: 'amount', label: 'Amount', type: 'money', required: true }, { name: 'expense_date', label: 'Expense date', type: 'date', value: today(), required: true },
      { name: 'paid_on', label: 'Payment date (empty = not yet paid)', type: 'date', value: record ? '' : today() }, { name: 'method', label: 'Payment method', type: 'select', options: METHODS },
      { name: 'supplier', label: 'Supplier or recipient' }, { name: 'asset_treatment', label: 'Asset purchases: show in profit and loss as', type: 'select', options: [['expense', 'An expense now'], ['capital', 'An asset (kept out of profit)']], hint: `Default: ${data.settings.asset_treatment}. Only affects asset categories.` },
      ...(record && o.ix.categories.get(record.category_id)?.class === 'refundable_deposit' ? [{ name: 'returned_amount', label: 'Deposit returned to you', type: 'money' }, { name: 'written_off', label: 'Amount you will not get back', type: 'money' }, { name: 'returned_on', label: 'Date returned / written off', type: 'date' }] : []),
      { name: 'file', label: 'Receipt or invoice', type: 'file', accept: 'image/*,application/pdf' },
      { name: 'description', label: 'Description', type: 'textarea' }, { name: 'notes', label: 'Notes', type: 'textarea' }]} />
}

export function RecurringForm({ record, propertyId }) {
  const { save } = useStore(), o = useOptions()
  return <FormButton {...editProps(record, 'Add recurring bill')} initial={record || { property_id: propertyId }} onSubmit={(v) => save('recurring', v, record?.id)} fields={[
    { name: 'title', label: 'Title', required: true }, { name: 'category_id', label: 'Category', type: 'select', options: o.categories, required: true },
    { name: 'property_id', label: 'House (empty = whole business)', type: 'select', options: o.properties }, { name: 'amount', label: 'Monthly amount', type: 'money', required: true },
    { name: 'day_of_month', label: 'Due day of month', type: 'number', min: 1, max: 31, value: 1, required: true },
    { name: 'start_date', label: 'Starts', type: 'date', value: today(), required: true, hint: 'A past date creates the earlier bills too.' },
    { name: 'end_date', label: 'Ends', type: 'date' }, { name: 'supplier', label: 'Paid to' }]} />
}
export { EXPENSE_CLASSES }
