import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { dateTime, money } from '../lib/util'
import { waLink } from '../components/Layout'
import { CloseButton, Dialog } from '../components/ui'
import { Page, Panel, RowActions, Rows, useAction, useRows } from './kit'
import { OrderTable, type OrderRow } from './Orders'

type Customer = { id: string; name: string; phone: string; whatsapp: string; city: string; address: string; order_count: number; total_spent: number; last_order_at: string | null; created_at: string }

/** Cells that start like a formula are quoted so a spreadsheet never runs them. */
function csv(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => { const s = String(v ?? ''); return `"${(typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"` }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function Customers() {
  const q = useRows<Customer>('customer_stats', 'created_at'), subs = useRows<{ id: string; email: string; created_at: string }>('newsletter_subscribers', 'created_at')
  const [p, setP] = useSearchParams(), [text, setText] = useState('')
  const w = text.toLowerCase().trim()
  const rows = q.data?.filter((c) => [c.name, c.phone, c.whatsapp, c.city].join(' ').toLowerCase().includes(w)).sort((a, b) => b.total_spent - a.total_spent)
  const c = q.data?.find((x) => x.id === p.get('id'))
  const orders = useQuery({ queryKey: ['admin', 'customer-orders', c?.id], enabled: Boolean(c), queryFn: async () => { const { data, error } = await supabase.from('orders').select('*').eq('customer_id', c!.id).order('created_at', { ascending: false }); if (error) throw error; const { data: items, error: e2 } = await supabase.from('order_items').select('order_id,quantity').in('order_id', data.map((o) => o.id)); if (e2) throw e2; return data.map((o) => ({ ...o, item_count: items.filter((i) => i.order_id === o.id).reduce((n, i) => n + i.quantity, 0) })) as OrderRow[] } })
  const unsub = useAction((id: string) => supabase.from('newsletter_subscribers').delete().eq('id', id), 'Removed')
  return (
    <Page title="Customers" action={<button className="btn-line" disabled={!rows?.length} onClick={() => csv('customers.csv', [['Name', 'Phone', 'WhatsApp', 'City', 'Address', 'Orders', 'Total spent'], ...rows!.map((x) => [x.name, x.phone, x.whatsapp, x.city, x.address, x.order_count, x.total_spent])])}><Download size={17} />Export</button>}>
      <input type="search" aria-label="Search customers" placeholder="Search name, phone or city" className="field mb-5 max-w-sm" value={text} onChange={(e) => setText(e.target.value)} />
      <Rows q={{ ...q, data: rows, refetch: () => void q.refetch() }} empty={w ? 'No customers match.' : 'Customers appear here after their first order.'} head={['Customer', 'City', 'Orders', 'Total spent', 'Last order']}>
        {(list) => list.map((x) => <tr key={x.id} className="cursor-pointer hover:bg-blush" onClick={() => setP({ id: x.id })}><td><button className="link font-medium" dir="auto">{x.name}</button><span className="block text-sm text-soft">{x.phone}</span></td><td dir="auto">{x.city}</td><td className="num">{x.order_count}</td><td className="num">{money(x.total_spent)}</td><td>{x.last_order_at && dateTime(x.last_order_at)}</td></tr>)}
      </Rows>
      <div className="mt-8"><Panel title="Newsletter list" action={<button className="btn-line" disabled={!subs.data?.length} onClick={() => csv('newsletter.csv', [['Email', 'Joined'], ...subs.data!.map((s) => [s.email, s.created_at])])}><Download size={17} />Export</button>}>
        {subs.data?.length ? <ul className="max-h-72 divide-y divide-line overflow-y-auto">{subs.data.map((s) => <li key={s.id} className="flex items-center justify-between"><span>{s.email} <span className="text-sm text-soft">{dateTime(s.created_at)}</span></span><RowActions name={s.email} onDelete={() => unsub.mutate(s.id)} /></li>)}</ul> : <p className="text-soft">Nobody has signed up yet.</p>}</Panel></div>
      <Dialog open={Boolean(c)} onClose={() => setP({})} label="Customer" className="!max-w-4xl">{c && <div className="p-6">
        <div className="flex items-start justify-between"><h2 className="text-3xl" dir="auto">{c.name}</h2><CloseButton onClick={() => setP({})} /></div>
        <p className="num mt-1"><strong className="font-semibold">{money(c.total_spent)}</strong> spent across {c.order_count} {c.order_count === 1 ? 'order' : 'orders'}</p>
        <dl className="my-6 grid gap-4 sm:grid-cols-2 [&_dt]:text-sm [&_dt]:text-soft"><div><dt>Phone</dt><dd><a className="link" href={`tel:${c.phone}`}>{c.phone}</a></dd></div><div><dt>WhatsApp</dt><dd><a className="link" href={waLink(c.whatsapp || c.phone)} target="_blank" rel="noreferrer">{c.whatsapp || c.phone}</a></dd></div><div><dt>City</dt><dd dir="auto">{c.city}</dd></div><div><dt>Address</dt><dd dir="auto">{c.address}</dd></div></dl>
        <OrderTable q={{ ...orders, refetch: () => void orders.refetch() }} empty="No orders." /></div>}</Dialog>
    </Page>
  )
}
