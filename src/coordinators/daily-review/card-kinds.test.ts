import { describe, expect, it } from 'vitest';
import { derive, type TradeAnalysisRecord } from '../../domain/trade-analysis/index.ts';
import { parseDecimal, Rational } from '../../domain/values/index.ts';
import { reflectionsOwedProgress } from '../../../tests/support/card-progress.ts';
import { closedTradeReviewFixture, TUESDAY_1700 } from '../../../tests/support/closed-trade-review-fixture.ts';
import { rawEditTrade, type ReviewStack } from '../../../tests/support/review-fixture.ts';
import type { GetDailyTradeReviewResult, OpenDailyReviewResult } from './index.ts';

const decimal = (text: string): Rational => {
  const parsed = parseDecimal(text);
  if (!parsed.ok) throw new Error(`not a decimal: ${text}`);
  return parsed.value;
};

function ready(result: OpenDailyReviewResult) {
  if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
  return result;
}

function owedCard(result: GetDailyTradeReviewResult) {
  if (result.kind !== 'ReflectionsOwed') throw new Error(`expected ReflectionsOwed, got ${result.kind}`);
  return result.card;
}

// Tuesday's Review with or without a walk, and the card of one Trade of it.
async function openTuesday(stack: ReviewStack) {
  const review = await stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 });
  if (review.kind !== 'Ready' && review.kind !== 'Empty') throw new Error(`expected Ready or Empty, got ${review.kind}`);
  return review;
}

const cardOf = (stack: ReviewStack, review: Awaited<ReturnType<typeof openTuesday>>, tradeId: string) =>
  stack.dailyReview.getTrade({ reviewDate: review.reviewDate, tradeId, binding: review.binding });

function walkedCard(result: GetDailyTradeReviewResult) {
  if (result.kind !== 'Ready') throw new Error(`expected Ready, got ${result.kind}`);
  return result.trade;
}

