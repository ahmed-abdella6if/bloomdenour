// Starts a throwaway Postgres 17 with the parts of Supabase the migrations rely on, then applies them.
import EmbeddedPostgres from 'embedded-postgres'
import { readFileSync, readdirSync, rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

pg.types.setTypeParser(1700, Number) // numeric
pg.types.setTypeParser(20, Number)

const BOOT = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
grant usage on schema auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims', true)::json ->> 'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, anon;
create publication supabase_realtime;
-- same permissive defaults Supabase has traditionally used, to prove the migrations close them
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

export async function startDb(port) {
  const dir = mkdtempSync(join(tmpdir(), 'bloom-pg-'))
  const server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog() {}, onError() {} })
  await server.initialise(); await server.start()
  const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'postgres', database: 'postgres', max: 30 })
  pool.on('error', () => {})
  await pool.query(BOOT)
  const mig = new URL('../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(mig).sort()) {
    try { await pool.query('begin;' + readFileSync(new URL(f, mig), 'utf8') + ';commit;') }
    catch (e) { console.error('Migration failed:', f, e.message, e.where ?? '', 'at', e.position); await pool.end(); await server.stop(); process.exit(1) }
  }
  const stop = async () => { await pool.end(); await server.stop(); try { rmSync(dir, { recursive: true, force: true }) } catch {} }
  /** Run fn as a database role, optionally as a signed-in user, the way the Supabase API does. */
  const as = async (role, sub, fn) => {
    const c = await pool.connect()
    try {
      await c.query('begin')
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role } : { role })])
      await c.query(`set local role ${role}`)
      const r = await fn(c)
      await c.query('commit')
      return r
    } catch (e) { await c.query('rollback'); throw e } finally { c.release() }
  }
  return { pool, as, stop }
}
