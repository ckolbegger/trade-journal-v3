import { describe, expect, it } from 'vitest';
import {
  checkMarkBatchSanity,
  checkOptionMarkSanity,
  checkStockMarkSanity,
  computeOptionIntrinsicFromUnderlying,
  markCellKey,
} from '../../src/market-data/mark-sanity';
import { fromDecimalString, fromInteger } from '../../src/shared/exact-number';

describe('MarketData mark-sanity module (W2-05)', () => {
  it('computes exact Rational intrinsic values for Call and Put options via shared computeOptionIntrinsic', () => {
    const callItm = computeOptionIntrinsicFromUnderlying({
      right: 'Call',
      strike: fromDecimalString('145.50'),
      underlyingPriceRaw: '150.25',
    });
    expect(callItm).toEqual({
      value: fromDecimalString('4.75'),
      raw: '4.75',
      display: '$4.75',
      isItm: true,
    });

    const callAtm = computeOptionIntrinsicFromUnderlying({
      right: 'Call',
      strike: fromInteger(150),
      underlyingPriceRaw: '150.00',
    });
    expect(callAtm).toEqual({
      value: fromInteger(0),
      raw: '0.00',
      display: '$0.00',
      isItm: false,
    });

    const callOtm = computeOptionIntrinsicFromUnderlying({
      right: 'Call',
      strike: fromInteger(150),
      underlyingPriceRaw: '140.00',
    });
    expect(callOtm).toEqual({
      value: fromInteger(0),
      raw: '0.00',
      display: '$0.00',
      isItm: false,
    });

    const putItm = computeOptionIntrinsicFromUnderlying({
      right: 'Put',
      strike: fromInteger(60),
      underlyingPriceRaw: '55.125',
    });
    expect(putItm).toEqual({
      value: fromDecimalString('4.875'),
      raw: '4.875',
      display: '$4.88',
      isItm: true,
    });

    const putOtm = computeOptionIntrinsicFromUnderlying({
      right: 'Put',
      strike: fromInteger(60),
      underlyingPriceRaw: '65.00',
    });
    expect(putOtm).toEqual({
      value: fromInteger(0),
      raw: '0.00',
      display: '$0.00',
      isItm: false,
    });

    expect(
      computeOptionIntrinsicFromUnderlying({
        right: 'Put',
        strike: fromInteger(60),
        underlyingPriceRaw: '0',
      }),
    ).toBeNull();
  });

  it('enforces exact Stock and Option sanity boundaries consistently', () => {
    const stockRef = fromInteger(100);
    expect(checkStockMarkSanity('105.00', stockRef).status).toBe('Ok');
    expect(checkStockMarkSanity('105.01', stockRef).status).toBe('ConfirmOutlier');
    expect(checkStockMarkSanity('1000.00', stockRef).status).toBe('ConfirmDecimalSlip');

    const optRef = fromInteger(2);
    expect(
      checkOptionMarkSanity('0.00', optRef, {
        sessionDate: '2026-12-17',
        expirationDate: '2026-12-18',
      }).status,
    ).toBe('ConfirmZeroOption');
    expect(
      checkOptionMarkSanity('0.00', optRef, {
        sessionDate: '2026-12-18',
        expirationDate: '2026-12-18',
      }).status,
    ).toBe('Ok');

    expect(markCellKey('AAPL', '2026-11-25')).toBe('AAPL::2026-11-25');

    const batch = checkMarkBatchSanity({
      reviewDate: '2026-11-27',
      rows: [
        {
          symbol: 'AAPL',
          instrumentKind: 'Stock',
          expirationDate: null,
          earliestEntryDate: '2026-11-25',
          referencePrice: fromInteger(200),
          todayMarkRaw: '',
          skippedMarksByDate: {},
        },
      ],
      skippedSessionDates: ['2026-11-25'],
      draftsByCell: {
        [markCellKey('AAPL', '2026-11-25')]: '202.00',
        [markCellKey('AAPL', '2026-11-27')]: '204.00',
      },
    });
    expect(batch.readyToSave).toBe(true);
    expect(batch.entries.map((e) => `${e.symbol}@${e.sessionDate}=${e.price}`)).toEqual([
      'AAPL@2026-11-25=202.00',
      'AAPL@2026-11-27=204.00',
    ]);
  });

  it('tracks errors, outlier confirmations, and confirmedKeys uniformly via markCellKey', () => {
    const kPrior = markCellKey('MSFT', '2026-11-25');
    const kToday = markCellKey('MSFT', '2026-11-27');
    const msftRow = {
      symbol: 'MSFT',
      instrumentKind: 'Stock' as const,
      expirationDate: null,
      earliestEntryDate: '2026-11-25',
      referencePrice: fromInteger(100),
      todayMarkRaw: '',
      skippedMarksByDate: {},
    };
    const pending = checkMarkBatchSanity({
      reviewDate: '2026-11-27',
      rows: [msftRow],
      skippedSessionDates: ['2026-11-25'],
      draftsByCell: {
        [kPrior]: '0.00',
        [kToday]: '120.00',
      },
    });
    expect(pending.readyToSave).toBe(false);
    expect(pending.checksByKey[kPrior]?.status).toBe('Error');
    expect(pending.checksByKey[kToday]?.status).toBe('ConfirmOutlier');
    expect(pending.errors.map((e) => e.key)).toEqual([kPrior]);
    expect(pending.pendingConfirmations[kToday]?.status).toBe('ConfirmOutlier');

    const confirmed = checkMarkBatchSanity({
      reviewDate: '2026-11-27',
      rows: [msftRow],
      skippedSessionDates: ['2026-11-25'],
      draftsByCell: {
        [kToday]: '120.00',
      },
      confirmedKeys: new Set([kToday]),
    });
    expect(confirmed.readyToSave).toBe(true);
    expect(confirmed.entries.map((e) => e.key)).toEqual([kToday]);
  });

  it('rejects negative or non-numeric Option marks with an explicit Error status', () => {
    const optRef = fromInteger(2);
    expect(checkOptionMarkSanity('-1.00', optRef)).toEqual({
      status: 'Error',
      message: 'Enter a valid non-negative option price (e.g., 2.50).',
    });
    expect(checkOptionMarkSanity('not-a-number', optRef)).toEqual({
      status: 'Error',
      message: 'Enter a valid non-negative option price (e.g., 2.50).',
    });
  });
});