describe('owed-reflection cards (A90)', () => {
  it('should return T-M and T-Q as ReflectionsOwed cards: T-M with its Closed summary and its owed Close Review, T-Q with its Open summary and its owed Position Change Reflection, each with its snapshot form and save binding, and neither with an Action form or evaluation', async () => {
    const { stack, trades, debts } = await closedTradeReviewFixture();
    const review = ready(await stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 }));
    const open = (name: 'M' | 'Q') => stack.dailyReview.getTrade({ reviewDate: review.reviewDate, tradeId: trades[name]!, binding: review.binding });
    const debtOf = (name: 'M' | 'Q') => debts.find((debt) => debt.anchor.tradeId === trades[name])!;
    const stored = async (name: 'M' | 'Q'): Promise<TradeAnalysisRecord> => {
      const found = await stack.tradeRecord.getRecord({ tradeId: trades[name]!, projection: 'AnalysisInput' });
      if (found.kind !== 'Found') throw new Error('no Trade');
      return found.projection as TradeAnalysisRecord;
    };

    // T-M: Closed Monday 15:00 with its Close Review deferred, due now.
    const m = owedCard(await open('M'));
    const storedM = await stored('M');
    const derivedM = derive({ record: storedM });
    if (derivedM.kind !== 'Derived') throw new Error('T-M facts are coherent');
    const reasons = await stack.catalog.query({ family: 'CloseReason' });
    if (reasons.kind !== 'Page') throw new Error('no Close Reasons');
    const closeReason = reasons.items[0]!;
    expect(m.tradeId).toBe(trades.M);
    expect(m.underlying).toBe('MNP');
    expect(m.lifecycle).toBe('Closed');
    expect(m.summary).toEqual({
      kind: 'Closed',
      // Bought 100 at 40.00 with a 1.00 fee, sold at 41.00 with a 0.60 fee.
      realizedPnl: decimal('98.40'),
      realizedR: derivedM.realizedR,
      terminalDisposition: { kind: 'Value', value: [{ mechanism: 'Executions', quantity: Rational.of(100n) }] },
      closeReason: { id: closeReason.id, label: closeReason.label },
      closeReviewOutcome: { kind: 'Debt', id: debtOf('M').debtId },
      terminalTime: '2026-10-12T19:00:00Z',
      plannedLegs: expect.any(Array) as unknown,
      stops: expect.any(Array) as unknown,
      targets: expect.any(Array) as unknown,
      plannedReward: expect.any(Object) as unknown,
      plannedR: expect.any(Object) as unknown,
      fills: expect.any(Array) as unknown,
      expirations: [],
    });
    expect(derivedM.realizedR.kind).toBe('Value');
    const debtM = debtOf('M');
    expect(m.reflections).toEqual([
      {
        debtId: debtM.debtId,
        entryType: 'Close Review',
        entryTypeKey: 'entry-type.close-review',
        definition: expect.objectContaining({ id: debtM.definitionId }) as unknown,
        economicTime: debtM.momentTime,
        executions: [expect.objectContaining({ action: 'Sell', quantity: '100', price: '41.00' }) as unknown],
        executionEffects: { [m.reflections[0]!.executions[0]!.factId]: 'Closes' },
        classification: 'Due',
        saveBinding: { debtId: debtM.debtId, debtRevision: debtM.revision, definitionRevision: debtM.definitionId },
      },
    ]);
    expect(m.progress).toEqual(reflectionsOwedProgress(1, 0));

    // T-Q: bought after the close, its Position Change Reflection deferred, not yet due.
    const q = owedCard(await open('Q'));
    const derivedQ = derive({ record: await stored('Q') });
    if (derivedQ.kind !== 'Derived') throw new Error('T-Q facts are coherent');
    expect(q.lifecycle).toBe('Open');
    expect(q.summary).toEqual({
      kind: 'Open',
      position: { kind: 'Stock', direction: 'Long', quantity: Rational.of(100n), price: Rational.of(10n) },
      entryResolution: derivedQ.entryResolution,
    });
    const debtQ = debtOf('Q');
    expect(q.reflections).toEqual([
      {
        debtId: debtQ.debtId,
        entryType: 'Position Change Reflection',
        entryTypeKey: 'entry-type.position-change-reflection',
        definition: expect.objectContaining({ id: debtQ.definitionId }) as unknown,
        economicTime: debtQ.momentTime,
        executions: [expect.objectContaining({ action: 'Buy', quantity: '100', price: '10.00' }) as unknown],
        executionEffects: { [q.reflections[0]!.executions[0]!.factId]: 'Opens' },
        classification: 'DueInReviewAfterNext',
        saveBinding: { debtId: debtQ.debtId, debtRevision: debtQ.revision, definitionRevision: debtQ.definitionId },
      },
    ]);
    expect(q.progress).toEqual(reflectionsOwedProgress(0, 1));

    // Neither card has an Action form or an evaluation.
    for (const card of [m, q]) {
      for (const key of ['form', 'evaluation', 'frame', 'datedLastClose', 'attention']) expect(card).not.toHaveProperty(key);
    }
  }, 60_000);
});

