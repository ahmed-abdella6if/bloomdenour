import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type CartLine = { kind: 'product' | 'bundle'; id: string; quantity: number }
type Cart = {
  lines: CartLine[]; coupon: string | null; open: boolean
  add: (kind: CartLine['kind'], id: string, quantity?: number, opts?: { silent?: boolean }) => void
  setQuantity: (kind: string, id: string, quantity: number) => void
  setCoupon: (code: string | null) => void
  setOpen: (open: boolean) => void
  clear: () => void
}
const same = (l: CartLine, kind: string, id: string) => l.kind === kind && l.id === id

export const useCart = create<Cart>()(persist((set) => ({
  lines: [], coupon: null, open: false,
  add: (kind, id, quantity = 1, opts) => set((s) => ({
    open: !opts?.silent,
    lines: s.lines.some((l) => same(l, kind, id))
      ? s.lines.map((l) => (same(l, kind, id) ? { ...l, quantity: Math.min(99, l.quantity + quantity) } : l))
      : [...s.lines, { kind, id, quantity }],
  })),
  setQuantity: (kind, id, quantity) => set((s) => ({
    lines: quantity < 1 ? s.lines.filter((l) => !same(l, kind, id)) : s.lines.map((l) => (same(l, kind, id) ? { ...l, quantity: Math.min(99, quantity) } : l)),
  })),
  setCoupon: (coupon) => set({ coupon }),
  setOpen: (open) => set({ open }),
  clear: () => set({ lines: [], coupon: null, open: false }),
}), { name: 'bloom-cart', version: 1, partialize: (s) => ({ lines: s.lines, coupon: s.coupon }) }))

// keep two open tabs in step
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === 'bloom-cart') void useCart.persist.rehydrate() })

export const countOf = (lines: CartLine[]) => lines.reduce((n, l) => n + l.quantity, 0)
