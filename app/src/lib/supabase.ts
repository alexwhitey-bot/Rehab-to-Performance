// The one connection from the app to the database. All access rules live in
// the database itself (row-level security), so this key is safe to ship in
// the app: it can only do what the signed-in person is allowed to do.

import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { sessionStorageAdapter } from './secure-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy app/.env.example to app/.env (see docs/RUNNING.md).',
  );
}

export const supabase = createClient(url, key, {
  auth: {
    storage: sessionStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web',
  },
});
