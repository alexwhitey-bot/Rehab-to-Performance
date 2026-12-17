// Record retention (CLAUDE.md §19): records are archived, never deleted along
// with an account. Only the retention process may remove them.

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { addMember, asUser, closeDb, db, expectRefused, makeOrg, makeUser, session } from './helpers.ts';
import { buildWorld, type World } from './world.ts';

let w: World;
before(async () => {
  w = await buildWorld();
});
after(closeDb);

describe('nothing disappears along with an account', () => {
  test('an organization cannot be deleted, even directly in the database', async () => {
    const p = await db();
    await expectRefused(() => p.query('delete from public.organizations where id = $1', [w.orgA]), /archived, never deleted/);
    const { rows } = await p.query('select count(*)::int as n from public.organizations where id = $1', [w.orgA]);
    assert.equal(rows[0].n, 1);
  });

  test('a person with memberships cannot be deleted, so their records stay', async () => {
    const p = await db();
    await expectRefused(() => p.query('delete from auth.users where id = $1', [w.clinicianA.id]));
    const { rows } = await p.query('select count(*)::int as n from public.setting_profiles where user_id = $1', [w.clinicianA.id]);
    assert.equal(rows[0].n, 1);
  });

  test('signed-in people cannot delete organizations or memberships', async () => {
    const s = session(w.adminA, w.orgA);
    const orgs = await asUser(s, 'delete from public.organizations where id = $1', [w.orgA]).then((r) => r.rowCount).catch(() => 0);
    assert.equal(orgs, 0);
    const members = await asUser(s, 'delete from public.memberships').then((r) => r.rowCount).catch(() => 0);
    assert.equal(members, 0);
  });

  test('the retention process (and only it) can remove an organization with no records left', async () => {
    const p = await db();
    const org = await makeOrg('Empty Test Org');
    const client = await p.connect();
    try {
      await client.query('begin');
      await client.query("set local app.retention_purge = 'on'");
      await client.query('delete from public.organizations where id = $1', [org]);
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
    const { rows } = await p.query('select count(*)::int as n from public.organizations where id = $1', [org]);
    assert.equal(rows[0].n, 0);
  });
});

describe('closing an account archives it', () => {
  async function closedOrg() {
    const org = await makeOrg('Closing Clinic', { clinicianSeats: 3 });
    const admin = await makeUser('closing-admin');
    const clinician = await makeUser('closing-clinician');
    await addMember(org, admin.id, 'org_admin');
    await addMember(org, admin.id, 'clinician');
    await addMember(org, clinician.id, 'clinician');
    const p = await db();
    await p.query(
      `insert into public.setting_profiles (org_id, user_id, equipment) values ($1::uuid, $2::uuid, '{goniometer}')`,
      [org, clinician.id],
    );
    const adminSession = session(admin, org);
    const { rows } = await asUser(adminSession, `select public.invite_staff('later@example.test', 'clinician') as token`);
    await asUser(adminSession, 'select public.archive_organization()');
    return { org, admin, clinician, adminSession, pendingToken: rows[0].token as string };
  }

  test('only an admin can close the account', async () => {
    await expectRefused(
      () => asUser(session(w.clinicianA, w.orgA), 'select public.archive_organization()'),
      /Only an organization admin/,
    );
  });

  test('records stay readable after closing', async () => {
    const { org, clinician } = await closedOrg();
    const s = session(clinician, org);
    const { rows } = await asUser(s, 'select equipment from public.setting_profiles');
    assert.deepEqual(rows[0].equipment, ['goniometer']);
    const orgs = await asUser(s, 'select archived from public.my_organizations()');
    assert.equal(orgs.rows[0].archived, true);
  });

  test('nothing can be changed or added after closing', async () => {
    const { org, clinician, adminSession } = await closedOrg();
    const s = session(clinician, org);
    const updated = await asUser(s, `update public.setting_profiles set equipment = '{stopwatch}'`);
    assert.equal(updated.rowCount, 0);
    const renamed = await asUser(adminSession, `update public.organizations set name = 'Reopened'`);
    assert.equal(renamed.rowCount, 0);
    await expectRefused(() => asUser(s,
      `insert into storage.objects (bucket_id, name) values ('standing-orders', $1::text || '/' || $2::text || '/x.pdf')`,
      [org, clinician.id]));
    await expectRefused(() => asUser(adminSession, `select public.invite_staff('new@example.test', 'clinician')`), /archived/);
  });

  test('invitations waiting when the account closed no longer work', async () => {
    const { pendingToken } = await closedOrg();
    const late = await makeUser('later');
    const p = await db();
    await p.query(`update auth.users set email = 'later@example.test' where id = $1`, [late.id]).catch(() => {});
    await expectRefused(
      () => asUser(session({ ...late, email: 'later@example.test' }, null), 'select public.accept_staff_invitation($1)', [pendingToken]),
      /no longer valid/,
    );
  });

  test('closing twice is refused', async () => {
    const { adminSession } = await closedOrg();
    await expectRefused(() => asUser(adminSession, 'select public.archive_organization()'), /already archived/);
  });

  test('other organizations are not affected', async () => {
    await closedOrg();
    const changed = await asUser(session(w.clinicianA, w.orgA),
      `update public.setting_profiles set typical_caseload = 12 where user_id = $1`, [w.clinicianA.id]);
    assert.equal(changed.rowCount, 1);
  });
});
