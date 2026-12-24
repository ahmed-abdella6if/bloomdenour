// LOCAL TESTING ONLY. Speaks just enough of the Supabase API (REST, auth, storage, realtime)
// to run the whole site against the real migrations on a throwaway Postgres.
// Everything in it is deleted when it stops. Add --demo for sample data.
import http from 'node:http'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'
import pg from 'pg'
import { startDb } from './pg.mjs'

const PORT = 54321, SECRET = randomBytes(32), ADMIN = { email: 'admin@bloom.test', password: 'local-test-only' }
const { pool, as, stop } = await startDb(54330)
const uid = (await pool.query('insert into auth.users (email,password) values ($1,$2) returning id', [ADMIN.email, ADMIN.password])).rows[0].id
await pool.query('insert into public.admin_users values ($1)', [uid])
await pool.query(`create function private.test_notify() returns trigger language plpgsql as $$ begin perform pg_notify('rt', json_build_object('table', tg_table_name, 'type', tg_op, 'record', row_to_json(new))::text); return new; end $$;
  create trigger rt after insert or update on public.notifications for each row execute function private.test_notify();
  create trigger rt after insert or update on public.orders for each row execute function private.test_notify();`)

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url')
const sign = (p) => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(p); return h + '.' + createHmac('sha256', SECRET).update(h).digest('base64url') }
const claims = (t) => { try { const [h, p, s] = t.split('.'); return createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url') === s ? JSON.parse(Buffer.from(p, 'base64url')) : null } catch { return null } }
const files = new Map()
const id = (s) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('bad name ' + s); return `"${s}"` }
const enc = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)

