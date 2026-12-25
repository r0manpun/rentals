import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useStore } from '../data/store.jsx'
import { Badge, Button, Card, ConfirmButton, Empty, Form, FormButton, Modal, PageTitle, Select, Stat, Table } from '../components/ui.jsx'
import { ChargeForm, DepositDetailsForm, DepositTxnForm, PaymentForm, RentChangeForm, TenancyForm, TenantForm, active, useOptions } from '../components/forms.jsx'
import Documents, { useOpenFile } from '../components/Documents.jsx'
import { PRORATION, depositSummary, moveOutPreview, tenancyStatus } from '../domain/rent.js'
import { ledgers } from '../domain/finance.js'
import { fmtDate, fmtMonth, today } from '../domain/dates.js'
import { sum } from '../domain/money.js'

export function Tenants() {
  const { data, money } = useStore(), o = useOptions()
  const [status, setStatus] = useState('')
  const led = ledgers(data)
  const rows = active(data.tenants).map((p) => {
    const list = active(data.tenancies).filter((t) => t.tenant_id === p.id).sort((a, b) => b.start_date.localeCompare(a.start_date))
    const current = list.find((t) => tenancyStatus(t) !== 'moved out') || list[0]
    return { ...p, current, status: current ? tenancyStatus(current) : 'no tenancy', owed: sum(led.filter((l) => l.tenancy.tenant_id === p.id), (l) => l.outstanding) }
  }).filter((r) => !status || r.status === status)
  return (<>
    <PageTitle title="Tenants"><TenantForm /><TenancyForm /></PageTitle>
    <Card>
      <div className="mb-2 max-w-xs"><Select label="Status" value={status} onChange={setStatus} all="All" options={['active', 'leaving', 'upcoming', 'moved out', 'no tenancy'].map((x) => [x, x])} /></div>
      <Table rows={rows} empty="No tenants yet. Register a tenant, then start a tenancy." search={(r) => `${r.full_name} ${r.phone} ${r.email} ${r.current ? o.tenancyLabel(r.current) : ''}`} columns={[
        ['Name', (r) => <Link className="font-medium text-teal-700 underline" to={`/tenants/${r.id}`}>{r.full_name}</Link>], ['Phone', (r) => r.phone],
        ['Room', (r) => r.current ? o.roomLabel(o.ix.rooms.get(r.current.room_id)) : '—'], ['Status', (r) => <Badge>{r.status}</Badge>],
        ['Owes', (r) => <span className={r.owed ? 'text-red-700 font-semibold' : ''}>{money(r.owed)}</span>, true]]} />
    </Card>
  </>)
}

function MoveOut({ tenancy }) {
  const { data, save, money } = useStore()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(tenancy.end_date || tenancy.expected_end || today())
  const valid = date && date >= tenancy.start_date
  const p = open && valid ? moveOutPreview(tenancy, data, date, data.settings.proration_method) : null
  const d = depositSummary(tenancy.id, data)
  return (<>
    <Button onClick={() => setOpen(true)}>{tenancy.end_date ? 'Change move-out' : 'Record move-out'}</Button>
    {open && <Modal title="Move-out calculation" onClose={() => setOpen(false)}>
      <Form key={tenancy.id} submit="Save move-out date" fields={[
        { name: 'notice_date', label: 'Date notice was given', type: 'date' },
        { name: 'end_date', label: 'Final chargeable date (rent is charged up to and including this day)', type: 'date', required: true, value: date }]}
        initial={tenancy} derive={(n, v) => { if (n === 'end_date') setDate(v.end_date) }}
        onSubmit={async (v) => { await save('tenancies', v, tenancy.id); setOpen(false) }}
        validate={(v) => (v.end_date < tenancy.start_date ? 'This is before the move-in date.' : null)} />
      {p && <dl className="mt-4 grid grid-cols-2 gap-y-1 rounded-lg bg-slate-50 p-3 text-sm">
        {[['Final month', p.finalRentCharge ? `${p.finalRentCharge.days} day(s), ${money(p.finalRentCharge.amount)}` : '—'], ['Total charged', money(p.charged)], ['Rent already paid (after refunds)', money(p.received)], ['Still owed', money(p.outstanding)], ['Credit / potential refund', money(p.credit)], ['Deposit held', money(d.held)]]
          .map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd className="text-right font-semibold tabular-nums">{v}</dd></div>)}
      </dl>}
      <p className="mt-3 text-xs text-slate-500">After saving, use "Refund rent", "Add charge or credit" (to waive or retain an agreed amount) and "Deposit entry" to settle. {data.settings.uk_checks && 'In England, a periodic tenancy usually needs 2 months’ notice from the tenant unless you agree otherwise, so the final chargeable date may be later than the day they leave.'}</p>
    </Modal>}
  </>)
}

