import { useRouter } from 'expo-router';

import { Body, Button, Card, Heading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { STEPS } from '@/lib/onboarding';

const STEP_TITLES: Record<(typeof STEPS)[number], string> = {
  setting: 'onboarding.setting.title',
  caseload: 'onboarding.caseload.title',
  facilities: 'onboarding.facilities.title',
  equipment: 'onboarding.equipment.title',
  documentation: 'onboarding.documentation.title',
};

export default function Settings() {
  const router = useRouter();
  const { isAdmin, orgs, currentOrg, signOut } = useAuth();

  return (
    <Screen>
      <Body muted>{currentOrg?.name ?? ''}</Body>
      <Title>{t('settings.title')}</Title>

      <Heading>{t('settings.questionnaire')}</Heading>
      <Body muted>{t('settings.questionnaireBody')}</Body>
      {STEPS.map((id, i) => (
        <Card key={id} onPress={() => router.push(`/onboarding/${i + 1}?edit=1`)}>
          <Body>{t(STEP_TITLES[id])}</Body>
        </Card>
      ))}

      {isAdmin && currentOrg?.kind === 'organization' ? (
        <>
          <Heading>{t('settings.organization')}</Heading>
          <Card onPress={() => router.push('/settings/staff')}>
            <Body>{t('settings.staff')}</Body>
          </Card>
        </>
      ) : null}

      {currentOrg?.roles.some((r) => r === 'guardian' || r === 'athlete') ? (
        <Card onPress={() => router.push('/my')}>
          <Body>{t('my.fromSettings')}</Body>
        </Card>
      ) : null}
      {orgs.length > 1 ? (
        <Button kind="secondary" label={t('settings.switchOrg')} onPress={() => router.push('/workspace/choose')} />
      ) : null}
      <Button kind="secondary" label={t('common.back')} onPress={() => router.back()} />
      <Button kind="danger" label={t('common.signOut')} onPress={() => signOut()} />
    </Screen>
  );
}
