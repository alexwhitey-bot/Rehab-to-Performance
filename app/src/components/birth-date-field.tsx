import { Field } from '@/components/ui';
import { t } from '@/i18n';
import { formatDateTyping } from '@/lib/athletes';

export function BirthDateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field
      label={label}
      hint={t('athletes.birthDateHint')}
      value={value}
      // Only add slashes when typing forward, so backspace works.
      onChangeText={(next) => onChange(next.length > value.length ? formatDateTyping(next) : next)}
      keyboardType="numbers-and-punctuation"
      autoComplete="off"
      maxLength={10}
    />
  );
}
