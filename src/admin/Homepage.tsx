import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Banner, Section, SocialPost, Testimonial } from '../lib/api'
import { supabase } from '../lib/supabase'
import { sizeLabel } from '../lib/util'
import { Skeleton } from '../components/ui'
import { Check, Fields, FormDialog, Page, Panel, SimpleList, Tag, useAction, useRows, type F } from './kit'
import type { AdminBundle } from './Bundles'
import type { AdminProduct } from './Products'

const NAMES: Record<string, string> = { hero: 'Hero', banners: 'Promotional banners', featured: 'Featured perfumes', categories: 'Shop by category', best_sellers: 'Best sellers', bundles: 'Bundles', new_arrivals: 'New arrivals', offers: 'Special offers', story: 'Brand story', testimonials: 'Customer testimonials', social: 'Social media', newsletter: 'Newsletter' }
const EXTRA: Record<string, F[]> = {
  hero: [{ name: 'button_label', label: 'Button text', ar: true }, { name: 'button_url', label: 'Button link', hint: 'For example /shop or /bundles' }, { name: 'image_url', label: 'Hero photo', type: 'image', hint: 'Without a photo, the magnolia from your logo is shown.' }],
  categories: [{ name: 'full_size_text', label: 'Full size text', ar: true }, { name: 'travel_size_text', label: 'Travel size text', ar: true }, { name: 'full_size_image', label: 'Full size photo', type: 'image' }, { name: 'travel_size_image', label: 'Travel size photo', type: 'image' }],
  story: [{ name: 'image_url', label: 'Photo', type: 'image' }],
}

