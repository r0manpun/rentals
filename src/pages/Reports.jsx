import { useState } from 'react'
import { useStore } from '../data/store.jsx'
import { Button, Card, PageTitle, Select, Stat, Table } from '../components/ui.jsx'
import PeriodPicker, { defaultPeriod } from '../components/PeriodPicker.jsx'
import { useOptions } from '../components/forms.jsx'
import { REPORTS, buildReport, formatCell } from '../domain/reports.js'
import { summarise } from '../domain/finance.js'
import { fmtDate } from '../domain/dates.js'
import { exportCsv, exportPdf, exportXlsx } from '../export.js'

export default function Reports() {
  const { data, money } = useStore(), o = useOptions()
  const [id, setId] = useState('pnl_all')
  const [period, setPeriod] = useState(defaultPeriod)
  const [propertyId, setProperty] = useState('')
  const [tenantId, setTenant] = useState('')
  const [error, setError] = useState('')
  const pick = (next) => { setId(next); const y = period.from.slice(0, 4); if (/annual/.test(next)) setPeriod({ kind: 'year', from: `${y}-01-01`, to: `${y}-12-31` }) }
  const report = buildReport(id, data, { ...period, propertyId, tenantId })
  const snapshot = ['deposits', 'vacant', 'outstanding'].includes(id)
  const s = summarise(data, { ...period, propertyId })
  const meta = { title: REPORTS[id], subtitle: `${data.settings.business_name} · ${propertyId ? o.ix.properties.get(propertyId).name : 'All houses'} · ${snapshot && id !== 'outstanding' ? 'Current position' : id === 'outstanding' ? 'Owed now' : `${fmtDate(period.from)} to ${fmtDate(period.to)}`}`, file: `${id}_${period.from}_${period.to}`, money }
  const exp = (fn) => async () => { setError(''); try { await fn(report, meta) } catch (e) { setError('Export failed: ' + e.message) } }
  return (<>
    <PageTitle title="Financial reports"><Button variant="ghost" onClick={exp(exportPdf)}>PDF</Button><Button variant="ghost" onClick={exp(exportXlsx)}>Excel</Button><Button variant="ghost" onClick={exp(exportCsv)}>CSV</Button></PageTitle>
    {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
    <div className="mb-4 flex flex-wrap items-end gap-2">
      <Select label="Report" value={id} onChange={pick} options={Object.entries(REPORTS)} />
      <PeriodPicker period={period} onChange={setPeriod} propertyId={propertyId} onProperty={setProperty} />
      {['tenant_history', 'rent_monthly', 'outstanding'].includes(id) && <Select label="Tenant" value={tenantId} onChange={setTenant} all="All tenants" options={o.tenants} />}
    </div>
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label="Total rent charged" value={money(s.rentCharged)} /><Stat label="Total rent received" value={money(s.rentReceived)} /><Stat label="Other income" value={money(s.otherIncome)} /><Stat label="Outstanding rent" value={money(s.outstanding)} />
      <Stat label="Operating expenses" value={money(s.operating)} /><Stat label="Net profit / loss" value={money(s.net)} tone={s.net < 0 ? 'bad' : 'good'} /><Stat label="Cash received" value={money(s.cashIn)} /><Stat label="Cash paid" value={money(s.cashOut)} />
      <Stat label="Tenant deposits held" value={money(s.depositsHeld)} /><Stat label="Refundable property deposits" value={money(s.propertyDepositsHeld)} /><Stat label="Assets kept off P&L" value={money(s.capital)} /><Stat label="Unpaid bills" value={money(s.unpaidBills)} />
    </div>
    <Card title={meta.title}><p className="mb-2 text-sm text-slate-500">{meta.subtitle}</p>
      <Table rows={report.rows} empty="No data for this selection." total={report.total?.map((v, i) => formatCell(v, report.columns[i].type, money))}
        columns={report.columns.map((c, i) => [c.label, (r) => formatCell(r[i], c.type, money), c.type === 'm'])} />
    </Card>
  </>)
}
