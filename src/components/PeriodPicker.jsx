import { useState } from 'react'
import { useStore } from '../data/store.jsx'
import { Select, inputClass, cx } from './ui.jsx'
import { firstDate } from '../domain/finance.js'
import { addMonths, monthEnd, monthStart, taxYear, today } from '../domain/dates.js'

export const defaultPeriod = () => ({ kind: 'month', from: monthStart(today()), to: monthEnd(today()) })

export default function PeriodPicker({ period, onChange, propertyId, onProperty }) {
  const { data } = useStore()
  const thisYear = +today().slice(0, 4), first = +firstDate(data).slice(0, 4)
  const years = Array.from({ length: thisYear - first + 1 }, (_, i) => thisYear - i)
  const [month, setMonth] = useState(today().slice(0, 7))
  const year = +period.from.slice(0, 4)
  const set = (kind, v) => {
    if (kind === 'month') { setMonth(v); onChange({ kind, from: v + '-01', to: monthEnd(v + '-01') }) }
    else if (kind === 'year') onChange({ kind, from: `${v}-01-01`, to: `${v}-12-31` })
    else if (kind === 'tax') onChange({ kind, ...taxYear(+v) })
    else onChange({ kind, from: monthStart(firstDate(data)), to: monthEnd(today()) })
  }
  const taxNow = today().slice(5) >= '04-06' ? thisYear : thisYear - 1
  const choose = (k) => k === 'month' ? set(k, month) : k === 'year' ? set(k, thisYear) : k === 'tax' ? set(k, taxNow) : k === 'all' ? set(k) : onChange({ kind: 'custom', from: addMonths(today(), -2), to: today() })
  const date = (key, label) => <label className="text-xs text-slate-500">{label}<input type="date" className={cx(inputClass, 'mt-1 text-slate-900')} value={period[key]} onChange={(e) => e.target.value && onChange({ ...period, [key]: e.target.value })} /></label>
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Select label="Period" value={period.kind} onChange={choose} options={[['month', 'Month'], ['year', 'Calendar year'], ...(data.settings.uk_checks ? [['tax', 'UK tax year']] : []), ['custom', 'Custom dates'], ['all', 'Since start']]} />
      {period.kind === 'month' && <label className="text-xs text-slate-500">Month<input type="month" className={cx(inputClass, 'mt-1 text-slate-900')} value={month} onChange={(e) => e.target.value && set('month', e.target.value)} /></label>}
      {period.kind === 'year' && <Select label="Year" value={year} onChange={(v) => set('year', v)} options={years.map((y) => [y, y])} />}
      {period.kind === 'tax' && <Select label="Tax year" value={year} onChange={(v) => set('tax', v)} options={[...new Set([taxNow, ...years, first - 1])].sort().reverse().map((y) => [y, `${y}/${String(y + 1).slice(2)}`])} />}
      {period.kind === 'custom' && <>{date('from', 'From')}{date('to', 'To')}</>}
      {onProperty && <Select label="House" value={propertyId} onChange={onProperty} all="All houses" options={data.properties.filter((p) => !p.archived_at).map((p) => [p.id, p.name])} />}
    </div>
  )
}
