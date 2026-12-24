// Athlete invitations and consent (CLAUDE.md §5): who may join, who may sign,
// and what stays locked until they do. All people are fake.

import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { addMember, asUser, closeDb, db, expectRefused, makeUser, session, type FakeUser, type Session } from './helpers.ts';

after(closeDb);

const STREET = '12 North Maple Street, Apt 4';
const ALL = { app_use: true, messaging: true, status_sharing: true, outcomes_data: false };

async function dob(years: number, days = 0): Promise<string> {
  const p = await db();
  const { rows } = await p.query(`select ((current_date - make_interval(years => $1))::date - $2::int)::text as d`, [years, days]);
  return rows[0].d;
}

async function clinic(state = 'OH') {
  const p = await db();
  const { rows } = await p.query(
    `insert into public.organizations (name, kind, state_code, clinician_seats) values ('Consent Test HS (fake)', 'organization', $1, 5) returning id`, [state]);
  const org = rows[0].id as string;
  const at = await makeUser('at');
  await addMember(org, at.id, 'clinician');
  return { org, at, s: session(at, org) };
}

async function addAthlete(s: Session, birth: string, email: string | null, g: { email?: string; phone?: string; street?: string; zip?: string } = {}) {
  const { rows } = await asUser(s, 'select public.add_athlete($1,$2,$3,$4,$5,$6,$7,$8) as r',
    ['José', "O'Fake", birth, email, g.email ?? null, g.phone ?? null, g.street ?? null, g.zip ?? null]);
  return rows[0].r as { athlete_id: string; audience: string; token: string };
}

async function athleteAccepts(u: FakeUser, token: string, birth: string, g: { email?: string; phone?: string; street?: string; zip?: string } = {}, first = 'jose') {
  const { rows } = await asUser(session(u, null, 'aal1'), 'select public.accept_athlete_invitation($1,$2,$3,$4,$5,$6,$7,$8) as r',
    [token, first, 'OFake', birth, g.email ?? null, g.phone ?? null, g.street ?? null, g.zip ?? null]);
  return rows[0].r.status as string;
}

async function guardianAccepts(u: FakeUser, token: string, birth: string, street = '12 n. maple st #4', zip = '44101-1234') {
  const { rows } = await asUser(session(u, null, 'aal1'), `select public.accept_guardian_invitation($1,'parent','José','O Fake',$2,$3,$4) as r`,
    [token, birth, street, zip]);
  return rows[0].r.status as string;
}

async function docId(audience: string) {
  const p = await db();
  return (await p.query('select id from public.consent_documents where audience = $1 order by version desc limit 1', [audience])).rows[0].id;
}
const sign = async (s: Session, athlete: string, audience: string, choices: object) =>
  asUser(s, 'select public.sign_consent($1,$2,$3,$4)', [athlete, await docId(audience), JSON.stringify(choices), 'Fake Signature']);
const mine = async (s: Session) => (await asUser(s, 'select * from public.my_athletes()')).rows;
const canSee = async (s: Session) => (await asUser(s, 'select id from public.athletes')).rows.length;
const listed = async (s: Session, id: string) =>
  (await asUser(s, 'select * from public.athlete_list()')).rows.find((r) => r.athlete_id === id);

// A teen who joined, whose guardian joined but has not signed yet.
async function teen(state = 'OH', years = 15) {
  const c = await clinic(state);
  const birth = await dob(years);
  const kid = await makeUser('kid');
  const parent = await makeUser('parent');
  const a = await addAthlete(c.s, birth, kid.email);
  assert.equal(await athleteAccepts(kid, a.token, birth, { email: parent.email, street: STREET, zip: '44101' }), 'joined');
  const row = await listed(c.s, a.athlete_id);
  assert.equal(row.status, 'guardian_link_needed');
  const link = (await asUser(c.s, 'select public.make_invitation_link($1) as t', [row.invitation_id])).rows[0].t;
  assert.equal(await guardianAccepts(parent, link, birth), 'joined');
  return { ...c, id: a.athlete_id, birth, kid, parent, kidS: session(kid, c.org, 'aal1'), parentS: session(parent, c.org, 'aal1') };
}

async function setAge(id: string, years: number) {
  const p = await db();
  await p.query('update public.athletes set date_of_birth = $2 where id = $1', [id, await dob(years)]);
}

