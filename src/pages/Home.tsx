import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog, useFullSizeSoon, useStore, type Catalog, type Category, type Section, type Store } from '../lib/api'
import { t } from '../lib/i18n'
import { categoryName, categoryPath, cx, safeUrl, useSeo } from '../lib/util'
import { Bottle, Magnolia } from '../components/Art'
import { BundleCard, ProductCard, ProductGrid } from '../components/cards'
import { NewsletterForm, socialLinks, Soon } from '../components/Layout'
import { LoadError, Skeleton } from '../components/ui'

/** Links typed by the shop owner may point inside the shop or to another site. */
export function SmartLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const url = safeUrl(to)
  if (!url) return null
  return url.startsWith('/') ? <Link to={url} className={className}>{children}</Link> : <a href={url} className={className} target="_blank" rel="noreferrer">{children}</a>
}

const Head = ({ s, to, link }: { s: Section; to?: string; link?: string }) => (
  <div className="mb-9 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 md:mb-12">
    <div><h2 className="text-3xl md:text-[2.75rem] md:leading-tight" dir="auto">{s.title}</h2>{s.subtitle && <p className="mt-2 max-w-xl text-soft" dir="auto">{s.subtitle}</p>}</div>
    {to && <Link to={to} className="link inline-flex min-h-11 items-center">{link}</Link>}
  </div>
)

function Hero({ s }: { s: Section }) {
  const photo = s.content.image_url
  return (
    <section className="relative overflow-hidden bg-petal">
      <div className="wrap grid items-center md:min-h-[min(44rem,calc(100svh-4.5rem))] md:grid-cols-[1.05fr_1fr]">
        <div className="relative z-10 pt-14 pb-4 md:py-20">
          <h1 className="text-[clamp(3.1rem,8.2vw,7.2rem)] leading-[0.98]" dir="auto">{s.title}</h1>
          {s.subtitle && <p className="mt-6 max-w-md text-lg md:text-xl" dir="auto">{s.subtitle}</p>}
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3">
            {s.content.button_label && <SmartLink to={s.content.button_url} className="btn-wine">{s.content.button_label}</SmartLink>}
            <Link to="/bundles" className="link inline-flex min-h-11 items-center">{t('See the bundles', 'شاهدي الباقات')}</Link>
          </div>
        </div>
        {photo
          ? <img src={photo} alt="" fetchPriority="high" className="mt-8 aspect-[4/5] max-h-[80vh] w-full object-cover md:absolute md:inset-y-0 md:end-0 md:mt-0 md:aspect-auto md:h-full md:max-h-none md:w-[48vw] md:rounded-ss-[clamp(6rem,16vw,15rem)]" />
          : <Magnolia className="-mb-10 w-full max-w-lg justify-self-center md:absolute md:end-[-4vw] md:bottom-[-6%] md:mb-0 md:h-[104%] md:w-[56vw] md:max-w-none rtl:-scale-x-100" />}
      </div>
    </section>
  )
}

function Categories({ s }: { s: Section }) {
  const soon = useFullSizeSoon()
  const panel = (c: Category) => {
    const image = s.content[`${c}_image`], full = c === 'full_size'
    return (
      <Link to={categoryPath(c)} className={cx('group relative flex min-h-[21rem] flex-col justify-end overflow-hidden p-7 md:min-h-[30rem] md:p-10', full ? 'bg-wine text-white' : 'bg-rose text-ink')}>
        {image ? <><img src={image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.03]" /><span className="absolute inset-0 bg-ink/45" /></>
          : <Bottle kind={c} className={cx('absolute end-[8%] bottom-0 h-[82%] transition-transform duration-700 ease-out-soft group-hover:-translate-y-2', full ? 'text-rose' : 'text-wine')} />}
        {full && soon && <Soon className="relative mb-3 self-start !text-sm" />}
        <span className={cx('relative font-display text-4xl md:text-5xl', image ? 'text-white' : !full && 'text-wine')}>{categoryName(c)}</span>
        <span className={cx('relative mt-2 max-w-[13rem]', image && 'text-white')} dir="auto">{s.content[`${c}_text`]}</span>
      </Link>
    )
  }
  return <section className="wrap py-16 md:py-24"><Head s={s} /><div className="grid gap-4 md:grid-cols-[3fr_2fr]">{panel('full_size')}{panel('travel_size')}</div></section>
}

