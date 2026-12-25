import { Link, useParams } from 'react-router-dom'
import { useStore } from '../data/store.jsx'
import { Badge, Card, ConfirmButton, Empty, FormButton, PageTitle, Stat, Table } from '../components/ui.jsx'
import { ExpenseForm, PropertyForm, RecurringForm, RoomForm, active, useOptions } from '../components/forms.jsx'
import Documents from '../components/Documents.jsx'
import { roomStatus, tenancyStatus } from '../domain/rent.js'
import { firstDate, summarise } from '../domain/finance.js'
import { fmtDate, monthEnd, today } from '../domain/dates.js'

export function Properties() {
  const { data, money } = useStore()
  const list = active(data.properties)
  return (<>
    <PageTitle title="Houses"><PropertyForm /></PageTitle>
    {!list.length && <Empty>No houses yet. Add your first house, then its rooms.</Empty>}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {list.map((p) => {
        const rooms = active(data.rooms).filter((r) => r.property_id === p.id)
        const s = summarise(data, { from: firstDate(data), to: monthEnd(today()), propertyId: p.id })
        return <Link key={p.id} to={`/properties/${p.id}`} className="rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-600">
          <h2 className="font-semibold">{p.name}</h2><p className="text-sm text-slate-500">{p.address}</p>
          <p className="mt-3 text-sm">{rooms.filter((r) => roomStatus(r, data).status === 'occupied').length} of {rooms.length} rooms occupied</p>
          <p className="text-sm">Profit to date: <strong className={s.net < 0 ? 'text-red-700' : 'text-teal-700'}>{money(s.net)}</strong></p>
        </Link>
      })}
    </div>
  </>)
}

function RoomTable({ rooms, showHouse }) {
  const { data, money } = useStore(), o = useOptions()
  return <Table rows={rooms} empty="No rooms yet." search={showHouse ? (r) => `${o.roomLabel(r)} ${r.type}` : undefined} columns={[
    ...(showHouse ? [['House', (r) => <Link className="text-teal-700 underline" to={`/properties/${r.property_id}`}>{o.ix.properties.get(r.property_id)?.name}</Link>]] : []),
    ['Room', (r) => r.name], ['Type', (r) => r.shared ? `${r.type} (shared, ${r.capacity})` : r.type], ['Standard rent', (r) => money(r.monthly_rent), true],
    ['Status', (r) => <Badge>{roomStatus(r, data).status}</Badge>],
    ['Occupant', (r) => roomStatus(r, data).occupants.map((t) => <Link key={t.id} className="block text-teal-700 underline" to={`/tenants/${t.tenant_id}`}>{o.ix.tenants.get(t.tenant_id)?.full_name}</Link>)],
    ['', (r) => <RoomForm record={r} />]]} />
}

export function Rooms() {
  const { data } = useStore()
  return (<><PageTitle title="Rooms"><RoomForm /></PageTitle><Card><RoomTable rooms={active(data.rooms)} showHouse /></Card></>)
}

