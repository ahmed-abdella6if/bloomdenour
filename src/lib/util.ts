import { useEffect } from 'react'
import type { Category } from './api'
import { lang, t } from './i18n'

let currency = t('EGP', 'ج.م')
export const setCurrency = (c: string) => { currency = !c || c === 'EGP' ? t('EGP', 'ج.م') : c }
export const money = (n: number) => `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`
/** A discount. The mark keeps the minus sign in front of the number in Arabic. */
export const minus = (n: number) => `\u200e−${money(n)}`
export const categoryName = (c: Category) => (c === 'full_size' ? t('Full size', 'الحجم الكامل') : t('Travel size', 'حجم السفر'))
export const sizeLabel = (c: Category | null | undefined, ml: number | null | undefined) => (c ? categoryName(c) + (ml ? t(`, ${ml}ml`, `، ${ml} مل`) : '') : '')
export const categoryPath = (c: Category) => (c === 'full_size' ? '/shop/full-size' : '/shop/travel-size')
const LOCALE = t('en-GB', 'ar-EG-u-nu-latn')
export const dateTime = (s: string) => new Date(s).toLocaleString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
export const day = (s: string) => new Date(s).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })
export const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
/** Only allow links that are safe to click: site paths, web addresses, mail and phone. */
export const safeUrl = (u: string | null | undefined) => (u && /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(u.trim()) ? u.trim() : '')

export function newId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

const meta = (attr: string, name: string, content: string) => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${name}"]`)
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.append(el) }
  el.content = content
}
export function useSeo(o: { title: string; description?: string; image?: string | null; jsonLd?: object; noindex?: boolean }) {
  const ld = o.jsonLd ? JSON.stringify(o.jsonLd) : ''
  useEffect(() => {
    document.title = o.title
    meta('property', 'og:title', o.title)
    if (o.description) { meta('name', 'description', o.description); meta('property', 'og:description', o.description) }
    meta('property', 'og:image', new URL(o.image || '/og.jpg', location.origin).href)
    meta('name', 'robots', o.noindex ? 'noindex' : 'index, follow')
    let link = document.head.querySelector<HTMLLinkElement>('link[rel=canonical]')
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.append(link) }
    const site = (import.meta.env.VITE_SITE_URL || location.origin).replace(/\/$/, ''), page = location.pathname.replace(/^\/en(?=\/|$)/, '') || '/'
    link.href = site + (lang === 'en' && !o.noindex ? '/en' + (page === '/' ? '' : page) : page)
    document.head.querySelectorAll('link[hreflang]').forEach((l) => l.remove())
    if (!o.noindex) for (const [code, href] of [['ar', page], ['en', '/en' + (page === '/' ? '' : page)], ['x-default', page]]) {
      const l = document.createElement('link')
      l.rel = 'alternate'; l.hreflang = code; l.href = site + href
      document.head.append(l)
    }
    if (!ld) return
    const s = document.createElement('script')
    s.type = 'application/ld+json'; s.textContent = ld
    document.head.append(s)
    return () => s.remove()
  }, [o.title, o.description, o.image, o.noindex, ld])
}
