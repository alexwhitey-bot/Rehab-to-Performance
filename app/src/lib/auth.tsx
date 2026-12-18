// Who is signed in, whether they passed two-step sign-in, which organization
// the session is working in, and whether they've started the questionnaire.

import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { readClaims, type SessionClaims } from './claims';
import type { GateState } from './routing';
import { supabase } from './supabase';

export interface OrgSummary {
  org_id: string;
  name: string;
  kind: 'organization' | 'individual' | 'solo';
  roles: string[];
  is_current: boolean;
  archived: boolean; // account closed: read-only
}

interface AuthValue {
  loading: boolean;
  session: Session | null;
  claims: SessionClaims;
  gate: GateState;
  orgs: OrgSummary[];
  currentOrg: OrgSummary | null;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  markOnboardingStarted: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

const signedOutGate: GateState = {
  signedIn: false,
  hasVerifiedFactor: false,
  aal: 'aal1',
  orgId: null,
  orgCount: 0,
  onboardingStarted: false,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [gate, setGate] = useState<GateState>(signedOutGate);
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s) {
      setGate(signedOutGate);
      setOrgs([]);
      setLoading(false);
      return;
    }
    const claims = readClaims(s.access_token);
    const [factors, aal] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    const hasVerifiedFactor = (factors.data?.totp ?? []).some((f) => f.status === 'verified');
    const level = aal.data?.currentLevel === 'aal2' ? 'aal2' : 'aal1';

    let orgList: OrgSummary[] = [];
    let onboardingStarted = false;
    if (level === 'aal2') {
      const { data } = await supabase.rpc('my_organizations');
      orgList = (data ?? []) as OrgSummary[];
      if (claims.org_id) {
        const { count } = await supabase
          .from('setting_profiles')
          .select('user_id', { count: 'exact', head: true })
          .eq('user_id', s.user.id);
        onboardingStarted = (count ?? 0) > 0;
      }
    }

    setOrgs(orgList);
    setGate({
      signedIn: true,
      hasVerifiedFactor,
      aal: level,
      orgId: claims.org_id ?? null,
      orgCount: orgList.length,
      onboardingStarted,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      // Run outside the auth callback, as Supabase recommends.
      setTimeout(() => load(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.refreshSession();
    await load(data.session);
  }, [load]);

  // Switching gives the session a new token scoped to the new organization
  // (the database writes the audit row). Screens re-mount on the change, so
  // nothing from the old organization stays on screen.
  const switchOrganization = useCallback(
    async (orgId: string) => {
      const { error } = await supabase.rpc('switch_organization', { p_org_id: orgId });
      if (error) throw error;
      await refresh();
    },
    [refresh],
  );

  const markOnboardingStarted = useCallback(() => setGate((g) => ({ ...g, onboardingStarted: true })), []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const value = useMemo<AuthValue>(() => {
    const claims = readClaims(session?.access_token);
    const currentOrg = orgs.find((o) => o.org_id === claims.org_id) ?? null;
    return {
      loading,
      session,
      claims,
      gate,
      orgs,
      currentOrg,
      isAdmin: currentOrg?.roles.includes('org_admin') ?? false,
      refresh,
      switchOrganization,
      markOnboardingStarted,
      signOut,
    };
  }, [loading, session, gate, orgs, refresh, switchOrganization, markOnboardingStarted, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
