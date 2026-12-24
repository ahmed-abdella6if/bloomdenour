import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Status } from '../lib/api'
import type { Ar } from '../lib/i18n'
import { explain, supabase } from '../lib/supabase'
import { compressImage, fileSize } from '../lib/image'
import { cx, newId } from '../lib/util'
import { CloseButton, Dialog, Field, Skeleton, Spinner, toast } from '../components/ui'

export const useRows = <T,>(table: string, order: string, ascending = false) => useQuery({
  queryKey: ['admin', table, order],
  queryFn: async () => { const { data, error } = await supabase.from(table).select('*').order(order, { ascending }); if (error) throw error; return data as T[] },
})
/** Saving while a picture is still on its way would lose it. */
export function stillUploading(form: HTMLFormElement) {
  const yes = Boolean(form.querySelector('[data-uploading]'))
  if (yes) toast('Wait for the pictures to finish uploading, then save.', true)
  return yes
}
/** Runs a change, tells the user how it went, and refreshes everything that may show it. */
export function useAction<V>(fn: (v: V) => PromiseLike<{ error: unknown } | unknown>, done?: string, after?: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: V) => { const r = await fn(v); const error = (r as { error?: unknown } | null)?.error; if (error) throw error },
    onSuccess: () => { void qc.invalidateQueries(); if (done) toast(done); after?.() },
    onError: (e) => toast(explain(e), true),
  })
}

export const Page = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <div className="p-5 md:p-9"><div className="mb-7 flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl">{title}</h1>{action}</div>{children}</div>
)
export const Panel = ({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('border border-line bg-white p-5 md:p-6', className)}>{(title || action) && <div className="mb-4 flex flex-wrap items-center justify-between gap-3">{title && <h2 className="text-xl">{title}</h2>}{action}</div>}{children}</section>
)
export function Rows<T>({ q, empty, head, children }: { q: { data?: T[]; isError: boolean; error: unknown; refetch: () => void }; empty: ReactNode; head: string[]; children: (rows: T[]) => ReactNode }) {
  if (q.isError) return <Panel><p className="text-wine">{explain(q.error)} <button className="link" onClick={() => q.refetch()}>Try again</button></p></Panel>
  if (!q.data) return <Skeleton className="h-72" />
  if (!q.data.length) return <Panel><div className="py-10 text-center text-soft">{empty}</div></Panel>
  return (
    <div className="relative overflow-x-auto border border-line bg-white">
      <table className="w-full min-w-[42rem] text-left text-[0.95rem] [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3">
        <thead className="border-b border-line text-sm text-soft"><tr>{head.map((h, i) => <th key={i} scope="col" className="font-medium">{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">{children(q.data)}</tbody>
      </table>
    </div>
  )
}
export const RowActions = ({ name, onEdit, onDelete }: { name: string; onEdit?: () => void; onDelete?: () => void }) => (
  <div className="flex justify-end">
    {onEdit && <button className="grid size-11 place-items-center text-wine hover:bg-petal" aria-label={`Edit ${name}`} onClick={onEdit}><Pencil size={17} /></button>}
    {onDelete && <button className="grid size-11 place-items-center text-wine hover:bg-petal" aria-label={`Delete ${name}`} onClick={onDelete}><Trash2 size={17} /></button>}
  </div>
)

const STATUS_STYLE: Record<Status, string> = {
  pending: 'bg-[#fdeccb] text-[#6b4300]', confirmed: 'bg-petal text-wine', processing: 'bg-petal text-wine', shipped: 'bg-[#dbe8f6] text-[#1d4470]', delivered: 'bg-[#dcefe0] text-[#1c5630]', cancelled: 'bg-[#e9e4e5] text-[#574a4d]',
}
export const STATUSES: Status[] = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled']
export const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
export const StatusTag = ({ s }: { s: Status }) => <span className={cx('inline-block px-2.5 py-1 text-sm font-medium', STATUS_STYLE[s])}>{cap(s)}</span>
export const Tag = ({ children, quiet }: { children: ReactNode; quiet?: boolean }) => <span className={cx('mr-1 inline-block px-2 py-0.5 text-sm', quiet ? 'bg-[#e9e4e5] text-[#574a4d]' : 'bg-petal text-wine')}>{children}</span>

export function Confirm({ open, title, text, action, onYes, onNo, busy }: { open: boolean; title: string; text: ReactNode; action: string; onYes: () => void; onNo: () => void; busy?: boolean }) {
  return <Dialog open={open} onClose={onNo} label={title} className="!max-w-md"><div className="p-7"><h2 className="text-2xl">{title}</h2><div className="mt-3">{text}</div><div className="mt-7 flex justify-end gap-3"><button className="btn-line" onClick={onNo}>Keep</button><button className="btn-wine" disabled={busy} onClick={onYes}>{busy ? <Spinner /> : action}</button></div></div></Dialog>
}

export function FormDialog({ title, open, onClose, onSave, busy, children }: { title: string; open: boolean; onClose: () => void; onSave: () => void; busy: boolean; children: ReactNode }) {
  return (
    <Dialog open={open} onClose={onClose} label={title} sticky>
      <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!stillUploading(e.currentTarget)) onSave() }}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-blush px-6 py-3"><h2 className="text-2xl">{title}</h2><CloseButton onClick={onClose} /></div>
        <div className="space-y-6 p-6">{children}</div>
        <div className="sticky bottom-0 z-10 flex justify-end gap-3 border-t border-line bg-blush px-6 py-4"><button type="button" className="btn-line" onClick={onClose}>Cancel</button><button className="btn-wine" disabled={busy}>{busy ? <Spinner /> : 'Save'}</button></div>
      </form>
    </Dialog>
  )
}

