// The onboarding questionnaire (CLAUDE.md §4): five short pages, each
// skippable, with smart defaults. Opened from Settings with ?edit=1 to change
// one page and come straight back.

import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { StatePicker } from '@/components/state-picker';
import { Body, Button, Choices, ErrorText, Field, Gap, Heading, Loading, ProgressBar, Screen, Title } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/lib/auth';
import {
  addSport, COMMON_SPORTS, CREDENTIALS, EXPORT_FORMATS, markAnswered, markSkipped, parseWholeNumber,
  PRACTICE_SETTINGS, standingOrdersPath, stepAt, STEPS, toggle, type Answers, type StepId,
} from '@/lib/onboarding';
import { supabase } from '@/lib/supabase';
import { useSettingProfile, type CatalogItem } from '@/lib/use-setting-profile';

export default function OnboardingStep() {
  const params = useLocalSearchParams<{ step: string; edit?: string }>();
  const n = Number(params.step) || 1;
  const id = stepAt(n) ?? 'setting';
  const editing = params.edit === '1';
  const router = useRouter();
  const { isAdmin } = useAuth();
  const sp = useSettingProfile();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!sp.loaded) return <Loading />;
  const a = sp.answers;
  const set = (patch: Partial<Answers>) => sp.setAnswers({ ...a, ...patch });

  async function go(next: Answers) {
    setBusy(true);
    setError(null);
    try {
      await sp.save(next);
      if (editing) router.back();
      else if (n < STEPS.length) router.replace(`/onboarding/${n + 1}`);
      else router.replace('/');
    } catch {
      setError(t('common.somethingWrong'));
    } finally {
      setBusy(false);
    }
  }

  const isLast = n === STEPS.length;
  const answered = (x: Answers) => (isLast ? { ...markAnswered(x, id), completed: x.skippedSections.filter((s) => s !== id).length === 0 } : markAnswered(x, id));

  return (
    <Screen
      footer={
        <View style={{ gap: 8 }}>
          <ErrorText>{error}</ErrorText>
          <Button
            label={editing ? t('common.save') : isLast ? t('onboarding.finish') : t('common.continue')}
            onPress={() => go(answered(a))}
            busy={busy}
          />
          {!editing ? <Button kind="quiet" label={t('common.skip')} onPress={() => go(markSkipped(a, id))} /> : null}
        </View>
      }
    >
      {!editing ? <ProgressBar value={n / STEPS.length} label={t('onboarding.progress', { step: n, total: STEPS.length })} /> : null}
      {n === 1 && !editing ? <Body muted>{t('onboarding.intro')}</Body> : null}
      <StepBody id={id} a={a} set={set} catalog={sp.catalog} orgState={sp.orgState} isAdmin={isAdmin}
        onOrgState={(code) => sp.saveOrgState(code).catch(() => setError(t('common.somethingWrong')))}
        orgId={sp.orgId} userId={sp.userId} onError={setError} />
    </Screen>
  );
}