function render(s: Section, store: Store, cat: Catalog): ReactNode {
  const { products, bundles } = cat
  const grid = (list: typeof products, to: string, link: string, cls = '') => list.length > 0 && <section key={s.key} className={cls}><div className="wrap py-16 md:py-24"><Head s={s} to={to} link={link} /><ProductGrid products={list} /></div></section>
  switch (s.key) {
    case 'hero': return <Hero key={s.key} s={s} />
    case 'banners': return store.banners.length > 0 && (
      <div key={s.key}>{store.banners.map((b) => (
        <section key={b.id} aria-label={b.title} className="on-wine relative overflow-hidden bg-wine text-white">
          {b.image_url && <><img src={b.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /><span className="absolute inset-0 bg-ink/50" /></>}
          <div className={cx('wrap relative flex flex-wrap items-center justify-between gap-x-10 gap-y-5', b.image_url ? 'py-20 md:py-28' : 'py-9')}>
            <div dir="auto"><h2 className="text-2xl text-white md:text-4xl">{b.title}</h2>{b.body && <p className="mt-2 max-w-xl">{b.body}</p>}</div>
            {b.link_label && <SmartLink to={b.link_url} className="btn-pale">{b.link_label}</SmartLink>}
          </div>
        </section>))}
      </div>)
    case 'featured': return grid(products.filter((p) => p.is_featured).slice(0, 8), '/shop', t('All perfumes', 'كل العطور'))
    case 'categories': return <Categories key={s.key} s={s} />
    case 'best_sellers': {
      const list = products.filter((p) => p.best_seller_rank !== null).sort((a, b) => a.best_seller_rank! - b.best_seller_rank!).slice(0, 8)
      return list.length > 0 && (
        <section key={s.key} className="bg-white"><div className="wrap py-16 md:py-24"><Head s={s} to="/shop?sort=best" link={t('All best sellers', 'كل الأكثر مبيعًا')} />
          <ul className="-mx-5 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-4 md:-mx-10 md:scroll-px-10 md:gap-7 md:px-10">
            {list.map((p) => <li key={p.id} className="flex w-[62vw] max-w-72 shrink-0 snap-start *:w-full"><ProductCard p={p} /></li>)}
          </ul></div></section>)
    }
    case 'bundles': {
      const list = (bundles.some((b) => b.is_featured) ? bundles.filter((b) => b.is_featured) : bundles).slice(0, 4)
      return list.length > 0 && (
        <section key={s.key} className="on-wine bg-wine text-blush"><div className="wrap py-16 md:py-24">
          <div className="mb-9 flex flex-wrap items-end justify-between gap-4 md:mb-12"><div><h2 className="text-3xl text-blush md:text-[2.75rem] md:leading-tight" dir="auto">{s.title}</h2>{s.subtitle && <p className="mt-2" dir="auto">{s.subtitle}</p>}</div>
            <Link to="/bundles" className="inline-flex min-h-11 items-center underline decoration-1 underline-offset-[6px]">{t('All bundles', 'كل الباقات')}</Link></div>
          <div className={cx('grid gap-10', list.length > 1 && 'xl:grid-cols-2')}>{list.map((b) => <BundleCard key={b.id} b={b} dark />)}</div>
        </div></section>)
    }
    case 'new_arrivals': return grid(products.filter((p) => p.is_new).slice(0, 8), '/shop?new=1', t('All new arrivals', 'كل الجديد'))
    case 'offers': return grid(products.filter((p) => p.on_sale).slice(0, 8), '/shop?sale=1', t('All offers', 'كل العروض'), 'bg-white')
    case 'story': return (
      <section key={s.key} className="bg-petal"><div className="wrap grid items-center gap-10 py-20 md:grid-cols-2 md:gap-20 md:py-28">
        {s.content.image_url ? <img src={s.content.image_url} alt="" loading="lazy" className="swept aspect-[5/4] w-full object-cover" /> : <img src="/mark.webp" alt="" loading="lazy" width={584} height={472} className="mx-auto w-3/5 md:w-4/5" />}
        <div><h2 className="text-4xl md:text-6xl" dir="auto">{s.title}</h2><p className="mt-6 max-w-[34rem] text-lg leading-relaxed whitespace-pre-line" dir="auto">{s.subtitle}</p>{store.settings.about && <Link to="/about" className="link mt-5 inline-flex min-h-11 items-center">{t('Read our story', 'اعرفي قصتنا')}</Link>}</div>
      </div></section>)
    case 'testimonials': return store.testimonials.length > 0 && (
      <section key={s.key} className="wrap py-16 md:py-24"><Head s={s} />
        <div className="gap-14 md:columns-2">{store.testimonials.map((x) => (
          <figure key={x.id} className="mb-10 break-inside-avoid border-s border-bloom ps-6" dir="auto"><blockquote className="font-display text-2xl leading-snug">{x.quote}</blockquote><figcaption className="mt-3 text-soft">{x.customer_name}</figcaption></figure>))}</div>
      </section>)
    case 'social': {
      const links = socialLinks(store.settings)
      return (links.length > 0 || store.social_posts.length > 0) && (
        <section key={s.key} className="wrap py-16 md:py-24">
          <div className="flex flex-wrap items-end justify-between gap-6"><div><h2 className="text-3xl md:text-[2.75rem] md:leading-tight" dir="auto">{s.title}</h2>{s.subtitle && <p className="mt-2 text-soft" dir="auto">{s.subtitle}</p>}</div>
            <div className="flex flex-wrap gap-3">{links.map(([l, u]) => <a key={l} href={safeUrl(u)} target="_blank" rel="noreferrer" className="btn-line">{l}</a>)}</div></div>
          {store.social_posts.length > 0 && <ul className="mt-10 grid grid-cols-2 gap-2 md:grid-cols-4">{store.social_posts.slice(0, 8).map((p) => (
            <li key={p.id}><a href={safeUrl(p.link_url) || safeUrl(store.settings.instagram_url) || undefined} target="_blank" rel="noreferrer" className="group block overflow-hidden"><img src={p.image_url} alt={p.caption || t('Post from our page', 'منشور من صفحتنا')} loading="lazy" className="aspect-square w-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04]" /></a></li>))}</ul>}
        </section>)
    }
    case 'newsletter': return (
      <section key={s.key} className="on-wine bg-wine text-white"><div className="wrap grid items-center gap-8 py-16 md:grid-cols-2"><div><h2 className="text-3xl text-white md:text-4xl" dir="auto">{s.title}</h2>{s.subtitle && <p className="mt-2" dir="auto">{s.subtitle}</p>}</div><div className="md:justify-self-end md:w-full md:max-w-lg"><NewsletterForm dark /></div></div></section>)
    default: return null
  }
}

export default function Home() {
  const store = useStore(), cat = useCatalog(), s = store.data?.settings
  useSeo({ title: `${s?.store_name ?? 'Bloom de Nour'} | ${t('Perfumes for women', 'عطور نسائية')}`, description: s?.seo_description })
  if (store.isError || cat.isError) return <LoadError onRetry={() => { store.refetch(); cat.refetch() }} />
  if (!store.data) return <Skeleton className="h-[80vh]" />
  const catalog = cat.data ?? { products: [], bundles: [] }
  return <>{store.data.sections.map((x) => render(x, store.data, catalog))}</>
}