export const Check = ({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-wine" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}{hint && <span className="block text-sm text-soft">{hint}</span>}</span></label>
)

async function uploadImage(file: File, folder: string) {
  const { blob, ext } = await compressImage(file)
  const path = `${folder}/${newId()}.${ext}`
  const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return { url: supabase.storage.from('media').getPublicUrl(path).data.publicUrl, size: blob.size }
}

export function Images({ value, onChange, folder, max = 10, label }: { value: string[]; onChange: (v: string[]) => void; folder: string; max?: number; label: string }) {
  const [step, setStep] = useState('')
  const busy = Boolean(step)
  async function add(list: FileList | null) {
    // copy first: clearing the input empties the live list
    const files = [...(list ?? [])], room = max === 1 ? 1 : max - value.length
    if (!files.length) return
    if (files.length > room) toast(`Only the first ${room} ${room === 1 ? 'picture' : 'pictures'} will be added.`, true)
    const batch = files.slice(0, room), urls: string[] = []
    let before = 0, after = 0
    // one at a time, so a phone does not run out of memory on big photos
    for (const [i, f] of batch.entries()) {
      setStep(batch.length > 1 ? `${i + 1} of ${batch.length}` : 'Uploading')
      try { const r = await uploadImage(f, folder); urls.push(r.url); before += f.size; after += r.size } catch (e) { toast(explain(e), true) }
    }
    if (urls.length) {
      onChange(max === 1 ? urls : [...value, ...urls])
      toast(`${urls.length === 1 ? 'Picture' : `${urls.length} pictures`} uploaded${after < before ? `, reduced from ${fileSize(before)} to ${fileSize(after)}` : ''}`)
    }
    setStep('')
  }
  return (
    <fieldset data-uploading={busy || undefined}><legend className="mb-1.5 text-[0.92rem] font-medium">{label}</legend>
      <div className="flex flex-wrap gap-3">
        {value.map((src, i) => (
          <div key={src} className="w-28"><img src={src} alt={`Picture ${i + 1}`} className="aspect-[4/5] w-full bg-petal object-cover" />
            <div className="flex justify-between text-sm">{max > 1 && (i === 0 ? <span className="py-2 text-soft">Main</span> : <button type="button" className="py-2 text-wine underline" onClick={() => onChange([src, ...value.filter((x) => x !== src)])}>Make main</button>)}
              <button type="button" aria-label={`Remove picture ${i + 1}`} className="ml-auto p-2 text-wine" onClick={() => onChange(value.filter((x) => x !== src))}><Trash2 size={16} /></button></div></div>))}
        {(value.length < max || max === 1) && <label className={cx('grid aspect-[4/5] w-28 cursor-pointer place-items-center border border-dashed border-bloom bg-white text-center text-sm text-wine focus-within:outline-2 focus-within:outline-wine hover:bg-petal/40', busy && 'pointer-events-none')}>
          {busy ? <span role="status" className="flex flex-col items-center gap-1.5"><Spinner />{step}</span> : <span className="flex flex-col items-center gap-1.5"><ImagePlus size={20} />{max === 1 && value.length ? 'Replace' : 'Upload'}</span>}
          <input type="file" accept="image/png,image/jpeg,image/webp" multiple={max > 1} disabled={busy} className="sr-only" onChange={(e) => { void add(e.target.files); e.target.value = '' }} /></label>}
      </div>
    </fieldset>
  )
}

const toLocal = (iso: unknown) => { if (!iso) return ''; const d = new Date(String(iso)); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
export type F = { name: string; label: string; hint?: string; type?: 'text' | 'area' | 'number' | 'int' | 'money' | 'date' | 'image' | 'check' | 'select' | 'email' | 'url'; required?: boolean; options?: [string, string][]; wide?: boolean; min?: number; max?: number; folder?: string; rows?: number; ar?: boolean }
type Rec = Record<string, unknown>

/** Draws a form from a list of field descriptions. Empty numbers, dates and pictures become null.
 *  A field marked "ar" is drawn twice: Arabic, kept in the row's "ar" object, then English. */
export function Fields<T extends object>({ fields, value, onChange, ar, onAr }: { fields: F[]; value: T; onChange: (v: T) => void; ar?: Ar; onAr?: (v: Ar) => void }) {
  const v = value as Rec, arabic = ar ?? (v.ar as Ar | undefined) ?? {}
  const setArabic = (k: string, x: string) => { const next = { ...arabic, [k]: x }; if (onAr) onAr(next); else onChange({ ...value, ar: next } as T) }
  const set = (k: string, x: unknown) => onChange({ ...value, [k]: x } as T)
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {fields.flatMap((f): (F & { arabic?: boolean })[] => (f.ar ? [{ ...f, label: `${f.label} in Arabic`, required: false, hint: 'Empty means the English text is shown', arabic: true }, { ...f, label: `${f.label} in English` }] : [f])).map((f) => {
        if (f.arabic) {
          const p = { dir: 'rtl', lang: 'ar', className: 'field', value: arabic[f.name] ?? '', onChange: (e: { target: { value: string } }) => setArabic(f.name, e.target.value) }
          return <Field key={f.name + '-ar'} label={f.label} hint={f.hint} className={f.wide || f.type === 'area' ? 'sm:col-span-2' : undefined}>{(a) => (f.type === 'area' ? <textarea {...a} {...p} rows={f.rows ?? 4} /> : <input {...a} {...p} type="text" />)}</Field>
        }
        const val = v[f.name], wide = f.wide || f.type === 'area' || f.type === 'image' ? 'sm:col-span-2' : undefined
        if (f.type === 'check') return <div key={f.name} className={wide}><Check label={f.label} hint={f.hint} checked={Boolean(val)} onChange={(x) => set(f.name, x)} /></div>
        if (f.type === 'image') return <div key={f.name} className={wide}><Images label={f.label} max={1} folder={f.folder ?? 'site'} value={val ? [String(val)] : []} onChange={(x) => set(f.name, x[0] ?? null)} />{f.hint && <p className="mt-1 text-sm text-soft">{f.hint}</p>}</div>
        const num = f.type === 'number' || f.type === 'money' || f.type === 'int'
        return (
          <Field key={f.name} label={f.label} hint={f.hint} className={wide}>{(p) =>
            f.type === 'area' ? <textarea {...p} rows={f.rows ?? 4} dir="auto" className="field" required={f.required} value={String(val ?? '')} onChange={(e) => set(f.name, e.target.value)} />
              : f.type === 'select' ? <select {...p} className="field" value={String(val ?? '')} onChange={(e) => set(f.name, e.target.value)}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              : f.type === 'date' ? <input {...p} type="datetime-local" className="field" value={toLocal(val)} onChange={(e) => set(f.name, e.target.value ? new Date(e.target.value).toISOString() : null)} />
              : num ? <input {...p} type="number" inputMode={f.type === 'int' ? 'numeric' : 'decimal'} step={f.type === 'int' ? 1 : 0.01} min={f.min ?? 0} max={f.max} className="field num" required={f.required} value={val === null || val === undefined ? '' : String(val)} onChange={(e) => set(f.name, e.target.value === '' ? null : Number(e.target.value))} />
              : <input {...p} type={f.type === 'email' ? 'email' : 'text'} dir="auto" className="field" required={f.required} value={String(val ?? '')} onChange={(e) => set(f.name, e.target.value)} />}
          </Field>)
      })}
    </div>
  )
}

/** Complete list, add, edit and delete screen for a simple table. */
export function SimpleList<T extends { id: string; sort: number }>({ table, title, noun, about, fields, blank, show }: { table: string; title: string; noun: string; about: string; fields: F[]; blank: Omit<T, 'id'>; show: (row: T) => ReactNode }) {
  const q = useRows<T>(table, 'sort', true)
  const [edit, setEdit] = useState<Partial<T> | null>(null)
  const [del, setDel] = useState<T | null>(null)
  const save = useAction((r: Partial<T>) => { const row = Object.fromEntries(['sort', ...(fields.some((f) => f.ar) ? ['ar'] : []), ...fields.map((f) => f.name)].map((k) => [k, (r as Rec)[k]])); row.sort ??= 0; return r.id ? supabase.from(table).update(row).eq('id', r.id) : supabase.from(table).insert(row) }, 'Saved', () => setEdit(null))
  const remove = useAction((id: string) => supabase.from(table).delete().eq('id', id), 'Deleted', () => setDel(null))
  const missing = edit && fields.find((f) => f.required && f.type === 'image' && !(edit as Rec)[f.name])
  return (
    <Panel title={title} action={<button className="btn-line" onClick={() => setEdit({ ...blank, sort: q.data?.length ?? 0 } as Partial<T>)}><Plus size={17} />Add {noun}</button>}>
      {!q.data ? (q.isError ? <p className="text-wine">{explain(q.error)}</p> : <Skeleton className="h-16" />) : !q.data.length ? <p className="text-soft">{about}</p>
        : <ul className="divide-y divide-line">{q.data.map((r) => <li key={r.id} className="flex items-center gap-4 py-3"><div className="min-w-0 flex-1">{show(r)}</div><RowActions name={noun} onEdit={() => setEdit(r)} onDelete={() => setDel(r)} /></li>)}</ul>}
      <FormDialog title={edit?.id ? `Edit ${noun}` : `Add ${noun}`} open={Boolean(edit)} onClose={() => setEdit(null)} busy={save.isPending} onSave={() => { if (missing) toast(`Upload a picture first.`, true); else save.mutate(edit!) }}>
        {edit && <Fields fields={[...fields, { name: 'sort', label: 'Position', type: 'int', hint: 'Lower numbers come first.' }]} value={edit} onChange={setEdit} />}
      </FormDialog>
      <Confirm open={Boolean(del)} title={`Delete this ${noun}?`} text="It will disappear from the store. This cannot be undone." action="Delete" busy={remove.isPending} onNo={() => setDel(null)} onYes={() => remove.mutate(del!.id)} />
    </Panel>
  )
}
