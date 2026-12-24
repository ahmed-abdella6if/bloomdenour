import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useCatalog, type Bundle as B } from '../lib/api'
import { useCart } from '../lib/cart'
import { t } from '../lib/i18n'
import { day, money, sizeLabel, useSeo } from '../lib/util'
import { Picture } from '../components/Art'
import { BundleArt, BundleCard } from '../components/cards'
import { LoadError, Quantity, Skeleton } from '../components/ui'
import NotFound from './NotFound'

export default function Bundles() {
  const q = useCatalog()
  useSeo({ title: t('Perfume bundles | Bloom de Nour', 'باقات العطور | Bloom de Nour'), description: t("Women's perfume bundles from Bloom de Nour, mixing full size and 30ml travel size at one price.", 'باقات عطور نسائية من Bloom de Nour تجمع الحجم الكامل وحجم السفر 30 مل بسعر واحد.') })
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-7xl">{t('Perfume bundles', 'باقات العطور')}</h1>
      <p className="mt-3 mb-12 max-w-xl text-lg text-soft">{t('Several perfumes, one price, less than buying each on its own.', 'عدة عطور بسعر واحد، أقل من شراء كل عطر وحده.')}</p>
      {!q.data ? <div className="grid gap-6 xl:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div>
        : q.data.bundles.length ? <div className="grid gap-6 xl:grid-cols-2">{q.data.bundles.map((b) => <BundleCard key={b.id} b={b} />)}</div>
        : <div className="py-16 text-center"><p className="font-display text-2xl text-wine">{t('No bundles right now', 'لا توجد باقات الآن')}</p><Link to="/shop" className="btn-line mt-6">{t('Browse perfumes', 'تصفحي العطور')}</Link></div>}
    </div>
  )
}

export function BundlePage() {
  const { slug } = useParams()
  const q = useCatalog()
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  if (!q.data) return <div className="wrap grid gap-10 py-10 md:grid-cols-2"><Skeleton className="swept aspect-square" /><Skeleton className="h-64" /></div>
  const b = q.data.bundles.find((x) => x.slug === slug)
  return b ? <Detail key={b.id} b={b} others={q.data.bundles.filter((x) => x.id !== b.id).slice(0, 2)} /> : <NotFound what="bundle" />
}

function Detail({ b, others }: { b: B; others: B[] }) {
  const { add } = useCart()
  const go = useNavigate()
  const [n, setN] = useState(1)
  const out = b.available < 1, saving = b.original_total - b.price
  useSeo({
    title: `${b.name} | Bloom de Nour`, description: b.description.slice(0, 160) || `${b.items.map((i) => `${i.quantity} ${i.name}`).join(', ')} ${t('for', 'بسعر')} ${money(b.price)}.`, image: b.image_url,
    jsonLd: { '@context': 'https://schema.org', '@type': 'Product', name: b.name, description: b.description || undefined, image: b.image_url || undefined, brand: { '@type': 'Brand', name: 'Bloom de Nour' }, offers: { '@type': 'Offer', price: b.price, priceCurrency: 'EGP', availability: `https://schema.org/${out ? 'OutOfStock' : 'InStock'}`, url: location.href } },
  })
  return (
    <>
      <div className="wrap grid gap-10 pt-6 pb-16 md:grid-cols-[1.1fr_1fr] md:gap-16 md:pt-12 md:pb-24">
        <BundleArt b={b} eager className="swept aspect-[4/5] self-start md:aspect-square" />
        <div>
          <Link to="/bundles" className="link">{t('Bundles', 'الباقات')}</Link>
          <h1 className="mt-3 text-5xl leading-[1.05] md:text-6xl" dir="auto">{b.name}</h1>
          {b.description && <p className="mt-5 max-w-prose leading-relaxed whitespace-pre-line" dir="auto">{b.description}</p>}
          <h2 className="mt-8 text-2xl">{t('Inside this bundle', 'محتويات الباقة')}</h2>
          <ul className="mt-2 divide-y divide-line">{b.items.map((i) => (
            <li key={i.product_id} className="flex items-center gap-4 py-3"><Picture src={i.image} alt="" size="thumb" className="size-16 shrink-0" />
              <div className="flex-1"><Link to={`/perfume/${i.slug}`} className="hover:text-wine hover:underline"><bdi>{i.name}</bdi></Link><p className="text-sm text-soft">{sizeLabel(i.category, i.size_ml)}</p></div>
              <p className="num text-end">{i.quantity} × {money(i.price)}</p></li>))}</ul>
          <dl className="num mt-4 space-y-1.5 border-t border-rose pt-4">
            {saving > 0 && <div className="flex justify-between"><dt>{t('Bought separately', 'السعر منفردة')}</dt><dd><s>{money(b.original_total)}</s></dd></div>}
            <div className="flex items-baseline justify-between font-display text-3xl text-wine"><dt>{t('Bundle price', 'سعر الباقة')}</dt><dd>{money(b.price)}</dd></div>
            {saving > 0 && <div className="flex justify-between font-medium text-wine"><dt>{t('You save', 'توفرين')}</dt><dd>{money(saving)} ({Math.round((saving / b.original_total) * 100)}%)</dd></div>}
          </dl>
          <p className="mt-6 font-medium">{out ? t('Sold out', 'نفدت الكمية') : b.available <= 5 ? t(`Only ${b.available} left`, `المتبقي ${b.available} فقط`) : t('In stock', 'متوفرة')}{b.ends_at && !out && t(`, until ${day(b.ends_at)}`, `، حتى ${day(b.ends_at)}`)}</p>
          <div className="mt-4 flex flex-wrap gap-3"><Quantity name={b.name} value={n} max={Math.max(1, b.available)} onChange={setN} />
            <button className="btn-line flex-1" disabled={out} onClick={() => add('bundle', b.id, n)}>{t('Add bundle to cart', 'أضيفي الباقة إلى السلة')}</button>
            <button className="btn-wine w-full" disabled={out} onClick={() => { add('bundle', b.id, n, { silent: true }); go('/checkout') }}>{t('Buy now', 'اشتري الآن')}</button></div>
        </div>
      </div>
      {others.length > 0 && <section className="wrap pb-24"><h2 className="mb-8 text-3xl">{t('Other bundles', 'باقات أخرى')}</h2><div className="grid gap-6 xl:grid-cols-2">{others.map((x) => <BundleCard key={x.id} b={x} />)}</div></section>}
    </>
  )
}
