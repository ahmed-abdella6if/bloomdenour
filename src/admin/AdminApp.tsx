import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Bell, ChartNoAxesColumn, ExternalLink, Gift, House, LogOut, Menu, Package, Settings as Cog, ShoppingBag, TicketPercent, Users, Volume2, VolumeX } from 'lucide-react'
import { explain, rpc, supabase } from '../lib/supabase'
import { cx, dateTime, money, useSeo } from '../lib/util'
import { CloseButton, Dialog, Field, Spinner, toast } from '../components/ui'
import { useAction } from './kit'
import Overview from './Overview'
import Products from './Products'
import Bundles from './Bundles'
import Orders, { OrderPage } from './Orders'
import Coupons from './Coupons'
import Customers from './Customers'
import Homepage from './Homepage'
import Settings from './Settings'

const NAV = [
  ['/admin', 'Overview', ChartNoAxesColumn], ['/admin/orders', 'Orders', ShoppingBag], ['/admin/products', 'Products', Package], ['/admin/bundles', 'Bundles', Gift],
  ['/admin/coupons', 'Coupons', TicketPercent], ['/admin/customers', 'Customers', Users], ['/admin/homepage', 'Homepage', House], ['/admin/settings', 'Settings', Cog],
] as const

export default function AdminApp() {
  const [session, setSession] = useState<Session | null | undefined>()
  const qc = useQueryClient()
  useSeo({ title: 'Dashboard | Bloom de Nour', noindex: true })
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((event, s) => { setSession(s); if (event === 'SIGNED_OUT') qc.removeQueries({ queryKey: ['admin'] }) })
    return () => data.subscription.unsubscribe()
  }, [qc])
  const uid = session?.user.id
  // Only decides which screen to draw. The database checks every read and change itself.
  const admin = useQuery({ queryKey: ['admin', 'me', uid], queryFn: () => rpc<boolean>('am_i_admin'), enabled: Boolean(uid), staleTime: Infinity })
  if (session === undefined || (uid && admin.isPending)) return <div className="grid min-h-dvh place-items-center text-wine"><Spinner /></div>
  if (!uid) return <Login />
  if (!admin.data) return (
    <div className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-3xl">{admin.isError ? 'Could not check your access' : 'This account is not an admin'}</h1><p className="mt-3 text-soft">{admin.isError ? explain(admin.error) : 'Ask the store owner to add you, or sign in with another account.'}</p>
      <div className="mt-6 flex justify-center gap-3">{admin.isError && <button className="btn-wine" onClick={() => admin.refetch()}>Try again</button>}<button className="btn-line" onClick={() => supabase.auth.signOut()}>Sign out</button></div></div></div>)
  return <Shell />
}

function Login() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(/invalid/i.test(error.message) ? 'The email or password is not correct.' : explain(error))
    setBusy(false)
  }
  return (
    <main className="grid min-h-dvh place-items-center bg-petal p-5">
      <form onSubmit={submit} className="swept w-full max-w-md space-y-5 bg-blush p-8 md:p-10">
        <img src="/logo.webp" alt="Bloom de Nour" width={190} height={135} className="mx-auto" />
        <h1 className="text-center text-3xl">Store dashboard</h1>
        <Field label="Email">{(p) => <input {...p} type="email" required autoComplete="username" className="field" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password">{(p) => <input {...p} type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error && <p role="alert" className="font-medium text-wine">{error}</p>}
        <button className="btn-wine w-full" disabled={busy}>{busy ? <Spinner /> : 'Sign in'}</button>
      </form>
    </main>
  )
}

type Note = { id: string; order_id: string; order_number: string; customer_name: string; total: number; read_at: string | null; created_at: string }
let audio: AudioContext | undefined
function chime() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
    ;[659.25, 987.77].forEach((hz, i) => {
      const o = audio!.createOscillator(), g = audio!.createGain(), t = audio!.currentTime + i * 0.16
      o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      o.connect(g).connect(audio!.destination); o.start(t); o.stop(t + 1)
    })
  } catch { /* no audio on this device */ }
}

function useNotifications() {
  const qc = useQueryClient()
  const [sound, setSound] = useState(() => localStorage.getItem('bloom-sound') !== 'off')
  const [live, setLive] = useState(false)
  const soundRef = useRef(sound); soundRef.current = sound
  const list = useQuery({ queryKey: ['admin', 'notifications'], queryFn: async () => { const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30); if (error) throw error; return data as Note[] } })
  const unread = useQuery({ queryKey: ['admin', 'unread'], queryFn: async () => { const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null); if (error) throw error; return count ?? 0 } })
  useEffect(() => {
    // browsers only allow sound after the first click on the page
    const unlock = () => { audio ??= new AudioContext(); void audio.resume() }
    window.addEventListener('pointerdown', unlock, { once: true })
    let dropped = false
    const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] })
    const ch = supabase.channel('admin-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, ({ new: n }) => {
        const x = n as Note
        toast(`New order ${x.order_number} from ${x.customer_name}, ${money(x.total)}`)
        if (soundRef.current) chime()
        void refresh()
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, () => void refresh())
      .subscribe((s) => { const ok = s === 'SUBSCRIBED'; setLive(ok); if (ok && dropped) void refresh(); if (!ok) dropped = true })
    return () => { window.removeEventListener('pointerdown', unlock); void supabase.removeChannel(ch) }
  }, [qc])
  const toggleSound = useCallback(() => setSound((s) => { localStorage.setItem('bloom-sound', s ? 'off' : 'on'); if (!s) chime(); return !s }), [])
  return { list, unread: unread.data ?? 0, sound, toggleSound, live }
}

