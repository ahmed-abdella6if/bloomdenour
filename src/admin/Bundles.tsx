import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { BundleItem } from '../lib/api'
import { rpc, supabase } from '../lib/supabase'
import { cx, money, sizeLabel, slugify } from '../lib/util'
import { Picture } from '../components/Art'
import { Quantity, toast } from '../components/ui'
import { Confirm, Fields, FormDialog, Page, RowActions, Rows, Tag, useAction, useRows, type F } from './kit'
import type { AdminProduct } from './Products'

export type AdminBundle = { id: string; slug: string; name: string; description: string; ar: Record<string, string>; image_url: string | null; price: number; stock: number | null; is_active: boolean; is_featured: boolean; starts_at: string | null; ends_at: string | null; items: BundleItem[]; original_total: number; is_live: boolean; available: number }
type Pick = { product_id: string; quantity: number }
type Draft = Partial<Omit<AdminBundle, 'items'>> & { items: Pick[]; stock_was?: number | null }

export default function Bundles() {
  const q = useRows<AdminBundle>('bundle_details', 'created_at'), products = useRows<AdminProduct>('product_details', 'name', true)
  const [d, setD] = useState<Draft | null>(null), [del, setDel] = useState<AdminBundle | null>(null), [find, setFind] = useState('')
  const save = useAction((p: Draft) => rpc('save_bundle', { p }), 'Bundle saved', () => setD(null))
  const remove = useAction((id: string) => supabase.from('bundles').delete().eq('id', id), 'Bundle deleted', () => setDel(null))
  const of = (id: string) => products.data?.find((p) => p.id === id)
  const original = d?.items.reduce((s, i) => s + (of(i.product_id)?.price ?? 0) * i.quantity, 0) ?? 0
  const saving = original - (d?.price ?? 0)
  const setQty = (id: string, quantity: number) => setD((x) => x && { ...x, items: quantity < 1 ? x.items.filter((i) => i.product_id !== id) : x.items.some((i) => i.product_id === id) ? x.items.map((i) => (i.product_id === id ? { ...i, quantity } : i)) : [...x.items, { product_id: id, quantity }] })
  function submit() {
    if (!d!.items.length) return toast('Add at least one perfume to the bundle.', true)
    if (d!.starts_at && d!.ends_at && d!.starts_at >= d!.ends_at) return toast('The bundle must end after it starts.', true)
    save.mutate({ ...d!, name: d!.name!.trim(), slug: slugify(d!.slug || d!.name!) })
  }
  const part = (fields: F[]) => <Fields fields={fields} value={d!} onChange={(v) => setD(v as Draft)} />
  const open = (x: Draft) => { setFind(''); setD(x) }
  return (
    <Page title="Bundles" action={<button className="btn-wine" onClick={() => open({ name: '', slug: '', description: '', ar: {}, image_url: null, stock: null, is_active: true, is_featured: false, items: [] })}><Plus size={18} />Create bundle</button>}>
      <Rows q={{ ...q, refetch: () => void q.refetch() }} empty="No bundles yet. Mix full size and travel size perfumes at one price." head={['Bundle', 'Contains', 'Price', 'Can sell', 'Shown as', '']}>
        {(list) => list.map((b) => (
          <tr key={b.id}><td><div className="flex items-center gap-3"><Picture src={b.image_url} alt="" size="thumb" className="size-14 shrink-0" /><span className="font-medium" dir="auto">{b.name}</span></div></td>
            <td className="text-sm">{b.items.map((i) => <span key={i.product_id} className="block">{i.quantity} × {i.name} <span className="text-soft">({sizeLabel(i.category, i.size_ml)})</span></span>)}</td>
            <td className="num whitespace-nowrap">{money(b.price)}{b.original_total > b.price && <span className="block text-sm text-soft">saves {money(b.original_total - b.price)}</span>}</td><td className="num">{b.available}</td>
            <td>{!b.is_active ? <Tag quiet>Off</Tag> : !b.is_live && <Tag quiet>Outside its dates</Tag>}{b.is_featured && <Tag>Featured</Tag>}{b.items.some((i) => !i.is_active) && <Tag quiet>Has a hidden perfume</Tag>}</td>
            <td><RowActions name={b.name} onEdit={() => open({ ...b, stock_was: b.stock, items: b.items.map(({ product_id, quantity }) => ({ product_id, quantity })) })} onDelete={() => setDel(b)} /></td></tr>))}
      </Rows>
      <FormDialog title={d?.id ? 'Edit bundle' : 'Create bundle'} open={Boolean(d)} onClose={() => setD(null)} onSave={submit} busy={save.isPending}>
        {d && <>
          {part([{ name: 'name', label: 'Name', required: true, ar: true }, { name: 'description', label: 'Description', type: 'area', ar: true }, { name: 'image_url', label: 'Bundle picture', type: 'image', folder: 'bundles', hint: 'Without one, the store shows the perfumes side by side.' }])}
          <fieldset className="border border-line bg-white p-5"><legend className="px-2 font-display text-xl text-wine">Perfumes in this bundle</legend>
            <ul className="divide-y divide-line">{d.items.map((i) => { const p = of(i.product_id); return p && (
              <li key={i.product_id} className="flex flex-wrap items-center gap-3 py-3"><Picture src={p.images[0]} alt="" size="thumb" className="size-12 shrink-0" /><div className="min-w-32 flex-1"><p dir="auto">{p.name}</p><p className="num text-sm text-soft">{sizeLabel(p.category, p.size_ml)}, {money(p.price)}, {p.stock} in stock</p></div>
                <Quantity small name={p.name} value={i.quantity} max={99} onChange={(n) => setQty(p.id, n)} /><button type="button" className="min-h-11 px-2 text-wine underline" onClick={() => setQty(p.id, 0)}>Remove</button></li>) })}</ul>
            <input type="search" aria-label="Find a perfume to add" placeholder="Find a perfume to add" className="field mt-3" value={find} onChange={(e) => setFind(e.target.value)} />
            <div className="mt-3 grid max-h-64 gap-x-6 overflow-y-auto sm:grid-cols-2">{(['full_size', 'travel_size'] as const).map((c) => (
              <div key={c}><h3 className="py-2 text-lg text-wine">{c === 'full_size' ? 'Full size' : 'Travel size'}</h3>
                {products.data?.filter((p) => p.category === c && !d.items.some((i) => i.product_id === p.id) && p.name.toLowerCase().includes(find.toLowerCase().trim())).map((p) => (
                  <button key={p.id} type="button" onClick={() => setQty(p.id, 1)} className={cx('flex min-h-11 w-full items-center justify-between gap-2 px-2 text-left hover:bg-petal', !p.is_active && 'text-soft')}><span dir="auto">{p.name}{!p.is_active && ' (hidden)'}</span><span className="num flex shrink-0 items-center gap-2 text-sm">{money(p.price)}<Plus size={15} /></span></button>))}</div>))}</div>
          </fieldset>
          {part([{ name: 'price', label: 'Bundle price', type: 'money', required: true, min: 0.01 }, { name: 'stock', label: 'Bundle stock', type: 'int', hint: 'Empty means limited only by the perfumes inside' }])}
          {original > 0 && <p className="num bg-petal p-4" aria-live="polite">Bought separately: {money(original)}. {!d.price ? 'Enter a bundle price to see the saving.' : saving > 0 ? <strong className="font-semibold">Customers save {money(saving)} ({Math.round((saving / original) * 100)}%).</strong> : <strong className="font-semibold text-wine">This price gives no saving.</strong>}</p>}
          {part([{ name: 'starts_at', label: 'Starts', type: 'date', hint: 'Empty means now' }, { name: 'ends_at', label: 'Ends', type: 'date', hint: 'Empty means no end date' }, { name: 'is_active', label: 'Bundle is on', type: 'check' }, { name: 'is_featured', label: 'Feature on the homepage', type: 'check' }, { name: 'slug', label: 'Web address', wide: true, hint: 'Leave empty to use the name.' }])}
        </>}
      </FormDialog>
      <Confirm open={Boolean(del)} title={`Delete ${del?.name}?`} text="Past orders keep their record of it. The perfumes inside stay in your catalog." action="Delete" busy={remove.isPending} onNo={() => setDel(null)} onYes={() => remove.mutate(del!.id)} />
    </Page>
  )
}
