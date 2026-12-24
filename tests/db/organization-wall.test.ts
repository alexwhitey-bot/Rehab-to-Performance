// REQUIRED BEFORE ANY RELEASE (CLAUDE.md §3): cross-organization leak tests.
// A person working in organization A tries to read, add, change and delete
// organization B's data, on every org-owned table and file folder, and must be
// refused every time.

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { asUser, closeDb, db, expectRefused, session, type Session } from './helpers.ts';
import { buildWorld, type World } from './world.ts';

let w: World;

before(async () => {
  w = await buildWorld();
});
after(closeDb);

// Every table with an org_id column, found from the database itself, so a
// table added later is automatically included.
async function orgOwnedTables(): Promise<string[]> {
  const p = await db();
  const { rows } = await p.query<{ t: string }>(`
    select format('%I.%I', c.table_schema, c.table_name) as t
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'org_id' and t.table_type = 'BASE TABLE'
    order by 1`);
  return rows.map((r) => r.t);
}

// Every way a session in A might reach into B's rows.
async function assertCannotTouchOrg(s: Session, victimOrg: string, label: string, alsoMemberOfVictim = false) {
  for (const table of [...(await orgOwnedTables()), 'public.organizations']) {
    const col = table === 'public.organizations' ? 'id' : 'org_id';

    const seen = await asUser(s, `select count(*)::int as n from ${table} where ${col} = $1`, [victimOrg])
      .then((r) => r.rows[0].n as number)
      .catch(() => 0); // no read permission at all is also a refusal
    assert.equal(seen, 0, `${label}: could read ${table} rows of another organization`);

    const updated = await asUser(s, `update ${table} set ${col} = ${col} where ${col} = $1`, [victimOrg])
      .then((r) => r.rowCount)
      .catch(() => 0);
    assert.equal(updated, 0, `${label}: could change ${table} rows of another organization`);

    const deleted = await asUser(s, `delete from ${table} where ${col} = $1`, [victimOrg])
      .then((r) => r.rowCount)
      .catch(() => 0);
    assert.equal(deleted, 0, `${label}: could delete ${table} rows of another organization`);
  }

  // Files
  const files = await asUser(s,
    `select count(*)::int as n from storage.objects where bucket_id = 'standing-orders' and name like $1 || '/%'`,
    [victimOrg]);
  assert.equal(files.rows[0].n, 0, `${label}: could list another organization's files`);
  const fileDeletes = await asUser(s,
    `delete from storage.objects where bucket_id = 'standing-orders' and name like $1 || '/%'`, [victimOrg])
    .then((r) => r.rowCount).catch(() => 0);
  assert.equal(fileDeletes, 0, `${label}: could delete another organization's files`);

  // Adding rows that claim to belong to B
  const me = s.user!;
  await expectRefused(() => asUser(s,
    `insert into public.setting_profiles (org_id, user_id) values ($1, $2)`, [victimOrg, me.id]));
  await expectRefused(() => asUser(s,
    `insert into storage.objects (bucket_id, name) values ('standing-orders', $1 || '/' || $2 || '/x.pdf')`,
    [victimOrg, me.id]));
  await expectRefused(() => asUser(s,
    `insert into public.memberships (org_id, user_id, role) values ($1, $2, 'org_admin')`, [victimOrg, me.id]));
  await expectRefused(() => asUser(s,
    `insert into public.staff_invitations (org_id, email, role, token_hash) values ($1, 'x@example.test', 'clinician', '\\x00')`,
    [victimOrg]));
  await expectRefused(() => asUser(s,
    `insert into public.audit_log (org_id, action) values ($1, 'forged')`, [victimOrg]));
  await expectRefused(() => asUser(s,
    `insert into public.organizations (name, kind, state_code) values ('Sneaky', 'organization', 'OH')`));

  // Athletes and consent: every action aimed at B's athlete is refused, and
  // so is adding rows directly.
  const p = await db();
  const { rows: [victim] } = await p.query(
    `select a.id, i.id as invitation from public.athletes a
     join public.athlete_invitations i on i.athlete_id = a.id where a.org_id = $1 limit 1`, [victimOrg]);
  const { rows: [doc] } = await p.query(`select id from public.consent_documents where audience = 'guardian' limit 1`);
  for (const [sql, params] of [
    ['select public.make_invitation_link($1)', [victim.invitation]],
    [`select public.invite_athlete($1, 'thief@example.test')`, [victim.id]],
    [`select public.invite_guardian($1, 'thief@example.test', null, '1 Fake St', '44101')`, [victim.id]],
    [`select public.correct_athlete($1, 'A', 'B', '2010-01-01')`, [victim.id]],
    ['select public.remove_guardian($1)', [victim.id]],
    [`select public.sign_consent($1, $2, '{"app_use":true}', 'Thief')`, [victim.id, doc.id]],
    [`select public.withdraw_consent($1, 'app_use')`, [victim.id]],
    [`insert into public.athletes (org_id, legal_first_name, legal_last_name, date_of_birth) values ($1, 'X', 'Y', '2010-01-01')`, [victimOrg]],
    [`insert into public.guardianships (org_id, athlete_id, user_id, relationship) values ($1, $2, $3, 'parent')`, [victimOrg, victim.id, me.id]],
  ] as [string, unknown[]][]) {
    await expectRefused(() => asUser(s, sql, params));
  }
  const listed = await asUser(s, 'select athlete_id from public.athlete_list()');
  assert.ok(!listed.rows.some((r) => r.athlete_id === victim.id), `${label}: athlete list leaked`);

  // Switching in is only possible for real members (and then it is audited).
  if (!alsoMemberOfVictim) {
    await expectRefused(() => asUser(s, 'select public.switch_organization($1)', [victimOrg]));
  }
}

