// Plain logic for athletes, invitations and consent, kept free of React so it
// can be tested (athletes.test.ts). The database enforces every rule itself;
// this only decides what to show.

export type ConsentAudience = 'guardian' | 'athlete_minor' | 'athlete_adult' | 'takeover';
export type ConsentKind =
  | 'app_use' | 'messaging' | 'status_sharing' | 'outcomes_data' | 'athlete_agreement' | 'guardian_access';

export interface ConsentItem {
  kind: ConsentKind;
  required: boolean;
  label: string;
  text: string;
}

export interface ConsentDocument {
  id: string;
  audience: ConsentAudience;
  version: number;
  title: string;
  sections: { heading?: string; body?: string; bullets?: string[] }[];
  items: ConsentItem[];
  closing: { heading?: string; body?: string }[];
}

export interface ConsentRecord {
  id: number;
  kind: ConsentKind;
  decision: 'granted' | 'declined' | 'withdrawn';
  document_id: string;
  signer_user_id: string;
  relationship: 'parent' | 'legal_guardian' | null;
  signature: string | null;
  org_name: string;
  athlete_name: string;
  signed_at: string;
}

export interface MyAthlete {
  athlete_id: string;
  capacity: 'athlete' | 'guardian';
  first_name: string;
  last_name: string;
  org_name: string;
  state_name: string;
  age: number;
  guardian_name: string | null;
  audience: ConsentAudience | null;
  next_step: 'sign' | 'wait_for_guardian' | 'guardian_ended' | 'none';
  is_open: boolean;
}

export interface ListedAthlete {
  athlete_id: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  is_minor: boolean;
  under_13: boolean;
  has_login: boolean;
  status: string;
  invitation_id: string | null;
  invitation_audience: 'athlete' | 'guardian' | null;
  contact_email: string | null;
  contact_phone: string | null;
  guardian_name: string | null;
  shares_status: boolean;
  allows_messaging: boolean;
}

// Statuses where the clinician has something to do, as opposed to waiting on
// someone else. These sort to the top of the list.
const CLINICIAN_ACTS = [
  'guardian_link_needed', 'details_check', 'link_expired', 'guardian_missing', 'athlete_missing', 'consent_withdrawn',
];

export function needsClinician(a: ListedAthlete): boolean {
  return CLINICIAN_ACTS.includes(a.status);
}

export function sortForClinician(list: readonly ListedAthlete[]): ListedAthlete[] {
  const rank = (a: ListedAthlete) => (needsClinician(a) ? 0 : a.status === 'ready' ? 2 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

// ---------------------------------------------------------------------------
// Dates typed as MM/DD/YYYY, stored as YYYY-MM-DD
// ---------------------------------------------------------------------------

// Adds the slashes while typing ("03152011" -> "03/15/2011"). Someone who
// types their own slashes ("3/5/2011") gets the zeros filled in.
export function formatDateTyping(raw: string): string {
  const parts = [''];
  for (const c of raw) {
    const i = parts.length - 1;
    if (/\d/.test(c)) {
      if (parts[i].length < (i < 2 ? 2 : 4)) parts[i] += c;
      else if (i < 2) parts.push(c);
    } else if (c === '/' && i < 2 && parts[i]) {
      parts[i] = parts[i].padStart(2, '0');
      parts.push('');
    }
  }
  return parts.join('/');
}

export function parseBirthDate(typed: string, today = new Date()): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(typed.trim());
  if (!m) return null;
  const [month, day, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  if (year < 1901 || date > today) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function showBirthDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

export function ageOn(isoBirth: string, today = new Date()): number {
  const [y, m, d] = isoBirth.split('-').map(Number);
  const hadBirthday = today.getMonth() + 1 > m || (today.getMonth() + 1 === m && today.getDate() >= d);
  return today.getFullYear() - y - (hadBirthday ? 0 : 1);
}

export const isEmail = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());
export const isPhone = (s: string) => /^\d{10,15}$/.test(s.replace(/\D/g, ''));
export const isZip = (s: string) => /^\d{5}(-\d{4})?$/.test(s.trim());

// One box takes either an email or a phone number.
export function splitContact(s: string): { email: string | null; phone: string | null } | null {
  if (isEmail(s)) return { email: s.trim(), phone: null };
  if (!s.includes('@') && isPhone(s)) return { email: null, phone: s.replace(/\D/g, '') };
  return null;
}

// ---------------------------------------------------------------------------
// Consent
// ---------------------------------------------------------------------------

// Fills in the [bracketed] words in the consent wording.
export function fillWording(
  text: string, v: { org: string; age?: number; state?: string; guardian?: string | null },
): string {
  return text
    .replaceAll('[Organization name]', v.org)
    .replaceAll('[age]', v.age === undefined ? '' : String(v.age))
    .replaceAll('[State]', v.state ?? '')
    .replaceAll('[Guardian name]', v.guardian || 'your parent or guardian');
}

// The latest answer for each choice. Records are never edited, so the newest
// row for a choice is the one that counts.
export function latestByKind(records: readonly ConsentRecord[]): Partial<Record<ConsentKind, ConsentRecord>> {
  const out: Partial<Record<ConsentKind, ConsentRecord>> = {};
  for (const r of records) {
    const seen = out[r.kind];
    if (!seen || r.id > seen.id) out[r.kind] = r;
  }
  return out;
}

// Boxes start empty the first time. When someone changes or takes over
// consent they start from the current choices, except the choice to keep a
// guardian's access, which is always made fresh.
export function startingChoices(
  items: readonly ConsentItem[], latest: Partial<Record<ConsentKind, ConsentRecord>>,
): Partial<Record<ConsentKind, boolean>> {
  return Object.fromEntries(items.map((i) => [i.kind, latest[i.kind]?.decision === 'granted']));
}

export function canSign(
  items: readonly ConsentItem[], choices: Partial<Record<ConsentKind, boolean>>, signature: string,
): boolean {
  return signature.trim().length >= 2 && items.every((i) => !i.required || choices[i.kind] === true);
}
