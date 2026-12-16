// Guards that keep later changes honest: every table the app can reach has
// row-level security turned on, and no table is open to signed-out visitors.

import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { closeDb, db } from './helpers.ts';

after(closeDb);

test('row-level security is on for every table in the public and app schemas', async () => {
  const p = await db();
  const { rows } = await p.query(`
    select n.nspname || '.' || c.relname as t
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'app') and not c.relrowsecurity`);
  assert.deepEqual(rows.map((r) => r.t), [], 'tables without row-level security');
});

test('signed-out visitors have no access to any table', async () => {
  const p = await db();
  const { rows } = await p.query(`
    select table_schema || '.' || table_name as t, privilege_type
    from information_schema.role_table_grants
    where grantee = 'anon' and table_schema in ('public', 'app')`);
  assert.deepEqual(rows, []);
});

test('signed-out visitors cannot call any app function', async () => {
  const p = await db();
  const { rows } = await p.query(`
    select p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public') and has_function_privilege('anon', p.oid, 'execute')`);
  assert.deepEqual(rows.map((r) => r.proname), []);
});