describe('adult athletes', () => {
  test('an adult confirms their details, signs, and only then the account opens', async () => {
    const c = await clinic();
    const birth = await dob(20);
    const u = await makeUser('adult');
    const a = await addAthlete(c.s, birth, u.email);
    assert.equal(a.audience, 'athlete');
    assert.equal(await athleteAccepts(u, a.token, birth), 'joined');
    const s = session(u, c.org, 'aal1');
    assert.equal(await canSee(s), 0, 'locked before consent');
    assert.equal((await mine(s))[0].audience, 'athlete_adult');
    await sign(s, a.athlete_id, 'athlete_adult', ALL);
    assert.equal(await canSee(s), 1);
    assert.equal((await mine(s))[0].next_step, 'none');
    assert.equal((await listed(c.s, a.athlete_id)).status, 'ready');
  });

  test('age of adulthood follows the state: an 18-year-old is a minor in Alabama and Mississippi', async () => {
    const birth = await dob(18);
    for (const [state, expected] of [['OH', 'joined'], ['AL', 'guardian_needed'], ['MS', 'guardian_needed']]) {
      const c = await clinic(state);
      const u = await makeUser('eighteen');
      const a = await addAthlete(c.s, birth, u.email);
      assert.equal(await athleteAccepts(u, a.token, birth), expected, state);
    }
  });

  test('the birthday itself counts as adult, the day before does not', async () => {
    const p = await db();
    const c = await clinic();
    const a = await addAthlete(c.s, await dob(18), 'x@example.test');
    const minor = async () => (await p.query('select app.athlete_is_minor($1) as m', [a.athlete_id])).rows[0].m;
    assert.equal(await minor(), false);
    await p.query('update public.athletes set date_of_birth = $2 where id = $1', [a.athlete_id, await dob(18, -1)]);
    assert.equal(await minor(), true);
  });
});

