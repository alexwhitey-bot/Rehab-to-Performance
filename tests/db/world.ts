// A small fake world used by several test files: two organizations, each
// with an admin and a clinician, plus a clinician who works for both.
// Every org-owned table gets at least one row in each organization, so the
// leak tests have something to try to steal.

import { randomUUID } from 'node:crypto';
import { addMember, db, makeOrg, makeUser, type FakeUser } from './helpers.ts';

export interface World {
  orgA: string;
  orgB: string;
  adminA: FakeUser;
  clinicianA: FakeUser;
  adminB: FakeUser;
  clinicianB: FakeUser;
  both: FakeUser; // clinician in A and in B
  clinicianAMembershipId: string;
  clinicianBMembershipId: string;
}

export async function buildWorld(): Promise<World> {
  const p = await db();
  const orgA = await makeOrg('Lakeside High School');
  const orgB = await makeOrg('Riverside College');

  const adminA = await makeUser('admin-a');
  const clinicianA = await makeUser('clinician-a');
  const adminB = await makeUser('admin-b');
  const clinicianB = await makeUser('clinician-b');
  const both = await makeUser('both');

  await addMember(orgA, adminA.id, 'org_admin');
  await addMember(orgA, adminA.id, 'clinician');
  const clinicianAMembershipId = await addMember(orgA, clinicianA.id, 'clinician');
  await addMember(orgB, adminB.id, 'org_admin');
  await addMember(orgB, adminB.id, 'clinician');
  const clinicianBMembershipId = await addMember(orgB, clinicianB.id, 'clinician');
  await addMember(orgA, both.id, 'clinician');
  await addMember(orgB, both.id, 'clinician');

  for (const [org, user] of [
    [orgA, adminA], [orgA, clinicianA], [orgA, both],
    [orgB, adminB], [orgB, clinicianB], [orgB, both],
  ] as const) {
    await p.query(
      `insert into public.setting_profiles (org_id, user_id, practice_setting, equipment, standing_orders_path)
       values ($1::uuid, $2::uuid, 'high_school', '{goniometer,tape_measure}', $1::text || '/' || $2::text || '/orders.pdf')`,
      [org, user.id],
    );
    await p.query(
      `insert into storage.objects (bucket_id, name, owner) values ('standing-orders', $1::text || '/' || $2::text || '/orders.pdf', $2::uuid)`,
      [org, user.id],
    );
  }

  for (const org of [orgA, orgB]) {
    await p.query(
      `insert into public.staff_invitations (org_id, email, role, token_hash)
       values ($1, $2, 'clinician', extensions.digest($3, 'sha256'))`,
      [org, `invitee-${randomUUID().slice(0, 8)}@example.test`, randomUUID()],
    );
  }

  // One athlete per organization, with a guardian, a waiting invitation and a
  // signed consent.
  for (const org of [orgA, orgB]) {
    const guardian = await makeUser('world-guardian');
    await addMember(org, guardian.id, 'guardian');
    const { rows } = await p.query<{ id: string }>(
      `insert into public.athletes (org_id, legal_first_name, legal_last_name, date_of_birth)
       values ($1, 'Avery', 'Fake', current_date - interval '15 years') returning id`, [org]);
    const athlete = rows[0].id;
    await p.query(
      `insert into public.guardianships (org_id, athlete_id, user_id, relationship) values ($1, $2, $3, 'parent')`,
      [org, athlete, guardian.id]);
    await p.query(
      `insert into public.athlete_invitations (org_id, athlete_id, audience, contact_email)
       values ($1, $2, 'athlete', 'avery@example.test')`, [org, athlete]);
    await p.query(
      `insert into public.consent_records
         (org_id, athlete_id, kind, decision, document_id, signer_user_id, signer_capacity, relationship, signature, org_name, athlete_name)
       select $1, $2, 'app_use', 'granted', d.id, $3, 'guardian', 'parent', 'Pat Fake', 'x', 'Avery Fake'
       from public.consent_documents d where d.audience = 'guardian' and d.version = 1`, [org, athlete, guardian.id]);
  }

  return {
    orgA, orgB, adminA, clinicianA, adminB, clinicianB, both,
    clinicianAMembershipId, clinicianBMembershipId,
  };
}
