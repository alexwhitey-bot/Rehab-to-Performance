// Add an athlete. The date of birth decides who gets the link: the athlete,
// or the guardian when the athlete is under 13.

import { useRouter } from 'expo-router';
import { useState } from 'react';

import { BirthDateField } from '@/components/birth-date-field';
import { LinkCard, type FreshLink } from '@/components/link-card';
import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { ageOn, isEmail, isZip, parseBirthDate, splitContact } from '@/lib/athletes';
import { supabase } from '@/lib/supabase';

export default function AddAthlete() {
  const router = useRouter();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [birth, setBirth] = useState('');
  const [email, setEmail] = useState('');
  const [contact, setContact] = useState('');
  const [street, setStreet] = useState('');
  const [zip, setZip] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<(FreshLink & { athleteId: string }) | null>(null);

  const birthIso = parseBirthDate(birth);
  const child = birthIso !== null && ageOn(birthIso) < 13;
  const guardian = splitContact(contact);
  const ready = Boolean(first.trim() && last.trim() && birthIso
    && (child ? guardian && street.trim() && isZip(zip) : isEmail(email)));

  async function add() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc('add_athlete', {
      p_first_name: first, p_last_name: last, p_date_of_birth: birthIso,
      p_athlete_email: child ? null : email.trim(),
      p_guardian_email: child ? guardian?.email : null, p_guardian_phone: child ? guardian?.phone : null,
      p_guardian_street: child ? street : null, p_guardian_zip: child ? zip : null,
    });
    setBusy(false);
    if (error) {
      setError(error.hint === 'duplicate' ? t('athletes.duplicate') : t('common.somethingWrong'));
      return;
    }
    setLink({ audience: data.audience, token: data.token, athleteId: data.athlete_id, contact: (child ? contact : email).trim() });
  }

  if (link) {
    return (
      <Screen>
        <Title>{`${first.trim()} ${last.trim()}`}</Title>
        <LinkCard link={link} />
        <Button label={t('common.done')} onPress={() => router.replace('/athletes')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{t('athletes.addTitle')}</Title>
      <Body muted>{t('athletes.addBody')}</Body>
      <Field label={t('athletes.firstName')} value={first} onChangeText={setFirst} autoCapitalize="words" autoComplete="off" />
      <Field label={t('athletes.lastName')} value={last} onChangeText={setLast} autoCapitalize="words" autoComplete="off" />
      <BirthDateField label={t('athletes.birthDate')} value={birth} onChange={setBirth} />
      {child ? (
        <>
          <Body>{t('athletes.under13')}</Body>
          <Field label={t('athletes.guardianContact')} value={contact} onChangeText={setContact} autoCapitalize="none" autoComplete="off" />
          <Field label={t('athletes.guardianStreet')} hint={t('athletes.guardianStreetHint')} value={street} onChangeText={setStreet} autoComplete="off" />
          <Field label={t('athletes.guardianZip')} value={zip} onChangeText={setZip} keyboardType="numbers-and-punctuation" maxLength={10} autoComplete="off" />
        </>
      ) : (
        <Field label={t('athletes.email')} hint={t('athletes.emailHint')} value={email} onChangeText={setEmail}
          autoCapitalize="none" keyboardType="email-address" autoComplete="off" />
      )}
      <ErrorText>{error}</ErrorText>
      <Button label={t('athletes.createLink')} onPress={add} busy={busy} disabled={!ready} />
      <Button kind="quiet" label={t('common.cancel')} onPress={() => router.replace('/athletes')} />
    </Screen>
  );
}
