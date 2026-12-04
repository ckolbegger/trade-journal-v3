# Lookups C: the legs rule ("Checks") and the removed names ("Names")

Worktree: /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5 (branch claude-opus-5.5, HEAD 0f3db764, no code change since tag claude-opus-5.5-d11). Run 2026-12-04. Read-only: `git status --porcelain` printed nothing after every step.

## Part 1. Checks: a throwaway legs rule

### How it was run

The config lives only in the scratchpad: `/private/tmp/claude-501/s/295736308739/scratchpad/lookups/legs-rule.config.js`. It uses only the TypeScript parser (no type information, no project config), so it reports this one rule alone. An empty suppressions file was passed so the worktree's `eslint-suppressions.json` could not hide hits.

```
cd /Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5 && npx eslint --no-config-lookup -c /private/tmp/claude-501/s/295736308739/scratchpad/lookups/legs-rule.config.js --suppressions-location /private/tmp/claude-501/s/295736308739/scratchpad/lookups/none-suppressions.json --no-cache -f json src tools > /private/tmp/claude-501/s/295736308739/scratchpad/lookups/legs-rule.json
```
Exit 1 (errors found); 366 files linted; 0 parse errors; no file under the allowed places was linted (checked: no linted path matches `.test.`, `tests/`, `e2e/`, `trade-analysis/` or `trade-record/`). There is no top-level `app/`; the app code is `src/app/`, covered by `src`.

### The config (final selector list)

```js
// THROWAWAY: the D10 prefactor's legs rule (design record section 3.9), for a lookup only.
import tsParser from '/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5/node_modules/@typescript-eslint/parser/dist/index.js';
const message = 'plan-legs: read the Plan through Trade Analysis (derive / evaluate), never .legs outside it.';
export const planLegsSelectors = [
  { selector: "MemberExpression[computed=false][property.name='legs']", message: message + ' [' + "MemberExpression[computed=false][property.name='legs']" + ']' },
  { selector: "MemberExpression[computed=true][property.value='legs']", message: message + ' [' + "MemberExpression[computed=true][property.value='legs']" + ']' },
  { selector: "ObjectPattern > Property[key.name='legs']", message: message + ' [' + "ObjectPattern > Property[key.name='legs']" + ']' },
  { selector: "ObjectPattern > Property[key.value='legs']", message: message + ' [' + "ObjectPattern > Property[key.value='legs']" + ']' },
  { selector: "TSIndexedAccessType[indexType.literal.value='legs']", message: message + ' [' + "TSIndexedAccessType[indexType.literal.value='legs']" + ']' },
];
export default [
  {
    basePath: '/Users/ckolbegger/src/trade-journal-v3/worktrees/claude-opus-5.5',
    files: ['src/**/*.{ts,tsx}', 'tools/**/*.{ts,tsx}'],
    ignores: ['src/domain/trade-analysis/**', 'src/modules/trade-record/**', '**/*.test.ts', '**/*.test.tsx', 'tests/**', 'e2e/**', 'tools/dep-fixtures/**'],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
    linterOptions: { reportUnusedDisableDirectives: 'off', noInlineConfig: true },
    rules: { 'no-restricted-syntax': ['error', ...planLegsSelectors] },
  },
];
```

The selectors, plainly (the style matches `eslint.deps.config.js`'s `computed=false` / `computed=true` pair for `.expiration`):

| # | selector | catches |
|---|---|---|
| 1 | `MemberExpression[computed=false][property.name='legs']` | `x.legs`, `x?.legs` (optional chaining is a MemberExpression with optional=true inside a ChainExpression) |
| 2 | `MemberExpression[computed=true][property.value='legs']` | `x['legs']`, `x?.['legs']`; not `x[legs]` (a variable key) |
| 3 | `ObjectPattern > Property[key.name='legs']` | `const { legs } = plan`, `{ legs: renamed }`, destructured parameters `({ legs }) =>` |
| 4 | `ObjectPattern > Property[key.value='legs']` | `const { 'legs': x } = plan` |
| 5 | `TSIndexedAccessType[indexType.literal.value='legs']` | `Plan['legs']`, `Plan["legs"][number]` |

For the real rule: the design record (section 3.9) says the selectors go into every config entry that sets `no-restricted-syntax`; `eslint.config.js`'s comment says `wordingRules` replaces earlier entries' options for non-test `src/ui` files, so they must be repeated in `wordingWithExpirationRules` as the expiration and condition-index selectors are.

### Selector check on a sample (stdin, `--stdin-filename src/zz-sample.ts`)

```
const a = view.plan.legs[0];
const b = x?.legs;
const c = x['legs'];
const d = x?.['legs'];
const { legs } = plan;
const { legs: renamed } = plan;
const { 'legs': quoted } = plan;
function f({ legs }: { legs: number[] }) { return legs; }
type T = Plan['legs'][number];
type U = Plan["legs"];
// allowed:
const legs2 = [1];
const legsLocal = legs2.map((l) => l);
const p = { legs: [leg] };
const q = { ...plan };
const r = { legs };
const s = { ...plan, legs: [] };
const legs3 = legs2; legs3.length;
type V = Pick<Plan, 'legs'>;
const w = 'legs' in plan;
```
Hits (line:col, source, selector):
```
2:11 const a = view.plan.legs[0];  <= MemberExpression[computed=false][property.name='legs']
3:11 const b = x?.legs;  <= MemberExpression[computed=false][property.name='legs']
4:11 const c = x['legs'];  <= MemberExpression[computed=true][property.value='legs']
5:11 const d = x?.['legs'];  <= MemberExpression[computed=true][property.value='legs']
6:9 const { legs } = plan;  <= ObjectPattern > Property[key.name='legs']
7:9 const { legs: renamed } = plan;  <= ObjectPattern > Property[key.name='legs']
8:9 const { 'legs': quoted } = plan;  <= ObjectPattern > Property[key.value='legs']
9:14 function f({ legs }: { legs: number[] }) { return legs; }  <= ObjectPattern > Property[key.name='legs']
10:10 type T = Plan['legs'][number];  <= TSIndexedAccessType[indexType.literal.value='legs']
11:10 type U = Plan["legs"];  <= TSIndexedAccessType[indexType.literal.value='legs']
```
Not caught, as intended: `const legs2 = [1]`, `{ legs: [leg] }`, `{ ...plan }`, `{ legs }` (object literal shorthand), `{ ...plan, legs: [] }`, a local variable's own uses. Also not caught (gaps, none occurs in src or tools today): `Pick<Plan, 'legs'>` / `Omit<…, 'legs'>` and `'legs' in plan`. A grep for quoted `'legs'`/`"legs"` in src and tools (outside the allowed places) found only the 8 indexed types below, all caught:

```
grep -rnE "'legs'|\"legs\"" src tools --include='*.ts' --include='*.tsx' | grep -vE '\.test\.tsx?:|src/domain/trade-analysis/|src/modules/trade-record/'
src/ui/cockpit/rail/conditions.props.ts:24:const stockDirection = (role: Stated['role'], side: Plan['legs'][number]['side'] | undefined): 'below' | 'above' => ((side === 'Short') === (role === 'Stop') ? 'above' : 'below');
src/ui/cockpit/replay/readout.props.ts:152:export const legWords = (leg: PlanTerms['legs'][number]): string => countWords(leg.side === 'Short', leg.quantity, leg.instrument);
src/ui/cockpit/replay/readout.props.ts:156:function conditionWords(condition: PlanTerms['conditions'][number], leg: PlanTerms['legs'][number]): string {
src/ui/cockpit/replay/readout.props.ts:161:export function conditionClause(condition: PlanTerms['conditions'][number], leg: PlanTerms['legs'][number]): string {
src/ui/cockpit/drawers/plan-risk.props.ts:20:type Leg = TradeDetailView['plan']['legs'][number];
src/ui/screens/PlanCheck.tsx:9:type Leg = TradeDetailView['plan']['legs'][number];
src/ui/screens/trade-detail/words.ts:20:export type PlannedLeg = PlannedTradeDetail['plan']['legs'][number];
src/coordinators/trade-views/trade-views.ts:245:    readonly legs: TradeAnalysisRecord['plan']['legs'];
```

### Every hit (73)

| file:line:col | selector | in the design record's inventory? | source |
|---|---|---|---|
| `src/coordinators/daily-review/daily-review.ts:338:33` | `MemberExpression[computed=false][property.name='legs']` | yes | `const held = openTradeSummary(analysis.plan.legs[0]!.instrument, derivation);` |
| `src/coordinators/daily-review/daily-review.ts:348:39` | `MemberExpression[computed=false][property.name='legs']` | yes | `const position = openTradeSummary(analysis.plan.legs[0]!.instrument, state);` |
| `src/coordinators/daily-review/daily-review.ts:351:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = analysis.plan.legs[0]!;` |
| `src/coordinators/daily-review/daily-review.ts:357:9` | `MemberExpression[computed=false][property.name='legs']` | yes | `...(analysis.plan.legs[0]!.instrument.kind === 'Option' && { optionSide: analysis.plan.legs[0]!.side }),` |
| `src/coordinators/daily-review/daily-review.ts:357:78` | `MemberExpression[computed=false][property.name='legs']` | yes | `...(analysis.plan.legs[0]!.instrument.kind === 'Option' && { optionSide: analysis.plan.legs[0]!.side }),` |
| `src/coordinators/daily-review/daily-review.ts:378:20` | `MemberExpression[computed=false][property.name='legs']` | yes | `const contract = analysis.plan.legs[0]!.instrument;` |
| `src/coordinators/daily-review/daily-review.ts:882:18` | `MemberExpression[computed=false][property.name='legs']` | yes | `const legs = analysis.plan.legs.map(({ factId, side }) => ({ factId, side }));` |
| `src/coordinators/daily-review/replay-strip.ts:15:16` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `const long = replay.planColumn?.terms.legs[0]?.side !== 'Short';` |
| `src/coordinators/trade-views/trade-views.ts:245:20` | `TSIndexedAccessType[indexType.literal.value='legs']` | yes | `readonly legs: TradeAnalysisRecord['plan']['legs'];` |
| `src/coordinators/trade-views/trade-views.ts:474:22` | `MemberExpression[computed=false][property.name='legs']` | yes | `const instrument = analysis.plan.legs[0]!.instrument;` |
| `src/coordinators/trade-views/trade-views.ts:487:95` | `MemberExpression[computed=false][property.name='legs']` | yes | `const plannedSummaryOf = (analysis: TradeAnalysisRecord): TradeSummary => plannedTradeSummary(analysis.plan.legs);` |
| `src/coordinators/trade-views/trade-views.ts:491:20` | `MemberExpression[computed=false][property.name='legs']` | yes | `openTradeSummary(analysis.plan.legs[0]!.instrument, derived);` |
| `src/coordinators/trade-views/trade-views.ts:497:16` | `MemberExpression[computed=false][property.name='legs']` | yes | `const side = analysis.plan.legs[0]!.side;` |
| `src/coordinators/trade-views/trade-views.ts:564:26` | `MemberExpression[computed=false][property.name='legs']` | yes | `plannedQuantity: sum(analysis.plan.legs.map((l) => decimal(l.quantity))),` |
| `src/coordinators/trade-views/trade-views.ts:616:26` | `MemberExpression[computed=false][property.name='legs']` | yes | `plannedQuantity: sum(analysis.plan.legs.map((l) => decimal(l.quantity))),` |
| `src/coordinators/trade-views/trade-views.ts:709:3` | `MemberExpression[computed=false][property.name='legs']` | yes | `analysis.plan.legs[0]!.instrument.kind === 'Option' ? { optionDispositionTiming: derived.optionDispositionTiming } : {};` |
| `src/coordinators/trade-views/trade-views.ts:865:19` | `MemberExpression[computed=false][property.name='legs']` | yes | `legs: plan.legs,` |
| `src/coordinators/trade-workflows/record-position-change.ts:447:16` | `MemberExpression[computed=false][property.name='legs']` | yes | `const legs = prepared.beforeAnalysisInput!.plan.legs;` |
| `src/coordinators/workspace/restore.ts:617:96` | `MemberExpression[computed=false][property.name='legs']` | yes | `const tradeSummary = { underlying: document.underlying, summary: plannedTradeSummary(analysisInputOf(document).plan.legs) };` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:20:12` | `TSIndexedAccessType[indexType.literal.value='legs']` | yes | `type Leg = TradeDetailView['plan']['legs'][number];` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:36:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0];` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:54:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0];` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:73:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0];` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:130:23` | `MemberExpression[computed=false][property.name='legs']` | yes | `const optionTrade = view.plan.legs[0]?.instrument.kind === 'Option';` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:159:19` | `MemberExpression[computed=false][property.name='legs']` | yes | `const planned = view.plan.legs[0]?.quantity ?? '';` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:194:21` | `MemberExpression[computed=false][property.name='legs']` | yes | `const optionLeg = view.plan.legs[0]?.instrument.kind === 'Option';` |
| `src/ui/cockpit/drawers/plan-risk.props.ts:208:21` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs.find((l) => l.factId === f.plannedLegId);` |
| `src/ui/cockpit/drawers/position.props.ts:16:144` | `MemberExpression[computed=false][property.name='legs']` | yes | `executions: createElement(ExecutionsSection, { positionChanges: view.recordedPositionChanges, journal: outcomesOnly(view.journal), legs: vie` |
| `src/ui/cockpit/drawers/position.props.ts:64:19` | `MemberExpression[computed=false][property.name='legs']` | yes | `option: view.plan.legs[0]?.instrument.kind === 'Option',` |
| `src/ui/cockpit/drawers/position.props.ts:77:112` | `MemberExpression[computed=false][property.name='legs']` | yes | `executions: createElement(ExecutionsSection, { positionChanges, journal: outcomesOnly(view.journal), legs: view.plan.legs, timeZone }),` |
| `src/ui/cockpit/drawers/today.props.ts:220:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0];` |
| `src/ui/cockpit/drawers/today.props.ts:307:23` | `MemberExpression[computed=false][property.name='legs']` | yes | `const optionTrade = view.plan.legs[0]?.instrument.kind === 'Option';` |
| `src/ui/cockpit/rail/conditions.props.ts:21:43` | `MemberExpression[computed=false][property.name='legs']` | yes | `const isOption = (plan: Plan): boolean => plan.legs[0]?.instrument.kind === 'Option';` |
| `src/ui/cockpit/rail/conditions.props.ts:24:53` | `TSIndexedAccessType[indexType.literal.value='legs']` | yes | `const stockDirection = (role: Stated['role'], side: Plan['legs'][number]['side'] \| undefined): 'below' \| 'above' => ((side === 'Short') === ` |
| `src/ui/cockpit/rail/conditions.props.ts:28:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = plan.legs[0];` |
| `src/ui/cockpit/rail/identity.props.ts:27:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0];` |
| `src/ui/cockpit/rail/needs-you.props.ts:42:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = plan.legs[0]?.instrument;` |
| `src/ui/cockpit/rail/needs-you.props.ts:43:18` | `MemberExpression[computed=false][property.name='legs']` | yes | `const option = plan.legs[0]?.instrument.kind === 'Option';` |
| `src/ui/cockpit/rail/pnl.props.ts:31:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0];` |
| `src/ui/cockpit/rail/pnl.props.ts:43:16` | `MemberExpression[computed=false][property.name='legs']` | yes | `const noun = view.plan.legs[0]?.instrument.kind === 'Option' ? 'Marks' : 'Mark';` |
| `src/ui/cockpit/rail/pnl.props.ts:67:16` | `MemberExpression[computed=false][property.name='legs']` | yes | `const side = view.plan.legs[0]?.instrument.kind === 'Option' ? view.plan.legs[0].side : undefined;` |
| `src/ui/cockpit/rail/pnl.props.ts:67:66` | `MemberExpression[computed=false][property.name='legs']` | yes | `const side = view.plan.legs[0]?.instrument.kind === 'Option' ? view.plan.legs[0].side : undefined;` |
| `src/ui/cockpit/replay/readout.props.ts:152:31` | `TSIndexedAccessType[indexType.literal.value='legs']` | **no** (T: a Trade Analysis output type) | `export const legWords = (leg: PlanTerms['legs'][number]): string => countWords(leg.side === 'Short', leg.quantity, leg.instrument);` |
| `src/ui/cockpit/replay/readout.props.ts:156:74` | `TSIndexedAccessType[indexType.literal.value='legs']` | **no** (T: a Trade Analysis output type) | `function conditionWords(condition: PlanTerms['conditions'][number], leg: PlanTerms['legs'][number]): string {` |
| `src/ui/cockpit/replay/readout.props.ts:161:82` | `TSIndexedAccessType[indexType.literal.value='legs']` | **no** (T: a Trade Analysis output type) | `export function conditionClause(condition: PlanTerms['conditions'][number], leg: PlanTerms['legs'][number]): string {` |
| `src/ui/cockpit/replay/readout.props.ts:171:15` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `const leg = plan?.terms.legs[0];` |
| `src/ui/cockpit/replay/readout.props.ts:177:10` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `...plan.terms.legs.map((l) => `Entry: ${legWords(l)} at ${money(l.entryPrice)}`),` |
| `src/ui/screens/ExitReceipt.tsx:71:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = trade.plan.legs[0];` |
| `src/ui/screens/ExitReceipt.tsx:88:66` | `MemberExpression[computed=false][property.name='legs']` | yes | `<span className="execution-what">{executionWhat(e, trade.plan.legs, timeZone)}</span>{' '}` |
| `src/ui/screens/ExpirationReceipt.tsx:34:16` | `MemberExpression[computed=false][property.name='legs']` | yes | `const side = trade.plan.legs[0]!.side;` |
| `src/ui/screens/PlanBox.tsx:16:15` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `const leg = column?.terms.legs[0];` |
| `src/ui/screens/PlanBox.tsx:24:14` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `{column.terms.legs.map((l, i) => (` |
| `src/ui/screens/PlanCheck.tsx:9:12` | `TSIndexedAccessType[indexType.literal.value='legs']` | yes | `type Leg = TradeDetailView['plan']['legs'][number];` |
| `src/ui/screens/PositionChangeFormBody.tsx:314:15` | `MemberExpression[computed=false][property.name='legs']` | yes | `const leg = view.plan.legs[0]!;` |
| `src/ui/screens/PositionChangeReceipt.tsx:93:66` | `MemberExpression[computed=false][property.name='legs']` | yes | `<span className="execution-what">{executionWhat(e, postCommit.trade.plan.legs, timeZone)}</span>{' '}` |
| `src/ui/screens/ReviewReflections.tsx:86:51` | `MemberExpression[computed=false][property.name='legs']` | yes | `<li key={e.factId}>{`${executionWhat(e, reflection.legs ?? [], timeZone)} @ ${price(e.price)}`}</li>` |
| `src/ui/screens/action-words.ts:15:15` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `const leg = terms?.legs[0];` |
| `src/ui/screens/action-words.ts:35:15` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `const leg = replay?.planColumn?.terms.legs[0];` |
| `src/ui/screens/action-words.ts:45:19` | `MemberExpression[computed=false][property.name='legs']` | yes (T) | `const short = replay?.planColumn?.terms.legs[0]?.side === 'Short';` |
| `src/ui/screens/confirmed-detail.ts:22:13` | `MemberExpression[computed=false][property.name='legs']` | yes | `legs: trade.plan.legs,` |
| `src/ui/screens/confirmed-detail.ts:29:34` | `MemberExpression[computed=false][property.name='legs']` | yes | `summary: plannedTradeSummary(trade.plan.legs),` |
| `src/ui/screens/trade-detail/Banner.tsx:23:23` | `MemberExpression[computed=false][property.name='legs']` | yes | `const optionLeg = view.plan.legs[0]?.instrument.kind === 'Option';` |
| `src/ui/screens/trade-detail/Position.tsx:48:3` | `ObjectPattern > Property[key.name='legs']` | yes | `legs,` |
| `src/ui/screens/trade-detail/Position.tsx:111:3` | `ObjectPattern > Property[key.name='legs']` | yes | `legs,` |
| `src/ui/screens/trade-detail/words.ts:20:26` | `TSIndexedAccessType[indexType.literal.value='legs']` | yes | `export type PlannedLeg = PlannedTradeDetail['plan']['legs'][number];` |
| `tools/capacity/measure-page.ts:313:72` | `MemberExpression[computed=false][property.name='legs']` | yes | `intent: { kind: 'ServesPlannedLeg' as const, plannedLegId: detail.view.plan.legs[0]!.factId },` |
| `tools/capacity/measure-page.ts:546:19` | `MemberExpression[computed=false][property.name='legs']` | yes | `planLeg = detail.view.plan.legs[0]!.factId;` |
| `tools/capacity/measure-page.ts:801:81` | `MemberExpression[computed=false][property.name='legs']` | yes | `planned.push({ tradeId: confirmed.receipt.tradeId, kind, instrument, legId: confirmed.postCommit.trade.plan.legs[0]!.factId, n });` |
| `tools/capacity/measure-page.ts:1029:68` | `MemberExpression[computed=false][property.name='legs']` | yes | `intent: { kind: 'ServesPlannedLeg' as const, plannedLegId: detail.view.plan.legs[0]!.factId },` |
| `tools/fixtures-freeze.ts:199:57` | `MemberExpression[computed=false][property.name='legs']` | yes | `intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },` |
| `tools/fixtures-freeze.ts:355:61` | `MemberExpression[computed=false][property.name='legs']` | yes | `intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },` |
| `tools/fixtures-freeze.ts:465:63` | `MemberExpression[computed=false][property.name='legs']` | yes | `intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },` |
| `tools/fixtures/freeze-seed6.ts:128:65` | `MemberExpression[computed=false][property.name='legs']` | yes | `intent: { kind: 'ServesPlannedLeg', plannedLegId: planned.plan.legs[0]!.factId },` |

### Hit count by file

| file | hits |
|---|---|
| `src/coordinators/daily-review/daily-review.ts` | 7 |
| `src/coordinators/daily-review/replay-strip.ts` | 1 |
| `src/coordinators/trade-views/trade-views.ts` | 9 |
| `src/coordinators/trade-workflows/record-position-change.ts` | 1 |
| `src/coordinators/workspace/restore.ts` | 1 |
| `src/ui/cockpit/drawers/plan-risk.props.ts` | 8 |
| `src/ui/cockpit/drawers/position.props.ts` | 3 |
| `src/ui/cockpit/drawers/today.props.ts` | 2 |
| `src/ui/cockpit/rail/conditions.props.ts` | 3 |
| `src/ui/cockpit/rail/identity.props.ts` | 1 |
| `src/ui/cockpit/rail/needs-you.props.ts` | 2 |
| `src/ui/cockpit/rail/pnl.props.ts` | 4 |
| `src/ui/cockpit/replay/readout.props.ts` | 5 |
| `src/ui/screens/ExitReceipt.tsx` | 2 |
| `src/ui/screens/ExpirationReceipt.tsx` | 1 |
| `src/ui/screens/PlanBox.tsx` | 2 |
| `src/ui/screens/PlanCheck.tsx` | 1 |
| `src/ui/screens/PositionChangeFormBody.tsx` | 1 |
| `src/ui/screens/PositionChangeReceipt.tsx` | 1 |
| `src/ui/screens/ReviewReflections.tsx` | 1 |
| `src/ui/screens/action-words.ts` | 3 |
| `src/ui/screens/confirmed-detail.ts` | 2 |
| `src/ui/screens/trade-detail/Banner.tsx` | 1 |
| `src/ui/screens/trade-detail/Position.tsx` | 2 |
| `src/ui/screens/trade-detail/words.ts` | 1 |
| `tools/capacity/measure-page.ts` | 4 |
| `tools/fixtures-freeze.ts` | 3 |
| `tools/fixtures/freeze-seed6.ts` | 1 |
| **total** | **73** (src 65 in 25 files; tools 8 in 3 files) |

By selector: MemberExpression (dot) 63; MemberExpression (computed) 0; ObjectPattern 2; TSIndexedAccessType 8.

### Reconciliation with section 8's "Leg reads" inventory

**Every hit is in the inventory except three**: `src/ui/cockpit/replay/readout.props.ts:152,156,161`, the type `PlanTerms['legs'][number]` where `PlanTerms = NonNullable<NonNullable<TradeReplayView['planColumn']>['terms']>` (readout.props.ts:149), i.e. Trade Analysis's own `ReplayPlanTerms.legs` (`src/domain/trade-analysis/replay-series.ts:125`). The inventory lists the value reads of the same field (`readout.props.ts:171,177`, Plan source T) but not these type reads.

**The T rows are caught by a name-based rule.** 11 hits read Trade Analysis's replay output, not the stored Plan: `replay-strip.ts:15`, `PlanBox.tsx:16,24`, `action-words.ts:15,35,45`, `readout.props.ts:152,156,161,171,177`. Section 3.9 says "Trade Analysis's own fields avoid the bare name (`plannedLegs`)", so `ReplayPlanTerms.legs` (replay-series.ts:125, built at :329 to :339) needs renaming in the task that adds the rule, or these 11 lines fail it. They are not false positives of the selectors, but they are not reads of the Plan either.

**No other false positives.** The rule does not fire on: `src/ui/screens/PlanForm.tsx:230` (`legs: [leg]`, writing), `src/app/bench-generator.ts:511,593` (a `TradeBuild.legs` type member and an object literal), `src/app/bench-generator.ts:1147,1168,1171,1174` (a local Instrument list from PlannedLeg facts: zero hits in that file), `src/ui/screens/NowBox.tsx:61,65,118` (a DOM ref named `legs`), `src/coordinators/daily-review/daily-review.ts:899` (object-literal shorthand `legs,` building `OwedReflection.legs`).

**Inventory rows the rule does not catch** (reads through a bare identifier, a copy, or in an allowed place):

| inventory row | why not caught | caught upstream? |
|---|---|---|
| `src/domain/trade-summary.ts:43,44,55,56,57` | reads the parameter `legs` (bare identifier) | yes: every caller passes `x.plan.legs` (`trade-views.ts:487`, `restore.ts:617`, `confirmed-detail.ts:29`) |
| `src/domain/strategy/index.ts:27-28` | parameter `legs` of `matchesShape` (owner row) | called from `modules/trade-record/section.ts:141` (allowed) and Trade Analysis |
| `src/coordinators/trade-workflows/record-position-change.ts:449,454` | local `legs` | yes: `:447` |
| `src/ui/screens/execution-line.ts:13` | parameter `legs` of `executionWhat` | yes: callers `ExitReceipt.tsx:88`, `PositionChangeReceipt.tsx:93`, `ReviewReflections.tsx:86`, `Position.tsx:48,111` (destructured prop) |
| `src/ui/screens/trade-detail/Position.tsx:61,130` | the destructured local | yes: `:48,111` (ObjectPattern) and `position.props.ts:16,77` |
| `src/coordinators/daily-review/daily-review.ts:899` | object-literal write of `OwedReflection.legs` | the source `:882` is caught; the reader `ReviewReflections.tsx:86` (`reflection.legs`) is caught |
| `src/ui/screens/trade-detail/words.ts:24`, `src/ui/screens/PlanCheck.tsx:16,20-23` | values typed by the caught `['legs']` types | yes: `words.ts:20`, `PlanCheck.tsx:9` |
| `src/ui/screens/closed-card.ts:15,39,48` | reads `summary.plan.side` (a coordinator copy, C), no `legs` name | the copy is built at `daily-review.ts:351` (caught) |
| `src/app/bench-generator.ts:1147,1168,1171,1174-1175` | local Instrument list from facts, not a Plan | n/a (owner-level tally; nothing to catch) |
| `src/modules/trade-record/*` (section.ts:141, trade-record.ts:75,85,96,596,598,601) | allowed place | n/a |

So the rule's blind spot is a value that left a `.legs` read and travels on under another name (a parameter, a local, a copied object). Every such row in the inventory has its `.legs` read caught somewhere upstream, except the bench tally (not a Plan read).

Tools: all 8 inventory rows caught (`tools/fixtures-freeze.ts:199,355,465`, `tools/fixtures/freeze-seed6.ts:128`, `tools/capacity/measure-page.ts:313,546,801,1029`). `tools/fixture-views.test.ts` is exempt by `*.test.ts`.

## Part 2. Names

Command for each name (fixed string; `--exclude-dir=worktrees` keeps `.claude/worktrees/`, which holds other worktrees, out of the search):
```
grep -rnF --exclude-dir=worktrees '<name>' tools src e2e tests .claude
```
For names that are substrings of others, `-w` was also run. Categories: **product** = `src/` non-test; **tools** = `tools/` non-test; **test** = `*.test.ts(x)`, `tests/`, `e2e/`, test support. **`.claude/` (outside worktrees) had no hit for any name.**

### Summary

