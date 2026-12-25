import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import { StoreProvider, api, useStore } from './data/store.jsx'
import { Button, Card, Form, cx } from './components/ui.jsx'
import Dashboard from './pages/Dashboard.jsx'
import { Properties, PropertyDetail, Rooms } from './pages/Properties.jsx'
import { Tenants, TenantDetail } from './pages/Tenants.jsx'
import Payments from './pages/Payments.jsx'
import Deposits from './pages/Deposits.jsx'
import Expenses from './pages/Expenses.jsx'
import Reports from './pages/Reports.jsx'
import Settings from './pages/Settings.jsx'

const NAV = [['/', 'Dashboard', '▦'], ['/properties', 'Houses', '⌂'], ['/rooms', 'Rooms', '▢'], ['/tenants', 'Tenants', '☺'], ['/payments', 'Rent Payments', '£'], ['/deposits', 'Deposits', '◈'], ['/expenses', 'Expenses', '−'], ['/reports', 'Financial Reports', '▤'], ['/settings', 'Settings', '⚙']]

// Read before the router or Supabase rewrites the address.
const cameFromReset = location.hash.includes('type=recovery')

function Shell() {
  const { data, error, isAdmin } = useStore()
  const [more, setMore] = useState(false)
  if (!data.me || data.me.role === 'pending') return <div className="mx-auto max-w-md p-8"><Card title="Waiting for approval"><p className="mb-3 text-sm">An administrator needs to approve your account before you can see any records.</p><Button onClick={() => api.auth.signOut()}>Sign out</Button></Card></div>
  const link = ([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMore(false)}
    className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', isActive ? 'bg-teal-700 text-white' : 'text-slate-700 hover:bg-slate-100')}><span aria-hidden className="w-4 text-center">{icon}</span>{label}</NavLink>
  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-white p-3 lg:block">
        <div className="sticky top-3 space-y-1"><div className="mb-3 px-3 font-bold">{data.settings.business_name}</div>{NAV.map(link)}
          {api.auth && <button type="button" className="px-3 pt-3 text-xs text-slate-500 underline cursor-pointer" onClick={() => api.auth.signOut()}>Sign out ({isAdmin ? 'administrator' : 'manager'})</button>}</div>
      </aside>
      <main className="min-w-0 flex-1 p-3 pb-24 sm:p-6 lg:pb-6">
        {api.demo && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Demo mode with made-up sample data, saved only in this browser. Connect Supabase before entering real records.</p>}
        {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
        <Routes>
          <Route path="/" element={<Dashboard />} /><Route path="/properties" element={<Properties />} /><Route path="/properties/:id" element={<PropertyDetail />} />
          <Route path="/rooms" element={<Rooms />} /><Route path="/tenants" element={<Tenants />} /><Route path="/tenants/:id" element={<TenantDetail />} />
          <Route path="/payments" element={<Payments />} /><Route path="/deposits" element={<Deposits />} /><Route path="/expenses" element={<Expenses />} />
          <Route path="/reports" element={<Reports />} /><Route path="/settings" element={<Settings />} /><Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white lg:hidden">
        {more && <div className="grid grid-cols-2 gap-1 border-b border-slate-200 p-2">{NAV.slice(4).map(link)}{api.auth && <Button variant="ghost" onClick={() => api.auth.signOut()}>Sign out</Button>}</div>}
        <div className="grid grid-cols-5 text-center text-xs">
          {[NAV[0], NAV[1], NAV[3], NAV[4]].map(([to, label, icon]) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setMore(false)} className={({ isActive }) => cx('py-2', isActive && 'font-semibold text-teal-700')}><div aria-hidden className="text-lg">{icon}</div>{label.replace('Rent ', '')}</NavLink>)}
          <button type="button" className="py-2 cursor-pointer" aria-expanded={more} onClick={() => setMore(!more)}><div aria-hidden className="text-lg">≡</div>More</button>
        </div>
      </nav>
    </div>
  )
}

function Login({ recovery, onDone }) {
  const [mode, setMode] = useState('in')
  const [msg, setMsg] = useState('')
  const email = { name: 'email', label: 'Email', type: 'email', required: true, full: true }
  const password = { name: 'password', label: recovery ? 'New password' : 'Password', type: 'password', required: true, full: true, hint: mode === 'up' || recovery ? 'At least 10 characters.' : undefined }
  const config = recovery ? { title: 'Choose a new password', fields: [password], submit: 'Save password', go: async (v) => { await api.auth.setPassword(v.password); onDone() } }
    : mode === 'up' ? { title: 'Create account', fields: [{ name: 'name', label: 'Your name', required: true, full: true }, email, password], submit: 'Create account', go: async (v) => { await api.auth.signUp(v.email, v.password, v.name); setMsg('Check your email to confirm your account.') } }
    : mode === 'reset' ? { title: 'Reset password', fields: [email], submit: 'Send reset link', go: async (v) => { await api.auth.reset(v.email); setMsg('If that address has an account, a reset link is on its way.') } }
    : { title: 'Sign in', fields: [email, password], submit: 'Sign in', go: (v) => api.auth.signIn(v.email, v.password) }
  return (
    <div className="mx-auto max-w-sm p-6 pt-16"><Card title={config.title}>
      <Form key={config.title} fields={config.fields} submit={config.submit} onSubmit={config.go} validate={(v) => ((mode === 'up' || recovery) && v.password.length < 10 ? 'Use at least 10 characters.' : null)} />
      {msg && <p className="mt-3 text-sm text-teal-700">{msg}</p>}
      {!recovery && <div className="mt-4 flex gap-4 text-sm text-teal-700">{[['in', 'Sign in'], ['up', 'Create account'], ['reset', 'Forgot password?']].filter(([m]) => m !== mode).map(([m, l]) => <button type="button" key={m} className="underline cursor-pointer" onClick={() => { setMode(m); setMsg('') }}>{l}</button>)}</div>}
    </Card></div>
  )
}

export default function App() {
  const [user, setUser] = useState(api.auth ? undefined : { id: 'demo' })
  const [recovery, setRecovery] = useState(cameFromReset)
  useEffect(() => {
    if (!api.auth) return
    api.auth.user().then(setUser)
    return api.auth.onChange((event, u) => { if (event === 'PASSWORD_RECOVERY') setRecovery(true); setUser((old) => (old?.id === u?.id ? old : u)) })
  }, [])
  if (user === undefined) return <p className="p-8">Loading…</p>
  if (!user || recovery) return <Login recovery={recovery && !!user} onDone={() => setRecovery(false)} />
  return <StoreProvider key={user.id} user={user}><HashRouter><Shell /></HashRouter></StoreProvider>
}
