// Decides which screen a person should be on, from where they are in setup.
// Kept free of React so it can be tested on its own (routing.test.ts).
//
// Order: sign in -> two-step sign-in -> pick or create a workspace ->
// onboarding questionnaire (once; skippable) -> home.

export interface GateState {
  signedIn: boolean;
  hasVerifiedFactor: boolean; // an authenticator app is set up
  aal: 'aal1' | 'aal2';       // has this session passed the second step?
  orgId: string | null;       // the session's organization
  orgCount: number;           // organizations the person belongs to
  onboardingStarted: boolean; // questionnaire opened, saved or skipped in this organization
}

export type Destination =
  | 'sign-in'
  | 'two-step/setup'
  | 'two-step/verify'
  | 'workspace/create'
  | 'workspace/choose'
  | 'onboarding'
  | 'home';

export function destinationFor(s: GateState): Destination {
  if (!s.signedIn) return 'sign-in';
  // In step 1 everyone who signs in is staff (clinician, physician or admin),
  // and staff must use two-step sign-in (CLAUDE.md §19). Athletes and
  // guardians arrive in step 2, where it becomes optional for them.
  if (!s.hasVerifiedFactor) return 'two-step/setup';
  if (s.aal !== 'aal2') return 'two-step/verify';
  if (!s.orgId) return s.orgCount === 0 ? 'workspace/create' : 'workspace/choose';
  if (!s.onboardingStarted) return 'onboarding';
  return 'home';
}

// Screens a person may visit at each point. Anything else sends them to the
// destination's screen.
const ALLOWED: Record<Destination, string[]> = {
  'sign-in': ['sign-in', 'sign-up', 'invite'],
  'two-step/setup': ['two-step'],
  'two-step/verify': ['two-step'],
  'workspace/create': ['workspace', 'invite'],
  'workspace/choose': ['workspace', 'invite'],
  onboarding: ['onboarding', 'workspace', 'invite'],
  home: ['(home)', 'index', 'onboarding', 'settings', 'workspace', 'invite'],
};

export function isAllowed(dest: Destination, firstSegment: string | undefined): boolean {
  const seg = firstSegment ?? 'index';
  return ALLOWED[dest].includes(seg);
}

export function pathFor(dest: Destination): string {
  switch (dest) {
    case 'home':
      return '/';
    case 'onboarding':
      return '/onboarding/1';
    default:
      return `/${dest}`;
  }
}
