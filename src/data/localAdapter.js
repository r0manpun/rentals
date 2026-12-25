// Demo mode: everything stays in this browser. Not for real records.
import { TABLES, DEFAULT_SETTINGS } from './tables.js'
import { validateTenancy } from '../domain/rent.js'
import { demoData } from './demoData.js'

const KEY = 'rental-demo-v1'
let memory = null
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2))

export function localAdapter() {
  const fresh = () => ({ ...Object.fromEntries(Object.keys(TABLES).map((k) => [k, []])), settings: { ...DEFAULT_SETTINGS }, profiles: [], audit: [], ...demoData() })
  const read = () => {
    if (!memory) { try { memory = JSON.parse(localStorage.getItem(KEY)) } catch { /* storage blocked */ } }
    return (memory ||= fresh())
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(memory)) } catch { /* keep in memory only */ } }
  const log = (table_name, action, old_row, new_row) => {
    memory.audit.unshift({ id: uid(), at: new Date().toISOString(), table_name, action, old_row, new_row, record_id: new_row.id })
    memory.audit.length = Math.min(memory.audit.length, 200)
  }
  return {
    demo: true,
    async loadAll() { return structuredClone(read()) },
    async insert(key, rows) {
      read()
      const made = [].concat(rows).map((r) => ({ id: uid(), created_at: new Date().toISOString(), archived_at: null, ...r }))
      for (const r of made) {
        if (key === 'tenancies') { const err = validateTenancy(r, memory); if (err) throw new Error(err) }
        memory[key].push(r); log(TABLES[key], 'INSERT', null, r)
      }
      save(); return made
    },
    async update(key, id, patch) {
      read()
      if (key === 'settings') { log('settings', 'UPDATE', memory.settings, { ...memory.settings, ...patch }); Object.assign(memory.settings, patch); return save() }
      const row = memory[key].find((r) => r.id === id)
      if (!row) throw new Error('Record not found')
      const next = { ...row, ...patch }
      if (key === 'tenancies' && !next.archived_at) { const err = validateTenancy(next, memory); if (err) throw new Error(err) }
      log(TABLES[key] || key, 'UPDATE', { ...row }, next); Object.assign(row, patch); save()
    },
    async upload(file) {
      if (file.size > 500_000) throw new Error('Demo mode only stores files under 500 KB.')
      return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file) })
    },
    async fileUrl(path) { return path },
    reset() { memory = fresh(); save() },
    auth: null,
  }
}
