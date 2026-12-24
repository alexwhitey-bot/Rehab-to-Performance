// Home for athletes and guardians: one clear next step (CLAUDE.md §9). Later
// build steps add today's session, status and messages here.

import { useRouter } from 'expo-router';

import { Body, Button, Card, Heading, Loading, Screen, Tag, Title } from '@/components/ui';
import { t } from '@/i18n';
import type { MyAthlete } from '@/lib/athletes';
import { useAuth } from '@/lib/auth';
import { useMyAthletes } from '@/lib/use-my-athletes';

function AthleteCard({ a }: { a: MyAthlete }) {
  const router = useRouter();
  const name = a.first_name;
  const choices = a.audience && a.next_step !== 'sign' ? (
    <Button kind="secondary" label={t('my.choices')} onPress={() => router.push(`/my/choices?athlete=${a.athlete_id}`)} />
  ) : null;

  if (a.next_step === 'sign') {
    return (
      <Card>
        <Tag tone="act" label={t('my.nextStep')} />
        <Heading>{t(`my.sign_${a.audience}`, { name })}</Heading>
        <Body>{t(`my.sign_${a.audience}_body`, { name, state: a.state_name })}</Body>
        <Button label={t('my.start')} onPress={() => router.push(`/my/consent?athlete=${a.athlete_id}`)} />
      </Card>
    );
  }
  const [title, body] = a.next_step === 'wait_for_guardian' ? ['my.waitTitle', 'my.waitBody']
    : a.next_step === 'guardian_ended' ? ['my.endedTitle', 'my.endedBody']
      : a.capacity === 'guardian' ? ['my.readyTitleGuardian', 'my.readyBodyGuardian']
        : ['my.readyTitle', 'my.readyBody'];
  return (
    <Card>
      <Heading>{t(title, { name })}</Heading>
      <Body>{t(body, { name })}</Body>
      {choices}
    </Card>
  );
}

export default function My() {
  const router = useRouter();
  const { currentOrg, orgs, gate, signOut } = useAuth();
  const list = useMyAthletes();
  if (!list) return <Loading />;

  const me = list.find((a) => a.capacity === 'athlete');
  return (
    <Screen>
      <Body muted>{currentOrg?.name ?? ''}</Body>
      <Title>{me ? t('my.hello', { name: me.first_name }) : t('my.title')}</Title>
      {list.length === 0 ? <Body>{t('my.empty')}</Body> : null}
      {list.map((a) => <AthleteCard key={a.athlete_id} a={a} />)}

      {!gate.hasVerifiedFactor && !gate.staffHere ? (
        <Card onPress={() => router.push('/two-step/setup')}>
          <Body>{t('my.twoStep')}</Body>
          <Body muted>{t('my.twoStepBody')}</Body>
        </Card>
      ) : null}
      {gate.staffHere ? <Button kind="secondary" label={t('common.back')} onPress={() => router.replace('/')} /> : null}
      {orgs.length > 1 ? (
        <Button kind="secondary" label={t('settings.switchOrg')} onPress={() => router.push('/workspace/choose')} />
      ) : null}
      <Button kind="quiet" label={t('common.signOut')} onPress={() => signOut()} />
    </Screen>
  );
}