function Shell() {
  const n = useNotifications()
  const [menu, setMenu] = useState(false), [bell, setBell] = useState(false)
  const { pathname } = useLocation(), go = useNavigate()
  useEffect(() => { setMenu(false); setBell(false); window.scrollTo(0, 0) }, [pathname])
  const read = useAction((id: string | null) => { const u = supabase.from('notifications').update({ read_at: new Date().toISOString() }); return id ? u.eq('id', id) : u.is('read_at', null) })
  const nav = (
    <nav aria-label="Dashboard" className="flex flex-1 flex-col gap-0.5">
      {NAV.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/admin'} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 px-4 transition-colors', isActive ? 'bg-wine text-white' : 'hover:bg-petal')}><Icon size={18} />{label}</NavLink>)}
      <a href="/" target="_blank" className="mt-auto flex min-h-11 items-center gap-3 px-4 hover:bg-petal"><ExternalLink size={18} />View store</a>
      <button className="flex min-h-11 items-center gap-3 px-4 hover:bg-petal" onClick={() => supabase.auth.signOut()}><LogOut size={18} />Sign out</button>
    </nav>
  )
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-white py-6 lg:flex"><Link to="/admin" className="mb-6 px-4"><img src="/wordmark.webp" alt="Bloom de Nour dashboard" width={180} height={27} /></Link>{nav}</aside>
      <Dialog open={menu} onClose={() => setMenu(false)} side="left" label="Menu"><div className="flex h-full flex-col bg-white pb-6"><div className="flex justify-end px-5 py-3"><CloseButton onClick={() => setMenu(false)} /></div>{nav}</div></Dialog>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-blush/95 px-3 backdrop-blur-sm md:px-9">
          <button className="grid size-11 place-items-center text-wine lg:hidden" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={22} /></button>
          <p className="text-sm text-soft"><span className={cx('mr-2 inline-block size-2 rounded-full', n.live ? 'bg-[#2f8a4e]' : 'bg-bloom')} />{n.live ? 'Live' : 'Connecting'}</p>
          <button className="ml-auto grid size-11 place-items-center text-wine" aria-pressed={n.sound} aria-label="Order sound" title={n.sound ? 'Order sound is on' : 'Order sound is off'} onClick={n.toggleSound}>{n.sound ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
          <button className="relative grid size-11 place-items-center text-wine" aria-label={`Notifications, ${n.unread} unread`} onClick={() => setBell(true)}><Bell size={20} />
            {n.unread > 0 && <span className="num absolute top-0.5 right-0 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full bg-wine px-1 text-[0.7rem] font-semibold text-white">{n.unread > 99 ? '99+' : n.unread}</span>}</button>
        </header>
        <Dialog open={bell} onClose={() => setBell(false)} side="right" label="Notifications">
          <div className="flex h-full flex-col"><div className="flex items-center justify-between border-b border-line px-6 py-4"><h2 className="text-2xl">Notifications</h2><CloseButton onClick={() => setBell(false)} /></div>
            {n.unread > 0 && <button className="link min-h-11 self-start px-6 pt-3" onClick={() => read.mutate(null)}>Mark all as read</button>}
            <ul className="flex-1 divide-y divide-line overflow-y-auto">
              {n.list.data?.map((x) => (
                <li key={x.id} className={cx('flex items-start gap-2 pr-3', !x.read_at && 'bg-petal/50')}>
                  <button className="flex-1 px-6 py-4 text-left hover:bg-petal" onClick={() => { if (!x.read_at) read.mutate(x.id); setBell(false); go(`/admin/orders/${x.order_id}`) }}>
                    <span className="flex justify-between gap-3"><strong className="font-semibold">{x.order_number}</strong><span className="num">{money(x.total)}</span></span><span className="block" dir="auto">{x.customer_name}</span><span className="text-sm text-soft">{dateTime(x.created_at)}{!x.read_at && ', unread'}</span></button>
                  {!x.read_at && <button className="mt-2 min-h-11 px-2 text-sm text-wine underline" onClick={() => read.mutate(x.id)}>Mark read</button>}
                </li>))}
              {n.list.data?.length === 0 && <li className="p-10 text-center text-soft">New orders will appear here as they come in.</li>}
            </ul></div>
        </Dialog>
        <main>
          <Routes>
            <Route index element={<Overview />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/:id" element={<OrderPage />} />
            <Route path="products" element={<Products />} />
            <Route path="bundles" element={<Bundles />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="customers" element={<Customers />} />
            <Route path="homepage" element={<Homepage />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}
