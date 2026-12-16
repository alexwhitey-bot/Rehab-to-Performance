// Inviting clinicians, seat limits and ending access (CLAUDE.md §3).

import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { addMember, asUser, closeDb, db, expectRefused, makeOrg, makeUser, session } from './helpers.ts';

after(closeDb);

async function smallOrg(seats: number) {
  const org = await makeOrg('Seat Test Academy', { clinicianSeats: seats, physicianSeats: 0 });
  const admin = await makeUser('seat-admin');
  await addMember(org, admin.id, 'org_admin');
  return { org, admin, adminSession: session(admin, org) };
}

describe('staff invitations', () => {
  test('an admin invites a clinician, who accepts and starts working in the organization', async () => {
    const { org, adminSession } = await smallOrg(2);
    const newbie = await makeUser('newbie');
    const { rows } = await asUser(adminSession, `select public.invite_staff($1, 'clinician') as token`, [newbie.email.toUpperCase()]);
    const token = rows[0].token as string;
    assert.match(token, /^[0-9a-f]{64}$/);

    const s = session(newbie, null);
    const accepted = await asUser(s, 'select public.accept_staff_invitation($1) as org', [token]);
    assert.equal(accepted.rows[0].org, org);
    const roles = await asUser(session(newbie, org), 'select role from public.memberships');
    assert.deepEqual(roles.rows.map((r) => r.role), ['clinician']);

    // The code works only once.
    await expectRefused(() => asUser(s, 'select public.accept_staff_invitation($1)', [token]), /no longer valid/);
  });

  test('only the hash of an invitation code is stored, and nobody can read it through the app', async () => {
    const { adminSession } = await smallOrg(2);
    const { rows } = await asUser(adminSession, `select public.invite_staff('hash-check@example.test', 'clinician') as token`);
    const p = await db();
    const stored = await p.query(`select token_hash from public.staff_invitations where email = 'hash-check@example.test'`);
    assert.notEqual(stored.rows[0].token_hash.toString('hex'), rows[0].token);
    await expectRefused(() => asUser(adminSession, 'select token_hash from public.staff_invitations'));
  });

  test('seats are enforced, counting people waiting on an invitation', async () => {
    const { adminSession } = await smallOrg(1);
    await asUser(adminSession, `select public.invite_staff('first@example.test', 'clinician')`);
    await expectRefused(
      () => asUser(adminSession, `select public.invite_staff('second@example.test', 'clinician')`),
      /No free seats/,
    );
    // Admin-only staff (e.g. an athletic director) don't use a clinician seat.
    await asUser(adminSession, `select public.invite_staff('ad@example.test', 'org_admin')`);
    // Team physician seats are separate, and this organization has none.
    await expectRefused(
      () => asUser(adminSession, `select public.invite_staff('doc@example.test', 'team_physician')`),
      /No free seats/,
    );
  });

  test('withdrawing an invitation frees its seat', async () => {
    const { adminSession } = await smallOrg(1);
    await asUser(adminSession, `select public.invite_staff('maybe@example.test', 'clinician')`);
    const { rows } = await asUser(adminSession, `select id from public.staff_invitations where email = 'maybe@example.test'`);
    await asUser(adminSession, 'select public.revoke_staff_invitation($1)', [rows[0].id]);
    await asUser(adminSession, `select public.invite_staff('instead@example.test', 'clinician')`);
  });

  test('the invitation only works for the email it was sent to, with two-step sign-in', async () => {
    const { adminSession } = await smallOrg(2);
    const invited = await makeUser('invited');
    const stranger = await makeUser('stranger');
    const { rows } = await asUser(adminSession, `select public.invite_staff($1, 'clinician') as token`, [invited.email]);
    await expectRefused(
      () => asUser(session(stranger, null), 'select public.accept_staff_invitation($1)', [rows[0].token]),
      /different email/,
    );
    await expectRefused(
      () => asUser(session(invited, null, 'aal1'), 'select public.accept_staff_invitation($1)', [rows[0].token]),
      /Two-step/,
    );
  });

  test('expired invitations are refused', async () => {
    const { adminSession } = await smallOrg(2);
    const late = await makeUser('late');
    const { rows } = await asUser(adminSession, `select public.invite_staff($1, 'clinician') as token`, [late.email]);
    const p = await db();
    await p.query(`update public.staff_invitations set expires_at = now() - interval '1 minute' where email = $1`, [late.email]);
    await expectRefused(
      () => asUser(session(late, null), 'select public.accept_staff_invitation($1)', [rows[0].token]),
      /no longer valid/,
    );
  });

  test('clinicians who are not admins cannot invite or remove staff', async () => {
    const { org } = await smallOrg(3);
    const c = await makeUser('plain-clinician');
    await addMember(org, c.id, 'clinician');
    const s = session(c, org);
    await expectRefused(() => asUser(s, `select public.invite_staff('x@example.test', 'clinician')`), /Only an organization admin/);
    const other = await makeUser('other');
    const mid = await addMember(org, other.id, 'clinician');
    await expectRefused(() => asUser(s, 'select public.end_membership($1)', [mid]), /Only an organization admin/);
  });

  test('an organization always keeps at least one admin', async () => {
    const { adminSession } = await smallOrg(1);
    const { rows } = await asUser(adminSession, `select id from public.memberships where role = 'org_admin'`);
    await expectRefused(() => asUser(adminSession, 'select public.end_membership($1)', [rows[0].id]), /at least one admin/);
  });

  test('individual and solo accounts cannot add staff', async () => {
    const org = await makeOrg('Solo Practice', { kind: 'individual', clinicianSeats: 1, physicianSeats: 0 });
    const me = await makeUser('solo-at');
    await addMember(org, me.id, 'org_admin');
    await expectRefused(
      () => asUser(session(me, org), `select public.invite_staff('friend@example.test', 'org_admin')`),
      /Individual and solo/,
    );
  });
});
