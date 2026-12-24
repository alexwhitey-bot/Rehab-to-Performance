/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { destinationFor, isAllowed, pathFor, type GateState } from './routing';

const ready: GateState = {
  signedIn: true,
  hasVerifiedFactor: true,
  aal: 'aal2',
  orgId: 'org-a',
  orgCount: 1,
  staffAnywhere: true,
  staffHere: true,
  pendingJoin: null,
  onboardingStarted: true,
};

test('signed-out people go to sign-in', () => {
  assert.equal(destinationFor({ ...ready, signedIn: false }), 'sign-in');
});

test('staff without an authenticator app must set one up', () => {
  assert.equal(destinationFor({ ...ready, hasVerifiedFactor: false, aal: 'aal1' }), 'two-step/setup');
});

test('staff with an authenticator app must enter a code each sign-in', () => {
  assert.equal(destinationFor({ ...ready, aal: 'aal1' }), 'two-step/verify');
});

test('no organization yet: create one; several: choose one', () => {
  assert.equal(destinationFor({ ...ready, orgId: null, orgCount: 0, staffAnywhere: false, staffHere: false }), 'workspace/create');
  assert.equal(destinationFor({ ...ready, orgId: null, orgCount: 2 }), 'workspace/choose');
});

test('the questionnaire shows once per organization, then home', () => {
  assert.equal(destinationFor({ ...ready, onboardingStarted: false }), 'onboarding');
  assert.equal(destinationFor(ready), 'home');
});

test('no organization screens before two-step sign-in', () => {
  for (const seg of ['index', 'settings', 'onboarding', 'workspace']) {
    assert.equal(isAllowed('two-step/verify', seg), false, seg);
  }
});

test('once set up, settings, switching and the questionnaire are reachable', () => {
  for (const seg of ['index', 'settings', 'onboarding', 'workspace', 'invite']) {
    assert.equal(isAllowed('home', seg), true, seg);
  }
  assert.equal(isAllowed('home', 'sign-in'), false);
});

const athlete: GateState = { ...ready, hasVerifiedFactor: false, aal: 'aal1', staffAnywhere: false, staffHere: false, onboardingStarted: false };

test('athletes and guardians go to their own page without being made to set up two-step sign-in', () => {
  assert.equal(destinationFor(athlete), 'my');
  assert.equal(isAllowed('my', 'two-step'), true, 'but it is offered');
  for (const seg of ['index', 'settings', 'onboarding', 'athletes']) {
    assert.equal(isAllowed('my', seg), false, seg);
  }
});

test('an athlete who turned two-step sign-in on is asked for the code', () => {
  assert.equal(destinationFor({ ...athlete, hasVerifiedFactor: true }), 'two-step/verify');
});

test('a clinician who is also a parent elsewhere still needs two-step sign-in everywhere', () => {
  assert.equal(destinationFor({ ...athlete, staffAnywhere: true }), 'two-step/setup');
  assert.equal(destinationFor({ ...athlete, staffAnywhere: true, hasVerifiedFactor: true, aal: 'aal2' }), 'my');
});

test('an invitation being opened comes first once signed in', () => {
  const s = { ...athlete, orgId: null, orgCount: 0, pendingJoin: 'abc' };
  assert.equal(destinationFor(s), 'join');
  assert.equal(pathFor('join', 'abc'), '/join/abc');
  assert.equal(destinationFor({ ...s, signedIn: false }), 'sign-in');
});
