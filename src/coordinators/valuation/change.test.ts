// T10P.19: Valuation's one "before" (design record 5.3): the session just before, as the Open list reads it from a valuation at the earlier close.
import { describe, expect, it } from 'vitest';
import type { TradeEvaluation } from '../../domain/trade-analysis/index.ts';
import { Rational } from '../../domain/values/index.ts';
import { beforeOfClose } from './change.ts';

const value = (n: bigint) => ({ kind: 'Value' as const, value: Rational.of(n) });
const marks = { currentMarkedPnl: value(-50n), standing: undefined } as unknown as TradeEvaluation;
const held = { positions: [{ openLots: [{}] }], exposureStart: '2026-10-12T14:00:00Z', realizedToDate: Rational.of(200n) };
const flat = { ...held, positions: [{ openLots: [] }] };

describe('the before at an earlier close', () => {
  it('should count the realized P&L as the figure when nothing was held at the earlier close, as the Replay does', () => {
    expect(beforeOfClose('2026-10-13', { state: flat, marks } as never)?.evaluation.currentMarkedPnl).toEqual(value(200n));
  });

  it('should give the Marks-based figure while a Position was held, and none before the exposure began', () => {
    expect(beforeOfClose('2026-10-13', { state: held, marks } as never)).toEqual({ tradingDate: '2026-10-13', evaluation: marks });
    expect(beforeOfClose('2026-10-13', { state: { ...flat, exposureStart: null }, marks } as never)).toBeUndefined();
  });
});
