// Local backend for front-end development: no Docker, no hosted project.
//
//   npm run backend:local      (then, in another terminal)   npm run dev:local
//
// It loads the REAL backend (supabase/migrations + supabase/seed.sql, the same SQL the hosted
// project runs) into PGlite, an in-process Postgres saved under .local-backend/, and serves the
// parts of the Supabase HTTP API that the front end uses, so @supabase/supabase-js talks to it
// exactly as it would to the hosted project:
//
//   /auth/v1        anonymous sign-in, email + password sign-up / log-in, refresh, log-out
//   /rest/v1/rpc    every public RPC (run as the caller, so grants and RLS apply)
//   /rest/v1/<t>    simple table reads and writes (select, filters, order, limit, insert, update)
//   /realtime/v1    postgres_changes INSERTs for tables in the supabase_realtime publication
//   /storage/v1     signed URLs for the private posters bucket (admins only, as on the hosted project)
//   /functions/v1   plan-crawl (the real handler, using its non-AI planner); extract-deal says it
//                   needs the hosted project (it calls the Anthropic API)
//
// It is a development stand-in, not a production server: tokens are signed with a local secret,
// and only the PostgREST features the front end uses are implemented. The hosted project is the
// real thing (docs/deploy.md).

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import type { Transaction } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { handleCrawlRequest } from '../supabase/functions/plan-crawl/handler.ts'
import type { CrawlBackend } from '../supabase/functions/plan-crawl/handler.ts'
import type { Listing } from '../supabase/functions/plan-crawl/crawl.ts'
import { HttpError } from '../supabase/functions/_shared/common.ts'

const ROOT = join(import.meta.dirname, '..')
const DATA = join(ROOT, '.local-backend')
const HOST = '127.0.0.1'
const PORT = Number(process.env.LOCAL_BACKEND_PORT ?? 54321)
const BASE_URL = `http://${HOST}:${PORT}`
/** Shared password for the local demo accounts below (local development only). */
const DEMO_PASSWORD = 'norbea-local-demo'
const DEMO_USERS = [
  { email: 'admin@demo.test', role: 'admin', staffOf: [] as string[] },
  // Staff of every demo venue, so whichever deals are on tonight, the demo code can be redeemed
  // (and the dashboard's venue picker shows).
  { email: 'staff@demo.test', role: 'venue_staff', staffOf: ['all-demo-venues'] },
  { email: 'student@demo.test', role: 'student', staffOf: [] as string[] },
]

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const log = (...args: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...args)

// ---------------------------------------------------------------------------
// Tokens (HS256 JWTs signed with a local secret)
// ---------------------------------------------------------------------------

mkdirSync(DATA, { recursive: true })
const secretFile = join(DATA, 'jwt-secret')
if (!existsSync(secretFile)) writeFileSync(secretFile, randomBytes(32).toString('hex'))
const SECRET = readFileSync(secretFile, 'utf8').trim()

const b64u = (input: Buffer | string) => Buffer.from(input).toString('base64url')

function signJwt(payload: Record<string, unknown>): string {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64u(JSON.stringify(payload))
  const sig = createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${sig}`
}

function verifyJwt(token: string | null | undefined): Record<string, unknown> | null {
  if (!token) return null
  const [head, body, sig] = token.split('.')
  if (!head || !body || !sig) return null
  const expected = createHmac('sha256', SECRET).update(`${head}.${body}`).digest()
  const given = Buffer.from(sig, 'base64url')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>
    if (typeof claims.exp === 'number' && claims.exp * 1000 < Date.now()) return null
    return claims
  } catch {
    return null
  }
}

const now = () => Math.floor(Date.now() / 1000)
const TEN_YEARS = 10 * 365 * 24 * 3600
const ANON_KEY = signJwt({ iss: 'norbea-local', role: 'anon', iat: now(), exp: now() + TEN_YEARS })
const SERVICE_KEY = signJwt({ iss: 'norbea-local', role: 'service_role', iat: now(), exp: now() + TEN_YEARS })

// ---------------------------------------------------------------------------
// Database: the real migrations + seed on PGlite, persisted in .local-backend/pgdata
// ---------------------------------------------------------------------------

async function openDatabase(): Promise<PGlite> {
  const dataDir = join(DATA, 'pgdata')
  const fresh = !existsSync(join(dataDir, 'PG_VERSION'))
  const db = await PGlite.create({ dataDir, extensions: { pg_trgm } })

  if (fresh) {
    log('creating the local database (shim + migrations)…')
    await db.exec(read('tests/helpers/supabase-shim.sql'))
    // Local-only auth bookkeeping the shim doesn't have: password hashes and refresh tokens.
    await db.exec(`
      alter table auth.users add column if not exists encrypted_password text;
      create table if not exists auth.refresh_tokens (
        token      text primary key,
        user_id    uuid not null references auth.users (id) on delete cascade,
        created_at timestamptz not null default now()
      );
      create schema if not exists local_backend;
      create table if not exists local_backend.migrations (name text primary key, applied_at timestamptz default now());
    `)
  }

  // Apply any migration not applied yet (new ones appear as the backend grows).
  const applied = new Set(
    (await db.query<{ name: string }>('select name from local_backend.migrations')).rows.map((r) => r.name),
  )
  const files = readdirSync(join(ROOT, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()
  for (const file of files) {
    if (applied.has(file)) continue
    try {
      await db.exec(read(`supabase/migrations/${file}`))
    } catch (error) {
      throw new Error(`migration ${file} failed: ${(error as Error).message}`)
    }
    await db.query('insert into local_backend.migrations (name) values ($1)', [file])
    log('applied migration', file)
  }

  // The seed is safe to re-run: it upserts fixed rows and refreshes dates so demo deals stay fresh.
  await db.exec(read('supabase/seed.sql'))
  await ensureDemoUsers(db)
  return db
}

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`
}