describe('minors', () => {
  test('stays locked until the guardian signs and the athlete agrees', async () => {
    const t = await teen();
    assert.equal(await canSee(t.kidS), 0);
    assert.equal(await canSee(t.parentS), 0);
    await sign(t.kidS, t.id, 'athlete_minor', { athlete_agreement: true });
    assert.equal(await canSee(t.kidS), 0, "the athlete's own agreement is not enough");
    assert.equal((await mine(t.kidS))[0].next_step, 'wait_for_guardian');
    await sign(t.parentS, t.id, 'guardian', ALL);
    assert.equal(await canSee(t.kidS), 1);
    assert.equal(await canSee(t.parentS), 1);
    assert.equal((await listed(t.s, t.id)).status, 'ready');
  });

  test('the athlete never receives the guardian link and cannot sign the guardian consent', async () => {
    const t = await teen();
    await expectRefused(() => asUser(t.kidS, 'select * from public.athlete_invitations').then((r) => { if (r.rows.length === 0) throw new Error('none'); }));
    await expectRefused(() => sign(t.kidS, t.id, 'guardian', ALL), /wording has changed/);
    await expectRefused(() => sign(t.kidS, t.id, 'athlete_adult', ALL), /wording has changed/);
    await expectRefused(() => asUser(t.kidS, 'select public.make_invitation_link($1)', [t.id]), /Only a clinician/);
  });

  test('an athlete cannot name themselves as guardian, or accept as their own guardian', async () => {
    const c = await clinic();
    const birth = await dob(15);
    const kid = await makeUser('kid');
    const a = await addAthlete(c.s, birth, kid.email);
    assert.equal(await athleteAccepts(kid, a.token, birth, { email: kid.email.toUpperCase(), street: STREET, zip: '44101' }), 'guardian_is_athlete');
    // With a phone number the link isn't tied to an email, so the account itself is checked.
    assert.equal(await athleteAccepts(kid, a.token, birth, { phone: '(216) 555-0100', street: STREET, zip: '44101' }), 'joined');
    const link = (await asUser(c.s, 'select public.make_invitation_link($1) as t', [(await listed(c.s, a.athlete_id)).invitation_id])).rows[0].t;
    assert.equal(await guardianAccepts(kid, link, birth), 'guardian_is_athlete');
    assert.equal(await guardianAccepts(await makeUser('mom'), link, birth), 'joined');
  });

  test('five wrong tries lock the check, and a new link from the clinician unlocks it', async () => {
    const c = await clinic();
    const birth = await dob(15);
    const kid = await makeUser('kid');
    const a = await addAthlete(c.s, birth, kid.email);
    const g = { email: 'mom@example.test', street: STREET, zip: '44101' };
    for (let i = 0; i < 4; i++) assert.equal(await athleteAccepts(kid, a.token, await dob(25), g), 'no_match');
    assert.equal(await athleteAccepts(kid, a.token, birth, g, 'Wrong'), 'locked');
    assert.equal(await athleteAccepts(kid, a.token, birth, g), 'locked', 'right answers no longer help');
    const row = await listed(c.s, a.athlete_id);
    assert.equal(row.status, 'details_check');
    const fresh = (await asUser(c.s, 'select public.make_invitation_link($1) as t', [row.invitation_id])).rows[0].t;
    assert.equal(await athleteAccepts(kid, a.token, birth, g), 'invalid', 'the old link is dead');
    assert.equal(await athleteAccepts(kid, fresh, birth, g), 'joined');
  });

  test('the guardian must match the name, birth date and home address', async () => {
    const c = await clinic();
    const birth = await dob(10);
    const mom = await makeUser('mom');
    const a = await addAthlete(c.s, birth, null, { email: mom.email, street: STREET, zip: '44101' });
    assert.equal(await guardianAccepts(mom, a.token, birth, '99 Other Street'), 'no_match');
    assert.equal(await guardianAccepts(mom, a.token, birth, STREET, '90210'), 'no_match');
    assert.equal(await guardianAccepts(mom, a.token, await dob(11)), 'no_match');
    assert.equal(await guardianAccepts(await makeUser('stranger'), a.token, birth), 'wrong_email');
    assert.equal(await guardianAccepts(mom, a.token, birth), 'joined');
  });

  test('removing a guardian ends their access and locks the athlete until a new one signs', async () => {
    const t = await teen();
    await sign(t.kidS, t.id, 'athlete_minor', { athlete_agreement: true });
    await sign(t.parentS, t.id, 'guardian', ALL);
    await asUser(t.s, 'select public.remove_guardian($1)', [t.id]);
    assert.equal(await canSee(t.parentS), 0);
    assert.equal((await mine(t.parentS)).length, 0);
    assert.equal(await canSee(t.kidS), 0);
    assert.equal((await listed(t.s, t.id)).status, 'guardian_missing');
    const dad = await makeUser('dad');
    const link = (await asUser(t.s, 'select public.invite_guardian($1,$2,null,$3,$4) as t', [t.id, dad.email, STREET, '44101'])).rows[0].t;
    assert.equal(await guardianAccepts(dad, link, t.birth), 'joined');
    assert.equal(await canSee(t.kidS), 0, "the old guardian's consent does not carry over");
    await sign(session(dad, t.org, 'aal1'), t.id, 'guardian', ALL);
    assert.equal(await canSee(t.kidS), 1);
  });

  test("an admin ending a guardian's membership ends the guardianship too", async () => {
    const t = await teen();
    await addMember(t.org, t.at.id, 'org_admin');
    await sign(t.parentS, t.id, 'guardian', ALL);
    const { rows } = await asUser(t.s, `select id from public.memberships where role = 'guardian'`);
    await asUser(t.s, 'select public.end_membership($1)', [rows[0].id]);
    assert.equal((await listed(t.s, t.id)).status, 'guardian_missing');
  });
});

describe('under 13 (COPPA)', () => {
  test('no login of their own; the guardian is invited and manages the account', async () => {
    const c = await clinic();
    const birth = await dob(11);
    const mom = await makeUser('mom');
    await expectRefused(() => addAthlete(c.s, birth, 'kid@example.test'), /violates|contact|address/);
    const a = await addAthlete(c.s, birth, 'kid@example.test', { email: mom.email, street: STREET, zip: '44101' });
    assert.equal(a.audience, 'guardian');
    await expectRefused(() => asUser(c.s, `select public.invite_athlete($1, 'kid@example.test')`, [a.athlete_id]), /under 13/);
    assert.equal(await guardianAccepts(mom, a.token, birth), 'joined');
    const s = session(mom, c.org, 'aal1');
    await sign(s, a.athlete_id, 'guardian', ALL);
    assert.equal(await canSee(s), 1);
    assert.equal((await listed(c.s, a.athlete_id)).status, 'ready');

    // Turning 13 allows a login, with the guardian already in place.
    await setAge(a.athlete_id, 13);
    const kid = await makeUser('kid');
    const token = (await asUser(c.s, 'select public.invite_athlete($1,$2) as t', [a.athlete_id, kid.email])).rows[0].t;
    assert.equal(await athleteAccepts(kid, token, await dob(13)), 'joined');
    assert.equal((await mine(session(kid, c.org, 'aal1')))[0].next_step, 'sign');
  });

  test("correcting a birth date to under 13 kills the athlete's own link", async () => {
    const c = await clinic();
    const kid = await makeUser('kid');
    const a = await addAthlete(c.s, await dob(15), kid.email);
    const real = await dob(12);
    await asUser(c.s, 'select public.correct_athlete($1,$2,$3,$4)', [a.athlete_id, 'José', "O'Fake", real]);
    assert.equal(await athleteAccepts(kid, a.token, real), 'invalid');
  });
});

