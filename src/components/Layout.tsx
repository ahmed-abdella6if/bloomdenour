import { useEffect, useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Menu, Search, ShoppingBag } from 'lucide-react'
import { useFullSizeSoon, useQuote, useStore, type Settings } from '../lib/api'
import { countOf, useCart } from '../lib/cart'
import { lang, t } from '../lib/i18n'
import { explain, rpc } from '../lib/supabase'
import { cx, safeUrl } from '../lib/util'
import { CartLines, TotalsList } from './CartParts'
import { CloseButton, Dialog, Skeleton, Spinner } from './ui'

const NAV = [['/shop/full-size', t('Full size', 'الحجم الكامل')], ['/shop/travel-size', t('Travel size', 'حجم السفر')], ['/bundles', t('Bundles', 'الباقات')], ['/about', t('About us', 'من نحن')]] as const
const ALL = ['/shop', t('All perfumes', 'كل العطور')] as const

/** Opens the same page in the other language. The cart is kept. */
function LanguageLink({ className, short }: { className?: string; short?: boolean }) {
  const { pathname, search } = useLocation()
  const href = lang === 'ar' ? '/en' + (pathname === '/' ? '' : pathname) + search : pathname + search
  return <a href={href} lang={t('ar', 'en')} hrefLang={t('ar', 'en')} aria-label={t('العربية', 'English')} className={className}>{short ? t('ع', 'EN') : t('العربية', 'English')}</a>
}

export const Soon = ({ className }: { className?: string }) => <span className={cx('inline-block bg-petal px-2 py-0.5 font-sans text-xs font-medium whitespace-nowrap text-wine', className)}>{t('Coming soon', 'قريبًا')}</span>

function CartDrawer() {
  const { open, setOpen, lines } = useCart()
  const q = useQuote()
  const close = () => setOpen(false)
  return (
    <Dialog open={open} onClose={close} side="right" label={t('Your cart', 'سلتكِ')}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-line px-6 py-4"><h2 className="text-2xl">{t('Your cart', 'سلتكِ')}</h2><CloseButton onClick={close} label={t('Close cart', 'إغلاق السلة')} /></div>
        {!lines.length ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <img src="/mark.webp" alt="" width={110} className="mb-5 opacity-70" />
            <p className="text-soft">{t('Your cart is empty.', 'سلتكِ فارغة.')}</p>
            <Link to="/shop" onClick={close} className="btn-wine mt-6">{t('Browse perfumes', 'تصفحي العطور')}</Link>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6">
              {q.data ? <CartLines quote={q.data} onNavigate={close} /> : q.isError
                ? <p className="py-8 text-wine">{explain(q.error)} <button className="link" onClick={() => q.refetch()}>{t('Try again', 'حاولي مرة أخرى')}</button></p>
                : <div className="space-y-4 py-5"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>}
            </div>
            {q.data && (
              <div className="border-t border-line bg-white px-6 py-5">
                <TotalsList t={q.data} couponCode={q.data.coupon?.code} dim={q.isFetching} />
                <Link to="/checkout" onClick={close} className="btn-wine mt-5 w-full">{t('Checkout', 'إتمام الطلب')}</Link>
                <Link to="/cart" onClick={close} className="link mt-2 flex min-h-11 items-center justify-center">{t('View cart and add a coupon', 'عرض السلة وإضافة كوبون')}</Link>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}

function Header({ s }: { s?: Settings }) {
  const { lines, setOpen } = useCart()
  const [menu, setMenu] = useState(false)
  const soon = useFullSizeSoon()
  const n = countOf(lines)
  const icon = 'relative grid size-11 place-items-center text-wine transition-colors hover:text-wine-deep'
  return (
    <>
      {s?.announcement && <p className="bg-wine px-5 py-2 text-center text-sm text-white" dir="auto">{s.announcement}</p>}
      <header className="sticky top-0 z-40 border-b border-line bg-blush/95 backdrop-blur-sm">
        <div className="wrap grid h-[4.5rem] grid-cols-[1fr_auto_1fr] items-center">
          <nav aria-label={t('Main', 'الرئيسية')} className="hidden gap-6 whitespace-nowrap lg:flex xl:gap-8">
            {NAV.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => cx('border-b py-1.5 transition-colors hover:border-wine', isActive ? 'border-wine text-wine' : 'border-transparent')}>{label}{soon && to === '/shop/full-size' && <Soon className="ms-2 hidden xl:inline-block" />}</NavLink>)}
          </nav>
          <div className="-ms-3 flex lg:hidden">
            <button className={icon} aria-label={t('Open menu', 'فتح القائمة')} onClick={() => setMenu(true)}><Menu size={23} /></button>
            <LanguageLink short className={cx(icon, 'font-medium')} />
          </div>
          <Link to="/" aria-label={`${s?.store_name ?? 'Bloom de Nour'}, ${t('home', 'الصفحة الرئيسية')}`} className="px-2">
            {s?.logo_url ? <img src={s.logo_url} alt="" className="h-12 w-auto" /> : <img src="/wordmark.webp" alt="" width={214} height={32} className="h-auto w-[168px] md:w-[214px]" />}
          </Link>
          <div className="-me-3 flex justify-end">
            <LanguageLink className="hidden min-h-11 items-center px-3 text-wine hover:underline lg:flex" />
            <Link to="/shop?search=1" className={icon} aria-label={t('Search perfumes', 'البحث في العطور')}><Search size={21} /></Link>
            <button className={icon} aria-label={t(`Open cart, ${n} ${n === 1 ? 'item' : 'items'}`, `فتح السلة، عدد المنتجات ${n}`)} onClick={() => setOpen(true)}>
              <ShoppingBag size={21} />
              {n > 0 && <span className="num absolute top-0.5 end-0 grid h-[1.15rem] min-w-[1.15rem] place-items-center rounded-full bg-wine px-1 text-[0.7rem] font-semibold text-white">{n}</span>}
            </button>
          </div>
        </div>
      </header>
      <Dialog open={menu} onClose={() => setMenu(false)} side="left" label={t('Menu', 'القائمة')}>
        <div className="flex h-full flex-col p-6">
          <div className="flex justify-end"><CloseButton onClick={() => setMenu(false)} label={t('Close menu', 'إغلاق القائمة')} /></div>
          <nav aria-label={t('Mobile', 'قائمة الموبايل')} className="mt-4 flex flex-col">
            {[ALL, ...NAV].map(([to, label]) => <Link key={to} to={to} onClick={() => setMenu(false)} className="border-b border-line py-4 font-display text-2xl text-wine">{label}{soon && to === '/shop/full-size' && <Soon className="ms-3 align-middle" />}</Link>)}
            <LanguageLink className="py-4 text-lg text-wine" />
          </nav>
          <img src="/logo.webp" alt="" width={180} className="mt-auto self-center opacity-90" />
        </div>
      </Dialog>
    </>
  )
}

export function NewsletterForm({ dark }: { dark?: boolean }) {
  const [email, setEmail] = useState('')
  const m = useMutation({ mutationFn: () => rpc('subscribe_newsletter', { p_email: email }) })
  if (m.isSuccess) return <p role="status" className="text-lg">{t('Thank you. You are on the list.', 'شكرًا لكِ. تم تسجيل بريدكِ.')}</p>
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); m.mutate() }} className="w-full max-w-lg">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="news">{t('Email address', 'البريد الإلكتروني')}</label>
        <input id="news" type="email" required autoComplete="email" placeholder={t('Email address', 'البريد الإلكتروني')} value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
        <button className={cx('shrink-0', dark ? 'btn-pale' : 'btn-wine')} disabled={m.isPending}>{m.isPending ? <Spinner /> : t('Sign up', 'اشتركي')}</button>
      </div>
      {m.isError && <p role="alert" className="mt-2 text-sm font-medium">{explain(m.error)}</p>}
    </form>
  )
}

