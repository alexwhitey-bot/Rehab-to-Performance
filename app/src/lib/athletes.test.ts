/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ageOn, canSign, fillWording, formatDateTyping, latestByKind, parseBirthDate, showBirthDate, sortForClinician,
  splitContact, startingChoices, type ConsentItem, type ConsentRecord, type ListedAthlete,
} from './athletes';

const today = new Date(2026, 11, 24);

test('birth dates: real dates only, never in the future', () => {
  assert.equal(parseBirthDate('03/15/2011', today), '2011-03-15');
  assert.equal(parseBirthDate('3/5/2011', today), '2011-03-05');
  for (const bad of ['02/30/2011', '13/01/2011', '2011-03-15', '12/25/2026', '01/01/1850', '']) {
    assert.equal(parseBirthDate(bad, today), null, bad);
  }
  assert.equal(showBirthDate('2011-03-05'), '03/05/2011');
});

test('slashes appear while typing', () => {
  assert.equal(formatDateTyping('03152011'), '03/15/2011');
  assert.equal(formatDateTyping('031'), '03/1');
  assert.equal(formatDateTyping('3/5/2011'), '03/05/2011');
  assert.equal(formatDateTyping('03/15/20119'), '03/15/2011');
  assert.equal(formatDateTyping('03/1'), '03/1');
  // One key at a time, the way people really type.
  const type = (keys: string) => [...keys].reduce((shown, key) => formatDateTyping(shown + key), '');
  for (const keys of ['03152011', '03/15/2011', '3/15/2011']) assert.equal(type(keys), '03/15/2011', keys);
  assert.equal(type('12/5/2011'), '12/05/2011');
});

test('age changes on the birthday', () => {
  assert.equal(ageOn('2013-12-24', today), 13);
  assert.equal(ageOn('2013-12-25', today), 12);
});

test('one contact box takes an email or a phone number', () => {
  assert.deepEqual(splitContact(' pat@example.test '), { email: 'pat@example.test', phone: null });
  assert.deepEqual(splitContact('(216) 555-0100'), { email: null, phone: '2165550100' });
  assert.equal(splitContact('555-0100'), null);
  assert.equal(splitContact('pat@'), null);
});

test('consent wording is filled in', () => {
  assert.equal(fillWording("You're now [age] in [State]. [Guardian name] / [Organization name]", { org: 'Lakeside', age: 18, state: 'Ohio', guardian: 'Pat' }),
    "You're now 18 in Ohio. Pat / Lakeside");
});

const items: ConsentItem[] = [
  { kind: 'app_use', required: true, label: '', text: '' },
  { kind: 'messaging', required: false, label: '', text: '' },
];
const record = (id: number, kind: ConsentRecord['kind'], decision: ConsentRecord['decision']) => ({ id, kind, decision }) as ConsentRecord;

test('the newest record for each choice counts, whatever order they arrive in', () => {
  const latest = latestByKind([record(3, 'messaging', 'withdrawn'), record(1, 'app_use', 'granted'), record(2, 'messaging', 'granted')]);
  assert.deepEqual(startingChoices(items, latest), { app_use: true, messaging: false });
  assert.deepEqual(startingChoices(items, {}), { app_use: false, messaging: false }, 'boxes start empty');
});

test('signing needs the required box and a typed name', () => {
  assert.equal(canSign(items, { app_use: true }, 'Pat Fake'), true);
  assert.equal(canSign(items, { app_use: false, messaging: true }, 'Pat Fake'), false);
  assert.equal(canSign(items, { app_use: true }, ' '), false);
});

test('athletes who need the clinician come first, ready ones last', () => {
  const a = (status: string) => ({ status }) as ListedAthlete;
  assert.deepEqual(sortForClinician([a('ready'), a('waiting_guardian'), a('guardian_link_needed')]).map((x) => x.status),
    ['guardian_link_needed', 'waiting_guardian', 'ready']);
});