| name | product (file:count) | tools | test (file:count) | note |
|---|---|---|---|---|
| `trade-summary` | src/ui/screens/confirmed-detail.ts:1, src/coordinators/workspace/restore.ts:1, src/coordinators/workspace/backup-types.ts:1, src/coordinators/daily-review/daily-review.ts:1, src/coordinators/daily-review/types.ts:1, src/coordinators/trade-views/trade-views.ts:1 | 0 | tests/support/option-detail-fixtures.ts:1, tests/support/closed-detail-fixtures.ts:1 | import paths of `domain/trade-summary.ts`; the file itself is not matched by its own name |
| `plannedLongStockSummary` | src/coordinators/trade-views/trade-views.ts:1, src/domain/trade-summary.ts:2 | 0 | 0 |  |
| `plannedTradeSummary` | src/ui/screens/confirmed-detail.ts:2, src/coordinators/workspace/restore.ts:2, src/coordinators/trade-views/trade-views.ts:2, src/domain/trade-summary.ts:1 | 0 | 0 |  |
| `closedLongStockSummary` | src/coordinators/trade-views/trade-views.ts:2, src/domain/trade-summary.ts:1 | 0 | tests/support/closed-detail-fixtures.ts:2 |  |
| `openTradeSummary` | src/coordinators/daily-review/daily-review.ts:4, src/domain/trade-summary.ts:1, src/coordinators/trade-views/trade-views.ts:2 | 0 | 0 |  |
| `openLongStockSummary` | src/domain/trade-summary.ts:2 | 0 | 0 |  |
| `plannedSummaryOf` | src/coordinators/trade-views/trade-views.ts:3 | 0 | 0 |  |
| `closedSummaryOf` | src/coordinators/trade-views/trade-views.ts:3 | 0 | 0 |  |
| `openSummaryOf` | src/coordinators/trade-views/trade-views.ts:3 | 0 | 0 |  |
| `ContractExpiration` | src/coordinators/trade-views/trade-views.ts:3, src/coordinators/trade-views/index.ts:1, src/coordinators/trade-workflows/trade-workflows.ts:3 | 0 | 0 |  |
| `expirationLineOf` | src/coordinators/trade-workflows/trade-workflows.ts:2, src/coordinators/trade-views/trade-views.ts:4, src/coordinators/trade-views/index.ts:1 | 0 | 0 |  |
| `optionContractOf` | src/coordinators/trade-views/trade-views.ts:3 | 0 | 0 |  |
| `optionSide` | src/ui/screens/ExitReceipt.tsx:2, src/coordinators/daily-review/types.ts:1, src/coordinators/daily-review/daily-review.ts:1 | 0 | src/ui/screens/ReviewOwed.test.tsx:1 |  |
| `OwedReflection` | src/ui/screens/held-review.ts:2, src/ui/screens/ReviewOwedCard.tsx:8, src/ui/screens/ReviewReflections.tsx:4, src/ui/screens/ReviewView.tsx:2, src/coordinators/daily-review/daily-review.ts:10, src/coordinators/daily-review/types.ts:12, src/coordinators/workspace/capabilities.ts:2, src/coordinators/daily-review/index.ts:1, src/app/routes.ts:2, src/app/types.ts:4 | 0 | src/ui/screens/ReviewReflections.test.tsx:4, src/ui/screens/ReviewCard.test.tsx:4, src/ui/screens/ReviewCards.test.tsx:10, src/ui/screens/ReviewOwed.test.tsx:25, src/ui/screens/ReviewView.test.tsx:3, src/ui/screens/held-review.test.ts:2, src/coordinators/workspace/workspace.test.ts:2, src/ui/screens/ReviewExpiration.test.tsx:3, tests/integration/d95/capabilities.test.ts:2 | matches `OwedReflectionItem`, `OwedReflectionsTrade`, `OwedReflectionsCard` too; the field being removed is `OwedReflection.legs` (`types.ts:336`); see below |
| `executionWhat` | src/ui/screens/ExitReceipt.tsx:2, src/ui/screens/ReviewReflections.tsx:2, src/ui/screens/trade-detail/Position.tsx:2, src/ui/screens/execution-line.ts:1, src/ui/screens/PositionChangeReceipt.tsx:2 | 0 | 0 |  |
| `optionTrade` | src/ui/cockpit/drawers/journal.props.ts:2, src/ui/cockpit/drawers/plan-risk.props.ts:2, src/ui/cockpit/drawers/price-history.props.ts:4, src/app/bench.ts:1, src/ui/cockpit/drawers/today.props.ts:22, src/ui/screens/MarksGrid.tsx:2, src/app/bench-generator.ts:3, src/delivery/capacity-basis.json:1 | tools/bench-run.ts:1, tools/fixtures-freeze.ts:6, tools/bench/restore-checks.ts:3, tools/capacity/profile.ts:2 | tools/bench/restore-checks.test.ts:1, src/ui/screens/PositionChangeFormOptions.test.tsx:6, src/coordinators/settlement.test.ts:2, src/coordinators/daily-review/day.test.ts:9, src/ui/screens/ReviewOwed.test.tsx:2, src/app/bench-generator.test.ts:4, src/coordinators/trade-workflows/record-position-change-options.test.ts:9, src/modules/trade-record/option-section.test.ts:11, tests/integration/d7/capacity-profile.test.ts:1, tests/support/option-trade-fixtures.ts:1 | most hits are other things (fixtures-freeze `optionTrade()`, `optionTrades` counters, test fixture names); see -w and the lines |
| `isOption` | src/ui/cockpit/rail/conditions.props.ts:4, src/ui/screens/PlanForm.tsx:3, src/domain/mark-slip/mark-slip.ts:3, src/app/bench-generator.ts:7 | 0 | 0 | only `conditions.props.ts` is the removal; PlanForm.tsx, mark-slip.ts, bench-generator.ts are unrelated locals |
| `optionLeg` | src/ui/cockpit/drawers/plan-risk.props.ts:2, src/ui/screens/trade-detail/Banner.tsx:2 | 0 | 0 | plan-risk.props.ts:194 and trade-detail/Banner.tsx:23 |
| `observationsOf` | src/coordinators/valuation/value-trade.ts:2, src/app/bench-generator.ts:2 | 0 | e2e/d9r2/drafts.spec.ts:2, e2e/d11/offline.spec.ts:2, e2e/d4/expected-mark.spec.ts:2, e2e/d4/kill.spec.ts:2, e2e/d4/review.spec.ts:3, e2e/d4/offline.spec.ts:2, e2e/d4/gaps.spec.ts:2, e2e/d5r/durability.spec.ts:3, e2e/d5r/review.spec.ts:3, e2e/d7/marks-zero.spec.ts:2, e2e/d95/offline.spec.ts:3, e2e/d95/resize.spec.ts:3, e2e/d95/keyboard-day.spec.ts:2, tests/integration/d11/manual-sticky.test.ts:2, tests/integration/d11/recover.test.ts:2, e2e/d9r2/support.ts:1, tests/integration/d11/support.ts:1, e2e/d4/correct-mark.spec.ts:2, e2e/d4/support.ts:1, e2e/d5r/marks.spec.ts:5, tests/integration/d11/acknowledge.test.ts:5, tests/integration/d11/closing-stamp.test.ts:2, tests/integration/d11/provisional.test.ts:4, tests/integration/d11/rebuild.test.ts:3, tests/conformance/variant-adapter.ts:3, e2e/d9r2/responsive-a11y.spec.ts:2, e2e/d4/acknowledge.spec.ts:2, e2e/d4/no-save.spec.ts:2, e2e/d95/slip-questions.spec.ts:2 | product: `value-trade.ts:63,127` is the removal; `bench-generator.ts:684,1260` is an unrelated function; e2e/tests hits are an unrelated helper |
| `unreadObservations` | src/coordinators/valuation/value-trade.ts:4 | 0 | 0 |  |
| `provisionalOf` | src/ui/screens/TradeDetail.tsx:2, src/coordinators/valuation/value-trade.ts:2 | 0 | 0 |  |
| `ProvisionalValuation` | src/coordinators/trade-views/trade-views.ts:3, src/coordinators/valuation/index.ts:1, src/coordinators/valuation/value-trade.ts:3 | 0 | 0 |  |
| `markValued` | src/ui/cockpit/drawers/today.props.ts:1, src/ui/screens/TradeList.tsx:1, src/coordinators/valuation/value-trade.ts:2, src/coordinators/trade-views/trade-views.ts:2 | 0 | src/ui/cockpit/rail/conditions.props.test.ts:1, src/ui/cockpit/rail/needs-you.props.test.tsx:2, src/ui/screens/TradeDetailLatestPrices.test.tsx:2, src/ui/screens/TradeListLatestPrices.test.tsx:2, src/coordinators/trade-views/provisional.test.ts:4, tests/integration/d11/provisional.test.ts:1 |  |
| `pricesAt` | src/ui/useLatestPrices.ts:1, src/ui/screens/TradeList.tsx:3, src/ui/screens/TradeDetail.tsx:2, src/coordinators/trade-views/trade-views.ts:2, src/coordinators/valuation/value-trade.ts:3 | 0 | src/ui/cockpit/rail/conditions.props.test.ts:1, src/ui/cockpit/rail/needs-you.props.test.tsx:2, src/ui/screens/TradeDetailLatestPrices.test.tsx:1, src/ui/screens/TradeListLatestPrices.test.tsx:2, src/coordinators/trade-views/provisional.test.ts:2, tests/integration/d11/provisional.test.ts:2 | 2 of the 21 are imports of `pricesAtLine` (TradeList.tsx:15, TradeDetail.tsx:13); -w gives 19 |
| `markProvenance` | src/coordinators/trade-views/trade-views.ts:3 | 0 | 0 |  |
| `figuresOf` | src/ui/cockpit/rail/pnl.props.ts:2, src/coordinators/daily-review/daily-review.ts:2, src/domain/trade-analysis/replay-series.ts:2 | 0 | src/coordinators/daily-review/daily-review.test.ts:5, tests/integration/d11/replay-bars.test.ts:2, tests/integration/d6/missing-mark.test.ts:2 | removal is `daily-review.ts:377,978`; `pnl.props.ts:84,87` and `replay-series.ts:222,423` are other functions of the same name |
| `provisionalMeterOf` | src/coordinators/trade-views/trade-views.ts:2 | 0 | 0 |  |
| `meterOf` | src/coordinators/trade-views/trade-views.ts:2 | 0 | src/ui/screens/ReviewCards.test.tsx:4, src/coordinators/daily-review/meter.test.ts:5, e2e/d9/meter-a11y.spec.ts:19, e2e/d5r/responsive-a11y.spec.ts:5, e2e/d5r/support.ts:1, e2e/d7p/layout.spec.ts:2, e2e/d5r/marks.spec.ts:3, e2e/d5r/sliders.spec.ts:20, e2e/d5r/review.spec.ts:5, tests/integration/d9/meter.test.ts:5 | matches `provisionalMeterOf`; trade-views.ts:464,965 is a different function (`meterOf`, the Detail meter); the test/e2e hits are unrelated local helpers |
| `staleContext` | src/ui/cockpit/drawers/today.props.ts:1, src/coordinators/valuation/dated-line.ts:1, src/modules/market-data/market-data.ts:2, src/coordinators/trade-views/trade-views.ts:1, src/domain/trade-analysis/evaluate.ts:2 | 0 | src/ui/cockpit/drawers/today.props.test.ts:1, src/coordinators/daily-review/settlement.test.ts:1, src/coordinators/daily-review/daily-review.test.ts:1, src/domain/trade-analysis/evaluate.test.ts:7, tests/integration/d7sp/review-valuation.test.ts:1, tests/fixtures/backup-v5-blocked/expected-views.json:6, tests/fixtures/backup-v8/expected-views.json:6, tests/fixtures/backup-v7/expected-views.json:6, tests/fixtures/backup-v6-blocked/expected-views.json:6, tests/fixtures/workspace-v8-provider/expected-views.json:2, tests/integration/d4/expected-mark.test.ts:1, tests/fixtures/workspace-v5/expected-views.json:6, tests/fixtures/workspace-v7/expected-views.json:6, tests/fixtures/workspace-v8/expected-views.json:6, tests/fixtures/workspace-v6/expected-views.json:6, tests/fixtures/backup-v8-provider/expected-views.json:2 | `market-data.ts` hits are `staleContextOf` (a different function); fixtures are expected-views JSON |
| `coveredSubtotal` | src/domain/trade-analysis/evaluate.ts:2 | 0 | src/domain/trade-analysis/evaluate.test.ts:2, tests/fixtures/workspace-v7/expected-views.json:27, tests/fixtures/workspace-v6/expected-views.json:25, tests/fixtures/backup-v7-seed6/expected-views.json:23, tests/fixtures/workspace-v4/expected-views.json:8, tests/fixtures/backup-v4-blocked/expected-views.json:8, tests/fixtures/backup-v7/expected-views.json:27, tests/fixtures/backup-v6-blocked/expected-views.json:25, tests/fixtures/backup-v3-blocked/expected-views.json:6, tests/fixtures/backup-v8/expected-views.json:27, tests/fixtures/workspace-v3/expected-views.json:6, tests/fixtures/backup-v8-provider/expected-views.json:21, tests/fixtures/workspace-v5/expected-views.json:21, tests/fixtures/workspace-v8/expected-views.json:27, tests/fixtures/workspace-v7-seed6/expected-views.json:23, tests/fixtures/backup-v5-blocked/expected-views.json:21, tests/fixtures/workspace-v8-provider/expected-views.json:21 | only in Trade Analysis (`evaluate.ts:204,606`) and fixtures |
| `underlyingMarkResolution` | src/ui/cockpit/drawers/today.props.ts:2, src/coordinators/trade-views/trade-views.ts:2 | 0 | src/ui/cockpit/drawers/today.props.test.ts:2, src/coordinators/trade-views/option-views.test.ts:1, tests/fixtures/backup-v8/expected-views.json:2, tests/fixtures/workspace-v8/expected-views.json:2, tests/fixtures/backup-v8-provider/expected-views.json:2, tests/fixtures/workspace-v7-seed6/expected-views.json:2, tests/fixtures/workspace-v8-provider/expected-views.json:2, tests/fixtures/backup-v7-seed6/expected-views.json:2 |  |
| `underlyingMark` | src/ui/cockpit/replay/replay.types.ts:1, src/ui/cockpit/drawers/today.props.ts:5, src/ui/cockpit/replay/price-strip.tsx:11, src/coordinators/settlement.ts:2, src/ui/cockpit/replay/plot.props.ts:1, src/coordinators/daily-review/daily-review.ts:2, src/coordinators/trade-views/trade-views.ts:4, src/domain/trade-analysis/evaluate.ts:8, src/domain/trade-analysis/expiration-standing.ts:3 | 0 | src/ui/cockpit/rail/pnl.props.test.tsx:3, src/ui/cockpit/rail/conditions.props.test.ts:11, src/ui/cockpit/replay/corridor.test.tsx:9, src/ui/cockpit/rail/identity.props.test.tsx:1, src/ui/cockpit/replay/plot.props.test.ts:2, src/ui/cockpit/rail/needs-you.props.test.tsx:3, src/ui/cockpit/replay/frame.test.tsx:2, src/ui/cockpit/replay/price-strip.test.tsx:1, src/ui/cockpit/drawers/position.props.test.tsx:2, src/ui/cockpit/drawers/today.props.test.ts:10, src/ui/cockpit/drawers/payoff.test.tsx:3, src/ui/cockpit/drawers/plan-risk.test.tsx:4, src/ui/screens/NowBox.test.tsx:2, src/ui/screens/TradeDetail.test.tsx:1, src/ui/screens/trade-detail/Placed.test.tsx:2, src/ui/screens/trade-detail/Payoff.test.tsx:2, src/ui/screens/trade-detail/test-support.ts:1, src/coordinators/trade-views/option-views.test.ts:2, src/ui/screens/trade-detail/Cockpit.test.tsx:1, src/ui/screens/trade-detail/SettlementDue.test.tsx:2, src/coordinators/valuation/option-attention.test.ts:2, tests/fixtures/backup-v8/expected-views.json:3, tests/fixtures/backup-v7/expected-views.json:1, tests/fixtures/workspace-v7/expected-views.json:1, tests/fixtures/workspace-v8/expected-views.json:3, tests/fixtures/backup-v8-provider/expected-views.json:4, tests/fixtures/workspace-v7-seed6/expected-views.json:4, tests/fixtures/backup-v7-seed6/expected-views.json:4, tests/fixtures/workspace-v8-provider/expected-views.json:4, src/domain/trade-analysis/expiration-standing.test.ts:2, tests/integration/d7/marks.test.ts:1, tests/integration/d7/missing-mark.test.ts:1, tests/support/option-detail-fixtures.ts:4 | matches `underlyingMarkResolution`; most hits are unrelated fields (replay plot `underlyingMark`, settlement and expiration-standing params, evaluate locals); the Detail field is `trade-views.ts:282,920` |
| `revisionId: 'provisional'` | src/coordinators/valuation/value-trade.ts:1 | 0 | 0 |  |
| `provisional.prices.find` | src/ui/cockpit/drawers/today.props.ts:1 | 0 | 0 |  |
| `sessionsLeft` | src/ui/screens/now-box.props.ts:1, src/ui/screens/DayCard.tsx:2, src/coordinators/daily-review/types.ts:3, src/coordinators/daily-review/daily-review.ts:2 | 0 | src/ui/screens/DayCard.test.tsx:1, src/coordinators/daily-review/day.test.ts:3, src/ui/screens/NowBox.test.tsx:3, src/coordinators/daily-review/settlement.test.ts:1, tests/integration/d95/day.test.ts:1, tests/fixtures/workspace-v8/expected-views.json:1, tests/fixtures/backup-v8-provider/expected-views.json:1, tests/fixtures/backup-v7-seed6/expected-views.json:1, tests/fixtures/backup-v8/expected-views.json:1, tests/fixtures/workspace-v8-provider/expected-views.json:1, tests/fixtures/workspace-v7-seed6/expected-views.json:1 | proxy for `DailyTradeReview.expiration`; types.ts has 3 (one is :394, two are the Day card's `expirations` list at :239,242, a different field) |
| `LotMatchesTable` | src/ui/screens/LotMatchesTable.tsx:1, src/ui/cockpit/drawers/position.props.ts:2, src/ui/screens/ExpirationReceipt.tsx:2, src/ui/screens/ExitReceipt.tsx:2 | 0 | 0 | the `option` prop: LotMatchesTable.tsx:23,35,50,51; passed at position.props.ts:64 |
| `pricesAt (-w)` | src/ui/useLatestPrices.ts:1, src/coordinators/trade-views/trade-views.ts:2, src/ui/screens/TradeList.tsx:2, src/ui/screens/TradeDetail.tsx:1, src/coordinators/valuation/value-trade.ts:3 | 0 | src/ui/cockpit/rail/conditions.props.test.ts:1, src/ui/screens/TradeDetailLatestPrices.test.tsx:1, src/ui/screens/TradeListLatestPrices.test.tsx:2, src/ui/cockpit/rail/needs-you.props.test.tsx:2, tests/integration/d11/provisional.test.ts:2, src/coordinators/trade-views/provisional.test.ts:2 |  |
| `isOption (-w)` | src/ui/cockpit/rail/conditions.props.ts:4, src/ui/screens/PlanForm.tsx:3, src/app/bench-generator.ts:4, src/domain/mark-slip/mark-slip.ts:3 | 0 | 0 |  |
| `optionTrade (-w)` | src/ui/cockpit/drawers/journal.props.ts:2, src/ui/cockpit/drawers/plan-risk.props.ts:2, src/ui/screens/MarksGrid.tsx:2, src/ui/cockpit/drawers/price-history.props.ts:4, src/ui/cockpit/drawers/today.props.ts:22 | tools/fixtures-freeze.ts:6 | src/ui/screens/PositionChangeFormOptions.test.tsx:6, src/coordinators/daily-review/day.test.ts:9, src/ui/screens/ReviewOwed.test.tsx:2, src/coordinators/settlement.test.ts:2, src/coordinators/trade-workflows/record-position-change-options.test.ts:9, src/modules/trade-record/option-section.test.ts:11, tests/support/option-trade-fixtures.ts:1 |  |
| `meterOf (-w)` | src/coordinators/trade-views/trade-views.ts:2 | 0 | src/ui/screens/ReviewCards.test.tsx:4, src/coordinators/daily-review/meter.test.ts:5, e2e/d7p/layout.spec.ts:2, e2e/d5r/marks.spec.ts:3, e2e/d5r/responsive-a11y.spec.ts:5, e2e/d9/meter-a11y.spec.ts:19, e2e/d5r/sliders.spec.ts:20, e2e/d5r/support.ts:1, e2e/d5r/review.spec.ts:5, tests/integration/d9/meter.test.ts:5 |  |
| `optionLeg (-w)` | src/ui/cockpit/drawers/plan-risk.props.ts:2, src/ui/screens/trade-detail/Banner.tsx:2 | 0 | 0 |  |
| `underlyingMark (-w)` | src/ui/cockpit/replay/replay.types.ts:1, src/ui/cockpit/replay/plot.props.ts:1, src/ui/cockpit/drawers/today.props.ts:3, src/ui/cockpit/replay/price-strip.tsx:11, src/coordinators/daily-review/daily-review.ts:2, src/domain/trade-analysis/evaluate.ts:8, src/domain/trade-analysis/expiration-standing.ts:3, src/coordinators/settlement.ts:2, src/coordinators/trade-views/trade-views.ts:2 | 0 | src/ui/cockpit/rail/needs-you.props.test.tsx:3, src/ui/cockpit/rail/pnl.props.test.tsx:3, src/ui/cockpit/replay/corridor.test.tsx:9, src/ui/cockpit/replay/plot.props.test.ts:2, src/ui/cockpit/drawers/payoff.test.tsx:3, src/ui/cockpit/drawers/plan-risk.test.tsx:4, src/ui/cockpit/replay/price-strip.test.tsx:1, src/ui/cockpit/rail/conditions.props.test.ts:11, src/ui/cockpit/rail/identity.props.test.tsx:1, src/ui/screens/NowBox.test.tsx:2, src/ui/screens/TradeDetail.test.tsx:1, src/ui/cockpit/replay/frame.test.tsx:2, src/coordinators/trade-views/option-views.test.ts:1, src/coordinators/valuation/option-attention.test.ts:2, src/ui/screens/trade-detail/Placed.test.tsx:2, src/ui/screens/trade-detail/Payoff.test.tsx:2, src/ui/cockpit/drawers/position.props.test.tsx:2, src/ui/screens/trade-detail/test-support.ts:1, src/domain/trade-analysis/expiration-standing.test.ts:2, src/ui/cockpit/drawers/today.props.test.ts:8, tests/integration/d7/marks.test.ts:1, tests/fixtures/workspace-v7/expected-views.json:1, tests/fixtures/workspace-v8/expected-views.json:1, tests/fixtures/workspace-v7-seed6/expected-views.json:2, tests/fixtures/workspace-v8-provider/expected-views.json:2, tests/fixtures/backup-v7-seed6/expected-views.json:2, src/ui/screens/trade-detail/Cockpit.test.tsx:1, src/ui/screens/trade-detail/SettlementDue.test.tsx:2, tests/integration/d7/missing-mark.test.ts:1, tests/support/option-detail-fixtures.ts:4, tests/fixtures/backup-v8-provider/expected-views.json:2, tests/fixtures/backup-v7/expected-views.json:1, tests/fixtures/backup-v8/expected-views.json:1 |  |
| `figuresOf (-w)` | src/ui/cockpit/rail/pnl.props.ts:2, src/coordinators/daily-review/daily-review.ts:2, src/domain/trade-analysis/replay-series.ts:2 | 0 | src/coordinators/daily-review/daily-review.test.ts:5, tests/integration/d6/missing-mark.test.ts:2, tests/integration/d11/replay-bars.test.ts:2 |  |

### DailyTradeReview's expiration (the Review card's single expiration)

```
grep -n 'expiration' src/coordinators/daily-review/types.ts
grep -n 'expiration' src/ui/screens/now-box.props.ts
```
```
178:  // Between Marks and the walk; present only when a settlement is due, ordered by expiration date then Trade identity.
204:  // Every obligation is resolved, but the Review Date's Settle Later stands in for an expiration still to record (A316): the trades it
208:// What is still to go on the day, counted from the same facts as the completion's reasons (A300). An expiration to settle owes no Action
216:  readonly expirations: number;
238:  // option contract still held that expires after the Review Date, grouped by expiration date, soonest first, in the walk's order within a date.
239:  // `sessionsLeft` counts the session dates after the Review Date through the expiration; absent where the calendar does not cover them.
242:    readonly expirations: readonly { readonly expiration: string; readonly sessionsLeft?: number; readonly contracts: readonly { readonly tradeId: string; readonly instrument: OptionInstrument }[] }[];
392:  // The open option contract's expiration date and the session dates after the Review Date through it (T95.17, decision 131); absent for a Trade
394:  readonly expiration?: { readonly date: string; readonly sessionsLeft?: number };
395:  // The option contracts the Trade still holds at or past expiration; empty otherwise. The signed quantity carries the
396:  // assignment or exercise explanation, the settlement time the Record expiration route (A111, A112, decision 88).
398:  // Where the contract settlement is due on finished, from the Underlying's Mark for the expiration session (A314); present only with a settlement
400:  readonly expirationStanding?: CalculationResult<ExpirationStandingFigures>;
469:      // What happened: each effective fill in Fact Order and each expiration the Trade recorded, one line each (never summed).
471:      readonly expirations: readonly { readonly quantity: string; readonly economicTime: Instant }[];
---
50:  // An option's expiration figures, held behind "More figures" (W92); absent for a Trade with none.
105:function worthWords(underlying: string, atClose: Evaluation['expirationValueAtUnderlyingClose'], timeZone: string | undefined): readonly string[] {
111:// The Expiration row (W90): the date, the sessions left or "expired", and what the Position is worth at expiration with the Underlying where its latest Mark has it.
112:function expirationRow(trade: DailyTradeReview, evaluation: Evaluation, timeZone: string | undefined): readonly NowRow[] {
113:  const { expiration } = trade;
114:  if (!expiration) return [];
115:  const date = shortDate(expiration.date);
117:  const { expirationValueAtUnderlyingClose: atClose } = evaluation;
118:  const sessions = expiration.sessionsLeft === undefined ? [] : [plural(expiration.sessionsLeft, 'session', 'sessions')];
209:    rows: [...extremeRows(session.evaluation, timeZone), ...ratioRow(session.evaluation, timeZone), ...realizedRow(trade, session.evaluation, session.date, timeZone), ...expirationRow(trade, session.evaluation, timeZone)],
```
The field is `types.ts:394` (`readonly expiration?: { readonly date: string; readonly sessionsLeft?: number }`). Built at:
```
src/coordinators/daily-review/daily-review.ts:980:     const contract = valuation?.state.positions.find(({ instrument, openLots }) => instrument.kind === 'Option' && openLots.length > 0)?.instrument;
src/coordinators/daily-review/daily-review.ts:981:     const sessions = contract?.kind === 'Option' && !settlementDueOn(contract, reviewDate) ? read.sessionDatesBetween(dayAfter(reviewDate), contract.expiration) : undefined;
src/coordinators/daily-review/daily-review.ts:989:     // A314: where the contract finished, from the replay's Mark for the expiration session; no read of its own.
src/coordinators/daily-review/daily-review.ts:990:     const standing = expirationStandingOf(read, replay, valuation, settlement[0]?.instrument);
src/coordinators/daily-review/daily-review.ts:1031:           ...(contract?.kind === 'Option' && { expiration: { date: contract.expiration, ...(sessions?.kind === 'Sessions' && { sessionsLeft: sessions.dates.length }) } }),
src/coordinators/daily-review/daily-review.ts:1032:           ...(standing && { expirationStanding: standing }),
src/coordinators/daily-review/daily-review.ts
```
Product reader: `src/ui/screens/now-box.props.ts:112-118` (`expirationRow`, called at :209). Test readers: `src/ui/screens/NowBox.test.tsx:291,295,299,305,315` (build `expiration: { date, sessionsLeft }`); `grep -rln 'expiration: { date' src tests e2e` gives only `NowBox.test.tsx` and `daily-review.ts`. Other `sessionsLeft` hits (DayCard.tsx, day.test.ts, settlement.test.ts, d95/day.test.ts, fixtures) belong to the Day card's `expirations` list (`types.ts:242`), not to this field.

### OwedReflection.legs

`src/coordinators/daily-review/types.ts:336`: `readonly legs?: readonly { readonly factId: string; readonly side: 'Long' | 'Short' }[];`. Written at `daily-review.ts:882` (read) / `:899` (field). Product reader: `src/ui/screens/ReviewReflections.tsx:86`. Test assertions on it: `src/coordinators/daily-review/reflections.test.ts:60,68`, `src/coordinators/daily-review/card-kinds.test.ts:86,112`.

### The option flags of section 3.1

```
grep -n 'option' src/ui/screens/LotMatchesTable.tsx
23:  option = false,
34:  // An option Trade's matches are headed Opened and Closed (row 20.13); a stock's Bought and Sold.
35:  readonly option?: boolean;
50:          <th scope="col">{option ? 'Opened' : 'Bought'}</th>
51:          <th scope="col">{option ? 'Closed' : 'Sold'}</th>
grep -n 'option' src/ui/cockpit/drawers/price-history.props.ts
31:function markCell(session: Session, instrument: Instrument, optionTrade: boolean, timeZone: string): Cell {
41:  // An Underlying's price has no "$" on an option Trade (C3); a stock Trade's Mark is money (C1), as in Today and the Journal.
42:  const format = instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice : decimalMoney;
74:  const optionTrade = replay.instruments.some((i) => i.kind === 'Option');
79:      return { session: session.date, weekday, date: date.join(' '), cells: [...replay.instruments.map((i) => markCell(session, i, optionTrade, timeZone)), pnlCell(session)] };
grep -n 'option' src/ui/cockpit/drawers/journal.props.ts
142:  // An option's price has a "$"; an Underlying's keeps the Underlying format (convention C3), unless the Trade is a stock Trade, whose price is money.
143:  const optionTrade = replay.sessions.some((session) => session.marks.some((mark) => mark.instrument.kind === 'Option'));
144:  const priceOf = (instrument: Instrument, price: string): string => (instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice(price) : decimalMoney(price));
```
Note: `price-history.props.ts:74` and `journal.props.ts:143` derive the flag from the replay's Instruments/Marks (not from the Plan); `MarksGrid.tsx:161` does the same (section 3.1 leaves `MarksGrid.tsx:161`, `price-history.props.ts:74`, `journal.props.ts:143` to D10 as `instruments` picks). `today.props.ts:307`, `plan-risk.props.ts:130,194`, `position.props.ts:64` (LotMatchesTable's `option`), `Banner.tsx:23`, `conditions.props.ts:21` derive it from `plan.legs[0]` and are caught by the legs rule.

### Full grep output per name

#### `trade-summary` (8 lines)

```
grep -rnF --exclude-dir=worktrees 'trade-summary' tools src e2e tests .claude
src/ui/screens/confirmed-detail.ts:1:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/restore.ts:9:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/backup-types.ts:5:import type { TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/daily-review.ts:4:import { openTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/types.ts:6:import type { TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/trade-views/trade-views.ts:28:import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
tests/support/option-detail-fixtures.ts:9:import { optionSummary } from '../../src/domain/trade-summary.ts';
tests/support/closed-detail-fixtures.ts:6:import { closedLongStockSummary } from '../../src/domain/trade-summary.ts';
```

#### `plannedLongStockSummary` (3 lines)

```
grep -rnF --exclude-dir=worktrees 'plannedLongStockSummary' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:58:// Moved to the domain beside plannedLongStockSummary; still reached through this module.
src/domain/trade-summary.ts:37:export function plannedLongStockSummary(
src/domain/trade-summary.ts:56:  if (first.instrument.kind !== 'Option') return plannedLongStockSummary(legs);
```

#### `plannedTradeSummary` (7 lines)

