import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../data/store.jsx'
import { Badge, Card, PageTitle, Select, Stat, Table } from '../components/ui.jsx'
import { PaymentForm, useOptions } from '../components/forms.jsx'
import { ledgers } from '../domain/finance.js'
import { fmtDate, fmtMonth, today } from '../domain/dates.js'
import { sum } from '../domain/money.js'

export default function Payments() {
  const { data, money } = useStore(), o = useOptions()
  const [f, setF] = useState({ house: '', room: '', tenant: '', month: '', year: today().slice(0, 4), status: '' })
  const set = (k) => (v) => setF({ ...f, [k]: v, ...(k === 'house' ? { room: '' } : {}) })
  const all = ledgers(data).flatMap((l) => {
    const room = o.ix.rooms.get(l.tenancy.room_id)
    const pays = data.payments.filter((p) => p.tenancy_id === l.tenancy.id && !p.archived_at && (p.kind === 'payment' || p.kind === 'transfer_in'))
    return l.charges.map((c) => ({ ...c, room, tenancy: l.tenancy, name: o.ix.tenants.get(l.tenancy.tenant_id)?.full_name, linked: pays.filter((p) => p.charge_id === c.id || (!p.charge_id && p.paid_on.slice(0, 7) === c.charge_from.slice(0, 7))) }))
  })
  const rows = all.filter((r) => (!f.house || r.room.property_id === f.house) && (!f.room || r.room.id === f.room) && (!f.tenant || r.tenancy.tenant_id === f.tenant)
    && (!f.year || r.charge_from.startsWith(f.year)) && (!f.month || r.charge_from.slice(5, 7) === f.month)
    && (!f.status || (f.status === 'owing' ? r.balance > 0 : r.status === f.status)))
    .sort((a, b) => b.charge_from.localeCompare(a.charge_from) || a.name.localeCompare(b.name))
  const owing = Object.values(all.filter((r) => r.balance > 0).reduce((m, r) => {
    const x = (m[r.tenancy.id] ||= { id: r.tenancy.id, tenant_id: r.tenancy.tenant_id, name: r.name, room: o.roomLabel(r.room), owed: [], overdue: [] })
    x.owed.push(r.balance); if (r.status === 'overdue') x.overdue.push(r.balance); return m
  }, {}))
  const years = [...new Set([today().slice(0, 4), ...all.map((r) => r.charge_from.slice(0, 4))])].sort().reverse()
  const tenantLink = (r) => <Link className="text-teal-700 underline" to={`/tenants/${r.tenant_id || r.tenancy.tenant_id}`}>{r.name}</Link>
  return (<>
    <PageTitle title="Rent payments"><PaymentForm /></PageTitle>
    <Card title="Who owes money" className="mb-4"><Table rows={owing} empty="Everyone is up to date." columns={[
      ['Tenant', tenantLink], ['Room', (r) => r.room], ['Overdue', (r) => <span className="text-red-700">{money(sum(r.overdue))}</span>, true], ['Total owed', (r) => money(sum(r.owed)), true], ['', (r) => <PaymentForm tenancyId={r.id} amount={sum(r.owed)} label="Pay" variant="ghost" />]]} /></Card>
    <Card title="Rent charges">
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-6">
        <Select label="House" value={f.house} onChange={set('house')} all="All" options={o.properties} />
        <Select label="Room" value={f.room} onChange={set('room')} all="All" options={o.rooms.filter(([id]) => !f.house || o.ix.rooms.get(id).property_id === f.house)} />
        <Select label="Tenant" value={f.tenant} onChange={set('tenant')} all="All" options={o.tenants} />
        <Select label="Month" value={f.month} onChange={set('month')} all="All" options={Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, '0'), new Date(2026, i).toLocaleString('en-GB', { month: 'long' })])} />
        <Select label="Year" value={f.year} onChange={set('year')} all="All" options={years.map((y) => [y, y])} />
        <Select label="Status" value={f.status} onChange={set('status')} all="All" options={[['owing', 'Any balance owing'], ['paid', 'Paid'], ['partial', 'Partially paid'], ['unpaid', 'Unpaid'], ['overdue', 'Overdue']]} />
      </div>
      <div className="mb-3 grid grid-cols-3 gap-2"><Stat label="Due" value={money(sum(rows, (r) => r.amount))} /><Stat label="Paid" value={money(sum(rows, (r) => r.paid))} /><Stat label="Balance" value={money(sum(rows, (r) => r.balance))} /></div>
      <Table rows={rows} empty="No rent charges match these filters." columns={[
        ['Tenant', tenantLink], ['House / room', (r) => o.roomLabel(r.room)], ['Period', (r) => <>{fmtMonth(r.charge_from)}{r.kind !== 'rent' && ` (${r.kind})`}</>],
        ['Due', (r) => money(r.amount), true], ['Received', (r) => money(r.paid), true], ['Balance', (r) => money(r.balance), true],
        ['Payments', (r) => r.linked.length ? r.linked.map((p) => <span key={p.id} className="block whitespace-nowrap text-xs">{fmtDate(p.paid_on)} · {money(p.amount)} · {p.method}{p.reference ? ` · ${p.reference}` : ''}{p.notes ? ` · ${p.notes}` : ''}</span>) : '—'],
        ['Status', (r) => <Badge>{r.status}</Badge>], ['', (r) => r.balance > 0 && <PaymentForm tenancyId={r.tenancy.id} chargeId={r.id} amount={r.balance} label="Pay" variant="ghost" />]]} />
    </Card>
  </>)
}
