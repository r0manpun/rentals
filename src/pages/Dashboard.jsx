import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import { useStore } from '../data/store.jsx'
import { Button, Card, Empty, PageTitle, Stat } from '../components/ui.jsx'
import PeriodPicker, { defaultPeriod } from '../components/PeriodPicker.jsx'
import { firstDate, monthlySeries, summarise } from '../domain/finance.js'
import { reminders } from '../domain/reminders.js'
import { roomStatus } from '../domain/rent.js'
import { addMonths, fmtMonth, monthEnd, monthStart, today } from '../domain/dates.js'

const C = { income: '#0f766e', expense: '#c2410c', profit: '#334155' }

export default function Dashboard() {
  const { data, money, save } = useStore()
  const [period, setPeriod] = useState(defaultPeriod)
  const [propertyId, setProperty] = useState('')
  const s = summarise(data, { ...period, propertyId })
  const all = summarise(data, { from: firstDate(data), to: monthEnd(today()), propertyId })
  // Charts always show at least six months so trends are visible.
  const chartFrom = [period.from, addMonths(monthStart(period.to), -5)].sort()[0]
  const series = monthlySeries(data, { from: chartFrom < firstDate(data) && period.from >= firstDate(data) ? monthStart(firstDate(data)) : chartFrom, to: period.to, propertyId }).map((x) => ({ ...x, name: fmtMonth(x.month) }))
  const houses = data.properties.filter((p) => !p.archived_at && (!propertyId || p.id === propertyId))
  const rooms = data.rooms.filter((r) => !r.archived_at && houses.some((h) => h.id === r.property_id))
  const statuses = rooms.map((r) => roomStatus(r, data))
  const count = (k) => statuses.filter((x) => x.status === k).length
  const tenantCount = new Set(statuses.flatMap((x) => x.occupants.map((o) => o.tenant_id))).size
  const dismissed = new Set(data.dismissed.map((d) => d.key))
  const alerts = reminders(data).filter((a) => !dismissed.has(a.key))
  const pie = [['Occupied', count('occupied'), C.income], ['Vacant', count('vacant'), '#2563eb'], ['Maintenance', count('maintenance'), '#d97706']].filter((x) => x[1])
  const axis = { tick: { fontSize: 11 } }
  const chart = (title, child) => <Card title={title}>{series.some((x) => x.income || x.expenses) ? <div className="h-64"><ResponsiveContainer width="100%" height="100%">{child}</ResponsiveContainer></div> : <Empty>No income or expenses in this period yet.</Empty>}</Card>
  const common = [<CartesianGrid key="g" strokeDasharray="3 3" vertical={false} />, <XAxis key="x" dataKey="name" {...axis} />, <YAxis key="y" {...axis} width={48} />, <Tooltip key="t" formatter={money} />, <Legend key="l" />]

  return (<>
    <PageTitle title="Dashboard" sub="Profit = rent and other income earned, minus operating expenses. Deposits are never counted." />
    <div className="mb-4"><PeriodPicker period={period} onChange={setPeriod} propertyId={propertyId} onProperty={setProperty} /></div>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label="Rent expected" value={money(s.rentCharged)} />
      <Stat label="Rent received" value={money(s.rentReceived)} tone="good" />
      <Stat label="Outstanding rent" value={money(all.outstanding)} tone={all.outstanding ? 'bad' : undefined} />
      <Stat label="of which overdue" value={money(all.overdue)} tone={all.overdue ? 'bad' : undefined} />
      <Stat label="Expenses" value={money(s.operating)} />
      <Stat label={s.net >= 0 ? 'Profit in period' : 'Loss in period'} value={money(s.net)} tone={s.net >= 0 ? 'good' : 'bad'} />
      <Stat label={all.net >= 0 ? 'Overall profit' : 'Overall loss'} value={money(all.net)} tone={all.net >= 0 ? 'good' : 'bad'} />
      <Stat label="Tenant deposits held" value={money(all.depositsHeld)} />
      <Stat label="Houses" value={houses.length} /><Stat label="Rooms" value={rooms.length} />
      <Stat label="Occupied / vacant" value={`${count('occupied')} / ${count('vacant')}`} /><Stat label="Active tenants" value={tenantCount} />
    </div>
    {alerts.length > 0 && <Card title={`Reminders (${alerts.length})`} className="mt-4"><ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto text-sm">
      {alerts.map((a) => <li key={a.key} className="flex items-center gap-2 py-1.5"><span aria-label={a.level} className={a.level === 'bad' ? 'text-red-600' : a.level === 'warn' ? 'text-amber-500' : 'text-blue-500'}>●</span><Link className="flex-1 hover:underline" to={a.link}>{a.text}</Link><Button variant="ghost" onClick={() => save('dismissed', { key: a.key })}>Dismiss</Button></li>)}
    </ul></Card>}
    <div className="mt-4 grid gap-4 xl:grid-cols-2">
      {chart('Monthly income and expenses', <BarChart data={series}>{common}<Bar isAnimationActive={false} dataKey="income" name="Income" fill={C.income} /><Bar isAnimationActive={false} dataKey="expenses" name="Expenses" fill={C.expense} /></BarChart>)}
      {chart('Monthly profit and loss', <BarChart data={series}>{common}<ReferenceLine y={0} stroke="#64748b" /><Bar isAnimationActive={false} dataKey="profit" name="Profit / loss" fill={C.income}>{series.map((x) => <Cell key={x.month} fill={x.profit >= 0 ? C.income : '#b91c1c'} />)}</Bar></BarChart>)}
      {chart('Money in and out over time', <LineChart data={series}>{common}<Line isAnimationActive={false} dataKey="cashIn" name="Cash received" stroke={C.income} strokeWidth={2} /><Line isAnimationActive={false} dataKey="cashOut" name="Cash paid" stroke={C.expense} strokeWidth={2} /></LineChart>)}
      <Card title="Occupied and vacant rooms">{rooms.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie isAnimationActive={false} data={pie.map(([name, value]) => ({ name, value }))} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} label={({ value }) => value}>{pie.map((p) => <Cell key={p[0]} fill={p[2]} />)}</Pie><Tooltip /><Legend /></PieChart></ResponsiveContainer></div> : <Empty>Add a house and rooms to get started.</Empty>}</Card>
    </div>
  </>)
}
