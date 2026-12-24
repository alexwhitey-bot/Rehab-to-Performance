// Org admins: see clinicians and seats, invite someone, withdraw an
// invitation, or end someone's access (their records stay).

import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { Body, Button, Card, Choices, ErrorText, Field, Heading, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type StaffRole = 'clinician' | 'team_physician' | 'org_admin';

interface Member {
  id: string;
  user_id: string;
  role: string;
  name: string;
}

interface Invitation {
  id: string;
  email: string;
  role: string;
}

export default function Staff() {
  const router = useRouter();
  const { claims } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [seats, setSeats] = useState(0);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StaffRole>('clinician');
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [m, i, o] = await Promise.all([
      supabase.from('memberships').select('id, user_id, role').eq('status', 'active')
        .not('role', 'in', '(athlete,guardian)').order('created_at'),
      supabase.from('staff_invitations').select('id, email, role')
        .is('accepted_at', null).is('revoked_at', null).gt('expires_at', new Date().toISOString()),
      supabase.from('organizations').select('clinician_seats').eq('id', claims.org_id ?? '').maybeSingle(),
    ]);
    const rows = m.data ?? [];
    const ids = [...new Set(rows.map((r) => r.user_id))];
    const names = ids.length
      ? (await supabase.from('profiles').select('user_id, full_name').in('user_id', ids)).data ?? []
      : [];
    const nameOf = new Map(names.map((n) => [n.user_id, n.full_name ?? '—']));
    setMembers(rows.map((r) => ({ ...r, name: nameOf.get(r.user_id) ?? '—' })));
    setInvites(i.data ?? []);
    setSeats(o.data?.clinician_seats ?? 0);
  }, [claims.org_id]);

  useEffect(() => {
    load();
  }, [load]);

  const used = members.filter((m) => m.role === 'clinician').length + invites.filter((i) => i.role === 'clinician').length;

  async function invite() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc('invite_staff', { p_email: email.trim(), p_role: role });
    setBusy(false);
    if (error) {
      setError(error.message.includes('seats') ? t('staff.seatsFull') : t('common.somethingWrong'));
      return;
    }
    setLink({ email: email.trim(), url: Linking.createURL(`/invite/${data as string}`) });
    setEmail('');
    load();
  }

  async function withdraw(id: string) {
    await supabase.rpc('revoke_staff_invitation', { p_invitation_id: id });
    load();
  }

  async function endAccess(id: string) {
    const { error } = await supabase.rpc('end_membership', { p_membership_id: id });
    setConfirming(null);
    if (error) setError(error.message.includes('at least one admin') ? error.message : t('common.somethingWrong'));
    load();
  }

  return (
    <Screen>
      <Title>{t('staff.title')}</Title>
      <Body>{t('staff.seats', { used, total: seats })}</Body>

      <Heading>{t('staff.inviteTitle')}</Heading>
      <Field label={t('staff.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
      <Choices<StaffRole>
        multi={false}
        label={t('staff.role')}
        options={(['clinician', 'team_physician', 'org_admin'] as const).map((r) => ({ value: r, label: t(`roles.${r}`) }))}
        selected={[role]}
        onToggle={setRole}
      />
      <ErrorText>{error}</ErrorText>
      <Button label={t('staff.invite')} onPress={invite} busy={busy} disabled={!email.includes('@')} />
      {link ? (
        <Card>
          <Body>{t('staff.inviteLink', { email: link.email })}</Body>
          <Text selectable style={{ fontFamily: 'monospace' }}>{link.url}</Text>
        </Card>
      ) : null}

      {invites.length ? <Heading>{t('staff.pending')}</Heading> : null}
      {invites.map((i) => (
        <Card key={i.id}>
          <Body>{`${i.email} · ${t(`roles.${i.role}`)}`}</Body>
          <Button kind="quiet" label={t('staff.withdraw')} onPress={() => withdraw(i.id)} />
        </Card>
      ))}

      <Heading>{t('staff.members')}</Heading>
      {members.map((m) => (
        <Card key={m.id}>
          <Body>{`${m.name} · ${t(`roles.${m.role}`)}`}</Body>
          {confirming === m.id ? (
            <View style={{ gap: 8 }}>
              <Body>{t('staff.endAccessConfirm', { name: m.name })}</Body>
              <Button kind="danger" label={t('staff.endAccess')} onPress={() => endAccess(m.id)} />
              <Button kind="quiet" label={t('common.cancel')} onPress={() => setConfirming(null)} />
            </View>
          ) : (
            <Button kind="quiet" label={t('staff.endAccess')} onPress={() => setConfirming(m.id)} />
          )}
        </Card>
      ))}

      <Button kind="secondary" label={t('common.back')} onPress={() => router.back()} />
    </Screen>
  );
}
