import { useState } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { Category, Status } from '../lib/api'
import { explain, rpc } from '../lib/supabase'
import { cx, day, money, sizeLabel } from '../lib/util'
import { Skeleton } from '../components/ui'
import { cap, Page, Panel, STATUSES } from './kit'
import { OrderTable, type OrderRow } from './Orders'

type Day = { day: string; revenue: number; orders: number }
type Stats = {
  orders: number; revenue: number; customers: number; products: number; pending: number; sales: Day[]; statuses: Partial<Record<Status, number>>
  best_products: { name: string; category: Category; size_ml: number | null; units: number }[]; best_bundles: { name: string; units: number; revenue: number }[]
  low_stock: { id: string; name: string; category: Category; size_ml: number | null; stock: number }[]; recent: OrderRow[]
}

function SalesChart({ data }: { data: Day[] }) {
  const [at, setAt] = useState<number | null>(null)
  const top = Math.max(...data.map((d) => d.revenue)) || 1000
  const step = 10 ** Math.floor(Math.log10(top)), max = Math.ceil(top / step) * step
  const d = at === null ? null : data[at]
  const labels = [0, Math.floor((data.length - 1) / 2), data.length - 1]
  return (
    <>
      <div className="num relative ml-16 h-56" onMouseLeave={() => setAt(null)}>
        {[0, 0.5, 1].map((f) => <div key={f} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${f * 100}%` }}><span className="absolute right-full -translate-y-1/2 pr-3 text-xs whitespace-nowrap text-soft">{(max * f).toLocaleString('en-US')}</span></div>)}
        <div className="absolute inset-0 flex">
          {data.map((x, i) => (
            <button key={x.day} type="button" tabIndex={-1} aria-hidden onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} className={cx('flex h-full flex-1 cursor-default items-end justify-center px-px', at === i && 'bg-petal/50')}>
              <span className="w-full max-w-6 rounded-t-[4px] bg-wine" style={{ height: `${(x.revenue / max) * 100}%` }} /></button>))}
        </div>
        {d && <div className="pointer-events-none absolute top-2 z-10 bg-ink px-3 py-2 text-sm whitespace-nowrap text-white" style={at! < data.length / 2 ? { left: `${((at! + 1) / data.length) * 100}%` } : { right: `${(1 - at! / data.length) * 100}%` }}><strong className="font-semibold">{money(d.revenue)}</strong><br />{day(d.day)}, {d.orders} {d.orders === 1 ? 'order' : 'orders'}</div>}
      </div>
      <div className="mt-2 ml-16 flex justify-between text-xs text-soft">{labels.map((i) => <span key={i}>{day(data[i].day)}</span>)}</div>
      <details className="mt-4 text-sm"><summary className="link inline-block">Show as a table</summary>
        <div className="mt-3 max-h-64 overflow-y-auto"><table className="num w-full text-left"><thead><tr><th>Day</th><th>Orders</th><th>Revenue</th></tr></thead><tbody>{data.map((x) => <tr key={x.day}><td className="py-1">{day(x.day)}</td><td>{x.orders}</td><td>{money(x.revenue)}</td></tr>)}</tbody></table></div></details>
    </>
  )
}

export default function Overview() {
  const [days, setDays] = useState(30)
  const q = useQuery({ queryKey: ['admin', 'overview', days], queryFn: () => rpc<Stats>('admin_overview', { p_days: days }), placeholderData: keepPreviousData })
  if (q.isError) return <Page title="Overview"><p className="text-wine">{explain(q.error)} <button className="link" onClick={() => q.refetch()}>Try again</button></p></Page>
  const s = q.data
  if (!s) return <Page title="Overview"><Skeleton className="h-96" /></Page>
  const rank = (rows: { name: string; note?: string; units: number }[], empty: string) => rows.length ? (
    <ol className="space-y-3">{rows.map((r, i) => <li key={i}><div className="flex justify-between gap-3"><span dir="auto">{r.name} {r.note && <span className="text-sm text-soft">{r.note}</span>}</span><span className="num shrink-0">{r.units} sold</span></div><div className="mt-1 h-1.5 bg-blush"><div className="h-full rounded-r-[3px] bg-bloom" style={{ width: `${(r.units / rows[0].units) * 100}%` }} /></div></li>)}</ol>) : <p className="text-soft">{empty}</p>
  return (
    <Page title="Overview">
      <dl className="num grid grid-cols-2 border-t border-l border-line bg-white md:grid-cols-5 [&>*]:border-r [&>*]:border-b [&>*]:border-line [&>*]:p-5">
        <div className="col-span-2 md:col-span-1"><dt className="text-sm text-soft">Revenue</dt><dd className="mt-1 font-display text-3xl text-wine">{money(s.revenue)}</dd></div>
        <div><dt className="text-sm text-soft">Orders</dt><dd className="mt-1 font-display text-3xl">{s.orders}</dd></div>
        <Link to="/admin/orders?status=pending" className="hover:bg-petal/40"><dt className="text-sm text-soft">Pending orders</dt><dd className="mt-1 font-display text-3xl">{s.pending}</dd></Link>
        <div><dt className="text-sm text-soft">Customers</dt><dd className="mt-1 font-display text-3xl">{s.customers}</dd></div>
        <div><dt className="text-sm text-soft">Products</dt><dd className="mt-1 font-display text-3xl">{s.products}</dd></div>
      </dl>
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Panel title="Revenue by day" action={<div role="group" aria-label="Period" className="flex border border-rose">{[7, 30, 90].map((n) => <button key={n} aria-pressed={days === n} onClick={() => setDays(n)} className={cx('min-h-10 px-4 text-sm', days === n ? 'bg-wine text-white' : 'hover:bg-petal')}>{n} days</button>)}</div>}><SalesChart data={s.sales} /></Panel>
        <Panel title="Orders by status"><ul className="divide-y divide-line">{STATUSES.map((x) => <li key={x}><Link to={`/admin/orders?status=${x}`} className="flex min-h-11 items-center justify-between hover:text-wine"><span>{cap(x)}</span><span className="num">{s.statuses[x] ?? 0}</span></Link></li>)}</ul></Panel>
        <div className="grid gap-6 md:grid-cols-2 xl:col-span-2 xl:grid-cols-3">
          <Panel title="Best-selling perfumes">{rank(s.best_products.map((p) => ({ ...p, note: sizeLabel(p.category, p.size_ml) })), 'Sales will show here, including perfumes sold inside bundles.')}</Panel>
          <Panel title="Best-selling bundles">{rank(s.best_bundles, 'No bundles sold yet.')}</Panel>
          <Panel title="Running low">{s.low_stock.length ? <ul className="space-y-2.5">{s.low_stock.map((p) => <li key={p.id} className="flex justify-between gap-3"><span dir="auto">{p.name} <span className="text-sm text-soft">{sizeLabel(p.category, p.size_ml)}</span></span><span className="num shrink-0 font-medium text-wine">{p.stock ? `${p.stock} left` : 'Sold out'}</span></li>)}</ul> : <p className="text-soft">Every perfume is well stocked.</p>}</Panel>
        </div>
      </div>
      <h2 className="mt-9 mb-4 text-2xl">Recent orders</h2>
      <OrderTable q={{ ...q, data: s.recent, refetch: () => void q.refetch() }} empty="No orders yet." />
    </Page>
  )
}
