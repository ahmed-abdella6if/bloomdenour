import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useCatalog, useStore, type Product as P } from '../lib/api'
import { useCart } from '../lib/cart'
import { rpc } from '../lib/supabase'
import { categoryName, categoryPath, cx, day, money, sizeLabel, useSeo } from '../lib/util'
import { Picture } from '../components/Art'
import { BundleCard, ProductGrid } from '../components/cards'
import { LoadError, Price, Quantity, Skeleton } from '../components/ui'
import NotFound from './NotFound'

export default function Product() {
  const { slug } = useParams()
  const q = useCatalog()
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  if (!q.data) return <div className="wrap grid gap-10 py-10 md:grid-cols-2"><Skeleton className="swept aspect-[4/5]" /><div><Skeleton className="h-14 w-3/4" /><Skeleton className="mt-6 h-32" /></div></div>
  const p = q.data.products.find((x) => x.slug === slug)
  return p ? <Detail key={p.id} p={p} /> : <NotFound what="perfume" />
}

function Detail({ p }: { p: P }) {
  const { products, bundles } = useCatalog().data!
  const low = useStore().data?.settings.low_stock_threshold ?? 5
  const { add } = useCart()
  const go = useNavigate()
  const [n, setN] = useState(1)
  const [shot, setShot] = useState(0)
  const [withAll, setWithAll] = useState<Record<string, boolean>>({})
  const together = useQuery({ queryKey: ['together', p.id], queryFn: () => rpc<string[]>('get_bought_together', { p_product: p.id }) })
  const pair = (together.data ?? []).map((id) => products.find((x) => x.id === id)).filter((x): x is P => Boolean(x))
  const chosen = pair.filter((x) => withAll[x.id] !== false)
  const related = products.filter((x) => x.id !== p.id && x.stock > 0).sort((a, b) => Number(b.category === p.category) - Number(a.category === p.category)).slice(0, 4)
  const inBundles = bundles.filter((b) => b.available > 0 && b.items.some((i) => i.product_id === p.id)).slice(0, 2)
  const out = p.stock < 1, max = Math.max(1, p.stock)
  useSeo({
    title: `${p.name}, ${sizeLabel(p.category, p.size_ml)} | Bloom de Nour`, description: p.description.slice(0, 160) || `${p.name}, a women's perfume by Bloom de Nour.`, image: p.images[0],
    jsonLd: { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description || undefined, image: p.images, brand: { '@type': 'Brand', name: 'Bloom de Nour' }, offers: { '@type': 'Offer', price: p.current_price, priceCurrency: 'EGP', availability: `https://schema.org/${out ? 'OutOfStock' : 'InStock'}`, url: location.href } },
  })
  return (
    <>
      <div className="wrap grid gap-10 pt-6 pb-16 md:grid-cols-[1.1fr_1fr] md:gap-16 md:pt-12 md:pb-24">
        <div>
          <Picture eager src={p.images[shot]} alt={p.images.length > 1 ? `${p.name}, photo ${shot + 1} of ${p.images.length}` : p.name} className="swept aspect-[4/5]" />
          {p.images.length > 1 && <div className="mt-3 flex gap-2 overflow-x-auto p-1">{p.images.map((src, i) => <button key={src + i} aria-label={`Show photo ${i + 1}`} aria-pressed={i === shot} onClick={() => setShot(i)} className={cx('shrink-0 border-2 transition-colors', i === shot ? 'border-wine' : 'border-transparent hover:border-rose')}><img src={src} alt="" className="h-24 w-20 object-cover" /></button>)}</div>}
        </div>
        <div className="md:sticky md:top-28 md:self-start">
          <Link to={categoryPath(p.category)} className="link">{categoryName(p.category)}</Link>
          <h1 className="mt-3 text-5xl leading-[1.05] md:text-6xl" dir="auto">{p.name}</h1>
          {p.size_ml && <p className="mt-2 text-soft">{p.size_ml}ml</p>}
          <div className="mt-6 flex flex-wrap items-center gap-4"><Price now={p.current_price} was={p.price} className="font-display text-3xl" />{p.on_sale && <span className="num bg-wine px-3 py-1 text-white">{p.discount_percent}% off</span>}</div>
          {p.sale_ends_at && <p className="mt-2 text-sm text-soft">Offer ends {day(p.sale_ends_at)}</p>}
          {p.description && <p className="mt-6 max-w-prose leading-relaxed whitespace-pre-line" dir="auto">{p.description}</p>}
          <p className={cx('mt-7 font-medium', (out || p.stock <= low) && 'text-wine')}>{out ? 'Sold out' : p.stock <= low ? `Only ${p.stock} left` : 'In stock'}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Quantity name={p.name} value={n} max={max} onChange={setN} />
            <button className="btn-line flex-1" disabled={out} onClick={() => add('product', p.id, n)}>Add to cart</button>
            <button className="btn-wine w-full" disabled={out} onClick={() => { add('product', p.id, n, { silent: true }); go('/checkout') }}>Buy now</button>
          </div>
        </div>
      </div>
      {pair.length > 0 && !out && (
        <section className="bg-white"><div className="wrap py-16">
          <h2 className="mb-8 text-3xl">Frequently bought together</h2>
          <div className="flex flex-col gap-8 lg:flex-row lg:items-center">
            <ul className="flex-1 divide-y divide-line">
              {[p, ...pair].map((x, i) => (
                <li key={x.id}><label className="flex cursor-pointer items-center gap-4 py-3">
                  <input type="checkbox" className="size-5 accent-wine" disabled={!i} checked={!i || withAll[x.id] !== false} onChange={(e) => setWithAll({ ...withAll, [x.id]: e.target.checked })} />
                  <Picture src={x.images[0]} alt="" size="thumb" className="size-16 shrink-0" />
                  <span className="flex-1"><span dir="auto">{x.name}</span><span className="block text-sm text-soft">{sizeLabel(x.category, x.size_ml)}</span></span><Price now={x.current_price} was={x.price} />
                </label></li>))}
            </ul>
            <div className="lg:w-72 lg:text-right"><p className="num font-display text-2xl text-wine">{money([p, ...chosen].reduce((a, x) => a + x.current_price, 0))}</p>
              <button className="btn-wine mt-3 w-full" disabled={!chosen.length} onClick={() => [p, ...chosen].forEach((x) => add('product', x.id))}>Add {chosen.length + 1} to cart</button></div>
          </div>
        </div></section>)}
      {inBundles.length > 0 && <section className="wrap py-16"><h2 className="mb-8 text-3xl">Bundles with this perfume</h2><div className={cx('grid gap-6', inBundles.length > 1 && 'xl:grid-cols-2')}>{inBundles.map((b) => <BundleCard key={b.id} b={b} />)}</div></section>}
      {related.length > 0 && <section className="wrap py-16 md:pb-24"><h2 className="mb-8 text-3xl">You may also like</h2><ProductGrid products={related} /></section>}
    </>
  )
}