function TenancyCard({ ledger }) {
  const { data, money, save, archive, isAdmin } = useStore(), o = useOptions()
  const t = ledger.tenancy, status = tenancyStatus(t), d = depositSummary(t.id, data)
  const room = o.ix.rooms.get(t.room_id)
  const charges = [...ledger.charges, ...data.charges.filter((c) => c.tenancy_id === t.id && !c.archived_at && c.amount <= 0)].sort((a, b) => b.charge_from.localeCompare(a.charge_from))
  const payments = data.payments.filter((p) => p.tenancy_id === t.id && !p.archived_at).sort((a, b) => b.paid_on.localeCompare(a.paid_on))
  const changes = active(data.rentChanges).filter((r) => r.tenancy_id === t.id)
  return (
    <Card title={<>{o.roomLabel(room)} <Badge>{status}</Badge></>} actions={<>
      <PaymentForm tenancyId={t.id} /><MoveOut tenancy={t} />
      {status !== 'moved out' && !t.end_date && <TenancyForm from={t} label="Move room" />}
      <RentChangeForm tenancy={t} /><ChargeForm tenancy={t} />
      {ledger.credit > 0 && <FormButton label="Refund rent" variant="ghost" onSubmit={(v) => save('payments', { ...v, tenancy_id: t.id, kind: 'refund' })}
        validate={(v) => (!(v.amount > 0) || v.amount > ledger.credit ? `Enter up to ${money(ledger.credit)}.` : null)}
        fields={[{ name: 'amount', label: 'Refund amount', type: 'money', required: true, value: ledger.credit }, { name: 'paid_on', label: 'Date', type: 'date', required: true, value: today() }, { name: 'method', label: 'Method', type: 'select', required: true, value: 'bank transfer', options: [['bank transfer', 'bank transfer'], ['cash', 'cash'], ['card', 'card'], ['other', 'other']] }, { name: 'reference', label: 'Reference' }]} />}
      {isAdmin && !payments.length && !d.tx.length && <ConfirmButton label="Cancel tenancy" message="Cancel this tenancy (entered by mistake)? It is archived with its charges." onConfirm={() => archive('tenancies', t.id)} />}
    </>}>
      <p className="text-sm text-slate-600">{fmtDate(t.start_date)} → {t.end_date ? fmtDate(t.end_date) : t.expected_end ? `expected ${fmtDate(t.expected_end)}` : 'ongoing'} · rent {money(t.agreed_rent)} due day {t.due_day} · {PRORATION[t.proration_method || data.settings.proration_method]}</p>
      {changes.length > 0 && <p className="text-sm text-slate-600">Rent changes: {changes.map((c) => `${money(c.amount)} from ${fmtMonth(c.effective_from)}`).join(', ')}</p>}
      <div className="my-3 grid grid-cols-2 gap-2 md:grid-cols-4"><Stat label="Charged" value={money(ledger.charged)} /><Stat label="Paid" value={money(ledger.received)} /><Stat label="Outstanding" value={money(ledger.outstanding)} tone={ledger.outstanding ? 'bad' : undefined} /><Stat label="Credit" value={money(ledger.credit)} /></div>
      <h3 className="mt-3 text-sm font-semibold">Rent history and charges</h3>
      <Table rows={charges} empty="No rent due yet." columns={[
        ['Period', (c) => c.kind === 'rent' ? <>{fmtMonth(c.charge_from)}{c.days < 28 && <span className="block text-xs text-slate-500">{fmtDate(c.charge_from)} – {fmtDate(c.charge_to)} ({c.days} days)</span>}</> : <>{c.kind}: {c.note}</>],
        ['Due', (c) => fmtDate(c.due_date)], ['Amount', (c) => money(c.amount), true], ['Balance', (c) => money(c.balance || 0), true], ['Status', (c) => c.status && <Badge>{c.status}</Badge>]]} />
      <h3 className="mt-3 text-sm font-semibold">Payments and refunds</h3>
      <Table rows={payments} empty="No payments yet." columns={[
        ['Date', (p) => fmtDate(p.paid_on)], ['Type', (p) => p.kind.replace('_', ' ')], ['Method', (p) => p.method], ['Reference', (p) => p.reference], ['Amount', (p) => money(p.kind === 'refund' || p.kind === 'transfer_out' ? -p.amount : p.amount), true],
        ['', (p) => !p.kind.startsWith('transfer') && <ConfirmButton label="Void" message={`Void this ${money(p.amount)} ${p.kind}? It stays in the audit trail.`} onConfirm={() => archive('payments', p.id)} />]]} />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Deposit <Badge>{d.status}</Badge></h3><div className="flex gap-2"><DepositTxnForm tenancy={t} /><DepositDetailsForm tenancy={t} /></div></div>
      <p className="text-sm text-slate-600">Expected {money(d.expected)} · received {money(d.received)} · deducted {money(d.deducted)} · used for rent {money(d.appliedToRent)} · refunded {money(d.refunded)} · <strong>held {money(d.held)}</strong>{d.dep?.protected_on ? ` · protected ${fmtDate(d.dep.protected_on)} (${d.dep.scheme || 'scheme not given'})` : ''}</p>
      {d.tx.length > 0 && <Table rows={d.tx} columns={[['Date', (x) => fmtDate(x.txn_date)], ['Type', (x) => x.type.replace('_', ' ')], ['Reason', (x) => x.reason], ['Amount', (x) => money(x.amount), true],
        ['', (x) => !x.type.startsWith('transfer') && <ConfirmButton label="Void" message="Void this deposit entry? It stays in the audit trail." onConfirm={() => archive('depositTxns', x.id)} />]]} />}
    </Card>
  )
}