```
grep -rnF --exclude-dir=worktrees 'plannedTradeSummary' tools src e2e tests .claude
src/ui/screens/confirmed-detail.ts:1:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/ui/screens/confirmed-detail.ts:29:    summary: plannedTradeSummary(trade.plan.legs),
src/coordinators/workspace/restore.ts:9:import { plannedTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/workspace/restore.ts:617:          const tradeSummary = { underlying: document.underlying, summary: plannedTradeSummary(analysisInputOf(document).plan.legs) };
src/coordinators/trade-views/trade-views.ts:28:import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/trade-views/trade-views.ts:487:const plannedSummaryOf = (analysis: TradeAnalysisRecord): TradeSummary => plannedTradeSummary(analysis.plan.legs);
src/domain/trade-summary.ts:52:export function plannedTradeSummary(
```

#### `closedLongStockSummary` (5 lines)

```
grep -rnF --exclude-dir=worktrees 'closedLongStockSummary' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:28:import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/trade-views/trade-views.ts:496:  if (!contract) return closedLongStockSummary(derived);
src/domain/trade-summary.ts:62:export function closedLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
tests/support/closed-detail-fixtures.ts:6:import { closedLongStockSummary } from '../../src/domain/trade-summary.ts';
tests/support/closed-detail-fixtures.ts:21:  const summary = closedLongStockSummary(derived);
```

#### `openTradeSummary` (7 lines)

```
grep -rnF --exclude-dir=worktrees 'openTradeSummary' tools src e2e tests .claude
src/coordinators/daily-review/daily-review.ts:4:import { openTradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/daily-review/daily-review.ts:338:  const held = openTradeSummary(analysis.plan.legs[0]!.instrument, derivation);
src/coordinators/daily-review/daily-review.ts:348:    const position = openTradeSummary(analysis.plan.legs[0]!.instrument, state);
src/coordinators/daily-review/daily-review.ts:379:  const summary = openTradeSummary(contract, valuation.state);
src/domain/trade-summary.ts:72:export function openTradeSummary(instrument: Instrument, derived: DerivedTradeState): TradeSummary | undefined {
src/coordinators/trade-views/trade-views.ts:28:import { closedLongStockSummary, openTradeSummary, optionSummary, plannedTradeSummary, type TradeSummary } from '../../domain/trade-summary.ts';
src/coordinators/trade-views/trade-views.ts:491:  openTradeSummary(analysis.plan.legs[0]!.instrument, derived);
```

#### `openLongStockSummary` (2 lines)

```
grep -rnF --exclude-dir=worktrees 'openLongStockSummary' tools src e2e tests .claude
src/domain/trade-summary.ts:73:  if (instrument.kind !== 'Option') return openLongStockSummary(derived);
src/domain/trade-summary.ts:80:export function openLongStockSummary(derived: DerivedTradeState): TradeSummary | undefined {
```

#### `plannedSummaryOf` (3 lines)

```
grep -rnF --exclude-dir=worktrees 'plannedSummaryOf' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:435:    summary: plannedSummaryOf(analysis),
src/coordinators/trade-views/trade-views.ts:487:const plannedSummaryOf = (analysis: TradeAnalysisRecord): TradeSummary => plannedTradeSummary(analysis.plan.legs);
src/coordinators/trade-views/trade-views.ts:897:          const view: TradeDetailView = { ...planned, summary: plannedSummaryOf(analysis), ...optional('contractExpiration', expirationLineOf(analysis, 'Expires', asOf)), journal: narrative.flatMap((item) => (item.kind === 'Entry' ? [withoutKind(item)] : [])) };
```

#### `closedSummaryOf` (3 lines)

```
grep -rnF --exclude-dir=worktrees 'closedSummaryOf' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:494:function closedSummaryOf(analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined {
src/coordinators/trade-views/trade-views.ts:635:    ...optional('summary', closedSummaryOf(analysis, derived)),
src/coordinators/trade-views/trade-views.ts:715:    ...optional('summary', closedSummaryOf(analysis, derived)),
```

#### `openSummaryOf` (3 lines)

```
grep -rnF --exclude-dir=worktrees 'openSummaryOf' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:490:const openSummaryOf = (analysis: TradeAnalysisRecord, derived: DerivedTradeState): TradeSummary | undefined =>
src/coordinators/trade-views/trade-views.ts:566:    ...optional('summary', openSummaryOf(analysis, derived)),
src/coordinators/trade-views/trade-views.ts:745:    ...optional('summary', openSummaryOf(analysis, derived)),
```

#### `ContractExpiration` (7 lines)

```
grep -rnF --exclude-dir=worktrees 'ContractExpiration' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:227:export interface ContractExpiration {
src/coordinators/trade-views/trade-views.ts:257:  readonly contractExpiration?: ContractExpiration;
src/coordinators/trade-views/trade-views.ts:479:export const expirationLineOf = (analysis: TradeAnalysisRecord, status: ContractExpiration['status'], viewMoment?: Instant): ContractExpiration | undefined => {
src/coordinators/trade-views/index.ts:1:export { createTradeViews, expirationLineOf, feeReconciliationOf, lotMatchViews, type CloseReasonLabel, type ContractExpiration,type ClosedCurrentEvaluation, type ClosedTradeDetail, type ClosedTradeItem, type FeeReconciliation, type IncoherentClosedTradeItem, type LotMatchView, type TradeDetailDebt, type TradeDetailNarrativeItem, type IncoherentOpenTradeItem, type IncoherentPlannedTradeItem, type IncoherentTradeDetail, type OpenTradeDetail, type OpenTradeItem, type PlannedTradeDetail, type PlannedTradeItem, type TradeBrowseItem, type TradeBrowseView, type TradeDetailView, type TradeDetailRequest, type ReadViewResult, type TradeBrowseRequest, type TradeSummary, type TradeViews, type TradeViewsDeps, type ViewBinding } from './trade-views.ts';
src/coordinators/trade-workflows/trade-workflows.ts:5:import { expirationLineOf, type ContractExpiration } from '../trade-views/index.ts';
src/coordinators/trade-workflows/trade-workflows.ts:28:  | ({ readonly kind: 'Confirmed' } & TradeMutationSuccess<{ readonly entryId: string }, { readonly entry: EntryProjection; readonly payoff: ExpirationPayoffs; readonly contractExpiration?: ContractExpiration }>)
src/coordinators/trade-workflows/trade-workflows.ts:46:function expirationLine(trade: TradeAnalysisRecord, viewMoment: Instant): { readonly contractExpiration?: ContractExpiration } {
```

#### `expirationLineOf` (7 lines)

```
grep -rnF --exclude-dir=worktrees 'expirationLineOf' tools src e2e tests .claude
src/coordinators/trade-workflows/trade-workflows.ts:5:import { expirationLineOf, type ContractExpiration } from '../trade-views/index.ts';
src/coordinators/trade-workflows/trade-workflows.ts:47:  const line = expirationLineOf(trade, 'Expires', viewMoment);
src/coordinators/trade-views/trade-views.ts:479:export const expirationLineOf = (analysis: TradeAnalysisRecord, status: ContractExpiration['status'], viewMoment?: Instant): ContractExpiration | undefined => {
src/coordinators/trade-views/trade-views.ts:717:    ...optional('contractExpiration', closedByExpiration(derived) ? expirationLineOf(analysis, 'Expired') : undefined),
src/coordinators/trade-views/trade-views.ts:897:          const view: TradeDetailView = { ...planned, summary: plannedSummaryOf(analysis), ...optional('contractExpiration', expirationLineOf(analysis, 'Expires', asOf)), journal: narrative.flatMap((item) => (item.kind === 'Entry' ? [withoutKind(item)] : [])) };
src/coordinators/trade-views/trade-views.ts:935:        const expiration = settlement.length === 0 ? expirationLineOf(analysis, 'Expires', asOf) : undefined;
src/coordinators/trade-views/index.ts:1:export { createTradeViews, expirationLineOf, feeReconciliationOf, lotMatchViews, type CloseReasonLabel, type ContractExpiration,type ClosedCurrentEvaluation, type ClosedTradeDetail, type ClosedTradeItem, type FeeReconciliation, type IncoherentClosedTradeItem, type LotMatchView, type TradeDetailDebt, type TradeDetailNarrativeItem, type IncoherentOpenTradeItem, type IncoherentPlannedTradeItem, type IncoherentTradeDetail, type OpenTradeDetail, type OpenTradeItem, type PlannedTradeDetail, type PlannedTradeItem, type TradeBrowseItem, type TradeBrowseView, type TradeDetailView, type TradeDetailRequest, type ReadViewResult, type TradeBrowseRequest, type TradeSummary, type TradeViews, type TradeViewsDeps, type ViewBinding } from './trade-views.ts';
```

#### `optionContractOf` (3 lines)

```
grep -rnF --exclude-dir=worktrees 'optionContractOf' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:473:const optionContractOf = (analysis: TradeAnalysisRecord) => {
src/coordinators/trade-views/trade-views.ts:480:  const contract = optionContractOf(analysis);
src/coordinators/trade-views/trade-views.ts:495:  const contract = optionContractOf(analysis);
```

#### `optionSide` (5 lines)

```
grep -rnF --exclude-dir=worktrees 'optionSide' tools src e2e tests .claude
src/ui/screens/ExitReceipt.tsx:73:  const optionSide = option ? leg.side : undefined;
src/ui/screens/ExitReceipt.tsx:158:              <dd>{calculation(derivation.terminalDisposition, optionSide ? (mechanisms) => closedViaOption(optionSide, mechanisms) : closedViaSale)}</dd>
src/ui/screens/ReviewOwed.test.tsx:200:      summary: { ...closed, optionSide: side, plan: { ...closed.plan, side, instrument: { kind: 'Option', symbol: 'ABC', root: 'ABC', expiration: '2026-11-20', strike: '50', right: 'Call', multiplier: 100 } }, terminalDisposition: { kind: 'Value', value: mechanisms } },
src/coordinators/daily-review/types.ts:450:      readonly optionSide?: 'Long' | 'Short';
src/coordinators/daily-review/daily-review.ts:357:    ...(analysis.plan.legs[0]!.instrument.kind === 'Option' && { optionSide: analysis.plan.legs[0]!.side }),
```

#### `OwedReflection` (102 lines)

```
grep -rnF --exclude-dir=worktrees 'OwedReflection' tools src e2e tests .claude
src/ui/screens/ReviewReflections.test.tsx:7:import type { OwedReflection } from '../../app/types.ts';
src/ui/screens/ReviewReflections.test.tsx:16:const owed = (over: Partial<OwedReflection> = {}): OwedReflection => ({
src/ui/screens/ReviewReflections.test.tsx:27:function renderReflections(reflection: OwedReflection) {
src/ui/screens/ReviewReflections.test.tsx:47:const closeReview = (): OwedReflection =>
src/ui/screens/ReviewCard.test.tsx:10:import type { DailyTradeReview, MarkRow, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, ReviewBinding, ReviewCompletion, ReviewTradeItem, SaveDailyReviewResult } from '../../app/types.ts';
src/ui/screens/ReviewCard.test.tsx:1145:function owed(debtId: string, classification: OwedReflection['classification'], economicTime: string, executions: readonly Partial<OwedReflection['executions'][number]>[] = []): OwedReflection {
src/ui/screens/ReviewCard.test.tsx:1151:    executions: executions.map((e, i) => ({ factId: `${debtId}-x${i}`, economicTime, recordedSequence: i + 1, action: 'Buy', instrument: symbol, quantity: '100', price: '50.00', fee: '1.00', ...e })) as unknown as OwedReflection['executions'],
src/ui/screens/ReviewCard.test.tsx:2007:    const owed = { tradeId: 't9', underlying: 'ABC', lifecycle: 'Closed', labels: { strategy: 'Long Stock', account: 'Main', institution: 'Broker' }, reflections: [], progress, replay: THURSDAY_AND_MONDAY, strip: { sessions: 2, low: { date: '2026-10-08', value: Rational.of(0n) }, stop: {}, target: {} } } as unknown as OwedReflectionsCard;
src/ui/screens/held-review.ts:2:import type { DailyTradeReview, ExpectedResolutionRevision, MarkResolution, ObservationKey, OpenDailyReviewResult, OwedReflectionsCard, PostMarksReview, PostSaveReview, ReviewNextStep, SavedMark, WalkedTrade } from '../../app/types.ts';
src/ui/screens/held-review.ts:107:  | { readonly kind: 'OwedTrade'; readonly card: OwedReflectionsCard }
src/ui/screens/ReviewCards.test.tsx:8:import type { DailyTradeReview, IncompleteReason, MarkResolution, MarkRow, MeterReading, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, OwedReflectionsTrade, ReviewBinding, ReviewCompletion, WalkedTrade } from '../../app/types.ts';
src/ui/screens/ReviewCards.test.tsx:830:    const reflection: OwedReflection = {
src/ui/screens/ReviewCards.test.tsx:835:      executions: [{ factId: 'x1', economicTime: '2026-10-09T14:30:00Z', recordedSequence: 1, action: 'Buy', instrument: symbol, quantity: '100', price: '50.00', fee: '1.00' }] as unknown as OwedReflection['executions'],
src/ui/screens/ReviewCards.test.tsx:1155:const DUE_REFLECTION: OwedReflection = {
src/ui/screens/ReviewCards.test.tsx:1160:  executions: [{ factId: 'x1', economicTime: '2026-10-09T14:30:00Z', recordedSequence: 1, action: 'Buy', instrument: symbol, quantity: '100', price: '50.00', fee: '1.00' }] as unknown as OwedReflection['executions'],
src/ui/screens/ReviewCards.test.tsx:1304:  async function savedOnHeldCard(refreshed: OpenDailyReviewResult, owedCard?: OwedReflectionsCard, unreadable = false) {
src/ui/screens/ReviewCards.test.tsx:1323:  const OWED_F: OwedReflectionsCard = {
src/ui/screens/ReviewCards.test.tsx:1331:  const owedF: OwedReflectionsTrade = { tradeId: 't-f', underlying: 'XYZ', lifecycle: 'Closed', owed: [], progress: OWED_F.progress };
src/ui/screens/ReviewCards.test.tsx:1667:  const OWED_B: OwedReflectionsCard = { tradeId: 't-b', underlying: 'ABC', lifecycle: 'Closed', labels: { strategy: 'Long Stock', account: 'Main', institution: 'Broker' }, reflections: [], progress: reflectionsOwedProgress(0, 1) };
src/ui/screens/ReviewCards.test.tsx:1668:  const owedB: OwedReflectionsTrade = { tradeId: 't-b', underlying: 'ABC', lifecycle: 'Closed', owed: [{ debtId: 'debt-2', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T19:30:00Z', classification: 'DueInNextReview' }], progress: OWED_B.progress };
src/ui/screens/ReviewOwed.test.tsx:14:import type { DailyTradeReview, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, ReviewBinding, WalkedTrade } from '../../app/types.ts';
src/ui/screens/ReviewOwed.test.tsx:53:function reflection(debtId: string, classification: OwedReflection['classification'], economicTime: string, entryType = 'Position Change Reflection'): OwedReflection {
src/ui/screens/ReviewOwed.test.tsx:59:    executions: [{ factId: `${debtId}-x`, economicTime, recordedSequence: 1, action: 'Sell', instrument: symbol, quantity: '100', price: '52.48', fee: '1.00' }] as unknown as OwedReflection['executions'],
src/ui/screens/ReviewOwed.test.tsx:65:const CLOSED_CARD: OwedReflectionsCard = {
src/ui/screens/ReviewOwed.test.tsx:87:const OPEN_CARD: OwedReflectionsCard = {
src/ui/screens/ReviewOwed.test.tsx:96:const owedTrade = (card: OwedReflectionsCard): OwedReflectionsTrade => ({
src/ui/screens/ReviewOwed.test.tsx:198:    const optionCard = (side: 'Long' | 'Short', mechanisms: { mechanism: 'Executions' | 'Expiration'; quantity: Rational }[]): OwedReflectionsCard => ({
src/ui/screens/ReviewOwed.test.tsx:202:    const sentenceOf = async (card: OwedReflectionsCard): Promise<string> => {
src/ui/screens/ReviewOwed.test.tsx:268:  async function headerOf(owed: OwedReflectionsTrade[], card?: OwedReflectionsCard): Promise<string> {
src/ui/screens/ReviewOwed.test.tsx:289:    const answered = (closeReviewOutcome: NonNullable<typeof closedSummary.closeReviewOutcome>): OwedReflectionsCard => ({ ...CLOSED_CARD, summary: { ...closedSummary, closeReviewOutcome } });
src/ui/screens/ReviewOwed.test.tsx:297:    const answered = (closeReviewOutcome: NonNullable<typeof closedSummary.closeReviewOutcome>): OwedReflectionsCard => ({ ...CLOSED_CARD, summary: { ...closedSummary, closeReviewOutcome } });
src/ui/screens/ReviewOwed.test.tsx:313:  const closeReview = (classification: OwedReflection['classification']): OwedReflection => ({ ...reflection('d-cr', classification, '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review' });
src/ui/screens/ReviewOwed.test.tsx:314:  const cardWith = (...reflections: OwedReflection[]): OwedReflectionsCard => ({ ...CLOSED_CARD, reflections });
src/ui/screens/ReviewOwed.test.tsx:315:  async function openCard(card: OwedReflectionsCard) {
src/ui/screens/ReviewOwed.test.tsx:356:    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [closeReview] };
src/ui/screens/ReviewOwed.test.tsx:381:    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [close, pcr] };
src/ui/screens/ReviewOwed.test.tsx:544:    const both: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [reflection('d-pcr', 'Due', time), reflection('d-close', 'Due', time, 'Close Review')], progress: reflectionsOwedProgress(2, 0) };
src/ui/screens/ReviewOwed.test.tsx:559:    const option: OwedReflection = {
src/ui/screens/ReviewOwed.test.tsx:564:    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [option] };
src/ui/screens/ReviewOwed.test.tsx:695:    const closeReview: OwedReflection = { ...reflection('d-cr', 'Due', '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review', definition: closeReviewDefinition, saveBinding: { debtId: 'd-cr', debtRevision: 'd-cr-rev-1', definitionRevision: 'def-cr-1' } };
src/ui/screens/ReviewOwed.test.tsx:696:    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [closeReview], replay };
src/ui/screens/ReviewOwed.test.tsx:697:    const trade: OwedReflectionsTrade = { ...owedTrade(card), owed: [{ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T18:00:00Z', classification: 'Due' }] };
src/ui/screens/ReviewOwed.test.tsx:715:  const closeReview: OwedReflection = { ...reflection('d-cr', 'Due', '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review', definition: closeReviewDefinition, saveBinding: { debtId: 'd-cr', debtRevision: 'd-cr-rev-1', definitionRevision: 'def-cr-1' } };
src/ui/screens/ReviewOwed.test.tsx:716:  const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [closeReview], replay };
src/ui/screens/ReviewOwed.test.tsx:717:  const trade: OwedReflectionsTrade = { ...owedTrade(card), owed: [{ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T18:00:00Z', classification: 'Due' }] };
src/ui/screens/ReviewOwedCard.tsx:5:import type { OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, PostSaveReview } from '../../app/types.ts';
src/ui/screens/ReviewOwedCard.tsx:17:export type OwedDetail = 'Loading' | 'Unavailable' | { readonly card: OwedReflectionsCard };
src/ui/screens/ReviewOwedCard.tsx:22:function remainsText(trade: OwedReflectionsTrade, detail: OwedDetail | undefined, closed: 'saved' | 'declined' | undefined): string {
src/ui/screens/ReviewOwedCard.tsx:38:function Ended({ summary, strip }: { readonly summary: ClosedSummary; readonly strip: OwedReflectionsCard['strip'] }) {
src/ui/screens/ReviewOwedCard.tsx:75:function Summary({ card }: { readonly card: OwedReflectionsCard }) {
src/ui/screens/ReviewOwedCard.tsx:104:  readonly trade: OwedReflectionsTrade;
src/ui/screens/ReviewOwedCard.tsx:160:  readonly card: OwedReflectionsCard;
src/ui/screens/ReviewOwedCard.tsx:161:  readonly progress: OwedReflectionsTrade['progress'];
src/ui/screens/ReviewView.test.tsx:8:import type { DailyTradeReview, ExpectedResolutionRevision, IncompleteReason, MarkRow, MarkResolution, MarketDataSaveResult, OpenDailyReviewResult, OwedReflectionsCard, OwedReflectionsTrade, ReviewBinding, ReviewCompletion, ReviewTradeItem, SaveReviewMarksResult } from '../../app/types.ts';
src/ui/screens/ReviewView.test.tsx:717:    const owedT2: OwedReflectionsTrade = { tradeId: 't2', underlying: 'DEF', lifecycle: 'Closed', owed: [], progress: reflectionsOwedProgress(1, 0) };
src/ui/screens/ReviewView.test.tsx:718:    const owedCard: OwedReflectionsCard = { tradeId: 't2', underlying: 'DEF', lifecycle: 'Closed', labels: { strategy: 'Long Stock', account: 'Main', institution: 'Broker' }, reflections: [], progress: owedT2.progress };
src/ui/screens/ReviewReflections.tsx:3:import type { DueClassification, OwedReflection, PostSaveReview, TradeReplayView } from '../../app/types.ts';
src/ui/screens/ReviewReflections.tsx:24:  readonly reflections: readonly OwedReflection[];
src/ui/screens/ReviewReflections.tsx:36:  readonly reflection: OwedReflection;
src/ui/screens/ReviewReflections.tsx:213:  const groups: { readonly key: string; readonly date: string; readonly classification: DueClassification; readonly items: OwedReflection[] }[] = [];
src/ui/screens/held-review.test.ts:3:import type { DailyTradeReview, IncompleteReason, MarkResolution, MarkRow, OpenDailyReviewResult, OwedReflectionsTrade, PostMarksReview, PostSaveReview, ReviewBinding, ReviewCompletion, ReviewNextStep, SavedMark, WalkedTrade } from '../../app/types.ts';
src/ui/screens/held-review.test.ts:190:  const owedTrade = (tradeId: string, dueNow: number): OwedReflectionsTrade => ({ tradeId, underlying: 'ABC', lifecycle: 'Closed', owed: [], progress: reflectionsOwedProgress(dueNow, 0) });
src/ui/screens/ReviewView.tsx:4:import type { MarketDataPrepareEntry, OpenDailyReviewResult, OwedReflectionsTrade, PostSaveReview, SaveReviewMarksResult, WalkedTrade } from '../../app/types.ts';
src/ui/screens/ReviewView.tsx:42:function tradeLabels(trades: readonly WalkedTrade[], owed: readonly OwedReflectionsTrade[]) {
src/coordinators/workspace/workspace.test.ts:419:        'DailyReview.open': ['LatestCompleted', 'OwedReflections', 'Meter', 'GapTrades', 'OwedReflectionGroup', 'SettlementFamily', 'DaySummary', 'PlanOrder', 'LastAction', 'SettlementToRecord'],
src/coordinators/workspace/workspace.test.ts:420:        'DailyReview.getTrade': ['OwedReflections', 'PlanBaseline', 'RewardRiskNow', 'ReflectionsOwed', 'ExpirationPayoff', 'SettlementDue', 'Replay', 'Odds', 'LastDecisions', 'PlanCall', 'PlanExit', 'ExpirationStanding', 'SessionActions', 'KeyMoments'],
src/ui/screens/ReviewExpiration.test.tsx:10:import type { DailyTradeReview, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, ReviewBinding, WalkedTrade } from '../../app/types.ts';
src/ui/screens/ReviewExpiration.test.tsx:79:const owedReflection: OwedReflection = {
src/ui/screens/ReviewExpiration.test.tsx:89:const owedCard: OwedReflectionsCard = {
src/coordinators/daily-review/daily-review.ts:33:  OwedReflection,
src/coordinators/daily-review/daily-review.ts:34:  OwedReflectionsCard,
src/coordinators/daily-review/daily-review.ts:35:  OwedReflectionsTrade,
src/coordinators/daily-review/daily-review.ts:274:      readonly owed: readonly OwedReflectionsTrade[];
src/coordinators/daily-review/daily-review.ts:293:  | { readonly kind: 'ReflectionsOwed'; readonly reviewDate: string; readonly cutoff: string; readonly card: OwedReflectionsCard }
src/coordinators/daily-review/daily-review.ts:310:function nextTaskOf(today: readonly MarkRow[], walkOrder: readonly string[], actions: Readonly<Record<string, unknown>>, dueTrades: ReadonlySet<string>, owed: readonly OwedReflectionsTrade[], from?: string): NextTask {
src/coordinators/daily-review/daily-review.ts:522:        const trade: OwedReflectionsTrade = { tradeId, underlying: summary.underlying, lifecycle: summary.lifecycle, owed, progress: owedCardProgress({ due, later: owed.length - due }) };
src/coordinators/daily-review/daily-review.ts:880:  async function reflectionsOf(debts: readonly DebtProjection[], analysis: TradeAnalysisRecord, closes: SessionCloses): Promise<OwedReflection[]> {
src/coordinators/daily-review/daily-review.ts:883:    const reflections: OwedReflection[] = [];
src/coordinators/daily-review/daily-review.ts:1200:  type ReadAfterSave = Omit<Extract<PostSaveReview, { kind: 'Ready' }>, 'nextStep' | 'cards'> & { readonly nextTask: NextTask; readonly trades: readonly WalkedTrade[]; readonly owed: readonly OwedReflectionsTrade[] };
src/coordinators/daily-review/types.ts:96:export interface OwedReflectionItem {
src/coordinators/daily-review/types.ts:105:export interface OwedReflectionsTrade {
src/coordinators/daily-review/types.ts:111:  readonly owed: readonly OwedReflectionItem[];
src/coordinators/daily-review/types.ts:282:  | { readonly kind: 'Empty'; readonly reviewDate: string; readonly cutoff: Instant; readonly owed: readonly OwedReflectionsTrade[]; readonly binding: ReviewBinding }
src/coordinators/daily-review/types.ts:285:  | { readonly kind: 'Ready'; readonly reviewDate: string; readonly cutoff: Instant; readonly families: readonly ReviewFamily[]; readonly owed: readonly OwedReflectionsTrade[]; readonly completion: ReviewCompletion; readonly day?: DaySummary; readonly binding: ReviewBinding; readonly diagnostics?: readonly RecoverDiagnostic[] }
src/coordinators/daily-review/types.ts:326:export interface OwedReflection {
src/coordinators/daily-review/types.ts:407:  readonly reflections: readonly OwedReflection[];
src/coordinators/daily-review/types.ts:477:export interface OwedReflectionsCard {
src/coordinators/daily-review/types.ts:487:  readonly reflections: readonly OwedReflection[];
src/coordinators/daily-review/types.ts:495:  | { readonly kind: 'ReflectionsOwed'; readonly reviewDate: string; readonly cutoff: Instant; readonly card: OwedReflectionsCard }
src/coordinators/daily-review/types.ts:559:  | { readonly kind: 'OwedTrade'; readonly card: OwedReflectionsCard }
src/coordinators/daily-review/types.ts:591:  | { readonly kind: 'OwedTrade'; readonly card: OwedReflectionsCard }
src/coordinators/workspace/capabilities.ts:112:  'DailyReview.open': ['LatestCompleted', 'OwedReflections', 'Meter', 'GapTrades', 'OwedReflectionGroup', 'SettlementFamily', 'DaySummary', 'PlanOrder', 'LastAction', 'SettlementToRecord'],
src/coordinators/workspace/capabilities.ts:114:  'DailyReview.getTrade': ['OwedReflections', 'PlanBaseline', 'RewardRiskNow', 'ReflectionsOwed', 'ExpirationPayoff', 'SettlementDue', 'Replay', 'Odds', 'LastDecisions', 'PlanCall', 'PlanExit', 'ExpirationStanding', 'SessionActions', 'KeyMoments'],
src/coordinators/daily-review/index.ts:2:export type { ActionForm, DailyTradeReview, GetDailyTradeReviewRequest, GetDailyTradeReviewResult, TradeSaveBinding, OpenDailyReviewRequest, IncompleteReason, MarkRow, OpenDailyReviewResult, ReviewBinding, ReviewCompletion, ReviewFamily, ReviewTradeItem, ActionChoice, PostSaveReview, RefreshedEvidence, ReviewNextStep, ReviewProgress, ReflectionSaveBinding, CardProgress, DaySummary, PanelProgress, OwedReflection, MeterReading, Pressure, PressureResult, SliderFigures, WalkedTrade, ResolveReviewDebtRequest, OwedReflectionItem, OwedReflectionsTrade, OwedReflectionsCard, OwedTradeSummary, ReplayStripFigures, ReplayStripRole, SaveDailyReviewRequest, SaveDailyReviewResult, SaveReviewMarksRequest, SaveReviewMarksResult, SavedMark, PostMarksReview, SaveTradeActionRequest, SettleLaterRequest, SettlementItem, ReviewSettlementItem, UnavailableDisclosure } from './types.ts';
src/app/routes.ts:52:      'DailyReview.open': ['LatestCompleted', 'OwedReflections', 'Meter', 'GapTrades', 'OwedReflectionGroup', 'SettlementFamily', 'DaySummary', 'PlanOrder', 'LastAction', 'SettlementToRecord'],
src/app/routes.ts:53:      'DailyReview.getTrade': ['OwedReflections', 'PlanBaseline', 'RewardRiskNow', 'ReflectionsOwed', 'ExpirationPayoff', 'SettlementDue', 'Replay', 'Odds', 'LastDecisions', 'PlanCall', 'PlanExit', 'ExpirationStanding', 'SessionActions', 'KeyMoments'],
tests/integration/d95/capabilities.test.ts:15:      'LatestCompleted', 'OwedReflections', 'Meter', 'GapTrades', 'OwedReflectionGroup', 'SettlementFamily', 'DaySummary', 'PlanOrder', 'LastAction', 'SettlementToRecord',
tests/integration/d95/capabilities.test.ts:18:      'OwedReflections', 'PlanBaseline', 'RewardRiskNow', 'ReflectionsOwed', 'ExpirationPayoff', 'SettlementDue', 'Replay', 'Odds', 'LastDecisions', 'PlanCall', 'PlanExit', 'ExpirationStanding', 'SessionActions', 'KeyMoments',
src/app/types.ts:210:  OwedReflection,
src/app/types.ts:212:  OwedReflectionItem,
src/app/types.ts:213:  OwedReflectionsTrade,
src/app/types.ts:215:  OwedReflectionsCard,
```

