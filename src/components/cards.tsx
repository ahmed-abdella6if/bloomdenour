import { Link } from 'react-router-dom'
import type { Bundle, Product } from '../lib/api'
import { useCart } from '../lib/cart'
import { t } from '../lib/i18n'
import { cx, day, money, sizeLabel } from '../lib/util'
import { Picture } from './Art'
import { Price, Skeleton } from './ui'

export function ProductCard({ p, eager }: { p: Product; eager?: boolean }) {
  const add = useCart((s) => s.add)
  const out = p.stock < 1
  return (
    <article className="group relative flex flex-col">
      <div className="relative">
        <Picture src={p.images[0]} alt={p.name} eager={eager} className={cx('swept aspect-[4/5]', out && 'opacity-60')} />
        {p.on_sale && <span className="num absolute top-3 start-3 bg-wine px-2.5 py-1 text-sm font-medium text-white">{t(`${p.discount_percent}% off`, `خصم ${p.discount_percent}%`)}</span>}
        {!p.on_sale && p.is_new && <span className="absolute top-3 start-3 bg-white px-2.5 py-1 text-sm font-medium text-wine">{t('New', 'جديد')}</span>}
      </div>
      <h3 className="mt-4 text-xl leading-snug">
        <Link to={`/perfume/${p.slug}`} className="after:absolute after:inset-0"><bdi>{p.name}</bdi></Link>
      </h3>
      <p className="mt-0.5 text-sm text-soft">{sizeLabel(p.category, p.size_ml)}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2">
        <Price now={p.current_price} was={p.price} />
        <button type="button" disabled={out} onClick={() => add('product', p.id)} aria-label={out ? t(`${p.name} is sold out`, `نفدت كمية ${p.name}`) : t(`Add ${p.name} to cart`, `أضيفي ${p.name} إلى السلة`)}
          className="relative z-10 -my-1 min-h-11 text-[0.95rem] font-medium text-wine underline decoration-rose underline-offset-[6px] transition-colors hover:decoration-wine disabled:text-soft disabled:no-underline">
          {out ? t('Sold out', 'نفدت الكمية') : t('Add to cart', 'أضيفي إلى السلة')}
        </button>
      </div>
    </article>
  )
}

export const ProductGrid = ({ products, eager }: { products: Product[]; eager?: boolean }) => (
  <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-7 lg:grid-cols-4">
    {products.map((p, i) => <li key={p.id} className="flex *:w-full"><ProductCard p={p} eager={eager && i < 4} /></li>)}
  </ul>
)
export const GridSkeleton = () => (
  <div className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-7 lg:grid-cols-4" role="status" aria-label={t('Loading perfumes', 'جارٍ تحميل العطور')}>
    {Array.from({ length: 8 }, (_, i) => <div key={i} className={i > 3 ? 'hidden md:block' : ''}><Skeleton className="swept aspect-[4/5]" /><Skeleton className="mt-4 h-5 w-2/3" /><Skeleton className="mt-2 h-4 w-1/3" /></div>)}
  </div>
)

export const BundleContents = ({ items, className }: { items: Bundle['items']; className?: string }) => (
  <ul className={cx('space-y-1.5 text-[0.95rem]', className)}>
    {items.map((i) => (
      <li key={i.product_id} className="flex gap-3"><span className="num w-6 shrink-0 font-medium">{i.quantity} ×</span>
        <span><bdi>{i.name}</bdi> <span className="opacity-75">({sizeLabel(i.category, i.size_ml)})</span></span></li>
    ))}
  </ul>
)

/** A bundle photo, or its perfumes side by side when no photo was uploaded. */
export function BundleArt({ b, className, eager }: { b: Bundle; className?: string; eager?: boolean }) {
  const shots = b.items.filter((i) => i.image).slice(0, 3)
  if (b.image_url || !shots.length) return <Picture src={b.image_url} alt={b.name} className={className} eager={eager} />
  return <div className={cx('flex gap-1 overflow-hidden bg-blush', className)}>{shots.map((i) => <Picture key={i.product_id} src={i.image} alt={i.name} className="h-full flex-1" eager={eager} />)}</div>
}

export function BundleCard({ b, dark }: { b: Bundle; dark?: boolean }) {
  const add = useCart((s) => s.add)
  const saving = b.original_total - b.price
  const out = b.available < 1
  return (
    <article className={cx('group relative grid sm:grid-cols-[2fr_3fr]', dark ? 'on-wine text-blush' : 'bg-white')}>
      <BundleArt b={b} className={cx('swept aspect-[4/3] sm:aspect-auto sm:min-h-72', out && 'opacity-60')} />
      <div className={cx('flex flex-col py-6', dark ? 'sm:ps-7' : 'px-6 sm:px-7')}>
        <h3 className={cx('text-2xl', !dark && 'text-wine')}><Link to={`/bundles/${b.slug}`} className="after:absolute after:inset-0"><bdi>{b.name}</bdi></Link></h3>
        <BundleContents items={b.items} className="mt-3" />
        <div className="mt-auto pt-6">
          <p className="num flex flex-wrap items-baseline gap-x-3">
            <span className="font-display text-2xl">{money(b.price)}</span>
            {saving > 0 && <s className="text-sm opacity-75"><span className="sr-only">{t('Bought separately ', 'السعر منفردة ')}</span>{money(b.original_total)}</s>}
          </p>
          {saving > 0 && <p className="num mt-1 text-[0.95rem] font-medium">{t('You save', 'توفرين')} {money(saving)} ({Math.round((saving / b.original_total) * 100)}%)</p>}
          {b.ends_at && <p className="mt-1 text-sm opacity-75">{t('Until', 'حتى')} {day(b.ends_at)}</p>}
          <button type="button" disabled={out} onClick={() => add('bundle', b.id)} className={cx('relative z-10 mt-4 w-full sm:w-auto', dark ? 'btn-pale' : 'btn-wine')}>{out ? t('Sold out', 'نفدت الكمية') : t('Add bundle to cart', 'أضيفي الباقة إلى السلة')}</button>
        </div>
      </div>
    </article>
  )
}
