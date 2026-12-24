import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { Category } from '../lib/api'
import { rpc, supabase } from '../lib/supabase'
import { fold } from '../lib/i18n'
import { money, sizeLabel, slugify } from '../lib/util'
import { Picture } from '../components/Art'
import { toast } from '../components/ui'
import { Check, Confirm, Fields, FormDialog, Images, Page, RowActions, Rows, Tag, useAction, useRows } from './kit'

export type AdminProduct = {
  id: string; slug: string; name: string; description: string; ar: Record<string, string>; category: Category; size_ml: number | null; price: number; sale_price: number | null; sale_active: boolean; sale_starts_at: string | null; sale_ends_at: string | null
  stock: number; is_active: boolean; is_featured: boolean; is_new: boolean; is_best_seller: boolean; images: string[]; on_sale: boolean; current_price: number; discount_percent: number
}
type Draft = Partial<AdminProduct> & { stock_was?: number }
const BLANK: Draft = { name: '', slug: '', description: '', ar: {}, category: 'full_size', size_ml: null, sale_active: false, is_active: true, is_featured: false, is_new: false, is_best_seller: false, stock: 0, images: [] }

export default function Products() {
  const q = useRows<AdminProduct>('product_details', 'created_at')
  const [text, setText] = useState(''), [cat, setCat] = useState('')
  const [d, setD] = useState<Draft | null>(null), [del, setDel] = useState<AdminProduct | null>(null)
  const save = useAction((p: Draft) => rpc('save_product', { p }), 'Perfume saved', () => setD(null))
  const remove = useAction((id: string) => supabase.from('products').delete().eq('id', id), 'Perfume deleted', () => setDel(null))
  const rows = q.data?.filter((p) => (!cat || p.category === cat) && fold(p.name + ' ' + (p.ar.name ?? '')).includes(fold(text.trim())))
  function submit() {
    const p = { ...d!, name: d!.name!.trim(), slug: slugify(d!.slug || d!.name!) }
    if (p.sale_active && !p.sale_price) return toast('Enter a sale price, or switch the discount off.', true)
    if (p.sale_price && p.sale_price >= p.price!) return toast('The sale price must be lower than the original price.', true)
    if (p.sale_starts_at && p.sale_ends_at && p.sale_starts_at >= p.sale_ends_at) return toast('The discount must end after it starts.', true)
    save.mutate(p)
  }
  const pct = d?.price && d.sale_price && d.sale_price < d.price ? Math.round((1 - d.sale_price / d.price) * 100) : null
  const part = (fields: Parameters<typeof Fields>[0]['fields']) => <Fields fields={fields} value={d!} onChange={(v) => setD(v as Draft)} />
  return (
    <Page title="Products" action={<button className="btn-wine" onClick={() => setD(BLANK)}><Plus size={18} />Add perfume</button>}>
      <div className="mb-5 flex flex-wrap gap-3"><input type="search" aria-label="Search perfumes" placeholder="Search perfumes" className="field max-w-sm" value={text} onChange={(e) => setText(e.target.value)} />
        <select aria-label="Category" className="field max-w-52" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Both categories</option><option value="full_size">Full size</option><option value="travel_size">Travel size</option></select></div>
      <Rows q={{ ...q, data: rows, refetch: () => void q.refetch() }} empty={q.data?.length ? 'No perfumes match.' : 'Your catalog is empty. Add your first perfume to open the store.'} head={['Perfume', 'Size', 'Price', 'Stock', 'Shown as', '']}>
        {(list) => list.map((p) => (
          <tr key={p.id}><td><div className="flex items-center gap-3"><Picture src={p.images[0]} alt="" size="thumb" className="h-14 w-12 shrink-0" /><span className="font-medium" dir="auto">{p.name}</span></div></td><td>{sizeLabel(p.category, p.size_ml)}</td>
            <td className="num whitespace-nowrap">{money(p.current_price)}{p.on_sale && <span className="block text-sm text-soft"><s>{money(p.price)}</s> {p.discount_percent}% off</span>}</td><td className="num">{p.stock || <span className="font-medium text-wine">Sold out</span>}</td>
            <td>{!p.is_active && <Tag quiet>Hidden</Tag>}{p.is_featured && <Tag>Featured</Tag>}{p.is_new && <Tag>New</Tag>}{p.is_best_seller && <Tag>Best seller</Tag>}</td>
            <td><RowActions name={p.name} onEdit={() => setD({ ...p, stock_was: p.stock })} onDelete={() => setDel(p)} /></td></tr>))}
      </Rows>
      <FormDialog title={d?.id ? 'Edit perfume' : 'Add perfume'} open={Boolean(d)} onClose={() => setD(null)} onSave={submit} busy={save.isPending}>
        {d && <>
          {part([{ name: 'name', label: 'Name', required: true, ar: true }, { name: 'description', label: 'Description', type: 'area', ar: true }])}
          <Images label="Pictures" folder="products" value={d.images ?? []} onChange={(images) => setD((x) => x && { ...x, images })} />
          <div className="grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="cat" className="mb-1.5 block text-[0.92rem] font-medium">Category</label><select id="cat" className="field" value={d.category} onChange={(e) => { const category = e.target.value as Category; setD({ ...d, category, size_ml: category === 'travel_size' ? 30 : null }) }}><option value="full_size">Full size</option><option value="travel_size">Travel size (30ml)</option></select></div>
            {d.category === 'full_size' && <div><label htmlFor="ml" className="mb-1.5 block text-[0.92rem] font-medium">Bottle size in ml (optional)</label><input id="ml" type="number" min={1} className="field" value={d.size_ml ?? ''} onChange={(e) => setD({ ...d, size_ml: e.target.value ? Number(e.target.value) : null })} /></div>}
          </div>
          {part([{ name: 'price', label: 'Original price', type: 'money', required: true, min: 0.01 }, { name: 'stock', label: 'Stock', type: 'int', required: true }])}
          <fieldset className="border border-line bg-white p-5"><legend className="px-2 font-display text-xl text-wine">Discount</legend>
            <Check label="Discount is on" checked={Boolean(d.sale_active)} onChange={(sale_active) => setD({ ...d, sale_active })} />
            {part([{ name: 'sale_price', label: 'Sale price', type: 'money', wide: true, min: 0.01, hint: pct ? `${pct}% off the original price` : 'Lower than the original price' }, { name: 'sale_starts_at', label: 'Starts', type: 'date', hint: 'Empty means now' }, { name: 'sale_ends_at', label: 'Ends', type: 'date', hint: 'Empty means no end date' }])}</fieldset>
          <div className="grid sm:grid-cols-2">{([['is_active', 'Show in the store'], ['is_featured', 'Featured'], ['is_new', 'New arrival'], ['is_best_seller', 'Pin to best sellers']] as const).map(([k, l]) => <Check key={k} label={l} checked={Boolean(d[k])} onChange={(v) => setD({ ...d, [k]: v })} />)}</div>
          {part([{ name: 'slug', label: 'Web address', wide: true, hint: `/perfume/${slugify(d.slug || d.name || '') || '...'}  Leave empty to use the name.` }])}
        </>}
      </FormDialog>
      <Confirm open={Boolean(del)} title={`Delete ${del?.name}?`} text="Past orders keep their record of it. To take it off sale for a while, edit it and hide it instead." action="Delete" busy={remove.isPending} onNo={() => setDel(null)} onYes={() => remove.mutate(del!.id)} />
    </Page>
  )
}
