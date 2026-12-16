// Test helpers for database access-control tests.
//
// All data here is fake. Each test file makes its own users and
// organizations with random ids, so tests never depend on each other.
//
// Two ways to run:
//   * Against a real local Supabase (`npx supabase start`):
//       TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54322/postgres npm run test:db
//   * Against a plain Postgres server (no Docker): `npm run test:db:stubs`
//     first builds a fresh database from tests/db/supabase-stubs.sql plus the
//     migrations (tests/db/build-stub-db.ts), then runs the same tests.

import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

const ROOT = join(import.meta.dirname, '..', '..');
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:54322/postgres';

let pool: pg.Pool | undefined;

export async function db(): Promise<pg.Pool> {
  if (pool) return pool;
  pool = new pg.Pool({ connectionString: DATABASE_URL, max: 4 });
  return pool;
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
}

// Rebuild the test database from scratch on a plain Postgres server. Only
// one test process should do this, so `npm run test:db` runs it once first.
export async function buildStubDatabase(): Promise<void> {
  const url = new URL(DATABASE_URL);
  const dbName = url.pathname.slice(1);
  const adminUrl = new URL(DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`drop database if exists ${pg.escapeIdentifier(dbName)} with (force)`);
  await admin.query(`create database ${pg.escapeIdentifier(dbName)}`);
  await admin.end();

  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  await client.query(readFileSync(join(ROOT, 'tests/db/supabase-stubs.sql'), 'utf8'));
  const dir = join(ROOT, 'supabase/migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    await client.query(readFileSync(join(dir, file), 'utf8'));
  }
  await client.end();
}

// ---------------------------------------------------------------------------
// Fake people and organizations, created directly (bypassing access rules).
// ---------------------------------------------------------------------------

export type Role = 'org_admin' | 'clinician' | 'team_physician' | 'team_staff' | 'athlete' | 'guardian';

export interface FakeUser {
  id: string;
  email: string;
}

export async function makeUser(label: string): Promise<FakeUser> {
  const p = await db();
  const email = `${label}-${randomUUID().slice(0, 8)}@example.test`;
  const { rows } = await p.query<{ id: string }>(
    'insert into auth.users (id, email) values ($1, $2) returning id',
    [randomUUID(), email],
  );
  return { id: rows[0].id, email };
}

export async function makeOrg(
  name: string,
  opts: { kind?: 'organization' | 'individual' | 'solo'; clinicianSeats?: number; physicianSeats?: number } = {},
): Promise<string> {
  const p = await db();
  const { rows } = await p.query<{ id: string }>(
    `insert into public.organizations (name, kind, state_code, clinician_seats, physician_seats)
     values ($1, $2, 'OH', $3, $4) returning id`,
    [`${name} (fake)`, opts.kind ?? 'organization', opts.clinicianSeats ?? 5, opts.physicianSeats ?? 1],
  );
  return rows[0].id;
}

export async function addMember(orgId: string, userId: string, role: Role): Promise<string> {
  const p = await db();
  const { rows } = await p.query<{ id: string }>(
    'insert into public.memberships (org_id, user_id, role) values ($1, $2, $3) returning id',
    [orgId, userId, role],
  );
  return rows[0].id;
}

// ---------------------------------------------------------------------------
// Acting as a signed-in person
// ---------------------------------------------------------------------------

export interface Session {
  user: FakeUser | null; // null = not signed in (anon)
  orgId?: string | null;
  aal?: 'aal1' | 'aal2';
  sessionId?: string;
}

export function session(user: FakeUser, orgId: string | null, aal: 'aal1' | 'aal2' = 'aal2'): Session {
  return { user, orgId, aal, sessionId: randomUUID() };
}

function claimsFor(s: Session): Record<string, unknown> {
  if (!s.user) return { role: 'anon' };
  const claims: Record<string, unknown> = {
    sub: s.user.id,
    email: s.user.email,
    role: 'authenticated',
    aal: s.aal ?? 'aal2',
    session_id: s.sessionId ?? randomUUID(),
  };
  if (s.orgId) claims.org_id = s.orgId;
  return claims;
}

// Run one query the way the app's API would: as the "authenticated" (or
// "anon") database role, with the session's token claims. Committed on
// success, rolled back on error.
export async function asUser<R extends pg.QueryResultRow = any>(
  s: Session,
  sql: string,
  params: unknown[] = [],
): Promise<pg.QueryResult<R>> {
  const p = await db();
  const client = await p.connect();
  try {
    await client.query('begin');
    await client.query(`set local role ${s.user ? 'authenticated' : 'anon'}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claimsFor(s))]);
    const result = await client.query<R>(sql, params);
    await client.query('commit');
    return result;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Run the sign-in token hook as Supabase Auth would, and return the claims.
export async function runTokenHook(user: FakeUser, sessionId: string, aal: 'aal1' | 'aal2' = 'aal2') {
  const p = await db();
  const client = await p.connect();
  try {
    await client.query('begin');
    await client.query('savepoint hook_role');
    try {
      await client.query('set local role supabase_auth_admin');
    } catch {
      // Some setups don't let the test login switch to Supabase Auth's role;
      // the hook's logic is still tested, just not its permission grant.
      await client.query('rollback to savepoint hook_role');
    }
    const event = {
      user_id: user.id,
      claims: { sub: user.id, email: user.email, role: 'authenticated', aal, session_id: sessionId },
      authentication_method: 'password',
    };
    const { rows } = await client.query<{ out: { claims: Record<string, unknown> } }>(
      'select app.custom_access_token_hook($1::jsonb) as out',
      [JSON.stringify(event)],
    );
    await client.query('commit');
    return rows[0].out.claims;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Expect a database call to be refused (permission error, policy violation or
// a raised exception).
export async function expectRefused(fn: () => Promise<unknown>, message?: RegExp): Promise<void> {
  try {
    await fn();
  } catch (err) {
    if (message && !message.test(String((err as Error).message))) {
      throw new Error(`Refused, but with an unexpected message: ${(err as Error).message}`);
    }
    return;
  }
  throw new Error('Expected the database to refuse this, but it was allowed');
}