function checkPassword(password: string, stored: string | null): boolean {
  if (!stored) return false
  const [salt, hash] = stored.split(':')
  const given = scryptSync(password, salt, 32)
  const expected = Buffer.from(hash, 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function ensureDemoUsers(db: PGlite): Promise<void> {
  for (const demo of DEMO_USERS) {
    const existing = await db.query<{ id: string }>('select id from auth.users where email = $1', [demo.email])
    let id = existing.rows[0]?.id
    if (!id) {
      id = (
        await db.query<{ id: string }>(
          'insert into auth.users (email, encrypted_password) values ($1, $2) returning id',
          [demo.email, hashPassword(DEMO_PASSWORD)],
        )
      ).rows[0].id
    }
    await db.query(
      `update public.profiles set role = $2::public.user_role, confirmed_18_at = coalesce(confirmed_18_at, now())
        where id = $1`,
      [id, demo.role],
    )
    if (demo.staffOf.includes('all-demo-venues')) {
      await db.query(
        `insert into public.venue_staff (user_id, venue_id)
           select $1, id from public.venues where is_demo on conflict do nothing`,
        [id],
      )
    }
  }
}

const db = await openDatabase()

// ---------------------------------------------------------------------------
// Callers: who is making the request (from the Authorization bearer token)
// ---------------------------------------------------------------------------

type Caller =
  | { role: 'anon' }
  | { role: 'service_role' }
  | { role: 'authenticated'; userId: string; isAnonymous: boolean; email: string | null }

function callerFrom(req: IncomingMessage): Caller {
  const auth = req.headers.authorization ?? ''
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7) : (req.headers.apikey as string | undefined)
  return callerFromToken(token)
}

function callerFromToken(token: string | null | undefined): Caller {
  const claims = verifyJwt(token)
  if (claims?.role === 'service_role') return { role: 'service_role' }
  if (claims?.role === 'authenticated' && typeof claims.sub === 'string') {
    return {
      role: 'authenticated',
      userId: claims.sub,
      isAnonymous: Boolean(claims.is_anonymous),
      email: (claims.email as string | undefined) ?? null,
    }
  }
  return { role: 'anon' }
}

/** Runs `fn` in a transaction as the caller, the way PostgREST does (role + JWT claims). */
async function asCaller<T>(caller: Caller, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const claims =
      caller.role === 'authenticated'
        ? { sub: caller.userId, role: 'authenticated', is_anonymous: caller.isAnonymous, email: caller.email }
        : { role: caller.role }
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)])
    await tx.exec(`set local role ${caller.role}`)
    return fn(tx)
  })
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

class ApiError extends Error {
  status: number
  body: Record<string, unknown>
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.message ?? body.msg ?? body.error ?? 'error'))
    this.status = status
    this.body = body
  }
}

function cors(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', (req.headers.origin as string | undefined) ?? '*')
  res.setHeader('Vary', 'Origin')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
  res.setHeader(
    'Access-Control-Allow-Headers',
    (req.headers['access-control-request-headers'] as string | undefined) ??
      'authorization, apikey, content-type, x-client-info, prefer, accept, accept-profile, content-profile, range',
  )
  res.setHeader('Access-Control-Expose-Headers', 'content-range, x-supabase-api-version, retry-after')
  res.setHeader('Access-Control-Max-Age', '600')
}

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  if (status === 204 || body === undefined) {
    res.writeHead(status === 200 ? 204 : status, headers)
    res.end()
    return
  }
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers })
  res.end(text)
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const raw = (await readBody(req)).toString('utf8')
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new ApiError(400, { code: 'PGRST102', message: 'Empty or invalid json', details: null, hint: null })
  }
}

const IDENT = /^[a-z_][a-z0-9_]*$/
function ident(name: string): string {
  if (!IDENT.test(name)) throw new ApiError(400, { code: 'PGRST100', message: `bad identifier: ${name}`, details: null, hint: null })
  return `"${name}"`
}

