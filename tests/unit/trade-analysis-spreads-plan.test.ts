import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { assessTradePlan } from '../../src/trade-analysis/assess-plan';
import {
  assessExitPlanConformance,
  computeConditionBoundaryTotalPnl,
  resolveEffectivePlanConditions,
} from '../../src/trade-analysis/conditions';
import {
  add,
  ExactNumber,
  fromDecimalString,
  fromInteger,
  mul,
  sub,
  toMoneyString,
  toRatioString,
} from '../../src/shared/exact-number';
import { buildValidatedOptionContractSpec } from '../../src/shared/instrument';

describe('D11-03: Vertical Spread assessTradePlan & multi-leg conditions', () => {
  it('computes exact 1R, Planned Reward, conditions, and plannedLegs for Vertical Call Debit Spread', () => {
    const res = assessTradePlan({
      strategyProductKey: 'vertical-call-debit-spread',
      symbol: ' aapl ',
      quantity: '2',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
      exerciseIntent: 'Authorized',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;
    expect(res.normalizedSymbol).toBe('AAPL');
    expect(res.instrumentKind).toBe('Option');
    expect(res.positionSide).toBe('Long');
    expect(res.structureCashflow).toBe('Debit');
    expect(res.spreadWidth).toEqual({ num: 10n, den: 1n });
    expect(res.plannedLegs).toHaveLength(2);
    expect(res.plannedLegs![0]).toMatchObject({
      id: 'leg-1',
      roleIndex: 0,
      instrument: 'Call',
      side: 'Long',
      exerciseIntent: 'Authorized',
      optionContract: { occKey: 'AAPL261218C00100000' },
    });
    expect(res.plannedLegs![1]).toMatchObject({
      id: 'leg-2',
      roleIndex: 1,
      instrument: 'Call',
      side: 'Short',
      optionContract: { occKey: 'AAPL261218C00110000' },
    });
    expect(res.plannedLegs![1]?.exerciseIntent).toBeUndefined();

    expect(res.conditions.map((c) => ({ role: c.role, target: c.target, direction: c.direction }))).toEqual([
      { role: 'Stop', target: 'Spread', direction: 'AtOrBelow' },
      { role: 'Target', target: 'Spread', direction: 'AtOrAbove' },
    ]);
    expect(res.baseline.originalPlannedRisk).toEqual({ num: 300n, den: 1n });
    expect(res.baseline.originalPlannedReward).toEqual({ num: 800n, den: 1n });
    expect(res.baseline.originalPlannedRiskDisplay).toBe('$300.00');
    expect(res.baseline.originalPlannedRewardDisplay).toBe('$800.00');
    expect(res.baseline.plannedRewardToRiskDisplay).toBe('2.67R');
  });

  it('computes exact 1R and credit directionality for Vertical Call Credit Spread', () => {
    const res = assessTradePlan({
      strategyProductKey: 'vertical-call-credit-spread',
      symbol: 'MSFT',
      quantity: '1',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '6.00',
      spreadTargetPrice: '0.50',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;
    expect(res.structureCashflow).toBe('Credit');
    expect(res.positionSide).toBe('Short');
    expect(res.plannedLegs!.map((l) => ({ side: l.side, occ: l.optionContract?.occKey }))).toEqual([
      { side: 'Short', occ: 'MSFT261218C00100000' },
      { side: 'Long', occ: 'MSFT261218C00110000' },
    ]);
    expect(res.conditions.map((c) => ({ role: c.role, direction: c.direction }))).toEqual([
      { role: 'Stop', direction: 'AtOrAbove' },
      { role: 'Target', direction: 'AtOrBelow' },
    ]);
    expect(res.baseline.originalPlannedRisk).toEqual({ num: 300n, den: 1n });
    expect(res.baseline.originalPlannedReward).toEqual({ num: 250n, den: 1n });
  });

  it('computes exact leg order and 1R for Vertical Put Debit Spread', () => {
    const res = assessTradePlan({
      strategyProductKey: 'vertical-put-debit-spread',
      symbol: 'NVDA',
      quantity: '1',
      intendedEntryPrice: '2.00',
      expirationDate: '2026-12-18',
      lowerStrike: '95',
      higherStrike: '100',
      spreadStopPrice: '0.80',
      spreadTargetPrice: '4.20',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;
    expect(res.structureCashflow).toBe('Debit');
    expect(res.positionSide).toBe('Long');
    expect(res.plannedLegs!.map((l) => ({ side: l.side, occ: l.optionContract?.occKey }))).toEqual([
      { side: 'Short', occ: 'NVDA261218P00095000' },
      { side: 'Long', occ: 'NVDA261218P00100000' },
    ]);
    expect(res.plannedLegs![1]?.exerciseIntent).toBe('NotAuthorizedInAdvance');
    expect(res.baseline.originalPlannedRisk).toEqual({ num: 120n, den: 1n });
    expect(res.baseline.originalPlannedReward).toEqual({ num: 220n, den: 1n });
  });

  it('computes exact leg order and 1R for Vertical Put Credit Spread', () => {
    const res = assessTradePlan({
      strategyProductKey: 'vertical-put-credit-spread',
      symbol: 'QQQ',
      quantity: '2',
      intendedEntryPrice: '1.80',
      expirationDate: '2026-12-18',
      lowerStrike: '95',
      higherStrike: '100',
      spreadStopPrice: '3.60',
      spreadTargetPrice: '0.40',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;
    expect(res.structureCashflow).toBe('Credit');
    expect(res.positionSide).toBe('Short');
    expect(res.plannedLegs!.map((l) => ({ side: l.side, occ: l.optionContract?.occKey }))).toEqual([
      { side: 'Long', occ: 'QQQ261218P00095000' },
      { side: 'Short', occ: 'QQQ261218P00100000' },
    ]);
    expect(res.baseline.originalPlannedRisk).toEqual({ num: 360n, den: 1n });
    expect(res.baseline.originalPlannedReward).toEqual({ num: 280n, den: 1n });
  });

  it('supports Underlying-only Stops & Targets using net spread expiration intrinsic', () => {
    const bullCredit = assessTradePlan({
      strategyProductKey: 'vertical-put-credit-spread',
      symbol: 'SPY',
      quantity: '1',
      intendedEntryPrice: '1.80',
      expirationDate: '2026-12-18',
      lowerStrike: '95',
      higherStrike: '100',
      underlyingStopPrice: '97.00',
      underlyingTargetPrice: '102.00',
    });

    expect(bullCredit.status).toBe('Accepted');
    if (bullCredit.status !== 'Accepted') return;
    expect(bullCredit.conditions).toHaveLength(2);
    expect(bullCredit.conditions[0]).toMatchObject({
      role: 'Stop',
      target: 'Underlying',
      direction: 'AtOrBelow',
      monetaryBasis: 'ExpirationIntrinsic',
    });
    expect(bullCredit.conditions[1]).toMatchObject({
      role: 'Target',
      target: 'Underlying',
      direction: 'AtOrAbove',
      monetaryBasis: 'ExpirationIntrinsic',
    });
    expect(bullCredit.baseline.originalPlannedRisk).toEqual({ num: 120n, den: 1n });
    expect(bullCredit.baseline.originalPlannedReward).toEqual({ num: 180n, den: 1n });
  });

  it('combines Spread + Underlying OR Stops & Targets using nearest positive boundary for 1R', () => {
    const res = assessTradePlan({
      strategyProductKey: 'vertical-call-debit-spread',
      symbol: 'AAPL',
      quantity: '1',
      intendedEntryPrice: '3.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '1.50',
      underlyingStopPrice: '99.00',
      spreadTargetPrice: '7.50',
      underlyingTargetPrice: '107.00',
    });

    expect(res.status).toBe('Accepted');
    if (res.status !== 'Accepted') return;
    expect(res.conditions).toHaveLength(4);
    expect(res.baseline.originalPlannedRisk).toEqual({ num: 150n, den: 1n });
    expect(res.baseline.originalPlannedReward).toEqual({ num: 400n, den: 1n });
    expect(toRatioString(res.baseline.plannedRewardToRisk)).toBe('2.67R');
  });

  it('rejects ObjectiveCriteria mode on Vertical Spreads per OV-10', () => {
    const res = assessTradePlan({
      strategyProductKey: 'vertical-call-debit-spread',
      symbol: 'AAPL',
      quantity: '1',
      intendedEntryPrice: '3.00',
      contractMode: 'ObjectiveCriteria',
      expirationRule: '30-45 DTE',
      strikeRule: 'ATM/OTM',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });

    expect(res.status).toBe('Rejected');
    if (res.status !== 'Rejected') return;
    expect(res.errors.some((e) => e.field === 'expirationDate')).toBe(true);
  });

  it('rejects equal/inverted strikes and entry price outside (0, width)', () => {
    const inverted = assessTradePlan({
      strategyProductKey: 'vertical-call-debit-spread',
      symbol: 'AAPL',
      quantity: '1',
      intendedEntryPrice: '10.00',
      expirationDate: '2026-12-18',
      lowerStrike: '110',
      higherStrike: '100',
      spreadStopPrice: '1.50',
      spreadTargetPrice: '7.00',
    });
    expect(inverted.status).toBe('Rejected');
    if (inverted.status === 'Rejected') {
      expect(inverted.errors.some((e) => e.field === 'higherStrike')).toBe(true);
    }

    const overWidth = assessTradePlan({
      strategyProductKey: 'vertical-call-debit-spread',
      symbol: 'AAPL',
      quantity: '1',
      intendedEntryPrice: '10.00',
      expirationDate: '2026-12-18',
      lowerStrike: '100',
      higherStrike: '110',
      spreadStopPrice: '5.00',
      spreadTargetPrice: '12.00',
    });
    expect(overWidth.status).toBe('Rejected');
    if (overWidth.status === 'Rejected') {
      expect(overWidth.errors.map((e) => e.field)).toEqual(
        expect.arrayContaining(['intendedEntryPrice', 'spreadTargetPrice']),
      );
    }
  });

  it('rejects Debit/Credit Stop or Target outside [0, width], wrong direction, or fractional quantity', () => {
    const badCredit = assessTradePlan({
      strategyProductKey: 'vertical-put-credit-spread',
      symbol: 'QQQ',
      quantity: '1.5',
      intendedEntryPrice: '2.00',
      expirationDate: '2026-12-18',
      lowerStrike: '95',
      higherStrike: '100',
      spreadStopPrice: '5.50',
      spreadTargetPrice: '2.50',
    });
    expect(badCredit.status).toBe('Rejected');
    if (badCredit.status === 'Rejected') {
      expect(badCredit.errors.map((e) => e.field)).toEqual(
        expect.arrayContaining(['quantity', 'spreadStopPrice', 'spreadTargetPrice']),
      );
    }
  });

  it('evaluates multi-leg ExpirationIntrinsic and Spread DirectPrice in conditions helpers', () => {
    const c100 = buildValidatedOptionContractSpec({
      underlyingSymbol: 'AAPL',
      expirationDate: '2026-12-18',
      strike: '100',
      right: 'Call',
    });
    const c110 = buildValidatedOptionContractSpec({
      underlyingSymbol: 'AAPL',
      expirationDate: '2026-12-18',
      strike: '110',
      right: 'Call',
    });
    expect(c100.ok && c110.ok).toBe(true);
    if (!c100.ok || !c110.ok) return;

    const synthesized = resolveEffectivePlanConditions({
      instrumentKind: 'Option',
      positionSide: 'Long',
      isMultiLeg: true,
      stopPrice: ExactNumber.toJSON(fromDecimalString('1.50')),
      targetPrice: ExactNumber.toJSON(fromDecimalString('7.00')),
    });
    expect(synthesized.map((c) => c.target)).toEqual(['Spread', 'Spread']);

    const atUndTarget = computeConditionBoundaryTotalPnl({
      cond: {
        id: 'cond-target-u',
        role: 'Target',
        target: 'Underlying',
        direction: 'AtOrAbove',
        triggerPrice: ExactNumber.toJSON(fromInteger(108)),
        monetaryBasis: 'ExpirationIntrinsic',
      },
      realizedPnl: fromInteger(0),
      avgEntry: fromInteger(3),
      openQty: fromInteger(2),
      plannedQty: fromInteger(2),
      unconsumedFee: fromInteger(4),
      sideMult: fromInteger(100),
      contract: null,
      openLegs: [
        {
          contract: c100.spec,
          positionSide: 'Long',
          openQuantity: fromInteger(2),
          averageEntryPrice: fromInteger(5),
        },
        {
          contract: c110.spec,
          positionSide: 'Short',
          openQuantity: fromInteger(2),
          averageEntryPrice: fromInteger(2),
        },
      ],
    });
    expect(atUndTarget).toEqual({ num: 996n, den: 1n });

    const exitConf = assessExitPlanConformance({
      instrumentKind: 'Option',
      positionSide: 'Long',
      closingSide: 'Sell',
      isMultiLeg: true,
      quantityRaw: '1',
      fillPriceRaw: '7.00',
      openSharesDisplay: '2',
      conditions: synthesized,
    });
    expect(exitConf.matchesLine).toBe('Target');
    expect(exitConf.isPartial).toBe(true);
    expect(exitConf.messages[0]).toContain('2 spreads');
  });

  it('satisfies fast-check invariant that Debit max profit + max loss equals width * qty * 100', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 200 }),
        fc.integer({ min: 2, max: 20 }),
        fc.integer({ min: 1, max: 5 }),
        (k1, w, qty) => {
          const k2 = k1 + w;
          const entry = (w * 0.4).toFixed(2);
          const stop = (w * 0.1).toFixed(2);
          const target = (w * 0.85).toFixed(2);
          const res = assessTradePlan({
            strategyProductKey: 'vertical-call-debit-spread',
            symbol: 'AAPL',
            quantity: String(qty),
            intendedEntryPrice: entry,
            expirationDate: '2026-12-18',
            lowerStrike: String(k1),
            higherStrike: String(k2),
            spreadStopPrice: stop,
            spreadTargetPrice: target,
          });
          expect(res.status).toBe('Accepted');
          if (res.status !== 'Accepted') return;
          const totalWidthDollars = mul(
            fromInteger(w),
            mul(fromInteger(qty), fromInteger(100)),
          );
          const maxLossAtZero = mul(
            res.intendedEntryPrice,
            mul(res.quantity, fromInteger(100)),
          );
          const maxProfitAtWidth = mul(
            sub(res.spreadWidth!, res.intendedEntryPrice),
            mul(res.quantity, fromInteger(100)),
          );
          expect(toMoneyString(add(maxLossAtZero, maxProfitAtWidth))).toBe(
            toMoneyString(totalWidthDollars),
          );
          expect(res.baseline.originalPlannedRisk.num).toBeGreaterThan(0n);
        },
      ),
      { numRuns: 25 },
    );
  });
});
