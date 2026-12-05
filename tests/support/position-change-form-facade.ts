// A facade double with the Trade Detail and Position Change Reflection definition the entry form
// loads: the Reference Trade's confirmed Plan (100 XYZ, entry 50, Stop 47.50, Target 56).
import { vi } from 'vitest';
import type { PlannedTradeDetail } from '../../src/app/types.ts';
import { parseDecimal } from '../../src/domain/values/index.ts';
import { D2_JOURNAL_MANIFEST, D6_JOURNAL_MANIFEST } from '../../src/modules/journal/index.ts';
import { D6_CATALOG_MANIFEST } from '../../src/modules/reference-catalog/index.ts';
import { facadeDouble } from './facade-double.ts';
import { openDetailOf, PC1, PC2 } from './open-detail-fixtures.ts';

export const reflectionDefinition = {
  id: 'def-pcr-1',
  entryTypeKey: 'entry-type.position-change-reflection',
  revisionNumber: 1,
  prompts: D2_JOURNAL_MANIFEST.entryTypes.find((t) => t.productKey === 'entry-type.position-change-reflection')!.prompts,
};

// The Position Change Reflection of manifest 6: the Plan Departure Reason and the Expiration Reason first, every prompt optional.
export const reflectionDefinition6 = {
  id: 'def-pcr-3',
  entryTypeKey: 'entry-type.position-change-reflection',
  revisionNumber: 3,
  prompts: D6_JOURNAL_MANIFEST.entryTypes.find((t) => t.productKey === 'entry-type.position-change-reflection')!.prompts,
};

// The holdings of a Planned Trade of one Planned Leg given as the Plan stored it (a short option's quantity is negative): derive's answer for a
// hand-built Detail, whose option is watched with its Underlying.
export function plannedHoldings(leg: { readonly factId: string; readonly side: string; readonly instrument: { readonly kind: string; readonly symbol: string; readonly root?: string; readonly right?: string }; readonly quantity: string; readonly intendedEntry: string }) {
  const option = leg.instrument.kind === 'Option';
  const planned = parseDecimal(leg.quantity.replace('-', ''));
  const entry = parseDecimal(leg.intendedEntry);
  if (!planned.ok || !entry.ok) throw new Error('fixture quantity or entry is not a decimal');
  return {
    kind: 'Derived',
    plannedLegs: [
      { plannedLegId: leg.factId, role: { side: leg.side, instrument: option ? leg.instrument.right : 'Stock' }, instrument: leg.instrument, side: leg.side, plannedQuantity: planned.value, intendedEntry: entry.value, fulfillment: 'Unfilled' },
    ],
    positions: [],
    watched: option
      ? [
          { instrument: leg.instrument, standing: 'Held', servesPlannedLegs: [leg.factId] },
          { instrument: { kind: 'Stock', symbol: leg.instrument.root }, standing: 'UnderlyingOnly', servesPlannedLegs: [] },
        ]
      : [{ instrument: leg.instrument, standing: 'Held', servesPlannedLegs: [leg.factId] }],
    holdsStock: !option,
    holdsOption: option,
    executionEffects: {},
  };
}

const REFERENCE_LEG = { factId: 'leg-1', side: 'Long', instrument: { kind: 'Stock', symbol: 'XYZ' }, quantity: '100', intendedEntry: '50' } as const;

export const plannedDetail = {
  tradeId: 'trade-1',
  factRevision: 1,
  plan: {
    underlying: 'XYZ',
    planTime: '2026-10-12T13:00:00Z',
    thesis: 'Breakout above the 50-day.',
    invalidation: 'A close below 48.',
    stops: [{ factId: 'stop-1', kind: 'UnderlyingPrice', price: '47.5' }],
    targets: [{ factId: 'target-1', kind: 'UnderlyingPrice', price: '56' }],
  },
  holdings: plannedHoldings(REFERENCE_LEG),
  lifecycle: { stored: 'Planned', agreement: { kind: 'Agrees' } },
  baseline: {},
  labels: { strategy: 'Long Stock', account: 'Taxable', institution: 'Fidelity' },
  journal: [],
} as unknown as PlannedTradeDetail;

// The Close Review definition the exit form loads (D5 manifest, "Initial Entry Definitions").
export const closeReviewDefinition = {
  id: 'def-cr-1',
  entryTypeKey: 'entry-type.close-review',
  revisionNumber: 1,
  prompts: D6_JOURNAL_MANIFEST.entryTypes.find((t) => t.productKey === 'entry-type.close-review')!.prompts,
};

// The four seeded Close Reasons as ReferenceCatalog.query returns them, in seed order.
export const closeReasonRecords = D6_CATALOG_MANIFEST.closeReasons!.map((reason, seedOrder) => ({
  id: `cr-${seedOrder + 1}`,
  kind: 'CloseReason',
  productKey: reason.productKey,
  label: reason.label,
  active: true,
  seedOrder,
}));

// A facade double for the exit form: an Open Trade of 100 shares, both reflection definitions, and
// the Close Reason family.
export function exitFormFacade(detail: unknown = openDetailOf([PC1, PC2])) {
  const facade = facadeDouble();
  vi.mocked(facade.TradeViewsAndReporting.getTradeDetail).mockResolvedValue({
    kind: 'Ready',
    view: detail,
    binding: { databaseName: 'tj-ws-1', contentRevision: 7 },
  } as never);
  vi.mocked(facade.Journal.getDefinitions).mockImplementation((request) =>
    Promise.resolve({
      kind: 'Found',
      definition: ('latestFor' in request && request.latestFor === 'entry-type.close-review' ? closeReviewDefinition : reflectionDefinition) as never,
    }),
  );
  vi.mocked(facade.ReferenceCatalog.query).mockResolvedValue({ kind: 'Page', items: closeReasonRecords, snapshot: { catalogRevision: 2 } } as never);
  return facade;
}

export function positionChangeFormFacade() {
  const facade = facadeDouble();
  vi.mocked(facade.TradeViewsAndReporting.getTradeDetail).mockResolvedValue({
    kind: 'Ready',
    view: plannedDetail,
    binding: { databaseName: 'tj-ws-1', contentRevision: 7 },
  } as never);
  vi.mocked(facade.Journal.getDefinitions).mockResolvedValue({ kind: 'Found', definition: reflectionDefinition } as never);
  return facade;
}