// A Trade bought and sold after the Tuesday close, so it is outside the walk. Its Close Review is completed and the
// exit's own Position Change Reflection is deferred, so it is owed on its own account.
async function closedWithCompletedCloseReview(stack: ReviewStack) {
  const closeReview = await stack.journal.getDefinitions({ latestFor: 'entry-type.close-review' });
  const reasons = await stack.catalog.query({ family: 'CloseReason' });
  if (closeReview.kind !== 'Found' || reasons.kind !== 'Page') throw new Error('no Close Review seed');
  const trade = await stack.confirm({ shares: '100', symbol: 'RST', entry: '10.00', stop: '9.00', target: '12.00', planTime: '2026-10-13T13:00:00Z' });
  await stack.fill(trade, '2026-10-13T20:10:00Z', '100', '10.00');
  const current = await stack.tradeRecord.getRecord({ tradeId: trade.tradeId, projection: 'AnalysisInput' });
  if (current.kind !== 'Found') throw new Error('no Trade');
  const result = await stack.tradeWorkflows.recordPositionChange({
    originTradeId: trade.tradeId,
    trades: [{ tradeId: trade.tradeId, expectedFactRevision: current.factRevision }],
    members: [
      {
        kind: 'Execution',
        tradeId: trade.tradeId,
        action: 'Sell',
        instrument: { kind: 'Stock', symbol: 'RST' },
        intent: { kind: 'ServesPlannedLeg', plannedLegId: trade.plan.legs[0]!.factId },
        quantity: '100',
        price: '11.00',
        fee: '0.60',
        economicTime: '2026-10-13T20:30:00Z',
      },
    ],
    reflection: { kind: 'Defer' },
    closeReasonId: reasons.items[0]!.id,
    // The sale only puts its Close Review off (A312); it is answered afterwards through the Debt.
    closeReview: { kind: 'Defer' },
  });
  if (result.kind !== 'Recorded') throw new Error(`expected Recorded, got ${result.kind}`);
  const closeReviewEntryId = await stack.resolveCloseReview(trade.tradeId, {
    kind: 'Complete',
    form: {
      definitionId: closeReview.definition.id,
      answers: { 'prompt.close-review.take-again': { kind: 'Option', optionId: 'option.close-review.take-again.yes-as-planned' }, 'prompt.close-review.key-lesson': { kind: 'Text', text: 'Size down into earnings.' } },
    },
  });
  return { tradeId: trade.tradeId, closeReviewEntryId: closeReviewEntryId! };
}

describe('Close Review outcome of an owed card (A90)', () => {
  it('should carry the Close Review outcome in the Closed summary of an owed card', async () => {
    const { stack, trades, debts } = await closedTradeReviewFixture({ only: ['M'] });
    const completed = await closedWithCompletedCloseReview(stack);
    const review = await openTuesday(stack);
    const closedSummary = async (tradeId: string) => {
      const card = owedCard(await cardOf(stack, review, tradeId));
      if (card.summary?.kind !== 'Closed') throw new Error('expected a Closed summary');
      return card.summary;
    };

    // T-M's Close Review was deferred: its outcome is that Debt.
    expect((await closedSummary(trades.M!)).closeReviewOutcome).toEqual({ kind: 'Debt', id: debts.find((debt) => debt.anchor.tradeId === trades.M)!.debtId });
    // The other Trade's Close Review is complete; only its exit's reflection is owed.
    expect((await closedSummary(completed.tradeId)).closeReviewOutcome).toEqual({ kind: 'Entry', id: completed.closeReviewEntryId });
  }, 60_000);
});

// The stored Close Review Entry Type now carries another label; its product key is unchanged.
async function relabelCloseReviewEntryType(stack: ReviewStack, label: string): Promise<void> {
  const open = (name: string) =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = stack.factory.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('open failed'));
    });
  const root = await open('tj-root');
  const pointer = await new Promise<{ databaseName: string }>((resolve) => {
    const get = root.transaction('pointer').objectStore('pointer').get('current');
    get.onsuccess = () => resolve(get.result as { databaseName: string });
  });
  root.close();
  const db = await open(pointer.databaseName);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('journalTypes', 'readwrite');
    const store = tx.objectStore('journalTypes');
    const get = store.get('entry-type.close-review');
    get.onsuccess = () => store.put({ ...(get.result as Record<string, unknown>), label });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('update failed'));
  });
  db.close();
}