function where(q, args) {
  const out = []
  for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) continue
    const i = v.indexOf('.'), op = v.slice(0, i), x = v.slice(i + 1)
    if (op === 'eq') { args.push(x); out.push(`${id(k)}::text = $${args.length}`) }
    else if (op === 'is' && x === 'null') out.push(`${id(k)} is null`)
    else if (op === 'in') { args.push(x.slice(1, -1).split(',').map((s) => s.replace(/"/g, ''))); out.push(`${id(k)}::text = any($${args.length})`) }
    else throw new Error('unsupported filter ' + k + '=' + v)
  }
  return out.length ? ' where ' + out.join(' and ') : ''
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const send = (code, body, h = {}) => { res.writeHead(code, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, x-client-info, prefer, content-profile, accept-profile, cache-control, x-upsert, x-supabase-api-version, x-retry-count', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json', ...h }); res.end(body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body)) }
  if (req.method === 'OPTIONS') return send(204)
  const chunks = []; for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks), json = () => JSON.parse(raw.toString() || '{}')
  const c = claims((req.headers.authorization ?? '').replace('Bearer ', '')), role = c ? 'authenticated' : 'anon'
  try {
    const p = url.pathname
    if (p === '/auth/v1/token') {
      const b = json(), ok = url.searchParams.get('grant_type') === 'password' ? (await pool.query('select id,email from auth.users where email=$1 and password=$2', [b.email, b.password])).rows[0] : b.refresh_token === 'r-' + uid && { id: uid, email: ADMIN.email }
      if (!ok) return send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      const exp = Math.floor(Date.now() / 1000) + 3600
      return send(200, { access_token: sign({ sub: ok.id, role: 'authenticated', email: ok.email, exp, aud: 'authenticated' }), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r-' + ok.id, user: { id: ok.id, email: ok.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } })
    }
    if (p === '/auth/v1/logout') return send(204)
    if (p === '/auth/v1/user') return c ? send(200, { id: c.sub, email: c.email }) : send(401, {})
    if (p.startsWith('/storage/v1/object/public/')) { const f = files.get(p.slice(26)); return f ? send(200, f.body, { 'content-type': f.type }) : send(404, {}) }
    if (p.startsWith('/storage/v1/object/')) {
      const key = decodeURIComponent(p.slice(19)), [bucket, ...rest] = key.split('/')
      await as(role, c?.sub, (db) => db.query('insert into storage.objects (bucket_id,name) values ($1,$2)', [bucket, rest.join('/')]))
      let body = raw, type = req.headers['content-type']
      const m = /boundary=(.+)$/.exec(type ?? '')
      if (m) { const fd = await new Response(raw, { headers: { 'content-type': type } }).formData(); for (const v of fd.values()) if (typeof v !== 'string') { body = Buffer.from(await v.arrayBuffer()); type = v.type } }
      files.set(key, { body, type }); return send(200, { Key: key, Id: randomUUID(), path: rest.join('/') })
    }
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.slice(13), b = json()
      const meta = (await pool.query(`select proargnames n, proargtypes::regtype[]::text[] t from pg_proc where proname=$1 and pronamespace='public'::regnamespace`, [fn])).rows[0]
      if (!meta) return send(404, { code: 'PGRST202', message: 'No function ' + fn })
      const keys = Object.keys(b)
      const r = await as(role, c?.sub, (db) => db.query(`select to_json(public.${id(fn)}(${keys.map((k, i) => `${id(k)} => $${i + 1}::${meta.t[meta.n.indexOf(k)]}`)})) as r`, keys.map((k) => enc(b[k]))))
      return send(200, r.rows[0].r ?? null)
    }
    if (p.startsWith('/rest/v1/')) {
      const t = 'public.' + id(p.slice(9)), q = url.searchParams, args = []
      if (req.method === 'HEAD') { const r = await as(role, c?.sub, (db) => db.query(`select count(*) c from ${t}${where(q, args)}`, args)); return send(200, undefined, { 'content-range': '*/' + r.rows[0].c }) }
      if (req.method === 'GET') {
        const cols = (q.get('select') ?? '*').split(',').map((x) => (x === '*' ? '*' : id(x))).join(), w = where(q, args)
        const o = q.get('order') ? ' order by ' + q.get('order').split(',').map((x) => { const [k, d] = x.split('.'); return id(k) + (d === 'desc' ? ' desc' : '') }).join() : ''
        const r = await as(role, c?.sub, (db) => db.query(`select coalesce(json_agg(x),'[]') r from (select ${cols} from ${t}${w}${o}${q.get('limit') ? ' limit ' + Number(q.get('limit')) : ''}) x`, args)); return send(200, r.rows[0].r)
      }
      if (req.method === 'POST') { for (const row of [json()].flat()) { const k = Object.keys(row); await as(role, c?.sub, (db) => db.query(`insert into ${t} (${k.map(id)}) values (${k.map((_, i) => '$' + (i + 1))})`, k.map((x) => enc(row[x])))) } return send(201) }
      if (req.method === 'PATCH') { const row = json(), k = Object.keys(row); args.push(...k.map((x) => enc(row[x]))); const set = k.map((x, i) => `${id(x)}=$${i + 1}`), w = where(q, args); await as(role, c?.sub, (db) => db.query(`update ${t} set ${set}${w}`, args)); return send(204) }
      if (req.method === 'DELETE') { const w = where(q, args); await as(role, c?.sub, (db) => db.query(`delete from ${t}${w}`, args)); return send(204) }
    }
    send(404, { message: 'not found' })
  } catch (e) { if (!e.code) console.error(e); send(e.code === '42501' ? 403 : 400, { code: e.code ?? 'XX', message: e.message, details: e.detail ?? null }) }
})

