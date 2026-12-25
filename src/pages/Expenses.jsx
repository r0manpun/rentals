import { useState } from 'react'
import { useStore } from '../data/store.jsx'
import { Badge, Button, Card, ConfirmButton, FormButton, PageTitle, Select, Stat, Table } from '../components/ui.jsx'
import { EXPENSE_CLASSES, ExpenseForm, RecurringForm, active, useOptions } from '../components/forms.jsx'
import { useOpenFile } from '../components/Documents.jsx'
import { fmtDate, today } from '../domain/dates.js'
import { sum } from '../domain/money.js'

export default function Expenses() {
  const { data, money, save, archive, isAdmin } = useStore(), o = useOptions(), open = useOpenFile()
  const [f, setF] = useState({ house: '', category: '', month: '', year: today().slice(0, 4) })
  const set = (k) => (v) => setF({ ...f, [k]: v })
  const all = active(data.expenses)
  const rows = all.filter((e) => (!f.house || (f.house === 'none' ? !e.property_id : e.property_id === f.house)) && (!f.category || e.category_id === f.category)
    && (!f.year || e.expense_date.startsWith(f.year)) && (!f.month || e.expense_date.slice(5, 7) === f.month)).sort((a, b) => b.expense_date.localeCompare(a.expense_date))
  const cls = (e) => o.ix.categories.get(e.category_id)?.class
  return (<>
    <PageTitle title="Expenses">
      {isAdmin && <FormButton label="New category" variant="ghost" onSubmit={(v) => save('categories', v)} fields={[{ name: 'name', label: 'Category name', required: true }, { name: 'class', label: 'Treated as', type: 'select', required: true, value: 'operating', options: Object.entries(EXPENSE_CLASSES) }]} />}
      <RecurringForm /><ExpenseForm />
    </PageTitle>
    <Card className="mb-4">
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Select label="House" value={f.house} onChange={set('house')} all="All" options={[['none', 'Whole business'], ...o.properties]} />
        <Select label="Category" value={f.category} onChange={set('category')} all="All" options={o.categories} />
        <Select label="Month" value={f.month} onChange={set('month')} all="All" options={Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, '0'), new Date(2026, i).toLocaleString('en-GB', { month: 'long' })])} />
        <Select label="Year" value={f.year} onChange={set('year')} all="All" options={[...new Set([today().slice(0, 4), ...all.map((e) => e.expense_date.slice(0, 4))])].sort().reverse().map((y) => [y, y])} />
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">{Object.entries(EXPENSE_CLASSES).map(([k, l]) => <Stat key={k} label={l} value={money(sum(rows.filter((e) => cls(e) === k), (e) => e.amount))} />)}</div>
      <Table rows={rows} empty="No expenses match." search={(e) => `${e.title} ${e.supplier} ${e.description}`} columns={[
        ['Date', (e) => fmtDate(e.expense_date)], ['Title', (e) => <>{e.title}<span className="block text-xs text-slate-500">{[e.supplier, e.method, o.ix.rooms.get(e.room_id)?.name, e.description].filter(Boolean).join(' · ')}</span></>],
        ['Category', (e) => o.ix.categories.get(e.category_id)?.name], ['House', (e) => o.ix.properties.get(e.property_id)?.name || 'Business'],
        ['Paid', (e) => e.paid_on ? fmtDate(e.paid_on) : <Button variant="ghost" onClick={() => save('expenses', { paid_on: today() }, e.id)}>Mark paid today</Button>],
        ['Amount', (e) => <>{money(e.amount)}{cls(e) === 'asset' && <span className="block"><Badge>{e.asset_treatment || data.settings.asset_treatment}</Badge></span>}</>, true],
        ['', (e) => <div className="flex gap-1">{data.documents.filter((d) => d.entity_id === e.id && !d.archived_at).map((d) => <Button key={d.id} variant="ghost" onClick={() => open(d.path, d.name)}>Receipt</Button>)}<ExpenseForm record={e} /><ConfirmButton label="Archive" message={`Archive "${e.title}"? It leaves reports but stays in the audit trail.`} onConfirm={() => archive('expenses', e.id)} /></div>]]} />
    </Card>
    <Card title="Recurring bills"><Table rows={active(data.recurring)} empty="Add landlord rent, broadband and other monthly bills." columns={[
      ['Title', (r) => r.title], ['House', (r) => o.ix.properties.get(r.property_id)?.name || 'Business'], ['Day', (r) => r.day_of_month], ['Ends', (r) => fmtDate(r.end_date)], ['Monthly', (r) => money(r.amount), true],
      ['', (r) => <div className="flex gap-1"><RecurringForm record={r} /><ConfirmButton label="Stop" message="Stop creating this bill? Past expenses are kept." onConfirm={() => archive('recurring', r.id)} /></div>]]} /></Card>
    <p className="mt-3 text-xs text-slate-500">Recurring bills are created on their due date as unpaid. Mark them paid once the money leaves.</p>
    <div className="mt-4"><Card title="Other income (parking, laundry…)" actions={<FormButton label="Add other income" variant="ghost" onSubmit={(v) => save('otherIncome', v)}
      fields={[{ name: 'title', label: 'What for', required: true }, { name: 'amount', label: 'Amount received', type: 'money', required: true }, { name: 'received_on', label: 'Date', type: 'date', required: true, value: today() }, { name: 'property_id', label: 'House', type: 'select', options: o.properties }]} />}>
      <Table rows={active(data.otherIncome)} empty="No other income recorded." columns={[['Date', (i) => fmtDate(i.received_on)], ['What for', (i) => i.title], ['Amount', (i) => money(i.amount), true], ['', (i) => <ConfirmButton label="Void" message="Void this entry?" onConfirm={() => archive('otherIncome', i.id)} />]]} />
    </Card></div>
  </>)
}
