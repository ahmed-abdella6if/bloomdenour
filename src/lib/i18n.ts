/** Arabic is the main language and lives at the root. English lives under /en. The dashboard is in English. */
const path = location.pathname
const inEnglish = /^\/en(\/|$)/.test(path)
export const basename = inEnglish ? '/en' : '/'
export const lang: 'ar' | 'en' = inEnglish || /^\/admin(\/|$)/.test(path) ? 'en' : 'ar'
document.documentElement.lang = lang
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'

/** Picks the text for the current language. */
export const t = <T,>(en: T, ar: T): T => (lang === 'ar' ? ar : en)
/** Keeps a Latin name in its place inside an Arabic sentence. */
export const iso = (s: string) => t(s, `\u2068${s}\u2069`)

export type Ar = Record<string, string>
/** Replaces the English fields of a row with their Arabic version, where there is one. */
export function localize<T extends { ar?: Ar }>(row: T): T {
  if (lang === 'en' || !row.ar) return row
  return { ...row, ...Object.fromEntries(Object.entries(row.ar).filter(([k, v]) => v && k in row)) }
}

/** Makes searching forgiving: ignores accents, Arabic vowel marks and hamza, and joins letters people swap. */
export const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه')

const NAMES: Record<string, string> = { 'This perfume': 'هذا العطر', 'This bundle': 'هذه الباقة' }
const RULES: [RegExp, (m: string[], name: string) => string][] = [
  [/^(.+) is no longer available\.$/, (_, x) => `لم يعد متوفرًا: ${x}.`],
  [/^(.+) is sold out\.$/, (_, x) => `نفدت الكمية: ${x}.`],
  [/^Only (\d+) of (.+) left in stock, including your bundles\.$/, (m, x) => `المتبقي ${m[1]} فقط من ${x}، شاملًا ما في باقاتكِ.`],
  [/^Only (\d+) of (.+) (?:left in stock|available)\.$/, (m, x) => `المتبقي ${m[1]} فقط من ${x}.`],
  [/^(.+) needs perfumes that are already in your cart\./, (_, x) => `${x} تحتوي على عطور موجودة في سلتكِ، والكمية لا تكفي للاثنين.`],
  [/^This coupon needs an order of at least ([\d.]+) (\w+)\.$/, (m) => `هذا الكوبون يحتاج طلبًا بقيمة ${m[1]} ${m[2] === 'EGP' ? 'ج.م' : m[2]} على الأقل.`],
]
const EXACT: Record<string, string> = {
  'This coupon code is not valid.': 'كود الخصم غير صحيح.',
  'This coupon is not active yet.': 'هذا الكوبون لم يبدأ بعد.',
  'This coupon has expired.': 'انتهت صلاحية هذا الكوبون.',
  'This coupon has reached its usage limit.': 'تم استخدام هذا الكوبون بالكامل.',
  'You have already used this coupon.': 'لقد استخدمتِ هذا الكوبون من قبل.',
  'This coupon does not apply to the items in your cart.': 'هذا الكوبون لا ينطبق على المنتجات في سلتكِ.',
  'The cart could not be read.': 'تعذرت قراءة السلة.',
  'The cart contains an invalid item or quantity.': 'في السلة منتج أو كمية غير صحيحة.',
  'The store is not taking orders right now. Please try again later.': 'المتجر لا يستقبل طلبات الآن. حاولي لاحقًا.',
  'Please enter your name.': 'اكتبي اسمكِ.',
  'Please enter a valid Egyptian mobile number.': 'اكتبي رقم موبايل مصري صحيح.',
  'Please check the WhatsApp number.': 'راجعي رقم الواتساب.',
  'Please enter your city.': 'اكتبي مدينتكِ.',
  'Please enter your full address.': 'اكتبي عنوانكِ بالكامل.',
  'The order notes are too long.': 'ملاحظات الطلب طويلة جدًا.',
  'Too many orders from this number. Please try again later or contact us.': 'طلبات كثيرة من هذا الرقم. حاولي لاحقًا أو تواصلي معنا.',
  'Please enter a valid email address.': 'اكتبي بريدًا إلكترونيًا صحيحًا.',
}
/** The database answers in English. This turns its messages into Arabic for the Arabic store. */
export function server(msg: string, name?: string): string {
  if (lang === 'en') return msg
  if (EXACT[msg] ?? NAMES[msg]) return EXACT[msg] ?? NAMES[msg]
  for (const [re, out] of RULES) {
    const m = re.exec(msg)
    if (m) { const raw = m.length > 2 ? m[2] : m[1]; return out(m, iso(NAMES[raw] ?? name ?? raw)) }
  }
  return msg
}
