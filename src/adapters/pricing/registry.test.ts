import { describe, expect, it } from 'vitest';
import type { PricingProvider, ProviderAdapterModule, ProviderDescriptor } from '../../modules/market-data/provider/port.ts';
import { createAdapter, listAdapters } from './registry.ts';

const descriptor = (providerId: string): ProviderDescriptor => ({
  providerId,
  label: providerId,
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

  it('should create an adapter from its descriptor, a credential reader and a base URL, and never expose the credential on the adapter', async () => {
    let received: { readCredential: () => Promise<string | null>; baseUrl: string } | undefined;
    // A careless adapter that keeps the key on itself: the registry still hands out the port and nothing more.
    const careless = adapter('careless', (options) => {
      received = options;
      return { descriptor: descriptor('careless'), apiKey: 'sk-secret', readCredential: options.readCredential, fetchClosingObservations: async () => {
        await options.readCredential();
        return { observations: [], diagnostics: [] };
      } } as PricingProvider;
    });
    let reads = 0;
    const readCredential = () => {
      reads += 1;
      return Promise.resolve('sk-secret');
    };

    const created = createAdapter(careless, { readCredential, baseUrl: 'http://127.0.0.1:1' });

    expect(received?.baseUrl).toBe('http://127.0.0.1:1');
    expect(reads).toBe(0);
    expect(created.descriptor).toEqual(careless.descriptor);
    expect(Object.keys(created).sort()).toEqual(['descriptor', 'fetchClosingObservations']);
    expect(JSON.stringify(created)).not.toContain('sk-secret');
    await created.fetchClosingObservations({ instruments: [] });
    expect(reads).toBe(1);
  });
});
