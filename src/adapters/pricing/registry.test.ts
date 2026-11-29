import { describe, expect, it } from 'vitest';
import type { PricingProvider, ProviderAdapterModule, ProviderDescriptor } from '../../modules/market-data/provider/port.ts';
import { listAdapters } from './registry.ts';

const descriptor = (providerId: string): ProviderDescriptor => ({
  providerId,
  credentialFields: ['apiKey'],
  supports: ['Stock', 'Option'],
  bounds: { maxInstrumentsPerRequest: 10, maxSessionsPerRequest: 30, maxRequestsPerRecovery: 200 },
  baseUrl: 'https://example.invalid',
});
const adapter = (providerId: string, create?: ProviderAdapterModule['create']): ProviderAdapterModule => ({
  descriptor: descriptor(providerId),
  create:
    create ??
    ((): PricingProvider => ({ descriptor: descriptor(providerId), fetchClosingObservations: () => Promise.resolve({ observations: [], diagnostics: [] }) })),
});
const folder = (name: string) => `/src/adapters/pricing/${name}/index.ts`;

describe('pricing adapter registry', () => {
  it('should list every adapter folder descriptor, found at build time, in providerId order', () => {
    const listed = listAdapters({ [folder('zeta')]: adapter('zeta'), [folder('alpha')]: adapter('alpha'), [folder('mid')]: adapter('mid') });
    expect(listed.map((a) => a.descriptor.providerId)).toEqual(['alpha', 'mid', 'zeta']);
  });

  it('should refuse two adapters with the same providerId', () => {
    expect(() => listAdapters({ [folder('one')]: adapter('same'), [folder('two')]: adapter('same') })).toThrow(/same/);
  });
});
