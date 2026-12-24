import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { MyAthlete } from './athletes';
import { supabase } from './supabase';

// The athletes the signed-in person looks after here: themselves, their
// children, or both. Null while loading; reloads when the screen reopens.
export function useMyAthletes(): MyAthlete[] | null {
  const [list, setList] = useState<MyAthlete[] | null>(null);
  useFocusEffect(useCallback(() => {
    supabase.rpc('my_athletes').then(({ data }) => setList((data ?? []) as MyAthlete[]));
  }, []));
  return list;
}
