import { useEffect, useState } from 'react'
import type { Settings as S } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Skeleton, Spinner } from '../components/ui'
import { Fields, Page, Panel, stillUploading, useAction, useRows, type F } from './kit'

const GROUPS: [string, F[]][] = [
  ['Store', [{ name: 'store_name', label: 'Store name', required: true }, { name: 'tagline', label: 'Tagline' }, { name: 'logo_url', label: 'Logo', type: 'image', hint: 'Replaces the logo in the header. Use a transparent PNG or WebP.' }, { name: 'announcement', label: 'Announcement bar', wide: true, ar: true, hint: 'Shown at the top of every page. Leave empty to hide it.' }, { name: 'seo_description', label: 'Description for search engines', type: 'area', ar: true }]],
  ['About us page', [{ name: 'about', label: 'About us', type: 'area', rows: 14, ar: true, hint: 'Leave an empty line between paragraphs. The last paragraph is shown large at the end.' }]],
  ['Contact', [{ name: 'email', label: 'Email', type: 'email' }, { name: 'phone', label: 'Phone' }, { name: 'whatsapp', label: 'WhatsApp' }, { name: 'address', label: 'Address', ar: true }]],
  ['Social media', [{ name: 'instagram_url', label: 'Instagram link' }, { name: 'facebook_url', label: 'Facebook link' }, { name: 'tiktok_url', label: 'TikTok link' }]],
  ['Orders', [{ name: 'currency', label: 'Currency', required: true }, { name: 'low_stock_threshold', label: 'Low stock warning at', type: 'int', required: true }, { name: 'shipping_fee', label: 'Delivery fee', type: 'money', hint: 'Empty means "agreed when we confirm". Enter 0 for free.' }, { name: 'free_shipping_min', label: 'Free delivery from', type: 'money', min: 0.01, hint: 'Empty means never' }, { name: 'checkout_note', label: 'Note at checkout', type: 'area', ar: true, hint: 'For example how customers pay, or delivery times.' }, { name: 'orders_open', label: 'The store is taking orders', type: 'check' }]],
]
export default function Settings() {
  const q = useRows<S>('store_settings', 'id'), row = q.data?.[0]
  const [d, setD] = useState<S | null>(null)
  useEffect(() => { if (row && !d) setD(row) }, [row, d])
  const save = useAction((s: S) => { const { id, ...rest } = s; return supabase.from('store_settings').update({ ...rest, updated_at: new Date().toISOString() }).eq('id', id) }, 'Settings saved')
  if (!d) return <Page title="Settings"><Skeleton className="h-96" /></Page>
  return <Page title="Settings"><form className="max-w-4xl space-y-6" onSubmit={(e) => { e.preventDefault(); if (!stillUploading(e.currentTarget)) save.mutate(d) }}>{GROUPS.map(([t, f]) => <Panel key={t} title={t}><Fields fields={f} value={d} onChange={setD} /></Panel>)}
    <div className="sticky bottom-0 border-t border-line bg-blush py-4"><button className="btn-wine" disabled={save.isPending}>{save.isPending ? <Spinner /> : 'Save settings'}</button></div></form></Page>
}
