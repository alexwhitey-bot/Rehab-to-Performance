import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { Colors } from '@/constants/theme';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

interface Enrollment {
  factorId: string;
  qr: string;
  secret: string;
}

export default function TwoStepSetup() {
  const { refresh, signOut, gate } = useAuth();
  const router = useRouter();
  // Staff must do this; athletes and guardians may skip it.
  const optional = gate.orgId !== null && !gate.staffAnywhere;
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      // Clear any half-finished setup from an earlier attempt.
      const { data: factors } = await supabase.auth.mfa.listFactors();
      for (const f of factors?.all ?? []) {
        if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: t('appName') });
      if (error || !data) {
        setError(t('common.somethingWrong'));
        return;
      }
      setEnrollment({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, []);

  async function verify() {
    if (!enrollment) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrollment.factorId, code: code.trim() });
    setBusy(false);
    if (error) setError(t('twoStep.wrongCode'));
    else {
      await refresh();
      if (optional) router.replace('/my');
    }
  }

  return (
    <Screen>
      <Title>{t('twoStep.setupTitle')}</Title>
      <Body>{t(optional ? 'twoStep.setupWhyOptional' : 'twoStep.setupWhy')}</Body>
      {gate.orgCount === 0 ? <Body muted>{t('twoStep.invited')}</Body> : null}
      <Body>{t('twoStep.setupStep1')}</Body>
      <Body>{t('twoStep.setupStep2')}</Body>
      {enrollment ? (
        <View style={styles.qrBox}>
          <Image source={{ uri: enrollment.qr }} style={styles.qr} contentFit="contain" accessibilityLabel="QR code" />
          <Text style={styles.keyLabel}>{t('twoStep.setupKey')}</Text>
          <Text selectable style={styles.key}>{enrollment.secret}</Text>
        </View>
      ) : null}
      <Body>{t('twoStep.setupStep3')}</Body>
      <Field label={t('twoStep.code')} value={code} onChangeText={setCode} keyboardType="number-pad"
        autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} onSubmitEditing={verify} />
      <ErrorText>{error}</ErrorText>
      <Button label={t('twoStep.verify')} onPress={verify} busy={busy} disabled={code.trim().length !== 6} />
      {optional ? <Button kind="secondary" label={t('twoStep.notNow')} onPress={() => router.replace('/my')} /> : null}
      <Button kind="quiet" label={t('common.signOut')} onPress={() => signOut()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  qrBox: { alignItems: 'center', gap: 8, padding: 16, backgroundColor: Colors.surface, borderRadius: 12 },
  qr: { width: 200, height: 200, backgroundColor: '#fff' },
  keyLabel: { fontSize: 14, color: Colors.textMuted },
  key: { fontSize: 16, fontFamily: 'monospace', color: Colors.text, letterSpacing: 1 },
});
