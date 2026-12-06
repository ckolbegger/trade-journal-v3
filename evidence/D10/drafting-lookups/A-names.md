# Names: sites D10 renames, repurposes or widens

Taken at `de5a6138` (branch `claude-opus-5.5`), 2026-12-06, by the D10 drafting session. Each block is one command and its whole output.

## settlement[0] (one due contract)

```sh
grep -rn --include='*.ts' --include='*.tsx' 'settlement\[0\]' src | grep -v '\.test\.'
```

9 lines.

```text
src/ui/cockpit/rail/pnl.props.ts:55:  const due = view.settlement[0];
src/ui/cockpit/rail/needs-you.props.ts:79:  const first = settlement[0];
src/ui/cockpit/drawers/plan-risk.props.ts:83:  const due = 'settlement' in view ? view.settlement[0] : undefined;
src/ui/cockpit/drawers/position.props.ts:26:  const due = 'settlement' in view ? view.settlement[0] : undefined;
src/ui/screens/ReviewCard.tsx:268:  const expiring = trade.settlement[0];
src/ui/screens/ExpirationForm.tsx:130:    const item = view && 'settlement' in view ? view.settlement[0] : undefined;
src/ui/screens/ExpirationForm.tsx:161:  const item = 'settlement' in view ? view.settlement[0] : undefined;
src/ui/screens/TradeList.tsx:380:  if (settlement[0]) badges.push({ tone: 'warning', text: unavailableLabel({ reason: 'SettlementDue', instrument: settlement[0].instrument, expiration: settlement[0].expiration }) });
src/coordinators/daily-review/daily-review.ts:972:    const standing = expirationStandingOf(read, replay, valuation, settlement[0]?.instrument);
```