#### `executionWhat` (9 lines)

```
grep -rnF --exclude-dir=worktrees 'executionWhat' tools src e2e tests .claude
src/ui/screens/ExitReceipt.tsx:11:import { executionWhat } from './execution-line.ts';
src/ui/screens/ExitReceipt.tsx:88:              <span className="execution-what">{executionWhat(e, trade.plan.legs, timeZone)}</span>{' '}
src/ui/screens/ReviewReflections.tsx:10:import { executionWhat, expirationLine } from './execution-line.ts';
src/ui/screens/ReviewReflections.tsx:86:          <li key={e.factId}>{`${executionWhat(e, reflection.legs ?? [], timeZone)} @ ${price(e.price)}`}</li>
src/ui/screens/trade-detail/Position.tsx:7:import { executionWhat } from '../execution-line.ts';
src/ui/screens/trade-detail/Position.tsx:61:  const what = executionWhat(e, legs, timeZone);
src/ui/screens/execution-line.ts:10:export function executionWhat(execution: ExecutionFact, legs: readonly { readonly factId: string; readonly side: 'Long' | 'Short' }[], timeZone: string): string {
src/ui/screens/PositionChangeReceipt.tsx:8:import { executionWhat } from './execution-line.ts';
src/ui/screens/PositionChangeReceipt.tsx:93:              <span className="execution-what">{executionWhat(e, postCommit.trade.plan.legs, timeZone)}</span>{' '}
```

#### `optionTrade` (95 lines)

```
grep -rnF --exclude-dir=worktrees 'optionTrade' tools src e2e tests .claude
tools/bench-run.ts:795:- **Settlement family (T7.29).** The day card's "To do: Settle" lines (and its "N expirations to settle" count) must equal \`asOfReview.settlement\` in \`bench/dataset.json\`, each by its Trade (from the line's link), contract and expiration date (the "Settlement Due for ..." text of the card the link opens) and open quantity (the card's summary); the lines follow the walk's attention order, so they are matched to the dataset's order by Trade: ${settlementComparisons.map((c) => `${c.when} ${c.items} items equal`).join('; ') || 'not compared (the dataset records no settlement family)'}. The Open list's rows, option figures and dated lines included, are the \`bench/expected-open-rows.json\` comparison in the first section; the profile holds ${String((dataset['counts'] as Record<string, number>)['optionTrades'] ?? 0)} option Trades of ${String((dataset['counts'] as Record<string, number>)['trades'])} and ${String((dataset['counts'] as Record<string, number>)['openOptionTrades'] ?? 0)} Open ones.
tools/fixtures-freeze.ts:414:async function optionTrade(options: {
tools/fixtures-freeze.ts:483:await optionTrade({
tools/fixtures-freeze.ts:500:await optionTrade({
tools/fixtures-freeze.ts:515:await optionTrade({
tools/fixtures-freeze.ts:531:await optionTrade({
tools/fixtures-freeze.ts:548:await optionTrade({
tools/bench/restore-checks.ts:68:    readonly optionTrades: number;
tools/bench/restore-checks.ts:95:    (c.trades - c.optionTrades) * m.bytesPerTradeWithReflection +
tools/bench/restore-checks.ts:96:      c.optionTrades * m.bytesPerOptionTradeWithReflection +
tools/bench/restore-checks.test.ts:53:      counts: { trades: 100, optionTrades: 30, expirations: 10, institutions: 1, accounts: 2, strategies: 1, positionChanges: 40, executions: 197, marks: 50, actions: 60, bars: 40 },
tools/capacity/profile.ts:134:  optionTradesWithPlanReflection: 7_500,
tools/capacity/profile.ts:172:    MEASURED.optionTradesWithPlanReflection * m.bytesPerOptionTradeWithReflection +
src/ui/cockpit/drawers/journal.props.ts:143:  const optionTrade = replay.sessions.some((session) => session.marks.some((mark) => mark.instrument.kind === 'Option'));
src/ui/cockpit/drawers/journal.props.ts:144:  const priceOf = (instrument: Instrument, price: string): string => (instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice(price) : decimalMoney(price));
src/ui/cockpit/drawers/plan-risk.props.ts:130:  const optionTrade = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/drawers/plan-risk.props.ts:136:      { label: 'New lots', value: optionTrade ? contractCount(quantity(abs(atEntry.quantity))) : `${quantity(atEntry.quantity)} shares`, plain: true },
src/ui/screens/PositionChangeFormOptions.test.tsx:8:import { closedLongPutTrade, OC_CONTRACT, optionTrade, OS_CONTRACT } from '../../../tests/support/option-trade-fixtures.ts';
src/ui/screens/PositionChangeFormOptions.test.tsx:69:    const { record, derivation } = optionTrade('O-S');
src/ui/screens/PositionChangeFormOptions.test.tsx:80:    const { record, derivation } = optionTrade('O-C');
src/ui/screens/PositionChangeFormOptions.test.tsx:118:    const { record, derivation } = optionTrade('O-C');
src/ui/screens/PositionChangeFormOptions.test.tsx:133:    const { record, derivation } = optionTrade('O-S');
src/ui/screens/PositionChangeFormOptions.test.tsx:149:    const { record, derivation } = optionTrade('O-S');
src/coordinators/settlement.test.ts:2:import { optionTrade, OC_CONTRACT, OS_CONTRACT } from '../../tests/support/option-trade-fixtures.ts';
src/coordinators/settlement.test.ts:6:  const standing = standingOf(optionTrade(which).derivation, contract, '40.00');
src/ui/cockpit/drawers/price-history.props.ts:31:function markCell(session: Session, instrument: Instrument, optionTrade: boolean, timeZone: string): Cell {
src/ui/cockpit/drawers/price-history.props.ts:42:  const format = instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice : decimalMoney;
src/ui/cockpit/drawers/price-history.props.ts:74:  const optionTrade = replay.instruments.some((i) => i.kind === 'Option');
src/ui/cockpit/drawers/price-history.props.ts:79:      return { session: session.date, weekday, date: date.join(' '), cells: [...replay.instruments.map((i) => markCell(session, i, optionTrade, timeZone)), pnlCell(session)] };
src/coordinators/daily-review/day.test.ts:23:const dueContract = (stack: ReviewStack) => optionTrade(stack, 'XYZ', '2026-10-09');
src/coordinators/daily-review/day.test.ts:25:async function optionTrade(stack: ReviewStack, symbol: string, expiration: string, seed = true): Promise<string> {
src/coordinators/daily-review/day.test.ts:125:    const contract = await optionTrade(stack, 'UVW', '2026-10-16');
src/coordinators/daily-review/day.test.ts:314:      await optionTrade(stack, 'UVW', '2026-10-16'),
src/coordinators/daily-review/day.test.ts:315:      await optionTrade(stack, 'XYZ', '2026-10-16', false),
src/coordinators/daily-review/day.test.ts:316:      await optionTrade(stack, 'RST', '2026-10-23', false),
src/coordinators/daily-review/day.test.ts:360:    const today = await optionTrade(stack, 'UVW', REVIEW_DATE);
src/coordinators/daily-review/day.test.ts:361:    const later = await optionTrade(stack, 'XYZ', '2026-10-16', false);
src/coordinators/daily-review/day.test.ts:362:    const past = await optionTrade(stack, 'RST', '2026-10-09', false);
src/app/bench.ts:144:  readonly optionTrades: number;
src/ui/cockpit/drawers/today.props.ts:61:const priceTextOf = (optionTrade: boolean) => (instrument: Instrument, text: string): string =>
src/ui/cockpit/drawers/today.props.ts:62:  instrument.kind === 'Option' || !optionTrade ? decimalMoney(text) : decimalUnderlyingPrice(text);
src/ui/cockpit/drawers/today.props.ts:67:function marksOf({ replay, timeZone }: TodayInput, view: OpenTradeDetail, optionTrade: boolean): TodayDrawerProps['marks'] {
src/ui/cockpit/drawers/today.props.ts:73:  const cell = markCellOf(optionTrade);
src/ui/cockpit/drawers/today.props.ts:76:  const todayCell = (instrument: Instrument): string => (provisional && provisionalCellOf(view, provisional, instrument, optionTrade, timeZone)) || cell(instrument, today);
src/ui/cockpit/drawers/today.props.ts:78:    const format = signed(instrument.kind === 'Option' || !optionTrade ? money : underlyingPrice);
src/ui/cockpit/drawers/today.props.ts:98:function provisionalCellOf(view: OpenTradeDetail, provisional: NonNullable<OpenTradeDetail['current']['provisional']>, instrument: Instrument, optionTrade: boolean, timeZone: string): string | undefined {
src/ui/cockpit/drawers/today.props.ts:100:  const format = priceTextOf(optionTrade);
src/ui/cockpit/drawers/today.props.ts:104:  const mark = instrument.kind === 'Option' || !optionTrade ? view.current.mark : view.current.underlyingMark;
src/ui/cockpit/drawers/today.props.ts:113:const markCellOf = (optionTrade: boolean) => (instrument: Instrument, session: Session | undefined): string => {
src/ui/cockpit/drawers/today.props.ts:115:  return mark?.resolution.kind === 'Available' ? priceTextOf(optionTrade)(instrument, mark.resolution.mark.price) : '—';
src/ui/cockpit/drawers/today.props.ts:151:function closedMarksOf({ replay }: TodayInput, view: ClosedTradeDetail, optionTrade: boolean): TodayDrawerProps['marks'] {
src/ui/cockpit/drawers/today.props.ts:157:  const cell = markCellOf(optionTrade);
src/ui/cockpit/drawers/today.props.ts:160:    return final ? priceTextOf(optionTrade)(instrument, final.price) : '—';
src/ui/cockpit/drawers/today.props.ts:171:      const underlying = optionTrade && instrument.kind === 'Stock';
src/ui/cockpit/drawers/today.props.ts:219:function tracksOf({ replay, timeZone }: TodayInput, view: OpenTradeDetail, optionTrade: boolean): readonly PriceTrackProps[] {
src/ui/cockpit/drawers/today.props.ts:251:  if (!optionTrade) {
src/ui/cockpit/drawers/today.props.ts:307:  const optionTrade = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/drawers/today.props.ts:309:    const closedMarks = closedMarksOf(input, view, optionTrade);
src/ui/cockpit/drawers/today.props.ts:318:  const marks = marksOf(input, view, optionTrade);
src/ui/cockpit/drawers/today.props.ts:325:    tracksHeading: optionTrade ? 'Where the prices sit' : 'Where the price sits',
src/ui/cockpit/drawers/today.props.ts:326:    tracks: tracksOf(input, view, optionTrade),
src/ui/screens/MarksGrid.tsx:161:    const optionTrade = model.instruments.some((i) => i.instrument.kind === 'Option');
src/ui/screens/MarksGrid.tsx:162:    return { kind: 'text' as const, text: instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice(price) : decimalMoney(price), label, id, corrected: state.resolution.mark.correctionReason !== undefined, title };
src/ui/screens/ReviewOwed.test.tsx:7:import { OC_PC1, optionTrade } from '../../../tests/support/option-trade-fixtures.ts';
src/ui/screens/ReviewOwed.test.tsx:562:      legs: optionTrade('O-C').record.plan.legs.map(({ factId, side }) => ({ factId, side })),
src/app/bench-generator.test.ts:251:    const optionTrades = trades.filter((trade) => trade.facts.some((fact) => fact.kind === 'PlannedLeg' && fact.versions[0]!.value.instrument.kind === 'Option'));
src/app/bench-generator.test.ts:253:    expect(optionTrades).toHaveLength(3 * Math.floor(n / 10) + Math.min(n % 10, 3));
src/app/bench-generator.test.ts:488:    expect(counts.optionTrades).toBe(counts.longCalls + counts.longPuts + counts.cashSecuredPuts);
src/app/bench-generator.test.ts:520:      optionTrades: 7_500, longCalls: 3_000, longPuts: 2_000, cashSecuredPuts: 2_500,
src/app/bench-generator.ts:1110:    optionTrades: 0, longCalls: 0, longPuts: 0, cashSecuredPuts: 0, exerciseIntentPlans: 0, authorizedPlans: 0,
src/app/bench-generator.ts:1155:          tally.optionTrades++;
src/app/bench-generator.ts:1244:    counts.optionTrades === 7_500 && counts.longCalls === 3_000 && counts.longPuts === 2_000 && counts.cashSecuredPuts === 2_500 &&
src/delivery/capacity-basis.json:8:      "optionTradesWithPlanReflection": 7500,
src/coordinators/trade-workflows/record-position-change-options.test.ts:52:async function optionTrade(kind: 'CashSecuredPut' | 'LongCall', now: string): Promise<Ref> {
src/coordinators/trade-workflows/record-position-change-options.test.ts:156:    const ref = await optionTrade('CashSecuredPut', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:181:    const ref = await optionTrade('CashSecuredPut', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:198:    const ref = await optionTrade('LongCall', MONDAY_NEXT_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:224:      const ref = await optionTrade('LongCall', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:284:    const ref = await optionTrade('CashSecuredPut', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:299:    const ref = await optionTrade('CashSecuredPut', MONDAY_NEXT_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:315:    const ref = await optionTrade('CashSecuredPut', MONDAY_NEXT_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:330:    const thursday = await optionTrade('CashSecuredPut', '2026-11-19T22:00:00Z');
src/modules/trade-record/option-section.test.ts:45:function optionTrade(tradeId: string, { strategyId, leg, exerciseIntent, changes = [], closeReason }: Options): TradeDocument {
src/modules/trade-record/option-section.test.ts:106:      optionTrade('ok-call', { strategyId: 'strategy-long-call', leg: longCallLeg(), exerciseIntent: 'NotAuthorized', changes: [{ execution: buy(XYZ_CALL, 'ok-call') }, { expiration: expire(XYZ_CALL) }] }),
src/modules/trade-record/option-section.test.ts:107:      optionTrade('ok-csp', { strategyId: 'strategy-cash-secured-put', leg: cashSecuredPutLeg, changes: [{ execution: sellToOpen('ok-csp') }, { expiration: expire(MNO_PUT) }] }),
src/modules/trade-record/option-section.test.ts:108:      optionTrade('csp-intent', { strategyId: 'strategy-cash-secured-put', leg: cashSecuredPutLeg, exerciseIntent: 'Authorized' }),
src/modules/trade-record/option-section.test.ts:109:      optionTrade('expired-with-reason', {
src/modules/trade-record/option-section.test.ts:116:      optionTrade('priced', {
src/modules/trade-record/option-section.test.ts:122:      optionTrade('fractional', { strategyId: 'strategy-long-call', leg: longCallLeg(), exerciseIntent: 'Authorized', changes: [{ execution: buy(XYZ_CALL, 'fractional', '1.5') }] }),
src/modules/trade-record/option-section.test.ts:124:      optionTrade('call-no-intent', { strategyId: 'strategy-long-call', leg: longCallLeg() }),
src/modules/trade-record/option-section.test.ts:125:      optionTrade('stock-intent', {
src/modules/trade-record/option-section.test.ts:130:      optionTrade('wrong-roles', { strategyId: 'strategy-long-call', leg: longCallLeg(XYZ_PUT), exerciseIntent: 'Authorized' }),
src/modules/trade-record/option-section.test.ts:132:      optionTrade('unknown-strategy', { strategyId: 'strategy-gone', leg: longCallLeg() }),
tests/integration/d7/capacity-profile.test.ts:82:    expect(MEASURED.optionTradesWithPlanReflection).toBe(7_500);
tests/support/option-trade-fixtures.ts:8:export function optionTrade(which: 'O-C' | 'O-S') {
```

#### `isOption` (17 lines)

```
grep -rnF --exclude-dir=worktrees 'isOption' tools src e2e tests .claude
src/ui/cockpit/rail/conditions.props.ts:21:const isOption = (plan: Plan): boolean => plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/rail/conditions.props.ts:36:  const subject = isOption(plan) && condition.kind === 'StructureValue' ? 'Option' : plan.underlying;
src/ui/cockpit/rail/conditions.props.ts:45:  const price = isOption(plan) && condition.kind === 'UnderlyingPrice' ? underlyingPrice : money;
src/ui/cockpit/rail/conditions.props.ts:57:  return distance && `${distance} · ${shortDate(dated.tradingDate)} ${isOption(plan) ? 'Marks' : 'Mark'}`;
src/ui/screens/PlanForm.tsx:80:function conditions(underlying: string, optionPrice: string, isOption: boolean) {
src/ui/screens/PlanForm.tsx:81:  const filled = (text: string) => !isOption || text.trim() !== '';
src/ui/screens/PlanForm.tsx:84:    ...(isOption && filled(optionPrice) ? [{ kind: 'StructureValue' as const, price: optionPrice.trim() }] : []),
src/domain/mark-slip/mark-slip.ts:56:  const isOption = input.instrument.kind === 'Option'
src/domain/mark-slip/mark-slip.ts:57:  if (entry.value.numerator === 0n && !isOption) return { kind: 'ZeroSharePrice' }
src/domain/mark-slip/mark-slip.ts:61:  const band = isOption ? limits.option : limits.stock
src/app/bench-generator.ts:90:const isOption = (index: number) => index % 10 < 3;
src/app/bench-generator.ts:104:  return STOCK_INSTRUMENTS[(isOption(index) ? optionIndex : index - closed - optionIndex) % STOCK_INSTRUMENTS.length]!;
src/app/bench-generator.ts:212:    if (isOption(index)) {
src/app/bench-generator.ts:379:  return isOption(index) ? 20 * (1 + (index % 2)) : 10 * (5 + (index % 15));
src/app/bench-generator.ts:1152:        const isOptionTrade = productKey !== 'strategy.long-stock';
src/app/bench-generator.ts:1154:        if (isOptionTrade) {
src/app/bench-generator.ts:1169:          if (isOptionTrade) {
```

#### `optionLeg` (4 lines)

```
grep -rnF --exclude-dir=worktrees 'optionLeg' tools src e2e tests .claude
src/ui/cockpit/drawers/plan-risk.props.ts:194:  const optionLeg = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/drawers/plan-risk.props.ts:197:    const unit = optionLeg ? contractCount(current.quantityAbovePlan ?? 0) : `${current.quantityAbovePlan} shares`;
src/ui/screens/trade-detail/Banner.tsx:23:    const optionLeg = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/screens/trade-detail/Banner.tsx:24:    const shares = (amount: string) => `${optionLeg ? contractCount(amount) : `${amount} shares`}${shortfall ? ' below plan' : ''}`;
```

#### `observationsOf` (74 lines)

```
grep -rnF --exclude-dir=worktrees 'observationsOf' tools src e2e tests .claude
src/coordinators/valuation/value-trade.ts:63:async function observationsOf(session: MarketDataReadSession, state: DerivedTradeState, analysis: TradeAnalysisRecord): Promise<Observations> {
src/coordinators/valuation/value-trade.ts:127:    observationsOf(session, state, analysis),
src/app/bench-generator.ts:684:function observationsOf(sessions: readonly BenchSession[], profile: ReturnType<typeof benchScale>, builds: readonly TradeBuild[]) {
src/app/bench-generator.ts:1260:  const observations = observationsOf(sessions, profile, builds);
e2e/d9r2/drafts.spec.ts:3:import { expectMarksSaved, marksPanelOf, marksStepOf, saveMarksButton, openGapFixture, expect, observationsOf, OCT_12, OCT_8, OCT_9, probe, reachCard, status, test, workspaceOf, type StoredObservation, type TradeRef } from './support.ts';
e2e/d9r2/drafts.spec.ts:23:const storedOf = async (page: Page): Promise<Stored[]> => observationsOf(workspaceOf(await probe(page))!) as Stored[];
e2e/d11/offline.spec.ts:2:import { actionEntriesOf, dayLine, expectMarksSaved, marksStepOf, observationsOf, probe, saveAction, status, workspaceOf, answerSlipQuestions } from '../d4/support.ts';
e2e/d11/offline.spec.ts:43:  const marks = observationsOf(workspace).filter((record) => record.tradingDate === '2026-10-13');
e2e/d4/expected-mark.spec.ts:2:import { createTradeAt, detail, enterMark, expect, FOUR_TRADES, FRIDAY_1700, observationsOf, onboardedAt, openDrawer, openReview, openTradeFromOpenList, probe, setClock, test, TUESDAY_NOON, workspaceOf } from './support.ts';
e2e/d4/expected-mark.spec.ts:55:    expect(observationsOf(workspaceOf(await probe(page))!).map((o) => [o.tradingDate, o.marks[0]!.price])).toEqual([['2026-10-09', '51.2'], ['2026-10-12', '52']]);
e2e/d4/kill.spec.ts:1:import { panelOf, actionEntriesOf, BASE_URL, cardHeader, completion, createTrades, enterMark, expect, firstPage, FOUR_TRADES, MONDAY_1700, observationsOf, onboardedPage, openReview, pinClock, probe, reachCard, saveAction, spawnedBrowser, test, workspaceOf } from './support.ts';
e2e/d4/kill.spec.ts:36:      expect(observationsOf(workspace).map((o) => o.instrumentKey)).toEqual(['XYZ']);
e2e/d4/review.spec.ts:1:import { expectMark, panelOf, actionEntriesOf, actionFormOf, cardHeader, cardList, createTrades, enterMark, expect, firstPage, launchAt, marksStepOf, observationsOf, onboardedAt, openReview, probe, reachCard, saveAction, status, test, tradeCard, tradesOf, workspaceOf, MONDAY_1700 } from './support.ts';
e2e/d4/review.spec.ts:82:    expect(observationsOf(workspace).map((o) => o.instrumentKey).sort()).toEqual(['ABC', 'DEF', 'JKL', 'XYZ']);
e2e/d4/review.spec.ts:83:    expect(observationsOf(workspace).every((o) => o.marks.length === 1)).toBe(true);
e2e/d4/offline.spec.ts:2:import { expectMark, actionEntriesOf, cardHeader, completion, createTrades, enterMark, expect, firstPage, launchAt, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, reachCard, saveAction, test, TUESDAY_1700, workspaceOf } from './support.ts';
e2e/d4/offline.spec.ts:57:    expect(observationsOf(workspace).flatMap((o) => o.marks.map((m) => `${o.instrumentKey} ${o.tradingDate} ${m.price}`)).sort()).toEqual(
e2e/d4/gaps.spec.ts:1:import { expectMark, marksPanelOf, markEditorOf, completion, createTradeAt, enterMark, expect, FOUR_TRADES, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, reachCard, reloadReview, saveAction, setClock, test, workspaceOf } from './support.ts';
e2e/d4/gaps.spec.ts:44:    expect(observationsOf(workspaceOf(await probe(page))!).map((o) => [o.tradingDate, o.marks[0]!.price])).toEqual([['2026-10-07', '50.5'], ['2026-10-08', '51'], ['2026-10-09', '51.5'], ['2026-10-12', '52']]);
e2e/d5r/durability.spec.ts:2:  expectMark, BASE_URL, createCardFixture, enterMark, expect, firstPage, launchAt, MONDAY, MONDAY_1700, observationsOf, onboardedAt, onboardedPage, openReview, pinClock, probe, reachCard, LAUNCH, spawnedBrowser, test, workspaceOf, copyCardFixture, type TradeRef,
e2e/d5r/durability.spec.ts:34:      const observations = observationsOf(workspaceOf(await probe(page))!);
e2e/d5r/durability.spec.ts:67:    const observations = observationsOf(workspaceOf(await probe(reopened))!);
e2e/d5r/review.spec.ts:2:  actionEntriesOf, answerDebt, cardHeader, cardList, completion, createRoutineTrades, enterMark, entriesWithSettledDebt, expect, fillDebtAnswers, firstPage, launchAt, MONDAY, MONDAY_1700, observationsOf, marksStepOf, openReview, probe, reflectionsOf, remainsOf, reviewMeters, saveAction, meterOf, collapseOpenCard, test, tradeCard, workspaceOf, openCardFixture,
e2e/d5r/review.spec.ts:83:    expect(observationsOf(workspace).map((o) => o.instrumentKey).sort()).toEqual(['ABC', 'DEF', 'JKL', 'XYZ']);
e2e/d5r/review.spec.ts:84:    expect(observationsOf(workspace).every((o) => o.marks.length === 1)).toBe(true);
e2e/d7/marks-zero.spec.ts:3:  markEditorOf, marksStepOf, confirmOptionPlan, createTradeAt, currentTradeId, expect, firstPage, launchAt, observationsOf, onboardedAt, openReview, optionMarkRow, OS, PLAN, probe, recordOptionEntry, reloadReview, saveMarkPrice, savedOptionMarkRow, test,
e2e/d7/marks-zero.spec.ts:55:    const observations = observationsOf(workspaceOf(await probe(page))!);
e2e/d95/offline.spec.ts:1:import { actionEntriesOf, dayLine, enterMark, expect, firstPage, launchAt, MONDAY_1700, observationsOf, openReview, probe, saveAction, status, test, workspaceOf } from '../d4/support.ts';
e2e/d95/offline.spec.ts:32:      expect(observationsOf(workspace), 'one Mark stored').toHaveLength(1);
e2e/d95/offline.spec.ts:33:      expect(JSON.stringify(observationsOf(workspace)[0])).toContain('29');
e2e/d95/resize.spec.ts:1:import { actionEntriesOf, actionFormOf, expect, marksStepOf, observationsOf, openReview, probe, reachCard, saveMarksButton, test, workspaceOf, answerSlipQuestions, cardHeader } from '../d4/support.ts';
e2e/d95/resize.spec.ts:30:      expect(observationsOf(workspaceOf(await probe(page))!), 'the typed Mark is not stored').toHaveLength(0);
e2e/d95/resize.spec.ts:37:      expect(observationsOf(workspaceOf(await probe(page))!), 'two Marks stored').toHaveLength(2);
e2e/d95/keyboard-day.spec.ts:3:import { actionEntriesOf, completion, expect, marksStepOf, observationsOf, probe, status, test, workspaceOf } from '../d4/support.ts';
e2e/d95/keyboard-day.spec.ts:87:      expect(observationsOf(workspace), 'two Marks').toHaveLength(2);
tests/integration/d11/manual-sticky.test.ts:6:import { candle, CANDLES, closeWorlds, enableProvider, newWorld, observationsOf, REVIEW_DATE, seriesOf, type StoredMark, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/manual-sticky.test.ts:18:const recordOf = async (w: World, date: string) => (await observationsOf(w.d.factory)).find((r) => r.tradingDate === date && r.instrumentKey === 'MNO')!;
tests/integration/d11/recover.test.ts:8:import { candle, CANDLES, CANARY, closeWorlds, dumpAll, enableProvider, newWorld, observationsOf, REVIEW_DATE, seriesOf, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/recover.test.ts:21:const recordOf = async (w: World, date: string, key: string) => (await observationsOf(w.d.factory)).find((r) => r.tradingDate === date && r.instrumentKey === key);
e2e/d9r2/support.ts:2:// markCell, chooseCell, enterMark, acknowledgeMark, createCardFixture, saveMarksOf, remainsOf, optionMarkRow, saveMarkPrice, observationsOf, launchTouchAt),
tests/integration/d11/support.ts:125:export async function observationsOf(factory: Parameters<typeof dumpAll>[0]): Promise<StoredObservation[]> {
e2e/d4/correct-mark.spec.ts:1:import { createTrades, expectMark, markInputOf, marksStepOf, saveMarksButton, detail, enterMark, expect, FOUR_TRADES, MONDAY_1700, observationsOf, onboardedAt, openDrawer, openReview, openTradeFromOpenList, probe, test, workspaceOf } from './support.ts';
e2e/d4/correct-mark.spec.ts:32:    const [xyz, ...rest] = observationsOf(workspaceOf(await probe(page))!);
e2e/d4/support.ts:513:export const observationsOf = (workspace: ProbedDatabase): StoredObservation[] => workspace.stores['observations'] as StoredObservation[];
e2e/d5r/marks.spec.ts:2:  expectMark, expectMarksSaved, marksStepOf, markEditorOf, markInputOf, actionFormOf, cardHeader, createCardFixture, enterMark, expect, FRIDAY, MONDAY, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, remainsOf, meterOf, collapseOpenCard, test, THURSDAY, workspaceOf, saveMarksButton, openCardFixture,
e2e/d5r/marks.spec.ts:33:    const observations = observationsOf(workspaceOf(await probe(page))!);
e2e/d5r/marks.spec.ts:66:    expect(observationsOf(workspaceOf(await probe(page))!)).toEqual([]);
e2e/d5r/marks.spec.ts:72:    const stored = observationsOf(workspaceOf(await probe(page))!);
e2e/d5r/marks.spec.ts:135:    const observations = observationsOf(workspaceOf(await probe(page))!);
tests/integration/d11/acknowledge.test.ts:5:import { candle, CANDLES, closeWorlds, dumpAll, enableProvider, newWorld, observationsOf, REVIEW_DATE, seededWorld, TUESDAY_NOON } from './support.ts';
tests/integration/d11/acknowledge.test.ts:28:    expect((await observationsOf(w.d.factory))).toEqual([]);
tests/integration/d11/acknowledge.test.ts:40:    expect((await observationsOf(w.d.factory))).toEqual([]);
tests/integration/d11/acknowledge.test.ts:64:    const ackRecord = (await observationsOf(w.d.factory)).find((r) => r.instrumentKey === 'XYZ')!;
tests/integration/d11/acknowledge.test.ts:75:    const stored = (await observationsOf(w.d.factory)).find((r) => r.instrumentKey === 'XYZ')!;
tests/integration/d11/closing-stamp.test.ts:6:import { closeWorlds, dumpAll, enableProvider, launchWith, newWorld, observationsOf, REVIEW_DATE, track, TUESDAY_NOON } from './support.ts';
tests/integration/d11/closing-stamp.test.ts:39:    expect((await observationsOf(w.d.factory)).filter((r) => r.instrumentKey === CALL)).toHaveLength(1);
tests/integration/d11/provisional.test.ts:11:import { candle, closeWorlds, dumpAll, enableProvider, launchWith, observationsOf, seededWorld, track, TUESDAY_NOON, type World } from './support.ts';
tests/integration/d11/provisional.test.ts:172:    expect((await observationsOf(w.d.factory)).flatMap((r) => r.marks.map((m) => m.price))).not.toContain('47');
tests/integration/d11/provisional.test.ts:238:    const prices = (await observationsOf(w.d.factory)).filter((r) => r.tradingDate === TUESDAY).flatMap((r) => r.marks.map((m) => [r.instrumentKey, m.price]));
tests/integration/d11/provisional.test.ts:257:    expect((await observationsOf(w.d.factory)).filter((r) => r.tradingDate === TUESDAY).flatMap((r) => r.marks.map((m) => [r.instrumentKey, m.price]))).toEqual(expect.arrayContaining([['XYZ', '48.2'], [CALL, '2.5']]) as unknown);
tests/integration/d11/rebuild.test.ts:11:import { candle, closeWorlds, dumpAll, enableProvider, launchWith, observationsOf, seededWorld, track, type World } from './support.ts';
tests/integration/d11/rebuild.test.ts:121:    const observationsBefore = await observationsOf(w.d.factory);
tests/integration/d11/rebuild.test.ts:143:    expect(await observationsOf(w.d.factory)).toEqual(observationsBefore);
tests/conformance/variant-adapter.ts:46:  function observationsOf(instrumentKey: string, span: { from: string; to: string } | null): ProviderObservation[] {
tests/conformance/variant-adapter.ts:81:          for (const { instrumentKey } of bulk) observations.push(...observationsOf(instrumentKey, null));
tests/conformance/variant-adapter.ts:114:            if (!discarded.has(instrumentKey)) observations.push(...observationsOf(instrumentKey, part));
e2e/d9r2/responsive-a11y.spec.ts:3:import { marksPanelOf, copyGapFixture, openGapFixture, expect, expectMarksSaved, expectAccessible, firstPage, launchTouchAt, MONDAY_1700, observationsOf, OCT_12, OCT_7, OCT_8, OCT_9, openReview, probe, saveMarksButton, tabTo, test, workspaceOf } from './support.ts';
e2e/d9r2/responsive-a11y.spec.ts:114:    const saved = observationsOf(workspaceOf(await probe(page))!).filter((o) => o.marks.some((m) => m.price === '51.2' || m.price === '50.4'));
e2e/d4/acknowledge.spec.ts:1:import { dayLine, expectMark, markEditorOf, acknowledgeMark, completion, createTrades, enterMark, expect, FOUR_TRADES, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, reachCard, reloadReview, saveAction, test, workspaceOf } from './support.ts';
e2e/d4/acknowledge.spec.ts:43:    const def = observationsOf(workspaceOf(await probe(page))!).find((o) => o.instrumentKey === 'DEF')!;
e2e/d4/no-save.spec.ts:2:import { expectMark, markInputOf, actionEntriesOf, actionFormOf, createTrades, enterMark, expect, firstPage, FOUR_TRADES, launchAt, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, reachCard, LAUNCH, test, workspaceOf } from './support.ts';
e2e/d4/no-save.spec.ts:84:    expect(observationsOf(workspace).map((o) => [o.instrumentKey, o.marks.map((m) => m.revisionNumber)])).toEqual([['ABC', [1]], ['XYZ', [1]]]);
e2e/d95/slip-questions.spec.ts:1:import { answerSlipQuestions, createTradeAt, enterMark, expect, FOUR_TRADES, FRIDAY_1700, marksStepOf, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, saveMarksButton, setClock, test, workspaceOf } from '../d4/support.ts';
e2e/d95/slip-questions.spec.ts:60:    const stored = observationsOf(workspaceOf(await probe(page))!).filter((o) => o.tradingDate === '2026-10-12');
```

