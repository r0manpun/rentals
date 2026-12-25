import { useEffect, useState } from 'react'

export const cx = (...c) => c.filter(Boolean).join(' ')
export const Button = ({ variant = 'primary', className, ...p }) => (
  <button type="button" {...p} className={cx('rounded-lg px-3 py-2 text-sm font-medium disabled:opacity-50 cursor-pointer',
    variant === 'primary' && 'bg-teal-700 text-white hover:bg-teal-800', variant === 'ghost' && 'border border-slate-300 bg-white hover:bg-slate-50',
    variant === 'danger' && 'border border-red-300 bg-white text-red-700 hover:bg-red-50', className)} />
)
export const Card = ({ title, actions, children, className }) => (
  <section className={cx('min-w-0 rounded-xl border border-slate-200 bg-white p-4', className)}>
    {(title || actions) && <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2><div className="flex flex-wrap gap-2">{actions}</div></div>}
    {children}
  </section>
)
export const PageTitle = ({ title, sub, children }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-bold">{title}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div><div className="flex flex-wrap gap-2">{children}</div></div>
)
export const Stat = ({ label, value, tone }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">{label}</div>
    <div className={cx('mt-1 text-xl font-semibold tabular-nums', tone === 'good' && 'text-teal-700', tone === 'bad' && 'text-red-700')}>{value}</div></div>
)
const TONES = { paid: 'bg-green-100 text-green-800', active: 'bg-green-100 text-green-800', occupied: 'bg-teal-100 text-teal-800', held: 'bg-teal-100 text-teal-800',
  partial: 'bg-amber-100 text-amber-800', leaving: 'bg-amber-100 text-amber-800', maintenance: 'bg-amber-100 text-amber-800', 'part received': 'bg-amber-100 text-amber-800', 'not received': 'bg-amber-100 text-amber-800',
  overdue: 'bg-red-100 text-red-800', unpaid: 'bg-slate-200 text-slate-700', vacant: 'bg-blue-100 text-blue-800', upcoming: 'bg-blue-100 text-blue-800' }
export const Badge = ({ children }) => <span className={cx('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', TONES[children] || 'bg-slate-100 text-slate-700')}>{children === 'partial' ? 'partially paid' : children}</span>
export const Empty = ({ children }) => <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</p>

