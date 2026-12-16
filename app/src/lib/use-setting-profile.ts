// Loads and saves the questionnaire answers for the session's organization.

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from './auth';
import { defaultAnswers, fromRows, toRows, type Answers } from './onboarding';
import { supabase } from './supabase';

export interface CatalogItem {
  code: string;
  category: 'facility' | 'testing' | 'treatment';
  label: string;
}

export function useSettingProfile() {
  const { session, claims, markOnboardingStarted } = useAuth();
  const [answers, setAnswers] = useState<Answers>(defaultAnswers());
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [orgState, setOrgState] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const userId = session?.user.id;
  const orgId = claims.org_id;

  useEffect(() => {
    if (!userId || !orgId) return;
    (async () => {
      const [sp, p, cat, org] = await Promise.all([
        supabase.from('setting_profiles').select('*').eq('user_id', userId).maybeSingle(),
        supabase.from('profiles').select('full_name, credential, credential_other').eq('user_id', userId).maybeSingle(),
        supabase.from('equipment_catalog').select('code, category, label').eq('active', true).order('sort_order'),
        supabase.from('organizations').select('state_code').eq('id', orgId).maybeSingle(),
      ]);
      setAnswers(fromRows(sp.data, p.data));
      setCatalog((cat.data ?? []) as CatalogItem[]);
      setOrgState(org.data?.state_code ?? null);
      setLoaded(true);
    })();
  }, [userId, orgId]);

  const save = useCallback(
    async (next: Answers) => {
      if (!userId || !orgId) throw new Error('Not signed in');
      const { settingProfile, profile } = toRows(next, { orgId, userId });
      const [a, b] = await Promise.all([
        supabase.from('setting_profiles').upsert(settingProfile, { onConflict: 'org_id,user_id' }),
        supabase.from('profiles').update(profile).eq('user_id', userId),
      ]);
      if (a.error) throw a.error;
      if (b.error) throw b.error;
      setAnswers(next);
      markOnboardingStarted();
    },
    [userId, orgId, markOnboardingStarted],
  );

  const saveOrgState = useCallback(
    async (code: string) => {
      if (!orgId) return;
      const { error } = await supabase.from('organizations').update({ state_code: code }).eq('id', orgId);
      if (error) throw error;
      setOrgState(code);
    },
    [orgId],
  );

  return { answers, setAnswers, catalog, orgState, saveOrgState, save, loaded, orgId, userId };
}