#### `unreadObservations` (4 lines)

```
grep -rnF --exclude-dir=worktrees 'unreadObservations' tools src e2e tests .claude
src/coordinators/valuation/value-trade.ts:71:  if (!primary) return unreadObservations(state, analysis);
src/coordinators/valuation/value-trade.ts:73:  if (!session.covered) return unreadObservations(state, analysis);
src/coordinators/valuation/value-trade.ts:106:function unreadObservations(state: DerivedTradeState, analysis: TradeAnalysisRecord): Observations {
src/coordinators/valuation/value-trade.ts:121:    const { frame, underlyingFrame } = unreadObservations(state, analysis);
```

#### `provisionalOf` (4 lines)

```
grep -rnF --exclude-dir=worktrees 'provisionalOf' tools src e2e tests .claude
src/ui/screens/TradeDetail.tsx:238:            {provisionalOf(state.view) && <p className="provisional-line">{pricesAtLine(provisionalOf(state.view)!.pricesAt, timeZone)}</p>}
src/ui/screens/TradeDetail.tsx:269:const provisionalOf = (view: TradeDetailView) => ('current' in view && 'provisional' in view.current ? view.current.provisional : undefined);
src/coordinators/valuation/value-trade.ts:87:function provisionalOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, read: NonNullable<Observations['read']>, asOf: Instant): ProvisionalValuation | undefined {
src/coordinators/valuation/value-trade.ts:132:  const provisional = read && options.provisional && provisionalOf(session, analysis, read, options.provisional.asOf);
```

#### `ProvisionalValuation` (7 lines)

```
grep -rnF --exclude-dir=worktrees 'ProvisionalValuation' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:40:import { attentionOf, byAttention, holdsBefore, meterReadingOf, planExitFactsOf, valueTrade, type Attention, type DatedLine, type PlanExitFacts, type MeterReading, type ProvisionalValuation, type SettlementItem } from '../valuation/index.ts';
src/coordinators/trade-views/trade-views.ts:601:const provisionalMeterOf = (provisional: ProvisionalValuation, tradingDate: string, markBased: TradeEvaluation): MeterReading | undefined =>
src/coordinators/trade-views/trade-views.ts:604:const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });
src/coordinators/valuation/index.ts:2:export { valueTrade, type ProvisionalValuation, type TradeValuation, type ValuationOptions } from './value-trade.ts';
src/coordinators/valuation/value-trade.ts:21:export interface ProvisionalValuation {
src/coordinators/valuation/value-trade.ts:48:      readonly provisional?: ProvisionalValuation;
src/coordinators/valuation/value-trade.ts:87:function provisionalOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, read: NonNullable<Observations['read']>, asOf: Instant): ProvisionalValuation | undefined {
```

#### `markValued` (18 lines)

```
grep -rnF --exclude-dir=worktrees 'markValued' tools src e2e tests .claude
src/ui/cockpit/rail/conditions.props.test.ts:254:    const provisional = { markValued: [], prices: [], pricesAt: '2026-10-13T14:00:00Z', meter: reading({ now: value({ pnl: whole(-251n), zone: 'PastStop' as const, pastBy: { dollars: whole(50n), r: Rational.of(1n, 4n), crossed: true } }) }) };
src/ui/cockpit/rail/needs-you.props.test.tsx:79:    const provisional: OpenTradeDetail = { ...view, current: { ...view.current, provisional: { markValued: [], prices, pricesAt: '2026-10-14T13:59:00Z' } } };
src/ui/cockpit/rail/needs-you.props.test.tsx:126:        provisional: { markValued: [], prices, pricesAt: '2026-10-14T13:59:00Z' },
src/ui/cockpit/drawers/today.props.ts:106:  return provisional.markValued.includes(key) && mark && expectedMarkDate ? `${format(instrument, mark.price)} · ${markAsOf(expectedMarkDate)}` : undefined;
src/ui/screens/TradeList.tsx:350:const markNote = (current: Current): string => (current.provisional?.markValued.length && current.expectedMarkDate ? ` · ${markAsOf(current.expectedMarkDate)}` : '');
src/ui/screens/TradeDetailLatestPrices.test.tsx:90:const provisionalDetail = (markValued: readonly string[] = [], expectedMarkDate?: string) => {
src/ui/screens/TradeDetailLatestPrices.test.tsx:94:    current: { ...view.current, ...(expectedMarkDate && { expectedMarkDate }), provisional: { markValued, prices: markValued.length > 0 ? [] : [{ instrumentKey: 'XYZ', price: '57.80', observedAt: PRICES_AT }], pricesAt: PRICES_AT } },
src/coordinators/valuation/value-trade.ts:24:  readonly markValued: readonly string[];
src/coordinators/valuation/value-trade.ts:101:  return { evaluation, markValued: frames.filter((f) => !f.provisional).map((f) => f.instrumentKey), prices, pricesAt };
src/ui/screens/TradeListLatestPrices.test.tsx:98:const provisionalRow = <T extends { readonly underlying: string; readonly current: object }>(item: T, pricesAt: string, pnl: bigint, markValued: readonly string[] = []) => ({
src/ui/screens/TradeListLatestPrices.test.tsx:104:    provisional: { markValued, prices: [{ instrumentKey: item.underlying, price: '52', observedAt: pricesAt }], pricesAt },
src/coordinators/trade-views/provisional.test.ts:151:    expect(priced!.current.provisional?.markValued).toEqual(['XYZ']);
src/coordinators/trade-views/provisional.test.ts:164:    expect(unpriced!.current.provisional?.markValued).toEqual([CALL_KEY]);
src/coordinators/trade-views/provisional.test.ts:186:      markValued: [],
src/coordinators/trade-views/provisional.test.ts:259:    expect(detail.current.provisional).toEqual(containing({ pricesAt: '2026-10-13T15:40:00Z', markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47.00', observedAt: '2026-10-13T15:40:00Z' }] }));
src/coordinators/trade-views/trade-views.ts:108:  readonly markValued: readonly string[];
src/coordinators/trade-views/trade-views.ts:604:const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
```

#### `pricesAt` (21 lines)

```
grep -rnF --exclude-dir=worktrees 'pricesAt' tools src e2e tests .claude
src/ui/useLatestPrices.ts:34:export const pricesAtLine = (pricesAt: string, timeZone: string | undefined): string => `Prices ${provisionalAt(pricesAt, timeZone)}`;
src/ui/cockpit/rail/conditions.props.test.ts:254:    const provisional = { markValued: [], prices: [], pricesAt: '2026-10-13T14:00:00Z', meter: reading({ now: value({ pnl: whole(-251n), zone: 'PastStop' as const, pastBy: { dollars: whole(50n), r: Rational.of(1n, 4n), crossed: true } }) }) };
src/ui/cockpit/rail/needs-you.props.test.tsx:79:    const provisional: OpenTradeDetail = { ...view, current: { ...view.current, provisional: { markValued: [], prices, pricesAt: '2026-10-14T13:59:00Z' } } };
src/ui/cockpit/rail/needs-you.props.test.tsx:126:        provisional: { markValued: [], prices, pricesAt: '2026-10-14T13:59:00Z' },
src/ui/screens/TradeDetailLatestPrices.test.tsx:94:    current: { ...view.current, ...(expectedMarkDate && { expectedMarkDate }), provisional: { markValued, prices: markValued.length > 0 ? [] : [{ instrumentKey: 'XYZ', price: '57.80', observedAt: PRICES_AT }], pricesAt: PRICES_AT } },
src/ui/screens/TradeList.tsx:15:import { markAsOf, pricesAtLine, useLatestPrices } from '../useLatestPrices.ts';
src/ui/screens/TradeList.tsx:242:  const pricesAt = items.flatMap((item) => ('current' in item && item.current.provisional ? [item.current.provisional.pricesAt] : [])).sort().at(-1);
src/ui/screens/TradeList.tsx:258:      {pricesAt && <p className="provisional-line">{pricesAtLine(pricesAt, timeZone)}</p>}
src/ui/screens/TradeListLatestPrices.test.tsx:98:const provisionalRow = <T extends { readonly underlying: string; readonly current: object }>(item: T, pricesAt: string, pnl: bigint, markValued: readonly string[] = []) => ({
src/ui/screens/TradeListLatestPrices.test.tsx:104:    provisional: { markValued, prices: [{ instrumentKey: item.underlying, price: '52', observedAt: pricesAt }], pricesAt },
src/ui/screens/TradeDetail.tsx:13:import { pricesAtLine, useLatestPrices } from '../useLatestPrices.ts';
src/ui/screens/TradeDetail.tsx:238:            {provisionalOf(state.view) && <p className="provisional-line">{pricesAtLine(provisionalOf(state.view)!.pricesAt, timeZone)}</p>}
src/coordinators/trade-views/trade-views.ts:111:  readonly pricesAt: string;
src/coordinators/trade-views/trade-views.ts:604:const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });
src/coordinators/valuation/value-trade.ts:27:  readonly pricesAt: string;
src/coordinators/valuation/value-trade.ts:100:  const pricesAt = prices.map((p) => p.observedAt).reduce((oldest, at) => (Temporal.Instant.compare(at, oldest) < 0 ? at : oldest));
src/coordinators/valuation/value-trade.ts:101:  return { evaluation, markValued: frames.filter((f) => !f.provisional).map((f) => f.instrumentKey), prices, pricesAt };
src/coordinators/trade-views/provisional.test.ts:185:      pricesAt: '2026-10-13T15:20:00Z',
src/coordinators/trade-views/provisional.test.ts:259:    expect(detail.current.provisional).toEqual(containing({ pricesAt: '2026-10-13T15:40:00Z', markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47.00', observedAt: '2026-10-13T15:40:00Z' }] }));
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
tests/integration/d11/provisional.test.ts:111:    expect(call.current.provisional?.pricesAt).toBe(STOCK_PRICED_AT);
```

#### `markProvenance` (3 lines)

```
grep -rnF --exclude-dir=worktrees 'markProvenance' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:790:  function markProvenance(frame: MarkFrame | undefined): MarkProvenance | undefined {
src/coordinators/trade-views/trade-views.ts:919:          ...optional('mark', markProvenance(frame)),
src/coordinators/trade-views/trade-views.ts:920:          ...optional('underlyingMark', markProvenance(underlyingFrame)),
```

#### `figuresOf` (15 lines)

```
grep -rnF --exclude-dir=worktrees 'figuresOf' tools src e2e tests .claude
src/ui/cockpit/rail/pnl.props.ts:84:  return { name: 'Trade P&L', ...figuresOf(view, replay, timeZone) };
src/ui/cockpit/rail/pnl.props.ts:87:function figuresOf(view: TradeDetailView, replay: PnlReplay | undefined, timeZone: string | undefined): Omit<PnlCardProps, 'name'> {
src/coordinators/daily-review/daily-review.ts:377:function figuresOf(analysis: TradeAnalysisRecord, valuation: ValuedTrade) {
src/coordinators/daily-review/daily-review.ts:978:    const figures = valuation ? figuresOf(analysis, valuation) : {};
src/coordinators/daily-review/daily-review.test.ts:895:    const figuresOf = (tradeId: string) => trades.find((t) => t.tradeId === tradeId)!.figures;
src/coordinators/daily-review/daily-review.test.ts:896:    expect(figuresOf(a)?.rewardRiskNow).toEqual({ kind: 'Value', value: Rational.of(8n, 9n) });
src/coordinators/daily-review/daily-review.test.ts:897:    expect(figuresOf(b)?.rewardRiskNow.kind).toBe('NotApplicable');
src/coordinators/daily-review/daily-review.test.ts:898:    const tc = figuresOf(c);
src/coordinators/daily-review/daily-review.test.ts:906:      expect(figuresOf(tradeId)).toEqual({
src/domain/trade-analysis/replay-series.ts:222:      figures: figuresOf(evaluation, openPnlOf(tradePnl, state.realizedToDate)),
src/domain/trade-analysis/replay-series.ts:423:function figuresOf(e: TradeEvaluation, openPnl: CalculationResult<Rational>): ReplayFigures {
tests/integration/d11/replay-bars.test.ts:87:  const figuresOf = (view: Awaited<ReturnType<typeof replayOf>>['view']) => ({
tests/integration/d11/replay-bars.test.ts:101:      expect(figuresOf(a)).toEqual(figuresOf(b));
tests/integration/d6/missing-mark.test.ts:30:    const figuresOf = [item, evaluation] as unknown as Record<string, unknown>[];
tests/integration/d6/missing-mark.test.ts:31:    for (const figures of figuresOf) for (const name of MARK_DEPENDENT) expect([name, figures[name]]).toEqual([name, unavailable]);
```

#### `provisionalMeterOf` (2 lines)

```
grep -rnF --exclude-dir=worktrees 'provisionalMeterOf' tools src e2e tests .claude
src/coordinators/trade-views/trade-views.ts:601:const provisionalMeterOf = (provisional: ProvisionalValuation, tradingDate: string, markBased: TradeEvaluation): MeterReading | undefined =>
src/coordinators/trade-views/trade-views.ts:925:          ...optional('provisional', valuation.provisional && { ...provisionalFiguresOf(valuation.provisional), ...optional('meter', provisionalMeterOf(valuation.provisional, session.tradingDate, evaluation)) }),
```

#### `meterOf` (71 lines)

```
grep -rnF --exclude-dir=worktrees 'meterOf' tools src e2e tests .claude
src/ui/screens/ReviewCards.test.tsx:56:const meterOf = (now: MeterReading['now'], stop: bigint, target: bigint): MeterReading => ({ stop: value(stop), target: value(target), banked: value(0n), now });
src/ui/screens/ReviewCards.test.tsx:59:  meter: meterOf({ kind: 'Value', value: { pnl: rational(-200n), zone: 'PastStop', pastBy: { dollars: rational(50n) } as never } }, -150n, 300n),
src/ui/screens/ReviewCards.test.tsx:65:  meter: meterOf({ kind: 'Unavailable', reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'DEF' }, date: '2026-10-12' }, -200n, 400n),
src/ui/screens/ReviewCards.test.tsx:79:  meter: meterOf({ kind: 'Value', value: { pnl: rational(180n), zone: 'Between', share: { fraction: rational(2n, 5n), percent: rational(40n), toward: 'Target' } } }, -450n, 450n),
src/coordinators/daily-review/meter.test.ts:75:    const meterOf = (trades: ReturnType<typeof walk>, tradeId: string) => trades.find((t) => t.tradeId === tradeId)!.meter!;
src/coordinators/daily-review/meter.test.ts:77:    expect(meterOf(walk(opened), f).now).toMatchObject({ kind: 'Unavailable', reason: 'MarkMissing' });
src/coordinators/daily-review/meter.test.ts:84:    expect(meterOf(trades, a).now.kind).toBe('Value');
src/coordinators/daily-review/meter.test.ts:85:    expect(meterOf(trades, a).previous?.tradingDate).toBe(FRIDAY_DATE);
src/coordinators/daily-review/meter.test.ts:86:    expect(meterOf(trades, f).now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(99n) } });
src/coordinators/trade-views/trade-views.ts:464:async function meterOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, whole: DerivedTradeState, replay: TradeReplayView): Promise<MeterReading | undefined> {
src/coordinators/trade-views/trade-views.ts:965:        const meter = await meterOf(session, analysis, whole, view);
e2e/d9/meter-a11y.spec.ts:102:    const meterOf = (symbol: string): Locator => page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: new RegExp(symbol) }).getByRole('img');
e2e/d9/meter-a11y.spec.ts:105:      await expect(meterOf(symbol).getByTestId('meter-pointer'), symbol).toHaveAttribute('data-shape', shape);
e2e/d9/meter-a11y.spec.ts:106:      await expect(meterOf(symbol).getByTestId('meter-past'), symbol).toHaveCount(1);
e2e/d9/meter-a11y.spec.ts:107:      await expect(meterOf(symbol), symbol).toHaveAccessibleName(new RegExp(words));
e2e/d9/meter-a11y.spec.ts:109:    await expect(meterOf('AXIO').getByTestId('meter-pointer')).toHaveAttribute('data-shape', 'round');
e2e/d9/meter-a11y.spec.ts:110:    await expect(meterOf('AXIO').getByTestId('meter-past')).toHaveCount(0);
e2e/d9/meter-a11y.spec.ts:111:    await expect(meterOf('AXIO')).toHaveAccessibleName(/58% of the way to the Target/);
e2e/d9/meter-a11y.spec.ts:113:    await expect(meterOf('BREN').getByTestId('meter-banked')).toHaveAttribute('data-fill', 'solid');
e2e/d9/meter-a11y.spec.ts:114:    await expect(meterOf('BREN').getByTestId('meter-open')).toHaveAttribute('data-fill', 'outline');
e2e/d9/meter-a11y.spec.ts:115:    await expect(meterOf('DALE').getByTestId('meter-banked')).toHaveAttribute('data-tone', 'loss');
e2e/d9/meter-a11y.spec.ts:116:    await expect(meterOf('BREN').getByTestId('meter-banked')).toHaveAttribute('data-tone', 'profit');
e2e/d9/meter-a11y.spec.ts:117:    for (const symbol of ['BREN', 'CORV', 'DALE', 'AXIO']) await expect(meterOf(symbol), symbol).toHaveText('');
e2e/d9/meter-a11y.spec.ts:128:    const meterOf = (symbol: string): Locator => page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: new RegExp(symbol) }).getByRole('img');
e2e/d9/meter-a11y.spec.ts:146:      expect((await style(meterOf(symbol).getByTestId('meter-pointer'), ['border-top-left-radius']))['border-top-left-radius'], `${symbol}: square pointer`).toBe('3px');
e2e/d9/meter-a11y.spec.ts:148:    expect((await style(meterOf('AXIO').getByTestId('meter-pointer'), ['border-top-left-radius']))['border-top-left-radius'], 'AXIO: round pointer').toBe('50%');
e2e/d9/meter-a11y.spec.ts:151:      expect((await style(meterOf(symbol).getByTestId('meter-past'), ['background-image']))['background-image'], `${symbol}: hatched past part`).toContain('repeating-linear-gradient');
e2e/d9/meter-a11y.spec.ts:154:    const open = await style(meterOf('BREN').getByTestId('meter-open'), ['box-shadow', 'background-image']);
e2e/d9/meter-a11y.spec.ts:155:    const banked = await style(meterOf('BREN').getByTestId('meter-banked'), ['box-shadow', 'background-color']);
e2e/d9/meter-a11y.spec.ts:159:    expect((await style(meterOf('BREN').getByTestId('meter-open'), ['background-color']))['background-color'], 'open fill is lighter than the banked fill').not.toBe(banked['background-color']);
e2e/d5r/responsive-a11y.spec.ts:2:  panelOf, markEditorOf, markInputOf, expectMarkUnsaved, actionFormOf, cardHeader, cardItem, completion, createRoutineTrades, createTrades, enterMark, expect, expectAccessible, FRIDAY, MONDAY, MONDAY_1700, onboardedAt, openReview, panelHeader, LAUNCH, remainsOf, meterOf, nowDrawingOf, collapseOpenCard, status, tabTo, test, tradeCard, saveMarksButton, expectMarksSaved, marksStepOf, openCardFixture, type TradeRef,
e2e/d5r/responsive-a11y.spec.ts:16:    await expect(meterOf(page, tA)).toHaveAttribute('role', 'img');
e2e/d5r/responsive-a11y.spec.ts:24:      const meter = (await meterOf(page, trade).boundingBox())!;
e2e/d5r/responsive-a11y.spec.ts:50:    for (const trade of [tB, tC, tE, tF]) await expect(meterOf(page, trade)).toHaveAttribute('role', 'img');
e2e/d5r/responsive-a11y.spec.ts:131:      const meter = (await meterOf(page, tA).boundingBox())!;
e2e/d5r/support.ts:74:export const meterOf = (page: Page, card: CardRef): Locator => cardItem(page, card).locator('.review-card-head').getByRole('img');
e2e/d7p/layout.spec.ts:4:  openDrawer, openExitForm, openReview, openTradeFromOpenList, LAUNCH, reachCard, recordEntry, fillRows, sell, setClock, setWidth, meterOf, collapseOpenCard, test, tradeCard, TUESDAY_NOON, WIDTHS, writeSellQuantities,
e2e/d7p/layout.spec.ts:161:        const meter = meterOf(page, symbol);
e2e/d5r/marks.spec.ts:2:  expectMark, expectMarksSaved, marksStepOf, markEditorOf, markInputOf, actionFormOf, cardHeader, createCardFixture, enterMark, expect, FRIDAY, MONDAY, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, remainsOf, meterOf, collapseOpenCard, test, THURSDAY, workspaceOf, saveMarksButton, openCardFixture,
e2e/d5r/marks.spec.ts:13:    await expect(meterOf(page, tA)).toHaveAccessibleName('Mark missing: XYZ, Mon Oct 12 Stop −$270.00, Target +$580.00.');
e2e/d5r/marks.spec.ts:21:    await expect(meterOf(page, tA)).toHaveAccessibleName(/^P&L \+\$180\.00, 31% of the way to the Target\. Stop −\$270\.00, Target \+\$580\.00\.$/);
e2e/d5r/sliders.spec.ts:3:  cardHeader, enterMark, expect, MONDAY, marksStepOf, openReview, LAUNCH, meterOf, collapseOpenCard, expectTrackDashed, test, openCardFixture, type CardTrade,
e2e/d5r/sliders.spec.ts:62:    await expectTrackDashed(meterOf(page, tA), true);
e2e/d5r/sliders.spec.ts:68:    const dot = (trade: CardTrade) => meterOf(page, trades[trade]).getByTestId('meter-pointer');
e2e/d5r/sliders.spec.ts:69:    const even = (trade: CardTrade) => meterOf(page, trades[trade]).getByTestId('meter-even');
e2e/d5r/sliders.spec.ts:72:    await expect(meterOf(page, tA)).toHaveAccessibleName('P&L +$180.00, 31% of the way to the Target. Stop −$270.00, Target +$580.00.');
e2e/d5r/sliders.spec.ts:78:    await expect(meterOf(page, tB)).toHaveAccessibleName('P&L −$251.00, past the Stop by $50.00. Stop −$201.00, Target +$599.00.');
e2e/d5r/sliders.spec.ts:81:    const track = (await meterOf(page, tB).getByTestId('meter-track').boundingBox())!;
e2e/d5r/sliders.spec.ts:86:    await expect(meterOf(page, tC)).toHaveAccessibleName('Mark missing: DEF, Mon Oct 12 Stop −$201.00, Target +$599.00.');
e2e/d5r/sliders.spec.ts:87:    await expect(meterOf(page, tC)).toHaveAttribute('data-state', 'empty');
e2e/d5r/sliders.spec.ts:89:    expect(await meterOf(page, tC).getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle)).toBe('dashed');
e2e/d5r/sliders.spec.ts:90:    expect(await meterOf(page, tA).getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle)).not.toBe('dashed');
e2e/d5r/sliders.spec.ts:93:    await expect(meterOf(page, tF)).toHaveAccessibleName('P&L +$99.00, 40% of the way to the Target. Stop −$101.00, Target +$249.00.');
e2e/d5r/sliders.spec.ts:94:    await expect(meterOf(page, tE)).toHaveAccessibleName('P&L +$99.00, 10% of the way to the Target. Stop −$101.00, Target +$999.00.');
e2e/d5r/sliders.spec.ts:95:    for (const trade of [tA, tB, tC, tE, tF]) await expect(meterOf(page, trade)).toHaveText('');
e2e/d5r/sliders.spec.ts:99:      await expect(meterOf(page, trade)).toHaveAttribute('data-state', 'filled');
e2e/d5r/sliders.spec.ts:100:      await expectTrackDashed(meterOf(page, trade), false);
e2e/d5r/sliders.spec.ts:102:    await expectTrackDashed(meterOf(page, tC), true);
e2e/d5r/sliders.spec.ts:106:    await expect(meterOf(page, tC)).toHaveAttribute('data-state', 'filled');
e2e/d5r/sliders.spec.ts:107:    await expect(meterOf(page, tC)).toHaveAccessibleName(/^P&L [+−]\$[\d,]+\.\d\d, .*Stop −\$201\.00, Target \+\$599\.00\.$/);
e2e/d5r/sliders.spec.ts:108:    await expectTrackDashed(meterOf(page, tC), false);
e2e/d5r/review.spec.ts:2:  actionEntriesOf, answerDebt, cardHeader, cardList, completion, createRoutineTrades, enterMark, entriesWithSettledDebt, expect, fillDebtAnswers, firstPage, launchAt, MONDAY, MONDAY_1700, observationsOf, marksStepOf, openReview, probe, reflectionsOf, remainsOf, reviewMeters, saveAction, meterOf, collapseOpenCard, test, tradeCard, workspaceOf, openCardFixture,
e2e/d5r/review.spec.ts:21:    await expect(meterOf(page, tA)).toHaveAccessibleName('Mark missing: XYZ, Mon Oct 12 Stop −$270.00, Target +$580.00.');
e2e/d5r/review.spec.ts:22:    await expect(meterOf(page, tF)).toHaveAccessibleName('Mark missing: XYZ, Mon Oct 12 Stop −$101.00, Target +$249.00.');
e2e/d5r/review.spec.ts:41:    await expect(meterOf(page, tA)).toHaveAccessibleName(/^P&L \+\$180\.00, 31% of the way to the Target\. Stop −\$270\.00, Target \+\$580\.00\.$/);
e2e/d5r/review.spec.ts:42:    await expect(meterOf(page, tF)).toHaveAccessibleName(/^P&L \+\$99\.00, 40% of the way to the Target\. Stop −\$101\.00, Target \+\$249\.00\.$/);
tests/integration/d9/meter.test.ts:56:    const meterOf = (tradeId: string) => items.find((i) => i.tradeId === tradeId)!.meter;
tests/integration/d9/meter.test.ts:58:    const bren = meterOf(ids.bren);
tests/integration/d9/meter.test.ts:65:    const corv = meterOf(ids.corv);
tests/integration/d9/meter.test.ts:72:    const dale = meterOf(ids.dale);
tests/integration/d9/meter.test.ts:79:    const axio = meterOf(ids.axio);
```

#### `staleContext` (71 lines)

