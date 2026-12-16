// Fills the LOCAL development database with fake people and organizations so
// you can click through the app. Never run this against a database with real
// athletes in it. Everything here is made up.
//
// Usage (after `npm run db:start`):
//   npm run seed:dev
//
// It reads the local URL and service key from `npx supabase status`.

import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const PASSWORD = 'Practice-Only-2026';

const status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8' }));
const url: string = status.API_URL;
const serviceKey: string = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;

if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) {
  throw new Error(`Refusing to seed ${url}: fake data goes only into the local database.`);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

async function person(email: string, fullName: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: fullName },
  });
  if (error) throw new Error(`${email}: ${error.message}`);
  return data.user.id;
}

async function org(name: string, state: string, seats: number): Promise<string> {
  const { data, error } = await admin.from('organizations')
    .insert({ name, kind: 'organization', state_code: state, clinician_seats: seats, physician_seats: 1 })
    .select('id').single();
  if (error) throw error;
  return data.id;
}

async function member(orgId: string, userId: string, role: string) {
  const { error } = await admin.from('memberships').insert({ org_id: orgId, user_id: userId, role });
  if (error) throw error;
}

const lakeside = await org('Lakeside High School (fake)', 'OH', 3);
const riverside = await org('Riverside College (fake)', 'AL', 5);

const headAt = await person('head.at@lakeside.example', 'Casey Fake (head AT)');
const at = await person('at@lakeside.example', 'Riley Fake');
const both = await person('two.jobs@example.test', 'Morgan Fake');
const riversideAdmin = await person('admin@riverside.example', 'Jamie Fake');

await member(lakeside, headAt, 'org_admin');
await member(lakeside, headAt, 'clinician');
await member(lakeside, at, 'clinician');
await member(lakeside, both, 'clinician');
await member(riverside, riversideAdmin, 'org_admin');
await member(riverside, riversideAdmin, 'clinician');
await member(riverside, both, 'clinician');

console.log(`Fake accounts ready. Password for all of them: ${PASSWORD}
  head.at@lakeside.example   admin + clinician, Lakeside HS
  at@lakeside.example        clinician, Lakeside HS
  two.jobs@example.test      clinician at both (tests switching)
  admin@riverside.example    admin + clinician, Riverside College
Each one sets up an authenticator app the first time they sign in.`);
