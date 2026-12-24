// Read the consent wording, choose, and sign. The wording comes from the
// database word for word, and the signed record points at that exact version.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { ConsentText } from '@/components/consent-text';
import { Body, Button, CheckRow, ErrorText, Field, Loading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import {
  canSign, fillWording, latestByKind, startingChoices,
  type ConsentDocument, type ConsentKind, type ConsentRecord, type MyAthlete,
} from '@/lib/athletes';
import { supabase } from '@/lib/supabase';

export default function Consent() {
  const { athlete: athleteId } = useLocalSearchParams<{ athlete: string }>();
  const router = useRouter();
  const [athlete, setAthlete] = useState<MyAthlete | null>(null);
  const [doc, setDoc] = useState<ConsentDocument | null>(null);
  const [choices, setChoices] = useState<Partial<Record<ConsentKind, boolean>>>({});
  const [signature, setSignature] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const mine = ((await supabase.rpc('my_athletes')).data ?? []) as MyAthlete[];
    const a = mine.find((x) => x.athlete_id === athleteId);
    if (!a?.audience) {
      router.replace('/my');
      return;
    }
    const [docs, records] = await Promise.all([
      supabase.from('consent_documents').select('id, audience, version, title, sections, items, closing')
        .eq('audience', a.audience).eq('language', 'en').order('version', { ascending: false }).limit(1),
      supabase.from('consent_records').select('*').eq('athlete_id', a.athlete_id),
    ]);
    const d = (docs.data?.[0] ?? null) as ConsentDocument | null;
    setAthlete(a);
    setDoc(d);
    if (d) setChoices(startingChoices(d.items, latestByKind((records.data ?? []) as ConsentRecord[])));
  }, [athleteId, router]);

  useEffect(() => {
    load();
  }, [load]);

  if (!athlete || !doc) return <Loading />;
  const fill = (text: string) =>
    fillWording(text, { org: athlete.org_name, age: athlete.age, state: athlete.state_name, guardian: athlete.guardian_name });

  async function sign() {
    if (!doc) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('sign_consent', {
      p_athlete_id: athleteId, p_document_id: doc.id, p_choices: choices, p_signature: signature,
    });
    setBusy(false);
    if (error) {
      setError(error.hint === 'stale_document' ? t('consent.stale') : t('common.somethingWrong'));
      if (error.hint === 'stale_document') load();
      return;
    }
    router.replace('/my');
  }

  return (
    <Screen>
      <Body muted>{`${athlete.org_name} · ${athlete.first_name} ${athlete.last_name}`}</Body>
      <Title>{doc.title}</Title>
      <ConsentText blocks={doc.sections} fill={fill} />
      {doc.items.length > 1 ? <Body>{t('consent.choose')}</Body> : null}
      {doc.items.map((i) => (
        <CheckRow key={i.kind} label={i.label} text={fill(i.text)} checked={choices[i.kind] === true}
          onToggle={() => setChoices((c) => ({ ...c, [i.kind]: !c[i.kind] }))} />
      ))}
      <ConsentText blocks={doc.closing} fill={fill} />
      <Field label={t('consent.signature')} value={signature} onChangeText={setSignature} autoCapitalize="words" autoComplete="name" />
      <Body muted>{t('consent.date', { date: new Date().toLocaleDateString() })}</Body>
      <ErrorText>{error}</ErrorText>
      <Button label={t('consent.sign')} onPress={sign} busy={busy} disabled={!canSign(doc.items, choices, signature)} />
      <Button kind="quiet" label={t('common.cancel')} onPress={() => router.replace('/my')} />
    </Screen>
  );
}