describe('organization wall', () => {
  test('the org-owned tables are found (sanity check for this test)', async () => {
    const tables = await orgOwnedTables();
    for (const t of ['public.memberships', 'public.setting_profiles', 'public.staff_invitations', 'public.audit_log',
      'public.athletes', 'public.athlete_invitations', 'public.guardianships', 'public.consent_records']) {
      assert.ok(tables.includes(t), `${t} should be covered`);
    }
  });

  test('admin of A cannot touch B', async () => {
    await assertCannotTouchOrg(session(w.adminA, w.orgA), w.orgB, 'admin A');
  });

  test('clinician of A cannot touch B', async () => {
    await assertCannotTouchOrg(session(w.clinicianA, w.orgA), w.orgB, 'clinician A');
  });

  test('admin of B cannot touch A', async () => {
    await assertCannotTouchOrg(session(w.adminB, w.orgB), w.orgA, 'admin B');
  });

  test('a token that claims an organization the person does not belong to sees nothing', async () => {
    const forged = session(w.clinicianA, w.orgB);
    for (const table of await orgOwnedTables()) {
      const { rows } = await asUser(forged, `select count(*)::int as n from ${table}`).catch(() => ({ rows: [{ n: 0 }] }));
      assert.equal(rows[0].n, 0, `forged org claim could read ${table}`);
    }
    const orgs = await asUser(forged, 'select count(*)::int as n from public.organizations');
    assert.equal(orgs.rows[0].n, 0);
  });

  test('someone in both organizations only sees the session organization', async () => {
    const inA = session(w.both, w.orgA);
    const { rows } = await asUser(inA, 'select distinct org_id from public.setting_profiles');
    assert.deepEqual(rows.map((r) => r.org_id), [w.orgA]);
    await assertCannotTouchOrg(inA, w.orgB, 'two-org clinician working in A', true);
  });

  test('a session with no organization sees no organization data', async () => {
    const none = session(w.clinicianA, null);
    for (const table of [...(await orgOwnedTables()), 'public.organizations']) {
      const { rows } = await asUser(none, `select count(*)::int as n from ${table}`).catch(() => ({ rows: [{ n: 0 }] }));
      assert.equal(rows[0].n, 0, `no-org session could read ${table}`);
    }
  });

  test('signed-out visitors see nothing', async () => {
    const anon: Session = { user: null };
    for (const table of [...(await orgOwnedTables()), 'public.organizations', 'public.profiles']) {
      await expectRefused(() => asUser(anon, `select count(*) from ${table}`));
    }
  });

  test('staff without two-step sign-in see no organization data', async () => {
    const aal1 = session(w.clinicianA, w.orgA, 'aal1');
    for (const table of [...(await orgOwnedTables()), 'public.organizations']) {
      const { rows } = await asUser(aal1, `select count(*)::int as n from ${table}`).catch(() => ({ rows: [{ n: 0 }] }));
      assert.equal(rows[0].n, 0, `aal1 clinician could read ${table}`);
    }
    const files = await asUser(aal1, `select count(*)::int as n from storage.objects`);
    assert.equal(files.rows[0].n, 0);
  });

  test('access ends the moment a membership ends, and the records stay', async () => {
    const p = await db();
    const s = session(w.clinicianB, w.orgB);
    const before = await asUser(s, 'select count(*)::int as n from public.setting_profiles where user_id = $1', [w.clinicianB.id]);
    assert.equal(before.rows[0].n, 1);

    await asUser(session(w.adminB, w.orgB), 'select public.end_membership($1)', [w.clinicianBMembershipId]);

    // Same token, next request: nothing.
    const afterEnd = await asUser(s, 'select count(*)::int as n from public.setting_profiles');
    assert.equal(afterEnd.rows[0].n, 0);
    const orgs = await asUser(s, 'select count(*)::int as n from public.organizations');
    assert.equal(orgs.rows[0].n, 0);

    // The organization keeps the record.
    const kept = await p.query('select count(*)::int as n from public.setting_profiles where user_id = $1', [w.clinicianB.id]);
    assert.equal(kept.rows[0].n, 1);
  });
});
