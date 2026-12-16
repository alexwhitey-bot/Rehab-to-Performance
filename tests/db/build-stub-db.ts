// Builds a fresh test database on a plain Postgres server (no Docker needed):
// Supabase stand-ins first, then every migration in order. Fake data only.
import { buildStubDatabase } from './helpers.ts';

await buildStubDatabase();
console.log('Test database rebuilt from the migrations.');
