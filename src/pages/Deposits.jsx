import { Link } from 'react-router-dom'
import { useStore } from '../data/store.jsx'
import { Badge, Card, PageTitle, Stat, Table } from '../components/ui.jsx'
import { DepositDetailsForm, DepositTxnForm, ExpenseForm, active, useOptions } from '../components/forms.jsx'
import { depositSummary, tenancyStatus } from '../domain/rent.js'
import { fmtDate } from '../domain/dates.js'
import { sum } from '../domain/money.js'

export default function Deposits() {
  const { data, money } = useStore(), o = useOptions()
  const rows = active(data.tenancies).map((t) => ({ id: t.id, t, name: o.ix.tenants.get(t.tenant_id)?.full_name, ...depositSummary(t.id, data) }))
  const paidOut = active(data.expenses).filter((e) => o.ix.categories.get(e.category_id)?.class === 'refundable_deposit')
  const still = (e) => Number(e.amount) - Number(e.returned_amount || 0) - Number(e.written_off || 0)
  const lastDate = (r, type) => r.tx.filter((x) => x.type === type).map((x) => x.txn_date).sort().at(-1)
  return (<>
    <PageTitle title="Deposits" sub="Held deposits are money you owe back. They are not income." />
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Stat label="Tenant deposits held (liability)" value={money(sum(rows, (r) => r.held))} /><Stat label="Still to collect" value={money(sum(rows.filter((r) => tenancyStatus(r.t) !== 'moved out'), (r) => r.due))} /><Stat label="Your deposits with landlords" value={money(sum(paidOut, still))} /></div>
    <Card title="Tenant deposits" className="mb-4"><Table rows={rows} empty="Deposits appear when tenancies are created." search={(r) => r.name} columns={[
      ['Tenant', (r) => <><Link className="text-teal-700 underline" to={`/tenants/${r.t.tenant_id}`}>{r.name}</Link><span className="block text-xs text-slate-500">{o.roomLabel(o.ix.rooms.get(r.t.room_id))}</span></>],
      ['Status', (r) => <Badge>{r.status}</Badge>], ['Expected', (r) => money(r.expected), true],
      ['Received', (r) => <>{money(r.received)}<span className="block text-xs text-slate-500">{fmtDate(r.firstReceived)}</span></>, true], ['Outstanding', (r) => money(r.due), true],
      ['Deducted / used', (r) => <>{money(r.deducted + r.appliedToRent)}<span className="block max-w-48 whitespace-normal text-xs text-slate-500">{r.tx.filter((x) => x.type === 'deduction' || x.type === 'to_rent').map((x) => x.reason).filter(Boolean).join('; ')}</span></>, true],
      ['Refunded', (r) => <>{money(r.refunded)}<span className="block text-xs text-slate-500">{lastDate(r, 'refund') && fmtDate(lastDate(r, 'refund'))}</span></>, true], ['Held', (r) => money(r.held), true],
      ['Protected', (r) => r.dep?.protected_on ? fmtDate(r.dep.protected_on) : '—'],
      ['', (r) => <div className="flex gap-1"><DepositTxnForm tenancy={r.t} label={tenancyStatus(r.t) === 'moved out' && r.held > 0 ? 'Settle' : 'Entry'} /><DepositDetailsForm tenancy={r.t} /></div>]]} /></Card>
    <Card title="Deposits paid to property owners" actions={<ExpenseForm />}><Table rows={paidOut} empty='Record one as an expense with category "House deposit paid".' columns={[
      ['Title', (e) => e.title], ['House', (e) => o.ix.properties.get(e.property_id)?.name || 'Business'], ['Paid', (e) => fmtDate(e.paid_on)], ['Amount', (e) => money(e.amount), true],
      ['Returned', (e) => money(e.returned_amount), true], ['Lost', (e) => money(e.written_off), true], ['Still held', (e) => money(still(e)), true], ['', (e) => <ExpenseForm record={e} />]]} /></Card>
  </>)
}