export const waLink = (n: string) => { const d = n.replace(/\D/g, ''); return `https://wa.me/${d.startsWith('01') ? '2' + d : d}` }

export const socialLinks = (s: Settings) => ([[t('Instagram', 'إنستجرام'), s.instagram_url], [t('Facebook', 'فيسبوك'), s.facebook_url], [t('TikTok', 'تيك توك'), s.tiktok_url]] as const).filter(([, u]) => safeUrl(u))

function Footer({ s }: { s?: Settings }) {
  return (
    <footer className="on-wine bg-wine-deep text-blush">
      <div className="wrap grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:py-20">
        <img src="/logo-light.webp" alt={`${s?.store_name ?? 'Bloom de Nour'}. ${s?.tagline ?? ''}`} width={260} height={185} loading="lazy" className="w-52 md:w-60" />
        <nav aria-label={t('Footer', 'روابط أسفل الصفحة')}>
          <h2 className="mb-3 text-xl text-blush">{t('Shop', 'تسوقي')}</h2>
          <ul>{[ALL, ...NAV].map(([to, l]) => <li key={to}><Link to={to} className="inline-block py-1.5 hover:underline">{l}</Link></li>)}</ul>
        </nav>
        {s && <div>
          <h2 className="mb-3 text-xl text-blush">{t('Contact', 'تواصلي معنا')}</h2>
          <ul className="[&_a]:inline-block [&_a]:py-1.5 [&_a]:break-all [&_a:hover]:underline">
            {s.email && <li><a href={`mailto:${s.email}`}>{s.email}</a></li>}
            {s.phone && <li><a href={`tel:${s.phone}`}><bdi dir="ltr">{s.phone}</bdi></a></li>}
            {s.whatsapp && <li><a href={waLink(s.whatsapp)} target="_blank" rel="noreferrer">{t('WhatsApp', 'واتساب')}</a></li>}
            {s.address && <li className="py-1.5" dir="auto">{s.address}</li>}
          </ul>
        </div>}
        {s && socialLinks(s).length > 0 && <div>
          <h2 className="mb-3 text-xl text-blush">{t('Follow', 'تابعينا')}</h2>
          <ul>{socialLinks(s).map(([l, u]) => <li key={l}><a href={safeUrl(u)} target="_blank" rel="noreferrer" className="inline-block py-1.5 hover:underline">{l}</a></li>)}</ul>
        </div>}
      </div>
      <div className="wrap border-t border-white/15 py-6 text-sm"><bdi dir="ltr">© {new Date().getFullYear()} {s?.store_name ?? 'Bloom de Nour'}</bdi></div>
    </footer>
  )
}

export function Layout() {
  const { data } = useStore()
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [pathname])
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="btn-wine absolute -top-20 start-4 z-50 focus:top-4">{t('Skip to content', 'تخطي إلى المحتوى')}</a>
      <Header s={data?.settings} />
      <main id="main" className="flex-1"><Outlet /></main>
      <Footer s={data?.settings} />
      <CartDrawer />
    </div>
  )
}
