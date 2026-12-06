# Shapes: stored and derived fields D10 changes, in fixtures and the verify tools

Taken at `de5a6138` (branch `claude-opus-5.5`), 2026-12-06, by the D10 drafting session. Each block is one command and its whole output.

## Fixture folders

```sh
ls tests/fixtures
```

18 lines.

```text
backup-v3-blocked
backup-v4-blocked
backup-v5-blocked
backup-v6-blocked
backup-v7
backup-v7-seed6
backup-v8
backup-v8-provider
workspace-v1
workspace-v2
workspace-v3
workspace-v4
workspace-v5
workspace-v6
workspace-v7
workspace-v7-seed6
workspace-v8
workspace-v8-provider
```

## Stored Strategy shapes in fixtures (roles; constraints are new)

```sh
grep -rln '"roles"' tests/fixtures
```

10 lines.

```text
tests/fixtures/workspace-v4/dump.json
tests/fixtures/workspace-v3/dump.json
tests/fixtures/workspace-v5/dump.json
tests/fixtures/workspace-v2/dump.json
tests/fixtures/workspace-v7/dump.json
tests/fixtures/workspace-v1/dump.json
tests/fixtures/workspace-v8/dump.json
tests/fixtures/workspace-v8-provider/dump.json
tests/fixtures/workspace-v6/dump.json
tests/fixtures/workspace-v7-seed6/dump.json
```

## Execution intent in fixtures

```sh
grep -rho '"intent":{[^}]*}' tests/fixtures | sort | uniq -c
```

0 lines.

```text
(no output)
```

## Recorded Deviation types in fixtures

```sh
grep -rho '"type":"EntrySize"' tests/fixtures | sort | uniq -c
```

0 lines.

```text
(no output)
```

## Trade Summary kinds in expected views

```sh
grep -rho '"kind":"\(Stock\|Option\|Structure\|Legs\)","direction"' tests/fixtures | sort | uniq -c
```

0 lines.

```text
(no output)
```

## verify tools reading the touched fields

```sh
grep -rn -e 'shape' -e 'intent' -e 'deviations' -e 'roles' tools/verify-fixtures.ts tools/fixtures 2>/dev/null
```

12 lines.

```text
tools/verify-fixtures.ts:60:  const observations = (workspace?.stores['observations']?.records ?? []) as { marks: { source: unknown; intention?: string }[]; bars: unknown[]; acknowledgments: unknown[] }[];
tools/verify-fixtures.ts:65:    ['a Manual override', marks.some((m) => m.intention === 'ManualOverride')],
tools/fixtures/freeze-provider.ts:77:      const acknowledged = await app.MarketData.save({ intention: 'AssertUnavailable', instrumentKey: key, tradingDate: date, reason: 'No quote seen', expectedResolutionRevision: 'None' });
tools/fixtures/freeze-provider.ts:90:    const overridden = await app.MarketData.save({ intention: 'OverrideManualValuation', instrumentKey: 'KO', tradingDate: '2026-11-18', price: '48.75', expectedResolutionRevision: await resolutionRevisionOf(factory, 'KO', '2026-11-18') });
tools/fixtures/freeze-seed6.ts:71:    saved(app.MarketData.save({ intention: 'RecordInitialManualMark', instrumentKey, tradingDate: REVIEW_DATE, expectedResolutionRevision: 'None', price }));
tools/fixtures/freeze-seed6.ts:128:              intent: { kind: 'ServesPlannedLeg', plannedLegId: confirmed.postCommit.derivation.plannedLegs[0]!.plannedLegId },
tools/fixtures/freeze-seed6.ts:192:      intention: 'ResolveDebt',
tools/fixtures/freeze-seed6.ts:224:  async function act(underlying: string, request: { action: 'Hold' | 'Exit' | 'Roll' | 'Adjust'; intent?: string } | 'SettleLater') {
tools/fixtures/freeze-seed6.ts:233:  await act('KO', { action: 'Hold', intent: 'Still above 49; let the Target work.' });
tools/fixtures/freeze-seed6.ts:235:  await act('PFE', { action: 'Exit', intent: 'Sell at tomorrow open; the base is not holding.' });
tools/fixtures/freeze-seed6.ts:236:  await act('QRS', { action: 'Roll', intent: 'Move the position into the next base at a higher Stop.' });
tools/fixtures/freeze-seed6.ts:237:  await act('MNO', { action: 'Adjust', intent: 'Widen the Stop to give the put room.' });
```

## Restore schemas for touched records

```sh
grep -n -e 'intent' -e 'PlannedLeg' -e 'deviationVersion' -e 'Expiration' src/modules/trade-record/restore.ts src/modules/reference-catalog/restore.ts
```

5 lines.

```text
src/modules/trade-record/restore.ts:66:  fact('PlannedLeg', z.strictObject({ side: z.enum(['Long', 'Short']), instrument, quantity: decimal, intendedEntry: decimal })),
src/modules/trade-record/restore.ts:79:      intent: z.strictObject({ kind: z.literal('ServesPlannedLeg'), plannedLegId: z.string() }),
src/modules/trade-record/restore.ts:82:  fact('Expiration', z.strictObject({ economicTime: instant, instrument, quantity: decimal })),
src/modules/trade-record/restore.ts:85:const deviationVersion = z.union([
src/modules/trade-record/restore.ts:137:  deviations: z.array(z.strictObject({ occurrenceId: z.string(), versions: z.array(deviationVersion) })).optional(),
```

## Section validators that may assume one Expiration or one leg

```sh
grep -n -e 'Expiration' -e 'legs' -e 'matchesShape' src/modules/trade-record/section.ts
```

12 lines.

```text
2:import { exerciseIntentApplies, matchesShape, type StrategyShape } from '../../domain/strategy/index.ts';
27:  // A Position Change (`factId`) names a member that is no Execution or Expiration of its Trade.
38:  | { readonly code: 'ExpirationHasPriceOrFee'; readonly tradeId: string; readonly factId: string }
39:  // A stored Plan's legs don't fill its Strategy's roles; the Catalog's StrategyShapeMismatch is another section's code.
116:// A Position Change's member is an Execution or an Expiration of the same Trade; `analysisInputOf`
119:  const members = new Set(document.facts.filter((f) => f.kind === 'Execution' || f.kind === 'Expiration').map((f) => f.factId));
126:// An Expiration records no price and no fee (A106); a stored one that does is hand-edited.
129:    if (fact.kind !== 'Expiration') return [];
131:    return 'price' in value || 'fee' in value ? [{ code: 'ExpirationHasPriceOrFee' as const, tradeId: document.tradeId, factId: fact.factId }] : [];
143:  if (!matchesShape(record.plan.legs, shape)) return [{ code: 'PlanShapeMismatch', tradeId }];
158:  // An Expiration must settle everything open, so a Trade that closed with one ended on it (A106, A107):
160:  if (closed && derived.terminalDisposition.kind === 'Value' && derived.terminalDisposition.value.some((m) => m.mechanism === 'Expiration')) {
```
