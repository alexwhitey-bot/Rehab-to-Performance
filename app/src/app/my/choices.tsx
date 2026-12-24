// See each consent choice, turn one off in a tap, change them, and open a
// copy of anything signed.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { Body, Button, Card, ErrorText, Heading, Loading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { latestByKind, type ConsentKind, type ConsentRecord, type MyAthlete } from '@/lib/athletes';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const ORDER: ConsentKind[] = ['athlete_agreement', 'app_use', 'messaging', 'status_sharing', 'outcomes_data', 'guardian_access'];
const day = (iso: string) => new Date(iso).toLocaleDateString();

export default function ConsentChoices() {
  const { athlete: athleteId } = useLocalSearchParams<{ athlete: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const [athlete, setAthlete] = useState<MyAthlete | null>(null);
  const [records, setRecords] = useState<ConsentRecord[]>([]);
  const [confirming, setConfirming] = useState<ConsentKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [mine, recs] = await Promise.all([
      supabase.rpc('my_athletes'),
      supabase.from('consent_records').select('*').eq('athlete_id', athleteId).order('id'),
    ]);
    const a = ((mine.data ?? []) as MyAthlete[]).find((x) => x.athlete_id === athleteId);
    if (!a) {
      router.replace('/my');
      return;
    }
    setAthlete(a);
    setRecords((recs.data ?? []) as ConsentRecord[]);
  }, [athleteId, router]);

  useEffect(() => {
    load();
  }, [load]);

  if (!athlete) return <Loading />;
  const latest = latestByKind(records);
  // A teen and their guardian see each other's choices but change only their
  // own (the database refuses anything else).
  const mayChange = (kind: ConsentKind) =>
    athlete.audience !== null && (athlete.audience === 'athlete_minor') === (kind === 'athlete_agreement');

  async function turnOff(kind: ConsentKind) {
    setError(null);
    const { error } = await supabase.rpc('withdraw_consent', { p_athlete_id: athleteId, p_kind: kind });
    setConfirming(null);
    if (error) setError(t('common.somethingWrong'));
    if (kind === 'app_use' && !error) router.replace('/my');
    else load();
  }

  // One signing makes several records with the same document and time.
  const signings = [...new Map(records
    .filter((r) => r.signature && r.signer_user_id === session?.user.id)
    .map((r) => [r.signed_at, r])).values()].reverse();

  return (
    <Screen>
      <Title>{t('consent.choicesTitle')}</Title>
      <Body muted>{t('consent.choicesFor', { name: `${athlete.first_name} ${athlete.last_name}` })}</Body>
      <ErrorText>{error}</ErrorText>
      {ORDER.filter((k) => latest[k]).map((kind) => {
        const r = latest[kind]!;
        return (
          <Card key={kind}>
            <Heading>{t(`consent.kinds.${kind}`)}</Heading>
            <Body muted>{t(`consent.${r.decision}`, { date: day(r.signed_at) })}</Body>
            {r.decision === 'granted' && mayChange(kind) ? (
              confirming === kind ? (
                <>
                  <Body>{kind === 'app_use' ? t('consent.turnOffAppUse', { org: athlete.org_name })
                    : kind === 'athlete_agreement' ? t('consent.turnOffAgreement') : t('consent.turnOffConfirm')}</Body>
                  <Button kind="danger" label={t('consent.turnOff')} onPress={() => turnOff(kind)} />
                  <Button kind="quiet" label={t('consent.keep')} onPress={() => setConfirming(null)} />
                </>
              ) : <Button kind="quiet" label={t('consent.turnOff')} onPress={() => setConfirming(kind)} />
            ) : null}
          </Card>
        );
      })}
      {athlete.audience && athlete.audience !== 'athlete_minor' ? (
        <Button label={t('consent.change')} onPress={() => router.push(`/my/consent?athlete=${athleteId}`)} />
      ) : null}
      {signings.length ? <Heading>{t('consent.copies')}</Heading> : null}
      {signings.map((r) => (
        <Card key={r.id} onPress={() => router.push(`/my/copy?athlete=${athleteId}&at=${encodeURIComponent(r.signed_at)}`)}>
          <Body>{t('consent.copyOf', { title: t('consent.choicesTitle'), date: new Date(r.signed_at).toLocaleString() })}</Body>
        </Card>
      ))}
      <Button kind="secondary" label={t('common.back')} onPress={() => router.replace('/my')} />
    </Screen>
  );
}
