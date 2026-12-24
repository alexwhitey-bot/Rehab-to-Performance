// Decides which screen a person should be on, from where they are in setup.
// Kept free of React so it can be tested on its own (routing.test.ts).
//
// Staff: sign in -> two-step sign-in -> pick or create a workspace ->
// onboarding questionnaire (once; skippable) -> home.
// Athletes and guardians: open the invitation link -> sign in -> confirm who
// they are -> their own page, which shows the one next thing to do.

export interface GateState {
  signedIn: boolean;
  hasVerifiedFactor: boolean; // an authenticator app is set up
  aal: 'aal1' | 'aal2';       // has this session passed the second step?
  orgId: string | null;       // the session's organization
  orgCount: number;           // organizations the person belongs to
  staffAnywhere: boolean;     // clinician, physician or admin in any organization
  staffHere: boolean;         // ... in the session's organization
  onboardingStarted: boolean; // questionnaire opened, saved or skipped in this organization
  pendingJoin: string | null; // an athlete or guardian invitation being opened
}

export type Destination =
  | 'sign-in'
  | 'join'
  | 'two-step/setup'
  | 'two-step/verify'
  | 'workspace/create'
  | 'workspace/choose'
  | 'onboarding'
  | 'my'
  | 'home';

export function destinationFor(s: GateState): Destination {
  if (!s.signedIn) return 'sign-in';
  if (s.pendingJoin) return 'join';
  // Staff must use two-step sign-in; athletes and guardians are offered it
  // (CLAUDE.md §19). Someone with no organization yet is about to create one,
  // which makes them staff. Anyone who turned it on is asked for their code.
  if (s.hasVerifiedFactor && s.aal !== 'aal2') return 'two-step/verify';
  if (!s.hasVerifiedFactor && (s.staffAnywhere || s.orgCount === 0)) return 'two-step/setup';
  if (!s.orgId) return s.orgCount === 0 ? 'workspace/create' : 'workspace/choose';
  if (!s.staffHere) return 'my';
  if (!s.onboardingStarted) return 'onboarding';
  return 'home';
}

// Screens a person may visit at each point. Anything else sends them to the
// destination's screen.
const ALLOWED: Record<Destination, string[]> = {
  'sign-in': ['sign-in', 'sign-up', 'invite', 'join'],
  join: ['join'],
  'two-step/setup': ['two-step', 'join'],
  'two-step/verify': ['two-step', 'join'],
  'workspace/create': ['workspace', 'invite', 'join'],
  'workspace/choose': ['workspace', 'invite', 'join'],
  onboarding: ['onboarding', 'workspace', 'invite', 'join'],
  my: ['my', 'workspace', 'two-step', 'invite', 'join'],
  home: ['(home)', 'index', 'onboarding', 'settings', 'workspace', 'invite', 'join', 'athletes', 'my'],
};

export function isAllowed(dest: Destination, firstSegment: string | undefined): boolean {
  const seg = firstSegment ?? 'index';
  return ALLOWED[dest].includes(seg);
}

export function pathFor(dest: Destination, pendingJoin: string | null = null): string {
  switch (dest) {
    case 'home':
      return '/';
    case 'onboarding':
      return '/onboarding/1';
    case 'join':
      return `/join/${pendingJoin ?? ''}`;
    default:
      return `/${dest}`;
  }
}
