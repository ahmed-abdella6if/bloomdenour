import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { Category } from '../lib/api'
import { rpc, supabase } from '../lib/supabase'
import { dateTime, money, sizeLabel } from '../lib/util'
import { toast } from '../components/ui'
import { Check, Confirm, Fields, FormDialog, Page, RowActions, Rows, Tag, useAction, useRows } from './kit'
import type { AdminBundle } from './Bundles'
import type { AdminProduct } from './Products'

type Coupon = {
  id: string; code: string; type: 'percent' | 'fixed'; value: number; min_order: number; max_discount: number | null; starts_at: string | null; expires_at: string | null; usage_limit: number | null; per_customer_limit: number | null
  used_count: number; is_active: boolean; scope: 'any' | 'products_only' | 'bundles_only'; categories: Category[]; product_ids: string[]; bundle_ids: string[]; total_discounted: number
}
const flip = <T,>(a: T[], x: T) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x])

export default function Coupons() {
  const q = useRows<Coupon>('coupon_details', 'created_at'), products = useRows<AdminProduct>('product_details', 'name', true), bundles = useRows<AdminBundle>('bundle_details', 'name', true)
  const [d, setD] = useState<Partial<Coupon> | null>(null), [del, setDel] = useState<Coupon | null>(null)
  const save = useAction((p: Partial<Coupon>) => rpc('save_coupon', { p }), 'Coupon saved', () => setD(null))
  const remove = useAction((id: string) => supabase.from('coupons').delete().eq('id', id), 'Coupon deleted', () => setDel(null))
  const state = (c: Coupon) => !c.is_active ? 'Off' : c.expires_at && new Date(c.expires_at) < new Date() ? 'Expired' : c.usage_limit && c.used_count >= c.usage_limit ? 'Used up' : c.starts_at && new Date(c.starts_at) > new Date() ? 'Scheduled' : 'Active'
  function submit() {
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(d!.code!.trim())) return toast('Use 2 to 40 letters, numbers, dashes or underscores for the code.', true)
    if (d!.type === 'percent' && d!.value! > 100) return toast('A percentage cannot be more than 100.', true)
    // drop limits that the chosen order type hides, so nothing invisible is saved
    save.mutate({ ...d!, ...(d!.scope === 'bundles_only' && { product_ids: [], categories: [] }), ...(d!.scope === 'products_only' && { bundle_ids: [] }) })
  }
  const boxes = (title: string, list: { id: string; label: string }[], key: 'product_ids' | 'bundle_ids') => list.length > 0 && <div><p className="mt-3 font-medium">{title}</p><div className="grid max-h-48 overflow-y-auto sm:grid-cols-2">{list.map((x) => <Check key={x.id} label={x.label} checked={d![key]!.includes(x.id)} onChange={() => setD({ ...d!, [key]: flip(d![key]!, x.id) })} />)}</div></div>
  return (
    <Page title="Coupons" action={<button className="btn-wine" onClick={() => setD({ code: '', type: 'percent', min_order: 0, is_active: true, scope: 'any', categories: [], product_ids: [], bundle_ids: [] })}><Plus size={18} />Create coupon</button>}>
      <Rows q={{ ...q, refetch: () => void q.refetch() }} empty="No coupons yet." head={['Code', 'Discount', 'Rules', 'Used', 'Given so far', 'Status', '']}>
        {(list) => list.map((c) => (
          <tr key={c.id}><td className="font-semibold">{c.code}</td><td className="num">{c.type === 'percent' ? `${c.value}%` : money(c.value)}{c.max_discount && <span className="block text-sm text-soft">up to {money(c.max_discount)}</span>}</td>
            <td className="text-sm">{c.min_order > 0 && <span className="block">From {money(c.min_order)}</span>}{c.scope !== 'any' && <span className="block">{c.scope === 'bundles_only' ? 'Bundles only' : 'Single perfumes only'}</span>}{c.categories.length + c.product_ids.length + c.bundle_ids.length > 0 && <span className="block">Selected items</span>}{c.expires_at && <span className="block">Until {dateTime(c.expires_at)}</span>}</td>
            <td className="num">{c.used_count}{c.usage_limit && ` of ${c.usage_limit}`}</td><td className="num">{money(c.total_discounted)}</td><td><Tag quiet={state(c) !== 'Active'}>{state(c)}</Tag></td><td><RowActions name={c.code} onEdit={() => setD(c)} onDelete={() => setDel(c)} /></td></tr>))}
      </Rows>
      <FormDialog title={d?.id ? 'Edit coupon' : 'Create coupon'} open={Boolean(d)} onClose={() => setD(null)} onSave={submit} busy={save.isPending}>
        {d && <>
          <Fields value={d} onChange={setD} fields={[
            { name: 'code', label: 'Code', required: true, hint: 'Customers can type it in small or capital letters.' }, { name: 'type', label: 'Discount type', type: 'select', options: [['percent', 'Percentage'], ['fixed', 'Fixed amount']] },
            { name: 'value', label: d.type === 'percent' ? 'Percentage off' : 'Amount off', type: 'money', required: true, min: 0.01, max: d.type === 'percent' ? 100 : undefined }, { name: 'max_discount', label: 'Maximum discount', type: 'money', min: 0.01, hint: 'Empty means no maximum' },
            { name: 'min_order', label: 'Minimum order', type: 'money' }, { name: 'usage_limit', label: 'Total uses allowed', type: 'int', min: 1, hint: 'Empty means unlimited' }, { name: 'per_customer_limit', label: 'Uses per customer', type: 'int', min: 1, hint: 'Counted by phone number' },
            { name: 'scope', label: 'Works on', type: 'select', options: [['any', 'Perfumes and bundles'], ['products_only', 'Single perfumes only'], ['bundles_only', 'Bundles only']] },
            { name: 'starts_at', label: 'Starts', type: 'date' }, { name: 'expires_at', label: 'Expires', type: 'date' }, { name: 'is_active', label: 'Coupon is on', type: 'check' }]} />
          <fieldset className="border border-line bg-white p-5"><legend className="px-2 font-display text-xl text-wine">Limit to certain items</legend>
            <p className="text-soft">Select nothing to cover everything. Otherwise the discount counts only on the items you tick.</p>
            {d.scope !== 'bundles_only' && <><p className="mt-3 font-medium">Categories</p><div className="grid sm:grid-cols-2">{(['full_size', 'travel_size'] as const).map((c) => <Check key={c} label={c === 'full_size' ? 'Full size' : 'Travel size'} checked={d.categories!.includes(c)} onChange={() => setD({ ...d, categories: flip(d.categories!, c) })} />)}</div>
              {boxes('Perfumes', products.data?.map((p) => ({ id: p.id, label: `${p.name} (${sizeLabel(p.category, p.size_ml)})` })) ?? [], 'product_ids')}</>}
            {d.scope !== 'products_only' && boxes('Bundles', bundles.data?.map((b) => ({ id: b.id, label: b.name })) ?? [], 'bundle_ids')}
          </fieldset></>}
      </FormDialog>
      <Confirm open={Boolean(del)} title={`Delete ${del?.code}?`} text="Past orders keep the code and discount they used. To pause it, edit it and switch it off instead." action="Delete" busy={remove.isPending} onNo={() => setDel(null)} onYes={() => remove.mutate(del!.id)} />
    </Page>
  )
}