/** Maps a Postgres error the way PostgREST does (status + { code, message, details, hint }). */
function postgresError(error: unknown, caller: Caller): ApiError {
  const e = error as { code?: string; message?: string; detail?: string; hint?: string }
  const code = e.code ?? 'XX000'
  let status = 500
  if (/^PT\d{3}$/.test(code)) status = Number(code.slice(2))
  else if (code === '42501') status = caller.role === 'anon' ? 401 : 403
  else if (code === '23505' || code === '23503') status = 409
  else if (code.startsWith('22') || code.startsWith('23') || code === 'P0001') status = 400
  else if (code === '42883' || code === '42P01') status = 404
  return new ApiError(status, { code, message: e.message ?? 'database error', details: e.detail ?? null, hint: e.hint ?? null })
}

function wantsObject(req: IncomingMessage): boolean {
  return String(req.headers.accept ?? '').includes('vnd.pgrst.object')
}

/** PostgREST's single-object mode: exactly one row or a 406. */
function shapeRows(req: IncomingMessage, rows: unknown[]): unknown {
  if (!wantsObject(req)) return rows
  if (rows.length !== 1) {
    throw new ApiError(406, {
      code: 'PGRST116',
      message: 'JSON object requested, multiple (or no) rows returned',
      details: `The result contains ${rows.length} rows`,
      hint: null,
    })
  }
  return rows[0]
}

// ---------------------------------------------------------------------------
// Auth (/auth/v1)
// ---------------------------------------------------------------------------

type UserRow = { id: string; email: string | null; is_anonymous: boolean; created_at: string }

function userJson(u: UserRow) {
  const provider = u.is_anonymous ? 'anonymous' : 'email'
  return {
    id: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email ?? '',
    phone: '',
    email_confirmed_at: u.email ? u.created_at : null,
    confirmed_at: u.created_at,
    is_anonymous: u.is_anonymous,
    app_metadata: { provider, providers: [provider] },
    user_metadata: {},
    identities: [],
    created_at: u.created_at,
    updated_at: u.created_at,
  }
}

async function getUser(id: string): Promise<UserRow | null> {
  const { rows } = await db.query<UserRow>(
    `select id, email, is_anonymous, to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as created_at
       from auth.users where id = $1`,
    [id],
  )
  return rows[0] ?? null
}

async function session(u: UserRow) {
  const expiresIn = 3600
  const accessToken = signJwt({
    iss: 'norbea-local',
    sub: u.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: u.email ?? '',
    is_anonymous: u.is_anonymous,
    iat: now(),
    exp: now() + expiresIn,
  })
  const refreshToken = randomBytes(24).toString('base64url')
  await db.query('insert into auth.refresh_tokens (token, user_id) values ($1, $2)', [refreshToken, u.id])
  return {
    access_token: accessToken,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: now() + expiresIn,
    refresh_token: refreshToken,
    user: userJson(u),
  }
}

const authError = (status: number, errorCode: string, msg: string) =>
  new ApiError(status, { code: status, error_code: errorCode, msg })

