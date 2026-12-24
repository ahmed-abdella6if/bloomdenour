import { useEffect, useId, useRef, type ReactNode } from 'react'
import { create } from 'zustand'
import { Check, CircleAlert, LoaderCircle, Minus, Plus, X } from 'lucide-react'
import { t } from '../lib/i18n'
import { cx, money } from '../lib/util'

type Toast = { id: number; text: string; bad?: boolean }
const useToasts = create<{ list: Toast[] }>(() => ({ list: [] }))
let toastId = 0
export function toast(text: string, bad = false) {
  const id = ++toastId
  useToasts.setState((s) => ({ list: [...s.list.slice(-2), { id, text, bad }] }))
  setTimeout(() => useToasts.setState((s) => ({ list: s.list.filter((t) => t.id !== id) })), bad ? 7000 : 3500)
}
export function Toaster() {
  const list = useToasts((s) => s.list)
  const ref = useRef<HTMLDivElement>(null)
  // the popover layer keeps messages above open dialogs
  useEffect(() => { const el = ref.current; if (el?.showPopover) { if (el.matches(':popover-open')) el.hidePopover(); if (list.length) el.showPopover() } }, [list])
  return (
    <div ref={ref} popover="manual" role="status" aria-live="polite" className="fixed inset-x-0 top-auto bottom-5 m-0 w-full flex-col items-center gap-2 bg-transparent px-4 [&:popover-open]:flex">
      {list.map((m) => (
        <div key={m.id} className={cx('flex max-w-md items-start gap-3 rounded-[2px_1.1rem_2px_2px] rtl:rounded-[1.1rem_2px_2px_2px] px-5 py-3.5 text-[0.95rem] shadow-lg animate-[rise_.3s_var(--ease-out-soft)]', m.bad ? 'bg-white text-wine ring-1 ring-wine' : 'bg-ink text-white')}>
          {m.bad ? <CircleAlert size={18} className="mt-0.5 shrink-0" /> : <Check size={18} className="mt-0.5 shrink-0" />}
          <span>{m.text}</span>
        </div>
      ))}
    </div>
  )
}

export const Spinner = ({ className }: { className?: string }) => <LoaderCircle size={18} aria-hidden className={cx('animate-spin', className)} />
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx('animate-pulse bg-petal/60', className)} />

export function Dialog({ open, onClose, label, children, side, sticky, className }: { open: boolean; onClose: () => void; label: string; children: ReactNode; side?: 'left' | 'right'; sticky?: boolean; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} aria-label={label} onClose={(e) => { if (e.target === ref.current) onClose() }} onCancel={(e) => { if (sticky) e.preventDefault() }} onMouseDown={(e) => { if (!sticky && e.target === ref.current) onClose() }}
      className={cx('bg-blush p-0 shadow-2xl',
        side === 'right' && 'my-0 me-0 ms-auto h-dvh w-full max-w-md animate-[slide-in_.4s_var(--ease-out-soft)] rtl:animate-[slide-left_.4s_var(--ease-out-soft)] rtl:animate-[slide-in_.4s_var(--ease-out-soft)]',
        side === 'left' && 'my-0 ms-0 me-auto h-dvh w-[86vw] max-w-sm animate-[slide-left_.4s_var(--ease-out-soft)]',
        !side && 'm-auto max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-3xl animate-[rise_.3s_var(--ease-out-soft)] overflow-y-auto rounded-[3px]', className)}>
      {open && children}
    </dialog>
  )
}
export const CloseButton = ({ onClick, label = t('Close', 'إغلاق') }: { onClick: () => void; label?: string }) => (
  <button type="button" onClick={onClick} aria-label={label} className="-me-2 grid size-11 place-items-center text-wine transition-colors hover:text-wine-deep"><X size={22} /></button>
)

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; className?: string; children: (p: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId()
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[0.92rem] font-medium">{label}</label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? id + 'h' : undefined })}
      {(error || hint) && <p id={id + 'h'} className={cx('mt-1.5 text-sm', error ? 'font-medium text-wine' : 'text-soft')}>{error || hint}</p>}
    </div>
  )
}

export function Quantity({ value, max, onChange, small, name }: { value: number; max: number; onChange: (n: number) => void; small?: boolean; name: string }) {
  const b = cx('grid place-items-center text-wine transition-colors hover:bg-petal disabled:opacity-30 disabled:hover:bg-transparent', small ? 'size-10' : 'size-12')
  return (
    <div role="group" aria-label={t(`Quantity of ${name}`, `كمية ${name}`)} className="inline-flex items-center rounded-[2px] border border-rose bg-white">
      <button type="button" className={b} aria-label={t('One less', 'أقل بواحدة')} disabled={value <= 1} onClick={() => onChange(value - 1)}><Minus size={16} /></button>
      <span aria-live="polite" className={cx('num text-center', small ? 'w-7' : 'w-9')}>{value}</span>
      <button type="button" className={b} aria-label={t('One more', 'أكثر بواحدة')} disabled={value >= Math.min(max, 99)} onClick={() => onChange(value + 1)}><Plus size={16} /></button>
    </div>
  )
}

export function Price({ now, was, className }: { now: number; was?: number; className?: string }) {
  const cut = was !== undefined && was > now
  return (
    <span className={cx('num inline-flex flex-wrap items-baseline gap-x-2.5', className)}>
      <span className="text-wine">{cut && <span className="sr-only">{t('Now ', 'الآن ')}</span>}{money(now)}</span>
      {cut && <s className="text-[0.85em] text-soft"><span className="sr-only">{t('Was ', 'كان ')}</span>{money(was)}</s>}
    </span>
  )
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="wrap flex flex-col items-center py-24 text-center">
      <img src="/mark.webp" alt="" width={120} height={97} className="mb-6 opacity-80" />
      <h1 className="text-3xl md:text-4xl">{title}</h1>
      <div className="mt-4 max-w-md text-soft">{children}</div>
    </div>
  )
}
export const LoadError = ({ onRetry }: { onRetry: () => void }) => (
  <Notice title={t('This page did not load', 'لم يتم تحميل الصفحة')}><p>{t('Check your connection and try again.', 'تأكدي من اتصالكِ بالإنترنت وحاولي مرة أخرى.')}</p><button className="btn-line mt-6" onClick={onRetry}>{t('Try again', 'حاولي مرة أخرى')}</button></Notice>
)
