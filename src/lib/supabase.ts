import { createClient } from '@supabase/supabase-js'
import { server, t } from './i18n'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
export const isConfigured = Boolean(url && key)
export const supabase = createClient(url || 'http://localhost', key || 'missing')

/** Turns database errors into sentences a shopper or shop owner can act on. */
export function explain(e: unknown): string {
  const err = e as { code?: string; message?: string; details?: string }
  const msg = err?.message ?? ''
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return t('No connection. Check your internet and try again.', 'لا يوجد اتصال. تأكدي من الإنترنت وحاولي مرة أخرى.')
  if (err?.code === 'P0001') return server(msg)
  if (err?.code === '23505') return /code/.test(msg + err.details) ? 'That coupon code already exists.' : 'That web address (slug) is already used. Choose another.'
  if (err?.code === '23503') return 'This is still used in a bundle or coupon. Remove it there first, or hide it instead.'
  if (err?.code === '23514') return 'Some values do not fit together. Check prices, dates and sizes.'
  if (err?.code === '42501') return 'You do not have permission to do that.'
  return t(msg, '') || t('Something went wrong. Please try again.', 'حدث خطأ. حاولي مرة أخرى.')
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}
