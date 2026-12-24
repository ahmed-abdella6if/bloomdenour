import { Link } from 'react-router-dom'
import { useStore } from '../lib/api'
import { t } from '../lib/i18n'
import { useSeo } from '../lib/util'
import { LoadError, Skeleton } from '../components/ui'
import NotFound from './NotFound'

export default function About() {
  const q = useStore(), text = q.data?.settings.about?.trim() ?? ''
  const blocks = text.split(/\n\s*\n/), closing = blocks.length > 1 ? blocks.pop()! : ''
  useSeo({ title: t('About us | Bloom de Nour', 'من نحن | Bloom de Nour'), description: blocks[0]?.slice(0, 160) })
  if (q.isError) return <LoadError onRetry={() => q.refetch()} />
  if (!q.data) return <Skeleton className="h-[70vh]" />
  if (!text) return <NotFound />
  return (
    <>
      <div className="wrap grid gap-10 pt-12 pb-20 md:grid-cols-[2fr_3fr] md:gap-20 md:pt-20 md:pb-28">
        <div>
          <h1 className="text-5xl md:text-7xl">{t('About us', 'من نحن؟')}</h1>
          <img src="/mark.webp" alt="" width={584} height={472} className="mt-10 hidden w-4/5 md:block" />
        </div>
        <div className="max-w-[38rem] space-y-7 text-lg leading-loose md:pt-3 md:text-xl md:leading-loose">
          {blocks.map((b, i) => <p key={i} className="whitespace-pre-line" dir="auto">{b}</p>)}
        </div>
      </div>
      {closing && (
        <section className="on-wine bg-wine text-white"><div className="wrap py-16 md:py-24">
          <p className="max-w-3xl font-display text-2xl leading-relaxed whitespace-pre-line md:text-4xl md:leading-relaxed" dir="auto">{closing}</p>
          <Link to="/shop" className="btn-pale mt-10">{t('Shop perfumes', 'تسوقي العطور')}</Link>
        </div></section>)}
    </>
  )
}