describe('the closed card Plan and what happened (T95.58, W150)', () => {
  it('should carry on a closed card the Plan leg with its Stop and Target and planned result, and each fill with its price and time, from the facts it already reads', async () => {
    const { stack, trades } = await closedTradeReviewFixture({ only: ['M'] });
    const found = await stack.tradeRecord.getRecord({ tradeId: trades.M!, projection: 'AnalysisInput' });
    if (found.kind !== 'Found') throw new Error('no Trade');
    const stored = found.projection as TradeAnalysisRecord;
    const derived = derive({ record: stored });
    if (derived.kind !== 'Derived') throw new Error('T-M facts are coherent');
    const leg = stored.plan.legs[0]!;

    const card = owedCard(await cardOf(stack, await openTuesday(stack), trades.M!));

    if (card.summary?.kind !== 'Closed') throw new Error('expected a Closed summary');
    expect(card.summary.plannedLegs).toEqual([expect.objectContaining({ side: 'Long', instrument: leg.instrument, plannedQuantity: Rational.of(100n), intendedEntry: derived.plannedLegs[0]!.intendedEntry })]);
    expect(card.summary.stops).toEqual(stored.plan.stops.map(({ kind, price }) => ({ kind, price })));
    expect(card.summary.targets).toEqual(stored.plan.targets.map(({ kind, price }) => ({ kind, price })));
    expect(card.summary.plannedReward).toEqual(derived.baseline.originalPlannedReward);
    expect(card.summary.plannedR).toEqual(derived.baseline.rewardRiskRatio);
    // Bought 100 at 40.00, sold 100 at 41.00 at the terminal time; no expiration.
    expect(card.summary.fills).toEqual([
      { action: 'Buy', quantity: '100', price: '40.00', economicTime: derived.exposureStart },
      { action: 'Sell', quantity: '100', price: '41.00', economicTime: '2026-10-12T19:00:00Z' },
    ]);
    expect(card.summary.expirations).toEqual([]);
  }, 60_000);
});

describe('Close Review outcome by Entry Type key (A90)', () => {
  it('should find the Close Review outcome by its Entry Type key when the Entry Type label differs', async () => {
    const { stack } = await closedTradeReviewFixture({ only: ['M'] });
    const completed = await closedWithCompletedCloseReview(stack);
    await relabelCloseReviewEntryType(stack, 'Closing Reflection');
    const review = await openTuesday(stack);

    const card = owedCard(await cardOf(stack, review, completed.tradeId));

    expect(card.summary).toEqual(expect.objectContaining({ kind: 'Closed', closeReviewOutcome: { kind: 'Entry', id: completed.closeReviewEntryId } }));
  }, 60_000);
});

describe('Close Reason of an owed card (A90)', () => {
  it('should keep an owed card Close Reason identity and the account and strategy labels when the Close Reason cannot be resolved', async () => {
    const { stack, trades } = await closedTradeReviewFixture({ only: ['M'] });
    const before = owedCard(await cardOf(stack, await openTuesday(stack), trades.M!));
    if (before.summary?.kind !== 'Closed' || before.summary.closeReason === undefined) throw new Error('expected a Closed summary with a Close Reason');
    expect(before.labels.account).not.toBe('');

    // The stored Close Reason now names a Catalog record that does not exist.
    type StoredCloseReason = { versions: { value: Record<string, unknown> }[] };
    await rawEditTrade(stack, trades.M!, (trade) => ({
      ...trade,
      closeReasonFacts: (trade['closeReasonFacts'] as StoredCloseReason[]).map((fact) => ({
        ...fact,
        versions: fact.versions.map((version) => ({ ...version, value: { ...version.value, closeReasonId: 'close-reason-gone' } })),
      })),
    }));
    const card = owedCard(await cardOf(stack, await openTuesday(stack), trades.M!));

    expect(card.labels).toEqual(before.labels);
    expect(card.summary).toEqual(expect.objectContaining({ kind: 'Closed', closeReason: { id: 'close-reason-gone', label: '' } }));
  }, 60_000);
});

describe('binding of an owed card (A46, A90)', () => {
  it('should return ReviewChanged for an owed card when its Trade facts or Outstanding Debts change after open', async () => {
    const { stack, trades, debts } = await closedTradeReviewFixture({ only: ['M'] });
    const getCard = (review: Awaited<ReturnType<typeof openTuesday>>) => cardOf(stack, review, trades.M!);

    // The Trade's facts change after open.
    const first = await openTuesday(stack);
    expect((await getCard(first)).kind).toBe('ReflectionsOwed');
    await rawEditTrade(stack, trades.M!, (trade) => ({ ...trade, factRevision: (trade['factRevision'] as number) + 1 }));
    expect(await getCard(first)).toEqual({ kind: 'ReviewChanged' });

    // Its Outstanding Debt is resolved after a later open.
    const second = await openTuesday(stack);
    expect((await getCard(second)).kind).toBe('ReflectionsOwed');
    const debt = debts.find((candidate) => candidate.anchor.tradeId === trades.M)!;
    const declined = await stack.journal.save({ intention: 'ResolveDebt', debtId: debt.debtId, expectedDebtRevision: debt.revision, resolution: { kind: 'Decline' } });
    expect(declined.kind).toBe('Saved');
    expect(await getCard(second)).toEqual({ kind: 'ReviewChanged' });
  }, 60_000);
});

