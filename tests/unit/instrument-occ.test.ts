import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  buildOccOptionKey,
  buildValidatedOptionContractSpec,
  computeOptionIntrinsic,
  formatOptionContractLabel,
  formatStrikeShort,
  getStrategyShapeMeta,
  isOccOptionKey,
  isValidYmdDate,
  normalizeUnderlyingSymbol,
  parseOccOptionKey,
} from '../../src/shared/instrument';
import {
  calendarDaysBetween,
  countTradingSessionsBetween,
} from '../../src/market-data/session-calendar';
import { ExactNumber, fromDecimalString, fromInteger } from '../../src/shared/exact-number';

describe('OCC option instrument model and session calendar helpers', () => {
  it('normalizes underlying symbols and validates YYYY-MM-DD calendar dates including leap years', () => {
    expect(normalizeUnderlyingSymbol('  nvda  ')).toBe('NVDA');
    expect(normalizeUnderlyingSymbol('brk.b')).toBe('BRK.B');
    expect(isValidYmdDate('2026-12-18')).toBe(true);
    expect(isValidYmdDate('2024-02-29')).toBe(true);
    expect(isValidYmdDate('2026-02-29')).toBe(false);
    expect(isValidYmdDate('2026-13-01')).toBe(false);
    expect(isValidYmdDate(' 2026-12-18 ')).toBe(false);
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: ' 2026-12-18 ',
        strike: fromInteger(150),
        right: 'Call',
      }),
    ).toBeNull();
  });

  it('builds and parses standard OCC keys for integer, half-dollar, dotted-root, and thousandths strikes', () => {
    const nvda = buildOccOptionKey({
      underlyingSymbol: 'nvda',
      expirationDate: '2026-12-18',
      strike: fromInteger(150),
      right: 'Call',
    });
    expect(nvda).toBe('NVDA261218C00150000');
    expect(isOccOptionKey(nvda!)).toBe(true);

    const dale = buildOccOptionKey({
      underlyingSymbol: 'DALE',
      expirationDate: '2026-11-20',
      strike: fromDecimalString('57.5'),
      right: 'Put',
    });
    expect(dale).toBe('DALE261120P00057500');

    const brkDotB = buildOccOptionKey({
      underlyingSymbol: 'BRK.B',
      expirationDate: '2026-12-18',
      strike: fromDecimalString('400.125'),
      right: 'Call',
    });
    const brkPlainB = buildOccOptionKey({
      underlyingSymbol: 'BRKB',
      expirationDate: '2026-12-18',
      strike: fromDecimalString('400.125'),
      right: 'Call',
    });
    const brkDashB = buildOccOptionKey({
      underlyingSymbol: 'BRK-B',
      expirationDate: '2026-12-18',
      strike: fromDecimalString('400.125'),
      right: 'Call',
    });
    expect(brkDotB).toBe('BRK.B261218C00400125');
    expect(brkPlainB).toBe('BRKB261218C00400125');
    expect(brkDashB).toBe('BRK-B261218C00400125');
    expect(brkDotB).not.toBe(brkPlainB);

    const parsed = parseOccOptionKey(brkDotB!);
    expect(parsed).not.toBeNull();
    expect(parsed!.root).toBe('BRK.B');
    expect(parsed!.expirationDate).toBe('2026-12-18');
    expect(parsed!.right).toBe('Call');
    expect(parsed!.strike).toEqual(fromDecimalString('400.125'));
  });

  it('rejects out-of-range strikes, >3 decimals, invalid dates, and malformed OCC keys', () => {
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: fromInteger(0),
        right: 'Call',
      }),
    ).toBeNull();
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: fromInteger(100000),
        right: 'Call',
      }),
    ).toBeNull();
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: fromDecimalString('57.1254'),
        right: 'Put',
      }),
    ).toBeNull();
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-02-29',
        strike: fromInteger(100),
        right: 'Call',
      }),
    ).toBeNull();
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: '1999-12-17',
        strike: fromInteger(100),
        right: 'Call',
      }),
    ).toBeNull();
    expect(
      buildOccOptionKey({
        underlyingSymbol: 'NVDA',
        expirationDate: '2100-01-15',
        strike: fromInteger(100),
        right: 'Call',
      }),
    ).toBeNull();
    expect(isOccOptionKey('NVDA')).toBe(false);
    expect(isOccOptionKey('NVDA261218X00150000')).toBe(false);
    expect(parseOccOptionKey('NVDA260229C00150000')).toBeNull();
  });

  it('computes exact Rational intrinsic value for Call and Put and formats strikes/contracts', () => {
    expect(computeOptionIntrinsic('Call', fromInteger(150), fromInteger(160))).toEqual(
      fromInteger(10),
    );
    expect(computeOptionIntrinsic('Call', fromInteger(150), fromInteger(140))).toEqual(
      fromInteger(0),
    );
    expect(computeOptionIntrinsic('Put', fromDecimalString('57.50'), fromInteger(52))).toEqual(
      fromDecimalString('5.50'),
    );
    expect(computeOptionIntrinsic('Put', fromInteger(80), fromInteger(85))).toEqual(fromInteger(0));

    expect(formatStrikeShort(fromInteger(150))).toBe('$150');
    expect(formatStrikeShort(fromDecimalString('57.5'))).toBe('$57.50');
    expect(
      formatOptionContractLabel({
        underlyingSymbol: 'NVDA',
        expirationDate: '2026-12-18',
        strike: ExactNumber.toJSON(fromInteger(150)),
        right: 'Call',
        multiplier: 100,
        occKey: 'NVDA261218C00150000',
      }),
    ).toBe('NVDA 18 Dec 2026 $150 Call');
  });

  it('derives accurate metadata for Long Stock, Long Call, Long Put, and Cash-Secured Put', () => {
    expect(
      getStrategyShapeMeta({
        productKey: 'long-stock',
        shape: { roles: [{ instrument: 'Stock', side: 'Long', relativeQuantity: 1 }] },
      }),
    ).toMatchObject({
      instrumentKind: 'Stock',
      positionSide: 'Long',
      right: null,
      multiplier: 1,
      openingSide: 'Buy',
      closingSide: 'Sell',
      unitSingular: 'share',
    });

    expect(
      getStrategyShapeMeta({
        productKey: 'long-call',
        shape: { roles: [{ instrument: 'Call', side: 'Long', relativeQuantity: 1 }] },
      }),
    ).toMatchObject({
      instrumentKind: 'Option',
      positionSide: 'Long',
      right: 'Call',
      multiplier: 100,
      openingSide: 'Buy',
      closingSide: 'Sell',
      unitSingular: 'contract',
    });

    expect(
      getStrategyShapeMeta({
        productKey: 'cash-secured-put',
        shape: { roles: [{ instrument: 'Put', side: 'Short', relativeQuantity: 1 }] },
      }),
    ).toMatchObject({
      instrumentKind: 'Option',
      positionSide: 'Short',
      right: 'Put',
      multiplier: 100,
      openingSide: 'Sell',
      closingSide: 'Buy',
      unitPlural: 'contracts',
    });
  });

  it('counts NYSE trading sessions and calendar days between dates skipping Thanksgiving holiday', () => {
    // Wed Nov 25 -> Mon Nov 30 (Thu Nov 26 Thanksgiving, Fri Nov 27 early close, Sat/Sun closed, Mon Nov 30 open = 2 sessions)
    expect(countTradingSessionsBetween('2026-11-25', '2026-11-30')).toBe(2);
    expect(countTradingSessionsBetween('2026-11-25', '2026-11-25')).toBe(0);
    expect(countTradingSessionsBetween('2026-11-30', '2026-11-25')).toBe(-2);
    expect(calendarDaysBetween('2026-11-12', '2026-12-18')).toBe(36);
  });

  it('satisfies fast-check OCC key build -> parse round-trip invariant', () => {
    const tickerChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-'.split('');
    const tickerArb = fc
      .array(fc.constantFrom(...tickerChars), { minLength: 1, maxLength: 12 })
      .map((chars) => chars.join(''));
    const yearArb = fc.integer({ min: 2025, max: 2027 });
    const monthArb = fc.integer({ min: 1, max: 12 });
    const dayArb = fc.integer({ min: 1, max: 28 });
    const rightArb = fc.constantFrom<'Call' | 'Put'>('Call', 'Put');
    const milliStrikeArb = fc.integer({ min: 1, max: 99_999_999 });

    fc.assert(
      fc.property(
        tickerArb,
        yearArb,
        monthArb,
        dayArb,
        rightArb,
        milliStrikeArb,
        (symbol, year, month, day, right, milli) => {
          const exp = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const strike = fromDecimalString((milli / 1000).toFixed(3));
          const key = buildOccOptionKey({
            underlyingSymbol: symbol,
            expirationDate: exp,
            strike,
            right,
          });
          expect(key).not.toBeNull();
          const parsed = parseOccOptionKey(key!);
          expect(parsed).toEqual({
            root: symbol,
            expirationDate: exp,
            right,
            strike,
          });
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('D9R-08 buildValidatedOptionContractSpec', () => {
  it('returns canonical trimmed OptionContractSpec, exact strikeRational, and normalized occKey for BRK.B call', () => {
    const res = buildValidatedOptionContractSpec({
      underlyingSymbol: ' brk.b ',
      expirationDate: ' 2026-12-18 ',
      strike: ' 450.50 ',
      right: 'Call',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.spec).toEqual({
      underlyingSymbol: 'BRK.B',
      expirationDate: '2026-12-18',
      strike: { num: '901', den: '2' },
      right: 'Call',
      multiplier: 100,
      occKey: 'BRK.B261218C00450500',
    });
    expect(res.strikeRational).toEqual({ num: 901n, den: 2n });
  });

  it('attributes out-of-range year (2100-01-15) strictly to expirationDate with ExpirationYearOutOfRange code', () => {
    const res = buildValidatedOptionContractSpec({
      underlyingSymbol: 'NVDA',
      expirationDate: '2100-01-15',
      strike: '150',
      right: 'Call',
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors).toEqual([
      {
        field: 'expirationDate',
        code: 'ExpirationYearOutOfRange',
        message: 'Expiration year must be between 2000 and 2099 for OCC option contracts.',
      },
    ]);
  });

  it('attributes expired contract before execution exchange date to expirationDate with ExpirationBeforeMinDate code when minExpirationDate is supplied', () => {
    const res = buildValidatedOptionContractSpec({
      underlyingSymbol: 'NVDA',
      expirationDate: '2026-11-10',
      strike: '150',
      right: 'Put',
      minExpirationDate: '2026-11-15',
    });

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors).toEqual([
      {
        field: 'expirationDate',
        code: 'ExpirationBeforeMinDate',
        message: 'Contract expiration date cannot be earlier than execution date.',
      },
    ]);
  });

  it('attributes invalid root symbol strictly to symbol and >3-decimal strike strictly to strike', () => {
    const badSymbol = buildValidatedOptionContractSpec({
      underlyingSymbol: 'NVDA!!',
      expirationDate: '2026-12-18',
      strike: '150',
      right: 'Call',
    });
    expect(badSymbol.ok).toBe(false);
    if (!badSymbol.ok) {
      expect(badSymbol.errors.map((e) => ({ field: e.field, code: e.code }))).toEqual([
        { field: 'symbol', code: 'InvalidSymbol' },
      ]);
    }

    const badStrike = buildValidatedOptionContractSpec({
      underlyingSymbol: 'NVDA',
      expirationDate: '2026-12-18',
      strike: '150.1234',
      right: 'Call',
    });
    expect(badStrike.ok).toBe(false);
    if (!badStrike.ok) {
      expect(badStrike.errors.map((e) => ({ field: e.field, code: e.code }))).toEqual([
        { field: 'strike', code: 'StrikeOutOfOccBounds' },
      ]);
    }
  });

  it('honors Short Stock role in getStrategyShapeMeta instead of falling back to Long Stock', () => {
    expect(
      getStrategyShapeMeta({
        productKey: 'short-stock',
        shape: { roles: [{ instrument: 'Stock', side: 'Short' }] },
      }),
    ).toEqual({
      instrumentKind: 'Stock',
      positionSide: 'Short',
      right: null,
      multiplier: 1,
      openingSide: 'Sell',
      closingSide: 'Buy',
      unitSingular: 'share',
      unitPlural: 'shares',
      isMultiLeg: false,
      legCount: 1,
      structureCashflow: null,
    });
  });

  it('derives single-leg Option metadata cleanly with isMultiLeg: false and legCount: 1', () => {
    expect(
      getStrategyShapeMeta({
        productKey: 'long-call',
        shape: { roles: [{ instrument: 'Call', side: 'Long', relativeQuantity: 1 }] },
      }),
    ).toEqual({
      instrumentKind: 'Option',
      positionSide: 'Long',
      right: 'Call',
      multiplier: 100,
      openingSide: 'Buy',
      closingSide: 'Sell',
      unitSingular: 'contract',
      unitPlural: 'contracts',
      isMultiLeg: false,
      legCount: 1,
      structureCashflow: null,
    });
  });

  it.each([
    {
      name: 'Vertical Call Debit Spread',
      productKey: 'vertical-call-debit-spread',
      roles: [
        { instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 },
        { instrument: 'Call' as const, side: 'Short' as const, relativeQuantity: 1 },
      ],
      right: 'Call' as const,
      structureCashflow: 'Debit' as const,
      positionSide: 'Long' as const,
      openingSide: 'Buy' as const,
      closingSide: 'Sell' as const,
    },
    {
      name: 'Vertical Call Credit Spread',
      productKey: 'vertical-call-credit-spread',
      roles: [
        { instrument: 'Call' as const, side: 'Short' as const, relativeQuantity: 1 },
        { instrument: 'Call' as const, side: 'Long' as const, relativeQuantity: 1 },
      ],
      right: 'Call' as const,
      structureCashflow: 'Credit' as const,
      positionSide: 'Short' as const,
      openingSide: 'Sell' as const,
      closingSide: 'Buy' as const,
    },
    {
      name: 'Vertical Put Debit Spread',
      productKey: 'vertical-put-debit-spread',
      roles: [
        { instrument: 'Put' as const, side: 'Short' as const, relativeQuantity: 1 },
        { instrument: 'Put' as const, side: 'Long' as const, relativeQuantity: 1 },
      ],
      right: 'Put' as const,
      structureCashflow: 'Debit' as const,
      positionSide: 'Long' as const,
      openingSide: 'Buy' as const,
      closingSide: 'Sell' as const,
    },
    {
      name: 'Vertical Put Credit Spread',
      productKey: 'vertical-put-credit-spread',
      roles: [
        { instrument: 'Put' as const, side: 'Long' as const, relativeQuantity: 1 },
        { instrument: 'Put' as const, side: 'Short' as const, relativeQuantity: 1 },
      ],
      right: 'Put' as const,
      structureCashflow: 'Credit' as const,
      positionSide: 'Short' as const,
      openingSide: 'Sell' as const,
      closingSide: 'Buy' as const,
    },
  ])(
    'derives $name multi-leg spread metadata in getStrategyShapeMeta',
    ({ productKey, roles, right, structureCashflow, positionSide, openingSide, closingSide }) => {
      expect(
        getStrategyShapeMeta({
          productKey,
          shape: { roles },
        }),
      ).toEqual({
        instrumentKind: 'Option',
        positionSide,
        right,
        multiplier: 100,
        openingSide,
        closingSide,
        unitSingular: 'contract',
        unitPlural: 'contracts',
        isMultiLeg: true,
        legCount: 2,
        structureCashflow,
      });
    },
  );
});
