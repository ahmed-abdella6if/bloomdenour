import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useQuote, useStore, type Quote } from '../lib/api'
import { useCart } from '../lib/cart'
import { explain, rpc } from '../lib/supabase'
import { server, t } from '../lib/i18n'
import { money, newId, useSeo } from '../lib/util'
import { CartLines, CouponBox, TotalsList } from '../components/CartParts'
import { Field, LoadError, Notice, Skeleton, Spinner } from '../components/ui'

const CITIES = t(['Cairo', 'Giza', 'Alexandria', 'Qalyubia', 'Port Said', 'Suez', 'Ismailia', 'Dakahlia', 'Sharqia', 'Gharbia', 'Monufia', 'Beheira', 'Kafr El Sheikh', 'Damietta', 'Faiyum', 'Beni Suef', 'Minya', 'Asyut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'Red Sea', 'New Valley', 'Matrouh', 'North Sinai', 'South Sinai'], ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'بورسعيد', 'السويس', 'الإسماعيلية', 'الدقهلية', 'الشرقية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء'])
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
  useSeo({ title: t('Checkout | Bloom de Nour', 'إتمام الطلب | Bloom de Nour'), noindex: true })

  if (!lines.length && !done.current) return <Notice title={t('Your cart is empty', 'سلتكِ فارغة')}><Link to="/shop" className="btn-wine">{t('Browse perfumes', 'تصفحي العطور')}</Link></Notice>
  if (q.isError && !q.data) return <LoadError onRetry={() => q.refetch()} />
  const set = (k: keyof Form) => (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); setErrors({ ...errors, [k]: undefined }) }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || !q.data) return
    const er: Partial<Form> = {}
    if (f.name.trim().length < 2) er.name = t('Enter your name.', 'اكتبي اسمكِ.')
    if (!isMobile(f.phone)) er.phone = t('Enter an Egyptian mobile number, like 010 1234 5678.', 'اكتبي رقم موبايل مصري، مثل 01012345678.')
    if (!sameNumber && !/^\d{8,15}$/.test(digits(f.whatsapp))) er.whatsapp = t('Enter your WhatsApp number.', 'اكتبي رقم الواتساب.')
    if (f.city.trim().length < 2) er.city = t('Enter your city.', 'اكتبي مدينتكِ.')
    if (f.address.trim().length < 5) er.address = t('Enter your street, building and apartment.', 'اكتبي الشارع والعمارة والشقة.')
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
        setProblem(r.reason === 'price_changed' ? t(`A price changed while you were shopping. The new total is ${money(r.quote.total)}. Press the button again to accept it.`, `تغير أحد الأسعار أثناء تسوقكِ. الإجمالي الجديد ${money(r.quote.total)}. اضغطي الزر مرة أخرى للموافقة.`)
          : r.reason === 'coupon' ? `${server(r.quote.coupon?.message ?? '') || t('This coupon can no longer be used.', 'لم يعد هذا الكوبون صالحًا.')} ${t('Remove it to continue.', 'أزيليه للمتابعة.')}` : t('Some items are no longer available in that quantity. Please check your cart below.', 'بعض المنتجات لم تعد متوفرة بهذه الكمية. راجعي سلتكِ بالأسفل.'))
      }
    } catch (err) { setProblem(explain(err)) } finally { setBusy(false) }
  }
  const inp = (k: keyof Form) => ({ name: k, value: f[k], onChange: set(k), className: 'field rtl:text-end' })
  const badCoupon = q.data?.coupon?.valid === false
  const closed = store?.settings.orders_open === false
  return (
    <div className="wrap pt-10 pb-24 md:pt-14">
      <h1 className="text-5xl md:text-6xl">{t('Checkout', 'إتمام الطلب')}</h1>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_26rem] lg:gap-16">
        <form id="checkout" onSubmit={submit} noValidate className="grid content-start gap-5 sm:grid-cols-2">
          <h2 className="text-2xl sm:col-span-2">{t('Where should we deliver?', 'أين نوصل طلبكِ؟')}</h2>
          <Field label={t('Full name', 'الاسم بالكامل')} error={errors.name} className="sm:col-span-2">{(p) => <input {...p} {...inp('name')} autoComplete="name" maxLength={120} dir="auto" />}</Field>
          <Field label={t('Phone number', 'رقم الموبايل')} error={errors.phone} className="sm:col-span-2">{(p) => <input {...p} {...inp('phone')} type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="010 1234 5678" />}</Field>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 sm:col-span-2"><input type="checkbox" checked={sameNumber} onChange={(e) => setSame(e.target.checked)} className="size-5 accent-wine" />{t('My WhatsApp is on the same number', 'الواتساب على نفس الرقم')}</label>
          {!sameNumber && <Field label={t('WhatsApp number', 'رقم الواتساب')} error={errors.whatsapp} className="sm:col-span-2">{(p) => <input {...p} {...inp('whatsapp')} type="tel" inputMode="tel" dir="ltr" />}</Field>}
          <Field label={t('City', 'المدينة أو المحافظة')} error={errors.city} className="sm:col-span-2">{(p) => <><input {...p} {...inp('city')} list="cities" autoComplete="address-level1" maxLength={80} dir="auto" /><datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist></>}</Field>
          <Field label={t('Full address', 'العنوان بالكامل')} hint={t('Street, building, floor and apartment', 'الشارع والعمارة والدور والشقة')} error={errors.address} className="sm:col-span-2">{(p) => <textarea {...p} {...inp('address')} rows={3} autoComplete="street-address" maxLength={500} dir="auto" />}</Field>
          <Field label={t('Order notes (optional)', 'ملاحظات على الطلب (اختياري)')} className="sm:col-span-2">{(p) => <textarea {...p} {...inp('notes')} rows={2} maxLength={1000} dir="auto" />}</Field>
        </form>
        <aside aria-label={t('Order summary', 'ملخص الطلب')} className="self-start bg-white p-6 md:p-8">
          <h2 className="text-2xl">{t('Your order', 'طلبكِ')}</h2>
          {!q.data ? <Skeleton className="mt-4 h-52" /> : <>
            <CartLines quote={q.data} />
            <div className="border-t border-line pt-5"><CouponBox quote={q.data} busy={q.isFetching} /></div>
            <div className="mt-6"><TotalsList t={q.data} couponCode={q.data.coupon?.code} dim={q.isFetching} /></div>
          </>}
          {store?.settings.checkout_note && <p className="mt-5 text-sm text-soft" dir="auto">{store.settings.checkout_note}</p>}
          {(problem || closed) && <p role="alert" className="mt-5 border border-wine p-4 font-medium text-wine">{closed ? t('The store is not taking orders right now.', 'المتجر لا يستقبل طلبات الآن.') : problem}</p>}
          <button form="checkout" className="btn-wine mt-6 w-full" disabled={busy || !q.data?.ok || q.isFetching || badCoupon || closed}>{busy ? <><Spinner /> {t('Placing order', 'جارٍ إرسال الطلب')}</> : t('Place order', 'أكدي الطلب') + (q.data ? t(', ', '، ') + money(q.data.total) : '')}</button>
        </aside>
      </div>
    </div>
  )
}
