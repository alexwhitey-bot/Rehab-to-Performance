// The clinician's athletes: who is ready, and who is waiting on what.
// Anyone who needs the clinician to act comes first.

import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import { Body, Button, Card, ErrorText, Heading, Loading, Screen, Tag, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { ageOn, needsClinician, sortForClinician, type ListedAthlete } from '@/lib/athletes';
import { supabase } from '@/lib/supabase';

export default function Athletes() {
  const router = useRouter();
  const { isClinician, currentOrg } = useAuth();
  const [list, setList] = useState<ListedAthlete[] | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    supabase.rpc('athlete_list').then(({ data, error }) => {
      setFailed(Boolean(error));
      setList(sortForClinician((data ?? []) as ListedAthlete[]));
    });
  }, []));

  if (!list) return <Loading />;
  return (
    <Screen>
      <Body muted>{currentOrg?.name ?? ''}</Body>
      <Title>{t('athletes.title')}</Title>
      {isClinician ? <Button label={t('athletes.add')} onPress={() => router.push('/athletes/add')} /> : null}
      <ErrorText>{failed ? t('common.somethingWrong') : null}</ErrorText>
      {list.length === 0 && !failed ? <Body muted>{t('athletes.empty')}</Body> : null}
      {list.map((a) => (
        <Card key={a.athlete_id} onPress={() => router.push(`/athletes/${a.athlete_id}`)}>
          <Heading>{`${a.first_name} ${a.last_name}`}</Heading>
          <Body muted>{t(a.is_minor ? 'athletes.ageMinor' : 'athletes.ageAdult', { age: ageOn(a.date_of_birth) })}</Body>
          <Tag label={t(`athletes.status.${a.status}`)}
            tone={a.status === 'ready' ? 'done' : needsClinician(a) ? 'act' : 'wait'} />
        </Card>
      ))}
      <Button kind="secondary" label={t('common.back')} onPress={() => router.replace('/')} />
    </Screen>
  );
}
