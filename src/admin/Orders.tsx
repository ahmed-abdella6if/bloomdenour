import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { Category, Status, Totals } from '../lib/api'
import { explain, rpc, supabase } from '../lib/supabase'
import { dateTime, money, sizeLabel } from '../lib/util'
import { Picture } from '../components/Art'
import { TotalsList } from '../components/CartParts'
import { waLink } from '../components/Layout'
import { Skeleton } from '../components/ui'
import { cap, Confirm, Page, Panel, Rows, STATUSES, StatusTag, useAction } from './kit'

export type OrderRow = { id: string; order_number: string; customer_name: string; phone: string; city: string; status: Status; total: number; coupon_code: string | null; created_at: string; item_count: number }
const PAGE = 25

export function OrderTable({ q, empty }: { q: { data?: OrderRow[]; isError: boolean; error: unknown; refetch: () => void }; empty: ReactNode }) {
  const go = useNavigate()
  return <Rows q={q} empty={empty} head={['Order', 'Customer', 'Date', 'Items', 'Total', 'Status']}>{(rows) => rows.map((o) => (
    <tr key={o.id} className="cursor-pointer hover:bg-blush" onClick={() => go(`/admin/orders/${o.id}`)}>
      <td><Link to={`/admin/orders/${o.id}`} className="link num font-medium">{o.order_number}</Link></td><td><span dir="auto">{o.customer_name}</span><span className="block text-sm text-soft">{o.phone}, {o.city}</span></td>
      <td className="whitespace-nowrap">{dateTime(o.created_at)}</td><td className="num">{o.item_count}</td><td className="num whitespace-nowrap">{money(o.total)}{o.coupon_code && <span className="block text-sm text-soft">{o.coupon_code}</span>}</td><td><StatusTag s={o.status} /></td>
    </tr>))}</Rows>
}

export default function Orders() {
  const [p, setP] = useSearchParams()
  const [text, setText] = useState(p.get('q') ?? '')
  const status = p.get('status') ?? '', from = p.get('from') ?? '', to = p.get('to') ?? '', page = Number(p.get('page') ?? 0), search = p.get('q') ?? ''
  const set = (k: string, v: string) => setP((x) => { if (v) x.set(k, v); else x.delete(k); if (k !== 'page') x.delete('page'); return x }, { replace: true })
  useEffect(() => { const t = setTimeout(() => { if (text !== search) set('q', text) }, 300); return () => clearTimeout(t) }, [text])
  const q = useQuery({ queryKey: ['admin', 'orders', search, status, from, to, page], placeholderData: keepPreviousData,
    queryFn: () => rpc<{ total: number; rows: OrderRow[] }>('admin_orders', { p_search: search, p_status: status || null, p_from: from || null, p_to: to || null, p_limit: PAGE, p_offset: page * PAGE }) })
  const total = q.data?.total ?? 0, filtered = search || status || from || to
  return (
    <Page title="Orders">
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto] xl:items-end">
        <label className="text-sm">Search<input type="search" className="field mt-1" placeholder="Name, phone, order number or city" value={text} onChange={(e) => setText(e.target.value)} /></label>
        <label className="text-sm">Status<select className="field mt-1" value={status} onChange={(e) => set('status', e.target.value)}><option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></label>
        <label className="text-sm">From<input type="date" className="field mt-1" value={from} max={to || undefined} onChange={(e) => set('from', e.target.value)} /></label>
        <label className="text-sm">To<input type="date" className="field mt-1" value={to} min={from || undefined} onChange={(e) => set('to', e.target.value)} /></label>
        <button className="btn-line" disabled={!filtered} onClick={() => { setText(''); setP({}) }}>Clear</button>
      </div>
      <OrderTable q={{ ...q, data: q.data?.rows, refetch: () => void q.refetch() }} empty={filtered ? 'No orders match these filters.' : 'Orders will appear here the moment a customer checks out.'} />
      {total > 0 && <div className="num mt-4 flex items-center justify-between"><p className="text-sm text-soft">{page * PAGE + 1} to {Math.min(total, (page + 1) * PAGE)} of {total}</p>
        <div className="flex gap-2"><button className="btn-line px-5" disabled={!page} onClick={() => set('page', page > 1 ? String(page - 1) : '')}>Previous</button><button className="btn-line px-5" disabled={(page + 1) * PAGE >= total} onClick={() => set('page', String(page + 1))}>Next</button></div></div>}
    </Page>
  )
}

type Full = Totals & {
  id: string; order_number: string; status: Status; customer_id: string; customer_name: string; phone: string; whatsapp: string; city: string; address: string; notes: string; coupon_code: string | null; created_at: string; customer_order_count: number
  items: { id: string; kind: string; name: string; image_url: string | null; category: Category | null; size_ml: number | null; unit_original_price: number; unit_price: number; quantity: number; line_total: number; components: { id: string; name: string; category: Category; size_ml: number | null; quantity: number; unit_price: number }[] }[]
  history: { id: string; status: Status; created_at: string }[]; internal_notes: { id: string; body: string; created_at: string }[]
}

