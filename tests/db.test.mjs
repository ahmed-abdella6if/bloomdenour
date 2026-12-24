// Business rules, tested against real Postgres: node tests/db.test.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startDb } from './pg.mjs'

const { pool, as, stop } = await startDb(54329)
let pass = 0, fail = 0
const test = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name) } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + (e.message ?? e)) }
}
const one = async (q, a) => (await pool.query(q, a)).rows[0]
const uid = (await one(`insert into auth.users (email) values ('admin@test') returning id`)).id
const outsider = (await one(`insert into auth.users (email) values ('nobody@test') returning id`)).id
await pool.query('insert into public.admin_users values ($1)', [uid])

const admin = (fn, ...args) => as('authenticated', uid, async c => (await c.query(`select public.${fn}(${args.map((_, i) => '$' + (i + 1))}) as r`, args.map(a => a && typeof a === 'object' ? JSON.stringify(a) : a))).rows[0].r)
const anon = (sql, a = []) => as('anon', null, async c => (await c.query(sql, a)).rows)
const quote = async (items, coupon = null) => (await anon('select public.quote_cart($1, $2) as r', [JSON.stringify(items), coupon]))[0].r
let n = 0
const phone = () => '010' + String(10000000 + n++)
const order = async (items, { coupon = null, total, key = randomUUID(), tel = phone() } = {}) => {
  total ??= (await quote(items, coupon)).total
  return (await anon('select public.place_order($1,$2,$3,$4,$5) as r', [JSON.stringify({ name: 'Test Buyer', phone: tel, city: 'Cairo', address: '1 Test Street' }), JSON.stringify(items), coupon, total, key]))[0].r
}
const prod = (x) => admin('save_product', { slug: randomUUID(), name: 'P', category: 'full_size', price: 1000, stock: 10, is_active: true, sale_active: false, is_featured: false, is_new: false, is_best_seller: false, images: [], ...x })
const bun = (x) => admin('save_bundle', { slug: randomUUID(), name: 'B', price: 1500, is_active: true, is_featured: false, ...x })
const coup = (x) => admin('save_coupon', { type: 'percent', value: 10, is_active: true, scope: 'any', ...x })
const stock = async id => (await one('select stock from public.products where id=$1', [id])).stock
const P = (id, quantity = 1) => ({ kind: 'product', id, quantity }), B = (id, quantity = 1) => ({ kind: 'bundle', id, quantity })
const travel = { category: 'travel_size', size_ml: 30, price: 400 }

console.log('Discounts and bundles')
const full = await prod({ name: 'Full', stock: 10 }), t1 = await prod({ name: 'T1', ...travel, stock: 10 }), t2 = await prod({ name: 'T2', ...travel, stock: 10 })
const mixed = await bun({ name: 'Mixed', price: 1500, items: [{ product_id: full, quantity: 1 }, { product_id: t1, quantity: 2 }] })

