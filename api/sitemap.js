// Lists every live perfume and bundle for search engines.
const esc = (s) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`)

export default async function handler(req, res) {
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const site = (process.env.VITE_SITE_URL || `https://${req.headers.host}`).replace(/\/$/, '')
  const r = await fetch(`${process.env.VITE_SUPABASE_URL}/rest/v1/rpc/get_catalog`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}' })
  if (!r.ok) return res.status(502).send('Catalog unavailable')
  const { products, bundles } = await r.json()
  const paths = ['/', '/shop', '/shop/full-size', '/shop/travel-size', '/bundles', ...products.map((p) => `/perfume/${encodeURIComponent(p.slug)}`), ...bundles.map((b) => `/bundles/${encodeURIComponent(b.slug)}`)]
  res.setHeader('Content-Type', 'application/xml')
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate')
  res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>${esc(site + p)}</loc></url>`).join('')}</urlset>`)
}
