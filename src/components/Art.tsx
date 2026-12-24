import type { Category } from '../lib/api'
import { cx } from '../lib/util'

const PETAL = 'M300 540C196 452 168 262 300 96C432 262 404 452 300 540Z'
// back to front: angle, scale, delay
const PETALS: [number, number, number][] = [[-74, 0.72, 0.5], [79, 0.7, 0.55], [-45, 0.9, 0.32], [50, 0.92, 0.36], [-17, 1, 0.14], [22, 0.86, 0.05]]

/** The magnolia from the logo, redrawn as a living illustration that opens on load. */
export function Magnolia({ className }: { className?: string }) {
  return (
    <svg viewBox="-60 40 720 600" overflow="visible" className={className} aria-hidden fill="none">
      <defs>
        <linearGradient id="pt" x1="300" y1="96" x2="300" y2="540" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff6f6" /><stop offset=".45" stopColor="#f9dbdc" /><stop offset=".8" stopColor="#e39da2" /><stop offset="1" stopColor="#921632" />
        </linearGradient>
      </defs>
      <path d="M-108 520C-40 250 190 160 420 330C210 212 20 300 -108 520Z" fill="#921632" className="animate-[fade_1.4s_.7s_backwards]" />
      {PETALS.map(([a, s, d]) => (
        <g key={a} className="petal" style={{ transform: `rotate(${a}deg) scale(${s})`, animationDelay: `${d}s` }}>
          <path d={PETAL} fill="url(#pt)" stroke="#921632" strokeWidth="3.2" strokeLinejoin="round" />
          <g stroke="#921632" strokeWidth="1.5" strokeLinecap="round" opacity=".5">
            <path d="M300 530C296 440 297 330 300 220" /><path d="M297 520C268 440 254 370 256 290" /><path d="M303 520C332 440 346 370 344 290" />
            <path d="M294 512C252 446 232 400 228 350" /><path d="M306 512C348 446 368 400 372 350" />
          </g>
        </g>
      ))}
    </svg>
  )
}

/** Plain outline bottles that show the size difference between the two categories. */
export function Bottle({ kind, className }: { kind: Category; className?: string }) {
  return kind === 'full_size' ? (
    <svg viewBox="0 0 200 280" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
      <path d="M74 12h52v50H74zM84 62h32v16H84z" /><path d="M36 78h104c22 0 34 14 34 36v154H26V88c0-6 4-10 10-10Z" />
      <path d="M42 150h116v102H42z" fill="currentColor" fillOpacity=".16" strokeWidth="1.5" /><path d="M100 78v150" strokeWidth="1.5" />
    </svg>
  ) : (
    <svg viewBox="0 0 90 280" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
      <path d="M28 100h34v44H28zM33 144h24v10H33z" /><path d="M22 154h34c12 0 18 7 18 18v96H16V160c0-4 2-6 6-6Z" />
      <path d="M26 200h38v58H26z" fill="currentColor" fillOpacity=".16" strokeWidth="1.5" /><path d="M45 154v84" strokeWidth="1.5" />
    </svg>
  )
}

/** Product or bundle picture, or the brand flower when no photo has been uploaded yet. */
export function Picture({ src, alt, className, eager, size = 'card' }: { src?: string | null; alt: string; className?: string; eager?: boolean; size?: 'card' | 'thumb' }) {
  return (
    <div className={cx('relative overflow-hidden bg-petal', className)}>
      {src
        ? <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} decoding="async" className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04]" />
        : <span role="img" aria-label={alt} className="absolute inset-0 grid place-items-center"><img src="/mark.webp" alt="" loading="lazy" className={cx('opacity-70 mix-blend-multiply', size === 'thumb' ? 'w-3/5' : 'w-2/5')} /></span>}
    </div>
  )
}
