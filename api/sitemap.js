// Lists every page in Arabic and English for search engines.
const esc = (s) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`)

export default async function handler(req, res) {
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  const site = (process.env.VITE_SITE_URL || `https://${req.headers.host}`).replace(/\/$/, '')
  const r = await fetch(`${process.env.VITE_SUPABASE_URL}/rest/v1/rpc/get_catalog`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}' })
  if (!r.ok) return res.status(502).send('Catalog unavailable')
  const { products, bundles } = await r.json()
  const paths = ['/', '/shop', '/shop/full-size', '/shop/travel-size', '/bundles', '/about', ...products.map((p) => `/perfume/${encodeURIComponent(p.slug)}`), ...bundles.map((b) => `/bundles/${encodeURIComponent(b.slug)}`)]
  const en = (p) => '/en' + (p === '/' ? '' : p)
  const url = (loc, p) => `<url><loc>${esc(site + loc)}</loc><xhtml:link rel="alternate" hreflang="ar" href="${esc(site + p)}"/><xhtml:link rel="alternate" hreflang="en" href="${esc(site + en(p))}"/></url>`
  res.setHeader('Content-Type', 'application/xml')
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate')
  res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${paths.map((p) => url(p, p) + url(en(p), p)).join('')}</urlset>`)
}
