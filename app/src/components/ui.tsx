// Shared building blocks so every screen looks and behaves the same:
// large tap targets, readable contrast, one clear main action.

import type { ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput,
  View, type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Fonts, MaxContentWidth, Spacing, TapTarget } from '@/constants/theme';

export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.column}>{children}</View>
        </ScrollView>
        {footer ? <View style={styles.footer}><View style={styles.column}>{footer}</View></View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.title}>{children}</Text>;
}

export function Heading({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.heading}>{children}</Text>;
}

export function Body({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Text accessibilityRole="alert" style={styles.error}>{children}</Text>;
}

type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger';

export function Button({
  label, onPress, kind = 'primary', busy, disabled,
}: { label: string; onPress: () => void; kind?: ButtonKind; busy?: boolean; disabled?: boolean }) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, styles[`button_${kind}`], (pressed || off) && styles.pressed]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' ? Colors.brandText : Colors.brand} />
      ) : (
        <Text style={[styles.buttonText, styles[`buttonText_${kind}`]]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, hint, ...input }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={Colors.textMuted}
        style={styles.input}
        {...input}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

// A list of tappable options. Multi-select shows checkmarks; single-select
// behaves like radio buttons.
export function Choices<T extends string>({
  options, selected, onToggle, multi = true, label,
}: {
  options: { value: T; label: string; hint?: string }[];
  selected: readonly T[];
  onToggle: (value: T) => void;
  multi?: boolean;
  label?: string;
}) {
  return (
    <View style={styles.field} accessibilityRole={multi ? undefined : 'radiogroup'}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View style={styles.choices}>
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <Pressable
              key={o.value}
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: on }}
              onPress={() => onToggle(o.value)}
              style={({ pressed }) => [styles.choice, on && styles.choiceOn, pressed && styles.pressed]}
            >
              <Text style={styles.choiceMark}>{on ? '✓' : ''}</Text>
              <View style={styles.flex}>
                <Text style={styles.choiceText}>{o.label}</Text>
                {o.hint ? <Text style={styles.hint}>{o.hint}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// One checkbox with its full wording at reading size, for consent choices.
export function CheckRow({ label, text, checked, onToggle }: {
  label?: string; text: string; checked: boolean; onToggle: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={[label, text].filter(Boolean).join(' ')}
      onPress={onToggle}
      style={({ pressed }) => [styles.choice, styles.checkRow, checked && styles.choiceOn, pressed && styles.pressed]}
    >
      <View style={[styles.box, checked && styles.boxOn]}><Text style={styles.boxMark}>{checked ? '✓' : ''}</Text></View>
      <Text style={[styles.body, styles.flex]}>
        {label ? <Text style={styles.strong}>{`${label} `}</Text> : null}
        {text}
      </Text>
    </Pressable>
  );
}

// A small colored label: green when done, amber when the reader has something
// to do, gray while waiting on someone else.
export function Tag({ label, tone }: { label: string; tone: 'done' | 'act' | 'wait' }) {
  return <View style={[styles.tag, styles[`tag_${tone}`]]}><Text style={styles.tagText}>{label}</Text></View>;
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ now: Math.round(value * 100), min: 0, max: 100 }}>
      <Text style={styles.hint}>{label}</Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(value * 100)}%` }]} />
      </View>
    </View>
  );
}

export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (!onPress) return <View style={styles.card}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

export function Gap({ size = 'md' }: { size?: keyof typeof Spacing }) {
  return <View style={{ height: Spacing[size] }} />;
}

export function Loading() {
  return (
    <View style={[styles.safe, styles.center]}>
      <ActivityIndicator size="large" color={Colors.brand} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1, padding: Spacing.md, alignItems: 'center' },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.md },
  footer: { padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, alignItems: 'center', backgroundColor: Colors.background },
  title: { fontSize: 28, fontWeight: '800', color: Colors.brand, fontFamily: Fonts.sans },
  heading: { fontSize: 20, fontWeight: '700', color: Colors.text, fontFamily: Fonts.sans },
  body: { fontSize: 17, lineHeight: 24, color: Colors.text, fontFamily: Fonts.sans },
  muted: { color: Colors.textMuted },
  error: { fontSize: 16, color: Colors.danger, backgroundColor: Colors.dangerSurface, padding: Spacing.sm, borderRadius: 8 },
  button: { minHeight: TapTarget, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.md },
  button_primary: { backgroundColor: Colors.brand },
  button_secondary: { backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.brand },
  button_quiet: { backgroundColor: 'transparent' },
  button_danger: { backgroundColor: Colors.background, borderWidth: 2, borderColor: Colors.danger },
  buttonText: { fontSize: 17, fontWeight: '700', fontFamily: Fonts.sans },
  buttonText_primary: { color: Colors.brandText },
  buttonText_secondary: { color: Colors.brand },
  buttonText_quiet: { color: Colors.brand, textDecorationLine: 'underline' },
  buttonText_danger: { color: Colors.danger },
  pressed: { opacity: 0.6 },
  field: { gap: Spacing.xs },
  label: { fontSize: 16, fontWeight: '700', color: Colors.text },
  hint: { fontSize: 14, color: Colors.textMuted },
  input: {
    minHeight: TapTarget, borderWidth: 1.5, borderColor: Colors.border, borderRadius: 10,
    paddingHorizontal: Spacing.md, fontSize: 17, color: Colors.text, backgroundColor: Colors.background,
  },
  choices: { gap: Spacing.sm },
  choice: {
    minHeight: TapTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: 10, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
  },
  choiceOn: { borderColor: Colors.brand, backgroundColor: Colors.selected },
  choiceMark: { width: 20, fontSize: 18, fontWeight: '900', color: Colors.brand },
  choiceText: { fontSize: 17, color: Colors.text },
  checkRow: { alignItems: 'flex-start', paddingVertical: Spacing.md },
  box: {
    width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: Colors.textMuted,
    alignItems: 'center', justifyContent: 'center', marginRight: Spacing.xs, backgroundColor: Colors.background,
  },
  boxOn: { borderColor: Colors.brand, backgroundColor: Colors.brand },
  boxMark: { color: Colors.accent, fontSize: 16, fontWeight: '900', lineHeight: 20 },
  strong: { fontWeight: '700' },
  tag: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  tag_done: { backgroundColor: Colors.selected },
  tag_act: { backgroundColor: Colors.attention },
  tag_wait: { backgroundColor: Colors.border },
  tagText: { fontSize: 14, fontWeight: '700', color: Colors.text },
  track: { height: 8, borderRadius: 4, backgroundColor: Colors.surface, overflow: 'hidden', marginTop: Spacing.xs },
  fill: { height: 8, backgroundColor: Colors.accent },
  card: { padding: Spacing.md, borderRadius: 12, backgroundColor: Colors.surface, gap: Spacing.xs },
});