```
grep -rnF --exclude-dir=worktrees 'staleContext' tools src e2e tests .claude
src/ui/cockpit/drawers/today.props.test.ts:277:    drawer({ ...view, current: { ...view.current, evaluation: { ...view.current.evaluation, staleContext: stale } } }, replay);
src/ui/cockpit/drawers/today.props.ts:289:  const stale = evaluation.staleContext;
src/coordinators/daily-review/settlement.test.ts:263:    expect(card.evaluation?.staleContext).toEqual(expect.objectContaining({ tradingDate: '2026-11-19', price: '1.3' }));
src/coordinators/valuation/dated-line.ts:24:  const stale = evaluation.staleContext;
src/coordinators/daily-review/daily-review.test.ts:697:        staleContext: expect.objectContaining({ tradingDate: '2026-10-09' }) as unknown,
src/modules/market-data/market-data.ts:465:async function staleContextOf(tx: ReadTransaction, policy: SessionPolicy, key: ObservationKey): Promise<StaleMarkContext | undefined> {
src/modules/market-data/market-data.ts:985:            stale: intention.kind === 'AssertUnavailable' || intention.kind === 'WithdrawAcknowledgment' ? await staleContextOf(tx, deps.sessionPolicy, key) : undefined,
src/coordinators/trade-views/trade-views.ts:543:  const marksExist = evaluation.observation.mark !== null || evaluation.staleContext !== undefined || datedLine !== undefined;
src/domain/trade-analysis/evaluate.ts:208:  readonly staleContext?: StaleContext;
src/domain/trade-analysis/evaluate.ts:611:    ...(!foreign && covered && covered.resolution.kind !== 'Available' && covered.resolution.stale && { staleContext: covered.resolution.stale }),
src/domain/trade-analysis/evaluate.test.ts:122:    expect(low.staleContext?.price).toBe('49.00');
src/domain/trade-analysis/evaluate.test.ts:123:    expect(high.staleContext?.price).toBe('60.00');
src/domain/trade-analysis/evaluate.test.ts:124:    const lowFigures = { ...low, staleContext: undefined };
src/domain/trade-analysis/evaluate.test.ts:125:    const highFigures = { ...high, staleContext: undefined };
src/domain/trade-analysis/evaluate.test.ts:129:    expect({ ...lowFigures, atEntry: undefined }).toEqual({ ...withoutStale, staleContext: undefined, atEntry: undefined });
src/domain/trade-analysis/evaluate.test.ts:150:    expect(evaluation.staleContext?.price).toBe('49.00');
src/domain/trade-analysis/evaluate.test.ts:301:    expect(missingWithStale.staleContext).toBeUndefined();
tests/integration/d7sp/review-valuation.test.ts:35:    expect(card.evaluation?.staleContext).toEqual(expect.objectContaining({ tradingDate: MONDAY_DATE, price: '2.2' }));
tests/fixtures/backup-v5-blocked/expected-views.json:3289:          "staleContext": {
tests/fixtures/backup-v5-blocked/expected-views.json:5697:          "staleContext": {
tests/fixtures/backup-v5-blocked/expected-views.json:6555:          "staleContext": {
tests/fixtures/backup-v5-blocked/expected-views.json:9111:        "staleContext": {
tests/fixtures/backup-v5-blocked/expected-views.json:9738:        "staleContext": {
tests/fixtures/backup-v5-blocked/expected-views.json:11326:        "staleContext": {
tests/fixtures/backup-v8/expected-views.json:4664:          "staleContext": {
tests/fixtures/backup-v8/expected-views.json:8438:          "staleContext": {
tests/fixtures/backup-v8/expected-views.json:9437:          "staleContext": {
tests/fixtures/backup-v8/expected-views.json:16067:        "staleContext": {
tests/fixtures/backup-v8/expected-views.json:47927:        "staleContext": {
tests/fixtures/backup-v8/expected-views.json:72138:        "staleContext": {
tests/fixtures/backup-v7/expected-views.json:4055:          "staleContext": {
tests/fixtures/backup-v7/expected-views.json:7403:          "staleContext": {
tests/fixtures/backup-v7/expected-views.json:8261:          "staleContext": {
tests/fixtures/backup-v7/expected-views.json:13877:        "staleContext": {
tests/fixtures/backup-v7/expected-views.json:15660:        "staleContext": {
tests/fixtures/backup-v7/expected-views.json:17248:        "staleContext": {
tests/fixtures/backup-v6-blocked/expected-views.json:3820:          "staleContext": {
tests/fixtures/backup-v6-blocked/expected-views.json:7168:          "staleContext": {
tests/fixtures/backup-v6-blocked/expected-views.json:8026:          "staleContext": {
tests/fixtures/backup-v6-blocked/expected-views.json:12490:        "staleContext": {
tests/fixtures/backup-v6-blocked/expected-views.json:13697:        "staleContext": {
tests/fixtures/backup-v6-blocked/expected-views.json:15285:        "staleContext": {
tests/fixtures/workspace-v8-provider/expected-views.json:8308:          "staleContext": {
tests/fixtures/workspace-v8-provider/expected-views.json:62898:        "staleContext": {
tests/integration/d4/expected-mark.test.ts:64:  const figuresOnly = JSON.stringify({ item: { ...item, markResolution: undefined }, evaluation: { ...evaluation, staleContext: undefined } }, (_k, v: unknown) =>
tests/fixtures/workspace-v5/expected-views.json:3174:          "staleContext": {
tests/fixtures/workspace-v5/expected-views.json:5502:          "staleContext": {
tests/fixtures/workspace-v5/expected-views.json:6328:          "staleContext": {
tests/fixtures/workspace-v5/expected-views.json:8762:        "staleContext": {
tests/fixtures/workspace-v5/expected-views.json:9356:        "staleContext": {
tests/fixtures/workspace-v5/expected-views.json:10853:        "staleContext": {
tests/fixtures/workspace-v7/expected-views.json:4034:          "staleContext": {
tests/fixtures/workspace-v7/expected-views.json:7357:          "staleContext": {
tests/fixtures/workspace-v7/expected-views.json:8205:          "staleContext": {
tests/fixtures/workspace-v7/expected-views.json:13762:        "staleContext": {
tests/fixtures/workspace-v7/expected-views.json:15526:        "staleContext": {
tests/fixtures/workspace-v7/expected-views.json:17094:        "staleContext": {
tests/fixtures/workspace-v8/expected-views.json:4664:          "staleContext": {
tests/fixtures/workspace-v8/expected-views.json:8438:          "staleContext": {
tests/fixtures/workspace-v8/expected-views.json:9437:          "staleContext": {
tests/fixtures/workspace-v8/expected-views.json:16039:        "staleContext": {
tests/fixtures/workspace-v8/expected-views.json:47899:        "staleContext": {
tests/fixtures/workspace-v8/expected-views.json:72110:        "staleContext": {
tests/fixtures/workspace-v6/expected-views.json:3784:          "staleContext": {
tests/fixtures/workspace-v6/expected-views.json:7097:          "staleContext": {
tests/fixtures/workspace-v6/expected-views.json:7944:          "staleContext": {
tests/fixtures/workspace-v6/expected-views.json:12350:        "staleContext": {
tests/fixtures/workspace-v6/expected-views.json:13538:        "staleContext": {
tests/fixtures/workspace-v6/expected-views.json:15102:        "staleContext": {
tests/fixtures/backup-v8-provider/expected-views.json:8308:          "staleContext": {
tests/fixtures/backup-v8-provider/expected-views.json:62898:        "staleContext": {
```

#### `coveredSubtotal` (320 lines)

```
grep -rnF --exclude-dir=worktrees 'coveredSubtotal' tools src e2e tests .claude
src/domain/trade-analysis/evaluate.ts:204:  readonly coveredSubtotal: null;
src/domain/trade-analysis/evaluate.ts:606:    coveredSubtotal: null,
src/domain/trade-analysis/evaluate.test.ts:133:    expect(evaluate({ state, frame: missingFrame() }).coveredSubtotal).toBeNull();
src/domain/trade-analysis/evaluate.test.ts:134:    expect(evaluate({ state, frame: availableFrame('52.00') }).coveredSubtotal).toBeNull();
tests/fixtures/workspace-v7/expected-views.json:438:            "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:1401:            "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:1802:            "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:3945:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:4199:            "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:4905:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:5564:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:6497:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:7276:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:7522:            "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:8124:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:8370:            "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:9208:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:9877:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:10547:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:11119:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:11701:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:13681:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:13927:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:14387:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:14963:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:15437:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:15691:          "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:16280:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:16643:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:17013:        "coveredSubtotal": null,
tests/fixtures/workspace-v7/expected-views.json:17259:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:436:            "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:1393:            "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:1794:            "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:3697:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:3949:            "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:4654:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:5310:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:6240:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:7016:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:7262:            "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:7863:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:8109:            "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:8756:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:9425:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:9996:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:10577:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:12269:        "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:12515:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:12975:        "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:13451:        "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:13703:          "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:14292:        "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:14653:        "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:15021:        "coveredSubtotal": null,
tests/fixtures/workspace-v6/expected-views.json:15267:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:3782:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:4817:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:5672:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:6471:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:7621:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:8542:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:9288:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:10291:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:11009:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:11787:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:12507:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:13210:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:13926:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:14538:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:15170:          "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:17837:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:25901:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:36794:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:44838:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:57483:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:65360:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:73527:        "coveredSubtotal": null,
tests/fixtures/backup-v7-seed6/expected-views.json:75292:        "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:369:            "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:2093:          "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:2335:            "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:3067:          "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:3627:          "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:4146:        "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:4443:        "coveredSubtotal": null,
tests/fixtures/workspace-v4/expected-views.json:4783:        "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:385:            "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:2212:          "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:2470:            "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:3244:          "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:3844:          "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:4556:        "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:4908:        "coveredSubtotal": null,
tests/fixtures/backup-v4-blocked/expected-views.json:5304:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:443:            "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:1411:            "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:1817:            "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:3966:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:4225:            "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:4936:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:5600:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:6538:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:7322:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:7573:            "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:8180:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:8431:            "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:9274:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:9947:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:10621:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:11197:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:11783:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:13796:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:14047:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:14512:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:15092:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:15571:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:15830:          "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:16424:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:16792:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:17167:        "coveredSubtotal": null,
tests/fixtures/backup-v7/expected-views.json:17418:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:443:            "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:1411:            "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:1817:            "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:3731:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:3990:            "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:4701:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:5365:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:6303:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:7087:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:7338:            "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:7945:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:8196:            "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:8852:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:9526:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:10102:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:10688:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:12409:        "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:12660:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:13125:        "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:13608:        "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:13867:          "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:14461:        "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:14829:        "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:15204:        "coveredSubtotal": null,
tests/fixtures/backup-v6-blocked/expected-views.json:15455:          "coveredSubtotal": null,
tests/fixtures/backup-v3-blocked/expected-views.json:1889:          "coveredSubtotal": null,
tests/fixtures/backup-v3-blocked/expected-views.json:2566:          "coveredSubtotal": null,
tests/fixtures/backup-v3-blocked/expected-views.json:3074:          "coveredSubtotal": null,
tests/fixtures/backup-v3-blocked/expected-views.json:3737:        "coveredSubtotal": null,
tests/fixtures/backup-v3-blocked/expected-views.json:4047:        "coveredSubtotal": null,
tests/fixtures/backup-v3-blocked/expected-views.json:4443:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:501:            "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:1726:            "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:2230:            "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:4575:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:4892:            "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:5686:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:6434:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:7485:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:8357:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:8666:            "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:9356:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:9665:            "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:10621:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:11339:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:12059:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:12681:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:13313:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:15986:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:16295:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:24307:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:35203:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:47838:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:48155:          "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:56330:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:64201:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:72057:        "coveredSubtotal": null,
tests/fixtures/backup-v8/expected-views.json:72366:          "coveredSubtotal": null,
tests/fixtures/workspace-v3/expected-views.json:1789:          "coveredSubtotal": null,
tests/fixtures/workspace-v3/expected-views.json:2425:          "coveredSubtotal": null,
tests/fixtures/workspace-v3/expected-views.json:2894:          "coveredSubtotal": null,
tests/fixtures/workspace-v3/expected-views.json:3351:        "coveredSubtotal": null,
tests/fixtures/workspace-v3/expected-views.json:3604:        "coveredSubtotal": null,
tests/fixtures/workspace-v3/expected-views.json:3942:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:1617:            "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:3992:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:4818:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:5583:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:6650:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:7532:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:8227:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:8536:            "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:9499:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:10217:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:10937:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:11559:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:12191:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:14846:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:22814:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:33904:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:42015:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:54760:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:62817:        "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:63126:          "coveredSubtotal": null,
tests/fixtures/backup-v8-provider/expected-views.json:71021:        "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:411:            "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:1124:            "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:1519:            "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:3087:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:3334:            "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:4023:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:4663:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:5421:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:5662:            "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:6247:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:6488:            "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:7016:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:7581:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:8681:        "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:8922:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:9269:        "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:9516:          "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:10075:        "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:10420:        "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:10772:        "coveredSubtotal": null,
tests/fixtures/workspace-v5/expected-views.json:11013:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:501:            "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:1726:            "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:2230:            "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:4575:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:4892:            "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:5686:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:6434:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:7485:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:8357:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:8666:            "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:9356:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:9665:            "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:10621:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:11339:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:12059:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:12681:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:13313:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:15958:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:16267:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:24279:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:35175:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:47810:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:48127:          "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:56302:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:64173:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:72029:        "coveredSubtotal": null,
tests/fixtures/workspace-v8/expected-views.json:72338:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:3782:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:4817:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:5672:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:6471:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:7621:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:8542:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:9288:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:10291:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:11009:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:11787:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:12507:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:13210:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:13926:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:14538:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:15170:          "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:17805:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:25869:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:36762:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:44806:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:57451:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:65328:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:73495:        "coveredSubtotal": null,
tests/fixtures/workspace-v7-seed6/expected-views.json:75260:        "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:423:            "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:1153:            "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:1559:            "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:3200:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:3459:            "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:4170:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:4834:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:5616:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:5867:            "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:6474:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:6725:            "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:7274:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:7860:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:9030:        "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:9281:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:9649:        "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:9908:          "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:10502:        "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:10870:        "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:11245:        "coveredSubtotal": null,
tests/fixtures/backup-v5-blocked/expected-views.json:11496:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:1617:            "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:3992:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:4818:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:5583:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:6650:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:7532:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:8227:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:8536:            "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:9499:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:10217:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:10937:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:11559:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:12191:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:14846:        "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:22814:        "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:33904:        "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:42015:        "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:54760:        "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:62817:        "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:63126:          "coveredSubtotal": null,
tests/fixtures/workspace-v8-provider/expected-views.json:71021:        "coveredSubtotal": null,
```

#### `underlyingMarkResolution` (19 lines)

```
grep -rnF --exclude-dir=worktrees 'underlyingMarkResolution' tools src e2e tests .claude
src/ui/cockpit/drawers/today.props.test.ts:302:      drawer(fridayView({ underlyingMarkResolution: acknowledged }), replayOfOc([sessionOf('2026-10-15', '51.80', '2.90')]));
src/ui/cockpit/drawers/today.props.test.ts:308:      drawer(fridayView({ markResolution: acknowledged, underlyingMarkResolution: acknowledged }));
src/ui/cockpit/drawers/today.props.ts:288:  const { markResolution, underlyingMarkResolution, evaluation } = view.current;
src/ui/cockpit/drawers/today.props.ts:294:    ...(underlyingMarkResolution?.kind === 'AcknowledgedUnavailable' ? [acknowledgmentOf({ kind: 'Stock', symbol: view.plan.underlying })] : []),
src/coordinators/trade-views/trade-views.ts:284:  readonly underlyingMarkResolution?: MarkResolution;
src/coordinators/trade-views/trade-views.ts:921:          ...optional('underlyingMarkResolution', underlyingFrame && 'resolution' in underlyingFrame ? underlyingFrame.resolution : undefined),
src/coordinators/trade-views/option-views.test.ts:198:    expect(detail.current.underlyingMarkResolution).toEqual(expect.objectContaining({ kind: 'AcknowledgedUnavailable' }));
tests/fixtures/backup-v8/expected-views.json:7136:        "underlyingMarkResolution": {
tests/fixtures/backup-v8/expected-views.json:10258:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8/expected-views.json:7136:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8/expected-views.json:10258:        "underlyingMarkResolution": {
tests/fixtures/backup-v8-provider/expected-views.json:6352:        "underlyingMarkResolution": {
tests/fixtures/backup-v8-provider/expected-views.json:9130:        "underlyingMarkResolution": {
tests/fixtures/workspace-v7-seed6/expected-views.json:7225:        "underlyingMarkResolution": {
tests/fixtures/workspace-v7-seed6/expected-views.json:9928:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8-provider/expected-views.json:6352:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8-provider/expected-views.json:9130:        "underlyingMarkResolution": {
tests/fixtures/backup-v7-seed6/expected-views.json:7225:        "underlyingMarkResolution": {
tests/fixtures/backup-v7-seed6/expected-views.json:9928:        "underlyingMarkResolution": {
```

#### `underlyingMark` (135 lines)

```
grep -rnF --exclude-dir=worktrees 'underlyingMark' tools src e2e tests .claude
src/ui/cockpit/rail/pnl.props.test.tsx:18:const WEDNESDAY = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '2.90', underlyingMark: '57.40' };
src/ui/cockpit/rail/pnl.props.test.tsx:161:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/rail/pnl.props.test.tsx:172:    const monday = { tradingDate: '2026-11-23', closeInstant: '2026-11-23T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/cockpit/rail/conditions.props.test.ts:19:const TUESDAY: OptionFrames = { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '1.80', underlyingMark: '44.00' };
src/ui/cockpit/rail/conditions.props.test.ts:20:const WEDNESDAY: OptionFrames = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' };
src/ui/cockpit/rail/conditions.props.test.ts:53:    const target = blocks(renderCard(os2({ tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '3.65', underlyingMark: '44.60' })))[2]!;
src/ui/cockpit/rail/conditions.props.test.ts:59:    const missing = os2({ ...TUESDAY, underlyingMark: undefined });
src/ui/cockpit/rail/conditions.props.test.ts:60:    const monday = os2({ tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', contractMark: '1.90', underlyingMark: '43.50' });
src/ui/cockpit/rail/conditions.props.test.ts:67:    const bothMissing = os2({ tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', contractMark: '1.90', underlyingMark: undefined });
src/ui/cockpit/rail/conditions.props.test.ts:79:    const monday = os2({ tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', contractMark: '1.90', underlyingMark: '43.50' });
src/ui/cockpit/rail/conditions.props.test.ts:91:    const items = blocks(renderCard(os2({ ...TUESDAY, underlyingMark: undefined })));
src/ui/cockpit/rail/conditions.props.test.ts:149:    const thursday = { tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '3.65', underlyingMark: '44.60' };
src/ui/cockpit/rail/conditions.props.test.ts:150:    const views: TradeDetailView[] = [os2(TUESDAY), os2(thursday), openDetailAt([PC1, PC2], tuesday(available('52.00'))), optionOpenDetail('O-C', [OC_PC1, OC_PC2], { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '2.50', underlyingMark: '52.00' })];
src/ui/cockpit/rail/conditions.props.test.ts:178:    const expired = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-12-18', closeInstant: '2026-12-18T21:00:00Z', contractMark: '0.10', underlyingMark: '43.20' });
src/ui/cockpit/replay/corridor.test.tsx:33:    underlyingMark: MARKS[i]!,
src/ui/cockpit/replay/corridor.test.tsx:115:    const sessions = DAYS.slice(0, 7).map((_, i) => (i === 3 ? bren(i, { tradePnl: null, underlyingMark: null }) : bren(i)));
src/ui/cockpit/replay/corridor.test.tsx:239:      underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:350:        underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:384:      underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:785:      underlyingMark: 56 + i * 0.1,
src/ui/cockpit/replay/corridor.test.tsx:1304:      underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:1365:  const withGap = (): PlotSession[] => DAYS.slice(0, 7).map((_d, i) => (i === 3 ? bren(i, { tradePnl: null, underlyingMark: null }) : bren(i)));
src/ui/cockpit/replay/corridor.test.tsx:1584:        bren(i, i === 4 ? { tradePnl: null, underlyingMark: null, resultAtStop: withStop ? stopAt(4) : null, firstCrossing: [{ line: 'Stop', label: 'Stop breached', shortLabel: 'Stop breached' }], keyEntries: [{ kind: 'FirstCrossing', label: 'Stop breached' }] } : {}),
src/ui/cockpit/rail/identity.props.test.tsx:17:const TUESDAY = { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '2.50', underlyingMark: '50.00' };
src/ui/cockpit/replay/plot.props.test.ts:37:      underlyingMark: 101.8,
src/ui/cockpit/replay/plot.props.test.ts:95:    expect(two).toMatchObject({ slot: 1, underlyingMark: 100.2, tradePnl: null, banked: -495, bankedLabel: 'Realized −$495', resultAtStop: null, resultAtTarget: null });
src/ui/cockpit/rail/needs-you.props.test.tsx:21:const TUESDAY: OptionFrames = { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '1.80', underlyingMark: '44.00' };
src/ui/cockpit/rail/needs-you.props.test.tsx:22:const WEDNESDAY: OptionFrames = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' };
src/ui/cockpit/rail/needs-you.props.test.tsx:146:    const friday: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/cockpit/replay/replay.types.ts:63:  readonly underlyingMark: number | null;
src/ui/cockpit/drawers/today.props.ts:104:  const mark = instrument.kind === 'Option' || !optionTrade ? view.current.mark : view.current.underlyingMark;
src/ui/cockpit/drawers/today.props.ts:236:  const { mark, underlyingMark, evaluation, provisional } = view.current;
src/ui/cockpit/drawers/today.props.ts:257:  const underlyingNow = nowOf(underlying, underlyingMark);
src/ui/cockpit/drawers/today.props.ts:288:  const { markResolution, underlyingMarkResolution, evaluation } = view.current;
src/ui/cockpit/drawers/today.props.ts:294:    ...(underlyingMarkResolution?.kind === 'AcknowledgedUnavailable' ? [acknowledgmentOf({ kind: 'Stock', symbol: view.plan.underlying })] : []),
src/ui/cockpit/replay/frame.test.tsx:20:  return { slot, dateLabel: DAYS[slot] ?? `Day ${slot}`, underlyingMark: 100 + slot, tradePnl: slot * 10, banked: 0, resultAtStop: null, resultAtTarget: null, worstCase: null, maxReward: null, markers: [] };
src/ui/cockpit/replay/frame.test.tsx:47:      <button key={s.slot} type="button" data-testid="point" data-mark={s.underlyingMark ?? ''} onMouseEnter={() => onHoverSession?.(i)} onFocus={() => onHoverSession?.(i)} onMouseLeave={() => onHoverSession?.(null)} onBlur={() => onHoverSession?.(null)} onClick={() => onSelectSession?.(i)}>
src/ui/cockpit/replay/price-strip.test.tsx:17:    underlyingMark: mark,
src/ui/cockpit/drawers/position.props.test.tsx:19:const WEDNESDAY: OptionFrames = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '2.90', underlyingMark: '57.40' };
src/ui/cockpit/drawers/position.props.test.tsx:22:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/cockpit/drawers/today.props.test.ts:49:  ...optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '3.20', underlyingMark: '43.00' }),
src/ui/cockpit/drawers/today.props.test.ts:147:    const current = { ...view.current, underlyingMark: undefined };
src/ui/cockpit/drawers/today.props.test.ts:148:    delete current.underlyingMark;
src/ui/cockpit/drawers/today.props.test.ts:159:    drawer({ ...optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '1.25', underlyingMark: '43.00' }), openAverage: rational('1.25') });
src/ui/cockpit/drawers/today.props.test.ts:174:  const openAt = (tradingDate: string, closeInstant: string, contractMark?: string, underlyingMark?: string): OpenTradeDetail =>
src/ui/cockpit/drawers/today.props.test.ts:175:    optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { tradingDate, closeInstant, ...(contractMark && { contractMark }), ...(underlyingMark && { underlyingMark }) });
src/ui/cockpit/drawers/today.props.test.ts:302:      drawer(fridayView({ underlyingMarkResolution: acknowledged }), replayOfOc([sessionOf('2026-10-15', '51.80', '2.90')]));
src/ui/cockpit/drawers/today.props.test.ts:308:      drawer(fridayView({ markResolution: acknowledged, underlyingMarkResolution: acknowledged }));
src/ui/cockpit/drawers/today.props.test.ts:350:    const base = optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' });
src/ui/cockpit/drawers/today.props.test.ts:457:  const FRIDAY = { tradingDate: '2026-10-16', closeInstant: '2026-10-16T20:00:00Z', contractMark: '3.50', underlyingMark: '53.00' };
src/ui/cockpit/replay/price-strip.tsx:22:  const marks = sessions.flatMap((s) => (s.underlyingMark === null ? [] : [s.underlyingMark, ...(s.bar ? [s.bar.high, s.bar.low] : [])]));
src/ui/cockpit/replay/price-strip.tsx:28:  const asCandle = (s: PlotSession) => candles && s.bar !== undefined && s.underlyingMark !== null;
src/ui/cockpit/replay/price-strip.tsx:30:    s.underlyingMark === null || (asCandle(s) && s !== current) ? [] : [{ x: time.x(s.slot), y: value.y(s.underlyingMark), current: s === current }],
src/ui/cockpit/replay/price-strip.tsx:36:    if (s.underlyingMark === null) {
src/ui/cockpit/replay/price-strip.tsx:40:    d += `${open ? 'L' : 'M'}${f1(time.x(s.slot))} ${f1(value.y(s.underlyingMark))}`;
src/ui/cockpit/replay/price-strip.tsx:49:    current && current.underlyingMark !== null && current.underlyingLabel
src/ui/cockpit/replay/price-strip.tsx:53:            { x: time.x(current.slot), y: value.y(current.underlyingMark) - 9, anchor: 'middle' },
src/ui/cockpit/replay/price-strip.tsx:54:            { x: time.x(current.slot), y: value.y(current.underlyingMark) + 17, anchor: 'middle' },
src/ui/cockpit/replay/price-strip.tsx:55:            { x: time.x(current.slot) + 9, y: value.y(current.underlyingMark) + 3.5, anchor: 'start' },
src/ui/cockpit/replay/price-strip.tsx:56:            { x: time.x(current.slot) - 9, y: value.y(current.underlyingMark) + 3.5, anchor: 'end' },
src/ui/cockpit/replay/price-strip.tsx:91:        .filter((s) => s.underlyingMark === null)
src/ui/cockpit/drawers/payoff.test.tsx:73:    render(<PayoffDrawer view={optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { ...THURSDAY, underlyingMark: undefined })} />);
src/ui/cockpit/drawers/payoff.test.tsx:78:    render(<PayoffDrawer view={optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-23', closeInstant: '2026-11-23T21:00:00Z', underlyingMark: '46.00' })} />);
src/ui/cockpit/drawers/payoff.test.tsx:83:    const base = optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { ...THURSDAY, underlyingMark: undefined });
src/ui/cockpit/drawers/plan-risk.test.tsx:113:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/drawers/plan-risk.test.tsx:259:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/drawers/plan-risk.test.tsx:274:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/drawers/plan-risk.test.tsx:324:    const due = optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' }).settlement;
src/ui/screens/NowBox.test.tsx:380:    const detail = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' });
src/ui/screens/NowBox.test.tsx:424:    const detail = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '1.00', underlyingMark: '40.00' });
src/ui/screens/TradeDetail.test.tsx:518:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/screens/trade-detail/Placed.test.tsx:143:    await planAt(optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' }));
src/ui/screens/trade-detail/Placed.test.tsx:154:    renderView(optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' }));
src/ui/screens/trade-detail/Payoff.test.tsx:105:    renderView(optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { ...THURSDAY, underlyingMark: undefined }));
src/ui/screens/trade-detail/Payoff.test.tsx:112:    renderView(optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-23', closeInstant: '2026-11-23T21:00:00Z', underlyingMark: '46.00' }));
src/ui/screens/trade-detail/test-support.ts:90:export const THURSDAY: OptionFrames = { tradingDate: '2026-11-19', closeInstant: '2026-11-19T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/coordinators/trade-views/option-views.test.ts:188:    expect(detail.current.underlyingMark).toEqual(expect.objectContaining({ source: 'Manual', price: '46' }));
src/coordinators/trade-views/option-views.test.ts:198:    expect(detail.current.underlyingMarkResolution).toEqual(expect.objectContaining({ kind: 'AcknowledgedUnavailable' }));
src/ui/screens/trade-detail/Cockpit.test.tsx:27:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/screens/trade-detail/SettlementDue.test.tsx:11:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/screens/trade-detail/SettlementDue.test.tsx:49:    const detail = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-12-18', closeInstant: '2026-12-18T21:00:00Z', contractMark: '0.10', underlyingMark: '43.20' });
src/coordinators/settlement.ts:24:export function standingOf(state: DerivedTradeState, contract: OptionInstrument, underlyingMark: string | undefined): CalculationResult<ExpirationStandingFigures> {
src/coordinators/settlement.ts:25:  return expirationStanding({ contract, exposure: { lots: openOptionLots(state), realizedToDate: state.realizedToDate }, oneR: state.baseline.oneR, partClosedBefore: partClosedBefore(state, contract), ...(underlyingMark !== undefined && { underlyingMark }) });
src/ui/cockpit/replay/plot.props.ts:94:    underlyingMark: price === undefined ? null : Number(price),
src/coordinators/daily-review/daily-review.ts:173:  const underlyingMark = replay?.sessions.find(({ date }) => date === finishSession)?.marks.find(({ instrument }) => instrument.kind === 'Stock' && instrument.symbol === dueContract.symbol)?.resolution;
src/coordinators/daily-review/daily-review.ts:174:  return standingOf(valuation.state, dueContract, underlyingMark?.kind === 'Available' ? underlyingMark.mark.price : undefined);
src/coordinators/trade-views/trade-views.ts:282:  readonly underlyingMark?: MarkProvenance;
src/coordinators/trade-views/trade-views.ts:284:  readonly underlyingMarkResolution?: MarkResolution;
src/coordinators/trade-views/trade-views.ts:920:          ...optional('underlyingMark', markProvenance(underlyingFrame)),
src/coordinators/trade-views/trade-views.ts:921:          ...optional('underlyingMarkResolution', underlyingFrame && 'resolution' in underlyingFrame ? underlyingFrame.resolution : undefined),
src/coordinators/valuation/option-attention.test.ts:53:async function longCall(callMark: string, underlyingMark: string) {
src/coordinators/valuation/option-attention.test.ts:59:  await stack.saveMark('XYZ', underlyingMark, TUESDAY);
tests/fixtures/backup-v8/expected-views.json:7136:        "underlyingMarkResolution": {
tests/fixtures/backup-v8/expected-views.json:10251:        "underlyingMark": {
tests/fixtures/backup-v8/expected-views.json:10258:        "underlyingMarkResolution": {
tests/fixtures/backup-v7/expected-views.json:8976:        "underlyingMark": {
tests/fixtures/workspace-v7/expected-views.json:8914:        "underlyingMark": {
tests/fixtures/workspace-v8/expected-views.json:7136:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8/expected-views.json:10251:        "underlyingMark": {
tests/fixtures/workspace-v8/expected-views.json:10258:        "underlyingMarkResolution": {
tests/fixtures/backup-v8-provider/expected-views.json:6343:        "underlyingMark": {
tests/fixtures/backup-v8-provider/expected-views.json:6352:        "underlyingMarkResolution": {
tests/fixtures/backup-v8-provider/expected-views.json:9123:        "underlyingMark": {
tests/fixtures/backup-v8-provider/expected-views.json:9130:        "underlyingMarkResolution": {
tests/fixtures/workspace-v7-seed6/expected-views.json:7218:        "underlyingMark": {
tests/fixtures/workspace-v7-seed6/expected-views.json:7225:        "underlyingMarkResolution": {
tests/fixtures/workspace-v7-seed6/expected-views.json:9921:        "underlyingMark": {
tests/fixtures/workspace-v7-seed6/expected-views.json:9928:        "underlyingMarkResolution": {
tests/fixtures/backup-v7-seed6/expected-views.json:7218:        "underlyingMark": {
tests/fixtures/backup-v7-seed6/expected-views.json:7225:        "underlyingMarkResolution": {
tests/fixtures/backup-v7-seed6/expected-views.json:9921:        "underlyingMark": {
tests/fixtures/backup-v7-seed6/expected-views.json:9928:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8-provider/expected-views.json:6343:        "underlyingMark": {
tests/fixtures/workspace-v8-provider/expected-views.json:6352:        "underlyingMarkResolution": {
tests/fixtures/workspace-v8-provider/expected-views.json:9123:        "underlyingMark": {
tests/fixtures/workspace-v8-provider/expected-views.json:9130:        "underlyingMarkResolution": {
src/domain/trade-analysis/expiration-standing.test.ts:23:const corv = (underlyingMark?: string) => ({
src/domain/trade-analysis/expiration-standing.test.ts:28:  ...(underlyingMark !== undefined && { underlyingMark }),
src/domain/trade-analysis/evaluate.ts:371:  const underlyingMark = !underlyingForeign && underlyingFrame && 'resolution' in underlyingFrame && underlyingFrame.resolution.kind === 'Available' ? underlyingFrame.resolution.mark : null;
src/domain/trade-analysis/evaluate.ts:385:    if (!underlyingMark) return underlyingUnavailable();
src/domain/trade-analysis/evaluate.ts:386:    return value(of(decimal(usableMark.price), decimal(underlyingMark.price), underlyingMark));
src/domain/trade-analysis/evaluate.ts:433:    const underlyingOnly = contractMarkAbsent && underlyingMark ? optionTriggerOf(role, decimal(basis.condition.price), decimal(underlyingMark.price)) : undefined;
src/domain/trade-analysis/evaluate.ts:439:      ...(underlyingOnly && underlyingMark && {
src/domain/trade-analysis/evaluate.ts:443:          evidence: { instrument: underlyingInstrument, date: underlyingDate, mark: underlyingMark },
src/domain/trade-analysis/evaluate.ts:505:    if (!underlyingMark) return underlyingUnavailable();
src/domain/trade-analysis/evaluate.ts:506:    const underlyingPrice = decimal(underlyingMark.price);
src/domain/trade-analysis/expiration-standing.ts:15:  readonly underlyingMark?: string;
src/domain/trade-analysis/expiration-standing.ts:41:  if (input.underlyingMark === undefined) {
src/domain/trade-analysis/expiration-standing.ts:44:  const mark = parseDecimal(input.underlyingMark);
tests/integration/d7/marks.test.ts:28:    expect(one.underlyingMark).toEqual(expect.objectContaining({ revisionId: stock.revision.revisionId, price: '0' }));
tests/integration/d7/missing-mark.test.ts:36:      expect(current.underlyingMark).toBeUndefined();
tests/support/option-detail-fixtures.ts:110:  readonly underlyingMark?: string;
tests/support/option-detail-fixtures.ts:128:    underlyingFrame: frameOf({ kind: 'Stock', symbol: record.plan.underlying }, frames, frames.underlyingMark),
tests/support/option-detail-fixtures.ts:164:      ...(frames.underlyingMark !== undefined && {
tests/support/option-detail-fixtures.ts:165:        underlyingMark: { source: 'Manual' as const, revisionId: `mark-${record.plan.underlying}`, revisionNumber: 1, price: frames.underlyingMark, savedAt: frames.closeInstant },
```