## positions[0], instruments picks, executions[0], first member

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'positions\[0\]' -e 'instruments\.find' -e 'instruments\.some' -e 'instruments\[0\]' -e 'executions\[0\]' -e 'first\.instrument' -e 'plannedLegs\[0\]' -e 'legs\[0\]' src | grep -v '\.test\.'
```

58 lines.

```text
src/ui/cockpit/rail/needs-you.props.ts:87:      heading: unavailableLabel({ reason: 'SettlementDue', instrument: first.instrument, expiration: first.expiration }),
src/ui/cockpit/replay/session-words.props.ts:50:  const position = session.positions[0];
src/ui/cockpit/replay/session-words.props.ts:72:  const symbol = session.positions[0]?.instrument.symbol;
src/ui/cockpit/replay/since-line.props.ts:25:const optionOf = (view: TradeReplayView): OptionInstrument | undefined => view.instruments.find((instrument): instrument is OptionInstrument => instrument.kind === 'Option');
src/ui/cockpit/replay/since-line.props.ts:42:    const symbol = view.instruments[0]?.symbol ?? '';
src/ui/cockpit/replay/since-line.props.ts:46:      const stock = view.instruments[0];
src/ui/cockpit/replay/readout.props.ts:147:const heldWords = (session: ViewSession): string => countWords(session.heldQuantity.numerator < 0n, unsigned(session.heldQuantity), session.positions[0]?.instrument);
src/ui/cockpit/replay/readout.props.ts:171:  const leg = plan?.terms.plannedLegs[0];
src/ui/cockpit/replay/readout.props.ts:173:  const contract = view.instruments.find((i) => i.kind === 'Option');
src/ui/cockpit/replay/plot.props.ts:20:  const contract = view.instruments.find((i): i is OptionInstrument => i.kind === 'Option');
src/ui/cockpit/replay/plot.props.ts:21:  const stock = view.instruments.find((i) => i.kind === 'Stock');
src/ui/cockpit/replay/plot.props.ts:47:  const underlying = view.instruments.find((i) => i.kind === 'Stock');
src/ui/cockpit/replay/plot.props.ts:55:  const underlying = view.instruments.find((i) => i.kind === 'Stock');
src/ui/cockpit/drawers/today.props.ts:88:    const dollars = changes?.instruments.find((c) => c.instrumentKey === instrumentKey(instrument))?.dollars;
src/ui/screens/PlanCheck.tsx:53:  const position = planExit.positions[0];
src/ui/screens/PositionChangeReceipt.tsx:60:  const option = saved.executions[0]?.instrument.kind === 'Option';
src/ui/screens/ActionForm.tsx:355:  const held = planExit?.positions[0];
src/ui/screens/marks-grid.ts:86:    earlierMarks.instruments.find((i) => i.instrumentKey === instrumentKey)?.from ?? earliest(earlier.find((g) => g.instrumentKey === instrumentKey)?.trades) ?? reviewDate;
src/ui/screens/ExpirationReceipt.tsx:34:  const side = derivation.plannedLegs[0]!.side;
src/ui/screens/closed-card.ts:14:  const { side, instrument } = summary.plannedLegs[0]!;
src/ui/screens/closed-card.ts:37:  const leg = summary.plannedLegs[0]!;
src/ui/screens/MarksGrid.tsx:119:  const askedRow = asking && model.instruments.find(({ instrumentKey }) => idOf({ instrumentKey, tradingDate: reviewDate }) === asking.id);
src/ui/screens/MarksGrid.tsx:139:    const instrument = model.instruments.find((i) => i.instrumentKey === instrumentKey)!.instrument;
src/ui/screens/MarksGrid.tsx:161:    const optionTrade = model.instruments.some((i) => i.instrument.kind === 'Option');
src/ui/screens/MarksStep.tsx:368:  const linkedInstrumentLabel = model.instruments.find((i) => i.instrumentKey === linkedInstrument)?.instrument;
src/ui/screens/MarksStep.tsx:401:  const instrumentOf = (instrumentKey: string): Instrument => model.instruments.find((i) => i.instrumentKey === instrumentKey)!.instrument;
src/ui/screens/MarksStep.tsx:537:  const chosenLabel = chosen && model.instruments.some((i) => i.instrumentKey === chosen.instrumentKey) ? `${instrumentLabel(instrumentOf(chosen.instrumentKey), timeZone)} Mark, ${shortDate(chosen.tradingDate)}` : undefined;
src/ui/screens/ExitReceipt.tsx:71:  const leg = derivation.plannedLegs[0];
src/ui/screens/action-words.ts:15:  const leg = terms?.plannedLegs[0];
src/ui/screens/action-words.ts:34:  if (last) return countWords(false, unsigned(last.heldQuantity), last.positions[0]?.instrument);
src/ui/screens/action-words.ts:35:  const leg = replay?.planColumn?.terms.plannedLegs[0];
src/ui/screens/action-words.ts:45:    const short = replay?.planColumn?.terms.plannedLegs[0]?.side === 'Short';
src/ui/screens/PlanBox.tsx:16:  const leg = column?.terms.plannedLegs[0];
src/ui/screens/trade-detail/words.ts:25:export const plannedLegOf = (view: Pick<TradeDetailView, 'holdings'>): PlannedLeg | undefined => view.holdings.plannedLegs[0];
src/ui/screens/trade-detail/words.ts:40:  evaluation.instruments.find((i) => instrumentKey(i.instrument) === instrumentKey(instrument));
src/ui/screens/trade-detail/words.ts:44:  evaluation.instruments.find((i) => i.standing !== 'UnderlyingOnly');
src/coordinators/trade-workflows/sale-measure.ts:55:  const position = before.positions.find((p) => instrumentKey(p.instrument) === instrumentKey(first.instrument));
src/coordinators/trade-workflows/sale-measure.ts:65:  const conditions = valuation.kind === 'Valued' ? planExitConditionsOf(valuation.marks, first.instrument) : [];
src/coordinators/daily-review/replay-strip.ts:15:  const long = replay.planColumn?.terms.plannedLegs[0]?.side !== 'Short';
src/coordinators/trade-views/trade-views.ts:541:  const heldOlderMark = evaluation.instruments.some((i) => i.standing !== 'UnderlyingOnly' && i.price.kind === 'None' && i.price.olderMark !== undefined);
src/coordinators/trade-views/trade-views.ts:602:  evaluation.instruments.some((entry) => entry.standing === 'UnderlyingOnly' && entry.price.kind === 'None' && entry.price.reason === 'AcknowledgedUnavailable') ? true : undefined;
src/coordinators/trade-views/trade-views.ts:609:  return { oldestPriceAt, someAtMark: current.instruments.some(({ price }) => price.kind !== 'ProvisionalPrice') };
src/coordinators/valuation/attention.ts:88:  const price = evaluation.instruments.find((i) => i.standing !== 'UnderlyingOnly')?.price;
src/coordinators/valuation/attention.ts:94:  const multiplier = Rational.of(BigInt(multiplierOf(state.positions[0]!.instrument)));
src/coordinators/valuation/dated-line.ts:24:  const price = evaluation.instruments.find((i) => instrumentKey(i.instrument) === frame.instrumentKey)?.price;
src/domain/trade-analysis/trade-summary.ts:58:  const first = plannedLegs[0]!;
src/domain/trade-analysis/trade-summary.ts:60:  if (first.instrument.kind === 'Option') {
src/domain/trade-analysis/trade-summary.ts:61:    if (lifecycle === 'Planned') return optionSummary(first.instrument, first.side, sum(plannedLegs.map((l) => l.plannedQuantity)));
src/domain/trade-analysis/trade-summary.ts:64:      return entered.compare(zero) === 0 ? undefined : optionSummary(first.instrument, first.side, entered);
src/domain/trade-analysis/trade-summary.ts:67:    return held.compare(zero) === 0 ? undefined : optionSummary(first.instrument, held.compare(zero) < 0 ? 'Short' : 'Long', magnitude(held));
src/domain/trade-analysis/derive.ts:753:  if (positions[0]?.instrument.kind !== 'Option') return { kind: 'NotApplicable', reason: 'NoOptionExpirationAnchor' };
src/domain/trade-analysis/derive.ts:915:  const leg = plan.legs[0]!;
src/domain/trade-analysis/evaluate.ts:360:  const multiplier = Rational.of(BigInt(state.positions[0] ? multiplierOf(state.positions[0].instrument) : 1));
src/domain/trade-analysis/plan.ts:241:    const first = plan.legs[0];
src/domain/trade-analysis/plan.ts:242:    if (first?.instrument.kind !== 'Option' && (first?.side !== 'Long' || first.instrument.kind !== 'Stock')) return { kind: 'Rejected', issues };
src/domain/trade-analysis/plan.ts:245:  const first = plan.legs[0];
src/domain/trade-analysis/plan.ts:273:  const leg = plan.legs[0]!;
src/domain/trade-analysis/plan.ts:328:  const leg = plan.legs[0]!;
```

## plannedLegOf / heldInstrumentOf / heldEntryOf (single-leg picks in UI)

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'plannedLegOf' -e 'heldInstrumentOf' -e 'heldEntryOf' src | grep -v '\.test\.'
```

27 lines.

```text
src/ui/cockpit/rail/pnl.props.ts:8:import { abs, marksWord, plannedLegOf, watchedOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/pnl.props.ts:31:  const leg = plannedLegOf(view);
src/ui/cockpit/rail/pnl.props.ts:68:  const leg = plannedLegOf(view);
src/ui/cockpit/rail/needs-you.props.ts:9:import { abs, entryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/needs-you.props.ts:41:  const leg = plannedLegOf(view)?.instrument;
src/ui/cockpit/rail/needs-you.props.ts:62:  const instrument = heldInstrumentOf(view);
src/ui/cockpit/rail/conditions.props.ts:5:import { marksWord, plannedLegOf, underlyingOnly, watchedOf, type PlannedLeg } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/conditions.props.ts:29:  const leg = plannedLegOf(view);
src/ui/cockpit/rail/identity.props.ts:6:import { EXIT_ACTION, plannedLegOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/identity.props.ts:27:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/today.props.ts:9:import { entryOf, heldEntryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf, type Watched } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/today.props.ts:225:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/today.props.ts:295:  const held = heldEntryOf(evaluation);
src/ui/cockpit/drawers/today.props.ts:297:  const heldInstrument = heldInstrumentOf(view);
src/ui/cockpit/drawers/plan-risk.props.ts:9:import { abs, changeTime, legText, marksWord, measureText, plannedLegOf, storedQuantity, underlyingOnly, watchedOf, type PlannedLeg } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/plan-risk.props.ts:36:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/plan-risk.props.ts:54:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/plan-risk.props.ts:157:  const leg = plannedLegOf(view);
src/ui/screens/PositionChangeFormBody.tsx:29:import { INCOHERENT_ENTRY_NOTE, plannedLegOf } from './trade-detail/words.ts';
src/ui/screens/PositionChangeFormBody.tsx:314:  const leg = plannedLegOf(view)!;
src/ui/screens/trade-detail/words.ts:25:export const plannedLegOf = (view: Pick<TradeDetailView, 'holdings'>): PlannedLeg | undefined => view.holdings.plannedLegs[0];
src/ui/screens/trade-detail/words.ts:36:export const heldInstrumentOf = (view: Pick<TradeDetailView, 'holdings'>): Instrument | undefined => watchedOf(view).find((w) => w.standing !== 'UnderlyingOnly')?.instrument;
src/ui/screens/trade-detail/words.ts:43:export const heldEntryOf = (evaluation: Pick<OpenTradeDetail['current']['evaluation'], 'instruments'>): OpenTradeDetail['current']['evaluation']['instruments'][number] | undefined =>
src/domain/trade-analysis/derive.ts:958:function plannedLegOf(leg: TradeAnalysisRecord['plan']['legs'][number]): PlannedLeg {
src/domain/trade-analysis/derive.ts:989:    return { ...plannedLegOf(leg), fulfillment };
src/domain/trade-analysis/derive.ts:1210:  if (findings.length > 0) return { kind: 'IncoherentFacts', findings, plannedLegs: record.plan.legs.map(plannedLegOf) };
src/domain/trade-analysis/derive.ts:1225:  if (pathFindings.length > 0) return { kind: 'IncoherentFacts', findings: pathFindings, plannedLegs: record.plan.legs.map(plannedLegOf) };
```

## expiresOnReviewDate (per Trade, to become per contract)

```sh
grep -rn --include='*.ts' --include='*.tsx' 'expiresOnReviewDate' src tests e2e
```

16 lines.

```text
src/ui/screens/MarksStep.test.tsx:339:    const expiring = { ...TC, expiresOnReviewDate: true as const };
src/ui/screens/MarksStep.test.tsx:2012:    renderReview(cardFacade(review({ families: [family, { family: 'Trades', trades: [{ ...TA, expiresOnReviewDate: true as const }, TF, TC] }] })));
src/ui/screens/review-attention.test.ts:93:    expect(labelsOf(trade({ band: 'EvidenceLimited', expiresOnReviewDate: true, progress: marksPanel(false) }))).toEqual(['Expires today · Marks needed']);
src/ui/screens/MarksStep.tsx:460:    const expiresOnReviewDate = holdersOf(heldReview.review, key).some((tradeId) => walkedTrades.some((trade) => trade.tradeId === tradeId && trade.expiresOnReviewDate));
src/ui/screens/MarksStep.tsx:461:    const answer = checkMarkSlip({ instrument: instrumentOf(key.instrumentKey), entry, lastMark: previousMark(model, key.instrumentKey), expiresOnReviewDate });
src/ui/screens/MarksStep.tsx:660:      {walkedTrades.some((trade) => trade.expiresOnReviewDate) && <p>Expired worth nothing: enter 0.</p>}
src/ui/screens/review-attention.ts:15:type LabelledTrade = Pick<WalkedTrade, 'band' | 'meter' | 'progress' | 'expiresOnReviewDate' | 'reasons' | 'basis'>;
src/ui/screens/review-attention.ts:30:      { label: trade.expiresOnReviewDate ? 'Expires today · Marks needed' : 'Marks needed', reason: missing },
src/coordinators/daily-review/day.test.ts:369:    const expires = Object.fromEntries(walk.trades.map((trade) => [trade.tradeId, trade.expiresOnReviewDate]));
src/coordinators/daily-review/daily-review.ts:705:        ...(valuation?.state.positions.some(({ contractStatus }) => contractStatus === 'DueToday') && { expiresOnReviewDate: true as const }),
src/coordinators/daily-review/types.ts:78:  readonly expiresOnReviewDate?: true;
src/domain/mark-slip/mark-slip.ts:51:// expiresOnReviewDate: the contract expires on the Review Date, where the grid has asked for 0, so a zero is not asked about again (W111).
src/domain/mark-slip/mark-slip.ts:52:export function checkMarkSlip(input: { instrument: Instrument; entry: string; lastMark?: string; expiresOnReviewDate?: boolean }, limits: MarkSlipLimits = MARK_SLIP_LIMITS): MarkSlipAnswer {
src/domain/mark-slip/mark-slip.ts:60:  if (entry.value.numerator === 0n) return input.expiresOnReviewDate ? { kind: 'Pass' } : { kind: 'WorthNothing' }
src/domain/mark-slip/mark-slip.test.ts:46:    expect(checkMarkSlip({ instrument: option, entry: '0.00', lastMark: '0.45', expiresOnReviewDate: true })).toEqual({ kind: 'Pass' })
src/domain/mark-slip/mark-slip.test.ts:47:    expect(checkMarkSlip({ instrument: option, entry: '0.00', lastMark: '0.45', expiresOnReviewDate: false })).toEqual({ kind: 'WorthNothing' })
```

## storedQuantity / plannedTotalOf (the short sign rule)

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'storedQuantity' -e 'plannedTotalOf' src tests e2e
```

6 lines.

```text
src/ui/cockpit/drawers/plan-risk.props.ts:9:import { abs, changeTime, legText, marksWord, measureText, plannedLegOf, storedQuantity, underlyingOnly, watchedOf, type PlannedLeg } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/plan-risk.props.ts:158:  const planned = leg ? storedQuantity(leg) : '';
src/ui/screens/trade-detail/words.ts:50:export const storedQuantity = (leg: Pick<PlannedLeg, 'side' | 'instrument' | 'plannedQuantity'>): string =>
src/coordinators/trade-views/trade-views.ts:449:const plannedTotalOf = (legs: readonly { readonly instrument: { readonly kind: string }; readonly side: string; readonly plannedQuantity: Rational }[]) =>
src/coordinators/trade-views/trade-views.ts:563:    plannedQuantity: plannedTotalOf(derived.plannedLegs),
src/coordinators/trade-views/trade-views.ts:623:    plannedQuantity: plannedTotalOf(holdings.plannedLegs),
```

## Direction rule copies (tech debt item 14)

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'bullish' -e 'stopBelow' -e 'isBullish' -e 'conditionDirection' src | grep -v '\.test\.'
```

36 lines.

```text
src/ui/cockpit/rail/conditions.props.ts:4:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/rail/conditions.props.ts:31:  const word = conditionDirection(condition.role, condition.kind, { right: leg.instrument.right, side: leg.side });
src/ui/cockpit/replay/session-words.props.ts:6:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/replay/session-words.props.ts:46:// is not. The side the Underlying is still on is the opposite of the side its trigger lies on (conditionDirection).
src/ui/cockpit/replay/session-words.props.ts:54:  const side = conditionDirection(role, 'UnderlyingPrice', leg) === 'below' ? 'above' : 'below';
src/ui/cockpit/replay/readout.props.ts:8:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/replay/readout.props.ts:163:  const direction = conditionDirection(condition.role, condition.priceOf === 'Option' ? 'StructureValue' : 'UnderlyingPrice', { right, side: leg.side });
src/ui/cockpit/drawers/plan-risk.props.ts:8:import { conditionDirection, contractCount, exerciseIntentText } from '../../screens/option-words.ts';
src/ui/cockpit/drawers/plan-risk.props.ts:30:    const direction = conditionDirection(role, condition.kind, option);
src/ui/cockpit/drawers/today.props.ts:8:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/drawers/today.props.ts:248:      ? conditionDirection(condition.role, condition.kind, { right: leg.instrument.right, side: leg.side }) === 'below'
src/ui/screens/PlanCheck.tsx:6:import { conditionDirection } from './option-words.ts';
src/ui/screens/PlanCheck.tsx:23:  const direction = conditionDirection(condition.role, priceOf, { right: option?.right ?? 'Call', side: leg.side });
src/ui/screens/now-box.props.ts:10:import { conditionDirection } from './option-words.ts';
src/ui/screens/now-box.props.ts:138:    const below = (option && condition ? conditionDirection(line, condition.kind, option) : STOCK_SIDE[line]) === 'below';
src/ui/screens/plan-issues.ts:24:// The option Plan being confirmed, as far as the wording goes: a bullish Strategy (Long Call,
src/ui/screens/plan-issues.ts:27:  readonly bullish: boolean;
src/ui/screens/plan-issues.ts:46:  const { bullish } = option;
src/ui/screens/plan-issues.ts:50:  const below = bullish ? 'below' : 'above';
src/ui/screens/plan-issues.ts:56:      TargetNotBeyondEntry: { field: 'target', message: `The Target must be ${bullish ? 'above' : 'below'} the breakeven, ${breakeven}.` },
src/ui/screens/PlanForm.tsx:18:import { conditionDirection, isBullish } from './option-words.ts';
src/ui/screens/PlanForm.tsx:193:          const wrong = conditionDirection(role, 'StructureValue', submitted) === 'below' ? order >= 0 : order <= 0;
src/ui/screens/PlanForm.tsx:198:        setIssues([...describeIssues(wrong, definition, [], { bullish: isBullish(submitted), short: submitted.side === 'Short' }), ...missing]);
src/ui/screens/PlanForm.tsx:250:          submitted && { bullish: isBullish(submitted), short: submitted.side === 'Short' },
src/ui/screens/PlanForm.tsx:405:          {input('stop', option ? `Stop (${underlying} at or ${conditionDirection('Stop', 'UnderlyingPrice', option)})` : 'Stop', 'decimal')}
src/ui/screens/PlanForm.tsx:406:          {option && input('stopOption', `Stop (option price at or ${conditionDirection('Stop', 'StructureValue', option)})`, 'decimal')}
src/ui/screens/PlanForm.tsx:407:          {input('target', option ? `Target (${underlying} at or ${conditionDirection('Target', 'UnderlyingPrice', option)})` : 'Target', 'decimal')}
src/ui/screens/PlanForm.tsx:408:          {option && input('targetOption', `Target (option price at or ${conditionDirection('Target', 'StructureValue', option)})`, 'decimal')}
src/ui/screens/option-words.ts:23:export const isBullish = (role: { readonly right: 'Call' | 'Put'; readonly side: 'Long' | 'Short' }): boolean => (role.right === 'Call') === (role.side === 'Long');
src/ui/screens/option-words.ts:27:export const conditionDirection = (
src/ui/screens/option-words.ts:31:): 'below' | 'above' => ((kind === 'UnderlyingPrice' ? isBullish(leg) : leg.side === 'Long') === (role === 'Stop') ? 'below' : 'above');
src/domain/trade-analysis/evaluate.ts:418:  const stopBelow = option !== undefined && (option.right === 'Call') === (quantity.compare(ZERO) > 0);
src/domain/trade-analysis/evaluate.ts:423:    const toward = (role === 'Stop') === stopBelow ? price.sub(trigger) : trigger.sub(price);
src/domain/trade-analysis/plan.ts:287:  // The Underlying Stop lies below the Target for a bullish Strategy and above it for a bearish one.
src/domain/trade-analysis/plan.ts:289:    const bullish = (leg.side === 'Long') === (leg.instrument.right === 'Call');
src/domain/trade-analysis/plan.ts:291:    const misordered = underlying(stops).some((s) => underlying(targets).some((t) => (bullish ? s.price!.compare(t.price!) >= 0 : s.price!.compare(t.price!) <= 0)));
```

## Strategy shape functions

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'matchesShape' -e 'sameShape' -e 'exerciseIntentApplies' -e 'StrategyShape' src tools
```

55 lines.

```text
src/ui/readiness-copy.ts:50:  StrategyShapeMismatch: "A default strategy's roles differ from the product it names.",
src/ui/screens/plan-issues.ts:86:  StrategyShapeMismatch: { field: 'strategy', message: 'This Plan does not fit the chosen Strategy.' },
src/ui/screens/PlanForm.tsx:5:import { exerciseIntentApplies, type StrategyShape } from '../../domain/strategy/index.ts';
src/ui/screens/PlanForm.tsx:35:  readonly shape?: StrategyShape;
src/ui/screens/PlanForm.tsx:53:  readonly shape?: StrategyShape;
src/ui/screens/PlanForm.tsx:73:function optionRoleOf(shape: StrategyShape | undefined) {
src/ui/screens/PlanForm.tsx:233:        ...(strategy?.shape && exerciseIntentApplies(strategy.shape) && { exerciseIntent: exercise ? 'Authorized' : 'NotAuthorized' }),
src/ui/screens/PlanForm.tsx:416:        {shape && exerciseIntentApplies(shape) && (
src/modules/trade-record/option-section.test.ts:3:import type { StrategyShape } from '../../domain/strategy/index.ts';
src/modules/trade-record/option-section.test.ts:16:const LONG_CALL: StrategyShape = { roles: [{ side: 'Long', instrument: 'Call', ratio: 1 }] };
src/modules/trade-record/option-section.test.ts:17:const CASH_SECURED_PUT: StrategyShape = { roles: [{ side: 'Short', instrument: 'Put', ratio: 1 }] };
src/modules/trade-record/option-section.test.ts:18:const LONG_STOCK: StrategyShape = { roles: [{ side: 'Long', instrument: 'Stock', ratio: 1 }] };
src/modules/trade-record/section.ts:2:import { exerciseIntentApplies, matchesShape, type StrategyShape } from '../../domain/strategy/index.ts';
src/modules/trade-record/section.ts:16:  readonly strategyShapes: ReadonlyMap<string, StrategyShape>;
src/modules/trade-record/section.ts:39:  // A stored Plan's legs don't fill its Strategy's roles; the Catalog's StrategyShapeMismatch is another section's code.
src/modules/trade-record/section.ts:139:function planIssuesOf(document: TradeDocument, record: TradeAnalysisRecord, shapes: ReadonlyMap<string, StrategyShape>): TradeSectionIssue[] {
src/modules/trade-record/section.ts:143:  if (!matchesShape(record.plan.legs, shape)) return [{ code: 'PlanShapeMismatch', tradeId }];
src/modules/trade-record/section.ts:145:  if (exerciseIntentApplies(shape) && !recorded) return [{ code: 'ExerciseIntentRequired', tradeId }];
src/modules/trade-record/section.ts:146:  if (!exerciseIntentApplies(shape) && recorded) return [{ code: 'ExerciseIntentNotApplicable', tradeId }];
src/modules/trade-record/section.test.ts:3:import type { StrategyShape } from '../../domain/strategy/index.ts';
src/modules/trade-record/section.test.ts:109:  strategyShapes: new Map<string, StrategyShape>(),
src/modules/trade-record/restore.test.ts:3:import type { StrategyShape } from '../../domain/strategy/index.ts';
src/modules/trade-record/restore.test.ts:27:  strategyShapes: new Map(stores['catalog']!.records.filter((r) => r['kind'] === 'Strategy').map((r) => [r['id'] as string, r['shape'] as StrategyShape])),
src/modules/reference-catalog/option-section.test.ts:34:      { code: 'StrategyShapeMismatch', id: longCall.id, productKey: 'strategy.long-call' },
src/modules/reference-catalog/option-section.test.ts:35:      { code: 'StrategyShapeMismatch', id: cashSecuredPut.id, productKey: 'strategy.cash-secured-put' },
src/modules/reference-catalog/manifest.ts:1:import type { StrategyShape } from '../../domain/strategy/index.ts';
src/modules/reference-catalog/manifest.ts:5:  readonly strategies: readonly { readonly productKey: string; readonly label: string; readonly shape: StrategyShape }[];
src/modules/reference-catalog/section.ts:1:import { sameShape, type StrategyShape } from '../../domain/strategy/index.ts';
src/modules/reference-catalog/section.ts:15:  | { readonly code: 'StrategyShapeMismatch'; readonly id: string; readonly productKey: string };
src/modules/reference-catalog/section.ts:26:    readonly strategyShapes: ReadonlyMap<string, StrategyShape>;
src/modules/reference-catalog/section.ts:40:  const strategyShapes = new Map<string, StrategyShape>();
src/modules/reference-catalog/section.ts:65:        if (record.origin === 'Seeded' && seedShape !== undefined && !sameShape(record.shape, seedShape)) {
src/modules/reference-catalog/section.ts:66:          issues.push({ code: 'StrategyShapeMismatch', id: record.id, productKey: record.productKey });
src/modules/reference-catalog/catalog.ts:2:import { sameShape, type StrategyShape } from '../../domain/strategy/index.ts';
src/modules/reference-catalog/catalog.ts:102:  readonly shape?: StrategyShape;
src/modules/reference-catalog/catalog.ts:137:    if (stored && !sameShape(stored.shape, seed.shape)) {
src/modules/reference-catalog/records.ts:1:import type { StrategyShape } from '../../domain/strategy/index.ts';
src/modules/reference-catalog/records.ts:28:  readonly shape: StrategyShape;
src/domain/trade-analysis/trade-analysis.test.ts:80:  it('should reject zero legs, two legs, a short leg, or a non-Stock Instrument with StrategyShapeMismatch', () => {
src/domain/trade-analysis/trade-analysis.test.ts:91:        issues: [{ code: 'StrategyShapeMismatch' }],
src/domain/trade-analysis/trade-analysis.test.ts:96:  it('should report StrategyShapeMismatch together with the other issues of a leading Long Stock leg, so every issue is returned at once', () => {
src/domain/trade-analysis/trade-analysis.test.ts:100:      issues: [{ code: 'StrategyShapeMismatch' }, { code: 'NoPositiveRisk' }],
src/domain/trade-analysis/plan-option.test.ts:180:  it('should reject a Put leg on Long Call, a long leg on Cash-Secured Put, 1.5 contracts, and an expiration date before the Plan New York date with StrategyShapeMismatch, ContractQuantityNotWhole, and ContractAlreadyExpired, all at once', () => {
src/domain/trade-analysis/plan-option.test.ts:183:      'StrategyShapeMismatch',
src/domain/trade-analysis/plan-option.test.ts:188:      'StrategyShapeMismatch',
src/domain/trade-analysis/plan.ts:1:import { exerciseIntentApplies, matchesShape, type StrategyShape } from '../strategy/index.ts';
src/domain/trade-analysis/plan.ts:32:  readonly strategyShape: StrategyShape;
src/domain/trade-analysis/plan.ts:64:    | 'StrategyShapeMismatch'
src/domain/trade-analysis/plan.ts:236:  const shapeMismatch = !matchesShape(plan.legs, input.strategyShape);
src/domain/trade-analysis/plan.ts:238:    issue('StrategyShapeMismatch');
src/domain/trade-analysis/plan.ts:246:  const takesIntent = exerciseIntentApplies(input.strategyShape);
src/domain/strategy/index.ts:10:export interface StrategyShape {
src/domain/strategy/index.ts:25:export function matchesShape(legs: readonly ShapedLeg[], shape: StrategyShape): boolean {
src/domain/strategy/index.ts:33:export function sameShape(a: StrategyShape, b: StrategyShape): boolean {
src/domain/strategy/index.ts:41:export function exerciseIntentApplies(shape: StrategyShape): boolean {
```

## Trade Summary builder and variants

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'tradeSummaryOf' -e "kind === 'Option'" -e "kind: 'Option'" src/domain/trade-analysis/trade-summary.ts src/ui/format.ts src/ui/screens/option-words.ts
```

5 lines.

```text
src/ui/format.ts:79:  summary.kind === 'Option'
src/domain/trade-analysis/trade-summary.ts:15:      readonly kind: 'Option';
src/domain/trade-analysis/trade-summary.ts:34:  kind: 'Option',
src/domain/trade-analysis/trade-summary.ts:47:export function tradeSummaryOf(
src/domain/trade-analysis/trade-summary.ts:60:  if (first.instrument.kind === 'Option') {
```

## Uninstalled Position Change variants

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'MixedActions' -e 'OtherInstrument' -e 'MixedMembers' -e 'ExplicitlyUnplanned' -e 'VariantNotInstalled' src tests e2e
```

24 lines.

```text
src/coordinators/trade-workflows/record-position-change-options.test.ts:283:  it('should reject a Close Reason on E1 with CloseReasonNotApplicable, and an Expiration mixed with an Execution in one Position Change with VariantNotInstalled', async () => {
src/coordinators/trade-workflows/record-position-change-options.test.ts:294:    expect(mixed.kind).toBe('VariantNotInstalled');
src/coordinators/trade-workflows/record-position-change-options.test.ts:298:  it('should reject an Expiration naming a contract other than the held one (another strike, another expiration) with VariantNotInstalled OtherInstrument, writing nothing', async () => {
src/coordinators/trade-workflows/record-position-change-options.test.ts:309:      expect(result).toEqual({ kind: 'VariantNotInstalled', variants: ['OtherInstrument'] });
src/coordinators/trade-workflows/record-position-change.ts:35:  readonly intent: { readonly kind: 'ServesPlannedLeg'; readonly plannedLegId: string } | { readonly kind: 'ExplicitlyUnplanned' };
src/coordinators/trade-workflows/record-position-change.ts:131:  | { readonly kind: 'VariantNotInstalled'; readonly variants: readonly UninstalledVariant[] }
src/coordinators/trade-workflows/record-position-change.ts:206:// A Position Change mixing Buys and Sells (A76), other Instruments and ExplicitlyUnplanned intent
src/coordinators/trade-workflows/record-position-change.ts:209:export type UninstalledVariant = 'MixedActions' | 'OtherInstrument' | 'ExplicitlyUnplanned' | 'MultipleTrades' | 'MixedMembers';
src/coordinators/trade-workflows/record-position-change.ts:224:  if (executions.length < command.members.length && command.members.length > 1) variants.add('MixedMembers');
src/coordinators/trade-workflows/record-position-change.ts:225:  if (new Set(executions.map((m) => m.action)).size > 1) variants.add('MixedActions');
src/coordinators/trade-workflows/record-position-change.ts:227:    if (member.intent.kind !== 'ServesPlannedLeg') variants.add('ExplicitlyUnplanned');
src/coordinators/trade-workflows/record-position-change.ts:418:  if (variants.length > 0 || !installed(executionMembers)) return { kind: 'VariantNotInstalled', variants };
src/coordinators/trade-workflows/record-position-change.ts:456:    return { kind: 'VariantNotInstalled', variants: ['OtherInstrument'] };
src/coordinators/trade-workflows/record-position-change.test.ts:374:  it('should reject a Buy mixed with a Sell, another Instrument, ExplicitlyUnplanned intent, or a second Trade with VariantNotInstalled', async () => {
src/coordinators/trade-workflows/record-position-change.test.ts:379:      [command(ref, 1, [member, { ...member, action: 'Sell' }]), 'MixedActions'],
src/coordinators/trade-workflows/record-position-change.test.ts:380:      [command(ref, 1, [{ ...member, instrument: { kind: 'Stock', symbol: 'ABC' } }]), 'OtherInstrument'],
src/coordinators/trade-workflows/record-position-change.test.ts:381:      [command(ref, 1, [{ ...member, instrument: { kind: 'Option', symbol: 'XYZ', root: 'XYZ', expiration: '2026-11-20', right: 'Call', strike: '55', multiplier: 100 } }]), 'OtherInstrument'],
src/coordinators/trade-workflows/record-position-change.test.ts:382:      [command(ref, 1, [{ ...member, intent: { kind: 'ExplicitlyUnplanned' } }]), 'ExplicitlyUnplanned'],
src/coordinators/trade-workflows/record-position-change.test.ts:389:      expect(await ref.stack.tradeWorkflows.recordPositionChange(attempt)).toEqual({ kind: 'VariantNotInstalled', variants: [variant] });
src/coordinators/trade-workflows/record-position-change.test.ts:460:      expect(['Rejected', 'VariantNotInstalled', 'Conflict']).toContain(result.kind);
src/modules/trade-record/records.ts:113:  // VariantNotInstalled, so Trade Record stores what it is given.
tests/integration/d7/rejections.test.ts:136:    expect(mixed).toEqual({ kind: 'VariantNotInstalled', variants: ['MixedMembers'] });
tests/integration/d2/rejections.test.ts:20:  it('should reject the invalid members and blank answers together, a Sell as VariantNotInstalled, and a repeat as Conflict, with the stores unchanged except for the one accepted submission', async () => {
tests/integration/d2/rejections.test.ts:53:    expect(await app.TradeWorkflows.recordPositionChange(mixed)).toEqual({ kind: 'VariantNotInstalled', variants: ['MixedActions'] });
```

## Catalog manifest and installed Strategies

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'D7_CATALOG_MANIFEST' -e 'CATALOG_MANIFEST' -e "strategies: \[" src tools tests
```

118 lines.

```text
src/ui/screens/PlanForm.test.tsx:77:      capabilities: { ...base.capabilities, strategies: ['strategy.cash-secured-put', 'strategy.long-stock'] },
src/ui/screens/PlanForm.test.tsx:546:    capabilities: { ...base.capabilities, strategies: [...strategies.map((s) => s.productKey), 'strategy.long-stock'] },
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:3:import { D6_CATALOG_MANIFEST } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:16:  await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:247:    await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:263:    await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:279:      await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-workflows/record-sale-plan-exit.test.ts:335:      await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-workflows/confirm-plan-options.test.ts:3:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-workflows/confirm-plan-options.test.ts:11:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/trade-workflows/record-position-change-options.test.ts:6:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-workflows/record-position-change-options.test.ts:54:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/workspace/restore.ts:24:  D7_CATALOG_MANIFEST,
src/coordinators/workspace/restore.ts:328:  const catalogRestore = prepareCatalogRestore({ manifest: D7_CATALOG_MANIFEST });
src/coordinators/workspace/restore.ts:567:    const catalogSeed = prepareSeed((await collect(staged, 'catalog')) as unknown as CatalogRecord[], D7_CATALOG_MANIFEST, deps.ids);
src/coordinators/workspace/workspace.ts:8:import { D7_CATALOG_MANIFEST, prepareSeed, type ReferenceCatalog } from '../../modules/reference-catalog/index.ts';
src/coordinators/workspace/workspace.ts:344:            catalog: { manifestVersion: D7_CATALOG_MANIFEST.version, additions: outcome.seeds.catalog },
src/coordinators/workspace/workspace.ts:356:        const catalog = await deps.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/workspace/workspace.ts:367:            catalog: seedReceipt(D7_CATALOG_MANIFEST.version, catalog),
src/coordinators/workspace/workspace.ts:378:      const catalogSeed = prepareSeed([], D7_CATALOG_MANIFEST, deps.ids);
src/coordinators/workspace/workspace.ts:398:          catalog: { manifestVersion: D7_CATALOG_MANIFEST.version, additions: catalogSeed.records.map((r) => r.productKey) },
src/coordinators/trade-workflows/record-position-change.test.ts:6:import { D6_CATALOG_MANIFEST } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-workflows/record-position-change.test.ts:560:  await ref.stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/workspace/migration.ts:12:  D7_CATALOG_MANIFEST,
src/coordinators/workspace/migration.ts:129:  const catalogSeed = prepareSeed(await all<CatalogRecord>(records, 'catalog'), D7_CATALOG_MANIFEST, ids);
src/coordinators/workspace/migration.ts:144:  const catalog = await validateCatalog(records, D7_CATALOG_MANIFEST);
src/coordinators/trade-workflows/record-expiration-reason.test.ts:4:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-workflows/record-expiration-reason.test.ts:22:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/workspace/workspace.test.ts:427:      strategies: ['strategy.long-stock', 'strategy.long-call', 'strategy.long-put', 'strategy.cash-secured-put'],
src/coordinators/workspace/capabilities.ts:131:    strategies: ['strategy.long-stock', 'strategy.long-call', 'strategy.long-put', 'strategy.cash-secured-put'],
src/coordinators/daily-review/exit-carry.test.ts:2:import { D6_CATALOG_MANIFEST } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/exit-carry.test.ts:14:  await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/workspace/backup.ts:9:import { D7_CATALOG_MANIFEST } from '../../modules/reference-catalog/index.ts';
src/coordinators/workspace/backup.ts:49:  6: { catalog: D7_CATALOG_MANIFEST.version, journal: D5_JOURNAL_MANIFEST.version },
src/coordinators/workspace/backup.ts:50:  7: { catalog: D7_CATALOG_MANIFEST.version, journal: D5_JOURNAL_MANIFEST.version },
src/coordinators/workspace/backup.ts:52:  8: { catalog: D7_CATALOG_MANIFEST.version, journal: D5_JOURNAL_MANIFEST.version },
src/coordinators/daily-review/day.test.ts:7:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/day.test.ts:27:  if (seed) await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/daily-review/decisions.test.ts:4:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/decisions.test.ts:143:    await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/daily-review/settlement.test.ts:4:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/settlement.test.ts:38:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/daily-review/order.test.ts:5:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/order.test.ts:23:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/daily-review/settle-later.test.ts:4:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/settle-later.test.ts:27:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/daily-review/owed-requires.test.ts:2:import { D6_CATALOG_MANIFEST } from '../../modules/reference-catalog/index.ts';
src/coordinators/daily-review/owed-requires.test.ts:14:  await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-views/closed-views.test.ts:5:import { D6_CATALOG_MANIFEST } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-views/closed-views.test.ts:97:  await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
src/coordinators/trade-views/replay-trade.test.ts:7:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-views/replay-trade.test.ts:28:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/trade-views/replay-trade.test.ts:342:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/trade-views/option-views.test.ts:7:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-views/option-views.test.ts:44:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/coordinators/trade-views/provisional.test.ts:9:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/trade-views/provisional.test.ts:46:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/app/bench-generator.ts:12:import { D7_CATALOG_MANIFEST, prepareSeed } from '../modules/reference-catalog/index.ts';
src/app/bench-generator.ts:409:  const seeded = prepareSeed([], D7_CATALOG_MANIFEST, { next: () => `cat-${pad(++catalogNumber, 3)}` });
src/app/bench-generator.ts:1312:      seedManifestVersions: { catalog: D7_CATALOG_MANIFEST.version, journal: D6_JOURNAL_MANIFEST.version },
src/coordinators/valuation/option-attention.test.ts:4:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../modules/reference-catalog/index.ts';
src/coordinators/valuation/option-attention.test.ts:31:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
src/modules/reference-catalog/option-strategies.test.ts:2:import { createReferenceCatalog, D6_CATALOG_MANIFEST, D7_CATALOG_MANIFEST } from './index.ts';
src/modules/reference-catalog/option-strategies.test.ts:15:    await c.seedDefaults(D6_CATALOG_MANIFEST);
src/modules/reference-catalog/option-strategies.test.ts:23:    expect(await c.seedDefaults(D7_CATALOG_MANIFEST)).toEqual({
src/modules/reference-catalog/option-strategies.test.ts:30:    expect(D7_CATALOG_MANIFEST.version).toBe(3);
src/modules/reference-catalog/option-strategies.test.ts:46:    expect(await c.seedDefaults(D7_CATALOG_MANIFEST)).toEqual({
src/modules/reference-catalog/option-strategies.test.ts:57:    await c.seedDefaults(D7_CATALOG_MANIFEST);
src/modules/reference-catalog/manifest.ts:11:export const D1_CATALOG_MANIFEST: CatalogSeedManifest = {
src/modules/reference-catalog/manifest.ts:13:  strategies: [
src/modules/reference-catalog/manifest.ts:23:export const D6_CATALOG_MANIFEST: CatalogSeedManifest = {
src/modules/reference-catalog/manifest.ts:25:  strategies: D1_CATALOG_MANIFEST.strategies,
src/modules/reference-catalog/manifest.ts:36:export const D7_CATALOG_MANIFEST: CatalogSeedManifest = {
src/modules/reference-catalog/manifest.ts:38:  strategies: [
src/modules/reference-catalog/manifest.ts:39:    ...D6_CATALOG_MANIFEST.strategies,
src/modules/reference-catalog/manifest.ts:44:  closeReasons: D6_CATALOG_MANIFEST.closeReasons,
src/modules/reference-catalog/option-section.test.ts:4:import { D7_CATALOG_MANIFEST, prepareSeed, validateSection, type CatalogRecord, type StrategyRecord } from './index.ts';
src/modules/reference-catalog/option-section.test.ts:7:  const seed = prepareSeed([], D7_CATALOG_MANIFEST, sequentialIds('seed'));
src/modules/reference-catalog/option-section.test.ts:15:    const clean = await validateSection(recordSourceOf({ catalog: strategies }), D7_CATALOG_MANIFEST);
src/modules/reference-catalog/option-section.test.ts:31:    const result = await validateSection(recordSourceOf({ catalog: records }), D7_CATALOG_MANIFEST);
src/modules/reference-catalog/catalog.test.ts:2:import { createReferenceCatalog, D1_CATALOG_MANIFEST } from './index.ts';
src/modules/reference-catalog/catalog.test.ts:14:    const result = await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/catalog.test.ts:36:    await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/catalog.test.ts:41:    expect(await c.seedDefaults(D1_CATALOG_MANIFEST)).toEqual({
src/modules/reference-catalog/catalog.test.ts:56:    await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/catalog.test.ts:63:      strategies: [
src/modules/reference-catalog/catalog.test.ts:81:    const results = await Promise.all([c.seedDefaults(D1_CATALOG_MANIFEST), c.seedDefaults(D1_CATALOG_MANIFEST)]);
src/modules/reference-catalog/catalog.test.ts:105:    expect(await c.seedDefaults(D1_CATALOG_MANIFEST)).toEqual({ kind: 'Conflict' });
src/modules/reference-catalog/catalog.test.ts:115:    await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/catalog.test.ts:220:    await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/catalog.test.ts:265:    await setup.catalog.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/restore.test.ts:6:import { D7_CATALOG_MANIFEST } from './manifest.ts';
src/modules/reference-catalog/restore.test.ts:20:const workspace = (): Record<string, unknown>[] => structuredClone(exportWorkspaceSection(stores['meta']!.records, { catalog: D7_CATALOG_MANIFEST.version, journal: 5 }).records) as Record<string, unknown>[];
src/modules/reference-catalog/restore.test.ts:22:const preparation = prepareRestore({ manifest: D7_CATALOG_MANIFEST });
src/modules/reference-catalog/close-reasons.test.ts:2:import { createReferenceCatalog, D1_CATALOG_MANIFEST, D6_CATALOG_MANIFEST } from './index.ts';
src/modules/reference-catalog/close-reasons.test.ts:20:    await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/close-reasons.test.ts:28:    expect(await c.seedDefaults(D6_CATALOG_MANIFEST)).toEqual({
src/modules/reference-catalog/close-reasons.test.ts:49:    expect(await c.seedDefaults(D6_CATALOG_MANIFEST)).toEqual({
src/modules/reference-catalog/close-reasons.test.ts:62:    await c.seedDefaults(D1_CATALOG_MANIFEST);
src/modules/reference-catalog/close-reasons.test.ts:63:    await c.seedDefaults(D6_CATALOG_MANIFEST);
src/modules/reference-catalog/index.ts:5:export { D1_CATALOG_MANIFEST, D6_CATALOG_MANIFEST, D7_CATALOG_MANIFEST, type CatalogSeedManifest } from './manifest.ts';
src/modules/reference-catalog/section.test.ts:5:  D1_CATALOG_MANIFEST,
src/modules/reference-catalog/section.test.ts:6:  D6_CATALOG_MANIFEST,
src/modules/reference-catalog/section.test.ts:25:  const seed = prepareSeed([], D1_CATALOG_MANIFEST, sequentialIds('seed'));
src/modules/reference-catalog/section.test.ts:39:    const result = await validateSection(recordSourceOf({ catalog: seededCatalog() }), D1_CATALOG_MANIFEST);
src/modules/reference-catalog/section.test.ts:48:    const seed = prepareSeed([], D1_CATALOG_MANIFEST, sequentialIds('seed'));
src/modules/reference-catalog/section.test.ts:59:    const result = await validateSection(recordSourceOf({ catalog: records }), D1_CATALOG_MANIFEST);
src/modules/reference-catalog/section.test.ts:72:    const seed = prepareSeed([], D6_CATALOG_MANIFEST, sequentialIds('seed'));
src/modules/reference-catalog/section.test.ts:81:    const accepted = await validateSection(recordSourceOf({ catalog: clean }), D6_CATALOG_MANIFEST);
src/modules/reference-catalog/section.test.ts:98:    const result = await validateSection(recordSourceOf({ catalog: records }), D6_CATALOG_MANIFEST);
src/modules/reference-catalog/section.test.ts:108:    const unknown = await validateSection(recordSourceOf({ catalog: [...clean, unseeded] }), D6_CATALOG_MANIFEST);
src/modules/reference-catalog/section.test.ts:124:    const result = await validateSection(recordSourceOf({ catalog: records }), D6_CATALOG_MANIFEST);
tests/support/closed-trade-review-fixture.ts:24:import { D6_CATALOG_MANIFEST } from '../../src/modules/reference-catalog/index.ts';
tests/support/closed-trade-review-fixture.ts:70:  await stack.catalog.seedDefaults(D6_CATALOG_MANIFEST);
tests/support/replay-series-stack.ts:4:import { D7_CATALOG_MANIFEST, type StrategyRecord } from '../../src/modules/reference-catalog/index.ts';
tests/support/replay-series-stack.ts:13:  await stack.catalog.seedDefaults(D7_CATALOG_MANIFEST);
tests/support/position-change-form-facade.ts:7:import { D6_CATALOG_MANIFEST } from '../../src/modules/reference-catalog/index.ts';
tests/support/position-change-form-facade.ts:80:export const closeReasonRecords = D6_CATALOG_MANIFEST.closeReasons!.map((reason, seedOrder) => ({
```

## Schema version keys

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'SCHEMA_VERSION' src tools | grep -v '\.test\.'
```

87 lines.

```text
src/coordinators/workspace/restore.ts:39:import { migrationChain, SCHEMA_VERSION, type LifecycleLock, type RecordSource, type StoreRecord, type WorkspaceStore } from '../../persistence/index.ts';
src/coordinators/workspace/restore.ts:383:    if (header.schemaVersion > SCHEMA_VERSION) return rejectUnlessCancelled([{ code: 'UnsupportedNewerSchema' }]);
src/coordinators/workspace/restore.ts:644:    const steps = Array.from({ length: SCHEMA_VERSION - header.schemaVersion }, (_, i) => ({ from: header.schemaVersion + i, to: header.schemaVersion + i + 1 }));
src/coordinators/workspace/restore.ts:656:    if (header.schemaVersion < SCHEMA_VERSION) warnings.push('OlderSchema');
src/coordinators/workspace/workspace.ts:9:import { SCHEMA_VERSION } from '../../persistence/schema.ts';
src/coordinators/workspace/workspace.ts:206:      schemaVersion: SCHEMA_VERSION,
src/coordinators/workspace/migration.ts:26:  SCHEMA_VERSION,
src/coordinators/workspace/migration.ts:156:      toVersion: SCHEMA_VERSION,
src/coordinators/workspace/migration.ts:185:      toVersion: SCHEMA_VERSION,
src/coordinators/workspace/capabilities.ts:1:import { SCHEMA_VERSION } from '../../persistence/index.ts';
src/coordinators/workspace/capabilities.ts:138:    schemaVersion: SCHEMA_VERSION,
src/coordinators/workspace/capabilities.ts:141:    backupSchemaRange: { formatVersion: BACKUP_FORMAT_VERSION, export: { from: SCHEMA_VERSION, to: SCHEMA_VERSION }, restore: { from: 3, to: SCHEMA_VERSION } },
src/app/bench-generator.ts:13:import { exportLayoutFor, SCHEMA_VERSION, type ExportReadResult, type SessionPolicyIdentity } from '../persistence/index.ts';
src/app/bench-generator.ts:1277:  const layout = exportLayoutFor(SCHEMA_VERSION)!;
src/app/bench-generator.ts:1281:    { key: 'schema', schemaVersion: SCHEMA_VERSION },
src/app/bench-generator.ts:1304:        return { kind: 'Read', binding, schemaVersion: SCHEMA_VERSION, meta, counts };
src/persistence/index.ts:34:export { SCHEMA_VERSION, type SessionPolicyIdentity } from './schema.ts';
src/persistence/persistence.ts:15:  SCHEMA_VERSION,
src/persistence/persistence.ts:266:    meta.put({ key: 'schema', schemaVersion: SCHEMA_VERSION });
src/persistence/persistence.ts:764:        if (Number.isInteger(version) && version >= 1 && version < SCHEMA_VERSION) {
src/persistence/persistence.ts:767:        if (Number.isInteger(version) && version > SCHEMA_VERSION) {
src/persistence/persistence.ts:770:        if (version !== SCHEMA_VERSION) {
src/persistence/persistence.ts:779:        schemaVersion: SCHEMA_VERSION,
src/persistence/schema.ts:9:export const SCHEMA_VERSION = 8;
src/persistence/migrations/index.ts:2:import { SCHEMA_VERSION } from '../schema.ts';
src/persistence/migrations/index.ts:17:  for (let version = fromVersion; version < SCHEMA_VERSION; version++) {
tools/bench-setup.ts:14:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/bench-setup.ts:36:if (dataset.generatorVersion !== BENCH_GENERATOR_VERSION || dataset.schemaVersion !== SCHEMA_VERSION) {
tools/bench-setup.ts:37:  problems.push(`the dataset is for generator ${dataset.generatorVersion}, schema ${dataset.schemaVersion}; this source is generator ${BENCH_GENERATOR_VERSION}, schema ${SCHEMA_VERSION}`);
tools/bench-setup.ts:80:const stamp: BenchStamp = { generatorVersion: BENCH_GENERATOR_VERSION, schemaVersion: SCHEMA_VERSION };
tools/verify-fixtures.ts:10:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/verify-fixtures.ts:80:for (const schema of missingFixtureSchemas(fixtures, SCHEMA_VERSION)) {
tools/verify-fixtures.ts:91:  if (dump.schemaVersion > SCHEMA_VERSION) {
tools/verify-fixtures.ts:92:    problems.push(`${name}: schema ${dump.schemaVersion} is newer than this release's ${SCHEMA_VERSION}`);
tools/verify-fixtures.ts:105:  if (dump.schemaVersion < SCHEMA_VERSION && (migration?.fromVersion !== dump.schemaVersion || migration.toVersion !== SCHEMA_VERSION)) {
tools/verify-fixtures.ts:106:    problems.push(`${name}: opening did not migrate it from schema ${dump.schemaVersion} to ${SCHEMA_VERSION}`);
tools/verify-fixtures.ts:109:  if (dump.schemaVersion === SCHEMA_VERSION && migration !== undefined) {
tools/verify-fixtures.ts:110:    problems.push(`${name}: opening migrated a Workspace already at schema ${SCHEMA_VERSION}`);
tools/verify-fixtures.ts:234:console.log(`verify:fixtures OK: ${fixtures.join(', ')} open Ready at schema ${SCHEMA_VERSION} with views equal to their snapshots`);
tools/verify-capabilities.ts:15:import { createInProcessLifecycleLock, exportLayoutFor, SCHEMA_VERSION } from '../src/persistence/index.ts';
tools/verify-capabilities.ts:71:if (app.capabilities.schemaVersion !== SCHEMA_VERSION) {
tools/verify-capabilities.ts:72:  problems.push(`manifest names schema version ${app.capabilities.schemaVersion}, but this release writes ${SCHEMA_VERSION}`);
tools/verify-capabilities.ts:78:if (range.export.from !== SCHEMA_VERSION || range.export.to !== SCHEMA_VERSION) {
tools/verify-capabilities.ts:79:  problems.push(`manifest exports schemas ${range.export.from} through ${range.export.to}, but this release writes only ${SCHEMA_VERSION}`);
tools/verify-capabilities.ts:81:if (range.restore.from !== 3 || range.restore.to !== SCHEMA_VERSION) {
tools/verify-capabilities.ts:82:  problems.push(`manifest restores schemas ${range.restore.from} through ${range.restore.to}, not 3 through ${SCHEMA_VERSION} (Q14)`);
tools/verify-releases.ts:9:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/verify-releases.ts:41:if (schemas.current !== SCHEMA_VERSION) problems.push(`current: reports schema ${schemas.current}, expected ${SCHEMA_VERSION}`);
tools/bench-generate.ts:17:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/bench-generate.ts:47:if (smokeSessions === undefined && onDisk && rowsAreFromGenerator(recordedRows, sha256(onDisk)) && recorded?.generatorVersion === BENCH_GENERATOR_VERSION && recorded.schemaVersion === SCHEMA_VERSION && recorded.artifact?.fileDigest === sha256(onDisk)) {
tools/bench-generate.ts:48:  console.log(`bench:generate OK: reusing ${path.relative(process.cwd(), ARTIFACT_FILE)} (generator ${BENCH_GENERATOR_VERSION}, schema ${SCHEMA_VERSION}, ${onDisk.length} bytes)`);
tools/bench-generate.ts:51:console.log(`bench:generate: generating for generator ${BENCH_GENERATOR_VERSION}, schema ${SCHEMA_VERSION}${smokeSessions === undefined ? '' : ` (smoke, ${smokeSessions} sessions)`}`);
tools/bench-generate.ts:71:  schemaVersion: SCHEMA_VERSION,
tools/bench-generate.ts:105:const rows = { generatorVersion: BENCH_GENERATOR_VERSION, schemaVersion: SCHEMA_VERSION, writer: BENCH_ROWS_WRITER, artifactFileDigest: sha256(file), ...expected.openRows! };
tools/bench-partial.ts:12:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/bench-partial.ts:90:  const mismatch = schemaMismatch(storedSchema, SCHEMA_VERSION);
tools/bench-partial.ts:126:  // Read from the snapshot's stored schema record (equal to SCHEMA_VERSION, or the tool refused above).
tools/bench-run.ts:34:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/bench-run.ts:93:if (!partial && (stamp?.generatorVersion !== BENCH_GENERATOR_VERSION || stamp.schemaVersion !== SCHEMA_VERSION)) {
tools/bench-run.ts:103:  const mismatch = schemaMismatch(dataset['schemaVersion'], SCHEMA_VERSION);
tools/fixtures-freeze.ts:21:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/fixtures-freeze.ts:36:if (flag < 0 || schema !== SCHEMA_VERSION) {
tools/fixtures-freeze.ts:37:  console.error(`fixtures:freeze: --schema must be the current schema version, ${SCHEMA_VERSION}`);
tools/fixtures-freeze.ts:565:const dump: WorkspaceDump = { schemaVersion: SCHEMA_VERSION, generatorVersion: GENERATOR_VERSION, asOf: AS_OF, databases: await dumpDatabases(factory) };
tools/fixtures-freeze.ts:566:const views = await viewsOf(app, SCHEMA_VERSION, AS_OF);
tools/fixtures-freeze.ts:570:console.log(`fixtures:freeze OK: ${dir} (schema ${SCHEMA_VERSION}, ${plans.length} Planned and ${openTrades.length + 2} Open and 2 Closed stock Trades plus 5 option Trades, ${accounts.length} Accounts)`);
tools/verify-capacity.ts:7:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
tools/verify-capacity.ts:17:if (basis.schemaVersion !== SCHEMA_VERSION) {
tools/verify-capacity.ts:18:  problems.push(`basis measured at schema version ${basis.schemaVersion}, current is ${SCHEMA_VERSION}: run npm run measure:capacity:reset-basis`);
tools/verify-capacity.ts:38:console.log(`verify:capacity OK: required quota ${CAPACITY_REQUIREMENT.requiredQuotaBytes} = 3 × ${CAPACITY_REQUIREMENT.projectedWorkspaceBytes}, schema ${SCHEMA_VERSION}`);
tools/fixtures/freeze-seed6.ts:9:import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
tools/fixtures/freeze-seed6.ts:240:  const dump: WorkspaceDump = { schemaVersion: SCHEMA_VERSION, generatorVersion: GENERATOR_VERSION, asOf: AS_OF, databases: await dumpDatabases(factory) };
tools/fixtures/freeze-seed6.ts:241:  const views = await viewsOf(app, SCHEMA_VERSION, AS_OF);
tools/fixtures/freeze-seed6.ts:245:  console.log(`fixtures:freeze OK: ${dir} (schema ${SCHEMA_VERSION}, seeded at Journal manifest 6)`);
tools/capacity/measure-basis.ts:11:import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
tools/capacity/measure-basis.ts:43:    schemaVersion: SCHEMA_VERSION,
tools/fixtures/freeze-provider.ts:12:import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
tools/fixtures/freeze-provider.ts:43:  if (base.schemaVersion !== SCHEMA_VERSION) throw new Error(`${fromName} holds schema ${base.schemaVersion}`);
tools/fixtures/freeze-provider.ts:95:    const dump: WorkspaceDump = { schemaVersion: SCHEMA_VERSION, generatorVersion: GENERATOR_VERSION, asOf: base.asOf, databases: await dumpDatabases(factory) };
tools/fixtures/freeze-provider.ts:100:    const views = withWalkedReflections(await viewsOf(reopened, SCHEMA_VERSION, base.asOf));
tools/fixtures/freeze-provider.ts:104:    console.log(`fixtures:freeze OK: ${dir} (schema ${SCHEMA_VERSION}, ${fromName} plus provider content, databases ${Object.keys(dump.databases).join(', ')})`);
tools/fixtures/freeze-migrated.ts:7:import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
tools/fixtures/freeze-migrated.ts:19:  if (migration?.fromVersion !== fromSchema || migration.toVersion !== SCHEMA_VERSION) throw new Error(`opening did not migrate ${fromSchema} to ${SCHEMA_VERSION}`);
tools/fixtures/freeze-migrated.ts:20:  console.log(`fixtures:freeze migrated: ${fromSchema} to ${SCHEMA_VERSION} into ${migration.databaseName}`);
tools/fixtures/freeze-migrated.ts:21:  const dump: WorkspaceDump = { schemaVersion: SCHEMA_VERSION, generatorVersion: GENERATOR_VERSION, asOf: base.asOf, databases: await dumpDatabases(factory) };
tools/fixtures/freeze-migrated.ts:22:  const views = await viewsOf(app, SCHEMA_VERSION, base.asOf);
tools/fixtures/freeze-migrated.ts:26:  console.log(`fixtures:freeze OK: ${dir} (schema ${SCHEMA_VERSION}, workspace-v${fromSchema} migrated, databases ${Object.keys(dump.databases).join(', ')})`);
```

## One Expiration member

```sh
grep -rn --include='*.ts' --include='*.tsx' -e 'expirationMember' -e 'ExpirationMustSettleAllOpen' -e 'readonly expiration?' src | grep -v '\.test\.'
```

14 lines.

```text
src/ui/calculation-words.ts:127:      case 'ExpirationMustSettleAllOpen':
src/ui/calculation-words.ts:188:export const isExpirationMustSettleAllOpenIssue = (issue: { readonly code: string }): boolean => issue.code === 'ExpirationMustSettleAllOpen';
src/ui/screens/expiration-issues.ts:3:import { isExpirationMustSettleAllOpenIssue, isSettlementTimeInvalidIssue } from '../calculation-words.ts';
src/ui/screens/expiration-issues.ts:16:    if (isExpirationMustSettleAllOpenIssue(issue)) {
src/coordinators/trade-workflows/record-position-change.ts:345:  ExpirationMustSettleAllOpen: 'quantity',
src/coordinators/trade-workflows/record-position-change.ts:362:      ...((finding.reason === 'ExceedsOpenQuantity' || finding.reason === 'ExpirationMustSettleAllOpen') && { available: finding.available }),
src/coordinators/trade-workflows/record-position-change.ts:417:  const expirationMember = command.members.find((m): m is ExpirationMember => m.kind === 'Expiration');
src/coordinators/trade-workflows/record-position-change.ts:435:    ...(expirationMember && { expiration: { economicTime: expirationMember.economicTime, instrument: expirationMember.instrument, quantity: expirationMember.quantity } }),
src/coordinators/trade-workflows/record-position-change.ts:454:  const otherExpiration = expirationMember !== undefined && expirationMember.instrument.kind === 'Option' && !legs.some((l) => instrumentKey(l.instrument) === instrumentKey(expirationMember.instrument));
src/coordinators/trade-workflows/record-position-change.ts:495:  if (expirationMember !== undefined) issues.push(...(await expirationIssues(deps, command, expirationMember, beforeDerived.kind === 'Derived' ? beforeDerived : undefined)));
src/modules/trade-record/records.ts:114:  readonly expiration?: ExpirationFactValue;
src/domain/trade-analysis/derive.ts:174:  readonly expiration?: string;
src/domain/trade-analysis/derive.ts:594:      else findings.push({ ...describedExpiration(step.fact), reason: 'ExpirationMustSettleAllOpen', available: open });
src/domain/calculation-result/index.ts:40:  | (ExpirationDescription & { readonly reason: 'ExpirationMustSettleAllOpen'; readonly available: Rational })
```

## observationRequirements (A363, not de-duplicated)

```sh
grep -rn --include='*.ts' --include='*.tsx' 'observationRequirements' src | grep -v '\.test\.'
```

12 lines.

```text
src/coordinators/daily-review/daily-review.ts:124:  const requirements = derived.flatMap(({ state }) => state.observationRequirements.map((r) => ({ tradeId: state.tradeId, ...r })));
src/coordinators/valuation/held.ts:13:  if (settlement.length === 0 || settlement.some((item) => item.settlementTime.kind !== 'Value') || state.observationRequirements.length > 0) return undefined;
src/coordinators/valuation/value-trade.ts:55:  const required = state.observationRequirements.map((r) => r.instrument);
src/coordinators/valuation/value-trade.ts:74:  if (state.kind !== 'Derived' || state.observationRequirements.length === 0) return undefined;
src/coordinators/valuation/value-trade.ts:81:  return evaluate({ state, observations: state.observationRequirements.map(observationOf) });
src/coordinators/valuation/value-trade.ts:100:    options.withGaps ? session.gaps(state.observationRequirements.map((r) => ({ instrumentKey: instrumentKey(r.instrument), earliestExposure: r.earliestRelevance }))) : [],
src/domain/trade-analysis/evaluate.ts:112:  // One observation for each Instrument in `state.observationRequirements` (A110); one for an Instrument the Trade does not require is ignored.
src/domain/trade-analysis/evaluate.ts:345:    state.observationRequirements.map((r): [string, Seen] => {
src/domain/trade-analysis/derive.ts:439:  readonly observationRequirements: readonly ObservationRequirement[];
src/domain/trade-analysis/derive.ts:817:function observationRequirementsOf(
src/domain/trade-analysis/derive.ts:1280:    observationRequirements: input.valuationDate === undefined ? [] : observationRequirementsOf(positions, facts, input.valuationDate),
src/domain/trade-analysis/replay-series.ts:448:  const evaluation = evaluate({ state, observations: state.observationRequirements.map((r) => frameFor(r.instrument, session)) });
```

## Second pass over tools, src, e2e, tests and .claude (drafting guide's "Names"), for each removed or repurposed name

### plannedLegOf

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'plannedLegOf' tools src e2e tests .claude
```

22 lines.

```text
src/ui/cockpit/rail/pnl.props.ts:8:import { abs, marksWord, plannedLegOf, watchedOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/pnl.props.ts:31:  const leg = plannedLegOf(view);
src/ui/cockpit/rail/pnl.props.ts:68:  const leg = plannedLegOf(view);
src/ui/cockpit/rail/needs-you.props.ts:9:import { abs, entryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/needs-you.props.ts:41:  const leg = plannedLegOf(view)?.instrument;
src/ui/cockpit/rail/conditions.props.ts:5:import { marksWord, plannedLegOf, underlyingOnly, watchedOf, type PlannedLeg } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/conditions.props.ts:29:  const leg = plannedLegOf(view);
src/ui/cockpit/rail/identity.props.ts:6:import { EXIT_ACTION, plannedLegOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/identity.props.ts:27:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/today.props.ts:9:import { entryOf, heldEntryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf, type Watched } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/today.props.ts:225:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/plan-risk.props.ts:9:import { abs, changeTime, legText, marksWord, measureText, plannedLegOf, storedQuantity, underlyingOnly, watchedOf, type PlannedLeg } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/plan-risk.props.ts:36:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/plan-risk.props.ts:54:  const leg = plannedLegOf(view);
src/ui/cockpit/drawers/plan-risk.props.ts:157:  const leg = plannedLegOf(view);
src/ui/screens/PositionChangeFormBody.tsx:29:import { INCOHERENT_ENTRY_NOTE, plannedLegOf } from './trade-detail/words.ts';
src/ui/screens/PositionChangeFormBody.tsx:314:  const leg = plannedLegOf(view)!;
src/ui/screens/trade-detail/words.ts:25:export const plannedLegOf = (view: Pick<TradeDetailView, 'holdings'>): PlannedLeg | undefined => view.holdings.plannedLegs[0];
src/domain/trade-analysis/derive.ts:958:function plannedLegOf(leg: TradeAnalysisRecord['plan']['legs'][number]): PlannedLeg {
src/domain/trade-analysis/derive.ts:989:    return { ...plannedLegOf(leg), fulfillment };
src/domain/trade-analysis/derive.ts:1210:  if (findings.length > 0) return { kind: 'IncoherentFacts', findings, plannedLegs: record.plan.legs.map(plannedLegOf) };
src/domain/trade-analysis/derive.ts:1225:  if (pathFindings.length > 0) return { kind: 'IncoherentFacts', findings: pathFindings, plannedLegs: record.plan.legs.map(plannedLegOf) };
```

### heldInstrumentOf

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'heldInstrumentOf' tools src e2e tests .claude
```

5 lines.

```text
src/ui/cockpit/rail/needs-you.props.ts:9:import { abs, entryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/rail/needs-you.props.ts:62:  const instrument = heldInstrumentOf(view);
src/ui/cockpit/drawers/today.props.ts:9:import { entryOf, heldEntryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf, type Watched } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/today.props.ts:297:  const heldInstrument = heldInstrumentOf(view);
src/ui/screens/trade-detail/words.ts:36:export const heldInstrumentOf = (view: Pick<TradeDetailView, 'holdings'>): Instrument | undefined => watchedOf(view).find((w) => w.standing !== 'UnderlyingOnly')?.instrument;
```

### heldEntryOf

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'heldEntryOf' tools src e2e tests .claude
```

3 lines.

```text
src/ui/cockpit/drawers/today.props.ts:9:import { entryOf, heldEntryOf, heldInstrumentOf, plannedLegOf, underlyingOnly, watchedOf, type Watched } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/today.props.ts:295:  const held = heldEntryOf(evaluation);
src/ui/screens/trade-detail/words.ts:43:export const heldEntryOf = (evaluation: Pick<OpenTradeDetail['current']['evaluation'], 'instruments'>): OpenTradeDetail['current']['evaluation']['instruments'][number] | undefined =>
```

### storedQuantity

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'storedQuantity' tools src e2e tests .claude
```

3 lines.

```text
src/ui/cockpit/drawers/plan-risk.props.ts:9:import { abs, changeTime, legText, marksWord, measureText, plannedLegOf, storedQuantity, underlyingOnly, watchedOf, type PlannedLeg } from '../../screens/trade-detail/words.ts';
src/ui/cockpit/drawers/plan-risk.props.ts:158:  const planned = leg ? storedQuantity(leg) : '';
src/ui/screens/trade-detail/words.ts:50:export const storedQuantity = (leg: Pick<PlannedLeg, 'side' | 'instrument' | 'plannedQuantity'>): string =>
```

### plannedTotalOf

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'plannedTotalOf' tools src e2e tests .claude
```

3 lines.

```text
src/coordinators/trade-views/trade-views.ts:449:const plannedTotalOf = (legs: readonly { readonly instrument: { readonly kind: string }; readonly side: string; readonly plannedQuantity: Rational }[]) =>
src/coordinators/trade-views/trade-views.ts:563:    plannedQuantity: plannedTotalOf(derived.plannedLegs),
src/coordinators/trade-views/trade-views.ts:623:    plannedQuantity: plannedTotalOf(holdings.plannedLegs),
```

### isBullish

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'isBullish' tools src e2e tests .claude
```

5 lines.

```text
src/ui/screens/option-words.ts:23:export const isBullish = (role: { readonly right: 'Call' | 'Put'; readonly side: 'Long' | 'Short' }): boolean => (role.right === 'Call') === (role.side === 'Long');
src/ui/screens/option-words.ts:31:): 'below' | 'above' => ((kind === 'UnderlyingPrice' ? isBullish(leg) : leg.side === 'Long') === (role === 'Stop') ? 'below' : 'above');
src/ui/screens/PlanForm.tsx:18:import { conditionDirection, isBullish } from './option-words.ts';
src/ui/screens/PlanForm.tsx:198:        setIssues([...describeIssues(wrong, definition, [], { bullish: isBullish(submitted), short: submitted.side === 'Short' }), ...missing]);
src/ui/screens/PlanForm.tsx:250:          submitted && { bullish: isBullish(submitted), short: submitted.side === 'Short' },
```

### conditionDirection

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'conditionDirection' tools src e2e tests .claude
```

22 lines.

```text
src/ui/cockpit/rail/conditions.props.ts:4:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/rail/conditions.props.ts:31:  const word = conditionDirection(condition.role, condition.kind, { right: leg.instrument.right, side: leg.side });
src/ui/cockpit/replay/session-words.props.ts:6:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/replay/session-words.props.ts:46:// is not. The side the Underlying is still on is the opposite of the side its trigger lies on (conditionDirection).
src/ui/cockpit/replay/session-words.props.ts:54:  const side = conditionDirection(role, 'UnderlyingPrice', leg) === 'below' ? 'above' : 'below';
src/ui/cockpit/replay/readout.props.ts:8:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/replay/readout.props.ts:163:  const direction = conditionDirection(condition.role, condition.priceOf === 'Option' ? 'StructureValue' : 'UnderlyingPrice', { right, side: leg.side });
src/ui/cockpit/drawers/today.props.ts:8:import { conditionDirection } from '../../screens/option-words.ts';
src/ui/cockpit/drawers/today.props.ts:248:      ? conditionDirection(condition.role, condition.kind, { right: leg.instrument.right, side: leg.side }) === 'below'
src/ui/cockpit/drawers/plan-risk.props.ts:8:import { conditionDirection, contractCount, exerciseIntentText } from '../../screens/option-words.ts';
src/ui/cockpit/drawers/plan-risk.props.ts:30:    const direction = conditionDirection(role, condition.kind, option);
src/ui/screens/PlanCheck.tsx:6:import { conditionDirection } from './option-words.ts';
src/ui/screens/PlanCheck.tsx:23:  const direction = conditionDirection(condition.role, priceOf, { right: option?.right ?? 'Call', side: leg.side });
src/ui/screens/now-box.props.ts:10:import { conditionDirection } from './option-words.ts';
src/ui/screens/now-box.props.ts:138:    const below = (option && condition ? conditionDirection(line, condition.kind, option) : STOCK_SIDE[line]) === 'below';
src/ui/screens/option-words.ts:27:export const conditionDirection = (
src/ui/screens/PlanForm.tsx:18:import { conditionDirection, isBullish } from './option-words.ts';
src/ui/screens/PlanForm.tsx:193:          const wrong = conditionDirection(role, 'StructureValue', submitted) === 'below' ? order >= 0 : order <= 0;
src/ui/screens/PlanForm.tsx:405:          {input('stop', option ? `Stop (${underlying} at or ${conditionDirection('Stop', 'UnderlyingPrice', option)})` : 'Stop', 'decimal')}
src/ui/screens/PlanForm.tsx:406:          {option && input('stopOption', `Stop (option price at or ${conditionDirection('Stop', 'StructureValue', option)})`, 'decimal')}
src/ui/screens/PlanForm.tsx:407:          {input('target', option ? `Target (${underlying} at or ${conditionDirection('Target', 'UnderlyingPrice', option)})` : 'Target', 'decimal')}
src/ui/screens/PlanForm.tsx:408:          {option && input('targetOption', `Target (option price at or ${conditionDirection('Target', 'StructureValue', option)})`, 'decimal')}
```

### matchesShape

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'matchesShape' tools src e2e tests .claude
```

5 lines.

```text
src/modules/trade-record/section.ts:2:import { exerciseIntentApplies, matchesShape, type StrategyShape } from '../../domain/strategy/index.ts';
src/modules/trade-record/section.ts:143:  if (!matchesShape(record.plan.legs, shape)) return [{ code: 'PlanShapeMismatch', tradeId }];
src/domain/trade-analysis/plan.ts:1:import { exerciseIntentApplies, matchesShape, type StrategyShape } from '../strategy/index.ts';
src/domain/trade-analysis/plan.ts:236:  const shapeMismatch = !matchesShape(plan.legs, input.strategyShape);
src/domain/strategy/index.ts:25:export function matchesShape(legs: readonly ShapedLeg[], shape: StrategyShape): boolean {
```

### expiresOnReviewDate

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -w 'expiresOnReviewDate' tools src e2e tests .claude
```

16 lines.

```text
src/ui/screens/MarksStep.test.tsx:339:    const expiring = { ...TC, expiresOnReviewDate: true as const };
src/ui/screens/MarksStep.test.tsx:2012:    renderReview(cardFacade(review({ families: [family, { family: 'Trades', trades: [{ ...TA, expiresOnReviewDate: true as const }, TF, TC] }] })));
src/ui/screens/review-attention.test.ts:93:    expect(labelsOf(trade({ band: 'EvidenceLimited', expiresOnReviewDate: true, progress: marksPanel(false) }))).toEqual(['Expires today · Marks needed']);
src/ui/screens/review-attention.ts:15:type LabelledTrade = Pick<WalkedTrade, 'band' | 'meter' | 'progress' | 'expiresOnReviewDate' | 'reasons' | 'basis'>;
src/ui/screens/review-attention.ts:30:      { label: trade.expiresOnReviewDate ? 'Expires today · Marks needed' : 'Marks needed', reason: missing },
src/ui/screens/MarksStep.tsx:460:    const expiresOnReviewDate = holdersOf(heldReview.review, key).some((tradeId) => walkedTrades.some((trade) => trade.tradeId === tradeId && trade.expiresOnReviewDate));
src/ui/screens/MarksStep.tsx:461:    const answer = checkMarkSlip({ instrument: instrumentOf(key.instrumentKey), entry, lastMark: previousMark(model, key.instrumentKey), expiresOnReviewDate });
src/ui/screens/MarksStep.tsx:660:      {walkedTrades.some((trade) => trade.expiresOnReviewDate) && <p>Expired worth nothing: enter 0.</p>}
src/coordinators/daily-review/day.test.ts:369:    const expires = Object.fromEntries(walk.trades.map((trade) => [trade.tradeId, trade.expiresOnReviewDate]));
src/coordinators/daily-review/types.ts:78:  readonly expiresOnReviewDate?: true;
src/coordinators/daily-review/daily-review.ts:705:        ...(valuation?.state.positions.some(({ contractStatus }) => contractStatus === 'DueToday') && { expiresOnReviewDate: true as const }),
src/domain/mark-slip/mark-slip.ts:51:// expiresOnReviewDate: the contract expires on the Review Date, where the grid has asked for 0, so a zero is not asked about again (W111).
src/domain/mark-slip/mark-slip.ts:52:export function checkMarkSlip(input: { instrument: Instrument; entry: string; lastMark?: string; expiresOnReviewDate?: boolean }, limits: MarkSlipLimits = MARK_SLIP_LIMITS): MarkSlipAnswer {
src/domain/mark-slip/mark-slip.ts:60:  if (entry.value.numerator === 0n) return input.expiresOnReviewDate ? { kind: 'Pass' } : { kind: 'WorthNothing' }
src/domain/mark-slip/mark-slip.test.ts:46:    expect(checkMarkSlip({ instrument: option, entry: '0.00', lastMark: '0.45', expiresOnReviewDate: true })).toEqual({ kind: 'Pass' })
src/domain/mark-slip/mark-slip.test.ts:47:    expect(checkMarkSlip({ instrument: option, entry: '0.00', lastMark: '0.45', expiresOnReviewDate: false })).toEqual({ kind: 'WorthNothing' })
```

### PositionChangeChange and its single expiration

```sh
grep -rn --include='*.ts' --include='*.tsx' --include='*.md' --include='*.sh' --include='*.js' -e 'PositionChangeChange' -e '\.expiration?\.' -e 'change\.expiration' tools src e2e tests .claude
```

```text
src/modules/trade-record/option-section.test.ts:56:    const value = change.execution ?? change.expiration!;
src/modules/trade-record/option-section.test.ts:66:      : { factId: memberId, kind: 'Expiration', recordedSequence: ++sequence, versions: [{ versionNumber: 1, value: change.expiration! }] };
src/modules/trade-record/close.test.ts:6:import { createTradeRecord, type ExecutionFactValue, type PositionChangeChange, type TradeDocument, type TradeFact, type TradeRecord, type TradeSummary } from './index.ts';
src/modules/trade-record/close.test.ts:95:function sell(executions: readonly ExecutionFactValue[], expectedFactRevision: number, closeReasonId?: string, tradeId = 'trade-1'): PositionChangeChange {
src/modules/trade-record/trade-record.ts:30:import type { CloseReasonFact, ConfirmPlanChange, PlanFactValue, PositionChangeChange, PositionChangeFactValue, TradeDocument, TradeFact } from './records.ts';
src/modules/trade-record/trade-record.ts:309:  prepareChange(change: ConfirmPlanChange | PositionChangeChange): Promise<PrepareTradeChangeResult>;
src/modules/trade-record/trade-record.ts:321:  async function preparePositionChange(change: PositionChangeChange): Promise<PrepareTradeChangeResult> {
src/modules/trade-record/trade-record.ts:328:    const memberIds = [...executionIds, ...(change.expiration ? ['candidate:expiration-1'] : [])];
src/modules/trade-record/trade-record.ts:335:    const economicTime = [...change.executions.map((e) => e.economicTime), ...(change.expiration ? [change.expiration.economicTime] : [])].sort(compareInstants)[0]!;
src/modules/trade-record/trade-record.ts:351:      ...(change.expiration
src/modules/trade-record/trade-record.ts:357:              versions: [{ versionNumber: 1, value: change.expiration }],
src/modules/trade-record/option-record.test.ts:6:import { analysisInputOf, createTradeRecord, type ConfirmPlanChange, type ExecutionFactValue, type PositionChangeChange, type TradeDocument } from './index.ts';
src/modules/trade-record/option-record.test.ts:100:const expire = (quantity = '2', economicTime = E_S_TIME): PositionChangeChange => ({
src/modules/trade-record/position-change.test.ts:7:import { createTradeRecord, type ExecutionFactValue, type TradeRecord, type TradeSummary, type PositionChangeChange, type TradeDocument, type TradeFact } from './index.ts';
src/modules/trade-record/position-change.test.ts:152:function change(executions: readonly ExecutionFactValue[], expectedFactRevision = 1, tradeId = 'trade-1'): PositionChangeChange {
src/modules/trade-record/records.ts:106:export interface PositionChangeChange {
src/modules/trade-record/index.ts:5:export type { CloseReasonFact, CloseReasonFactValue, ConfirmPlanChange, ExecutionFactValue, ExpirationFactValue, FactValue, PlanFactValue, PositionChangeChange, PositionChangeFactValue, TradeDocument, TradeFact } from './records.ts';
```
