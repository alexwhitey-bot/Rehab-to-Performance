// Shows a fresh invitation link for the clinician to send. Sending it from
// the app waits for an email/text vendor with a signed BAA.

import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform, Share, Text } from 'react-native';

import { Body, Button, Card } from '@/components/ui';
import { t } from '@/i18n';

export interface FreshLink {
  audience: 'athlete' | 'guardian';
  contact: string;
  token: string;
}

export function LinkCard({ link }: { link: FreshLink }) {
  const [copied, setCopied] = useState(false);
  const url = Linking.createURL(`/join/${link.token}`);

  async function send() {
    if (Platform.OS === 'web') {
      await navigator.clipboard.writeText(url).then(() => setCopied(true), () => {});
    } else {
      await Share.share({ message: url });
    }
  }

  return (
    <Card>
      <Body>{t(`athletes.linkFor_${link.audience}`, { contact: link.contact })}</Body>
      {link.audience === 'guardian' ? <Body muted>{t('athletes.linkWarning')}</Body> : null}
      <Text selectable style={{ fontFamily: 'monospace' }}>{url}</Text>
      <Button kind="secondary" onPress={send}
        label={t(Platform.OS !== 'web' ? 'athletes.share' : copied ? 'athletes.copied' : 'athletes.copy')} />
    </Card>
  );
}