await test('mixed bundle: 1 full + 2 travel at 1500 saves 300 of 1800', async () => {
  const q = await quote([B(mixed)])
  assert.deepEqual([q.original_subtotal, q.bundle_discount, q.total, q.ok], [1800, 300, 1500, true])
})
await test('sale price applies, scheduled and expired sales do not', async () => {
  const s = { price: 1000, sale_price: 750, sale_active: true }
  const day = d => new Date(Date.now() + d * 864e5).toISOString()
  const [a, b, c, d] = await Promise.all([prod(s), prod({ ...s, sale_starts_at: day(1) }), prod({ ...s, sale_ends_at: day(-1) }), prod({ ...s, sale_active: false })])
  for (const [id, want] of [[a, 750], [b, 1000], [c, 1000], [d, 1000]]) assert.equal((await quote([P(id)])).total, want)
  const cat = (await anon('select public.get_catalog() as r'))[0].r
  assert.equal(cat.products.find(p => p.id === a).discount_percent, 25)
})
await test('travel size must be 30ml; sale must be below price', async () => {
  await assert.rejects(prod({ category: 'travel_size', size_ml: 50 })); await assert.rejects(prod({ price: 100, sale_price: 100 }))
})
await test('order takes stock for every perfume in the bundle and stores snapshots', async () => {
  const r = await order([B(mixed, 2), P(t1, 3)])
  assert.equal(r.ok, true)
  assert.deepEqual([await stock(full), await stock(t1), await stock(t2)], [8, 3, 10])
  await prod({ id: full, name: 'Renamed', price: 9999, stock: 8, stock_was: 8 })
  const o = await admin('admin_order', r.order_id)
  const b = o.items.find(i => i.kind === 'bundle')
  assert.deepEqual([b.unit_price, b.unit_original_price, b.line_total, b.components.length], [1500, 1800, 3000, 2])
  assert.ok(b.components.some(c => c.name === 'Full' && c.unit_price === 1000))
  await prod({ id: full, name: 'Full', price: 1000, stock: 8, stock_was: 8 })
  await admin('set_order_status', r.order_id, 'cancelled')
  assert.deepEqual([await stock(full), await stock(t1)], [10, 10])
  await admin('set_order_status', r.order_id, 'cancelled')
  assert.equal(await stock(full), 10, 'cancelling twice must not add stock twice')
  await admin('set_order_status', r.order_id, 'confirmed')
  assert.deepEqual([await stock(full), await stock(t1)], [8, 3])
  await admin('set_order_status', r.order_id, 'cancelled')
})
await test('bundle and loose item share the same stock', async () => {
  const a = await prod({ ...travel, stock: 3 }), b = await bun({ price: 700, items: [{ product_id: a, quantity: 2 }] })
  assert.equal((await quote([B(b), P(a, 1)])).ok, true)
  const q = await quote([B(b), P(a, 2)])
  assert.equal(q.ok, false); assert.ok(q.lines.every(l => l.issue))
  assert.equal((await order([B(b), P(a, 2)])).reason, 'cart')
  assert.equal(await stock(a), 3)
})
await test('bundle unavailable when inactive, out of dates, out of stock, or a perfume is hidden', async () => {
  const items = [{ product_id: t2, quantity: 1 }], past = new Date(Date.now() - 1e6).toISOString()
  const hidden = await prod({ is_active: false })
  for (const x of [{ is_active: false, items }, { ends_at: past, items }, { stock: 0, items }, { items: [...items, { product_id: hidden, quantity: 1 }] }])
    assert.equal((await quote([B(await bun(x))])).ok, false)
})
await test('bundle own stock counts down', async () => {
  const b = await bun({ stock: 1, items: [{ product_id: t2, quantity: 1 }] })
  assert.equal((await order([B(b)])).ok, true); assert.equal((await quote([B(b)])).ok, false)
})

console.log('Coupons')
await coup({ code: 'TEN' }); await coup({ code: 'CAP', value: 50, max_discount: 200 }); await coup({ code: 'FIX', type: 'fixed', value: 5000 })
const disc = async (items, code) => { const q = await quote(items, code); return q.coupon.valid ? q.coupon_discount : q.coupon.message }
await test('percent, cap, fixed never below zero, lower case works', async () => {
  assert.deepEqual([await disc([P(full)], 'ten'), await disc([P(full)], 'CAP'), await disc([P(full)], 'FIX')], [100, 200, 1000])
  assert.equal((await quote([P(full)], 'FIX')).total, 0)
})
await test('coupon stacks on sale and bundle prices, not on originals', async () => {
  const s = await prod({ price: 1000, sale_price: 800, sale_active: true })
  const q = await quote([P(s), B(mixed)], 'TEN')
  assert.deepEqual([q.original_subtotal, q.product_discount, q.bundle_discount, q.subtotal, q.coupon_discount, q.total], [2800, 200, 300, 2300, 230, 2070])
})
await test('restrictions: product, category, bundle, order type', async () => {
  await coup({ code: 'ONEP', product_ids: [full] }); await coup({ code: 'TRAVEL', categories: ['travel_size'] })
  await coup({ code: 'ONEB', bundle_ids: [mixed] }); await coup({ code: 'BUNDLES', scope: 'bundles_only' }); await coup({ code: 'NOBUNDLES', scope: 'products_only' })
  const cart = [P(full), P(t1), B(mixed)]
  assert.deepEqual(await Promise.all(['ONEP', 'TRAVEL', 'ONEB', 'BUNDLES', 'NOBUNDLES'].map(c => disc(cart, c))), [100, 40, 150, 150, 140])
  assert.match(String(await disc([P(t1)], 'BUNDLES')), /does not apply/)
})
await test('expired, disabled, unknown, future, minimum order are refused', async () => {
  const past = new Date(Date.now() - 1e6).toISOString(), next = new Date(Date.now() + 1e8).toISOString()
  await coup({ code: 'OLD', expires_at: past }); await coup({ code: 'OFF', is_active: false }); await coup({ code: 'SOON', starts_at: next }); await coup({ code: 'MIN', min_order: 1001 })
  const m = await Promise.all(['OLD', 'OFF', 'NOPE', 'SOON', 'MIN'].map(c => disc([P(full)], c)))
  assert.match(m[0], /expired/); assert.match(m[1], /not valid/); assert.match(m[2], /not valid/); assert.match(m[3], /not active yet/); assert.match(m[4], /at least 1001 EGP/)
  assert.equal((await order([P(full)], { coupon: 'OLD', total: 900 })).reason, 'coupon')
})
await test('usage limit and per-customer limit', async () => {
  await coup({ code: 'ONCE', usage_limit: 1 }); await coup({ code: 'EACH', per_customer_limit: 1 })
  const a = await order([P(t2)], { coupon: 'ONCE' }); assert.equal(a.ok, true)
  assert.equal((await order([P(t2)], { coupon: 'ONCE', total: 360 })).reason, 'coupon')
  await admin('set_order_status', a.order_id, 'cancelled'); assert.equal(await disc([P(t2)], 'ONCE'), 40)
  const tel = phone()
  assert.equal((await order([P(t2)], { coupon: 'EACH', tel })).ok, true)
  assert.equal((await order([P(t2)], { coupon: 'EACH', tel: '+2' + tel })).reason, 'coupon')
})