#### `revisionId: 'provisional'` (1 lines)

```
grep -rnF --exclude-dir=worktrees 'revisionId: 'provisional'' tools src e2e tests .claude
src/coordinators/valuation/value-trade.ts:96:    ...(frame.provisional && { resolution: { kind: 'Available' as const, mark: { revisionId: 'provisional', revisionNumber: 0, price: frame.provisional.price } } }),
```

#### `provisional.prices.find` (1 lines)

```
grep -rnF --exclude-dir=worktrees 'provisional.prices.find' tools src e2e tests .claude
src/ui/cockpit/drawers/today.props.ts:101:  const price = provisional.prices.find((p) => p.instrumentKey === key);
```

#### `sessionsLeft` (23 lines)

```
grep -rnF --exclude-dir=worktrees 'sessionsLeft' tools src e2e tests .claude
src/ui/screens/now-box.props.ts:118:  const sessions = expiration.sessionsLeft === undefined ? [] : [plural(expiration.sessionsLeft, 'session', 'sessions')];
src/ui/screens/DayCard.tsx:276:                {day.finished.due.expirations.map(({ expiration, sessionsLeft, contracts }) => (
src/ui/screens/DayCard.tsx:279:                    {sessionsLeft !== undefined && `: ${plural(sessionsLeft, 'session', 'sessions')} left`}.
src/ui/screens/DayCard.test.tsx:121:      due: { sales: ['t4'], expirations: [{ expiration: '2026-11-20', sessionsLeft: 4, contracts: [{ tradeId: 't2', instrument: { kind: 'Option' } as never }, { tradeId: 't3', instrument: { kind: 'Option' } as never }, { tradeId: 't4', instrument: { kind: 'Option' } as never }] }] },
src/coordinators/daily-review/types.ts:239:  // `sessionsLeft` counts the session dates after the Review Date through the expiration; absent where the calendar does not cover them.
src/coordinators/daily-review/types.ts:242:    readonly expirations: readonly { readonly expiration: string; readonly sessionsLeft?: number; readonly contracts: readonly { readonly tradeId: string; readonly instrument: OptionInstrument }[] }[];
src/coordinators/daily-review/types.ts:394:  readonly expiration?: { readonly date: string; readonly sessionsLeft?: number };
src/coordinators/daily-review/day.test.ts:331:    expect(ahead.map(({ expiration, sessionsLeft }) => ({ expiration, sessionsLeft }))).toEqual([
src/coordinators/daily-review/day.test.ts:332:      { expiration: '2026-10-16', sessionsLeft: 4 },
src/coordinators/daily-review/day.test.ts:333:      { expiration: '2026-10-23', sessionsLeft: 9 },
src/ui/screens/NowBox.test.tsx:291:    const open = render(<Box trade={trade({ underlying: 'DALE', expiration: { date: '2026-11-20', sessionsLeft: 4 }, evaluation: evaluation({ expirationValueAtUnderlyingClose: atClose }) })} />);
src/ui/screens/NowBox.test.tsx:295:    const last = render(<Box trade={trade({ underlying: 'DALE', expiration: { date: '2026-11-20', sessionsLeft: 1 }, evaluation: evaluation({ expirationValueAtUnderlyingClose: atClose }) })} />);
src/ui/screens/NowBox.test.tsx:305:    const waiting = render(<Box trade={trade({ underlying: 'DALE', expiration: { date: '2026-11-20', sessionsLeft: 4 }, evaluation: evaluation({ expirationValueAtUnderlyingClose: gone }) })} />);
src/coordinators/daily-review/daily-review.ts:198:      return { expiration, ...(sessions.kind === 'Sessions' && { sessionsLeft: sessions.dates.length }), contracts };
src/coordinators/daily-review/daily-review.ts:1031:          ...(contract?.kind === 'Option' && { expiration: { date: contract.expiration, ...(sessions?.kind === 'Sessions' && { sessionsLeft: sessions.dates.length }) } }),
src/coordinators/daily-review/settlement.test.ts:352:    expect(option.expiration).toEqual({ date: '2026-12-18', sessionsLeft: 19 });
tests/integration/d95/day.test.ts:68:    expect(day?.finished?.due.expirations).toEqual([{ expiration: '2026-10-16', sessionsLeft: 4, contracts: [{ tradeId: later, instrument: call }] }]);
tests/fixtures/workspace-v8/expected-views.json:35278:        "sessionsLeft": 19
tests/fixtures/backup-v8-provider/expected-views.json:42118:        "sessionsLeft": 19
tests/fixtures/backup-v7-seed6/expected-views.json:44941:        "sessionsLeft": 19
tests/fixtures/backup-v8/expected-views.json:35306:        "sessionsLeft": 19
tests/fixtures/workspace-v8-provider/expected-views.json:42118:        "sessionsLeft": 19
tests/fixtures/workspace-v7-seed6/expected-views.json:44909:        "sessionsLeft": 19
```

#### `LotMatchesTable` (7 lines)

```
grep -rnF --exclude-dir=worktrees 'LotMatchesTable' tools src e2e tests .claude
src/ui/screens/LotMatchesTable.tsx:16:export function LotMatchesTable({
src/ui/cockpit/drawers/position.props.ts:7:import { LotMatchesTable } from '../../screens/LotMatchesTable.tsx';
src/ui/cockpit/drawers/position.props.ts:58:        table: createElement(LotMatchesTable, {
src/ui/screens/ExpirationReceipt.tsx:10:import { LotMatchesTable } from './LotMatchesTable.tsx';
src/ui/screens/ExpirationReceipt.tsx:57:          <LotMatchesTable
src/ui/screens/ExitReceipt.tsx:12:import { LotMatchesTable } from './LotMatchesTable.tsx';
src/ui/screens/ExitReceipt.tsx:97:          <LotMatchesTable
```

#### `pricesAt (-w)` (19 lines)

```
grep -rnFw --exclude-dir=worktrees 'pricesAt' tools src e2e tests .claude
src/ui/useLatestPrices.ts:34:export const pricesAtLine = (pricesAt: string, timeZone: string | undefined): string => `Prices ${provisionalAt(pricesAt, timeZone)}`;
src/ui/cockpit/rail/conditions.props.test.ts:254:    const provisional = { markValued: [], prices: [], pricesAt: '2026-10-13T14:00:00Z', meter: reading({ now: value({ pnl: whole(-251n), zone: 'PastStop' as const, pastBy: { dollars: whole(50n), r: Rational.of(1n, 4n), crossed: true } }) }) };
src/ui/screens/TradeDetailLatestPrices.test.tsx:94:    current: { ...view.current, ...(expectedMarkDate && { expectedMarkDate }), provisional: { markValued, prices: markValued.length > 0 ? [] : [{ instrumentKey: 'XYZ', price: '57.80', observedAt: PRICES_AT }], pricesAt: PRICES_AT } },
src/ui/screens/TradeListLatestPrices.test.tsx:98:const provisionalRow = <T extends { readonly underlying: string; readonly current: object }>(item: T, pricesAt: string, pnl: bigint, markValued: readonly string[] = []) => ({
src/ui/screens/TradeListLatestPrices.test.tsx:104:    provisional: { markValued, prices: [{ instrumentKey: item.underlying, price: '52', observedAt: pricesAt }], pricesAt },
src/ui/cockpit/rail/needs-you.props.test.tsx:79:    const provisional: OpenTradeDetail = { ...view, current: { ...view.current, provisional: { markValued: [], prices, pricesAt: '2026-10-14T13:59:00Z' } } };
src/ui/cockpit/rail/needs-you.props.test.tsx:126:        provisional: { markValued: [], prices, pricesAt: '2026-10-14T13:59:00Z' },
src/coordinators/trade-views/trade-views.ts:111:  readonly pricesAt: string;
src/coordinators/trade-views/trade-views.ts:604:const provisionalFiguresOf = ({ markValued, prices, pricesAt }: ProvisionalValuation): ProvisionalFigures => ({ markValued, prices, pricesAt });
src/ui/screens/TradeList.tsx:242:  const pricesAt = items.flatMap((item) => ('current' in item && item.current.provisional ? [item.current.provisional.pricesAt] : [])).sort().at(-1);
src/ui/screens/TradeList.tsx:258:      {pricesAt && <p className="provisional-line">{pricesAtLine(pricesAt, timeZone)}</p>}
src/ui/screens/TradeDetail.tsx:238:            {provisionalOf(state.view) && <p className="provisional-line">{pricesAtLine(provisionalOf(state.view)!.pricesAt, timeZone)}</p>}
tests/integration/d11/provisional.test.ts:108:    expect(stock.current.provisional).toEqual({ pricesAt: STOCK_PRICED_AT, markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47', observedAt: STOCK_PRICED_AT }] });
tests/integration/d11/provisional.test.ts:111:    expect(call.current.provisional?.pricesAt).toBe(STOCK_PRICED_AT);
src/coordinators/trade-views/provisional.test.ts:185:      pricesAt: '2026-10-13T15:20:00Z',
src/coordinators/trade-views/provisional.test.ts:259:    expect(detail.current.provisional).toEqual(containing({ pricesAt: '2026-10-13T15:40:00Z', markValued: [], prices: [{ instrumentKey: 'XYZ', price: '47.00', observedAt: '2026-10-13T15:40:00Z' }] }));
src/coordinators/valuation/value-trade.ts:27:  readonly pricesAt: string;
src/coordinators/valuation/value-trade.ts:100:  const pricesAt = prices.map((p) => p.observedAt).reduce((oldest, at) => (Temporal.Instant.compare(at, oldest) < 0 ? at : oldest));
src/coordinators/valuation/value-trade.ts:101:  return { evaluation, markValued: frames.filter((f) => !f.provisional).map((f) => f.instrumentKey), prices, pricesAt };
```

#### `isOption (-w)` (14 lines)

```
grep -rnFw --exclude-dir=worktrees 'isOption' tools src e2e tests .claude
src/ui/cockpit/rail/conditions.props.ts:21:const isOption = (plan: Plan): boolean => plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/rail/conditions.props.ts:36:  const subject = isOption(plan) && condition.kind === 'StructureValue' ? 'Option' : plan.underlying;
src/ui/cockpit/rail/conditions.props.ts:45:  const price = isOption(plan) && condition.kind === 'UnderlyingPrice' ? underlyingPrice : money;
src/ui/cockpit/rail/conditions.props.ts:57:  return distance && `${distance} · ${shortDate(dated.tradingDate)} ${isOption(plan) ? 'Marks' : 'Mark'}`;
src/ui/screens/PlanForm.tsx:80:function conditions(underlying: string, optionPrice: string, isOption: boolean) {
src/ui/screens/PlanForm.tsx:81:  const filled = (text: string) => !isOption || text.trim() !== '';
src/ui/screens/PlanForm.tsx:84:    ...(isOption && filled(optionPrice) ? [{ kind: 'StructureValue' as const, price: optionPrice.trim() }] : []),
src/app/bench-generator.ts:90:const isOption = (index: number) => index % 10 < 3;
src/app/bench-generator.ts:104:  return STOCK_INSTRUMENTS[(isOption(index) ? optionIndex : index - closed - optionIndex) % STOCK_INSTRUMENTS.length]!;
src/app/bench-generator.ts:212:    if (isOption(index)) {
src/app/bench-generator.ts:379:  return isOption(index) ? 20 * (1 + (index % 2)) : 10 * (5 + (index % 15));
src/domain/mark-slip/mark-slip.ts:56:  const isOption = input.instrument.kind === 'Option'
src/domain/mark-slip/mark-slip.ts:57:  if (entry.value.numerator === 0n && !isOption) return { kind: 'ZeroSharePrice' }
src/domain/mark-slip/mark-slip.ts:61:  const band = isOption ? limits.option : limits.stock
```

#### `optionTrade (-w)` (78 lines)

```
grep -rnFw --exclude-dir=worktrees 'optionTrade' tools src e2e tests .claude
tools/fixtures-freeze.ts:414:async function optionTrade(options: {
tools/fixtures-freeze.ts:483:await optionTrade({
tools/fixtures-freeze.ts:500:await optionTrade({
tools/fixtures-freeze.ts:515:await optionTrade({
tools/fixtures-freeze.ts:531:await optionTrade({
tools/fixtures-freeze.ts:548:await optionTrade({
src/ui/cockpit/drawers/journal.props.ts:143:  const optionTrade = replay.sessions.some((session) => session.marks.some((mark) => mark.instrument.kind === 'Option'));
src/ui/cockpit/drawers/journal.props.ts:144:  const priceOf = (instrument: Instrument, price: string): string => (instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice(price) : decimalMoney(price));
src/ui/cockpit/drawers/plan-risk.props.ts:130:  const optionTrade = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/drawers/plan-risk.props.ts:136:      { label: 'New lots', value: optionTrade ? contractCount(quantity(abs(atEntry.quantity))) : `${quantity(atEntry.quantity)} shares`, plain: true },
src/ui/screens/MarksGrid.tsx:161:    const optionTrade = model.instruments.some((i) => i.instrument.kind === 'Option');
src/ui/screens/MarksGrid.tsx:162:    return { kind: 'text' as const, text: instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice(price) : decimalMoney(price), label, id, corrected: state.resolution.mark.correctionReason !== undefined, title };
src/ui/cockpit/drawers/price-history.props.ts:31:function markCell(session: Session, instrument: Instrument, optionTrade: boolean, timeZone: string): Cell {
src/ui/cockpit/drawers/price-history.props.ts:42:  const format = instrument.kind === 'Stock' && optionTrade ? decimalUnderlyingPrice : decimalMoney;
src/ui/cockpit/drawers/price-history.props.ts:74:  const optionTrade = replay.instruments.some((i) => i.kind === 'Option');
src/ui/cockpit/drawers/price-history.props.ts:79:      return { session: session.date, weekday, date: date.join(' '), cells: [...replay.instruments.map((i) => markCell(session, i, optionTrade, timeZone)), pnlCell(session)] };
src/ui/cockpit/drawers/today.props.ts:61:const priceTextOf = (optionTrade: boolean) => (instrument: Instrument, text: string): string =>
src/ui/cockpit/drawers/today.props.ts:62:  instrument.kind === 'Option' || !optionTrade ? decimalMoney(text) : decimalUnderlyingPrice(text);
src/ui/cockpit/drawers/today.props.ts:67:function marksOf({ replay, timeZone }: TodayInput, view: OpenTradeDetail, optionTrade: boolean): TodayDrawerProps['marks'] {
src/ui/cockpit/drawers/today.props.ts:73:  const cell = markCellOf(optionTrade);
src/ui/cockpit/drawers/today.props.ts:76:  const todayCell = (instrument: Instrument): string => (provisional && provisionalCellOf(view, provisional, instrument, optionTrade, timeZone)) || cell(instrument, today);
src/ui/cockpit/drawers/today.props.ts:78:    const format = signed(instrument.kind === 'Option' || !optionTrade ? money : underlyingPrice);
src/ui/cockpit/drawers/today.props.ts:98:function provisionalCellOf(view: OpenTradeDetail, provisional: NonNullable<OpenTradeDetail['current']['provisional']>, instrument: Instrument, optionTrade: boolean, timeZone: string): string | undefined {
src/ui/cockpit/drawers/today.props.ts:100:  const format = priceTextOf(optionTrade);
src/ui/cockpit/drawers/today.props.ts:104:  const mark = instrument.kind === 'Option' || !optionTrade ? view.current.mark : view.current.underlyingMark;
src/ui/cockpit/drawers/today.props.ts:113:const markCellOf = (optionTrade: boolean) => (instrument: Instrument, session: Session | undefined): string => {
src/ui/cockpit/drawers/today.props.ts:115:  return mark?.resolution.kind === 'Available' ? priceTextOf(optionTrade)(instrument, mark.resolution.mark.price) : '—';
src/ui/cockpit/drawers/today.props.ts:151:function closedMarksOf({ replay }: TodayInput, view: ClosedTradeDetail, optionTrade: boolean): TodayDrawerProps['marks'] {
src/ui/cockpit/drawers/today.props.ts:157:  const cell = markCellOf(optionTrade);
src/ui/cockpit/drawers/today.props.ts:160:    return final ? priceTextOf(optionTrade)(instrument, final.price) : '—';
src/ui/cockpit/drawers/today.props.ts:171:      const underlying = optionTrade && instrument.kind === 'Stock';
src/ui/cockpit/drawers/today.props.ts:219:function tracksOf({ replay, timeZone }: TodayInput, view: OpenTradeDetail, optionTrade: boolean): readonly PriceTrackProps[] {
src/ui/cockpit/drawers/today.props.ts:251:  if (!optionTrade) {
src/ui/cockpit/drawers/today.props.ts:307:  const optionTrade = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/drawers/today.props.ts:309:    const closedMarks = closedMarksOf(input, view, optionTrade);
src/ui/cockpit/drawers/today.props.ts:318:  const marks = marksOf(input, view, optionTrade);
src/ui/cockpit/drawers/today.props.ts:325:    tracksHeading: optionTrade ? 'Where the prices sit' : 'Where the price sits',
src/ui/cockpit/drawers/today.props.ts:326:    tracks: tracksOf(input, view, optionTrade),
src/ui/screens/PositionChangeFormOptions.test.tsx:8:import { closedLongPutTrade, OC_CONTRACT, optionTrade, OS_CONTRACT } from '../../../tests/support/option-trade-fixtures.ts';
src/ui/screens/PositionChangeFormOptions.test.tsx:69:    const { record, derivation } = optionTrade('O-S');
src/ui/screens/PositionChangeFormOptions.test.tsx:80:    const { record, derivation } = optionTrade('O-C');
src/ui/screens/PositionChangeFormOptions.test.tsx:118:    const { record, derivation } = optionTrade('O-C');
src/ui/screens/PositionChangeFormOptions.test.tsx:133:    const { record, derivation } = optionTrade('O-S');
src/ui/screens/PositionChangeFormOptions.test.tsx:149:    const { record, derivation } = optionTrade('O-S');
src/coordinators/daily-review/day.test.ts:23:const dueContract = (stack: ReviewStack) => optionTrade(stack, 'XYZ', '2026-10-09');
src/coordinators/daily-review/day.test.ts:25:async function optionTrade(stack: ReviewStack, symbol: string, expiration: string, seed = true): Promise<string> {
src/coordinators/daily-review/day.test.ts:125:    const contract = await optionTrade(stack, 'UVW', '2026-10-16');
src/coordinators/daily-review/day.test.ts:314:      await optionTrade(stack, 'UVW', '2026-10-16'),
src/coordinators/daily-review/day.test.ts:315:      await optionTrade(stack, 'XYZ', '2026-10-16', false),
src/coordinators/daily-review/day.test.ts:316:      await optionTrade(stack, 'RST', '2026-10-23', false),
src/coordinators/daily-review/day.test.ts:360:    const today = await optionTrade(stack, 'UVW', REVIEW_DATE);
src/coordinators/daily-review/day.test.ts:361:    const later = await optionTrade(stack, 'XYZ', '2026-10-16', false);
src/coordinators/daily-review/day.test.ts:362:    const past = await optionTrade(stack, 'RST', '2026-10-09', false);
src/ui/screens/ReviewOwed.test.tsx:7:import { OC_PC1, optionTrade } from '../../../tests/support/option-trade-fixtures.ts';
src/ui/screens/ReviewOwed.test.tsx:562:      legs: optionTrade('O-C').record.plan.legs.map(({ factId, side }) => ({ factId, side })),
src/coordinators/settlement.test.ts:2:import { optionTrade, OC_CONTRACT, OS_CONTRACT } from '../../tests/support/option-trade-fixtures.ts';
src/coordinators/settlement.test.ts:6:  const standing = standingOf(optionTrade(which).derivation, contract, '40.00');
src/coordinators/trade-workflows/record-position-change-options.test.ts:52:async function optionTrade(kind: 'CashSecuredPut' | 'LongCall', now: string): Promise<Ref> {
src/coordinators/trade-workflows/record-position-change-options.test.ts:156:    const ref = await optionTrade('CashSecuredPut', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:181:    const ref = await optionTrade('CashSecuredPut', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:198:    const ref = await optionTrade('LongCall', MONDAY_NEXT_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:224:      const ref = await optionTrade('LongCall', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:284:    const ref = await optionTrade('CashSecuredPut', FRIDAY_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:299:    const ref = await optionTrade('CashSecuredPut', MONDAY_NEXT_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:315:    const ref = await optionTrade('CashSecuredPut', MONDAY_NEXT_17);
src/coordinators/trade-workflows/record-position-change-options.test.ts:330:    const thursday = await optionTrade('CashSecuredPut', '2026-11-19T22:00:00Z');
src/modules/trade-record/option-section.test.ts:45:function optionTrade(tradeId: string, { strategyId, leg, exerciseIntent, changes = [], closeReason }: Options): TradeDocument {
src/modules/trade-record/option-section.test.ts:106:      optionTrade('ok-call', { strategyId: 'strategy-long-call', leg: longCallLeg(), exerciseIntent: 'NotAuthorized', changes: [{ execution: buy(XYZ_CALL, 'ok-call') }, { expiration: expire(XYZ_CALL) }] }),
src/modules/trade-record/option-section.test.ts:107:      optionTrade('ok-csp', { strategyId: 'strategy-cash-secured-put', leg: cashSecuredPutLeg, changes: [{ execution: sellToOpen('ok-csp') }, { expiration: expire(MNO_PUT) }] }),
src/modules/trade-record/option-section.test.ts:108:      optionTrade('csp-intent', { strategyId: 'strategy-cash-secured-put', leg: cashSecuredPutLeg, exerciseIntent: 'Authorized' }),
src/modules/trade-record/option-section.test.ts:109:      optionTrade('expired-with-reason', {
src/modules/trade-record/option-section.test.ts:116:      optionTrade('priced', {
src/modules/trade-record/option-section.test.ts:122:      optionTrade('fractional', { strategyId: 'strategy-long-call', leg: longCallLeg(), exerciseIntent: 'Authorized', changes: [{ execution: buy(XYZ_CALL, 'fractional', '1.5') }] }),
src/modules/trade-record/option-section.test.ts:124:      optionTrade('call-no-intent', { strategyId: 'strategy-long-call', leg: longCallLeg() }),
src/modules/trade-record/option-section.test.ts:125:      optionTrade('stock-intent', {
src/modules/trade-record/option-section.test.ts:130:      optionTrade('wrong-roles', { strategyId: 'strategy-long-call', leg: longCallLeg(XYZ_PUT), exerciseIntent: 'Authorized' }),
src/modules/trade-record/option-section.test.ts:132:      optionTrade('unknown-strategy', { strategyId: 'strategy-gone', leg: longCallLeg() }),
tests/support/option-trade-fixtures.ts:8:export function optionTrade(which: 'O-C' | 'O-S') {
```

#### `meterOf (-w)` (71 lines)