async function handleAuth(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const path = url.pathname.slice('/auth/v1'.length)

  if (path === '/signup' && req.method === 'POST') {
    const body = (await readJsonBody(req)) as { email?: string; password?: string }
    if (!body.email) {
      // Anonymous sign-in (supabase.auth.signInAnonymously).
      const { rows } = await db.query<{ id: string }>('insert into auth.users (is_anonymous) values (true) returning id')
      const user = (await getUser(rows[0].id))!
      log('auth: anonymous sign-in', user.id.slice(0, 8))
      return send(res, 200, await session(user))
    }
    const email = body.email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw authError(400, 'validation_failed', 'Unable to validate email address: invalid format')
    if (!body.password || body.password.length < 6) {
      throw authError(422, 'weak_password', 'Password should be at least 6 characters.')
    }
    const taken = await db.query('select 1 from auth.users where email = $1', [email])
    if (taken.rows.length) throw authError(422, 'user_already_exists', 'User already registered')
    const { rows } = await db.query<{ id: string }>(
      'insert into auth.users (email, encrypted_password) values ($1, $2) returning id',
      [email, hashPassword(body.password)],
    )
    const user = (await getUser(rows[0].id))!
    log('auth: sign-up', email)
    return send(res, 200, await session(user))
  }

  if (path === '/token' && req.method === 'POST') {
    const grant = url.searchParams.get('grant_type')
    const body = (await readJsonBody(req)) as { email?: string; password?: string; refresh_token?: string }
    if (grant === 'password') {
      const email = (body.email ?? '').trim().toLowerCase()
      const { rows } = await db.query<{ id: string; encrypted_password: string | null }>(
        'select id, encrypted_password from auth.users where email = $1',
        [email],
      )
      if (!rows[0] || !checkPassword(body.password ?? '', rows[0].encrypted_password)) {
        throw authError(400, 'invalid_credentials', 'Invalid login credentials')
      }
      log('auth: log-in', email)
      return send(res, 200, await session((await getUser(rows[0].id))!))
    }
    if (grant === 'refresh_token') {
      const { rows } = await db.query<{ user_id: string }>(
        'delete from auth.refresh_tokens where token = $1 returning user_id',
        [body.refresh_token ?? ''],
      )
      const user = rows[0] ? await getUser(rows[0].user_id) : null
      if (!user) throw authError(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found')
      return send(res, 200, await session(user))
    }
    throw authError(400, 'unsupported_grant_type', `Unsupported grant type: ${grant}`)
  }

  if (path === '/user' && req.method === 'GET') {
    const caller = callerFrom(req)
    if (caller.role !== 'authenticated') throw authError(401, 'no_authorization', 'This endpoint requires a valid Bearer token')
    const user = await getUser(caller.userId)
    if (!user) throw authError(403, 'user_not_found', 'User from sub claim in JWT does not exist')
    return send(res, 200, userJson(user))
  }

  if (path === '/logout' && req.method === 'POST') {
    const caller = callerFrom(req)
    if (caller.role === 'authenticated') {
      await db.query('delete from auth.refresh_tokens where user_id = $1', [caller.userId])
    }
    return send(res, 204, undefined)
  }

  if (path === '/settings') {
    return send(res, 200, { external: { email: true, anonymous_users: true }, disable_signup: false, mailer_autoconfirm: true })
  }

  throw authError(404, 'not_found', `auth endpoint not available locally: ${req.method} ${path}`)
}

// ---------------------------------------------------------------------------
// REST: RPCs (/rest/v1/rpc/<name>)
// ---------------------------------------------------------------------------

type FnMeta = {
  retset: boolean
  rettype: string
  typtype: string
  inArgs: Map<string, string>
}
const fnCache = new Map<string, FnMeta>()

async function functionMeta(name: string): Promise<FnMeta | null> {
  if (fnCache.has(name)) return fnCache.get(name)!
  const { rows } = await db.query<{
    proretset: boolean
    rettype: string
    typtype: string
    argnames: string[] | null
    argmodes: string[] | null
    argtypes: string[]
  }>(
    `select p.proretset, format_type(p.prorettype, null) as rettype, t.typtype::text as typtype,
            p.proargnames as argnames, p.proargmodes::text[] as argmodes,
            array(select format_type(oid, null) from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) as oid) as argtypes
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       join pg_type t on t.oid = p.prorettype
      where n.nspname = 'public' and p.proname = $1`,
    [name],
  )
  if (!rows[0]) return null
  const r = rows[0]
  const inArgs = new Map<string, string>()
  ;(r.argnames ?? []).forEach((argName, i) => {
    const mode = r.argmodes?.[i] ?? 'i'
    if (mode === 'i' || mode === 'b' || mode === 'v') inArgs.set(argName, r.argtypes[i])
  })
  const meta: FnMeta = { retset: r.proretset, rettype: r.rettype, typtype: r.typtype, inArgs }
  fnCache.set(name, meta)
  return meta
}

async function handleRpc(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  if (!IDENT.test(name)) throw new ApiError(404, { code: 'PGRST202', message: `Could not find the function public.${name}`, details: null, hint: null })
  const meta = await functionMeta(name)
  if (!meta) throw new ApiError(404, { code: 'PGRST202', message: `Could not find the function public.${name}`, details: null, hint: null })
  const args = (await readJsonBody(req)) as Record<string, unknown>
  const caller = callerFrom(req)

  const params: unknown[] = []
  const named: string[] = []
  for (const [key, value] of Object.entries(args)) {
    const type = meta.inArgs.get(key)
    if (!type) {
      throw new ApiError(404, {
        code: 'PGRST202',
        message: `Could not find the function public.${name}(${Object.keys(args).join(', ')}) in the schema cache`,
        details: null,
        hint: null,
      })
    }
    params.push(value === null || value === undefined ? null : typeof value === 'object' ? JSON.stringify(value) : String(value))
    named.push(`${ident(key)} => $${params.length}::${type}`)
  }
  const call = `public.${ident(name)}(${named.join(', ')})`
  const tableLike = meta.retset || meta.typtype === 'c'
  const sql = tableLike
    ? `select coalesce(json_agg(_r), '[]'::json)::text as body from ${call} _r`
    : `select to_json(${call})::text as body`

  let text: string | null
  try {
    text = await asCaller(caller, async (tx) => (await tx.query<{ body: string | null }>(sql, params)).rows[0]?.body ?? null)
  } catch (error) {
    throw postgresError(error, caller)
  }

  if (!tableLike) {
    if (meta.rettype === 'void') return send(res, 204, undefined)
    return send(res, 200, text ?? 'null')
  }
  const rows = JSON.parse(text ?? '[]') as unknown[]
  // A function returning one composite (e.g. approve_deal returns public.deals) answers with an object.
  if (!meta.retset) return send(res, 200, rows[0] ?? null)
  return send(res, 200, shapeRows(req, rows))
}

// ---------------------------------------------------------------------------
// REST: tables (/rest/v1/<table>)
// ---------------------------------------------------------------------------

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

function whereClause(url: URL, params: unknown[]): string {
  const parts: string[] = []
  for (const [key, raw] of url.searchParams) {
    if (RESERVED.has(key)) continue
    const column = ident(key)
    const dot = raw.indexOf('.')
    let op = dot === -1 ? raw : raw.slice(0, dot)
    let value = dot === -1 ? '' : raw.slice(dot + 1)
    let negate = false
    if (op === 'not') {
      negate = true
      const d = value.indexOf('.')
      op = value.slice(0, d)
      value = value.slice(d + 1)
    }
    let clause: string
    if (op === 'is') {
      const v = value.toLowerCase()
      if (!['null', 'true', 'false'].includes(v)) throw new ApiError(400, { code: 'PGRST100', message: `bad is value: ${value}`, details: null, hint: null })
      clause = `${column} is ${v}`
    } else if (op === 'in') {
      const items = value.replace(/^\(|\)$/g, '').split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
      params.push(items)
      clause = `${column}::text = any($${params.length}::text[])`
    } else {
      const sqlOp = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }[op]
      if (!sqlOp) throw new ApiError(400, { code: 'PGRST100', message: `operator not available locally: ${op}`, details: null, hint: null })
      params.push(op === 'like' || op === 'ilike' ? value.replace(/\*/g, '%') : value)
      clause = `${column} ${sqlOp} $${params.length}`
    }
    parts.push(negate ? `not (${clause})` : clause)
  }
  return parts.length ? `where ${parts.join(' and ')}` : ''
}

