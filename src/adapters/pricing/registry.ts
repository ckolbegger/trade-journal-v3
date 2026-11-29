// The adapter registry (D11 P187, decision 14). An adapter is a folder src/adapters/pricing/<name>/ whose index.ts
// exports `descriptor` and `create`; adding one changes nothing else. Only this file and the folders themselves
// know the folder list.
import type { ProviderAdapterModule } from '../../modules/market-data/provider/port.ts';

// The core is a pure function over the module map import.meta.glob returns, so a test passes fixture modules.
export function listAdapters(modules: Record<string, ProviderAdapterModule>): readonly ProviderAdapterModule[] {
  const list = Object.values(modules);
  const seen = new Set<string>();
  for (const { descriptor } of list) {
    if (seen.has(descriptor.providerId)) throw new Error(`Two pricing adapters share the providerId "${descriptor.providerId}".`);
    seen.add(descriptor.providerId);
  }
  return list.sort((a, b) => (a.descriptor.providerId < b.descriptor.providerId ? -1 : 1));
}

export const adapters = listAdapters(import.meta.glob<ProviderAdapterModule>('/src/adapters/pricing/*/index.ts', { eager: true }));
