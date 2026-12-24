import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function SignIn() {
  const router = useRouter();
  const { gate } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(t('signIn.failed'));
    // On success the gate moves on to two-step sign-in by itself.
  }

  return (
    <Screen>
      <Body muted>{t('appName')}</Body>
      <Title>{t('signIn.title')}</Title>
      {gate.pendingJoin ? <Body>{t('signIn.forInvitation')}</Body> : null}
      <Field label={t('signIn.email')} value={email} onChangeText={setEmail} autoCapitalize="none"
        autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label={t('signIn.password')} value={password} onChangeText={setPassword} secureTextEntry
        autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      <Button label={t('signIn.submit')} onPress={submit} busy={busy} disabled={!email || !password} />
      <Button kind="quiet" label={t('signIn.noAccount')} onPress={() => router.push('/sign-up')} />
    </Screen>
  );
}