function selectList(url: URL): string {
  const select = url.searchParams.get('select') ?? '*'
  if (select.trim() === '*') return '*'
  if (select.includes('(')) {
    throw new ApiError(400, {
      code: 'PGRST100',
      message: 'Embedded resources are not available on the local backend; query the tables separately.',
      details: select,
      hint: null,
    })
  }
  return select
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .map(ident)
    .join(', ')
}

function orderClause(url: URL): string {
  const order = url.searchParams.get('order')
  if (!order) return ''
  const terms = order.split(',').map((term) => {
    const [col, ...mods] = term.split('.')
    const dir = mods.includes('desc') ? 'desc' : 'asc'
    const nulls = mods.includes('nullsfirst') ? ' nulls first' : mods.includes('nullslast') ? ' nulls last' : ''
    return `${ident(col)} ${dir}${nulls}`
  })
  return `order by ${terms.join(', ')}`
}

function limitClause(url: URL): string {
  const limit = url.searchParams.get('limit')
  const offset = url.searchParams.get('offset')
  return [limit && /^\d+$/.test(limit) ? `limit ${limit}` : '', offset && /^\d+$/.test(offset) ? `offset ${offset}` : '']
    .filter(Boolean)
    .join(' ')
}

async function handleTable(req: IncomingMessage, res: ServerResponse, url: URL, table: string): Promise<void> {
  const caller = callerFrom(req)
  const target = `public.${ident(table)}`
  const params: unknown[] = []
  const prefer = String(req.headers.prefer ?? '')
  const returnRows = prefer.includes('return=representation')
  let sql: string

  if (req.method === 'GET' || req.method === 'HEAD') {
    sql = `select coalesce(json_agg(_r), '[]'::json)::text as body from (
             select ${selectList(url)} from ${target} ${whereClause(url, params)} ${orderClause(url)} ${limitClause(url)}
           ) _r`
  } else if (req.method === 'POST') {
    const body = await readJsonBody(req)
    const rows = Array.isArray(body) ? body : [body]
    const columns = [...new Set(rows.flatMap((r) => Object.keys(r as object)))].map(ident).join(', ')
    params.push(JSON.stringify(rows))
    sql = `with _w as (
             insert into ${target} (${columns})
             select ${columns} from json_populate_recordset(null::${target}, $1::json)
             returning *
           ) select coalesce(json_agg(_w), '[]'::json)::text as body from _w`
  } else if (req.method === 'PATCH') {
    const body = (await readJsonBody(req)) as Record<string, unknown>
    const columns = Object.keys(body).map(ident).join(', ')
    params.push(JSON.stringify(body))
    sql = `with _w as (
             update ${target} set (${columns}) = (select ${columns} from json_populate_record(null::${target}, $1::json))
             ${whereClause(url, params)}
             returning *
           ) select coalesce(json_agg(_w), '[]'::json)::text as body from _w`
  } else if (req.method === 'DELETE') {
    sql = `with _w as (delete from ${target} ${whereClause(url, params)} returning *)
           select coalesce(json_agg(_w), '[]'::json)::text as body from _w`
  } else {
    throw new ApiError(405, { code: 'PGRST117', message: `Unsupported HTTP method: ${req.method}`, details: null, hint: null })
  }

  let text: string
  try {
    text = await asCaller(caller, async (tx) => (await tx.query<{ body: string }>(sql, params)).rows[0]?.body ?? '[]')
  } catch (error) {
    throw postgresError(error, caller)
  }
  const rows = JSON.parse(text) as unknown[]
  if (req.method !== 'GET' && !returnRows) return send(res, req.method === 'POST' ? 201 : 204, undefined)
  return send(res, req.method === 'POST' ? 201 : 200, shapeRows(req, rows))
}

// ---------------------------------------------------------------------------
// Storage (/storage/v1): signed URLs for private buckets, gated by storage RLS
// ---------------------------------------------------------------------------

const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