export function TenantDetail() {
  const { id } = useParams(), { data, money, run } = useStore(), open = useOpenFile()
  const p = data.tenants.find((x) => x.id === id)
  if (!p) return <Empty>Tenant not found.</Empty>
  const led = ledgers(data).filter((l) => l.tenancy.tenant_id === id).sort((a, b) => b.tenancy.start_date.localeCompare(a.tenancy.start_date))
  const photo = data.documents.filter((d) => d.entity_id === id && d.name === 'Profile photo' && !d.archived_at).at(-1)
  return (<>
    <PageTitle title={p.full_name} sub={[p.phone, p.email].filter(Boolean).join(' · ')}>
      <FormButton label={photo ? 'Change photo' : 'Add photo'} variant="ghost" title="Profile photo" fields={[{ name: 'file', label: 'Photo', type: 'file', accept: 'image/*', required: true }]}
        onSubmit={(v) => run(async (api) => api.insert('documents', [{ entity_type: 'tenant', entity_id: id, name: 'Profile photo', path: await api.upload(v.file, 'tenant') }]))} />
      <TenantForm record={p} /><TenancyForm tenantId={id} />
    </PageTitle>
    <Card title="Personal details" actions={photo && <Button variant="ghost" onClick={() => open(photo.path, 'photo')}>View photo</Button>}>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">{[['Address', p.address], ['Emergency contact', p.emergency_contact], ['Identification', p.id_details], ['Notes', p.notes]].map(([k, v]) => <div key={k}><dt className="text-slate-500">{k}</dt><dd>{v || '—'}</dd></div>)}</dl>
    </Card>
    <div className="my-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Stat label="Total paid" value={money(sum(led, (l) => l.received))} /><Stat label="Total outstanding" value={money(sum(led, (l) => l.outstanding))} /><Stat label="Deposit held" value={money(sum(led, (l) => depositSummary(l.tenancy.id, data).held))} /></div>
    <div className="space-y-4">{led.length ? led.map((l) => <TenancyCard key={l.tenancy.id} ledger={l} />) : <Empty>No tenancy yet. Use "New tenancy" to assign a room.</Empty>}<Documents type="tenant" id={id} /></div>
  </>)
}
