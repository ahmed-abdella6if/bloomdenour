import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { lang, localize, server, type Ar } from './i18n'
import { rpc } from './supabase'
import { useCart } from './cart'

export type Category = 'full_size' | 'travel_size'
export type Status = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled'

export type Settings = {
  id: number; store_name: string; tagline: string; logo_url: string | null; seo_description: string; announcement: string
  email: string; phone: string; whatsapp: string; address: string; instagram_url: string; facebook_url: string; tiktok_url: string
  currency: string; shipping_fee: number | null; free_shipping_min: number | null; checkout_note: string
  low_stock_threshold: number; orders_open: boolean; about: string; ar: Ar
}
export type Section = { key: string; title: string; subtitle: string; is_enabled: boolean; sort: number; content: Record<string, string>; ar: Ar }
export type Banner = { id: string; title: string; body: string; image_url: string | null; link_label: string; link_url: string; ar: Ar; is_active: boolean; starts_at: string | null; ends_at: string | null; sort: number }
export type Testimonial = { id: string; customer_name: string; quote: string; is_published: boolean; sort: number }
export type SocialPost = { id: string; image_url: string; link_url: string; caption: string; sort: number }
export type Store = { settings: Settings; sections: Section[]; banners: Banner[]; testimonials: Testimonial[]; social_posts: SocialPost[] }

export type Product = {
  id: string; slug: string; name: string; description: string; ar: Ar; search?: string; category: Category; size_ml: number | null
  price: number; current_price: number; on_sale: boolean; discount_percent: number; sale_ends_at: string | null
  stock: number; images: string[]; is_featured: boolean; is_new: boolean; best_seller_rank: number | null; created_at: string
}
export type BundleItem = { product_id: string; slug: string; name: string; ar?: Ar; category: Category; size_ml: number | null; price: number; image: string | null; quantity: number; is_active: boolean }
export type Bundle = {
  id: string; slug: string; name: string; description: string; ar: Ar; image_url: string | null; price: number; original_total: number
  available: number; items: BundleItem[]; is_featured: boolean; ends_at: string | null; created_at: string
}
export type Catalog = { products: Product[]; bundles: Bundle[] }

export type QuoteLine = {
  kind: 'product' | 'bundle'; id: string; slug?: string; name: string; image?: string | null; category?: Category | null; size_ml?: number | null
  quantity: number; unit_original_price: number; unit_price: number; line_total: number; max_quantity: number; issue: string | null; components: BundleItem[]
}
export type Totals = { original_subtotal: number; product_discount: number; bundle_discount: number; subtotal: number; coupon_discount: number; shipping_fee: number | null; total: number }
export type Quote = Totals & { ok: boolean; lines: QuoteLine[]; coupon: { code: string; valid: boolean; message: string | null; discount: number } | null }
export type PublicOrder = Totals & {
  id: string; order_number: string; status: Status; created_at: string; coupon_code: string | null
  items: { id: string; kind: string; item_id: string | null; name: string; image: string | null; category: Category | null; size_ml: number | null; unit_price: number; quantity: number; line_total: number
    components: { product_id: string | null; name: string; category: Category; size_ml: number | null; quantity: number }[] }[]
}

const localStore = (s: Store): Store => ({
  ...s, settings: localize(s.settings), banners: s.banners.map(localize),
  sections: s.sections.map((x) => ({ ...localize(x), content: localize({ ...x.content, ar: x.ar } as never) })),
})
const localCatalog = (c: Catalog): Catalog => ({
  // search finds a perfume by its name or notes in either language
  products: c.products.map((p) => ({ ...localize(p), search: [p.name, p.description, ...Object.values(p.ar ?? {})].join(' ') })),
  bundles: c.bundles.map((b) => ({ ...localize(b), items: b.items.map(localize) })),
})

export const useStore = () => useQuery({ queryKey: ['store'], queryFn: () => rpc<Store>('get_store'), select: localStore, staleTime: 60_000 })
export const useCatalog = () => useQuery({ queryKey: ['catalog'], queryFn: () => rpc<Catalog>('get_catalog'), select: localCatalog, staleTime: 30_000 })

/** True once we know that no full size perfume is on sale. Clears itself when one is added. */
export function useFullSizeSoon() {
  const { data } = useCatalog()
  return Boolean(data && !data.products.some((p) => p.category === 'full_size'))
}

/** Every amount shown in the cart comes from the server, never from the browser. */
export function useQuote() {
  const { lines, coupon } = useCart(), catalog = useCatalog().data
  const q = useQuery({
    queryKey: ['quote', lines, coupon],
    queryFn: () => rpc<Quote>('quote_cart', { p_items: lines, p_coupon: coupon }),
    enabled: lines.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
  })
  const data = useMemo(() => {
    if (lang === 'en' || !q.data) return q.data
    const names = new Map([...(catalog?.products ?? []), ...(catalog?.bundles ?? [])].map((x) => [x.id, x.name]))
    return {
      ...q.data,
      coupon: q.data.coupon && { ...q.data.coupon, message: q.data.coupon.message && server(q.data.coupon.message) },
      lines: q.data.lines.map((l) => { const name = names.get(l.id) ?? server(l.name); return { ...l, name, issue: l.issue && server(l.issue, names.get(l.id)), components: l.components.map(localize) } }),
    }
  }, [q.data, catalog])
  return { data, isError: q.isError, error: q.error, isFetching: q.isFetching, refetch: q.refetch }
}
