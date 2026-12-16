// Opening an invitation link. If the person isn't signed in yet, the gate
// sends them through sign-in and two-step sign-in first; they open the link
// again afterwards.

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function AcceptInvite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { gate, refresh } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = gate.signedIn && gate.aal === 'aal2';

  async function accept() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('accept_staff_invitation', { p_token: token });
    setBusy(false);
    if (error) {
      const msg = error.message ?? '';
      setError(
        msg.includes('different email') ? t('invite.wrongEmail')
          : msg.includes('seats') ? t('invite.seatsFull')
            : t('invite.invalid'),
      );
      return;
    }
    await refresh();
    router.replace('/');
  }

  return (
    <Screen>
      <Title>{t('invite.title')}</Title>
      {ready ? (
        <Button label={t('invite.accept')} onPress={accept} busy={busy} />
      ) : (
        <>
          <Body>{t('signIn.title')}</Body>
          <Button label={t('signIn.submit')} onPress={() => router.push('/sign-in')} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