async function handleStorage(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const path = decodeURIComponent(url.pathname.slice('/storage/v1'.length))
  const sign = path.match(/^\/object\/sign\/([^/]+)\/(.+)$/)
  if (sign && req.method === 'POST') {
    const [, bucket, name] = sign
    const caller = callerFrom(req)
    const body = (await readJsonBody(req)) as { expiresIn?: number }
    // Same rule as the hosted project: you can sign a URL only for objects you may read.
    const visible = await asCaller(caller, async (tx) =>
      (await tx.query('select 1 from storage.objects where bucket_id = $1 and name = $2', [bucket, name])).rows.length > 0,
    ).catch(() => false)
    if (!visible || !existsSync(join(DATA, 'storage', bucket, name))) {
      throw new ApiError(400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
    }
    const token = signJwt({ url: `${bucket}/${name}`, exp: now() + (body.expiresIn ?? 3600) })
    return send(res, 200, { signedURL: `/object/sign/${bucket}/${name}?token=${token}` })
  }
  if (sign && req.method === 'GET') {
    const [, bucket, name] = sign
    const claims = verifyJwt(url.searchParams.get('token'))
    if (!claims || claims.url !== `${bucket}/${name}`) throw new ApiError(400, { statusCode: '400', error: 'InvalidJWT', message: 'invalid signature' })
    const file = join(DATA, 'storage', bucket, name)
    if (!existsSync(file)) throw new ApiError(404, { statusCode: '404', error: 'not_found', message: 'Object not found' })
    res.writeHead(200, { 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream' })
    res.end(readFileSync(file))
    return
  }
  throw new ApiError(404, { statusCode: '404', error: 'not_found', message: `storage endpoint not available locally: ${req.method} ${path}` })
}

// ---------------------------------------------------------------------------
// Edge functions (/functions/v1)
// ---------------------------------------------------------------------------

async function serviceJson<T>(sql: string, params: unknown[] = []): Promise<T> {
  return asCaller({ role: 'service_role' }, async (tx) => {
    const { rows } = await tx.query<{ body: string }>(sql, params)
    return JSON.parse(rows[0]?.body ?? 'null') as T
  })
}

/** plan-crawl's backend, on the local database with the service role (as index.ts does on Supabase). */
const crawlBackend: CrawlBackend = {
  async userIdForToken(token) {
    const caller = callerFromToken(token)
    return caller.role === 'authenticated' ? caller.userId : null
  },
  async isAdult(userId) {
    const row = await serviceJson<{ confirmed_18_at: string | null } | null>(
      'select row_to_json(p)::text as body from (select confirmed_18_at from public.profiles where id = $1) p',
      [userId],
    )
    return Boolean(row?.confirmed_18_at)
  },
  async getCity(id) {
    return serviceJson('select row_to_json(c)::text as body from (select id, name, timezone from public.cities where id = $1) c', [id])
  },
  async candidates(cityId, night) {
    return serviceJson<Listing[]>(
      `select coalesce(json_agg(c), '[]'::json)::text as body from public.crawl_candidates($1, $2::date) c`,
      [cityId, night],
    )
  },
  async claimRequest(userId) {
    try {
      return await serviceJson<string>('select to_json(public.claim_crawl_request($1))::text as body', [userId])
    } catch (error) {
      const e = error as { code?: string; message?: string; detail?: string }
      if (e.code === 'PT429') {
        throw new HttpError(429, `Too many requests: ${e.message}.`, { 'Retry-After': /^\d+$/.test(e.detail ?? '') ? e.detail! : '60' })
      }
      throw error
    }
  },
  async callModel() {
    throw new HttpError(503, 'AI planning is not set up on the local backend.')
  },
  async saveCrawl(row) {
    return serviceJson(
      `with _w as (
         insert into public.pub_crawls (created_by, city_id, night_date, title, summary, stops, safety_tips, preferences, generated_by, is_public)
         select created_by, city_id, night_date, title, summary, stops, safety_tips, preferences, generated_by, is_public
           from json_populate_record(null::public.pub_crawls, $1::json)
         returning *
       ) select row_to_json(_w)::text as body from _w`,
      [JSON.stringify(row)],
    )
  },
  async finishRequest(id, status, raw) {
    await asCaller({ role: 'service_role' }, (tx) =>
      tx.query('update public.crawl_requests set status = $2::public.extraction_status, raw_response = $3::jsonb where id = $1', [
        id,
        status,
        JSON.stringify(raw),
      ]),
    )
  },
}

async function handleFunction(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  if (name === 'plan-crawl') {
    const body = req.method === 'POST' ? await readBody(req) : undefined
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
    const request = new Request(`${BASE_URL}/functions/v1/plan-crawl`, { method: req.method, headers, body })
    const response = await handleCrawlRequest(request, crawlBackend, { model: 'local', apiKeyConfigured: false })
    const out: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      if (!key.toLowerCase().startsWith('access-control-')) out[key] = value
    })
    res.writeHead(response.status, out)
    res.end(Buffer.from(await response.arrayBuffer()))
    return
  }
  if (name === 'extract-deal') {
    return send(res, 503, {
      error: 'Reading posters needs the hosted project (it calls the Anthropic API). Not available on the local backend.',
    })
  }
  return send(res, 404, { error: `No function called ${name}` })
}

// ---------------------------------------------------------------------------
// Realtime (/realtime/v1/websocket): Phoenix protocol, postgres_changes INSERTs only
// ---------------------------------------------------------------------------

type Binding = { id: number; event: string; schema: string; table: string; filter?: string }
type Subscription = { socket: WebSocketConnection; topic: string; joinRef: string; bindings: Binding[]; caller: Caller }

const subscriptions = new Set<Subscription>()
let nextBindingId = 1

class WebSocketConnection {
  socket: Duplex
  buffer = Buffer.alloc(0)
  closed = false
  token: string | null
  onMessage: (text: string) => void = () => {}

  constructor(socket: Duplex, token: string | null) {
    this.socket = socket
    this.token = token
    socket.on('data', (chunk: Buffer) => this.receive(chunk))
    socket.on('close', () => this.cleanup())
    socket.on('error', () => this.cleanup())
  }

  receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk])
    while (this.buffer.length >= 2) {
      const opcode = this.buffer[0] & 0x0f
      const masked = (this.buffer[1] & 0x80) !== 0
      let length = this.buffer[1] & 0x7f
      let offset = 2
      if (length === 126) {
        if (this.buffer.length < 4) return
        length = this.buffer.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (this.buffer.length < 10) return
        length = Number(this.buffer.readBigUInt64BE(2))
        offset = 10
      }
      const maskEnd = offset + (masked ? 4 : 0)
      if (this.buffer.length < maskEnd + length) return
      const payload = Buffer.from(this.buffer.subarray(maskEnd, maskEnd + length))
      if (masked) {
        const mask = this.buffer.subarray(offset, offset + 4)
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]
      }
      this.buffer = this.buffer.subarray(maskEnd + length)
      if (opcode === 0x1) this.onMessage(payload.toString('utf8'))
      else if (opcode === 0x8) return this.close()
      else if (opcode === 0x9) this.frame(0xa, payload)
    }
  }

  frame(opcode: number, payload: Buffer): void {
    if (this.closed) return
    const len = payload.length
    const header = len < 126 ? Buffer.alloc(2) : len < 65536 ? Buffer.alloc(4) : Buffer.alloc(10)
    header[0] = 0x80 | opcode
    if (len < 126) header[1] = len
    else if (len < 65536) {
      header[1] = 126
      header.writeUInt16BE(len, 2)
    } else {
      header[1] = 127
      header.writeBigUInt64BE(BigInt(len), 2)
    }
    this.socket.write(Buffer.concat([header, payload]))
  }

  send(message: unknown[]): void {
    this.frame(0x1, Buffer.from(JSON.stringify(message), 'utf8'))
  }

  close(): void {
    if (!this.closed) this.frame(0x8, Buffer.alloc(0))
    this.socket.end()
    this.cleanup()
  }

  cleanup(): void {
    this.closed = true
    for (const sub of subscriptions) if (sub.socket === this) subscriptions.delete(sub)
  }
}

