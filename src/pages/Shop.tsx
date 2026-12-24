import { useEffect, useMemo, useRef } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useCatalog, useFullSizeSoon, type Category, type Product } from '../lib/api'
import { cx, useSeo } from '../lib/util'
import { GridSkeleton, ProductGrid } from '../components/cards'
import { NewsletterForm, Soon } from '../components/Layout'
import { LoadError } from '../components/ui'
import NotFound from './NotFound'

const SORTS: Record<string, [string, (a: Product, b: Product) => number]> = {
  new: ['Newest', (a, b) => b.created_at.localeCompare(a.created_at)],
  best: ['Best sellers', (a, b) => (a.best_seller_rank ?? 1e9) - (b.best_seller_rank ?? 1e9)],
  low: ['Price, low to high', (a, b) => a.current_price - b.current_price],
  high: ['Price, high to low', (a, b) => b.current_price - a.current_price],
  name: ['Name', (a, b) => a.name.localeCompare(b.name)],
}
const TEXT: Record<Category, [string, string]> = { full_size: ['Full size', 'Regular perfume bottles.'], travel_size: ['Travel size', '30ml perfume bottles.'] }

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
    const words = text.toLowerCase().split(/\s+/).filter(Boolean)
    return (q.data?.products ?? []).filter((p) => (!category || p.category === category) && (!flags.sale || p.on_sale) && (!flags.new || p.is_new) && (!flags.stock || p.stock > 0)
      && words.every((w) => `${p.name} ${p.description}`.toLowerCase().includes(w))).sort(SORTS[sort][1])
  }, [q.data, category, text, sort, flags.sale, flags.new, flags.stock])

  const title = category ? TEXT[category][0] : 'All perfumes'
  useSeo({ title: `${title} | Bloom de Nour`, description: category ? `${TEXT[category][0]} women's perfumes from Bloom de Nour. ${TEXT[category][1]}` : "All women's perfumes from Bloom de Nour." })
  if (size && !category) return <NotFound />
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  const filtered = text || flags.sale || flags.new || flags.stock
  const chip = (k: 'sale' | 'new' | 'stock', label: string) => <button type="button" aria-pressed={flags[k]} onClick={() => set(k, flags[k] ? null : '1')} className={cx('min-h-11 border px-4 transition-colors', flags[k] ? 'border-wine bg-wine text-white' : 'border-rose bg-white hover:border-wine')}>{label}</button>

  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-7xl">{title}</h1>
      {category && <p className="mt-3 text-lg text-soft">{TEXT[category][1]}</p>}
      <nav aria-label="Bottle size" className="mt-8 flex gap-5 border-b border-rose whitespace-nowrap md:gap-7">
        {[['/shop', 'All'], ['/shop/full-size', 'Full size'], ['/shop/travel-size', 'Travel size']].map(([to, l]) => <NavLink end key={to} to={to} className={({ isActive }) => cx('-mb-px border-b-2 py-3', isActive ? 'border-wine font-medium text-wine' : 'border-transparent hover:border-rose')}>{l}{soon && to === '/shop/full-size' && <Soon className="ml-2" />}</NavLink>)}
      </nav>
      {category === 'full_size' && soon ? (
        <div className="py-16 md:py-24"><h2 className="text-3xl md:text-4xl">Coming soon</h2>
          <p className="mt-3 mb-7 max-w-md text-soft">Our full size bottles are not on sale yet. Leave your email and we will write when they are.</p><NewsletterForm />
          <Link to="/shop/travel-size" className="link mt-8 inline-flex min-h-11 items-center">Shop travel size, 30ml</Link></div>
      ) : <>
      <div className="mt-6 mb-12 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative lg:w-80"><Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-soft" />
          <input ref={input} type="search" aria-label="Search perfumes" placeholder="Search perfumes" value={text} onChange={(e) => set('q', e.target.value)} className="field pl-11" /></div>
        <div className="flex flex-wrap gap-2 text-[0.95rem]">{chip('sale', 'On sale')}{chip('new', 'New')}{chip('stock', 'In stock')}</div>
        <label className="flex items-center gap-3 lg:ml-auto"><span className="shrink-0">Sort by</span><select value={sort} onChange={(e) => set('sort', e.target.value)} className="field">{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <p className="sr-only" role="status">{q.data ? `${list.length} perfumes` : ''}</p>
      {!q.data ? <GridSkeleton /> : !list.length ? (
        <div className="py-16 text-center"><p className="font-display text-2xl text-wine">{filtered ? 'No perfumes match these filters' : 'Perfumes are on their way'}</p>
          {filtered ? <button className="btn-line mt-6" onClick={() => setParams({}, { replace: true })}>Clear filters</button> : <p className="mt-2 text-soft">Please check back soon.</p>}</div>
      ) : category ? <ProductGrid products={list} eager /> : (
        (['full_size', 'travel_size'] as const).map((c) => { const part = list.filter((p) => p.category === c); return part.length > 0 && <section key={c} className="mb-20"><h2 className="mb-8 text-3xl">{TEXT[c][0]}</h2><ProductGrid products={part} eager /></section> })
      )}
      </>}
    </div>
  )
}