export function OrderPage() {
  const { id } = useParams()
  const q = useQuery({ queryKey: ['admin', 'order', id], queryFn: () => rpc<Full | null>('admin_order', { p_id: id }) })
  const [note, setNote] = useState(''), [cancel, setCancel] = useState(false)
  const status = useAction((s: Status) => rpc('set_order_status', { p_order: id, p_status: s }), 'Status updated', () => setCancel(false))
  const addNote = useAction((body: string) => supabase.from('order_notes').insert({ order_id: id, body }), 'Note added', () => setNote(''))
  const delNote = useAction((n: string) => supabase.from('order_notes').delete().eq('id', n), 'Note deleted')
  // opening an order counts as reading its notification
  const read = useAction((o: string) => supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('order_id', o).is('read_at', null))
  useEffect(() => { if (id) read.mutate(id) }, [id])
  if (q.isError) return <Page title="Order"><p className="text-wine">{explain(q.error)}</p></Page>
  if (q.data === null) return <Page title="Order not found"><Link className="link" to="/admin/orders">All orders</Link></Page>
  if (!q.data) return <Page title="Order"><Skeleton className="h-96" /></Page>
  const o = q.data
  return (
    <Page title={o.order_number} action={<label className="flex items-center gap-3"><span>Status</span><select className="field" value={o.status} disabled={status.isPending} onChange={(e) => { const s = e.target.value as Status; if (s === 'cancelled') setCancel(true); else status.mutate(s) }}>{STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}</select></label>}>
      <p className="-mt-4 mb-6 text-soft">{dateTime(o.created_at)} <span className="ml-2"><StatusTag s={o.status} /></span></p>
      <div className="grid items-start gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel title="Items"><ul className="divide-y divide-line">{o.items.map((i) => (
          <li key={i.id} className="flex gap-4 py-4 first:pt-0"><Picture src={i.image_url} alt="" size="thumb" className="size-16 shrink-0" />
            <div className="min-w-0 flex-1"><p className="font-medium" dir="auto">{i.name}</p>{i.kind === 'product' ? <p className="text-sm text-soft">{sizeLabel(i.category, i.size_ml)}</p> : <><p className="text-sm text-soft">Bundle, each contains:</p><ul className="mt-1 text-sm">{i.components.map((c) => <li key={c.id}>{c.quantity} × {c.name} ({sizeLabel(c.category, c.size_ml)})</li>)}</ul></>}
              <p className="num mt-1 text-sm">{i.quantity} × {money(i.unit_price)} {i.unit_original_price > i.unit_price && <s className="text-soft">{money(i.unit_original_price)}</s>}</p></div><p className="num whitespace-nowrap">{money(i.line_total)}</p></li>))}</ul>
          <div className="mt-2 ml-auto max-w-sm border-t border-line pt-5"><TotalsList t={o} couponCode={o.coupon_code} /></div></Panel>
        <div className="space-y-6">
          <Panel title="Customer"><dl className="space-y-3 [&_dt]:text-sm [&_dt]:text-soft">
            <div><dt>Name</dt><dd dir="auto">{o.customer_name}</dd></div><div><dt>Phone</dt><dd><a className="link" href={`tel:${o.phone}`}>{o.phone}</a></dd></div>
            <div><dt>WhatsApp</dt><dd><a className="link" href={waLink(o.whatsapp || o.phone)} target="_blank" rel="noreferrer">{o.whatsapp || o.phone}</a></dd></div>
            <div><dt>City</dt><dd dir="auto">{o.city}</dd></div><div><dt>Address</dt><dd dir="auto" className="whitespace-pre-line">{o.address}</dd></div>
            {o.notes && <div><dt>Notes from the customer</dt><dd dir="auto" className="whitespace-pre-line">{o.notes}</dd></div>}
            <div><Link className="link" to={`/admin/customers?id=${o.customer_id}`}>{o.customer_order_count} {o.customer_order_count === 1 ? 'order' : 'orders'} from this customer</Link></div></dl></Panel>
          <Panel title="Internal notes"><form onSubmit={(e) => { e.preventDefault(); if (note.trim()) addNote.mutate(note.trim()) }}><label className="sr-only" htmlFor="note">New note</label><textarea id="note" rows={2} dir="auto" className="field" placeholder="Only your team can see these" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn-line mt-2" disabled={!note.trim() || addNote.isPending}>Add note</button></form>
            <ul className="mt-4 divide-y divide-line">{o.internal_notes.map((n) => <li key={n.id} className="py-3"><p dir="auto" className="whitespace-pre-line">{n.body}</p><p className="text-sm text-soft">{dateTime(n.created_at)} <button className="ml-2 py-2 text-wine underline" onClick={() => delNote.mutate(n.id)}>Delete</button></p></li>)}</ul></Panel>
          <Panel title="History"><ol className="space-y-2">{o.history.map((h) => <li key={h.id} className="flex justify-between gap-3"><span>{cap(h.status)}</span><span className="text-sm text-soft">{dateTime(h.created_at)}</span></li>)}</ol></Panel>
        </div>
      </div>
      <Confirm open={cancel} title={`Cancel ${o.order_number}?`} text="The perfumes go back into stock and any coupon use is returned." action="Cancel order" busy={status.isPending} onNo={() => setCancel(false)} onYes={() => status.mutate('cancelled')} />
    </Page>
  )
}
