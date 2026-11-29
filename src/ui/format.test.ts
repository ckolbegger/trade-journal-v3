import { describe, expect, it, vi } from 'vitest';
import { Rational } from '../domain/values/index.ts';
import { closeOfWords, decimalMoney, money, netCost, ratio, ratioToOne, rMultiple, tradeName, tradeSummary } from './format.ts';

const r = (numerator: bigint, denominator: bigint) => Rational.of(numerator, denominator);

describe('R multiple format', () => {
  it('should format an R multiple with exactly two decimals', () => {
    expect(rMultiple(r(13n, 10n))).toBe('1.30R');
    expect(rMultiple(r(27n, 25n))).toBe('1.08R');
    expect(rMultiple(r(1n, 1n))).toBe('1.00R');
  });

  it('should round half away from zero at the second decimal, matching money', () => {
    expect(rMultiple(r(1005n, 1000n))).toBe('1.01R');
    expect(rMultiple(r(-1005n, 1000n))).toBe('−1.01R');
    expect(rMultiple(r(1004n, 1000n))).toBe('1.00R');
    expect(rMultiple(r(-1005n, 1000n)).replace('R', '')).toBe(money(r(-1005n, 1000n)).replace('$', ''));
  });

  it('should leave Reward : risk and the other ratios as they are', () => {
    expect(ratio(r(13n, 10n))).toBe('1.3');
    expect(ratio(r(1n, 1n))).toBe('1');
    expect(ratio(r(12n, 5n))).toBe('2.4');
  });
});

describe('Reward to risk in the replay (W59)', () => {
  it('should write a ratio to 1 with two decimals always', () => {
    expect(ratioToOne(r(2n, 1n))).toBe('2.00 to 1');
    expect(ratioToOne(r(1n, 10n))).toBe('0.10 to 1');
    expect(ratioToOne(r(1169n, 100n))).toBe('11.69 to 1');
  });
});

describe('Trade names (decision 68)', () => {
  it('should name a Trade by its Underlying then its summary line in parentheses, and by the Underlying alone when it has no summary', () => {
    const summary = { kind: 'Stock' as const, direction: 'Long' as const, quantity: r(100n, 1n), price: r(5018n, 100n) };
    expect(tradeName({ underlying: 'XYZ', summary })).toBe('XYZ (Long 100 shares @ $50.18)');
    expect(tradeName({ underlying: 'XYZ' })).toBe('XYZ');
  });
});

describe('Trade Summary text', () => {
  it('should format a Stock summary as Long 60 shares @ $50.10 using the money format for the price', () => {
    expect(tradeSummary({ kind: 'Stock', direction: 'Long', quantity: r(60n, 1n), price: r(5010n, 100n) })).toBe('Long 60 shares @ $50.10');
  });

  it('should keep a fractional share quantity exact', () => {
    expect(tradeSummary({ kind: 'Stock', direction: 'Long', quantity: r(25n, 2n), price: r(40n, 1n) })).toBe('Long 12.5 shares @ $40.00');
  });

  it('should word an option summary with its direction, contracts, expiration, strike and right, a full year outside the current year, and cents on a strike with decimals', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-08T17:00:00Z') });
    try {
      const option = { kind: 'Option' as const, direction: 'Long' as const, contracts: r(1n, 1n), expiration: '2026-11-20', strike: '300', right: 'Call' as const };
      expect(tradeSummary(option)).toBe('Long 1 Nov 20 $300 Call');
      expect(tradeSummary({ ...option, direction: 'Short', contracts: r(2n, 1n), expiration: '2026-12-18', strike: '45', right: 'Put' })).toBe('Short 2 Dec 18 $45 Put');
      expect(tradeSummary({ ...option, expiration: '2028-01-21', strike: '250' })).toBe('Long 1 Jan 21 2028 $250 Call');
      expect(tradeSummary({ ...option, strike: '52.5' })).toBe('Long 1 Nov 20 $52.50 Call');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should format a Net cost debit as $3,007.00 and a credit as $212.00 credit', () => {
    expect(netCost(r(3007n, 1n))).toBe('$3,007.00');
    expect(netCost(r(-212n, 1n))).toBe('$212.00 credit');
  });
});

describe('Trade Summary line: the year rule (open question 5, follow-up)', () => {
  const option = { kind: 'Option' as const, direction: 'Long' as const, contracts: r(1n, 1n), expiration: '2028-01-21', strike: '250', right: 'Call' as const };

  it('should show the full year for a later year, Long 1 Jan 21 2028 250 Call', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-08T17:00:00Z') });
    try {
      expect(tradeSummary(option)).toBe('Long 1 Jan 21 2028 $250 Call');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should show the full year for an earlier year, Long 1 Dec 19 2025 55 Call (P117)', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-08T17:00:00Z') });
    try {
      expect(tradeSummary({ ...option, expiration: '2025-12-19', strike: '55' })).toBe('Long 1 Dec 19 2025 $55 Call');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('money format', () => {
  it('should group thousands in an amount of 1,000 or more', () => {
    expect(money(r(1561n, 1n))).toBe('$1,561.00');
    expect(money(r(30061n, 1n))).toBe('$30,061.00');
    expect(money(r(123456789n, 100n))).toBe('$1,234,567.89');
  });

  it('should leave an amount under 1,000 unchanged', () => {
    expect(money(r(5010n, 100n))).toBe('$50.10');
    expect(money(r(1n, 2n))).toBe('$0.50');
    expect(money(r(0n, 1n))).toBe('$0.00');
    expect(money(r(99999n, 100n))).toBe('$999.99');
  });

  it('should group a negative amount, keeping the sign form the formatter uses today', () => {
    expect(money(r(-156100n, 100n))).toBe('−$1,561.00');
    expect(money(r(-12345n, 100n))).toBe('−$123.45');
  });

  it('should give Net cost and every other amount the same grouping', () => {
    expect(netCost(r(30061n, 1n))).toBe(money(r(30061n, 1n)));
    expect(netCost(r(-123456789n, 100n))).toBe(`${money(r(123456789n, 100n))} credit`);
    expect(decimalMoney('1234.5')).toBe(money(r(12345n, 10n)));
  });

  it('should show a 1,234.00 dollar price grouped in the Trade text, the Executions and the receipt', () => {
    expect(tradeSummary({ kind: 'Stock', direction: 'Long', quantity: r(2n, 1n), price: r(1234n, 1n) })).toBe('Long 2 shares @ $1,234.00');
    expect(decimalMoney('1234.00')).toBe('$1,234.00');
  });
});

describe('Pricing provider source words (W167, T11.23-B1)', () => {
  it('should say Pricing provider · close of Oct 12 for a Mark observed at the Oct 12 close', () => {
    expect(closeOfWords('2026-10-12T20:00:00.000Z')).toBe('Pricing provider · close of Oct 12');
    expect(closeOfWords('2026-10-12T20:16:00.000Z')).toBe('Pricing provider · close of Oct 12');
  });

  it('should give the exchange session date, not the Workspace time zone date, for a trader east of New York', () => {
    // 4:00 PM New York on Oct 12 is already Oct 13 in Tokyo: the words take no Workspace time zone.
    expect(closeOfWords('2026-10-12T20:00:00.000Z')).toBe('Pricing provider · close of Oct 12');
  });
});
