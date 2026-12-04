import { describe, expect, it } from 'vitest';
import { nyseSessionCalendar } from '../../src/market-data/session-calendar';
import { ExactNumber, fromDecimalString } from '../../src/shared/exact-number';
import {
  diffStopDisciplineDeviationRecords,
  reconcileStopDisciplineEpisodes,
  replayTrade,
} from '../../src/trade-analysis/replay';
import { makeExecution, makeLongStockPlan, ser } from '../helpers/builders';

describe('TradeAnalysis.replay (Continuous Stop-Discipline Episodes — AC-REV-004)', () => {
  it('groups consecutive Holds past Stop into ONE continuous episode with zero daily duplicates, splits separate episodes on recovery, and shrinks/voids on Exit', () => {
    const stopPrice = ser('47.00');
    const execs = [
      makeExecution({
        id: 'b1',
        tradeId: 'trd-axio',
        recordedAt: '2026-11-02T15:00:05.000Z',
      }),
    ];

    const marks = [
      { sessionDate: '2026-11-02', price: ExactNumber.toJSON(fromDecimalString('49.50')) },
      // Episode 1: 3 sessions past Stop (Nov 3 = $46.00, Nov 4 = $45.00 [max overrun $200], Nov 5 = $45.50)
      { sessionDate: '2026-11-03', price: ExactNumber.toJSON(fromDecimalString('46.00')) },
      { sessionDate: '2026-11-04', price: ExactNumber.toJSON(fromDecimalString('45.00')) },
      { sessionDate: '2026-11-05', price: ExactNumber.toJSON(fromDecimalString('45.50')) },
      // Recovery above Stop on Nov 6 ($48.00)
      { sessionDate: '2026-11-06', price: ExactNumber.toJSON(fromDecimalString('48.00')) },
      // Episode 2: Breached again on Nov 9 ($46.50)
      { sessionDate: '2026-11-09', price: ExactNumber.toJSON(fromDecimalString('46.50')) },
    ];

    const actions = [
      { reviewDate: '2026-11-02', action: 'Hold' as const },
      { reviewDate: '2026-11-03', action: 'Hold' as const },
      { reviewDate: '2026-11-04', action: 'Hold' as const },
      { reviewDate: '2026-11-05', action: 'Hold' as const },
      { reviewDate: '2026-11-06', action: 'Hold' as const },
      { reviewDate: '2026-11-09', action: 'Hold' as const },
    ];

    const episodes = reconcileStopDisciplineEpisodes({
      tradeId: 'trd-axio',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: actions,
      calendar: nyseSessionCalendar,
    });

    expect(episodes).toHaveLength(2);
    expect(episodes[0]).toMatchObject({
      episodeFingerprint: 'trd-axio::stop::2026-11-03',
      startSessionDate: '2026-11-03',
      endSessionDate: '2026-11-05',
      sessionCount: 3,
      maxOverrunDisplay: '-$200.00',
    });
    expect(episodes[1]).toMatchObject({
      episodeFingerprint: 'trd-axio::stop::2026-11-09',
      startSessionDate: '2026-11-09',
      endSessionDate: '2026-11-09',
      sessionCount: 1,
      maxOverrunDisplay: '-$50.00',
    });

    // If Nov 9 is switched to Exit, Episode 2 vanishes cleanly (voidable on reconciliation)
    const afterExit = reconcileStopDisciplineEpisodes({
      tradeId: 'trd-axio',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: actions.map((a) =>
        a.reviewDate === '2026-11-09' ? { reviewDate: a.reviewDate, action: 'Exit' as const } : a,
      ),
      calendar: nyseSessionCalendar,
    });
    expect(afterExit).toHaveLength(1);
    expect(afterExit[0]?.episodeFingerprint).toBe('trd-axio::stop::2026-11-03');
  });

  it('flushes active episode when an intermediate session has a Mark recovered above Stop even with no Review Action', () => {
    const stopPrice = ExactNumber.toJSON(fromDecimalString('47.00'));
    const execs = [
      {
        id: 'ex-1',
        tradeId: 'trd-gap',
        positionChangeId: 'pc-1',
        side: 'Buy' as const,
        quantity: ExactNumber.toJSON(fromDecimalString('100')),
        fillPrice: ExactNumber.toJSON(fromDecimalString('50.00')),
        fee: ExactNumber.toJSON(fromDecimalString('0.00')),
        plannedLegIntent: 'PlannedLeg' as const,
        economicTime: '2026-11-02T15:00:00.000Z',
        recordedSequence: 2,
        recordedAt: '2026-11-02T15:00:05.000Z',
      },
    ];
    const marks = [
      { sessionDate: '2026-11-03', price: ExactNumber.toJSON(fromDecimalString('46.00')) },
      // Recovered above 47.00 on Nov 4, with NO Review Action logged that day
      { sessionDate: '2026-11-04', price: ExactNumber.toJSON(fromDecimalString('48.50')) },
      { sessionDate: '2026-11-05', price: ExactNumber.toJSON(fromDecimalString('45.50')) },
    ];
    const actions = [
      { reviewDate: '2026-11-03', action: 'Hold' as const },
      { reviewDate: '2026-11-05', action: 'Hold' as const },
    ];

    const episodes = reconcileStopDisciplineEpisodes({
      tradeId: 'trd-gap',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: actions,
      calendar: nyseSessionCalendar,
    });

    expect(episodes).toHaveLength(2);
    expect(episodes[0]?.startSessionDate).toBe('2026-11-03');
    expect(episodes[0]?.sessionCount).toBe(1);
    expect(episodes[1]?.startSessionDate).toBe('2026-11-05');
    expect(episodes[1]?.sessionCount).toBe(1);
  });

  it('ends active episode on an unreviewed breached session so gapped Holds stay separate episodes', () => {
    const stopPrice = ExactNumber.toJSON(fromDecimalString('47.00'));
    const execs = [
      {
        id: 'ex-1',
        tradeId: 'trd-unrev',
        positionChangeId: 'pc-1',
        side: 'Buy' as const,
        quantity: ExactNumber.toJSON(fromDecimalString('100')),
        fillPrice: ExactNumber.toJSON(fromDecimalString('50.00')),
        fee: ExactNumber.toJSON(fromDecimalString('0.00')),
        plannedLegIntent: 'PlannedLeg' as const,
        economicTime: '2026-11-02T15:00:00.000Z',
        recordedSequence: 2,
        recordedAt: '2026-11-02T15:00:05.000Z',
      },
    ];
    const marks = [
      { sessionDate: '2026-11-03', price: ExactNumber.toJSON(fromDecimalString('46.00')) },
      { sessionDate: '2026-11-04', price: ExactNumber.toJSON(fromDecimalString('45.50')) },
      { sessionDate: '2026-11-05', price: ExactNumber.toJSON(fromDecimalString('45.00')) },
    ];
    // Nov 4 has no Review Action logged
    const actions = [
      { reviewDate: '2026-11-03', action: 'Hold' as const },
      { reviewDate: '2026-11-05', action: 'Hold' as const },
    ];

    const episodes = reconcileStopDisciplineEpisodes({
      tradeId: 'trd-unrev',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: actions,
      calendar: nyseSessionCalendar,
    });
    expect(episodes).toHaveLength(2);
    expect(episodes[0]?.sessionCount).toBe(1);
    expect(episodes[1]?.sessionCount).toBe(1);
  });

  it('diffStopDisciplineDeviationRecords reuses identical active records, un-voids, and voids stale or untagged ones', () => {
    const stopPrice = ExactNumber.toJSON(fromDecimalString('47.00'));
    const execs = [
      {
        id: 'ex-1',
        tradeId: 'trd-diff',
        positionChangeId: 'pc-1',
        side: 'Buy' as const,
        quantity: ExactNumber.toJSON(fromDecimalString('100')),
        fillPrice: ExactNumber.toJSON(fromDecimalString('50.00')),
        fee: ExactNumber.toJSON(fromDecimalString('0.00')),
        plannedLegIntent: 'PlannedLeg' as const,
        economicTime: '2026-11-02T15:00:00.000Z',
        recordedSequence: 2,
        recordedAt: '2026-11-02T15:00:05.000Z',
      },
    ];
    const marks = [
      { sessionDate: '2026-11-03', price: ExactNumber.toJSON(fromDecimalString('46.00')) },
    ];
    let seq = 1;
    const genId = (p: string) => `${p}-${seq++}`;

    // (a) Initial create
    const initialWrites = diffStopDisciplineDeviationRecords({
      tradeId: 'trd-diff',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: [{ reviewDate: '2026-11-03', action: 'Hold' }],
      existingDeviations: [],
      nowIso: '2026-11-03T22:00:00.000Z',
      generateId: genId,
      calendar: nyseSessionCalendar,
    });
    expect(initialWrites).toHaveLength(1);
    const created = initialWrites[0]!;

    // (a2) Identical non-voided existing record + already-voided stale record -> zero redundant writes!
    const noOpWrites = diffStopDisciplineDeviationRecords({
      tradeId: 'trd-diff',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: [{ reviewDate: '2026-11-03', action: 'Hold' }],
      existingDeviations: [
        created,
        {
          id: 'dev-already-voided',
          tradeId: 'trd-diff',
          kind: 'StopDiscipline',
          episodeFingerprint: 'trd-diff::stop::2026-11-01',
          message: 'old',
          voided: true,
          recordedAt: '2026-11-01T22:00:00.000Z',
        },
      ],
      nowIso: '2026-11-04T22:00:00.000Z',
      generateId: genId,
      calendar: nyseSessionCalendar,
    });
    expect(noOpWrites).toHaveLength(0);

    // (b) Switch Nov 3 to Exit -> voids active record & untagged legacy record
    const voidWrites = diffStopDisciplineDeviationRecords({
      tradeId: 'trd-diff',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: [{ reviewDate: '2026-11-03', action: 'Exit' }],
      existingDeviations: [
        created,
        {
          id: 'dev-untagged',
          tradeId: 'trd-diff',
          kind: 'StopDiscipline',
          message: 'legacy',
          recordedAt: '2026-11-03T00:00:00.000Z',
        },
      ],
      nowIso: '2026-11-04T22:00:00.000Z',
      generateId: genId,
      calendar: nyseSessionCalendar,
    });
    expect(voidWrites).toHaveLength(2);
    expect(voidWrites.every((w) => w.voided === true)).toBe(true);

    // (c) Un-voids previously voided record when fingerprint becomes desired again, keeping id & recordedAt
    const unvoidWrites = diffStopDisciplineDeviationRecords({
      tradeId: 'trd-diff',
      stopPrice,
      executions: execs,
      effectiveMarks: marks,
      reviewActions: [{ reviewDate: '2026-11-03', action: 'Hold' }],
      existingDeviations: [voidWrites[0]!],
      nowIso: '2026-11-05T22:00:00.000Z',
      generateId: genId,
      calendar: nyseSessionCalendar,
    });
    expect(unvoidWrites).toHaveLength(1);
    expect(unvoidWrites[0]?.id).toBe(created.id);
    expect(unvoidWrites[0]?.recordedAt).toBe(created.recordedAt);
    expect(unvoidWrites[0]?.voided).toBe(false);
  });
});

