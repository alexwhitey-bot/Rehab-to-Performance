// Tiny translation helper. Screens call t('signIn.title') or
// t('onboarding.progress', { step: 2, total: 5 }). Adding Spanish later means
// adding an es.ts with the same keys and picking it from the device language.

import { en } from './en';

type Dict = { readonly [key: string]: string | Dict };

const strings: Dict = en;

export function t(key: string, values: Record<string, string | number> = {}): string {
  let node: string | Dict | undefined = strings;
  for (const part of key.split('.')) {
    node = typeof node === 'object' ? node[part] : undefined;
  }
  if (typeof node !== 'string') return key; // a missing key shows itself, so it's easy to spot
  const all = { appName: en.appName, ...values };
  return node.replace(/\{(\w+)\}/g, (m, name: string) => (name in all ? String(all[name as keyof typeof all]) : m));
}
