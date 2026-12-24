// Home. The clinician's default view is the "Needs attention" queue
// (CLAUDE.md §11); later build steps fill it with athletes and flags.

import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Card, Heading, Screen, Title } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function Home() {
  const router = useRouter();
  const { currentOrg, orgs, session, seesAthletes } = useAuth();
  const [setupUnfinished, setSetupUnfinished] = useState(false);

  useEffect(() => {
    if (!session) return;
    supabase
      .from('setting_profiles')
      .select('completed_at')
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data }) => setSetupUnfinished(!data?.completed_at));
  }, [session]);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.flex}>
          <Body muted>{currentOrg?.name ?? ''}</Body>
          <Title>{t('home.title')}</Title>
        </View>
        <View style={styles.actions}>
          {seesAthletes ? <Button label={t('athletes.title')} onPress={() => router.push('/athletes')} /> : null}
          {orgs.length > 1 ? (
            <Button kind="secondary" label={t('settings.switchOrg')} onPress={() => router.push('/workspace/choose')} />
          ) : null}
          <Button kind="secondary" label={t('settings.title')} onPress={() => router.push('/settings')} />
        </View>
      </View>
      {setupUnfinished ? (
        <Card onPress={() => router.push('/onboarding/1')}>
          <Heading>{t('home.finishSetup')}</Heading>
          <Body muted>{t('home.finishSetupBody')}</Body>
        </Card>
      ) : null}
      <Body muted>{t('home.empty')}</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: Spacing.md },
  flex: { flex: 1, minWidth: 200 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
});