function handleRealtimeUpgrade(req: IncomingMessage, socket: Duplex): void {
  const url = new URL(req.url ?? '/', BASE_URL)
  if (url.pathname !== '/realtime/v1/websocket') return void socket.destroy()
  const key = req.headers['sec-websocket-key']
  if (typeof key !== 'string') return void socket.destroy()
  const accept = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')
  socket.write(
    ['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'),
  )
  const conn = new WebSocketConnection(socket, url.searchParams.get('apikey'))
  conn.onMessage = (text) => {
    let message: [string | null, string | null, string, string, Record<string, unknown>]
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    const [joinRef, ref, topic, event, payload] = message
    const reply = (response: Record<string, unknown> = {}) =>
      conn.send([joinRef, ref, topic, 'phx_reply', { status: 'ok', response }])

    if (topic === 'phoenix' && event === 'heartbeat') return reply()
    if (event === 'phx_join') {
      const config = (payload?.config ?? {}) as { postgres_changes?: Omit<Binding, 'id'>[] }
      const token = (payload?.access_token as string | undefined) ?? conn.token
      const bindings = (config.postgres_changes ?? []).map((b) => ({ ...b, id: nextBindingId++ }))
      for (const sub of subscriptions) if (sub.socket === conn && sub.topic === topic) subscriptions.delete(sub)
      subscriptions.add({ socket: conn, topic, joinRef: joinRef ?? '', bindings, caller: callerFromToken(token) })
      return reply({ postgres_changes: bindings })
    }
    if (event === 'access_token') {
      for (const sub of subscriptions) {
        if (sub.socket === conn && sub.topic === topic) sub.caller = callerFromToken(payload?.access_token as string)
      }
      return
    }
    if (event === 'phx_leave') {
      for (const sub of subscriptions) if (sub.socket === conn && sub.topic === topic) subscriptions.delete(sub)
      return reply()
    }
    return reply()
  }
}

