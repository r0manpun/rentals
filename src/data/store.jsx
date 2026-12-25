import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabaseAdapter } from './supabaseAdapter.js'
import { localAdapter } from './localAdapter.js'
import { expectedCharges, diffCharges } from '../domain/rent.js'
import { dueRecurring } from '../domain/finance.js'
import { today } from '../domain/dates.js'
import { fmtMoney } from '../domain/money.js'

const url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const api = url && key && import.meta.env.MODE !== 'demo' ? supabaseAdapter(url, key) : localAdapter()

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

/** Bring stored rent charges and recurring bills up to date. */
async function sync(data) {
  const expected = data.tenancies.flatMap((t) => expectedCharges(t, data.rentChanges, today(), data.settings.proration_method))
  const { inserts, updates } = diffCharges(data.charges, expected)
  const bills = dueRecurring(data)
  // Another device may have created the same row a moment ago; that is fine.
  const once = (p) => p.catch((e) => { if (!/duplicate key/i.test(e.message)) throw e })
  if (inserts.length) await once(api.insert('charges', inserts))
  for (const u of updates) await api.update('charges', u.id, u.patch)
  if (bills.length) await once(api.insert('expenses', bills))
  return inserts.length + updates.length + bills.length > 0
}

export function StoreProvider({ user, children }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const queue = useRef(Promise.resolve())
  const reload = useCallback(() => {
    // Queued so two refreshes can never generate the same charge twice.
    const job = queue.current.then(async () => {
      let next = await api.loadAll()
      const me = api.demo ? { role: 'admin', full_name: 'Demo user' } : next.profiles.find((p) => p.id === user.id)
      if (me && me.role !== 'pending' && await sync(next)) next = await api.loadAll()
      setData({ ...next, me }); setError('')
    }).catch((e) => setError(e.message))
    queue.current = job
    return job
  }, [user])
  useEffect(() => { reload() }, [reload])

  // Every write goes through here so the screen and the rent schedule stay current.
  const run = useCallback(async (fn) => { try { return await fn(api) } finally { await reload() } }, [reload])
  const save = (table, values, id) => run((a) => (id ? a.update(table, id, values) : a.insert(table, values)))
  const archive = (table, id) => save(table, { archived_at: new Date().toISOString() }, id)

  if (error && !data) return <p className="p-8 text-red-700">Could not load your data: {error}</p>
  if (!data) return <p className="p-8">Loading…</p>
  const money = (v) => fmtMoney(v, data.settings.currency)
  const isAdmin = data.me?.role === 'admin'
  return <Ctx.Provider value={{ data, save, archive, run, reload, money, isAdmin, error }}>{children}</Ctx.Provider>
}