describe('reaching the age of adulthood', () => {
  test('the athlete keeps access, the guardian view pauses until the athlete grants it', async () => {
    const t = await teen();
    await sign(t.kidS, t.id, 'athlete_minor', { athlete_agreement: true });
    await sign(t.parentS, t.id, 'guardian', ALL);
    await setAge(t.id, 18);

    assert.equal(await canSee(t.kidS), 1, "care isn't interrupted");
    assert.equal(await canSee(t.parentS), 0, 'paused until the athlete grants it');
    const g = (await mine(t.parentS))[0];
    assert.deepEqual([g.next_step, g.is_open], ['guardian_ended', false]);
    await expectRefused(() => sign(t.parentS, t.id, 'guardian', ALL), /can't sign/);
    await expectRefused(() => asUser(t.parentS, `select public.withdraw_consent($1,'app_use')`, [t.id]), /can't change/);

    const m = (await mine(t.kidS))[0];
    assert.deepEqual([m.audience, m.next_step], ['takeover', 'sign']);
    await sign(t.kidS, t.id, 'takeover', { ...ALL, guardian_access: true });
    assert.equal((await mine(t.kidS))[0].next_step, 'none');
    assert.equal(await canSee(t.parentS), 1);
    await asUser(t.kidS, `select public.withdraw_consent($1,'guardian_access')`, [t.id]);
    assert.equal(await canSee(t.parentS), 0);
    assert.equal((await mine(t.parentS))[0].next_step, 'guardian_ended');
    assert.equal(await canSee(t.kidS), 1);
    await sign(t.kidS, t.id, 'takeover', { ...ALL, guardian_access: true });
    assert.equal(await canSee(t.parentS), 1, 'the athlete can turn it back on');
  });

  test('a new adult who says no keeps the guardian view off', async () => {
    const t = await teen();
    await sign(t.kidS, t.id, 'athlete_minor', { athlete_agreement: true });
    await sign(t.parentS, t.id, 'guardian', ALL);
    assert.equal(await canSee(t.parentS), 1);
    await setAge(t.id, 18);
    await sign(t.kidS, t.id, 'takeover', { ...ALL, guardian_access: false });
    assert.equal(await canSee(t.parentS), 0);
    assert.equal((await mine(t.parentS))[0].next_step, 'guardian_ended');
    assert.equal(await canSee(t.kidS), 1);
  });
});

describe('consent records', () => {
  test('each choice is its own signed, dated record that nobody can edit', async () => {
    const t = await teen();
    await sign(t.parentS, t.id, 'guardian', ALL);
    const { rows } = await asUser(t.parentS, 'select kind, decision, signature, relationship, signed_at, athlete_name from public.consent_records order by id');
    assert.deepEqual(rows.map((r) => [r.kind, r.decision]), [
      ['app_use', 'granted'], ['messaging', 'granted'], ['status_sharing', 'granted'], ['outcomes_data', 'declined']]);
    assert.ok(rows.every((r) => r.signature === 'Fake Signature' && r.relationship === 'parent' && r.signed_at && r.athlete_name === "José O'Fake"));
    const p = await db();
    await expectRefused(() => p.query(`update public.consent_records set decision = 'granted' where athlete_id = $1`, [t.id]), /cannot be changed/);
    await expectRefused(() => p.query('delete from public.consent_records where athlete_id = $1', [t.id]), /cannot be changed/);
    await expectRefused(() => p.query(`update public.consent_documents set title = 'x'`), /cannot be changed/);
  });

  test('withdrawing takes effect at once and the history stays', async () => {
    const t = await teen();
    await sign(t.kidS, t.id, 'athlete_minor', { athlete_agreement: true });
    await sign(t.parentS, t.id, 'guardian', ALL);
    await expectRefused(() => asUser(t.kidS, `select public.withdraw_consent($1,'status_sharing')`, [t.id]), /can't change/);
    await expectRefused(() => asUser(t.parentS, `select public.withdraw_consent($1,'athlete_agreement')`, [t.id]), /can't change/);
    await asUser(t.parentS, `select public.withdraw_consent($1,'status_sharing')`, [t.id]);
    let row = await listed(t.s, t.id);
    assert.deepEqual([row.status, row.shares_status, row.allows_messaging], ['ready', false, true]);
    await asUser(t.parentS, `select public.withdraw_consent($1,'app_use')`, [t.id]);
    row = await listed(t.s, t.id);
    assert.deepEqual([row.status, row.allows_messaging], ['consent_withdrawn', false], 'nothing else counts without app use');
    assert.equal(await canSee(t.kidS), 0);
    assert.ok((await asUser(t.parentS, 'select 1 from public.consent_records')).rows.length >= 6, 'the signer can still read their copy');
    assert.equal(await canSee(t.s), 1, 'the organization keeps its record');
    await sign(t.parentS, t.id, 'guardian', ALL);
    assert.equal(await canSee(t.kidS), 1);
  });

  test('the required choice, a signature and an answer to every item are enforced', async () => {
    const t = await teen();
    await expectRefused(() => sign(t.parentS, t.id, 'guardian', { ...ALL, app_use: false }), /needed to use the app/);
    await expectRefused(() => sign(t.parentS, t.id, 'guardian', { app_use: true }), /needs an answer/);
    const d = await docId('guardian');
    await expectRefused(() => asUser(t.parentS, 'select public.sign_consent($1,$2,$3,$4)', [t.id, d, JSON.stringify(ALL), ' ']), /full name/);
  });
});

describe('who sees whom inside one organization', () => {
  test("athletes and guardians can't see other people, other athletes, invitations or the list", async () => {
    const t = await teen();
    await sign(t.kidS, t.id, 'athlete_minor', { athlete_agreement: true });
    await sign(t.parentS, t.id, 'guardian', ALL);
    const other = await addAthlete(t.s, await dob(16), 'other@example.test');
    for (const s of [t.kidS, t.parentS]) {
      assert.deepEqual((await asUser(s, 'select user_id from public.profiles')).rows.map((r) => r.user_id), [s.user!.id]);
      assert.equal((await asUser(s, 'select id from public.athletes where id = $1', [other.athlete_id])).rows.length, 0);
      assert.equal((await asUser(s, 'select id from public.athlete_invitations')).rows.length, 0);
      assert.equal((await asUser(s, 'select * from public.athlete_list()')).rows.length, 0);
      await expectRefused(() => addAthlete(s, '2010-01-01', 'z@example.test'), /Only a clinician/);
    }
  });

  test('an admin who is not a clinician, and team staff, see no athletes', async () => {
    const t = await teen();
    for (const role of ['org_admin', 'team_staff'] as const) {
      const u = await makeUser(role);
      await addMember(t.org, u.id, role);
      const s = session(u, t.org);
      assert.equal(await canSee(s), 0);
      assert.equal((await asUser(s, 'select * from public.athlete_list()')).rows.length, 0);
      assert.equal((await asUser(s, `select id from public.memberships where role in ('athlete','guardian')`)).rows.length, 0);
      assert.equal((await asUser(s, 'select user_id from public.profiles where user_id = $1', [t.kid.id])).rows.length, 0);
    }
  });

  test('a clinician who has not passed two-step sign-in cannot reach athletes', async () => {
    const t = await teen();
    const weak = session(t.at, t.org, 'aal1');
    assert.equal(await canSee(weak), 0);
    await expectRefused(() => addAthlete(weak, '2010-01-01', 'z@example.test'), /Only a clinician/);
  });
});

test('closing the account stops links, and the purge removes athletes and consent', async () => {
  const t = await teen();
  await sign(t.parentS, t.id, 'guardian', ALL);
  const late = await makeUser('late');
  const waiting = await addAthlete(t.s, await dob(20), late.email);
  const p = await db();
  await p.query('select app.lapse_account($1)', [t.org]);
  assert.equal(await athleteAccepts(late, waiting.token, await dob(20)), 'invalid');
  await expectRefused(() => addAthlete(t.s, '2010-01-01', 'z@example.test'), /closed/);
  await asUser(t.parentS, `select public.withdraw_consent($1,'messaging')`, [t.id]);
  await p.query(`update public.organizations set delete_after = now() where id = $1`, [t.org]);
  await p.query('select app.purge_organization($1)', [t.org]);
  for (const table of ['athletes', 'athlete_invitations', 'guardianships', 'consent_records', 'memberships']) {
    assert.equal((await p.query(`select 1 from public.${table} where org_id = $1`, [t.org])).rows.length, 0, table);
  }
});
