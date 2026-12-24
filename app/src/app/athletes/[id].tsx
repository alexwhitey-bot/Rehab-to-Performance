// One athlete: where consent stands, and the one thing to do about it.
// Less common actions stay folded until tapped.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { BirthDateField } from '@/components/birth-date-field';
import { LinkCard, type FreshLink } from '@/components/link-card';
import { Body, Button, Card, ErrorText, Field, Heading, Loading, Screen, Tag, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { ageOn, isEmail, isZip, needsClinician, parseBirthDate, showBirthDate, splitContact, type ListedAthlete } from '@/lib/athletes';
import { supabase } from '@/lib/supabase';

type Panel = 'guardian' | 'email' | 'correct' | 'remove' | null;

export default function AthleteDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { isClinician } = useAuth();
  const [athlete, setAthlete] = useState<ListedAthlete | null>(null);
  const [link, setLink] = useState<FreshLink | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [form, setForm] = useState({ contact: '', street: '', zip: '', email: '', first: '', last: '', birth: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('athlete_list');
    const found = ((data ?? []) as ListedAthlete[]).find((a) => a.athlete_id === id);
    if (!found) router.replace('/athletes');
    else setAthlete(found);
  }, [id, router]);

  useEffect(() => {
    load();
  }, [load]);

  if (!athlete) return <Loading />;
  const a = athlete;
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const contact = a.contact_email ?? a.contact_phone ?? '';
  const confirmed = a.has_login || a.guardian_name !== null;
  const guardian = splitContact(form.contact);

  function open(p: Panel) {
    setError(null);
    setSaved(false);
    setPanel(p);
    if (p === 'correct') setForm((f) => ({ ...f, first: a.first_name, last: a.last_name, birth: showBirthDate(a.date_of_birth) }));
  }

  // Every action ends the same way: show the new link if there is one, then
  // reload the athlete.
  async function run(fn: string, args: object, made?: Omit<FreshLink, 'token'>) {
    setBusy(true);
    setError(null);
    setSaved(false);
    const { data, error } = await supabase.rpc(fn, args);
    setBusy(false);
    if (error) {
      setError(error.hint === 'duplicate' || error.code === '23505' ? t('athletes.duplicate') : t('common.somethingWrong'));
      return;
    }
    setPanel(null);
    setLink(made ? { ...made, token: data as string } : null);
    setSaved(!made);
    load();
  }

  return (
    <Screen>
      <Title>{`${a.first_name} ${a.last_name}`}</Title>
      <Tag label={t(`athletes.status.${a.status}`)} tone={a.status === 'ready' ? 'done' : needsClinician(a) ? 'act' : 'wait'} />
      <Body>{t(`athletes.explain.${a.status}`)}</Body>

      {link ? <LinkCard link={link} /> : null}
      {!link && isClinician && a.invitation_id && a.invitation_audience ? (
        <Card>
          <Body>{contact}</Body>
          {a.status === 'guardian_link_needed' ? <Body muted>{t('athletes.checkGuardian')}</Body> : null}
          <Button busy={busy} kind={needsClinician(a) ? 'primary' : 'secondary'}
            label={t(a.status === 'guardian_link_needed' ? 'athletes.makeLink' : 'athletes.newLink')}
            onPress={() => run('make_invitation_link', { p_invitation_id: a.invitation_id },
              { audience: a.invitation_audience!, contact })} />
          {a.status === 'guardian_link_needed' ? null : <Body muted>{t('athletes.newLinkHint')}</Body>}
        </Card>
      ) : null}

      <Heading>{t('athletes.details')}</Heading>
      <Body>{`${t('athletes.birthDate')}: ${showBirthDate(a.date_of_birth)} · ${t(a.is_minor ? 'athletes.ageMinor' : 'athletes.ageAdult', { age: ageOn(a.date_of_birth) })}`}</Body>
      {a.is_minor || a.guardian_name ? <Body>{`${t('athletes.guardian')}: ${a.guardian_name ?? t('athletes.guardianNone')}`}</Body> : null}
      {a.status === 'ready' ? (
        <>
          <Body>{`${t('athletes.messaging')}: ${t(a.allows_messaging ? 'athletes.yes' : 'athletes.no')}`}</Body>
          <Body>{`${t('athletes.statusSharing')}: ${t(a.shares_status ? 'athletes.yes' : 'athletes.no')}`}</Body>
        </>
      ) : null}
      {saved ? <Body muted>{t('athletes.saved')}</Body> : null}
      <ErrorText>{error}</ErrorText>

      {isClinician && panel === null ? (
        <>
          {a.is_minor && !a.guardian_name && (a.has_login || a.under_13 || a.status === 'guardian_missing') ? (
            <Button kind="secondary" onPress={() => open('guardian')}
              label={t(a.invitation_audience === 'guardian' ? 'athletes.changeGuardian' : 'athletes.inviteGuardian')} />
          ) : null}
          {!a.has_login && !a.under_13 ? (
            <Button kind="secondary" onPress={() => open('email')}
              label={t(a.invitation_audience === 'athlete' ? 'athletes.changeEmail' : 'athletes.inviteLogin')} />
          ) : null}
          {!confirmed ? <Button kind="secondary" label={t('athletes.correct')} onPress={() => open('correct')} /> : null}
          {a.guardian_name ? <Button kind="danger" label={t('athletes.removeGuardian')} onPress={() => open('remove')} /> : null}
        </>
      ) : null}

      {panel === 'guardian' ? (
        <Card>
          <Field label={t('athletes.guardianContact')} value={form.contact} onChangeText={set('contact')} autoCapitalize="none" autoComplete="off" />
          <Field label={t('athletes.guardianStreet')} hint={t('athletes.guardianStreetHint')} value={form.street} onChangeText={set('street')} autoComplete="off" />
          <Field label={t('athletes.guardianZip')} value={form.zip} onChangeText={set('zip')} maxLength={10} autoComplete="off" />
          <Button label={t('athletes.makeLink')} busy={busy} disabled={!guardian || !form.street.trim() || !isZip(form.zip)}
            onPress={() => run('invite_guardian', {
              p_athlete_id: a.athlete_id, p_email: guardian?.email, p_phone: guardian?.phone, p_street: form.street, p_zip: form.zip,
            }, { audience: 'guardian', contact: form.contact.trim() })} />
        </Card>
      ) : null}
      {panel === 'email' ? (
        <Card>
          <Field label={t('athletes.email')} value={form.email} onChangeText={set('email')} autoCapitalize="none"
            keyboardType="email-address" autoComplete="off" />
          <Button label={t('athletes.makeLink')} busy={busy} disabled={!isEmail(form.email)}
            onPress={() => run('invite_athlete', { p_athlete_id: a.athlete_id, p_email: form.email.trim() },
              { audience: 'athlete', contact: form.email.trim() })} />
        </Card>
      ) : null}
      {panel === 'correct' ? (
        <Card>
          <Body muted>{t('athletes.correctBody')}</Body>
          <Field label={t('athletes.firstName')} value={form.first} onChangeText={set('first')} autoComplete="off" />
          <Field label={t('athletes.lastName')} value={form.last} onChangeText={set('last')} autoComplete="off" />
          <BirthDateField label={t('athletes.birthDate')} value={form.birth} onChange={set('birth')} />
          <Button label={t('common.save')} busy={busy} disabled={!form.first.trim() || !form.last.trim() || !parseBirthDate(form.birth)}
            onPress={() => run('correct_athlete', {
              p_athlete_id: a.athlete_id, p_first_name: form.first, p_last_name: form.last, p_date_of_birth: parseBirthDate(form.birth),
            })} />
        </Card>
      ) : null}
      {panel === 'remove' ? (
        <Card>
          <Body>{t('athletes.removeGuardianConfirm', { name: a.guardian_name ?? '' })}</Body>
          <Button kind="danger" label={t('athletes.removeGuardian')} busy={busy}
            onPress={() => run('remove_guardian', { p_athlete_id: a.athlete_id })} />
        </Card>
      ) : null}
      {panel ? <Button kind="quiet" label={t('common.cancel')} onPress={() => setPanel(null)} /> : null}
      <Button kind="secondary" label={t('common.back')} onPress={() => router.replace('/athletes')} />
    </Screen>
  );
}
