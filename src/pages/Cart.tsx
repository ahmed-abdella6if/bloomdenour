import { Link } from 'react-router-dom'
import { useQuote } from '../lib/api'
import { useCart } from '../lib/cart'
import { useSeo } from '../lib/util'
import { CartLines, CouponBox, TotalsList } from '../components/CartParts'
import { LoadError, Notice, Skeleton } from '../components/ui'

export default function Cart() {
  const { lines } = useCart()
  const q = useQuote()
  useSeo({ title: 'Your cart | Bloom de Nour', noindex: true })
  if (!lines.length) return <Notice title="Your cart is empty"><Link to="/shop" className="btn-wine">Browse perfumes</Link></Notice>
  if (q.isError && !q.data) return <LoadError onRetry={() => q.refetch()} />
  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-6xl">Your cart</h1>
      {!q.data ? <Skeleton className="mt-8 h-64" /> : (
        <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-16">
          <CartLines quote={q.data} />
          <aside aria-label="Order total" className="self-start bg-white p-6 md:p-8 lg:sticky lg:top-28">
            <CouponBox quote={q.data} busy={q.isFetching} />
            <div className="mt-6"><TotalsList t={q.data} couponCode={q.data.coupon?.code} dim={q.isFetching} /></div>
            {q.data.ok ? <Link to="/checkout" className="btn-wine mt-6 w-full">Checkout</Link> : <p role="alert" className="mt-6 font-medium text-wine">Please fix the items marked in your cart to continue.</p>}
          </aside>
        </div>)}
    </div>
  )
}
