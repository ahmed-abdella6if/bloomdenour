import { Link, useLocation, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useCatalog, type PublicOrder, type Status } from '../lib/api'
import { t } from '../lib/i18n'
import { rpc } from '../lib/supabase'
import { sizeLabel, money, useSeo } from '../lib/util'
import { Picture } from '../components/Art'
import { TotalsList } from '../components/CartParts'
import { LoadError, Skeleton } from '../components/ui'
import NotFound from './NotFound'

const TEXT: Record<Status, string> = {
  pending: t('We have your order and will contact you to confirm it.', 'وصلنا طلبكِ وسنتواصل معكِ لتأكيده.'), confirmed: t('Your order is confirmed.', 'تم تأكيد طلبكِ.'), processing: t('We are preparing your order.', 'نجهز طلبكِ الآن.'),
  shipped: t('Your order is on its way.', 'طلبكِ في الطريق إليكِ.'), delivered: t('Your order was delivered.', 'تم توصيل طلبكِ.'), cancelled: t('This order was cancelled.', 'تم إلغاء هذا الطلب.'),
}
export default function OrderPlaced() {
  const { id = '' } = useParams()
  const fresh = Boolean(useLocation().state?.fresh)
  const valid = /^[0-9a-f-]{36}$/i.test(id)
  const q = useQuery({ queryKey: ['order', id], queryFn: () => rpc<PublicOrder | null>('get_order', { p_id: id }), enabled: valid })
  useSeo({ title: t('Your order | Bloom de Nour', 'طلبكِ | Bloom de Nour'), noindex: true })
  const cat = useCatalog().data
  const nameOf = (id: string | null, saved: string) => (id && [...(cat?.products ?? []), ...(cat?.bundles ?? [])].find((x) => x.id === id)?.name) || saved
  if (!valid || q.data === null) return <NotFound what="order" />
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  if (!q.data) return <div className="wrap py-14"><Skeleton className="h-96" /></div>
  const o = q.data
  return (
    <div className="wrap max-w-3xl pt-12 pb-24 md:pt-20">
      <h1 className="text-5xl md:text-6xl">{fresh ? t('Thank you', 'شكرًا لكِ') : t('Your order', 'طلبكِ')}</h1>
      <p className="mt-4 text-lg">{TEXT[o.status]}</p>
      <p className="mt-1 text-soft">{t('Order number', 'رقم الطلب')} <strong className="num font-semibold text-ink"><bdi>{o.order_number}</bdi></strong>. {t('Save this page to check its status.', 'احفظي هذه الصفحة لمتابعة حالته.')}</p>
      <div className="mt-10 bg-white p-6 md:p-8">
        <ul className="divide-y divide-line">{o.items.map((i) => (
          <li key={i.id} className="flex gap-4 py-4 first:pt-0"><Picture src={i.image} alt="" size="thumb" className="size-16 shrink-0" />
            <div className="flex-1"><p><bdi>{nameOf(i.item_id, i.name)}</bdi></p><p className="text-sm text-soft">{i.category ? sizeLabel(i.category, i.size_ml) : i.components.map((c) => <span key={c.name + c.size_ml} className="block">{c.quantity} × <bdi>{nameOf(c.product_id, c.name)}</bdi> ({sizeLabel(c.category, c.size_ml)})</span>)}</p><p className="num text-sm text-soft">{i.quantity} × {money(i.unit_price)}</p></div>
            <p className="num">{money(i.line_total)}</p></li>))}</ul>
        <div className="border-t border-line pt-5"><TotalsList t={o} couponCode={o.coupon_code} /></div>
      </div>
      <Link to="/shop" className="btn-line mt-8">{t('Keep shopping', 'متابعة التسوق')}</Link>
    </div>
  )
}