export function PropertyDetail() {
  const { id } = useParams(), { data, money, archive, isAdmin } = useStore(), o = useOptions()
  const p = data.properties.find((x) => x.id === id)
  if (!p) return <Empty>House not found.</Empty>
  const rooms = active(data.rooms).filter((r) => r.property_id === id)
  const tenancies = active(data.tenancies).filter((t) => o.ix.rooms.get(t.room_id)?.property_id === id)
  const expenses = active(data.expenses).filter((e) => e.property_id === id).sort((a, b) => b.expense_date.localeCompare(a.expense_date))
  const s = summarise(data, { from: firstDate(data), to: monthEnd(today()), propertyId: id })
  const inUse = tenancies.some((t) => tenancyStatus(t) !== 'moved out')
  return (<>
    <PageTitle title={p.name} sub={p.address}><PropertyForm record={p} />{isAdmin && !p.archived_at && <ConfirmButton label="Archive" message={inUse ? 'This house still has tenancies. End them first.' : 'Archive this house? Its financial history is kept.'} onConfirm={async () => { if (inUse) throw new Error('End the tenancies first.'); await archive('properties', id) }} />}</PageTitle>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label="Income to date" value={money(s.totalIncome)} /><Stat label="Operating expenses" value={money(s.operating)} />
      <Stat label="Net profit / loss" value={money(s.net)} tone={s.net < 0 ? 'bad' : 'good'} /><Stat label="Outstanding rent" value={money(s.outstanding)} />
      <Stat label="Tenant deposits held" value={money(s.depositsHeld)} /><Stat label="Property deposits you paid" value={money(s.propertyDepositsHeld)} />
      <Stat label="Asset purchases kept off P&L" value={money(s.capital)} /><Stat label="Purchase price" value={p.purchase_price ? money(p.purchase_price) : '—'} />
    </div>
    <p className="mt-3 text-sm text-slate-600">{[p.description, p.floors != null && `${p.floors} floor(s)`, `${rooms.length} room(s)`, `added ${fmtDate(p.added_on)}`, p.landlord_name && `landlord: ${p.landlord_name}`, p.notes].filter(Boolean).join(' · ')}</p>
    <div className="mt-4 space-y-4">
      <Card title="Rooms" actions={<RoomForm propertyId={id} />}><RoomTable rooms={rooms} /></Card>
      <Card title="Tenancies"><Table rows={tenancies} empty="No tenancies yet." columns={[
        ['Tenant', (t) => <Link className="text-teal-700 underline" to={`/tenants/${t.tenant_id}`}>{o.ix.tenants.get(t.tenant_id)?.full_name}</Link>], ['Room', (t) => o.ix.rooms.get(t.room_id)?.name],
        ['Move in', (t) => fmtDate(t.start_date)], ['Move out', (t) => fmtDate(t.end_date)], ['Agreed rent', (t) => money(t.agreed_rent), true], ['Status', (t) => <Badge>{tenancyStatus(t)}</Badge>]]} /></Card>
      <Card title="Recurring bills (landlord rent, utilities…)" actions={<RecurringForm propertyId={id} />}><Table rows={active(data.recurring).filter((r) => r.property_id === id)} empty="Add landlord rent or regular bills and they are recorded each month." columns={[
        ['Title', (r) => r.title], ['Day', (r) => r.day_of_month], ['Ends', (r) => fmtDate(r.end_date)], ['Monthly', (r) => money(r.amount), true], ['', (r) => <RecurringForm record={r} />]]} /></Card>
      <Card title="Expenses" actions={<ExpenseForm propertyId={id} />}><Table rows={expenses} empty="No expenses recorded for this house." columns={[
        ['Date', (e) => fmtDate(e.expense_date)], ['Title', (e) => e.title], ['Category', (e) => o.ix.categories.get(e.category_id)?.name], ['Amount', (e) => money(e.amount), true]]} /></Card>
      <Card title="Safety certificates and licences"><Compliance propertyId={id} /></Card>
      <Documents type="property" id={id} />
    </div>
  </>)
}

function Compliance({ propertyId }) {
  const { data, save, archive } = useStore()
  const fields = [{ name: 'type', label: 'Type', type: 'select', required: true, options: ['Gas safety certificate', 'Electrical report (EICR)', 'Energy certificate (EPC)', 'HMO licence', 'Smoke and CO alarm check', 'Fire risk assessment', 'Insurance', 'Other'].map((x) => [x, x]) },
    { name: 'expires_on', label: 'Expires on', type: 'date', required: true }, { name: 'reference', label: 'Reference' }]
  return (<>
    <div className="mb-2"><FormButton label="Add certificate" variant="ghost" onSubmit={(v) => save('compliance', { ...v, property_id: propertyId })} fields={fields} /></div>
    <Table rows={data.compliance.filter((c) => c.property_id === propertyId && !c.archived_at)} empty="Add expiry dates to get a reminder 60 days ahead." columns={[
      ['Type', (c) => c.type], ['Reference', (c) => c.reference], ['Expires', (c) => <span className={c.expires_on < today() ? 'text-red-700 font-semibold' : ''}>{fmtDate(c.expires_on)}</span>],
      ['', (c) => <ConfirmButton label="Remove" message="Remove this entry?" onConfirm={() => archive('compliance', c.id)} />]]} />
  </>)
}
