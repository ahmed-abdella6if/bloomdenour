import { Link } from 'react-router-dom'
import { Notice } from '../components/ui'
import { t } from '../lib/i18n'
import { useSeo } from '../lib/util'

const AR = { page: 'هذه الصفحة', perfume: 'هذا العطر', bundle: 'هذه الباقة', order: 'هذا الطلب' }
export default function NotFound({ what = 'page' }: { what?: keyof typeof AR }) {
  useSeo({ title: t('Not found | Bloom de Nour', 'غير موجود | Bloom de Nour'), noindex: true })
  return <Notice title={t(`We could not find that ${what}`, `لم نجد ${AR[what]}`)}><p>{t('It may have moved or sold out for good.', 'ربما تغير الرابط أو لم يعد متاحًا.')}</p><Link to="/shop" className="btn-wine mt-6">{t('Browse perfumes', 'تصفحي العطور')}</Link></Notice>
}
