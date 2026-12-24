import { useEffect, useMemo, useRef } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useCatalog, useFullSizeSoon, type Category, type Product } from '../lib/api'
import { fold, t } from '../lib/i18n'
import { cx, useSeo } from '../lib/util'
import { GridSkeleton, ProductGrid } from '../components/cards'
import { NewsletterForm, Soon } from '../components/Layout'
import { LoadError } from '../components/ui'
import NotFound from './NotFound'

const SORTS: Record<string, [string, (a: Product, b: Product) => number]> = {
  new: [t('Newest', 'الأحدث'), (a, b) => b.created_at.localeCompare(a.created_at)],
  best: [t('Best sellers', 'الأكثر مبيعًا'), (a, b) => (a.best_seller_rank ?? 1e9) - (b.best_seller_rank ?? 1e9)],
  low: [t('Price, low to high', 'السعر: من الأقل'), (a, b) => a.current_price - b.current_price],
  high: [t('Price, high to low', 'السعر: من الأعلى'), (a, b) => b.current_price - a.current_price],
  name: [t('Name', 'الاسم'), (a, b) => a.name.localeCompare(b.name)],
}
const TEXT: Record<Category, [string, string]> = { full_size: [t('Full size', 'الحجم الكامل'), t('Regular perfume bottles.', 'زجاجات العطر بالحجم العادي.')], travel_size: [t('Travel size', 'حجم السفر'), t('30ml perfume bottles.', 'زجاجات عطر 30 مل.')] }

export default function Shop() {
  const { size } = useParams()
  const category: Category | undefined = size === 'full-size' ? 'full_size' : size === 'travel-size' ? 'travel_size' : undefined
  const [params, setParams] = useSearchParams()
  const q = useCatalog(), soon = useFullSizeSoon()
  const input = useRef<HTMLInputElement>(null)
  const text = params.get('q') ?? '', sort = SORTS[params.get('sort') ?? ''] ? params.get('sort')! : 'new'
  const flags = { sale: params.has('sale'), new: params.has('new'), stock: params.has('stock') }
  useEffect(() => { if (params.has('search')) input.current?.focus() }, [params])
  const set = (k: string, v: string | null) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); p.delete('search'); return p }, { replace: true })

  const list = useMemo(() => {
    const words = fold(text).split(/\s+/).filter(Boolean)
    return (q.data?.products ?? []).filter((p) => (!category || p.category === category) && (!flags.sale || p.on_sale) && (!flags.new || p.is_new) && (!flags.stock || p.stock > 0)
      && words.every((w) => fold(p.search ?? p.name).includes(w))).sort(SORTS[sort][1])
  }, [q.data, category, text, sort, flags.sale, flags.new, flags.stock])

  const title = category ? TEXT[category][0] : t('All perfumes', 'كل العطور')
  useSeo({ title: `${title} | Bloom de Nour`, description: category ? t(`${TEXT[category][0]} women's perfumes from Bloom de Nour. ${TEXT[category][1]}`, `عطور نسائية من Bloom de Nour، ${TEXT[category][0]}. ${TEXT[category][1]}`) : t("All women's perfumes from Bloom de Nour.", 'كل العطور النسائية من Bloom de Nour.') })
  if (size && !category) return <NotFound />
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  const filtered = text || flags.sale || flags.new || flags.stock
  const chip = (k: 'sale' | 'new' | 'stock', label: string) => <button type="button" aria-pressed={flags[k]} onClick={() => set(k, flags[k] ? null : '1')} className={cx('min-h-11 border px-4 transition-colors', flags[k] ? 'border-wine bg-wine text-white' : 'border-rose bg-white hover:border-wine')}>{label}</button>

  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-7xl">{title}</h1>
      {category && <p className="mt-3 text-lg text-soft">{TEXT[category][1]}</p>}
      <nav aria-label={t('Bottle size', 'حجم الزجاجة')} className="mt-8 flex gap-5 border-b border-rose whitespace-nowrap md:gap-7">
        {[['/shop', t('All', 'الكل')], ['/shop/full-size', TEXT.full_size[0]], ['/shop/travel-size', TEXT.travel_size[0]]].map(([to, l]) => <NavLink end key={to} to={to} className={({ isActive }) => cx('-mb-px border-b-2 py-3', isActive ? 'border-wine font-medium text-wine' : 'border-transparent hover:border-rose')}>{l}{soon && to === '/shop/full-size' && <Soon className="ms-2" />}</NavLink>)}
      </nav>
      {category === 'full_size' && soon ? (
        <div className="py-16 md:py-24"><h2 className="text-3xl md:text-4xl">{t('Coming soon', 'قريبًا')}</h2>
          <p className="mt-3 mb-7 max-w-md text-soft">{t('Our full size bottles are not on sale yet. Leave your email and we will write when they are.', 'زجاجات الحجم الكامل غير متاحة للبيع بعد. اتركي بريدكِ الإلكتروني وسنراسلكِ عند توفرها.')}</p><NewsletterForm />
          <Link to="/shop/travel-size" className="link mt-8 inline-flex min-h-11 items-center">{t('Shop travel size, 30ml', 'تسوقي حجم السفر، 30 مل')}</Link></div>
      ) : <>
      <div className="mt-6 mb-12 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative lg:w-80"><Search size={18} className="pointer-events-none absolute top-1/2 start-4 -translate-y-1/2 text-soft" />
          <input ref={input} type="search" aria-label={t('Search perfumes', 'ابحثي عن عطر')} placeholder={t('Search perfumes', 'ابحثي عن عطر')} value={text} onChange={(e) => set('q', e.target.value)} className="field ps-11" /></div>
        <div className="flex flex-wrap gap-2 text-[0.95rem]">{chip('sale', t('On sale', 'عليه خصم'))}{chip('new', t('New', 'جديد'))}{chip('stock', t('In stock', 'متوفر'))}</div>
        <label className="flex items-center gap-3 lg:ms-auto"><span className="shrink-0">{t('Sort by', 'الترتيب')}</span><select value={sort} onChange={(e) => set('sort', e.target.value)} className="field">{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <p className="sr-only" role="status">{q.data ? t(`${list.length} perfumes`, `عدد العطور: ${list.length}`) : ''}</p>
      {!q.data ? <GridSkeleton /> : !list.length ? (
        <div className="py-16 text-center"><p className="font-display text-2xl text-wine">{filtered ? t('No perfumes match these filters', 'لا توجد عطور بهذه المواصفات') : t('Perfumes are on their way', 'العطور في الطريق')}</p>
          {filtered ? <button className="btn-line mt-6" onClick={() => setParams({}, { replace: true })}>{t('Clear filters', 'مسح الفلاتر')}</button> : <p className="mt-2 text-soft">{t('Please check back soon.', 'عودي إلينا قريبًا.')}</p>}</div>
      ) : category ? <ProductGrid products={list} eager /> : (
        (['full_size', 'travel_size'] as const).map((c) => { const part = list.filter((p) => p.category === c); return part.length > 0 && <section key={c} className="mb-20"><h2 className="mb-8 text-3xl">{TEXT[c][0]}</h2><ProductGrid products={part} eager /></section> })
      )}
      </>}
    </div>
  )
}
