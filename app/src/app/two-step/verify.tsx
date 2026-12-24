import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function TwoStepVerify() {
  const { refresh, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setError(null);
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const factor = factors?.totp.find((f) => f.status === 'verified');
    const result = factor
      ? await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() })
      : { error: new Error('no factor') };
    setBusy(false);
    if (result.error) setError(t('twoStep.wrongCode'));
    else await refresh();
  }

  return (
    <Screen>
      <Title>{t('twoStep.verifyTitle')}</Title>
      <Body>{t('twoStep.verifyBody')}</Body>
      <Field label={t('twoStep.code')} value={code} onChangeText={setCode} keyboardType="number-pad"
        autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} autoFocus onSubmitEditing={verify} />
      <ErrorText>{error}</ErrorText>
      <Button label={t('twoStep.verify')} onPress={verify} busy={busy} disabled={code.trim().length !== 6} />
      <Button kind="quiet" label={t('common.signOut')} onPress={() => signOut()} />
    </Screen>
  );
}
