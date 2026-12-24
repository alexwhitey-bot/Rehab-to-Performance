// A copy of one signing: the exact wording, each answer, and the signature.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Share } from 'react-native';

import { ConsentText } from '@/components/consent-text';
import { Body, Button, Card, Loading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { fillWording, type ConsentDocument, type ConsentRecord } from '@/lib/athletes';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function SignedCopy() {
  const { athlete, at } = useLocalSearchParams<{ athlete: string; at: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const [records, setRecords] = useState<ConsentRecord[]>([]);
  const [doc, setDoc] = useState<ConsentDocument | null>(null);

  useEffect(() => {
    if (!session) return;
    (async () => {
      const { data } = await supabase.from('consent_records').select('*')
        .eq('athlete_id', athlete).eq('signed_at', at).eq('signer_user_id', session.user.id).order('id');
      const rows = (data ?? []) as ConsentRecord[];
      if (!rows.length) {
        router.replace('/my');
        return;
      }
      const { data: d } = await supabase.from('consent_documents').select('*').eq('id', rows[0].document_id).single();
      setRecords(rows);
      setDoc(d as ConsentDocument);
    })();
  }, [athlete, at, router, session]);

  if (!doc || !records.length) return <Loading />;
  const r = records[0];
  // Age and state aren't part of the record, so those words stay general.
  const fill = (text: string) => fillWording(text, { org: r.org_name })
    .replace("You're now , which makes you an adult in ,", "You're now an adult in your state,");
  const signed = t('consent.signedBy', {
    name: r.signature ?? '', role: r.relationship ? t(`join.${r.relationship}`) : t('consent.self'),
    date: new Date(r.signed_at).toLocaleString(),
  });
  const answer = (kind: string) =>
    t(records.find((x) => x.kind === kind)?.decision === 'granted' ? 'consent.answerYes' : 'consent.answerNo');

  function save() {
    if (Platform.OS === 'web') {
      window.print();
      return;
    }
    if (!doc) return;
    const blocks = (b: ConsentDocument['sections']) =>
      b.map((s) => [s.heading, ...(s.bullets ?? []).map((x) => `- ${fill(x)}`), s.body && fill(s.body)].filter(Boolean).join('\n'));
    Share.share({
      message: [
        doc.title, `${r.org_name} · ${r.athlete_name}`, ...blocks(doc.sections),
        ...doc.items.map((i) => `${answer(i.kind)}: ${i.label} ${fill(i.text)}`),
        ...blocks(doc.closing), signed, t('consent.version', { version: doc.version }),
      ].join('\n\n'),
    });
  }

  return (
    <Screen>
      <Body muted>{`${r.org_name} · ${r.athlete_name}`}</Body>
      <Title>{doc.title}</Title>
      <ConsentText blocks={doc.sections} fill={fill} />
      {doc.items.map((i) => (
        <Card key={i.kind}>
          <Body>{`${answer(i.kind)}: ${i.label} ${fill(i.text)}`}</Body>
        </Card>
      ))}
      <ConsentText blocks={doc.closing} fill={fill} />
      <Body>{signed}</Body>
      <Body muted>{t('consent.version', { version: doc.version })}</Body>
      <Button label={t(Platform.OS === 'web' ? 'consent.print' : 'consent.share')} onPress={save} />
      <Button kind="secondary" label={t('common.back')} onPress={() => router.replace(`/my/choices?athlete=${athlete}`)} />
    </Screen>
  );
}