/** Newest row we have already streamed, per published table. */
const watermarks = new Map<string, string>()

async function publishedTables(): Promise<string[]> {
  const { rows } = await db.query<{ tablename: string }>(
    "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'",
  )
  return rows.map((r) => r.tablename)
}

async function initWatermarks(): Promise<void> {
  for (const table of await publishedTables()) {
    const { rows } = await db.query<{ max: string | null }>(`select max(created_at)::text as max from public.${ident(table)}`)
    watermarks.set(table, rows[0]?.max ?? '-infinity')
  }
}

function matchesFilter(row: Record<string, unknown>, filter?: string): boolean {
  if (!filter) return true
  const m = filter.match(/^([a-z_][a-z0-9_]*)=eq\.(.+)$/)
  return m ? String(row[m[1]]) === m[2] : true
}

/** After a write: stream any new rows in published tables to subscribers allowed to read them (RLS). */
async function flushRealtime(): Promise<void> {
  if (subscriptions.size === 0) {
    await initWatermarks()
    return
  }
  for (const table of await publishedTables()) {
    const since = watermarks.get(table) ?? '-infinity'
    const { rows } = await db.query<{ body: string; created: string }>(
      `select row_to_json(t)::text as body, t.created_at::text as created
         from public.${ident(table)} t where t.created_at > $1::timestamptz order by t.created_at`,
      [since],
    )
    if (!rows.length) continue
    watermarks.set(table, rows[rows.length - 1].created)
    const columns = (
      await db.query<{ name: string; type: string }>(
        `select column_name as name, udt_name as type from information_schema.columns
          where table_schema = 'public' and table_name = $1 order by ordinal_position`,
        [table],
      )
    ).rows
    for (const { body } of rows) {
      const record = JSON.parse(body) as Record<string, unknown>
      for (const sub of subscriptions) {
        const ids = sub.bindings
          .filter((b) => b.table === table && (b.event === 'INSERT' || b.event === '*') && matchesFilter(record, b.filter))
          .map((b) => b.id)
        if (!ids.length) continue
        // RLS decides who receives the event, as on the hosted project.
        const visible = await asCaller(sub.caller, async (tx) =>
          (await tx.query(`select 1 from public.${ident(table)} where id = $1`, [record.id])).rows.length > 0,
        ).catch(() => false)
        if (!visible) continue
        sub.socket.send([
          sub.joinRef,
          null,
          sub.topic,
          'postgres_changes',
          {
            ids,
            data: { schema: 'public', table, commit_timestamp: record.created_at, type: 'INSERT', columns, record, errors: null },
          },
        ])
        log(`realtime: ${table} insert → ${sub.topic}`)
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Server
// ---------------------------------------------------------------------------

const server = createServer(async (req, res) => {
  cors(req, res)
  if (req.method === 'OPTIONS') return send(res, 204, undefined)
  const url = new URL(req.url ?? '/', BASE_URL)
  const path = url.pathname
  try {
    if (path.startsWith('/auth/v1/')) await handleAuth(req, res, url)
    else if (path.startsWith('/rest/v1/rpc/')) await handleRpc(req, res, path.slice('/rest/v1/rpc/'.length))
    else if (path.startsWith('/rest/v1/')) await handleTable(req, res, url, path.slice('/rest/v1/'.length))
    else if (path.startsWith('/storage/v1/')) await handleStorage(req, res, url)
    else if (path.startsWith('/functions/v1/')) await handleFunction(req, res, path.slice('/functions/v1/'.length))
    else if (path === '/') send(res, 200, { name: 'NorBea local backend', url: BASE_URL })
    else send(res, 404, { message: 'not found' })
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status >= 500 || process.env.LOCAL_BACKEND_VERBOSE) log('error', req.method, path, error.status, error.message)
      send(res, error.status, error.body)
    } else {
      log('error', req.method, path, error)
      send(res, 500, { message: (error as Error).message ?? 'internal error' })
    }
  }
  if (req.method !== 'GET') await flushRealtime().catch((error) => log('realtime error', error))
})

server.on('upgrade', handleRealtimeUpgrade)

await initWatermarks()
server.listen(PORT, HOST, () => {
  // Front-end settings for `npm run dev:local` (vite --mode localbackend). Git-ignored (.env*).
  writeFileSync(
    join(ROOT, '.env.localbackend.local'),
    [
      '# Written by scripts/local-backend.ts for `npm run dev:local`. Local development only.',
      `VITE_SUPABASE_URL=${BASE_URL}`,
      `VITE_SUPABASE_ANON_KEY=${ANON_KEY}`,
      'VITE_USE_MOCKS=false',
      '',
    ].join('\n'),
  )
  writeFileSync(join(DATA, 'service-role-key'), SERVICE_KEY)
  console.log(`
NorBea local backend: ${BASE_URL}
  Real migrations + seed on PGlite (data in .local-backend/). Front end: npm run dev:local
  Demo log-ins (local only), password ${DEMO_PASSWORD}:
    ${DEMO_USERS.map((u) => `${u.email} (${u.role})`).join('\n    ')}
`)
})
