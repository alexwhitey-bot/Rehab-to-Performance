// Switching organizations (CLAUDE.md §3): each session works in one
// organization; switching gives a new token scoped to the new organization and
// writes an audit row (who, from, to, when).

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { addMember, asUser, closeDb, db, expectRefused, makeOrg, makeUser, runTokenHook, session } from './helpers.ts';
import { buildWorld, type World } from './world.ts';

let w: World;
before(async () => {
  w = await buildWorld();
});
after(closeDb);

describe('sign-in token hook', () => {
  test('a person with one organization starts in it', async () => {
    const claims = await runTokenHook(w.clinicianA, randomUUID());
    assert.equal(claims.org_id, w.orgA);
  });

  test('a person with several organizations and no history starts in none, and must choose', async () => {
    const claims = await runTokenHook(w.both, randomUUID());
    assert.equal(claims.org_id, undefined);
  });

  test('the session keeps the organization it switched to; other devices are not affected', async () => {
    const phone = randomUUID();
    const laptop = randomUUID();
    const phoneSession = { user: w.both, orgId: null, aal: 'aal2' as const, sessionId: phone };
    const laptopSession = { user: w.both, orgId: null, aal: 'aal2' as const, sessionId: laptop };

    await asUser(phoneSession, 'select public.switch_organization($1)', [w.orgA]);
    assert.equal((await runTokenHook(w.both, phone)).org_id, w.orgA);

    await asUser(laptopSession, 'select public.switch_organization($1)', [w.orgB]);
    assert.equal((await runTokenHook(w.both, laptop)).org_id, w.orgB);
    assert.equal((await runTokenHook(w.both, phone)).org_id, w.orgA, 'phone must stay in A');

    // A brand-new session starts where the person last worked.
    assert.equal((await runTokenHook(w.both, randomUUID())).org_id, w.orgB);
  });

  test('the organization is dropped from the token once the membership ends', async () => {
    const org = await makeOrg('Short Stay Clinic');
    const admin = await makeUser('short-admin');
    const temp = await makeUser('short-temp');
    await addMember(org, admin.id, 'org_admin');
    const mid = await addMember(org, temp.id, 'clinician');
    const sid = randomUUID();
    assert.equal((await runTokenHook(temp, sid)).org_id, org);

    await asUser(session(admin, org), 'select public.end_membership($1)', [mid]);
    assert.equal((await runTokenHook(temp, sid)).org_id, undefined);
  });
});

describe('switching organizations', () => {
  test('lists only the organizations the person belongs to, with no data from inside them', async () => {
    const { rows } = await asUser(session(w.both, w.orgA), 'select * from public.my_organizations()');
    assert.deepEqual(rows.map((r) => r.org_id).sort(), [w.orgA, w.orgB].sort());
    assert.deepEqual(Object.keys(rows[0]).sort(), ['archived', 'is_current', 'kind', 'name', 'org_id', 'roles']);

    const single = await asUser(session(w.clinicianA, w.orgA), 'select org_id from public.my_organizations()');
    assert.deepEqual(single.rows.map((r) => r.org_id), [w.orgA]);
  });

  test('refuses an organization the person does not belong to', async () => {
    await expectRefused(
      () => asUser(session(w.clinicianA, w.orgA), 'select public.switch_organization($1)', [w.orgB]),
      /not a member/,
    );
  });

  test('every switch is written to the audit log: who, from, to, when', async () => {
    const p = await db();
    const s = session(w.both, w.orgA);
    await asUser(s, 'select public.switch_organization($1)', [w.orgB]);
    const { rows } = await p.query(
      `select actor_id, org_id, details, occurred_at from public.audit_log
       where action = 'switch_organization' and details ->> 'session_id' = $1`,
      [s.sessionId],
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].actor_id, w.both.id);
    assert.equal(rows[0].org_id, w.orgB);
    assert.equal(rows[0].details.from_org_id, w.orgA);
    assert.equal(rows[0].details.to_org_id, w.orgB);
    assert.ok(rows[0].occurred_at instanceof Date);
  });

  test('admins see their own organization\'s audit rows only; clinicians see none', async () => {
    const adminView = await asUser(session(w.adminA, w.orgA), 'select distinct org_id from public.audit_log');
    assert.deepEqual(adminView.rows.map((r) => r.org_id), [w.orgA]);
    const clinicianView = await asUser(session(w.clinicianA, w.orgA), 'select count(*)::int as n from public.audit_log');
    assert.equal(clinicianView.rows[0].n, 0);
  });

  test('the audit log cannot be changed or deleted, even by the database owner', async () => {
    const p = await db();
    await expectRefused(() => p.query(`update public.audit_log set action = 'edited' where org_id = $1`, [w.orgA]));
    await expectRefused(() => p.query(`delete from public.audit_log where org_id = $1`, [w.orgA]));
  });
});

describe('creating a workspace', () => {
  test('requires two-step sign-in', async () => {
    const u = await makeUser('new-at');
    await expectRefused(
      () => asUser(session(u, null, 'aal1'), `select public.create_organization('Hilltop HS', 'organization', 'TX')`),
      /Two-step/,
    );
  });

  test('the creator becomes admin and clinician, with one seat, and starts working in it', async () => {
    const u = await makeUser('founder-at');
    const s = session(u, null);
    const { rows } = await asUser(s, `select public.create_organization('Hilltop HS', 'organization', 'tx') as id`);
    const org = rows[0].id;
    const roles = await asUser(session(u, org), 'select role from public.memberships order by role');
    assert.deepEqual(roles.rows.map((r) => r.role), ['org_admin', 'clinician']);
    const o = await asUser(session(u, org), 'select clinician_seats, state_code from public.organizations');
    assert.deepEqual(o.rows[0], { clinician_seats: 1, state_code: 'TX' });
    assert.equal((await runTokenHook(u, s.sessionId!)).org_id, org);
  });

  test('an admin can rename the organization but cannot give it more seats', async () => {
    const s = session(w.adminA, w.orgA);
    await asUser(s, `update public.organizations set name = 'Lakeside HS (fake)' where id = $1`, [w.orgA]);
    await expectRefused(() => asUser(s, 'update public.organizations set clinician_seats = 99 where id = $1', [w.orgA]));
    const c = await asUser(session(w.clinicianA, w.orgA), `update public.organizations set name = 'Hacked' where id = $1`, [w.orgA]);
    assert.equal(c.rowCount, 0, 'a clinician who is not an admin must not rename the organization');
  });
});
