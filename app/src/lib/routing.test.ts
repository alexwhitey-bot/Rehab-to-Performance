/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { destinationFor, isAllowed, type GateState } from './routing';

const ready: GateState = {
  signedIn: true,
  hasVerifiedFactor: true,
  aal: 'aal2',
  orgId: 'org-a',
  orgCount: 1,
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
  assert.equal(destinationFor({ ...ready, orgId: null, orgCount: 0 }), 'workspace/create');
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