describe('TradeAnalysis.replay (OHLC Daily Bars — AC-MARK-004)', () => {
  it('attaches exact OHLC DailyBar with tone ONLY on sessions holding a Mark + Bar', () => {
    const model = replayTrade({
      tradeId: 'trd-bars-mixed',
      symbol: 'AXIO',
      sessions: ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05'],
      reviewDate: '2026-11-05',
      plan: makeLongStockPlan(),
      originalPlannedRisk: ser('300.00'),
      executions: [makeExecution({ tradeId: 'trd-bars-mixed' })],
      effectiveMarks: [
        { sessionDate: '2026-11-02', price: ser('52.00') },
        { sessionDate: '2026-11-03', price: ser('53.00') },
        // 2026-11-04 is Missing
        { sessionDate: '2026-11-05', price: ser('48.50') },
      ],
      effectiveBars: [
        {
          sessionDate: '2026-11-02',
          open: ser('50.50'),
          high: ser('52.75'),
          low: ser('50.00'),
          close: ser('52.00'),
        },
        {
          sessionDate: '2026-11-05',
          open: ser('51.00'),
          high: ser('51.50'),
          low: ser('48.00'),
          close: ser('48.50'),
        },
      ],
      calendar: nyseSessionCalendar,
    });

    const [s0, s1, s2, s3] = model.sessions;
    expect(s0?.bar).not.toBeNull();
    expect(s0?.bar?.tone).toBe('up');
    expect(s0?.bar?.open).toEqual(fromDecimalString('50.50'));
    expect(s0?.bar?.high).toEqual(fromDecimalString('52.75'));
    expect(s0?.bar?.low).toEqual(fromDecimalString('50.00'));
    expect(s0?.bar?.close).toEqual(fromDecimalString('52.00'));
    expect(s0?.bar?.openDisplay).toBe('$50.50');
    expect(s0?.bar?.highDisplay).toBe('$52.75');
    expect(s0?.bar?.lowDisplay).toBe('$50.00');
    expect(s0?.bar?.closeDisplay).toBe('$52.00');

    expect(s1?.mark).toEqual(fromDecimalString('53.00'));
    expect(s1?.bar).toBeNull();

    expect(s2?.mark).toBeNull();
    expect(s2?.missingMark).toBe(true);
    expect(s2?.bar).toBeNull();

    expect(s3?.bar?.tone).toBe('down');
    expect(s3?.bar?.openDisplay).toBe('$51.00');
    expect(s3?.bar?.closeDisplay).toBe('$48.50');
  });

  it('ignores a stray DailyBar on a session missing its Underlying Mark without fabricating valuation', () => {
    const model = replayTrade({
      tradeId: 'trd-stray-bar',
      symbol: 'AXIO',
      sessions: ['2026-11-02', '2026-11-03'],
      reviewDate: '2026-11-03',
      plan: makeLongStockPlan(),
      originalPlannedRisk: ser('300.00'),
      executions: [makeExecution({ tradeId: 'trd-stray-bar' })],
      effectiveMarks: [{ sessionDate: '2026-11-02', price: ser('51.00') }],
      effectiveBars: [
        {
          sessionDate: '2026-11-03',
          open: ser('52.00'),
          high: ser('53.00'),
          low: ser('51.00'),
          close: ser('52.50'),
        },
      ],
      calendar: nyseSessionCalendar,
    });

    const gapSession = model.sessions[1]!;
    expect(gapSession.mark).toBeNull();
    expect(gapSession.missingMark).toBe(true);
    expect(gapSession.totalPnl).toBeNull();
    expect(gapSession.bar).toBeNull();
  });

  it('marks Doji Bar where open equals close with tone flat', () => {
    const model = replayTrade({
      tradeId: 'trd-doji',
      symbol: 'AXIO',
      sessions: ['2026-11-02'],
      reviewDate: '2026-11-02',
      plan: makeLongStockPlan(),
      originalPlannedRisk: ser('300.00'),
      executions: [makeExecution({ tradeId: 'trd-doji' })],
      effectiveMarks: [{ sessionDate: '2026-11-02', price: ser('52.00') }],
      effectiveBars: [
        {
          sessionDate: '2026-11-02',
          open: ser('52.00'),
          high: ser('55.00'),
          low: ser('49.00'),
          close: ser('52.00'),
        },
      ],
      calendar: nyseSessionCalendar,
    });

    expect(model.sessions[0]?.bar?.tone).toBe('flat');
    expect(model.sessions[0]?.bar?.high).toEqual(fromDecimalString('55.00'));
    expect(model.sessions[0]?.bar?.low).toEqual(fromDecimalString('49.00'));
  });

  it('attaches Underlying DailyBar on Option Replay while keeping optionMark strictly close-only', () => {
    const contract = {
      occKey: 'AXIO261218C00050000',
      underlyingSymbol: 'AXIO',
      expirationDate: '2026-12-18',
      right: 'Call' as const,
      strike: ser('50.00'),
      multiplier: 100 as const,
    };
    const model = replayTrade({
      tradeId: 'trd-opt-bars',
      symbol: 'AXIO',
      instrumentKind: 'Option',
      positionSide: 'Long',
      multiplier: 100,
      optionContract: contract,
      sessions: ['2026-11-02'],
      reviewDate: '2026-11-02',
      plan: {
        instrumentKind: 'Option',
        positionSide: 'Long',
        multiplier: 100,
        optionContract: contract,
        plannedQuantity: ser('1'),
        intendedEntryPrice: ser('4.00'),
        stopPrice: ser('2.00'),
        targetPrice: ser('8.00'),
        planConditions: [
          {
            id: 'c-stop',
            role: 'Stop',
            target: 'Option',
            direction: 'AtOrBelow',
            triggerPrice: ser('2.00'),
            monetaryBasis: 'DirectPrice',
          },
          {
            id: 'c-target',
            role: 'Target',
            target: 'Option',
            direction: 'AtOrAbove',
            triggerPrice: ser('8.00'),
            monetaryBasis: 'DirectPrice',
          },
        ],
      },
      originalPlannedRisk: ser('200.00'),
      executions: [
        makeExecution({
          tradeId: 'trd-opt-bars',
          quantity: '1',
          fillPrice: '4.00',
          optionContract: contract,
        }),
      ],
      effectiveMarks: [{ sessionDate: '2026-11-02', price: ser('52.50') }],
      effectiveOptionMarks: [{ sessionDate: '2026-11-02', price: ser('5.10') }],
      effectiveBars: [
        {
          sessionDate: '2026-11-02',
          open: ser('51.00'),
          high: ser('53.00'),
          low: ser('50.50'),
          close: ser('52.50'),
        },
      ],
      calendar: nyseSessionCalendar,
    });

    expect(model.sessions[0]?.bar?.openDisplay).toBe('$51.00');
    expect(model.sessions[0]?.bar?.close).toEqual(fromDecimalString('52.50'));
    expect(model.sessions[0]?.optionMark).toEqual(fromDecimalString('5.10'));
    expect(model.sessions[0]?.optionMarkDisplay).toBe('$5.10');
  });

  it('evaluates extra mark/action dates outside sessions identically to reconcileStopDisciplineEpisodes', () => {
    const plan = {
      instrumentKind: 'Stock' as const,
      positionSide: 'Long' as const,
      multiplier: 1 as const,
      ...makeLongStockPlan(),
    };
    const executions = [
      makeExecution({ id: 'b1', quantity: '100', fillPrice: '50.00', economicTime: '2026-11-02T15:00:00.000Z' }),
      makeExecution({ id: 's1', side: 'Sell', quantity: '40', fillPrice: '46.50', economicTime: '2026-11-03T16:00:00.000Z', recordedSequence: 3 }),
    ];
    const effectiveMarks = [
      { sessionDate: '2026-11-02', price: ser('46.00') },
      { sessionDate: '2026-11-03', price: ser('45.50') },
      { sessionDate: '2026-11-04', price: ser('45.00') },
    ];
    const reviewActions = [
      { reviewDate: '2026-11-02', action: 'Hold' as const },
      { reviewDate: '2026-11-03', action: 'Hold' as const },
      { reviewDate: '2026-11-04', action: 'Hold' as const },
    ];

    const model = replayTrade({
      tradeId: 'trd-extra-stop-date',
      symbol: 'AXIO',
      sessions: ['2026-11-02', '2026-11-03'],
      plan,
      originalPlannedRisk: ser('300.00'),
      executions,
      effectiveMarks,
      reviewActions,
      calendar: nyseSessionCalendar,
    });
    const expected = reconcileStopDisciplineEpisodes({
      tradeId: 'trd-extra-stop-date',
      plannedQuantity: plan.plannedQuantity,
      stopPrice: plan.stopPrice,
      executions,
      effectiveMarks,
      reviewActions,
      calendar: nyseSessionCalendar,
    });

    expect(model.stopDisciplineEpisodes).toEqual(expected);
    expect(model.stopDisciplineEpisodes).toHaveLength(1);
    expect(model.stopDisciplineEpisodes[0]).toMatchObject({
      episodeFingerprint: 'trd-extra-stop-date::stop::2026-11-02',
      startSessionDate: '2026-11-02',
      endSessionDate: '2026-11-04',
      sessionCount: 3,
      maxOverrunDollars: fromDecimalString('-120.00'),
      maxOverrunDisplay: '-$120.00',
    });
  });

  it('retains StopDiscipline episode on inProgressSessionDate once the trade is closed', () => {
    const plan = {
      instrumentKind: 'Stock' as const,
      positionSide: 'Long' as const,
      multiplier: 1 as const,
      ...makeLongStockPlan(),
    };
    const model = replayTrade({
      tradeId: 'trd-closed-inprog',
      symbol: 'AXIO',
      sessions: ['2026-11-02', '2026-11-03'],
      inProgressSessionDate: '2026-11-02',
      plan,
      originalPlannedRisk: ser('300.00'),
      executions: [
        makeExecution({ id: 'b1', quantity: '100', fillPrice: '50.00', economicTime: '2026-11-02T14:35:00.000Z' }),
        makeExecution({ id: 's1', side: 'Sell', quantity: '100', fillPrice: '48.00', economicTime: '2026-11-03T15:00:00.000Z', recordedSequence: 3 }),
      ],
      effectiveMarks: [{ sessionDate: '2026-11-02', price: ser('46.00') }],
      reviewActions: [{ reviewDate: '2026-11-02', action: 'Hold' }],
      calendar: nyseSessionCalendar,
    });

    expect(model.isClosed).toBe(true);
    expect(model.stopDisciplineEpisodes).toHaveLength(1);
    expect(model.stopDisciplineEpisodes[0]).toMatchObject({
      episodeFingerprint: 'trd-closed-inprog::stop::2026-11-02',
      startSessionDate: '2026-11-02',
      endSessionDate: '2026-11-02',
      sessionCount: 1,
      maxOverrunDollars: fromDecimalString('-100.00'),
    });
  });
});