export const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'
export const Select = ({ label, value, onChange, options, all }) => (
  <label className="text-xs text-slate-500">{label}
    <select className={cx(inputClass, 'mt-1 text-slate-900')} value={value} onChange={(e) => onChange(e.target.value)}>
      {all && <option value="">{all}</option>}{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select></label>
)

/** columns: [header, render(row), numeric?]. Wide tables scroll sideways on phones. */
export function Table({ columns, rows, empty = 'Nothing here yet.', search, total }) {
  const [q, setQ] = useState('')
  const shown = search && q ? rows.filter((r) => search(r).toLowerCase().includes(q.toLowerCase())) : rows
  return (
    <div>
      {search && rows.length > 0 && <input className={cx(inputClass, 'mb-3 max-w-xs')} placeholder="Search…" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />}
      {shown.length === 0 ? <Empty>{q ? 'No matches.' : empty}</Empty> : (
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">{columns.map(([h, , num], i) => <th key={i} className={cx('px-2 py-2 font-medium', num && 'text-right')}>{h}</th>)}</tr></thead>
          <tbody>{shown.map((r, i) => <tr key={r.id ?? i} className="border-b border-slate-100 last:border-0">{columns.map(([, render, num], j) => <td key={j} className={cx('px-2 py-2 align-top', num && 'text-right tabular-nums whitespace-nowrap')}>{render(r)}</td>)}</tr>)}</tbody>
          {total && <tfoot><tr className="border-t-2 border-slate-300 font-semibold">{total.map((v, i) => <td key={i} className={cx('px-2 py-2', columns[i][2] && 'text-right tabular-nums')}>{v}</td>)}</tr></tfoot>}
        </table></div>)}
    </div>
  )
}

export function Modal({ title, onClose, children }) {
  useEffect(() => { const f = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><Button variant="ghost" onClick={onClose}>Close</Button></div>
        {children}
      </div>
    </div>
  )
}

/**
 * fields: { name, label, type: text|number|money|date|select|textarea|checkbox|email|file, options, required, value, hint, min, max, full }
 * `derive(changedName, values)` may return extra values to fill in.
 */
export function Form({ fields, initial = {}, onSubmit, submit = 'Save', derive, validate, note }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.name, initial[f.name] ?? f.value ?? (f.type === 'checkbox' ? false : '')])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (name, v) => setValues((old) => { const next = { ...old, [name]: v }; return { ...next, ...derive?.(name, next) } })
  const send = async (e) => {
    e.preventDefault(); setError('')
    const out = {}
    for (const f of fields) {
      let v = values[f.name]
      if (typeof v === 'string') v = v.trim()
      if (f.required && (v === '' || v == null)) return setError(`${f.label} is required.`)
      if (['number', 'money'].includes(f.type)) v = v === '' ? null : Number(v)
      if (f.type !== 'checkbox' && f.type !== 'file' && v === '') v = null
      out[f.name] = v
    }
    const problem = validate?.(out)
    if (problem) return setError(problem)
    setBusy(true)
    try { await onSubmit(out) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={send} className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => (
        <label key={f.name} className={cx('text-sm', (f.type === 'textarea' || f.full) && 'sm:col-span-2', f.type === 'checkbox' && 'flex items-center gap-2 self-end py-2')}>
          {f.type !== 'checkbox' && <span className="mb-1 block font-medium">{f.label}{f.required && <span className="text-red-600"> *</span>}</span>}
          {f.type === 'select' ? <select className={inputClass} value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)}><option value="">Choose…</option>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            : f.type === 'textarea' ? <textarea className={inputClass} rows="2" value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />
            : f.type === 'checkbox' ? <input type="checkbox" checked={!!values[f.name]} onChange={(e) => set(f.name, e.target.checked)} />
            : f.type === 'file' ? <input type="file" className={inputClass} accept={f.accept} onChange={(e) => set(f.name, e.target.files[0])} />
            : <input className={inputClass} type={f.type === 'money' ? 'number' : f.type || 'text'} step={f.type === 'money' ? '0.01' : undefined} min={f.min ?? (f.type === 'money' ? (f.signed ? undefined : 0) : undefined)} max={f.max} value={values[f.name] ?? ''} onChange={(e) => set(f.name, e.target.value)} />}
          {f.type === 'checkbox' && <span>{f.label}</span>}
          {f.hint && <span className="mt-1 block text-xs text-slate-500">{f.hint}</span>}
        </label>
      ))}
      {note && <div className="text-sm text-slate-600 sm:col-span-2">{note(values)}</div>}
      {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? 'Saving…' : submit}</Button></div>
    </form>
  )
}

/** Button that opens a form in a dialog. */
export function FormButton({ label, title, variant, ...form }) {
  const [open, setOpen] = useState(false)
  return (<>
    <Button variant={variant} onClick={() => setOpen(true)}>{label}</Button>
    {open && <Modal title={title || label} onClose={() => setOpen(false)}><Form {...form} onSubmit={async (v) => { await form.onSubmit(v); setOpen(false) }} /></Modal>}
  </>)
}

export function ConfirmButton({ label, message, onConfirm, variant = 'danger' }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  return (<>
    <Button variant={variant} onClick={() => { setError(''); setOpen(true) }}>{label}</Button>
    {open && <Modal title="Please confirm" onClose={() => setOpen(false)}>
      <p className="mb-4 text-sm">{message}</p>
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      <Button variant="danger" onClick={async () => { try { await onConfirm(); setOpen(false) } catch (e) { setError(e.message) } }}>{label}</Button>
    </Modal>}
  </>)
}
