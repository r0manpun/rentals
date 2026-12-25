import { createClient } from '@supabase/supabase-js'
import { TABLES } from './tables.js'

export function supabaseAdapter(url, key) {
  const sb = createClient(url, key)
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data }
  const all = async (table, order = 'created_at') => { // Supabase returns at most 1000 rows per request
    const out = []
    for (let i = 0; ; i += 1000) {
      const page = check(await sb.from(table).select('*').order(order).order('id').range(i, i + 999))
      out.push(...page); if (page.length < 1000) return out
    }
  }
  return {
    demo: false,
    async loadAll() {
      const entries = await Promise.all(Object.entries(TABLES).map(async ([k, t]) => [k, await all(t)]))
      const data = Object.fromEntries(entries)
      data.settings = check(await sb.from('settings').select('*').eq('id', 1).single())
      data.profiles = await all('profiles')
      data.audit = check(await sb.from('audit_log').select('*').order('id', { ascending: false }).limit(200)) || []
      return data
    },
    async insert(key, rows) { return check(await sb.from(TABLES[key]).insert(rows).select()) },
    async update(key, id, patch) { check(await sb.from(key === 'settings' || key === 'profiles' ? key : TABLES[key]).update(patch).eq('id', id).select().single()) },
    async upload(file, folder) {
      const path = `${folder}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\- ]/g, '_')}`
      check(await sb.storage.from('documents').upload(path, file))
      return path
    },
    async fileUrl(path) { return check(await sb.storage.from('documents').createSignedUrl(path, 300)).signedUrl },
    auth: {
      async user() { const { data } = await sb.auth.getSession(); return data.session?.user || null },
      onChange(fn) { const { data } = sb.auth.onAuthStateChange((event, s) => fn(event, s?.user || null)); return () => data.subscription.unsubscribe() },
      async signIn(email, password) { check(await sb.auth.signInWithPassword({ email, password })) },
      async signUp(email, password, full_name) { check(await sb.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: location.origin } })) },
      async reset(email) { check(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin })) },
      async setPassword(password) { check(await sb.auth.updateUser({ password })) },
      async signOut() { await sb.auth.signOut() },
    },
  }
}
