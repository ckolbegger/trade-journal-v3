import type { StoreRecord } from '../persistence.ts';
import { withoutPrivateFields } from './private-fields.ts';

// Schema 7 to 8 (D11 A335). Every observation record gains empty Daily Bar history and no effective Bar; its
// Marks and acknowledgments are untouched, since a Manual Mark keeps its `'Manual'` source. The new `providerConfig`
// store is created empty with the candidate. As in earlier steps, private fields are dropped for the rebuild.
export function v7ToV8(record: StoreRecord): StoreRecord {
  const { store, value } = withoutPrivateFields(record);
  return store === 'observations' ? { store, value: { ...value, bars: [], effectiveBarId: null } } : { store, value };
}
