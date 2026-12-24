// The organization switcher. Each organization is a separate, walled-off
// workspace; switching starts a fresh session scoped to the one picked.

import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Body, Button, Card, ErrorText, Heading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';

export default function ChooseOrganization() {
  const { orgs, switchOrganization, signOut, gate } = useAuth();
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function choose(orgId: string, isCurrent: boolean) {
    if (isCurrent) {
      router.replace('/');
      return;
    }
    setBusyId(orgId);
    setError(null);
    try {
      await switchOrganization(orgId);
      router.replace('/');
    } catch {
      setError(t('common.somethingWrong'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen>
      <Title>{t('workspace.chooseTitle')}</Title>
      <Body muted>{t('workspace.chooseBody')}</Body>
      {orgs.map((o) => (
        <Card key={o.org_id} onPress={() => choose(o.org_id, o.is_current)}>
          <Heading>{o.name}</Heading>
          <Body muted>
            {busyId === o.org_id
              ? t('workspace.switching')
              : [o.is_current ? t('workspace.current') : null, o.archived ? t('workspace.archived') : null, ...o.roles.map((r) => t(`roles.${r}`))]
                  .filter(Boolean)
                  .join(' · ')}
          </Body>
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
      {gate.orgId ? <Button kind="secondary" label={t('common.back')} onPress={() => router.back()} /> : null}
      <Button kind="quiet" label={t('common.signOut')} onPress={() => signOut()} />
    </Screen>
  );
}
