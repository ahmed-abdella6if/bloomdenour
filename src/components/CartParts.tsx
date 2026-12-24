import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import type { Quote, Totals } from '../lib/api'
import { useCart } from '../lib/cart'
import { t as tr } from '../lib/i18n'
import { cx, minus, money, sizeLabel } from '../lib/util'
import { Picture } from './Art'
import { BundleContents } from './cards'
import { Price, Quantity, Spinner } from './ui'

export function CartLines({ quote, onNavigate }: { quote: Quote; onNavigate?: () => void }) {
  const { lines, setQuantity } = useCart()
  return (
    <ul className="divide-y divide-line">
      {quote.lines.map((l) => {
        const mine = lines.find((x) => x.kind === l.kind && x.id === l.id)
        if (!mine) return null
        const href = l.kind === 'bundle' ? `/bundles/${l.slug}` : `/perfume/${l.slug}`
        return (
          <li key={l.kind + l.id} className="flex gap-4 py-5">
            <Picture src={l.image} alt="" size="thumb" className="h-24 w-20 shrink-0 rounded-[2px_1.4rem_2px_2px] rtl:rounded-[1.4rem_2px_2px_2px]" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg leading-snug">{l.slug ? <Link to={href} onClick={onNavigate} className="hover:text-wine"><bdi>{l.name}</bdi></Link> : l.name}</h3>
                <button type="button" aria-label={tr(`Remove ${l.name}`, `حذف ${l.name}`)} onClick={() => setQuantity(l.kind, l.id, 0)} className="-mt-2 -me-2 grid size-11 shrink-0 place-items-center text-soft hover:text-wine"><X size={18} /></button>
              </div>
              {l.kind === 'product' ? <p className="text-sm text-soft">{sizeLabel(l.category, l.size_ml)}</p> : <BundleContents items={l.components} className="mt-1 text-sm text-soft" />}
              {l.issue && <p role="alert" className="mt-2 text-sm font-medium text-wine">{l.issue}{l.max_quantity > 0 && mine.quantity > l.max_quantity && <> <button className="link" onClick={() => setQuantity(l.kind, l.id, l.max_quantity)}>{tr('Change to', 'غيّريها إلى')} {l.max_quantity}</button></>}</p>}
              {l.slug && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <Quantity small name={l.name} value={mine.quantity} max={l.max_quantity} onChange={(n) => setQuantity(l.kind, l.id, n)} />
                <Price now={l.line_total} was={l.unit_original_price * l.quantity} className="justify-end" />
              </div>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function CouponBox({ quote, busy }: { quote?: Quote; busy: boolean }) {
  const { coupon, setCoupon } = useCart()
  const [text, setText] = useState('')
  const result = coupon && quote?.coupon?.code === coupon ? quote.coupon : null
  const submit = (e: FormEvent) => { e.preventDefault(); const c = text.trim().toUpperCase(); if (c) setCoupon(c) }
  if (result?.valid) return (
    <div className="flex items-center justify-between gap-3 bg-petal px-4 py-2.5">
      <p><strong className="font-semibold">{result.code}</strong> {tr(`applied, ${money(result.discount)} off`, `مُطبَّق، خصم ${money(result.discount)}`)}</p>
      <button type="button" className="link min-h-11" onClick={() => { setCoupon(null); setText('') }}>{tr('Remove', 'إزالة')}</button>
    </div>
  )
  return (
    <form onSubmit={submit}>
      <label htmlFor="coupon" className="mb-1.5 block text-[0.92rem] font-medium">{tr('Coupon code', 'كود الخصم')}</label>
      <div className="flex gap-2">
        <input id="coupon" className="field uppercase" value={text} onChange={(e) => { setText(e.target.value); if (coupon) setCoupon(null) }} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={Boolean(result?.message) || undefined} aria-describedby="coupon-msg" />
        <button className="btn-line shrink-0 px-5" disabled={!text.trim() || (busy && Boolean(coupon))}>{busy && coupon ? <Spinner /> : tr('Apply', 'تطبيق')}</button>
      </div>
      <p id="coupon-msg" role="status" className="text-sm font-medium text-wine">{result?.message && <span className="mt-1.5 block">{result.message}</span>}</p>
    </form>
  )
}

export function TotalsList({ t, couponCode, dim }: { t: Totals; couponCode?: string | null; dim?: boolean }) {
  const row = (label: string, value: string, cls = '') => <div className={cx('flex justify-between gap-4', cls)}><dt>{label}</dt><dd className="num text-end">{value}</dd></div>
  return (
    <dl aria-live="polite" className={cx('space-y-2 transition-opacity', dim && 'opacity-50')}>
      {row(tr('Subtotal', 'المجموع'), money(t.original_subtotal))}
      {t.product_discount > 0 && row(tr('Sale discount', 'خصم العروض'), minus(t.product_discount), 'text-wine')}
      {t.bundle_discount > 0 && row(tr('Bundle savings', 'توفير الباقات'), minus(t.bundle_discount), 'text-wine')}
      {t.coupon_discount > 0 && row(`${tr('Coupon', 'كوبون')} ${couponCode ?? ''}`, minus(t.coupon_discount), 'text-wine')}
      {row(tr('Delivery', 'التوصيل'), t.shipping_fee === null ? tr('Agreed when we confirm', 'يُحدد عند تأكيد الطلب') : t.shipping_fee === 0 ? tr('Free', 'مجاني') : money(t.shipping_fee))}
      <div className="flex items-baseline justify-between gap-4 border-t border-rose pt-3 font-display text-2xl text-wine"><dt>{tr('Total', 'الإجمالي')}</dt><dd className="num">{money(t.total)}</dd></div>
    </dl>
  )
}
