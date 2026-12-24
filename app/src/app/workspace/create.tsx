import { useState } from 'react';

import { StatePicker } from '@/components/state-picker';
import { Body, Button, Choices, ErrorText, Field, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

type Kind = 'organization' | 'individual' | 'solo';

export default function CreateWorkspace() {
  const { refresh, signOut } = useAuth();
  const [kind, setKind] = useState<Kind>('organization');
  const [name, setName] = useState('');
  const [stateCode, setStateCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!stateCode) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('create_organization', {
      p_name: name.trim(),
      p_kind: kind,
      p_state_code: stateCode,
    });
    if (error) {
      setBusy(false);
      setError(t('common.somethingWrong'));
      return;
    }
    // New token scoped to the new organization; the gate then opens onboarding.
    await refresh();
  }

  return (
    <Screen>
      <Title>{t('workspace.createTitle')}</Title>
      <Body>{t('workspace.createBody')}</Body>
      <Choices<Kind>
        multi={false}
        options={[
          { value: 'organization', label: t('workspace.kindOrganization'), hint: t('workspace.kindOrganizationHint') },
          { value: 'individual', label: t('workspace.kindIndividual'), hint: t('workspace.kindIndividualHint') },
          { value: 'solo', label: t('workspace.kindSolo'), hint: t('workspace.kindSoloHint') },
        ]}
        selected={[kind]}
        onToggle={setKind}
      />
      <Field
        label={t('workspace.name')}
        value={name}
        onChangeText={setName}
        placeholder={kind === 'organization' ? t('workspace.namePlaceholderOrg') : t('workspace.namePlaceholderIndividual')}
      />
      <StatePicker label={t('workspace.state')} hint={t('workspace.stateHint')} value={stateCode} onChange={setStateCode} />
      <ErrorText>{error}</ErrorText>
      <Button label={t('workspace.create')} onPress={create} busy={busy} disabled={!name.trim() || !stateCode} />
      <Body muted>{t('workspace.haveInvite')}</Body>
      <Button kind="quiet" label={t('common.signOut')} onPress={() => signOut()} />
    </Screen>
  );
}
