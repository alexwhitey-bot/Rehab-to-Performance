// Pick a US state by typing a few letters. The list comes from the database
// (us_states), where each state's age of adulthood is stored as data.

import { useEffect, useMemo, useState } from 'react';

import { Choices, Field } from '@/components/ui';
import { supabase } from '@/lib/supabase';

interface UsState {
  code: string;
  name: string;
}

export function StatePicker({ label, hint, value, onChange }: {
  label: string; hint?: string; value: string | null; onChange: (code: string) => void;
}) {
  const [states, setStates] = useState<UsState[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    supabase.from('us_states').select('code, name').order('name').then(({ data }) => setStates(data ?? []));
  }, []);

  const chosen = states.find((s) => s.code === value);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return states.filter((s) => s.name.toLowerCase().startsWith(q) || s.code.toLowerCase() === q).slice(0, 6);
  }, [query, states]);

  return (
    <>
      <Field
        label={label}
        hint={hint}
        value={query || chosen?.name || ''}
        onChangeText={setQuery}
        onFocus={() => setQuery('')}
        autoCapitalize="words"
        autoComplete="off"
      />
      {matches.length ? (
        <Choices
          multi={false}
          options={matches.map((s) => ({ value: s.code, label: s.name }))}
          selected={value ? [value] : []}
          onToggle={(code) => {
            onChange(code);
            setQuery('');
          }}
        />
      ) : null}
    </>
  );
}
