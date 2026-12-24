// Opening an athlete's or guardian's invitation link. The link is remembered
// through sign-up and sign-in, then the person confirms who they are.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { BirthDateField } from '@/components/birth-date-field';
import { Body, Button, Choices, ErrorText, Field, Loading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { isZip, parseBirthDate, splitContact } from '@/lib/athletes';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Relationship = 'parent' | 'legal_guardian';
interface Opened {
  status: string;
  audience?: 'athlete' | 'guardian';
  org_name?: string;
}

const PROBLEMS: Record<string, string> = {
  invalid: 'join.invalid',
  wrong_email: 'join.wrongEmail',
  locked: 'join.locked',
};

export default function Join() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { gate, setPendingJoin, refresh, signOut } = useAuth();
  const router = useRouter();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [birth, setBirth] = useState('');
  const [relationship, setRelationship] = useState<Relationship | null>(null);
  const [needsGuardian, setNeedsGuardian] = useState(false);
  const [contact, setContact] = useState('');
  const [street, setStreet] = useState('');
  const [zip, setZip] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Remember the link only for people who still have to sign in. Saving it
  // again after joining would send them back to a used link.
  useEffect(() => {
    if (token && !gate.signedIn) setPendingJoin(token);
  }, [token, gate.signedIn, setPendingJoin]);

  useEffect(() => {
    if (!gate.signedIn || !token) return;
    supabase.rpc('open_invitation', { p_token: token })
      .then(({ data, error }) => setOpened(error ? { status: 'invalid' } : (data as Opened)));
  }, [gate.signedIn, token]);

  async function leave() {
    await setPendingJoin(null);
    router.replace('/');
  }

  if (!gate.signedIn) {
    return (
      <Screen>
        <Body muted>{t('appName')}</Body>
        <Title>{t('join.signedOutTitle')}</Title>
        <Body>{t('join.signedOutBody')}</Body>
        <Button label={t('signUp.submit')} onPress={() => router.push('/sign-up')} />
        <Button kind="secondary" label={t('signUp.haveAccount')} onPress={() => router.push('/sign-in')} />
      </Screen>
    );
  }
  if (!opened) return <Loading />;
  if (opened.status !== 'ok') {
    return (
      <Screen>
        <Title>{t('join.signedOutTitle')}</Title>
        <ErrorText>{t(PROBLEMS[opened.status] ?? 'join.invalid')}</ErrorText>
        {opened.status === 'wrong_email' ? (
          <Button label={t('common.signOut')} onPress={async () => {
            await setPendingJoin(token);
            await signOut({ keepInvitation: true });
          }} />
        ) : null}
        <Button kind="secondary" label={t('join.leave')} onPress={leave} />
      </Screen>
    );
  }

  const org = opened.org_name ?? '';
  const birthIso = parseBirthDate(birth);
  const guardian = splitContact(contact);

  async function submit(fn: string, args: object) {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(false);
    const status = error ? 'error' : (data as { status: string }).status;
    switch (status) {
      case 'joined':
        await setPendingJoin(null);
        await refresh(); // new token for this organization; the gate opens their page
        router.replace('/my');
        return;
      case 'guardian_needed':
        setNeedsGuardian(true);
        return;
      case 'no_match':
        setNeedsGuardian(false);
        setError(t('join.noMatch'));
        return;
      case 'guardian_is_athlete':
        setError(t(opened?.audience === 'guardian' ? 'join.guardianIsAthlete' : 'join.ownContact'));
        return;
      case 'error':
        setError(t('common.somethingWrong'));
        return;
      default:
        setOpened({ status });
    }
  }

  const acceptAthlete = () => submit('accept_athlete_invitation', {
    p_token: token, p_first_name: first, p_last_name: last, p_date_of_birth: birthIso,
    ...(needsGuardian ? {
      p_guardian_email: guardian?.email, p_guardian_phone: guardian?.phone, p_guardian_street: street, p_guardian_zip: zip,
    } : {}),
  });

  if (opened.audience === 'athlete') {
    return needsGuardian ? (
      <Screen>
        <Title>{t('join.guardianNeededTitle')}</Title>
        <Body>{t('join.guardianNeededBody')}</Body>
        <Field key="contact" label={t('join.contact')} value={contact} onChangeText={setContact} autoCapitalize="none" autoComplete="off" />
        <Field key="street" label={t('join.street')} value={street} onChangeText={setStreet} autoComplete="street-address" />
        <Field key="zip" label={t('join.zip')} value={zip} onChangeText={setZip} keyboardType="numbers-and-punctuation" maxLength={10} />
        <ErrorText>{error}</ErrorText>
        <Button label={t('join.finish')} onPress={acceptAthlete} busy={busy} disabled={!guardian || !street.trim() || !isZip(zip)} />
        <Button kind="quiet" label={t('common.back')} onPress={() => setNeedsGuardian(false)} />
      </Screen>
    ) : (
      <Screen>
        <Title>{t('join.athleteTitle', { org })}</Title>
        <Body>{t('join.athleteBody')}</Body>
        <Field key="first" label={t('athletes.firstName')} value={first} onChangeText={setFirst} autoComplete="given-name" />
        <Field key="last" label={t('athletes.lastName')} value={last} onChangeText={setLast} autoComplete="family-name" />
        <BirthDateField key="birth" label={t('athletes.birthDate')} value={birth} onChange={setBirth} />
        <ErrorText>{error}</ErrorText>
        <Button label={t('join.next')} onPress={acceptAthlete} busy={busy} disabled={!first.trim() || !last.trim() || !birthIso} />
        <Button kind="quiet" label={t('join.leave')} onPress={leave} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{t('join.guardianTitle')}</Title>
      <Body>{t('join.guardianBody', { org })}</Body>
      <Choices<Relationship> multi={false} label={t('join.relationship')} selected={relationship ? [relationship] : []}
        onToggle={setRelationship}
        options={(['parent', 'legal_guardian'] as const).map((r) => ({ value: r, label: t(`join.${r}`) }))} />
      <Field label={t('join.athleteFirst')} value={first} onChangeText={setFirst} autoComplete="off" />
      <Field label={t('join.athleteLast')} value={last} onChangeText={setLast} autoComplete="off" />
      <BirthDateField label={t('join.athleteBirth')} value={birth} onChange={setBirth} />
      <Field label={t('join.ownStreet')} value={street} onChangeText={setStreet} autoComplete="street-address" />
      <Field label={t('join.ownZip')} value={zip} onChangeText={setZip} keyboardType="numbers-and-punctuation" maxLength={10} autoComplete="postal-code" />
      <ErrorText>{error}</ErrorText>
      <Button label={t('join.next')} busy={busy}
        disabled={!relationship || !first.trim() || !last.trim() || !birthIso || !street.trim() || !isZip(zip)}
        onPress={() => submit('accept_guardian_invitation', {
          p_token: token, p_relationship: relationship, p_athlete_first_name: first, p_athlete_last_name: last,
          p_athlete_date_of_birth: birthIso, p_street: street, p_zip: zip,
        })} />
      <Button kind="quiet" label={t('join.leave')} onPress={leave} />
    </Screen>
  );
}
