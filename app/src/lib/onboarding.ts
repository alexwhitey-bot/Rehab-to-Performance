// The onboarding questionnaire (CLAUDE.md §4) as plain data and functions, so
// the screens stay thin and the logic can be tested (onboarding.test.ts).
// Saved as the clinician's Equipment & Setting Profile, one per organization.

export const CREDENTIALS = ['athletic_trainer', 'physical_therapist', 'sc_coach', 'personal_trainer', 'other'] as const;
export type Credential = (typeof CREDENTIALS)[number];

export const PRACTICE_SETTINGS = [
  'high_school', 'college', 'pro', 'clinic', 'military', 'performing_arts', 'industrial', 'private_practice', 'other',
] as const;
export type PracticeSetting = (typeof PRACTICE_SETTINGS)[number];

export const EXPORT_FORMATS = ['pdf', 'plain_text', 'spreadsheet'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

// Quick picks for the sports list. Anyone can add a sport not listed.
export const COMMON_SPORTS = [
  'Football', 'Soccer', 'Basketball', 'Baseball', 'Softball', 'Volleyball', 'Track and field',
  'Cross country', 'Wrestling', 'Lacrosse', 'Ice hockey', 'Swimming and diving', 'Tennis', 'Golf',
  'Gymnastics', 'Cheer and dance',
] as const;

export const STEPS = ['setting', 'caseload', 'facilities', 'equipment', 'documentation'] as const;
export type StepId = (typeof STEPS)[number];

export interface Answers {
  fullName: string;
  credential: Credential | null;
  credentialOther: string;
  practiceSetting: PracticeSetting | null;
  practiceSettingOther: string;
  sports: string[];
  typicalCaseload: number | null;
  minutesPerAthlete: number | null;
  equipment: string[]; // equipment_catalog codes, all three categories
  facilityOther: string;
  testingOther: string;
  treatmentOther: string;
  documentationSystem: string;
  exportFormats: ExportFormat[];
  standingOrdersPath: string | null;
  skippedSections: StepId[];
  completed: boolean;
}

// Smart defaults: nothing assumed about equipment (CLAUDE.md §2 "works in
// any setting"); PDF export because every records system can take it.
export function defaultAnswers(): Answers {
  return {
    fullName: '',
    credential: null,
    credentialOther: '',
    practiceSetting: null,
    practiceSettingOther: '',
    sports: [],
    typicalCaseload: null,
    minutesPerAthlete: null,
    equipment: [],
    facilityOther: '',
    testingOther: '',
    treatmentOther: '',
    documentationSystem: '',
    exportFormats: ['pdf'],
    standingOrdersPath: null,
    skippedSections: [],
    completed: false,
  };
}

export function toggle<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function addSport(sports: readonly string[], raw: string): string[] {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 60) return [...sports];
  if (sports.some((s) => s.toLowerCase() === name.toLowerCase())) return [...sports];
  return [...sports, name];
}

// Parse a number field; blank means "not answered".
export function parseWholeNumber(raw: string, max: number): number | null {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return null;
  return Math.min(Number(digits), max);
}

export function stepNumber(id: StepId): number {
  return STEPS.indexOf(id) + 1;
}

export function stepAt(n: number): StepId | null {
  return STEPS[n - 1] ?? null;
}

// Skipping a step records it so the app can remind gently later; answering it
// later clears the mark.
export function markSkipped(a: Answers, id: StepId): Answers {
  return { ...a, skippedSections: a.skippedSections.includes(id) ? a.skippedSections : [...a.skippedSections, id] };
}

export function markAnswered(a: Answers, id: StepId): Answers {
  return { ...a, skippedSections: a.skippedSections.filter((s) => s !== id) };
}

// ---------------------------------------------------------------------------
// Conversion to and from the database rows
// ---------------------------------------------------------------------------

export interface SettingProfileRow {
  org_id: string;
  user_id: string;
  practice_setting: PracticeSetting | null;
  practice_setting_other: string | null;
  sports: string[];
  typical_caseload: number | null;
  minutes_per_athlete: number | null;
  equipment: string[];
  facility_other: string | null;
  testing_other: string | null;
  treatment_other: string | null;
  documentation_system: string | null;
  export_formats: ExportFormat[];
  standing_orders_path: string | null;
  skipped_sections: string[];
  completed_at: string | null;
}

export interface ProfileRow {
  full_name: string | null;
  credential: Credential | null;
  credential_other: string | null;
}

const blankToNull = (s: string) => (s.trim() ? s.trim() : null);

export function toRows(a: Answers, ids: { orgId: string; userId: string }, now = new Date()) {
  const settingProfile: SettingProfileRow = {
    org_id: ids.orgId,
    user_id: ids.userId,
    practice_setting: a.practiceSetting,
    practice_setting_other: a.practiceSetting === 'other' ? blankToNull(a.practiceSettingOther) : null,
    sports: a.sports,
    typical_caseload: a.typicalCaseload,
    minutes_per_athlete: a.minutesPerAthlete,
    equipment: [...new Set(a.equipment)].sort(),
    facility_other: blankToNull(a.facilityOther),
    testing_other: blankToNull(a.testingOther),
    treatment_other: blankToNull(a.treatmentOther),
    documentation_system: blankToNull(a.documentationSystem),
    export_formats: a.exportFormats.length ? a.exportFormats : ['pdf'],
    standing_orders_path: a.standingOrdersPath,
    skipped_sections: a.skippedSections,
    completed_at: a.completed ? now.toISOString() : null,
  };
  const profile: ProfileRow = {
    full_name: blankToNull(a.fullName),
    credential: a.credential,
    credential_other: a.credential === 'other' ? blankToNull(a.credentialOther) : null,
  };
  return { settingProfile, profile };
}

export function fromRows(sp: Partial<SettingProfileRow> | null, p: Partial<ProfileRow> | null): Answers {
  const d = defaultAnswers();
  return {
    fullName: p?.full_name ?? d.fullName,
    credential: p?.credential ?? d.credential,
    credentialOther: p?.credential_other ?? d.credentialOther,
    practiceSetting: sp?.practice_setting ?? d.practiceSetting,
    practiceSettingOther: sp?.practice_setting_other ?? d.practiceSettingOther,
    sports: sp?.sports ?? d.sports,
    typicalCaseload: sp?.typical_caseload ?? d.typicalCaseload,
    minutesPerAthlete: sp?.minutes_per_athlete ?? d.minutesPerAthlete,
    equipment: sp?.equipment ?? d.equipment,
    facilityOther: sp?.facility_other ?? d.facilityOther,
    testingOther: sp?.testing_other ?? d.testingOther,
    treatmentOther: sp?.treatment_other ?? d.treatmentOther,
    documentationSystem: sp?.documentation_system ?? d.documentationSystem,
    exportFormats: sp?.export_formats ?? d.exportFormats,
    standingOrdersPath: sp?.standing_orders_path ?? d.standingOrdersPath,
    skippedSections: (sp?.skipped_sections ?? []).filter((s): s is StepId => (STEPS as readonly string[]).includes(s)),
    completed: Boolean(sp?.completed_at),
  };
}

// Where a standing-orders file goes: its own folder per organization and
// person, which the storage rules enforce.
export function standingOrdersPath(orgId: string, userId: string, fileName: string, now = new Date()): string {
  const safe = fileName.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'file';
  return `${orgId}/${userId}/${now.getTime()}-${safe}`;
}