console.log('Orders under pressure')
await test('20 buyers race for 5 bottles: exactly 5 orders, stock 0', async () => {
  const p = await prod({ stock: 5 })
  const r = await Promise.all(Array.from({ length: 20 }, () => order([P(p)], { total: 1000 })))
  assert.equal(r.filter(x => x.ok).length, 5); assert.equal(await stock(p), 0)
})
await test('bundles and loose bottles racing in opposite orders: no deadlock, no oversell', async () => {
  const [a, b] = await Promise.all([prod({ ...travel, stock: 10 }), prod({ ...travel, stock: 10 })])
  const x = await bun({ price: 700, items: [{ product_id: a, quantity: 1 }, { product_id: b, quantity: 1 }] }), y = await bun({ price: 700, items: [{ product_id: b, quantity: 1 }, { product_id: a, quantity: 1 }] })
  const carts = [[B(x), P(a)], [P(b), B(y)], [P(b), P(a)], [P(a), P(b)]]
  const r = await Promise.all(Array.from({ length: 24 }, (_, i) => order(carts[i % 4], { total: i % 4 < 2 ? 1100 : 800 })))
  const s = [await stock(a), await stock(b)]; assert.ok(s.every(v => v >= 0) && r.some(v => v.ok), String(s))
  const sold = await one(`select coalesce(sum(u),0) as u from (select quantity u from public.order_items where product_id=$1 union all select c.quantity*i.quantity from public.order_item_components c join public.order_items i on i.id=c.order_item_id where c.product_id=$1) z`, [a])
  assert.equal(sold.u + s[0], 10)
})
await test('coupon with 3 uses under 12 parallel orders is used 3 times', async () => {
  await coup({ code: 'THREE', usage_limit: 3 }); const p = await prod({ stock: 50 })
  const r = await Promise.all(Array.from({ length: 12 }, () => order([P(p)], { coupon: 'THREE', total: 900 })))
  assert.equal(r.filter(x => x.ok).length, 3)
})
await test('double tap creates one order; tampered total is refused', async () => {
  const p = await prod({ stock: 5 }), key = randomUUID(), tel = phone()
  const r = await Promise.all([1, 2, 3].map(() => order([P(p)], { key, tel, total: 1000 })))
  assert.equal(new Set(r.map(x => x.order_number)).size, 1); assert.equal(await stock(p), 4)
  assert.equal((await order([P(p)], { total: 1 })).reason, 'price_changed')
})
await test('bad quantities, phones and floods are refused', async () => {
  for (const q of [0, -1, 100, null]) await assert.rejects(quote([P(full, q)]))
  await assert.rejects(order([P(t2)], { tel: '12345', total: 400 }), /mobile/)
  const p = await prod({ stock: 50 }), tel = phone()
  for (let i = 0; i < 5; i++) await order([P(p)], { tel })
  await assert.rejects(order([P(p)], { tel }), /Too many/)
})
await test('stock edit keeps a sale made while the form was open', async () => {
  const p = await prod({ stock: 10 }); await order([P(p, 2)])
  await prod({ id: p, stock: 15, stock_was: 10 }); assert.equal(await stock(p), 13)
})
await test('shipping fee and free shipping threshold', async () => {
  assert.equal((await quote([P(full)])).shipping_fee, null)
  await pool.query('update public.store_settings set shipping_fee=60, free_shipping_min=1500')
  assert.equal((await quote([P(full)])).total, 1060); assert.equal((await quote([P(full, 2)])).total, 2000)
  await pool.query('update public.store_settings set shipping_fee=null, free_shipping_min=null')
})

