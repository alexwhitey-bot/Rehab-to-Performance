import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function SignUp() {
  const router = useRouter();
  const { gate } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      // The database copies the name into the person's profile.
      options: { emailRedirectTo: Linking.createURL('/sign-in'), data: { full_name: fullName.trim() } },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(!data.session);
  }

  if (sent) {
    return (
      <Screen>
        <Title>{t('signUp.title')}</Title>
        <Body>{t(gate.pendingJoin ? 'signUp.checkEmailInvitation' : 'signUp.checkEmail')}</Body>
        <Button label={t('signIn.title')} onPress={() => router.replace('/sign-in')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{t('signUp.title')}</Title>
      <Field label={t('signUp.fullName')} value={fullName} onChangeText={setFullName} autoComplete="name" />
      <Field label={t(gate.pendingJoin ? 'signIn.email' : 'signUp.email')} hint={gate.pendingJoin ? t('signUp.emailForInvitation') : undefined} value={email} onChangeText={setEmail} autoCapitalize="none"
        autoComplete="email" keyboardType="email-address" textContentType="username" />
      <Field label={t('signUp.password')} hint={t('signUp.passwordHint')} value={password} onChangeText={setPassword}
        secureTextEntry autoComplete="new-password" textContentType="newPassword" />
      <ErrorText>{error}</ErrorText>
      <Button label={t('signUp.submit')} onPress={submit} busy={busy} disabled={!email || password.length < 12} />
      <Button kind="quiet" label={t('signUp.haveAccount')} onPress={() => router.replace('/sign-in')} />
    </Screen>
  );
}