export default function Homepage() {
  const q = useRows<Section>('home_sections', 'sort', true), products = useRows<AdminProduct>('product_details', 'name', true), bundles = useRows<AdminBundle>('bundle_details', 'name', true)
  const [d, setD] = useState<Section | null>(null)
  const save = useAction((s: Section) => supabase.from('home_sections').update({ title: s.title, subtitle: s.subtitle, content: s.content, ar: s.ar }).eq('key', s.key), 'Section saved', () => setD(null))
  const toggle = useAction((s: Section) => supabase.from('home_sections').update({ is_enabled: !s.is_enabled }).eq('key', s.key))
  const move = useAction(async ([a, b]: [Section, Section]) => { const r = await supabase.from('home_sections').update({ sort: b.sort }).eq('key', a.key); return r.error ? r : supabase.from('home_sections').update({ sort: a.sort }).eq('key', b.key) })
  const feature = useAction(([table, id, is_featured]: [string, string, boolean]) => supabase.from(table).update({ is_featured }).eq('id', id))
  const list = q.data
  return (
    <Page title="Homepage"><div className="space-y-6">
      <Panel title="Sections"><p className="mb-3 text-soft">Switch sections on or off, reorder them and edit their text. A section with nothing to show stays hidden in the store.</p>
        {!list ? <Skeleton className="h-64" /> : <ol className="divide-y divide-line">{list.map((s, i) => (
          <li key={s.key} className="flex flex-wrap items-center gap-x-3 py-1">
            <div className="min-w-56 flex-1"><Check label={NAMES[s.key] ?? s.key} hint={s.title} checked={s.is_enabled} onChange={() => toggle.mutate(s)} /></div>
            <button className="grid size-11 place-items-center text-wine hover:bg-petal disabled:opacity-25" aria-label={`Move ${NAMES[s.key]} up`} disabled={!i || move.isPending} onClick={() => move.mutate([s, list[i - 1]])}><ArrowUp size={17} /></button>
            <button className="grid size-11 place-items-center text-wine hover:bg-petal disabled:opacity-25" aria-label={`Move ${NAMES[s.key]} down`} disabled={i === list.length - 1 || move.isPending} onClick={() => move.mutate([s, list[i + 1]])}><ArrowDown size={17} /></button>
            <button className="min-h-11 px-3 text-wine underline disabled:invisible" disabled={s.key === 'banners'} onClick={() => setD(s)}>Edit</button></li>))}</ol>}</Panel>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Featured perfumes">{products.data?.length ? <div className="max-h-80 overflow-y-auto">{products.data.map((p) => <Check key={p.id} label={p.name} hint={sizeLabel(p.category, p.size_ml) + (p.is_active ? '' : ', hidden')} checked={p.is_featured} onChange={(v) => feature.mutate(['products', p.id, v])} />)}</div> : <p className="text-soft">Add perfumes first, then pick the ones to feature.</p>}</Panel>
        <Panel title="Featured bundles">{bundles.data?.length ? <div className="max-h-80 overflow-y-auto">{bundles.data.map((b) => <Check key={b.id} label={b.name} checked={b.is_featured} onChange={(v) => feature.mutate(['bundles', b.id, v])} />)}</div> : <p className="text-soft">Create bundles first, then pick the ones to feature.</p>}</Panel>
      </div>
      <SimpleList<Banner> table="banners" title="Promotional banners" noun="banner" about="No banners yet." blank={{ ar: {}, title: '', body: '', image_url: null, link_label: '', link_url: '', is_active: true, starts_at: null, ends_at: null, sort: 0 }}
        fields={[{ name: 'title', label: 'Title', required: true, ar: true }, { name: 'body', label: 'Text', type: 'area', ar: true }, { name: 'link_label', label: 'Button text', ar: true }, { name: 'link_url', label: 'Button link', hint: 'For example /shop?sale=1' }, { name: 'image_url', label: 'Background photo', type: 'image' }, { name: 'starts_at', label: 'Starts', type: 'date' }, { name: 'ends_at', label: 'Ends', type: 'date' }, { name: 'is_active', label: 'Banner is on', type: 'check' }]}
        show={(b) => <><span dir="auto">{b.title}</span> {!b.is_active && <Tag quiet>Off</Tag>}</>} />
      <SimpleList<Testimonial> table="testimonials" title="Customer testimonials" noun="testimonial" about="Add real words from your customers. The section stays hidden until one is published." blank={{ customer_name: '', quote: '', is_published: true, sort: 0 }}
        fields={[{ name: 'customer_name', label: 'Customer name', required: true, wide: true }, { name: 'quote', label: 'What they said', type: 'area', required: true }, { name: 'is_published', label: 'Show in the store', type: 'check' }]}
        show={(t) => <><p dir="auto" className="truncate">{t.quote}</p><p className="text-sm text-soft">{t.customer_name} {!t.is_published && <Tag quiet>Hidden</Tag>}</p></>} />
      <SimpleList<SocialPost> table="social_posts" title="Instagram pictures" noun="picture" about="Upload pictures from your page and link each one to its post." blank={{ image_url: '', link_url: '', caption: '', sort: 0 }}
        fields={[{ name: 'image_url', label: 'Picture', type: 'image', required: true, folder: 'social' }, { name: 'link_url', label: 'Link to the post', wide: true }, { name: 'caption', label: 'Description for screen readers', wide: true }]}
        show={(p) => <div className="flex items-center gap-3"><img src={p.image_url} alt="" className="size-12 object-cover" /><span className="truncate">{p.caption || p.link_url}</span></div>} />
      <FormDialog title={d ? NAMES[d.key] : ''} open={Boolean(d)} onClose={() => setD(null)} onSave={() => save.mutate(d!)} busy={save.isPending}>
        {d && <><Fields fields={[{ name: 'title', label: 'Title', ar: true }, { name: 'subtitle', label: 'Text', type: 'area', ar: true }]} value={d} onChange={setD} />
          {EXTRA[d.key] && <Fields fields={EXTRA[d.key]} value={d.content} onChange={(content) => setD({ ...d, content })} ar={d.ar} onAr={(ar) => setD({ ...d, ar })} />}</>}
      </FormDialog>
    </div></Page>
  )
}
