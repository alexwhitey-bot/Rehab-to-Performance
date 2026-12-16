// Equipment & Setting Profile and standing orders upload (CLAUDE.md §4).

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { asUser, closeDb, expectRefused, makeUser, session } from './helpers.ts';
import { buildWorld, type World } from './world.ts';

let w: World;
before(async () => {
  w = await buildWorld();
});
after(closeDb);

describe('equipment & setting profile', () => {
  test('a clinician saves and edits their own profile', async () => {
    const s = session(w.clinicianA, w.orgA);
    await asUser(s,
      `update public.setting_profiles
          set equipment = '{stopwatch,goniometer,goniometer,weight_room}', sports = '{Soccer,Basketball}',
              typical_caseload = 25, minutes_per_athlete = 15, completed_at = now()
        where user_id = $1`, [w.clinicianA.id]);
    const { rows } = await asUser(s, 'select equipment, sports from public.setting_profiles where user_id = $1', [w.clinicianA.id]);
    assert.deepEqual(rows[0].equipment, ['goniometer', 'stopwatch', 'weight_room'], 'duplicates removed, sorted');
    assert.deepEqual(rows[0].sports, ['Soccer', 'Basketball']);
  });

  test('unknown equipment is refused', async () => {
    await expectRefused(
      () => asUser(session(w.clinicianA, w.orgA),
        `update public.setting_profiles set equipment = '{tricorder}' where user_id = $1`, [w.clinicianA.id]),
      /Unknown equipment item/,
    );
  });

  test('a clinician cannot read or change a colleague\'s profile; an admin can read it', async () => {
    const s = session(w.clinicianA, w.orgA);
    const seen = await asUser(s, 'select count(*)::int as n from public.setting_profiles where user_id <> $1', [w.clinicianA.id]);
    assert.equal(seen.rows[0].n, 0);
    const changed = await asUser(s, `update public.setting_profiles set typical_caseload = 1 where user_id = $1`, [w.adminA.id]);
    assert.equal(changed.rowCount, 0);
    await expectRefused(() => asUser(s,
      `insert into public.setting_profiles (org_id, user_id) values ($1, $2)`, [w.orgA, w.adminA.id]));

    const admin = await asUser(session(w.adminA, w.orgA), 'select count(*)::int as n from public.setting_profiles');
    assert.equal(admin.rows[0].n, 3, 'admin sees the three profiles in A');
  });

  test('the same person keeps a separate profile in each organization', async () => {
    await asUser(session(w.both, w.orgA), `update public.setting_profiles set equipment = '{force_plates}' where user_id = $1`, [w.both.id]);
    const inB = await asUser(session(w.both, w.orgB), 'select equipment from public.setting_profiles where user_id = $1', [w.both.id]);
    assert.deepEqual(inB.rows[0].equipment, ['goniometer', 'tape_measure']);
  });

  test('the catalog lists every checklist item from CLAUDE.md §4', async () => {
    const u = await makeUser('catalog-reader');
    const { rows } = await asUser(session(u, null), 'select category, count(*)::int as n from public.equipment_catalog group by 1 order by 1');
    assert.deepEqual(rows, [
      { category: 'facility', n: 8 },
      { category: 'testing', n: 13 },
      { category: 'treatment', n: 5 },
    ]);
  });
});

describe('standing orders upload', () => {
  test('a clinician uploads to their own folder', async () => {
    await asUser(session(w.clinicianA, w.orgA),
      `insert into storage.objects (bucket_id, name) values ('standing-orders', $1 || '/' || $2 || '/new.pdf')`,
      [w.orgA, w.clinicianA.id]);
  });

  test('a clinician cannot upload into a colleague\'s folder', async () => {
    await expectRefused(() => asUser(session(w.clinicianA, w.orgA),
      `insert into storage.objects (bucket_id, name) values ('standing-orders', $1 || '/' || $2 || '/x.pdf')`,
      [w.orgA, w.adminA.id]));
  });

  test('a clinician sees only their own standing orders; an admin sees the organization\'s', async () => {
    const mine = await asUser(session(w.clinicianA, w.orgA),
      `select count(*)::int as n from storage.objects where name not like '%/' || $1 || '/%'`, [w.clinicianA.id]);
    assert.equal(mine.rows[0].n, 0);
    const admin = await asUser(session(w.adminA, w.orgA), `select count(*)::int as n from storage.objects where name like $1 || '/%'`, [w.orgA]);
    assert.ok(admin.rows[0].n >= 3);
  });

  test('the profile can only point at a file in the clinician\'s own folder', async () => {
    await expectRefused(() => asUser(session(w.clinicianA, w.orgA),
      `update public.setting_profiles set standing_orders_path = $1 || '/' || $2 || '/orders.pdf' where user_id = $3`,
      [w.orgB, w.clinicianB.id, w.clinicianA.id]));
  });
});