// Realtime: Phoenix channel protocol, delivering only to verified admins like RLS would
const wss = new WebSocketServer({ server }), joined = new Set()
wss.on('connection', (ws) => {
  ws.on('message', async (m) => {
    const x = JSON.parse(m), arr = Array.isArray(x), [jr, ref, topic, event, payload] = arr ? x : [x.join_ref, x.ref, x.topic, x.event, x.payload]
    const out = (ev, pl, r = null) => ws.send(JSON.stringify(arr ? [jr, r, topic, ev, pl] : { topic, event: ev, payload: pl, ref: r, join_ref: jr }))
    if (event === 'phx_join') {
      const want = payload.config?.postgres_changes ?? [], u = claims(payload.access_token ?? '')
      const ok = u && (await pool.query('select 1 from public.admin_users where user_id=$1', [u.sub])).rows.length > 0
      const subs = want.map((s, i) => ({ id: i + 1, ...s }))
      out('phx_reply', { status: 'ok', response: { postgres_changes: subs } }, ref); out('system', { status: 'ok', channel: topic, extension: 'postgres_changes', message: 'Subscribed to PostgreSQL' })
      if (ok) { const j = { ws, out, subs }; joined.add(j); ws.on('close', () => joined.delete(j)) }
    } else out('phx_reply', { status: 'ok', response: {} }, ref)
  })
})
const listener = new pg.Client({ host: '127.0.0.1', port: 54330, user: 'postgres', password: 'postgres', database: 'postgres' })
listener.on('error', () => {}); await listener.connect(); await listener.query('listen rt')
listener.on('notification', ({ payload }) => {
  const d = JSON.parse(payload)
  for (const { out, subs } of joined) { const ids = subs.filter((s) => s.table === d.table && (s.event === '*' || s.event === d.type)).map((s) => s.id); if (ids.length) out('postgres_changes', { ids, data: { schema: 'public', table: d.table, type: d.type, record: d.record, old_record: {}, columns: Object.keys(d.record).map((name) => ({ name, type: 'text' })), commit_timestamp: new Date().toISOString(), errors: null } }) }
})

if (process.argv.includes('--demo')) {
  const call = (fn, x) => as('authenticated', uid, async (db) => (await db.query(`select public.${fn}($1) r`, [JSON.stringify(x)])).rows[0].r)
  const base = { is_active: true, sale_active: false, is_featured: false, is_new: false, is_best_seller: false, images: [], description: 'Sample text for local testing only.' }
  const ids = {}
  for (const [k, x] of Object.entries({
    a: { name: 'Sample One', category: 'full_size', price: 1200, stock: 12, is_featured: true }, b: { name: 'Sample Two', category: 'full_size', price: 1100, sale_price: 880, sale_active: true, stock: 3, is_featured: true, is_new: true },
    c: { name: 'Sample Three', category: 'full_size', price: 1350, stock: 0 }, d: { name: 'Sample One', slug: 'sample-one-travel', category: 'travel_size', size_ml: 30, price: 400, stock: 20, is_featured: true },
    e: { name: 'Sample Two', slug: 'sample-two-travel', category: 'travel_size', size_ml: 30, price: 380, stock: 8, is_new: true, is_featured: true }, f: { name: 'عينة ثلاثة', slug: 'sample-three-travel', category: 'travel_size', size_ml: 30, price: 420, sale_price: 350, sale_active: true, stock: 15, is_best_seller: true } }))
    ids[k] = await call('save_product', { ...base, slug: x.name.toLowerCase().replace(/ /g, '-'), ...x })
  const bb = { is_active: true, is_featured: true, description: 'Sample bundle for local testing only.' }
  await call('save_bundle', { ...bb, name: 'Sample Duo', slug: 'sample-duo', price: 1500, items: [{ product_id: ids.a, quantity: 1 }, { product_id: ids.d, quantity: 2 }] })
  await call('save_bundle', { ...bb, name: 'Sample Travel Trio', slug: 'sample-travel-trio', price: 900, items: [{ product_id: ids.d, quantity: 1 }, { product_id: ids.e, quantity: 1 }, { product_id: ids.f, quantity: 1 }] })
}
server.listen(PORT, '127.0.0.1', () => console.log(`Local test backend on http://127.0.0.1:${PORT}\nDashboard login: ${ADMIN.email} / ${ADMIN.password}`))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { server.close(); await listener.end(); await stop(); process.exit(0) })