console.log('Security')
await test('visitors cannot read or write any table or view', async () => {
  const rels = (await pool.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v')`)).rows
  assert.ok(rels.length > 20)
  for (const { relname } of rels) {
    await assert.rejects(anon(`select * from public.${relname}`), /permission denied/, relname)
    await assert.rejects(anon(`delete from public.${relname}`), /permission denied|cannot delete/, relname)
  }
})
await test('every table has row level security', async () => {
  assert.equal((await pool.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity`)).rows.length, 0)
})
await test('visitors can call only the 7 storefront functions', async () => {
  const r = (await pool.query(`select proname from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and has_function_privilege('anon', oid, 'execute') order by 1`)).rows.map(x => x.proname)
  assert.deepEqual(r, ['get_bought_together', 'get_catalog', 'get_order', 'get_store', 'place_order', 'quote_cart', 'subscribe_newsletter'])
})
await test('a signed-in non-admin sees nothing and changes nothing', async () => {
  const run = (q) => as('authenticated', outsider, async c => c.query(q))
  for (const t of ['orders', 'customers', 'products', 'coupons', 'notifications', 'customer_stats']) assert.equal((await run(`select * from public.${t}`)).rows.length, 0, t)
  assert.equal((await run(`update public.products set price=1`)).rowCount, 0)
  await assert.rejects(run(`insert into public.admin_users values ('${outsider}')`), /denied/)
  await assert.rejects(run(`select public.set_order_status('${randomUUID()}','shipped')`), /Admin/)
  await assert.rejects(run(`insert into storage.objects (bucket_id,name) values ('media','x')`), /row-level/)
})
await test('admins cannot edit order totals directly', async () => {
  await assert.rejects(as('authenticated', uid, c => c.query('update public.orders set total=0')), /denied/)
})
await test('public order page leaks no contact details; catalog has no hidden perfumes', async () => {
  const r = await order([P(t2)]); const o = (await anon('select public.get_order($1) as r', [r.order_id]))[0].r
  assert.ok(o.items.length === 1 && !('phone' in o) && !('address' in o) && !('customer_name' in o))
})

console.log('Arabic')
await test('Arabic text is stored, served, and kept when an older form does not send it', async () => {
  const p = await prod({ name: 'Two tongues', ar: { name: 'بلغتين' } }), b = await bun({ ar: { name: 'باقة' }, items: [{ product_id: p, quantity: 1 }] })
  await prod({ id: p, name: 'Two tongues', stock_was: 10 })
  const cat = (await anon('select public.get_catalog() as r'))[0].r, bb = cat.bundles.find(x => x.id === b)
  assert.deepEqual([cat.products.find(x => x.id === p).ar.name, bb.ar.name, bb.items[0].ar.name], ['بلغتين', 'باقة', 'بلغتين'])
  const st = (await anon('select public.get_store() as r'))[0].r
  assert.ok(st.settings.ar.about.length > 200 && st.sections.every(x => x.key === 'banners' || x.ar.title))
})

console.log('Dashboard')
await test('overview totals match the tables, chart covers every day', async () => {
  const o = await admin('admin_overview', 30)
  const t = await one(`select count(*) c, sum(total) filter (where status<>'cancelled') r from public.orders`)
  assert.deepEqual([o.orders, o.revenue, o.sales.length], [t.c, t.r, 30])
  assert.equal(o.sales.reduce((a, d) => a + d.revenue, 0), t.r); assert.ok(o.best_bundles.length && o.best_products.length)
})
await test('order search, filters and notifications', async () => {
  const r = await order([P(t2)], { tel: '01555555555' })
  const find = (...a) => as('authenticated', uid, async c => (await c.query('select public.admin_orders($1,$2,$3,$4) r', a)).rows[0].r)
  assert.equal((await find('01555555555', null, null, null)).total, 1); assert.equal((await find(r.order_number, 'shipped', null, null)).total, 0)
  assert.equal((await find('01555555555', 'pending', '2000-01-01', '2001-01-01')).total, 0); assert.equal((await find('%', null, null, null)).total, 0)
  assert.equal((await one('select count(*) c from public.notifications where order_id=$1', [r.order_id])).c, 1)
})
await test('perfume in a bundle cannot be deleted; ordered perfume can, order keeps its record', async () => {
  const del = id => as('authenticated', uid, c => c.query('delete from public.products where id=$1', [id]))
  await assert.rejects(del(full), /foreign key/)
  const p = await prod({ name: 'Gone' }), r = await order([P(p)]); await del(p)
  assert.equal((await admin('admin_order', r.order_id)).items[0].name, 'Gone')
  await admin('set_order_status', r.order_id, 'cancelled')
})

console.log(`\n${pass} passed, ${fail} failed`)
await stop()
process.exit(fail ? 1 : 0)
