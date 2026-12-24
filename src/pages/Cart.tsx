import { Link } from 'react-router-dom'
import { useQuote } from '../lib/api'
import { useCart } from '../lib/cart'
import { t } from '../lib/i18n'
import { useSeo } from '../lib/util'
import { CartLines, CouponBox, TotalsList } from '../components/CartParts'
import { LoadError, Notice, Skeleton } from '../components/ui'

export default function Cart() {
  const { lines } = useCart()
  const q = useQuote()
  useSeo({ title: t('Your cart | Bloom de Nour', 'سلتكِ | Bloom de Nour'), noindex: true })
  if (!lines.length) return <Notice title={t('Your cart is empty', 'سلتكِ فارغة')}><Link to="/shop" className="btn-wine">{t('Browse perfumes', 'تصفحي العطور')}</Link></Notice>
  if (q.isError && !q.data) return <LoadError onRetry={() => q.refetch()} />
  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-6xl">{t('Your cart', 'سلتكِ')}</h1>
      {!q.data ? <Skeleton className="mt-8 h-64" /> : (
        <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-16">
          <CartLines quote={q.data} />
          <aside aria-label={t('Order total', 'إجمالي الطلب')} className="self-start bg-white p-6 md:p-8 lg:sticky lg:top-28">
            <CouponBox quote={q.data} busy={q.isFetching} />
            <div className="mt-6"><TotalsList t={q.data} couponCode={q.data.coupon?.code} dim={q.isFetching} /></div>
            {q.data.ok ? <Link to="/checkout" className="btn-wine mt-6 w-full">{t('Checkout', 'إتمام الطلب')}</Link> : <p role="alert" className="mt-6 font-medium text-wine">{t('Please fix the items marked in your cart to continue.', 'عدّلي المنتجات المشار إليها في السلة للمتابعة.')}</p>}
          </aside>
        </div>)}
    </div>
  )
}
