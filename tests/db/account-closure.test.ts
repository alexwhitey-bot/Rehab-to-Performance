// Closing an account (CLAUDE.md §19): nothing disappears along with an
// account by accident; closing offers an export, then deletes everything.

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
    await expectRefused(() => p.query('delete from public.organizations where id = $1', [w.orgA]), /never deleted directly/);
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

});

describe('closing an account', () => {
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
    await asUser(adminSession, 'select public.close_account()');
    return { org, admin, clinician, adminSession, pendingToken: rows[0].token as string };
  }

  test('only an admin can close the account', async () => {
    await expectRefused(
      () => asUser(session(w.clinicianA, w.orgA), 'select public.close_account()'),
      /Only an organization admin/,
    );
  });

  test('records stay readable while the export prompt is open', async () => {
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
    await expectRefused(() => asUser(adminSession, `select public.invite_staff('new@example.test', 'clinician')`), /closed/);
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
    await expectRefused(() => asUser(adminSession, 'select public.close_account()'), /already closed/);
  });

  test('other organizations are not affected', async () => {
    await closedOrg();
    const changed = await asUser(session(w.clinicianA, w.orgA),
      `update public.setting_profiles set typical_caseload = 12 where user_id = $1`, [w.clinicianA.id]);
    assert.equal(changed.rowCount, 1);
  });
});

describe('export prompt and deletion', () => {
  const notice = 'I have read and understand this notice';

  async function closed() {
    const org = await makeOrg('Prompt Clinic', { clinicianSeats: 3 });
    const admin = await makeUser('prompt-admin');
    const clinician = await makeUser('prompt-clinician');
    await addMember(org, admin.id, 'org_admin');
    await addMember(org, clinician.id, 'clinician');
    const p = await db();
    await p.query(`insert into public.setting_profiles (org_id, user_id) values ($1::uuid, $2::uuid)`, [org, clinician.id]);
    await p.query(`insert into storage.objects (bucket_id, name) values ('standing-orders', $1::text || '/' || $2::text || '/o.pdf')`, [org, clinician.id]);
    const s = session(admin, org);
    await asUser(s, 'select public.close_account()');
    return { org, admin, clinician, s };
  }

  async function dueDays(org: string): Promise<number> {
    const p = await db();
    const { rows } = await p.query(`select extract(epoch from delete_after - now()) / 86400 as d from public.organizations where id = $1`, [org]);
    return Math.round(Number(rows[0].d));
  }

  async function purge(org: string) {
    const p = await db();
    const client = await p.connect();
    try {
      await client.query('begin');
      await client.query('set local role service_role');
      await client.query('select app.purge_organization($1)', [org]);
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
  }

  async function removeFiles(org: string) {
    const p = await db();
    await p.query(`delete from storage.objects where name like $1::text || '/%'`, [org]);
  }

  async function exists(org: string) {
    const p = await db();
    const { rows } = await p.query('select count(*)::int as n from public.organizations where id = $1', [org]);
    return rows[0].n === 1;
  }

  test('with no answer, deletion is due 30 days after closing', async () => {
    const { org } = await closed();
    assert.equal(await dueDays(org), 30);
    await expectRefused(() => purge(org), /not due/);
  });

  test('declining needs the exact acknowledgement and DELETE', async () => {
    const { s } = await closed();
    await expectRefused(() => asUser(s, `select public.answer_export_prompt('decline')`), /type DELETE/);
    await expectRefused(() => asUser(s, `select public.answer_export_prompt('decline', $1, 'delete')`, [notice]), /type DELETE/);
    await expectRefused(() => asUser(s, `select public.answer_export_prompt('decline', 'ok', 'DELETE')`), /type DELETE/);
  });

  test('declining makes deletion due now, and the purge removes everything', async () => {
    const { org, s, clinician } = await closed();
    await asUser(s, `select public.answer_export_prompt('decline', $1, 'DELETE')`, [notice]);
    assert.ok((await dueDays(org)) <= 0);
    await expectRefused(() => purge(org), /Storage API first/);
    await removeFiles(org);
    await purge(org);
    assert.equal(await exists(org), false);
    const p = await db();
    const left = await p.query(
      `select (select count(*) from public.memberships where org_id = $1)
            + (select count(*) from public.setting_profiles where org_id = $1)
            + (select count(*) from public.staff_invitations where org_id = $1) as n`, [org]);
    assert.equal(Number(left.rows[0].n), 0);
    const audit = await p.query(`select details from public.audit_log where org_id = $1 and action = 'delete_account_data'`, [org]);
    assert.equal(audit.rows.length, 1);
    assert.equal(audit.rows[0].details.export_choice, 'decline');
    // The clinician's account itself is untouched; they just no longer belong here.
    const u = await p.query('select count(*)::int as n from auth.users where id = $1', [clinician.id]);
    assert.equal(u.rows[0].n, 1);
  });

  test('choosing export: nothing is deleted until the export is ready', async () => {
    const { org, s } = await closed();
    await asUser(s, `select public.answer_export_prompt('export')`);
    const p = await db();
    await p.query(`update public.organizations set delete_after = now() - interval '1 day' where id = $1`, [org]);
    await removeFiles(org);
    await expectRefused(() => purge(org), /not ready/);
    const due = await p.query('select app.organizations_due_for_deletion() as id');
    assert.ok(!due.rows.some((r) => r.id === org));
  });

  test('export ready: deletion due in 7 days, or as soon as it is downloaded', async () => {
    const { org, s } = await closed();
    await asUser(s, `select public.answer_export_prompt('export')`);
    const p = await db();
    await p.query('select app.mark_export_ready($1)', [org]);
    assert.equal(await dueDays(org), 7);
    await p.query('select app.mark_export_downloaded($1)', [org]);
    assert.ok((await dueDays(org)) <= 0);
    await removeFiles(org);
    await purge(org);
    assert.equal(await exists(org), false);
  });

  test('the prompt can only be answered once, by an admin, after closing', async () => {
    const { org, s, clinician } = await closed();
    await expectRefused(() => asUser(session(clinician, org), `select public.answer_export_prompt('export')`), /Only an organization admin/);
    await asUser(s, `select public.answer_export_prompt('export')`);
    await expectRefused(() => asUser(s, `select public.answer_export_prompt('decline', $1, 'DELETE')`, [notice]), /already been answered/);
    await expectRefused(
      () => asUser(session(w.adminA, w.orgA), `select public.answer_export_prompt('export')`),
      /Close the account first/,
    );
  });

  test('signed-in people cannot run the deletion or move its date', async () => {
    const { org, s } = await closed();
    await expectRefused(() => asUser(s, 'select app.purge_organization($1)', [org]));
    await expectRefused(() => asUser(s, 'select app.mark_export_downloaded($1)', [org]));
    const moved = await asUser(s, `update public.organizations set delete_after = now()`).then((r) => r.rowCount).catch(() => 0);
    assert.equal(moved, 0);
  });
});
