/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addSport, defaultAnswers, fromRows, markAnswered, markSkipped, parseWholeNumber, standingOrdersPath, stepAt,
  stepNumber, toRows, toggle,
} from './onboarding';

const ids = { orgId: 'org-1', userId: 'user-1' };

test('defaults assume no equipment and PDF export', () => {
  const d = defaultAnswers();
  assert.deepEqual(d.equipment, []);
  assert.deepEqual(d.exportFormats, ['pdf']);
  assert.equal(d.completed, false);
});

test('five steps, numbered from 1', () => {
  assert.equal(stepNumber('setting'), 1);
  assert.equal(stepNumber('documentation'), 5);
  assert.equal(stepAt(3), 'facilities');
  assert.equal(stepAt(6), null);
});

test('checking and unchecking equipment', () => {
  assert.deepEqual(toggle(['goniometer'], 'stopwatch'), ['goniometer', 'stopwatch']);
  assert.deepEqual(toggle(['goniometer', 'stopwatch'], 'goniometer'), ['stopwatch']);
});

test('sports are trimmed and not duplicated', () => {
  assert.deepEqual(addSport(['Soccer'], '  soccer '), ['Soccer']);
  assert.deepEqual(addSport(['Soccer'], ' Ultimate   frisbee '), ['Soccer', 'Ultimate frisbee']);
  assert.deepEqual(addSport(['Soccer'], '   '), ['Soccer']);
});

test('number fields: blank is unanswered, values are capped', () => {
  assert.equal(parseWholeNumber('', 100), null);
  assert.equal(parseWholeNumber('25 athletes', 2000), 25);
  assert.equal(parseWholeNumber('9999', 480), 480);
});

test('skipping marks a step; answering it later clears the mark', () => {
  const a = markSkipped(markSkipped(defaultAnswers(), 'facilities'), 'facilities');
  assert.deepEqual(a.skippedSections, ['facilities']);
  assert.deepEqual(markAnswered(a, 'facilities').skippedSections, []);
});

test('"other" text is saved only when "Other" is picked', () => {
  const a = { ...defaultAnswers(), practiceSetting: 'clinic' as const, practiceSettingOther: 'leftover' };
  assert.equal(toRows(a, ids).settingProfile.practice_setting_other, null);
  const b = { ...defaultAnswers(), credential: 'other' as const, credentialOther: ' Athletic therapist ' };
  assert.equal(toRows(b, ids).profile.credential_other, 'Athletic therapist');
});

test('saving then loading gives back the same answers', () => {
  const a = {
    ...defaultAnswers(),
    fullName: 'Pat Example',
    credential: 'athletic_trainer' as const,
    practiceSetting: 'high_school' as const,
    sports: ['Soccer', 'Wrestling'],
    typicalCaseload: 20,
    minutesPerAthlete: 15,
    equipment: ['tape_measure', 'goniometer', 'tape_measure'],
    testingOther: 'Smartphone slow-motion video',
    exportFormats: ['pdf' as const, 'plain_text' as const],
    completed: true,
  };
  const { settingProfile, profile } = toRows(a, ids, new Date('2026-12-16T12:00:00Z'));
  assert.deepEqual(settingProfile.equipment, ['goniometer', 'tape_measure']);
  assert.equal(settingProfile.completed_at, '2026-12-16T12:00:00.000Z');
  const back = fromRows(settingProfile, profile);
  assert.deepEqual(back, { ...a, equipment: ['goniometer', 'tape_measure'] });
});

test('standing orders go in the clinician\'s own folder, with a safe file name', () => {
  const p = standingOrdersPath('org-1', 'user-1', 'Standing Orders (2026) ✓.pdf', new Date(0));
  assert.equal(p, 'org-1/user-1/0-Standing-Orders-2026-.pdf');
});