describe('reflections in due-anchor order', () => {
  // The text of the later moment sorts before the earlier one ('.' before 'Z'), so the Journal's index lists the later Debt first.
  async function twoDeferredBuys(earlier: string, later: string) {
    const { stack } = await closedTradeReviewFixture({ only: [] });
    const trade = await stack.confirm({ shares: '100', symbol: 'QST', entry: '10.00', stop: '9.00', target: '12.00', planTime: '2026-10-13T13:00:00Z' });
    await stack.fill(trade, earlier, '50', '10.00', { kind: 'Defer' });
    await stack.fill(trade, later, '50', '10.00', { kind: 'Defer' });
    const indexOrder = (await stack.journal.query({ scope: 'OutstandingDebt' })).debts.map((debt) => debt.dueAnchor);
    expect(indexOrder).toEqual([later, earlier]);
    return { stack, tradeId: trade.tradeId };
  }

  it('should list the reflections of an owed-reflection card in due-anchor order as instants', async () => {
    // Both buys come after the Tuesday cutoff, so the Trade is outside the walk and the Review is Empty with the owed group attached.
    const earlier = '2026-10-13T20:10:00Z';
    const later = '2026-10-13T20:10:00.500Z';
    const { stack, tradeId } = await twoDeferredBuys(earlier, later);
    const review = await stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 });
    if (review.kind !== 'Empty') throw new Error(`expected Empty, got ${review.kind}`);

    const card = owedCard(await stack.dailyReview.getTrade({ reviewDate: review.reviewDate, tradeId, binding: review.binding }));
    expect(card.reflections.map((reflection) => reflection.economicTime)).toEqual([earlier, later]);
  }, 60_000);

  it('should list the reflections of a walked card in due-anchor order as instants', async () => {
    // Both buys come before the Tuesday cutoff, so the Trade is walked.
    const earlier = '2026-10-13T14:00:00Z';
    const later = '2026-10-13T14:00:00.500Z';
    const { stack, tradeId } = await twoDeferredBuys(earlier, later);
    const review = ready(await stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 }));

    const trade = walkedCard(await stack.dailyReview.getTrade({ reviewDate: review.reviewDate, tradeId, binding: review.binding }));
    expect(trade.reflections.map((reflection) => reflection.economicTime)).toEqual([earlier, later]);
  }, 60_000);
});

describe('walked cards (A91, A94)', () => {
  it('should return the Action form and cutoff evaluation of T-N with its current lifecycle Closed and those of T-A with its current lifecycle Open, and neither with an exit route', async () => {
    const { stack, trades } = await closedTradeReviewFixture();
    const review = ready(await stack.dailyReview.open({ date: { kind: 'LatestCompleted' }, asOf: TUESDAY_1700 }));
    const open = (name: 'A' | 'N') => stack.dailyReview.getTrade({ reviewDate: review.reviewDate, tradeId: trades[name]!, binding: review.binding });

    // T-N was sold after the close: the card describes the Position held at the cutoff, and the Trade is now Closed.
    const n = walkedCard(await open('N'));
    expect(n.lifecycle).toBe('Closed');
    expect(n.form.kind).toBe('Saved');
    expect(n.evaluation).toEqual(expect.objectContaining({ openQuantity: { kind: 'Value', value: Rational.of(100n) } }));
    expect(n).not.toHaveProperty('exitRoute');

    // T-A still holds 70 of its 100 shares, and the Review offers no route to exit them (decision 72).
    const a = walkedCard(await open('A'));
    expect(a.lifecycle).toBe('Open');
    expect(a.form.kind).toBe('Saved');
    expect(a.evaluation).toEqual(expect.objectContaining({ openQuantity: { kind: 'Value', value: Rational.of(70n) } }));
    expect(a).not.toHaveProperty('exitRoute');
  }, 60_000);
});
