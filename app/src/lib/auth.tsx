// Who is signed in, whether they passed two-step sign-in, which organization
// the session is working in, and whether they've started the questionnaire.

import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { readClaims, type SessionClaims } from './claims';
import type { GateState } from './routing';
import { readPendingJoin, savePendingJoin } from './pending-join';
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
  seesAthletes: boolean; // clinician or team physician, with an athlete list
  isClinician: boolean;
  refresh: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  markOnboardingStarted: () => void;
  setPendingJoin: (token: string | null) => Promise<void>;
  signOut: (opts?: { keepInvitation?: boolean }) => Promise<void>;
}

const STAFF_ROLES = ['org_admin', 'clinician', 'team_physician'];
const isStaff = (roles: readonly string[] | undefined) => (roles ?? []).some((r) => STAFF_ROLES.includes(r));

const AuthContext = createContext<AuthValue | null>(null);

const signedOutGate: GateState = {
  signedIn: false,
  hasVerifiedFactor: false,
  aal: 'aal1',
  orgId: null,
  orgCount: 0,
  staffAnywhere: false,
  staffHere: false,
  onboardingStarted: false,
  pendingJoin: null,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [gate, setGate] = useState<GateState>(signedOutGate);
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    const pendingJoin = await readPendingJoin();
    if (!s) {
      setGate({ ...signedOutGate, pendingJoin });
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

    // Names and roles only; the database shows nothing from inside an
    // organization to staff until they pass two-step sign-in.
    const { data } = await supabase.rpc('my_organizations');
    const orgList = (data ?? []) as OrgSummary[];
    const staffHere = isStaff(orgList.find((o) => o.org_id === claims.org_id)?.roles);
    let onboardingStarted = false;
    if (level === 'aal2' && staffHere) {
      const { count } = await supabase
        .from('setting_profiles')
        .select('user_id', { count: 'exact', head: true })
        .eq('user_id', s.user.id);
      onboardingStarted = (count ?? 0) > 0;
    }

    setOrgs(orgList);
    setGate({
      signedIn: true,
      hasVerifiedFactor,
      aal: level,
      orgId: claims.org_id ?? null,
      orgCount: orgList.length,
      staffAnywhere: orgList.some((o) => isStaff(o.roles)),
      staffHere,
      onboardingStarted,
      pendingJoin,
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

  const setPendingJoin = useCallback(async (token: string | null) => {
    await savePendingJoin(token);
    setGate((g) => (g.pendingJoin === token ? g : { ...g, pendingJoin: token }));
  }, []);

  const signOut = useCallback(async (opts: { keepInvitation?: boolean } = {}) => {
    if (!opts.keepInvitation) await savePendingJoin(null);
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  const value = useMemo<AuthValue>(() => {
    const claims = readClaims(session?.access_token);
    const currentOrg = orgs.find((o) => o.org_id === claims.org_id) ?? null;
    const roles = currentOrg?.roles ?? [];
    return {
      loading,
      session,
      claims,
      gate,
      orgs,
      currentOrg,
      isAdmin: roles.includes('org_admin'),
      isClinician: roles.includes('clinician') && currentOrg?.kind !== 'solo',
      seesAthletes: (roles.includes('clinician') || roles.includes('team_physician')) && currentOrg?.kind !== 'solo',
      refresh,
      switchOrganization,
      markOnboardingStarted,
      setPendingJoin,
      signOut,
    };
  }, [loading, session, gate, orgs, refresh, switchOrganization, markOnboardingStarted, setPendingJoin, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