```
grep -rnFw --exclude-dir=worktrees 'meterOf' tools src e2e tests .claude
src/ui/screens/ReviewCards.test.tsx:56:const meterOf = (now: MeterReading['now'], stop: bigint, target: bigint): MeterReading => ({ stop: value(stop), target: value(target), banked: value(0n), now });
src/ui/screens/ReviewCards.test.tsx:59:  meter: meterOf({ kind: 'Value', value: { pnl: rational(-200n), zone: 'PastStop', pastBy: { dollars: rational(50n) } as never } }, -150n, 300n),
src/ui/screens/ReviewCards.test.tsx:65:  meter: meterOf({ kind: 'Unavailable', reason: 'MarkMissing', instrument: { kind: 'Stock', symbol: 'DEF' }, date: '2026-10-12' }, -200n, 400n),
src/ui/screens/ReviewCards.test.tsx:79:  meter: meterOf({ kind: 'Value', value: { pnl: rational(180n), zone: 'Between', share: { fraction: rational(2n, 5n), percent: rational(40n), toward: 'Target' } } }, -450n, 450n),
src/coordinators/daily-review/meter.test.ts:75:    const meterOf = (trades: ReturnType<typeof walk>, tradeId: string) => trades.find((t) => t.tradeId === tradeId)!.meter!;
src/coordinators/daily-review/meter.test.ts:77:    expect(meterOf(walk(opened), f).now).toMatchObject({ kind: 'Unavailable', reason: 'MarkMissing' });
src/coordinators/daily-review/meter.test.ts:84:    expect(meterOf(trades, a).now.kind).toBe('Value');
src/coordinators/daily-review/meter.test.ts:85:    expect(meterOf(trades, a).previous?.tradingDate).toBe(FRIDAY_DATE);
src/coordinators/daily-review/meter.test.ts:86:    expect(meterOf(trades, f).now).toMatchObject({ kind: 'Value', value: { pnl: Rational.of(99n) } });
src/coordinators/trade-views/trade-views.ts:464:async function meterOf(session: MarketDataReadSession, analysis: TradeAnalysisRecord, whole: DerivedTradeState, replay: TradeReplayView): Promise<MeterReading | undefined> {
src/coordinators/trade-views/trade-views.ts:965:        const meter = await meterOf(session, analysis, whole, view);
e2e/d7p/layout.spec.ts:4:  openDrawer, openExitForm, openReview, openTradeFromOpenList, LAUNCH, reachCard, recordEntry, fillRows, sell, setClock, setWidth, meterOf, collapseOpenCard, test, tradeCard, TUESDAY_NOON, WIDTHS, writeSellQuantities,
e2e/d7p/layout.spec.ts:161:        const meter = meterOf(page, symbol);
e2e/d5r/marks.spec.ts:2:  expectMark, expectMarksSaved, marksStepOf, markEditorOf, markInputOf, actionFormOf, cardHeader, createCardFixture, enterMark, expect, FRIDAY, MONDAY, MONDAY_1700, observationsOf, onboardedAt, openReview, probe, remainsOf, meterOf, collapseOpenCard, test, THURSDAY, workspaceOf, saveMarksButton, openCardFixture,
e2e/d5r/marks.spec.ts:13:    await expect(meterOf(page, tA)).toHaveAccessibleName('Mark missing: XYZ, Mon Oct 12 Stop −$270.00, Target +$580.00.');
e2e/d5r/marks.spec.ts:21:    await expect(meterOf(page, tA)).toHaveAccessibleName(/^P&L \+\$180\.00, 31% of the way to the Target\. Stop −\$270\.00, Target \+\$580\.00\.$/);
e2e/d5r/responsive-a11y.spec.ts:2:  panelOf, markEditorOf, markInputOf, expectMarkUnsaved, actionFormOf, cardHeader, cardItem, completion, createRoutineTrades, createTrades, enterMark, expect, expectAccessible, FRIDAY, MONDAY, MONDAY_1700, onboardedAt, openReview, panelHeader, LAUNCH, remainsOf, meterOf, nowDrawingOf, collapseOpenCard, status, tabTo, test, tradeCard, saveMarksButton, expectMarksSaved, marksStepOf, openCardFixture, type TradeRef,
e2e/d5r/responsive-a11y.spec.ts:16:    await expect(meterOf(page, tA)).toHaveAttribute('role', 'img');
e2e/d5r/responsive-a11y.spec.ts:24:      const meter = (await meterOf(page, trade).boundingBox())!;
e2e/d5r/responsive-a11y.spec.ts:50:    for (const trade of [tB, tC, tE, tF]) await expect(meterOf(page, trade)).toHaveAttribute('role', 'img');
e2e/d5r/responsive-a11y.spec.ts:131:      const meter = (await meterOf(page, tA).boundingBox())!;
e2e/d9/meter-a11y.spec.ts:102:    const meterOf = (symbol: string): Locator => page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: new RegExp(symbol) }).getByRole('img');
e2e/d9/meter-a11y.spec.ts:105:      await expect(meterOf(symbol).getByTestId('meter-pointer'), symbol).toHaveAttribute('data-shape', shape);
e2e/d9/meter-a11y.spec.ts:106:      await expect(meterOf(symbol).getByTestId('meter-past'), symbol).toHaveCount(1);
e2e/d9/meter-a11y.spec.ts:107:      await expect(meterOf(symbol), symbol).toHaveAccessibleName(new RegExp(words));
e2e/d9/meter-a11y.spec.ts:109:    await expect(meterOf('AXIO').getByTestId('meter-pointer')).toHaveAttribute('data-shape', 'round');
e2e/d9/meter-a11y.spec.ts:110:    await expect(meterOf('AXIO').getByTestId('meter-past')).toHaveCount(0);
e2e/d9/meter-a11y.spec.ts:111:    await expect(meterOf('AXIO')).toHaveAccessibleName(/58% of the way to the Target/);
e2e/d9/meter-a11y.spec.ts:113:    await expect(meterOf('BREN').getByTestId('meter-banked')).toHaveAttribute('data-fill', 'solid');
e2e/d9/meter-a11y.spec.ts:114:    await expect(meterOf('BREN').getByTestId('meter-open')).toHaveAttribute('data-fill', 'outline');
e2e/d9/meter-a11y.spec.ts:115:    await expect(meterOf('DALE').getByTestId('meter-banked')).toHaveAttribute('data-tone', 'loss');
e2e/d9/meter-a11y.spec.ts:116:    await expect(meterOf('BREN').getByTestId('meter-banked')).toHaveAttribute('data-tone', 'profit');
e2e/d9/meter-a11y.spec.ts:117:    for (const symbol of ['BREN', 'CORV', 'DALE', 'AXIO']) await expect(meterOf(symbol), symbol).toHaveText('');
e2e/d9/meter-a11y.spec.ts:128:    const meterOf = (symbol: string): Locator => page.getByRole('table', { name: 'Open Trades' }).getByRole('row', { name: new RegExp(symbol) }).getByRole('img');
e2e/d9/meter-a11y.spec.ts:146:      expect((await style(meterOf(symbol).getByTestId('meter-pointer'), ['border-top-left-radius']))['border-top-left-radius'], `${symbol}: square pointer`).toBe('3px');
e2e/d9/meter-a11y.spec.ts:148:    expect((await style(meterOf('AXIO').getByTestId('meter-pointer'), ['border-top-left-radius']))['border-top-left-radius'], 'AXIO: round pointer').toBe('50%');
e2e/d9/meter-a11y.spec.ts:151:      expect((await style(meterOf(symbol).getByTestId('meter-past'), ['background-image']))['background-image'], `${symbol}: hatched past part`).toContain('repeating-linear-gradient');
e2e/d9/meter-a11y.spec.ts:154:    const open = await style(meterOf('BREN').getByTestId('meter-open'), ['box-shadow', 'background-image']);
e2e/d9/meter-a11y.spec.ts:155:    const banked = await style(meterOf('BREN').getByTestId('meter-banked'), ['box-shadow', 'background-color']);
e2e/d9/meter-a11y.spec.ts:159:    expect((await style(meterOf('BREN').getByTestId('meter-open'), ['background-color']))['background-color'], 'open fill is lighter than the banked fill').not.toBe(banked['background-color']);
e2e/d5r/sliders.spec.ts:3:  cardHeader, enterMark, expect, MONDAY, marksStepOf, openReview, LAUNCH, meterOf, collapseOpenCard, expectTrackDashed, test, openCardFixture, type CardTrade,
e2e/d5r/sliders.spec.ts:62:    await expectTrackDashed(meterOf(page, tA), true);
e2e/d5r/sliders.spec.ts:68:    const dot = (trade: CardTrade) => meterOf(page, trades[trade]).getByTestId('meter-pointer');
e2e/d5r/sliders.spec.ts:69:    const even = (trade: CardTrade) => meterOf(page, trades[trade]).getByTestId('meter-even');
e2e/d5r/sliders.spec.ts:72:    await expect(meterOf(page, tA)).toHaveAccessibleName('P&L +$180.00, 31% of the way to the Target. Stop −$270.00, Target +$580.00.');
e2e/d5r/sliders.spec.ts:78:    await expect(meterOf(page, tB)).toHaveAccessibleName('P&L −$251.00, past the Stop by $50.00. Stop −$201.00, Target +$599.00.');
e2e/d5r/sliders.spec.ts:81:    const track = (await meterOf(page, tB).getByTestId('meter-track').boundingBox())!;
e2e/d5r/sliders.spec.ts:86:    await expect(meterOf(page, tC)).toHaveAccessibleName('Mark missing: DEF, Mon Oct 12 Stop −$201.00, Target +$599.00.');
e2e/d5r/sliders.spec.ts:87:    await expect(meterOf(page, tC)).toHaveAttribute('data-state', 'empty');
e2e/d5r/sliders.spec.ts:89:    expect(await meterOf(page, tC).getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle)).toBe('dashed');
e2e/d5r/sliders.spec.ts:90:    expect(await meterOf(page, tA).getByTestId('meter-track').evaluate((el) => getComputedStyle(el).borderStyle)).not.toBe('dashed');
e2e/d5r/sliders.spec.ts:93:    await expect(meterOf(page, tF)).toHaveAccessibleName('P&L +$99.00, 40% of the way to the Target. Stop −$101.00, Target +$249.00.');
e2e/d5r/sliders.spec.ts:94:    await expect(meterOf(page, tE)).toHaveAccessibleName('P&L +$99.00, 10% of the way to the Target. Stop −$101.00, Target +$999.00.');
e2e/d5r/sliders.spec.ts:95:    for (const trade of [tA, tB, tC, tE, tF]) await expect(meterOf(page, trade)).toHaveText('');
e2e/d5r/sliders.spec.ts:99:      await expect(meterOf(page, trade)).toHaveAttribute('data-state', 'filled');
e2e/d5r/sliders.spec.ts:100:      await expectTrackDashed(meterOf(page, trade), false);
e2e/d5r/sliders.spec.ts:102:    await expectTrackDashed(meterOf(page, tC), true);
e2e/d5r/sliders.spec.ts:106:    await expect(meterOf(page, tC)).toHaveAttribute('data-state', 'filled');
e2e/d5r/sliders.spec.ts:107:    await expect(meterOf(page, tC)).toHaveAccessibleName(/^P&L [+−]\$[\d,]+\.\d\d, .*Stop −\$201\.00, Target \+\$599\.00\.$/);
e2e/d5r/sliders.spec.ts:108:    await expectTrackDashed(meterOf(page, tC), false);
e2e/d5r/support.ts:74:export const meterOf = (page: Page, card: CardRef): Locator => cardItem(page, card).locator('.review-card-head').getByRole('img');
e2e/d5r/review.spec.ts:2:  actionEntriesOf, answerDebt, cardHeader, cardList, completion, createRoutineTrades, enterMark, entriesWithSettledDebt, expect, fillDebtAnswers, firstPage, launchAt, MONDAY, MONDAY_1700, observationsOf, marksStepOf, openReview, probe, reflectionsOf, remainsOf, reviewMeters, saveAction, meterOf, collapseOpenCard, test, tradeCard, workspaceOf, openCardFixture,
e2e/d5r/review.spec.ts:21:    await expect(meterOf(page, tA)).toHaveAccessibleName('Mark missing: XYZ, Mon Oct 12 Stop −$270.00, Target +$580.00.');
e2e/d5r/review.spec.ts:22:    await expect(meterOf(page, tF)).toHaveAccessibleName('Mark missing: XYZ, Mon Oct 12 Stop −$101.00, Target +$249.00.');
e2e/d5r/review.spec.ts:41:    await expect(meterOf(page, tA)).toHaveAccessibleName(/^P&L \+\$180\.00, 31% of the way to the Target\. Stop −\$270\.00, Target \+\$580\.00\.$/);
e2e/d5r/review.spec.ts:42:    await expect(meterOf(page, tF)).toHaveAccessibleName(/^P&L \+\$99\.00, 40% of the way to the Target\. Stop −\$101\.00, Target \+\$249\.00\.$/);
tests/integration/d9/meter.test.ts:56:    const meterOf = (tradeId: string) => items.find((i) => i.tradeId === tradeId)!.meter;
tests/integration/d9/meter.test.ts:58:    const bren = meterOf(ids.bren);
tests/integration/d9/meter.test.ts:65:    const corv = meterOf(ids.corv);
tests/integration/d9/meter.test.ts:72:    const dale = meterOf(ids.dale);
tests/integration/d9/meter.test.ts:79:    const axio = meterOf(ids.axio);
```

#### `optionLeg (-w)` (4 lines)

```
grep -rnFw --exclude-dir=worktrees 'optionLeg' tools src e2e tests .claude
src/ui/cockpit/drawers/plan-risk.props.ts:194:  const optionLeg = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/cockpit/drawers/plan-risk.props.ts:197:    const unit = optionLeg ? contractCount(current.quantityAbovePlan ?? 0) : `${current.quantityAbovePlan} shares`;
src/ui/screens/trade-detail/Banner.tsx:23:    const optionLeg = view.plan.legs[0]?.instrument.kind === 'Option';
src/ui/screens/trade-detail/Banner.tsx:24:    const shares = (amount: string) => `${optionLeg ? contractCount(amount) : `${amount} shares`}${shortfall ? ' below plan' : ''}`;
```

#### `underlyingMark (-w)` (116 lines)

```
grep -rnFw --exclude-dir=worktrees 'underlyingMark' tools src e2e tests .claude
src/ui/cockpit/rail/needs-you.props.test.tsx:21:const TUESDAY: OptionFrames = { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '1.80', underlyingMark: '44.00' };
src/ui/cockpit/rail/needs-you.props.test.tsx:22:const WEDNESDAY: OptionFrames = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' };
src/ui/cockpit/rail/needs-you.props.test.tsx:146:    const friday: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/cockpit/replay/replay.types.ts:63:  readonly underlyingMark: number | null;
src/ui/cockpit/rail/pnl.props.test.tsx:18:const WEDNESDAY = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '2.90', underlyingMark: '57.40' };
src/ui/cockpit/rail/pnl.props.test.tsx:161:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/rail/pnl.props.test.tsx:172:    const monday = { tradingDate: '2026-11-23', closeInstant: '2026-11-23T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/cockpit/replay/corridor.test.tsx:33:    underlyingMark: MARKS[i]!,
src/ui/cockpit/replay/corridor.test.tsx:115:    const sessions = DAYS.slice(0, 7).map((_, i) => (i === 3 ? bren(i, { tradePnl: null, underlyingMark: null }) : bren(i)));
src/ui/cockpit/replay/corridor.test.tsx:239:      underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:350:        underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:384:      underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:785:      underlyingMark: 56 + i * 0.1,
src/ui/cockpit/replay/corridor.test.tsx:1304:      underlyingMark: 56 - i,
src/ui/cockpit/replay/corridor.test.tsx:1365:  const withGap = (): PlotSession[] => DAYS.slice(0, 7).map((_d, i) => (i === 3 ? bren(i, { tradePnl: null, underlyingMark: null }) : bren(i)));
src/ui/cockpit/replay/corridor.test.tsx:1584:        bren(i, i === 4 ? { tradePnl: null, underlyingMark: null, resultAtStop: withStop ? stopAt(4) : null, firstCrossing: [{ line: 'Stop', label: 'Stop breached', shortLabel: 'Stop breached' }], keyEntries: [{ kind: 'FirstCrossing', label: 'Stop breached' }] } : {}),
src/ui/cockpit/replay/plot.props.test.ts:37:      underlyingMark: 101.8,
src/ui/cockpit/replay/plot.props.test.ts:95:    expect(two).toMatchObject({ slot: 1, underlyingMark: 100.2, tradePnl: null, banked: -495, bankedLabel: 'Realized −$495', resultAtStop: null, resultAtTarget: null });
src/ui/cockpit/drawers/payoff.test.tsx:73:    render(<PayoffDrawer view={optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { ...THURSDAY, underlyingMark: undefined })} />);
src/ui/cockpit/drawers/payoff.test.tsx:78:    render(<PayoffDrawer view={optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-23', closeInstant: '2026-11-23T21:00:00Z', underlyingMark: '46.00' })} />);
src/ui/cockpit/drawers/payoff.test.tsx:83:    const base = optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { ...THURSDAY, underlyingMark: undefined });
src/ui/cockpit/drawers/plan-risk.test.tsx:113:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/drawers/plan-risk.test.tsx:259:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/drawers/plan-risk.test.tsx:274:    const friday = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' };
src/ui/cockpit/drawers/plan-risk.test.tsx:324:    const due = optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', underlyingMark: '52.00' }).settlement;
src/ui/cockpit/replay/price-strip.test.tsx:17:    underlyingMark: mark,
src/ui/cockpit/rail/conditions.props.test.ts:19:const TUESDAY: OptionFrames = { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '1.80', underlyingMark: '44.00' };
src/ui/cockpit/rail/conditions.props.test.ts:20:const WEDNESDAY: OptionFrames = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' };
src/ui/cockpit/rail/conditions.props.test.ts:53:    const target = blocks(renderCard(os2({ tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '3.65', underlyingMark: '44.60' })))[2]!;
src/ui/cockpit/rail/conditions.props.test.ts:59:    const missing = os2({ ...TUESDAY, underlyingMark: undefined });
src/ui/cockpit/rail/conditions.props.test.ts:60:    const monday = os2({ tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', contractMark: '1.90', underlyingMark: '43.50' });
src/ui/cockpit/rail/conditions.props.test.ts:67:    const bothMissing = os2({ tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', contractMark: '1.90', underlyingMark: undefined });
src/ui/cockpit/rail/conditions.props.test.ts:79:    const monday = os2({ tradingDate: '2026-10-12', closeInstant: '2026-10-12T20:00:00Z', contractMark: '1.90', underlyingMark: '43.50' });
src/ui/cockpit/rail/conditions.props.test.ts:91:    const items = blocks(renderCard(os2({ ...TUESDAY, underlyingMark: undefined })));
src/ui/cockpit/rail/conditions.props.test.ts:149:    const thursday = { tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '3.65', underlyingMark: '44.60' };
src/ui/cockpit/rail/conditions.props.test.ts:150:    const views: TradeDetailView[] = [os2(TUESDAY), os2(thursday), openDetailAt([PC1, PC2], tuesday(available('52.00'))), optionOpenDetail('O-C', [OC_PC1, OC_PC2], { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '2.50', underlyingMark: '52.00' })];
src/ui/cockpit/rail/conditions.props.test.ts:178:    const expired = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-12-18', closeInstant: '2026-12-18T21:00:00Z', contractMark: '0.10', underlyingMark: '43.20' });
src/ui/cockpit/rail/identity.props.test.tsx:17:const TUESDAY = { tradingDate: '2026-10-13', closeInstant: '2026-10-13T20:00:00Z', contractMark: '2.50', underlyingMark: '50.00' };
src/ui/cockpit/replay/plot.props.ts:94:    underlyingMark: price === undefined ? null : Number(price),
src/ui/cockpit/drawers/today.props.ts:104:  const mark = instrument.kind === 'Option' || !optionTrade ? view.current.mark : view.current.underlyingMark;
src/ui/cockpit/drawers/today.props.ts:236:  const { mark, underlyingMark, evaluation, provisional } = view.current;
src/ui/cockpit/drawers/today.props.ts:257:  const underlyingNow = nowOf(underlying, underlyingMark);
src/ui/screens/NowBox.test.tsx:380:    const detail = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' });
src/ui/screens/NowBox.test.tsx:424:    const detail = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '1.00', underlyingMark: '40.00' });
src/ui/screens/TradeDetail.test.tsx:518:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/cockpit/replay/frame.test.tsx:20:  return { slot, dateLabel: DAYS[slot] ?? `Day ${slot}`, underlyingMark: 100 + slot, tradePnl: slot * 10, banked: 0, resultAtStop: null, resultAtTarget: null, worstCase: null, maxReward: null, markers: [] };
src/ui/cockpit/replay/frame.test.tsx:47:      <button key={s.slot} type="button" data-testid="point" data-mark={s.underlyingMark ?? ''} onMouseEnter={() => onHoverSession?.(i)} onFocus={() => onHoverSession?.(i)} onMouseLeave={() => onHoverSession?.(null)} onBlur={() => onHoverSession?.(null)} onClick={() => onSelectSession?.(i)}>
src/coordinators/trade-views/option-views.test.ts:188:    expect(detail.current.underlyingMark).toEqual(expect.objectContaining({ source: 'Manual', price: '46' }));
src/ui/cockpit/replay/price-strip.tsx:22:  const marks = sessions.flatMap((s) => (s.underlyingMark === null ? [] : [s.underlyingMark, ...(s.bar ? [s.bar.high, s.bar.low] : [])]));
src/ui/cockpit/replay/price-strip.tsx:28:  const asCandle = (s: PlotSession) => candles && s.bar !== undefined && s.underlyingMark !== null;
src/ui/cockpit/replay/price-strip.tsx:30:    s.underlyingMark === null || (asCandle(s) && s !== current) ? [] : [{ x: time.x(s.slot), y: value.y(s.underlyingMark), current: s === current }],
src/ui/cockpit/replay/price-strip.tsx:36:    if (s.underlyingMark === null) {
src/ui/cockpit/replay/price-strip.tsx:40:    d += `${open ? 'L' : 'M'}${f1(time.x(s.slot))} ${f1(value.y(s.underlyingMark))}`;
src/ui/cockpit/replay/price-strip.tsx:49:    current && current.underlyingMark !== null && current.underlyingLabel
src/ui/cockpit/replay/price-strip.tsx:53:            { x: time.x(current.slot), y: value.y(current.underlyingMark) - 9, anchor: 'middle' },
src/ui/cockpit/replay/price-strip.tsx:54:            { x: time.x(current.slot), y: value.y(current.underlyingMark) + 17, anchor: 'middle' },
src/ui/cockpit/replay/price-strip.tsx:55:            { x: time.x(current.slot) + 9, y: value.y(current.underlyingMark) + 3.5, anchor: 'start' },
src/ui/cockpit/replay/price-strip.tsx:56:            { x: time.x(current.slot) - 9, y: value.y(current.underlyingMark) + 3.5, anchor: 'end' },
src/ui/cockpit/replay/price-strip.tsx:91:        .filter((s) => s.underlyingMark === null)
src/coordinators/valuation/option-attention.test.ts:53:async function longCall(callMark: string, underlyingMark: string) {
src/coordinators/valuation/option-attention.test.ts:59:  await stack.saveMark('XYZ', underlyingMark, TUESDAY);
src/ui/screens/trade-detail/Placed.test.tsx:143:    await planAt(optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '3.70', underlyingMark: '43.20' }));
src/ui/screens/trade-detail/Placed.test.tsx:154:    renderView(optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' }));
src/ui/screens/trade-detail/Payoff.test.tsx:105:    renderView(optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { ...THURSDAY, underlyingMark: undefined }));
src/ui/screens/trade-detail/Payoff.test.tsx:112:    renderView(optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-23', closeInstant: '2026-11-23T21:00:00Z', underlyingMark: '46.00' }));
src/ui/cockpit/drawers/position.props.test.tsx:19:const WEDNESDAY: OptionFrames = { tradingDate: '2026-10-14', closeInstant: '2026-10-14T20:00:00Z', contractMark: '2.90', underlyingMark: '57.40' };
src/ui/cockpit/drawers/position.props.test.tsx:22:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/screens/trade-detail/test-support.ts:90:export const THURSDAY: OptionFrames = { tradingDate: '2026-11-19', closeInstant: '2026-11-19T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/domain/trade-analysis/expiration-standing.test.ts:23:const corv = (underlyingMark?: string) => ({
src/domain/trade-analysis/expiration-standing.test.ts:28:  ...(underlyingMark !== undefined && { underlyingMark }),
src/ui/cockpit/drawers/today.props.test.ts:49:  ...optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '3.20', underlyingMark: '43.00' }),
src/ui/cockpit/drawers/today.props.test.ts:147:    const current = { ...view.current, underlyingMark: undefined };
src/ui/cockpit/drawers/today.props.test.ts:148:    delete current.underlyingMark;
src/ui/cockpit/drawers/today.props.test.ts:159:    drawer({ ...optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-10-15', closeInstant: '2026-10-15T20:00:00Z', contractMark: '1.25', underlyingMark: '43.00' }), openAverage: rational('1.25') });
src/ui/cockpit/drawers/today.props.test.ts:174:  const openAt = (tradingDate: string, closeInstant: string, contractMark?: string, underlyingMark?: string): OpenTradeDetail =>
src/ui/cockpit/drawers/today.props.test.ts:175:    optionOpenDetail('O-C', [OC_PC1, OC_PC2, OC_X1], { tradingDate, closeInstant, ...(contractMark && { contractMark }), ...(underlyingMark && { underlyingMark }) });
src/ui/cockpit/drawers/today.props.test.ts:350:    const base = optionOpenDetail('O-S', [OS_S1], { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' });
src/ui/cockpit/drawers/today.props.test.ts:457:  const FRIDAY = { tradingDate: '2026-10-16', closeInstant: '2026-10-16T20:00:00Z', contractMark: '3.50', underlyingMark: '53.00' };
src/coordinators/daily-review/daily-review.ts:173:  const underlyingMark = replay?.sessions.find(({ date }) => date === finishSession)?.marks.find(({ instrument }) => instrument.kind === 'Stock' && instrument.symbol === dueContract.symbol)?.resolution;
src/coordinators/daily-review/daily-review.ts:174:  return standingOf(valuation.state, dueContract, underlyingMark?.kind === 'Available' ? underlyingMark.mark.price : undefined);
tests/integration/d7/marks.test.ts:28:    expect(one.underlyingMark).toEqual(expect.objectContaining({ revisionId: stock.revision.revisionId, price: '0' }));
src/domain/trade-analysis/evaluate.ts:371:  const underlyingMark = !underlyingForeign && underlyingFrame && 'resolution' in underlyingFrame && underlyingFrame.resolution.kind === 'Available' ? underlyingFrame.resolution.mark : null;
src/domain/trade-analysis/evaluate.ts:385:    if (!underlyingMark) return underlyingUnavailable();
src/domain/trade-analysis/evaluate.ts:386:    return value(of(decimal(usableMark.price), decimal(underlyingMark.price), underlyingMark));
src/domain/trade-analysis/evaluate.ts:433:    const underlyingOnly = contractMarkAbsent && underlyingMark ? optionTriggerOf(role, decimal(basis.condition.price), decimal(underlyingMark.price)) : undefined;
src/domain/trade-analysis/evaluate.ts:439:      ...(underlyingOnly && underlyingMark && {
src/domain/trade-analysis/evaluate.ts:443:          evidence: { instrument: underlyingInstrument, date: underlyingDate, mark: underlyingMark },
src/domain/trade-analysis/evaluate.ts:505:    if (!underlyingMark) return underlyingUnavailable();
src/domain/trade-analysis/evaluate.ts:506:    const underlyingPrice = decimal(underlyingMark.price);
src/domain/trade-analysis/expiration-standing.ts:15:  readonly underlyingMark?: string;
src/domain/trade-analysis/expiration-standing.ts:41:  if (input.underlyingMark === undefined) {
src/domain/trade-analysis/expiration-standing.ts:44:  const mark = parseDecimal(input.underlyingMark);
tests/fixtures/workspace-v7/expected-views.json:8914:        "underlyingMark": {
tests/fixtures/workspace-v8/expected-views.json:10251:        "underlyingMark": {
tests/fixtures/workspace-v7-seed6/expected-views.json:7218:        "underlyingMark": {
tests/fixtures/workspace-v7-seed6/expected-views.json:9921:        "underlyingMark": {
tests/fixtures/workspace-v8-provider/expected-views.json:6343:        "underlyingMark": {
tests/fixtures/workspace-v8-provider/expected-views.json:9123:        "underlyingMark": {
tests/fixtures/backup-v7-seed6/expected-views.json:7218:        "underlyingMark": {
tests/fixtures/backup-v7-seed6/expected-views.json:9921:        "underlyingMark": {
src/ui/screens/trade-detail/Cockpit.test.tsx:27:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/screens/trade-detail/SettlementDue.test.tsx:11:const FRIDAY: OptionFrames = { tradingDate: '2026-11-20', closeInstant: '2026-11-20T21:00:00Z', contractMark: '0.80', underlyingMark: '52.00' };
src/ui/screens/trade-detail/SettlementDue.test.tsx:49:    const detail = optionOpenDetail('O-S2', [OS2_S1], { tradingDate: '2026-12-18', closeInstant: '2026-12-18T21:00:00Z', contractMark: '0.10', underlyingMark: '43.20' });
src/coordinators/settlement.ts:24:export function standingOf(state: DerivedTradeState, contract: OptionInstrument, underlyingMark: string | undefined): CalculationResult<ExpirationStandingFigures> {
src/coordinators/settlement.ts:25:  return expirationStanding({ contract, exposure: { lots: openOptionLots(state), realizedToDate: state.realizedToDate }, oneR: state.baseline.oneR, partClosedBefore: partClosedBefore(state, contract), ...(underlyingMark !== undefined && { underlyingMark }) });
src/coordinators/trade-views/trade-views.ts:282:  readonly underlyingMark?: MarkProvenance;
src/coordinators/trade-views/trade-views.ts:920:          ...optional('underlyingMark', markProvenance(underlyingFrame)),
tests/integration/d7/missing-mark.test.ts:36:      expect(current.underlyingMark).toBeUndefined();
tests/support/option-detail-fixtures.ts:110:  readonly underlyingMark?: string;
tests/support/option-detail-fixtures.ts:128:    underlyingFrame: frameOf({ kind: 'Stock', symbol: record.plan.underlying }, frames, frames.underlyingMark),
tests/support/option-detail-fixtures.ts:164:      ...(frames.underlyingMark !== undefined && {
tests/support/option-detail-fixtures.ts:165:        underlyingMark: { source: 'Manual' as const, revisionId: `mark-${record.plan.underlying}`, revisionNumber: 1, price: frames.underlyingMark, savedAt: frames.closeInstant },
tests/fixtures/backup-v8-provider/expected-views.json:6343:        "underlyingMark": {
tests/fixtures/backup-v8-provider/expected-views.json:9123:        "underlyingMark": {
tests/fixtures/backup-v7/expected-views.json:8976:        "underlyingMark": {
tests/fixtures/backup-v8/expected-views.json:10251:        "underlyingMark": {
```

#### `figuresOf (-w)` (15 lines)

```
grep -rnFw --exclude-dir=worktrees 'figuresOf' tools src e2e tests .claude
src/ui/cockpit/rail/pnl.props.ts:84:  return { name: 'Trade P&L', ...figuresOf(view, replay, timeZone) };
src/ui/cockpit/rail/pnl.props.ts:87:function figuresOf(view: TradeDetailView, replay: PnlReplay | undefined, timeZone: string | undefined): Omit<PnlCardProps, 'name'> {
src/coordinators/daily-review/daily-review.ts:377:function figuresOf(analysis: TradeAnalysisRecord, valuation: ValuedTrade) {
src/coordinators/daily-review/daily-review.ts:978:    const figures = valuation ? figuresOf(analysis, valuation) : {};
src/coordinators/daily-review/daily-review.test.ts:895:    const figuresOf = (tradeId: string) => trades.find((t) => t.tradeId === tradeId)!.figures;
src/coordinators/daily-review/daily-review.test.ts:896:    expect(figuresOf(a)?.rewardRiskNow).toEqual({ kind: 'Value', value: Rational.of(8n, 9n) });
src/coordinators/daily-review/daily-review.test.ts:897:    expect(figuresOf(b)?.rewardRiskNow.kind).toBe('NotApplicable');
src/coordinators/daily-review/daily-review.test.ts:898:    const tc = figuresOf(c);
src/coordinators/daily-review/daily-review.test.ts:906:      expect(figuresOf(tradeId)).toEqual({
src/domain/trade-analysis/replay-series.ts:222:      figures: figuresOf(evaluation, openPnlOf(tradePnl, state.realizedToDate)),
src/domain/trade-analysis/replay-series.ts:423:function figuresOf(e: TradeEvaluation, openPnl: CalculationResult<Rational>): ReplayFigures {
tests/integration/d6/missing-mark.test.ts:30:    const figuresOf = [item, evaluation] as unknown as Record<string, unknown>[];
tests/integration/d6/missing-mark.test.ts:31:    for (const figures of figuresOf) for (const name of MARK_DEPENDENT) expect([name, figures[name]]).toEqual([name, unavailable]);
tests/integration/d11/replay-bars.test.ts:87:  const figuresOf = (view: Awaited<ReturnType<typeof replayOf>>['view']) => ({
tests/integration/d11/replay-bars.test.ts:101:      expect(figuresOf(a)).toEqual(figuresOf(b));
```
