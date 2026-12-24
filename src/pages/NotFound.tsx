import { Link } from 'react-router-dom'
import { Notice } from '../components/ui'
import { useSeo } from '../lib/util'

export default function NotFound({ what = 'page' }: { what?: string }) {
  useSeo({ title: 'Not found | Bloom de Nour', noindex: true })
  return <Notice title={`We could not find that ${what}`}><p>It may have moved or sold out for good.</p><Link to="/shop" className="btn-wine mt-6">Browse perfumes</Link></Notice>
}
