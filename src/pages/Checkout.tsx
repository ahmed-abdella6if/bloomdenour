import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useQuote, useStore, type Quote } from '../lib/api'
import { useCart } from '../lib/cart'
import { explain, rpc } from '../lib/supabase'
import { money, newId, useSeo } from '../lib/util'
import { CartLines, CouponBox, TotalsList } from '../components/CartParts'
import { Field, LoadError, Notice, Skeleton, Spinner } from '../components/ui'

const CITIES = ['Cairo', 'Giza', 'Alexandria', 'Qalyubia', 'Port Said', 'Suez', 'Ismailia', 'Dakahlia', 'Sharqia', 'Gharbia', 'Monufia', 'Beheira', 'Kafr El Sheikh', 'Damietta', 'Faiyum', 'Beni Suef', 'Minya', 'Asyut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'Red Sea', 'New Valley', 'Matrouh', 'North Sinai', 'South Sinai']
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '')
const isMobile = (s: string) => /^(?:0020|20)?0?1[0125]\d{8}$/.test(digits(s))
type Form = { name: string; phone: string; whatsapp: string; city: string; address: string; notes: string }
type Result = { ok: true; order_id: string } | { ok: false; reason: 'cart' | 'coupon' | 'price_changed'; quote: Quote }

export default function Checkout() {
  const { lines, coupon, clear } = useCart()
  const q = useQuote(), qc = useQueryClient(), go = useNavigate(), store = useStore().data
  const [f, setF] = useState<Form>({ name: '', phone: '', whatsapp: '', city: '', address: '', notes: '' })
  const [sameNumber, setSame] = useState(true)
  const [errors, setErrors] = useState<Partial<Form>>({})
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const done = useRef(false)
  // the same cart keeps the same key, so a retry can never create a second order
  const key = useMemo(() => newId(), [lines, coupon])
  useSeo({ title: 'Checkout | Bloom de Nour', noindex: true })

  if (!lines.length && !done.current) return <Notice title="Your cart is empty"><Link to="/shop" className="btn-wine">Browse perfumes</Link></Notice>
  if (q.isError && !q.data) return <LoadError onRetry={() => q.refetch()} />
  const set = (k: keyof Form) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setErrors({ ...errors, [k]: undefined }) }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !q.data) return
    const er: Partial<Form> = {}
    if (f.name.trim().length < 2) er.name = 'Enter your name.'
    if (!isMobile(f.phone)) er.phone = 'Enter an Egyptian mobile number, like 010 1234 5678.'
    if (!sameNumber && !/^\d{8,15}$/.test(digits(f.whatsapp))) er.whatsapp = 'Enter your WhatsApp number.'
    if (f.city.trim().length < 2) er.city = 'Enter your city.'
    if (f.address.trim().length < 5) er.address = 'Enter your street, building and apartment.'
    setErrors(er)
    const first = Object.keys(er)[0]
    if (first) { document.querySelector<HTMLElement>(`[name=${first}]`)?.focus(); return }
    setBusy(true); setProblem('')
    try {
      const r = await rpc<Result>('place_order', { p_customer: { ...f, whatsapp: sameNumber ? '' : f.whatsapp }, p_items: lines, p_coupon: coupon, p_expected_total: q.data.total, p_key: key })
      if (r.ok) {
        done.current = true
        go(`/order/${r.order_id}`, { replace: true, state: { fresh: true } })
        clear()
        void qc.invalidateQueries({ queryKey: ['catalog'] })
      } else {
        qc.setQueryData(['quote', lines, coupon], r.quote)
        setProblem(r.reason === 'price_changed' ? `A price changed while you were shopping. The new total is ${money(r.quote.total)}. Press the button again to accept it.`
          : r.reason === 'coupon' ? `${r.quote.coupon?.message ?? 'This coupon can no longer be used.'} Remove it to continue.` : 'Some items are no longer available in that quantity. Please check your cart below.')
      }
    } catch (err) { setProblem(explain(err)) } finally { setBusy(false) }
  }
  const inp = (k: keyof Form) => ({ name: k, value: f[k], onChange: set(k), className: 'field' })
  const badCoupon = q.data?.coupon?.valid === false
  const closed = store?.settings.orders_open === false
  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-6xl">Checkout</h1>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_26rem] lg:gap-16">
        <form id="checkout" onSubmit={submit} noValidate className="grid content-start gap-5 sm:grid-cols-2">
          <h2 className="text-2xl sm:col-span-2">Where should we deliver?</h2>
          <Field label="Full name" error={errors.name} className="sm:col-span-2">{(p) => <input {...p} {...inp('name')} autoComplete="name" maxLength={120} dir="auto" />}</Field>
          <Field label="Phone number" error={errors.phone} className="sm:col-span-2">{(p) => <input {...p} {...inp('phone')} type="tel" inputMode="tel" autoComplete="tel" placeholder="010 1234 5678" />}</Field>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 sm:col-span-2"><input type="checkbox" checked={sameNumber} onChange={(e) => setSame(e.target.checked)} className="size-5 accent-wine" />My WhatsApp is on the same number</label>
          {!sameNumber && <Field label="WhatsApp number" error={errors.whatsapp} className="sm:col-span-2">{(p) => <input {...p} {...inp('whatsapp')} type="tel" inputMode="tel" />}</Field>}
          <Field label="City" error={errors.city} className="sm:col-span-2">{(p) => <><input {...p} {...inp('city')} list="cities" autoComplete="address-level1" maxLength={80} dir="auto" /><datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist></>}</Field>
          <Field label="Full address" hint="Street, building, floor and apartment" error={errors.address} className="sm:col-span-2">{(p) => <textarea {...p} {...inp('address')} rows={3} autoComplete="street-address" maxLength={500} dir="auto" />}</Field>
          <Field label="Order notes (optional)" className="sm:col-span-2">{(p) => <textarea {...p} {...inp('notes')} rows={2} maxLength={1000} dir="auto" />}</Field>
        </form>
        <aside aria-label="Order summary" className="self-start bg-white p-6 md:p-8">
          <h2 className="text-2xl">Your order</h2>
          {!q.data ? <Skeleton className="mt-4 h-52" /> : <>
            <CartLines quote={q.data} />
            <div className="border-t border-line pt-5"><CouponBox quote={q.data} busy={q.isFetching} /></div>
            <div className="mt-6"><TotalsList t={q.data} couponCode={q.data.coupon?.code} dim={q.isFetching} /></div>
          </>}
          {store?.settings.checkout_note && <p className="mt-5 text-sm text-soft" dir="auto">{store.settings.checkout_note}</p>}
          {(problem || closed) && <p role="alert" className="mt-5 border border-wine p-4 font-medium text-wine">{closed ? 'The store is not taking orders right now.' : problem}</p>}
          <button form="checkout" className="btn-wine mt-6 w-full" disabled={busy || !q.data?.ok || q.isFetching || badCoupon || closed}>{busy ? <><Spinner /> Placing order</> : `Place order${q.data ? `, ${money(q.data.total)}` : ''}`}</button>
        </aside>
      </div>
    </div>
  )
}
