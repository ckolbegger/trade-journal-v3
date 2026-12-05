import { describe, expect, it } from 'vitest';
import {
  checkMarkBatchSanity,
  checkOptionMarkSanity,
  checkStockMarkSanity,
  markCellKey,
} from '../../src/market-data/mark-sanity';
import { fromDecimalString, fromInteger } from '../../src/shared/exact-number';
import { createTestJournalHarness } from '../helpers/workspace-harness';
import { snapshotAllStores } from '../helpers/store-snapshot';

describe('MarketData single-leg options (D9)', () => {
  it('permits $0.00 Mark saves on valid OCC option keys while rejecting $0.00 on stock symbols with zero store mutation', async () => {
    const h = await createTestJournalHarness();

    const occKey = 'NVDA261218C00150000';
    const ok = await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: occKey,
      sessionDate: '2026-11-12',
      price: '0.00',
      intent: 'Initial',
    });
    expect(ok.status).toBe('Saved');
    if (ok.status === 'Saved') {
      expect(ok.mark?.symbol).toBe(occKey);
      expect(ok.mark?.price).toEqual({ num: '0', den: '1' });
    }

    const before = await snapshotAllStores(h.persistence);
    const badStock = await h.marketData.save({
      kind: 'SaveManualMark',
      symbol: 'NVDA',
      sessionDate: '2026-11-12',
      price: '0.00',
      intent: 'Initial',
    });
    expect(badStock).toEqual({
      status: 'Rejected',
      message: 'Stock Mark price must be greater than $0.00.',
    });
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
  });

  it('triggers Worth nothing? pre-expiration on $0.00 option mark and accepts $0.00 on expirationDate', () => {
    const preExp = checkOptionMarkSanity('0.00', fromDecimalString('1.20'), {
      sessionDate: '2026-11-12',
      expirationDate: '2026-11-20',
    });
    expect(preExp).toEqual({
      status: 'ConfirmZeroOption',
      message: 'Worth nothing?',
    });

    const onExp = checkOptionMarkSanity('0.00', fromDecimalString('0.01'), {
      sessionDate: '2026-11-20',
      expirationDate: '2026-11-20',
    });
    expect(onExp).toEqual({
      status: 'Ok',
      price: fromInteger(0),
    });

    const afterExp = checkOptionMarkSanity('0.00', fromDecimalString('0.05'), {
      sessionDate: '2026-11-23',
      expirationDate: '2026-11-20',
    });
    expect(afterExp).toEqual({
      status: 'Ok',
      price: fromInteger(0),
    });

    expect(checkStockMarkSanity('0', fromInteger(50))).toEqual({
      status: 'Error',
      message: 'Stock Mark must be greater than $0.00.',
    });
  });

  it('enforces exact +100% up / -50% down option outlier and [0.4, 2.5] decimal-slip boundaries', () => {
    const ref = fromDecimalString('2.00');
    expect(checkOptionMarkSanity('4.00', ref).status).toBe('Ok');
    expect(checkOptionMarkSanity('1.00', ref).status).toBe('Ok');

    const up = checkOptionMarkSanity('4.02', ref);
    expect(up.status).toBe('ConfirmOutlier');
    const down = checkOptionMarkSanity('0.98', ref);
    expect(down.status).toBe('ConfirmOutlier');

    const slip = checkOptionMarkSanity('20.00', ref);
    expect(slip).toMatchObject({
      status: 'ConfirmDecimalSlip',
      suggestedDisplay: '$2.00',
      enteredDisplay: '$20.00',
    });

    const tinyOutlier = checkOptionMarkSanity('0.04', fromDecimalString('0.004'));
    expect(tinyOutlier.status).toBe('ConfirmOutlier');

    const pennySlip = checkOptionMarkSanity('0.01', fromDecimalString('0.10'));
    expect(pennySlip).toMatchObject({
      status: 'ConfirmDecimalSlip',
      suggestedDisplay: '$0.10',
      enteredDisplay: '$0.01',
    });

    // Candidate 0.05 / 10 = 0.005 rounds to 0.01, whose ratio vs 0.002 is 5.0 (outside [0.4, 2.5]):
    // must NOT suggest $0.01 as a decimal slip; falls through to ConfirmOutlier
    const subCentBoundary = checkOptionMarkSanity('0.05', fromDecimalString('0.002'));
    expect(subCentBoundary.status).toBe('ConfirmOutlier');

    // Stock candidate 0.05 / 10 = 0.005 rounds to $0.01 vs $0.005 reference (ratio 2.0 in [0.4, 2.5]):
    // suggests $0.01 cleanly, whereas vs $0.003 (ratio 3.33) it falls back to ConfirmOutlier
    expect(checkStockMarkSanity('0.05', fromDecimalString('0.005')).status).toBe('ConfirmDecimalSlip');
    expect(checkStockMarkSanity('0.05', fromDecimalString('0.003')).status).toBe('ConfirmOutlier');
  });

  describe('D9R-10 checkMarkBatchSanity', () => {
    const stockRow = {
      symbol: 'NVDA',
      instrumentKind: 'Stock' as const,
      expirationDate: null,
      earliestEntryDate: '2026-11-12',
      referencePrice: fromDecimalString('100.00'),
      todayMarkRaw: '',
      skippedMarksByDate: {},
    };

    const optionRow = {
      symbol: 'NVDA261218C00150000',
      instrumentKind: 'Option' as const,
      expirationDate: '2026-12-18',
      earliestEntryDate: '2026-11-12',
      referencePrice: fromDecimalString('4.00'),
      todayMarkRaw: '',
      skippedMarksByDate: {},
    };

    it('chains accepted skipped-session draft price on Day 1 as referencePrice for Day 2 Stock outlier detection', () => {
      const okChained = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [stockRow],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA', '2026-11-12')]: '104.00',
          [markCellKey('NVDA', '2026-11-13')]: '108.00',
        },
      });

      expect(okChained.readyToSave).toBe(true);
      expect(okChained.entries).toEqual([
        {
          key: 'NVDA::2026-11-12',
          symbol: 'NVDA',
          sessionDate: '2026-11-12',
          price: '104.00',
          intent: 'Initial',
        },
        {
          key: 'NVDA::2026-11-13',
          symbol: 'NVDA',
          sessionDate: '2026-11-13',
          price: '108.00',
          intent: 'Initial',
        },
      ]);

      const outlierChained = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [stockRow],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA', '2026-11-12')]: '104.00',
          [markCellKey('NVDA', '2026-11-13')]: '112.00',
        },
      });
      expect(outlierChained.readyToSave).toBe(false);
      expect(outlierChained.pendingConfirmations['NVDA::2026-11-13']).toMatchObject({
        status: 'ConfirmOutlier',
        message: '7.7% move from $104.00 — confirm?',
      });
    });

    it('returns per-cell ConfirmOutlier (+100% / -50%) and ConfirmZeroOption prompts while allowing pre-confirmed keys', () => {
      const unconfirmed = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [optionRow],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA261218C00150000', '2026-11-12')]: '0.00',
          [markCellKey('NVDA261218C00150000', '2026-11-13')]: '9.00',
        },
      });

      expect(unconfirmed.readyToSave).toBe(false);
      expect(unconfirmed.pendingConfirmations['NVDA261218C00150000::2026-11-12']).toEqual({
        status: 'ConfirmZeroOption',
        message: 'Worth nothing?',
      });
      expect(unconfirmed.pendingConfirmations['NVDA261218C00150000::2026-11-13']).toMatchObject({
        status: 'ConfirmOutlier',
      });

      const confirmed = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [optionRow],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA261218C00150000', '2026-11-12')]: '0.00',
          [markCellKey('NVDA261218C00150000', '2026-11-13')]: '9.00',
        },
        confirmedKeys: new Set([
          'NVDA261218C00150000::2026-11-12',
          'NVDA261218C00150000::2026-11-13',
        ]),
      });

      expect(confirmed.readyToSave).toBe(true);
      expect(confirmed.entries).toHaveLength(2);
    });

    it('rejects malformed or <= 0 Stock price at any position with exact symbol, sessionDate, and message', () => {
      const zeroRes = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [stockRow],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA', '2026-11-12')]: '0.00',
          [markCellKey('NVDA', '2026-11-13')]: '150.00',
        },
      });
      expect(zeroRes.readyToSave).toBe(false);
      expect(zeroRes.errors).toEqual([
        {
          key: 'NVDA::2026-11-12',
          symbol: 'NVDA',
          sessionDate: '2026-11-12',
          message: 'Stock Mark must be greater than $0.00.',
        },
      ]);

      const badRes = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [stockRow],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA', '2026-11-12')]: '102.00',
          [markCellKey('NVDA', '2026-11-13')]: 'abc',
        },
      });
      expect(badRes.readyToSave).toBe(false);
      expect(badRes.errors).toEqual([
        {
          key: 'NVDA::2026-11-13',
          symbol: 'NVDA',
          sessionDate: '2026-11-13',
          message: 'Enter a valid price (e.g., 145.50).',
        },
      ]);
    });

    it('accepts Option decimal-slip suggestedRaw when updated and explicitly confirmed per cell', () => {
      const opt5 = { ...optionRow, referencePrice: fromDecimalString('5.00') };
      const slipPrompt = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [opt5],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA261218C00150000', '2026-11-12')]: '50.00',
          [markCellKey('NVDA261218C00150000', '2026-11-13')]: '5.40',
        },
      });

      expect(slipPrompt.readyToSave).toBe(false);
      const slip = slipPrompt.pendingConfirmations['NVDA261218C00150000::2026-11-12'];
      expect(slip?.status).toBe('ConfirmDecimalSlip');
      if (slip?.status !== 'ConfirmDecimalSlip') return;
      expect(slip.suggestedRaw).toBe('5.00');

      const acceptedSuggestion = checkMarkBatchSanity({
        reviewDate: '2026-11-13',
        rows: [opt5],
        skippedSessionDates: ['2026-11-12'],
        draftsByCell: {
          [markCellKey('NVDA261218C00150000', '2026-11-12')]: slip.suggestedRaw,
          [markCellKey('NVDA261218C00150000', '2026-11-13')]: '5.40',
        },
        confirmedKeys: new Set(['NVDA261218C00150000::2026-11-12']),
      });
      expect(acceptedSuggestion.readyToSave).toBe(true);
      expect(acceptedSuggestion.entries.map((e) => e.price)).toEqual(['5.00', '5.40']);
    });
  });

  describe('D9R-11 MarketData.save SaveManualMarkBatch', () => {
    it('saves multiple skipped-session and today Stock+Option Marks atomically in one transaction and increments snapshotId once', async () => {
      const h = await createTestJournalHarness();
      const beforeFrame = await h.marketData.resolveFrames({
        symbols: ['NVDA'],
        expectedSessionDate: '2026-11-24',
      });

      const res = await h.marketData.save({
        kind: 'SaveManualMarkBatch',
        entries: [
          { symbol: ' nvda ', sessionDate: '2026-11-23', price: '148.00', intent: 'Initial' },
          { symbol: 'NVDA', sessionDate: '2026-11-24', price: '150.25', intent: 'Initial' },
          {
            symbol: 'NVDA261218C00150000',
            sessionDate: '2026-11-23',
            price: '5.10',
            intent: 'Initial',
          },
          {
            symbol: 'NVDA261218C00150000',
            sessionDate: '2026-11-24',
            price: '5.60',
            intent: 'Initial',
          },
        ],
      });

      expect(res.status).toBe('Saved');
      if (res.status !== 'Saved') return;
      expect(res.snapshotId).toBe(beforeFrame.snapshotId + 1);
      expect(res.savedMarks).toHaveLength(4);
      expect(res.savedMarks?.map((m) => m.price)).toEqual([
        { num: '148', den: '1' },
        { num: '601', den: '4' },
        { num: '51', den: '10' },
        { num: '28', den: '5' },
      ]);
      expect(res.savedMarks?.every((m) => m.effective && m.revision === 1)).toBe(true);
    });

    it('rejects entire batch with zero store mutations via snapshotAllStores when the 3rd of 3 Marks fails validation', async () => {
      const h = await createTestJournalHarness();
      const before = await snapshotAllStores(h.persistence);

      const res = await h.marketData.save({
        kind: 'SaveManualMarkBatch',
        entries: [
          { symbol: 'NVDA', sessionDate: '2026-11-23', price: '148.00', intent: 'Initial' },
          { symbol: 'AAPL', sessionDate: '2026-11-23', price: '220.00', intent: 'Initial' },
          { symbol: 'MSFT', sessionDate: '2026-11-24', price: '0.00', intent: 'Initial' },
        ],
      });

      expect(res).toEqual({
        status: 'Rejected',
        message: 'Stock Mark price must be greater than $0.00.',
        failures: [
          {
            symbol: 'MSFT',
            sessionDate: '2026-11-24',
            message: 'Stock Mark price must be greater than $0.00.',
          },
        ],
      });
      expect(await snapshotAllStores(h.persistence)).toEqual(before);
    });

    it('returns RuntimeNotWritable and mutates zero stores via snapshotAllStores when gate blocks', async () => {
      const h = await createTestJournalHarness();
      h.setWritable(false);
      const before = await snapshotAllStores(h.persistence);

      const res = await h.marketData.save({
        kind: 'SaveManualMarkBatch',
        entries: [
          { symbol: 'NVDA', sessionDate: '2026-11-24', price: '150.00', intent: 'Initial' },
          {
            symbol: 'NVDA261218C00150000',
            sessionDate: '2026-11-24',
            price: '5.50',
            intent: 'Initial',
          },
        ],
      });

      expect(res.status).toBe('RuntimeNotWritable');
      expect(await snapshotAllStores(h.persistence)).toEqual(before);
    });

    it('supersedes same-day existing Mark cleanly as Correction revision 2 while preserving unchanged symbols untouched', async () => {
      const h = await createTestJournalHarness();
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-24',
        price: '148.00',
        intent: 'Initial',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'AAPL',
        sessionDate: '2026-11-24',
        price: '220.00',
        intent: 'Initial',
      });
      await h.marketData.save({
        kind: 'AssertUnavailable',
        symbol: 'MSFT',
        sessionDate: '2026-11-24',
      });

      const batchRes = await h.marketData.save({
        kind: 'SaveManualMarkBatch',
        entries: [
          { symbol: 'NVDA', sessionDate: '2026-11-24', price: '151.00', intent: 'Correction' },
          { symbol: 'MSFT', sessionDate: '2026-11-24', price: '415.00', intent: 'Initial' },
        ],
      });
      expect(batchRes.status).toBe('Saved');

      const [nvdaObs, aaplObs, msftObs] = await Promise.all([
        h.marketData.inspectObservations({ symbol: 'NVDA', sessionDate: '2026-11-24' }),
        h.marketData.inspectObservations({ symbol: 'AAPL', sessionDate: '2026-11-24' }),
        h.marketData.inspectObservations({ symbol: 'MSFT', sessionDate: '2026-11-24' }),
      ]);

      expect(nvdaObs.marks.map((m) => ({ rev: m.revision, eff: m.effective, intent: m.intent }))).toEqual([
        { rev: 1, eff: false, intent: 'Initial' },
        { rev: 2, eff: true, intent: 'Correction' },
      ]);
      expect(aaplObs.marks).toHaveLength(1);
      expect(aaplObs.marks[0]?.revision).toBe(1);
      expect(aaplObs.marks[0]?.effective).toBe(true);
      expect(msftObs.acknowledgments[0]?.status).toBe('Superseded');
      expect(msftObs.marks[0]?.effective).toBe(true);
    });
  });

  describe('D10-07 MarketData Bars & Provenance Reads', () => {
    it('returns effective Daily Bars in readSeries alongside close-only Marks and explicit gaps (AC-MARK-004)', async () => {
      const h = await createTestJournalHarness();
      await h.persistence.runWriteTransaction(['market_bars'], (tx) => {
        tx.put('market_bars', {
          id: 'bar_1',
          symbol: 'NVDA',
          sessionDate: '2026-11-23',
          open: { num: '140', den: '1' },
          high: { num: '144', den: '1' },
          low: { num: '139', den: '1' },
          close: { num: '143', den: '1' },
          source: 'Provider',
          providerId: 'marketdata_app',
          revision: 1,
          effective: true,
          recordedAt: '2026-11-23T22:00:00.000Z',
        });
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-23',
        price: '143.00',
        intent: 'Initial',
      });
      await h.marketData.save({
        kind: 'SaveManualMark',
        symbol: 'NVDA',
        sessionDate: '2026-11-25',
        price: '146.00',
        intent: 'Initial',
      });

      const series = await h.marketData.readSeries({
        symbol: 'NVDA',
        fromDate: '2026-11-23',
        toDate: '2026-11-25',
      });
      expect(series.rows.map((r) => ({
        d: r.sessionDate,
        hasMark: r.mark !== null,
        hasBar: r.bar !== null,
      }))).toEqual([
        { d: '2026-11-23', hasMark: true, hasBar: true },
        { d: '2026-11-24', hasMark: false, hasBar: false },
        { d: '2026-11-25', hasMark: true, hasBar: false },
      ]);
    });
  });
});