function StepBody({ id, a, set, catalog, orgState, isAdmin, onOrgState, orgId, userId, onError }: {
  id: StepId;
  a: Answers;
  set: (patch: Partial<Answers>) => void;
  catalog: CatalogItem[];
  orgState: string | null;
  isAdmin: boolean;
  onOrgState: (code: string) => void;
  orgId?: string;
  userId?: string;
  onError: (msg: string | null) => void;
}) {
  const [sportDraft, setSportDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const items = (cat: CatalogItem['category']) =>
    catalog.filter((c) => c.category === cat).map((c) => ({ value: c.code, label: c.label }));

  switch (id) {
    case 'setting':
      return (
        <>
          <Title>{t('onboarding.setting.title')}</Title>
          <Field label={t('signUp.fullName')} value={a.fullName} onChangeText={(v) => set({ fullName: v })} autoComplete="name" />
          <Choices
            multi={false}
            label={t('onboarding.setting.credential')}
            options={CREDENTIALS.map((c) => ({ value: c, label: t(`credentials.${c}`) }))}
            selected={a.credential ? [a.credential] : []}
            onToggle={(c) => set({ credential: c })}
          />
          {a.credential === 'other' ? (
            <Field label={t('common.other')} value={a.credentialOther} onChangeText={(v) => set({ credentialOther: v })} />
          ) : null}
          <Choices
            multi={false}
            label={t('onboarding.setting.setting')}
            options={PRACTICE_SETTINGS.map((s) => ({ value: s, label: t(`settings_kinds.${s}`) }))}
            selected={a.practiceSetting ? [a.practiceSetting] : []}
            onToggle={(s) => set({ practiceSetting: s })}
          />
          {a.practiceSetting === 'other' ? (
            <Field label={t('common.other')} value={a.practiceSettingOther} onChangeText={(v) => set({ practiceSettingOther: v })} />
          ) : null}
          {isAdmin ? (
            <StatePicker label={t('onboarding.setting.state')} hint={t('workspace.stateHint')} value={orgState} onChange={onOrgState} />
          ) : (
            <Body muted>{`${t('onboarding.setting.state')}: ${orgState ?? '—'}. ${t('onboarding.setting.stateReadOnly')}`}</Body>
          )}
        </>
      );

    case 'caseload': {
      const sportOptions = [...new Set([...COMMON_SPORTS, ...a.sports])];
      return (
        <>
          <Title>{t('onboarding.caseload.title')}</Title>
          <Choices
            label={t('onboarding.caseload.sports')}
            options={sportOptions.map((s) => ({ value: s, label: s }))}
            selected={a.sports}
            onToggle={(s) => set({ sports: toggle(a.sports, s) })}
          />
          <Field
            label={t('onboarding.caseload.addSport')}
            value={sportDraft}
            onChangeText={setSportDraft}
            onSubmitEditing={() => {
              set({ sports: addSport(a.sports, sportDraft) });
              setSportDraft('');
            }}
            returnKeyType="done"
          />
          <Field
            label={t('onboarding.caseload.caseload')}
            value={a.typicalCaseload?.toString() ?? ''}
            onChangeText={(v) => set({ typicalCaseload: parseWholeNumber(v, 2000) })}
            keyboardType="number-pad"
          />
          <Field
            label={t('onboarding.caseload.minutes')}
            value={a.minutesPerAthlete?.toString() ?? ''}
            onChangeText={(v) => set({ minutesPerAthlete: parseWholeNumber(v, 480) })}
            keyboardType="number-pad"
          />
        </>
      );
    }

    case 'facilities':
      return (
        <>
          <Title>{t('onboarding.facilities.title')}</Title>
          <Body muted>{t('onboarding.facilities.body')}</Body>
          <Choices options={items('facility')} selected={a.equipment} onToggle={(c) => set({ equipment: toggle(a.equipment, c) })} />
          <Field label={t('common.other')} placeholder={t('common.otherPlaceholder')} value={a.facilityOther}
            onChangeText={(v) => set({ facilityOther: v })} />
        </>
      );

    case 'equipment':
      return (
        <>
          <Title>{t('onboarding.equipment.title')}</Title>
          <Body muted>{t('onboarding.equipment.body')}</Body>
          <Heading>{t('onboarding.equipment.testing')}</Heading>
          <Choices options={items('testing')} selected={a.equipment} onToggle={(c) => set({ equipment: toggle(a.equipment, c) })} />
          <Field label={t('common.other')} placeholder={t('common.otherPlaceholder')} value={a.testingOther}
            onChangeText={(v) => set({ testingOther: v })} />
          <Gap />
          <Heading>{t('onboarding.equipment.treatment')}</Heading>
          <Choices options={items('treatment')} selected={a.equipment} onToggle={(c) => set({ equipment: toggle(a.equipment, c) })} />
          <Field label={t('common.other')} placeholder={t('common.otherPlaceholder')} value={a.treatmentOther}
            onChangeText={(v) => set({ treatmentOther: v })} />
        </>
      );

    case 'documentation': {
      async function upload() {
        if (!orgId || !userId) return;
        onError(null);
        const picked = await DocumentPicker.getDocumentAsync({
          type: ['application/pdf', 'image/jpeg', 'image/png', 'image/heic'],
          copyToCacheDirectory: true,
        });
        if (picked.canceled || !picked.assets[0]) return;
        const file = picked.assets[0];
        setUploading(true);
        try {
          const path = standingOrdersPath(orgId, userId, file.name);
          const body = await (await fetch(file.uri)).arrayBuffer();
          const { error } = await supabase.storage
            .from('standing-orders')
            .upload(path, body, { contentType: file.mimeType ?? 'application/pdf' });
          if (error) throw error;
          set({ standingOrdersPath: path });
        } catch {
          onError(t('common.somethingWrong'));
        } finally {
          setUploading(false);
        }
      }
      return (
        <>
          <Title>{t('onboarding.documentation.title')}</Title>
          <Field label={t('onboarding.documentation.system')} placeholder={t('onboarding.documentation.systemPlaceholder')}
            value={a.documentationSystem} onChangeText={(v) => set({ documentationSystem: v })} />
          <Choices
            label={t('onboarding.documentation.exports')}
            options={EXPORT_FORMATS.map((f) => ({ value: f, label: t(`exportFormats.${f}`) }))}
            selected={a.exportFormats}
            onToggle={(f) => set({ exportFormats: toggle(a.exportFormats, f) })}
          />
          <Gap />
          <Heading>{t('onboarding.documentation.standingOrders')}</Heading>
          <Body muted>{t('onboarding.documentation.standingOrdersBody')}</Body>
          {a.standingOrdersPath ? <Body>✓ {t('onboarding.documentation.uploaded')}</Body> : null}
          <Button
            kind="secondary"
            label={a.standingOrdersPath ? t('onboarding.documentation.replace') : t('onboarding.documentation.upload')}
            onPress={upload}
            busy={uploading}
          />
        </>
      );
    }
  }
}
