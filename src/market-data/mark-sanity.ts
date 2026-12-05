import {
  abs,
  cmp,
  div,
  formatMarkRaw,
  fromDecimalString,
  fromInteger,
  isNegative,
  isPositive,
  isZero,
  mul,
  normalizeRational,
  sub,
  toDecimalString,
  toMoneyString,
  tryFromDecimalString,
  type Rational,
} from '../shared/exact-number';
import { computeOptionIntrinsic } from '../shared/instrument';

export type MarkSanityCheck =
  | { readonly status: 'Ok'; readonly price: Rational }
  | { readonly status: 'Error'; readonly message: string }
  | { readonly status: 'ConfirmZeroOption'; readonly message: string }
  | {
      readonly status: 'ConfirmDecimalSlip';
      readonly enteredDisplay: string;
      readonly suggestedDisplay: string;
      readonly suggestedRaw: string;
      readonly message: string;
    }
  | {
      readonly status: 'ConfirmOutlier';
      readonly pctMoveDisplay: string;
      readonly message: string;
    };

export interface MarkBatchRowContext {
  readonly symbol: string;
  readonly instrumentKind: 'Stock' | 'Option';
  readonly expirationDate: string | null;
  readonly earliestEntryDate: string;
  readonly referencePrice: Rational | null;
  readonly todayMarkRaw: string;
  readonly todayMarkSource?: 'Manual' | 'Provider' | null;
  readonly skippedMarksByDate: Readonly<Record<string, string>>;
  readonly skippedMarkSourcesByDate?: Readonly<Record<string, 'Manual' | 'Provider' | null>>;
}

export interface MarkBatchSanityEntry {
  readonly key: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly price: string;
  readonly intent: 'Initial' | 'Override' | 'Correction';
}

export interface OptionIntrinsicSuggestion {
  readonly value: Rational;
  readonly raw: string;
  readonly display: string;
  readonly isItm: boolean;
}

export interface MarkBatchCellFailure {
  readonly key: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly message: string;
}

export type MarkSanityPendingConfirmation = Exclude<
  MarkSanityCheck,
  { readonly status: 'Ok' } | { readonly status: 'Error' }
>;

export interface MarkBatchSanityResult {
  readonly readyToSave: boolean;
  readonly entries: readonly MarkBatchSanityEntry[];
  readonly checksByKey: Readonly<Record<string, MarkSanityCheck>>;
  readonly errors: readonly MarkBatchCellFailure[];
  readonly pendingConfirmations: Readonly<Record<string, MarkSanityPendingConfirmation>>;
}

/**
 * Pure OV-03 stock typo & outlier sanity check for the Marks grid:
 * - Rejects <= $0.00 for stocks
 * - Detects ~10x decimal slips (e.g. typing 440 when prior was $44.00 -> "$44.00 or $440.00?")
 * - Flags > 5% stock moves for explicit confirmation
 */
export function checkStockMarkSanity(
  rawInput: string,
  referencePrice: Rational | null,
): MarkSanityCheck {
  const price = tryFromDecimalString(rawInput);
  if (!price) {
    return { status: 'Error', message: 'Enter a valid price (e.g., 145.50).' };
  }
  if (!isPositive(price)) {
    return { status: 'Error', message: 'Stock Mark must be greater than $0.00.' };
  }

  if (referencePrice && isPositive(referencePrice)) {
    const ratio = div(price, referencePrice);
    const nearLo = fromDecimalString('0.4');
    const nearHi = fromDecimalString('2.5');
    // Check ~10x upward decimal slip (ratio between 7x and 13x) using 2-decimal rounded suggestion
    if (cmp(ratio, fromInteger(7)) >= 0 && cmp(ratio, fromInteger(13)) <= 0) {
      const divided = fromDecimalString(toDecimalString(div(price, fromInteger(10)), 2));
      if (
        isPositive(divided) &&
        cmp(div(divided, referencePrice), nearLo) >= 0 &&
        cmp(div(divided, referencePrice), nearHi) <= 0
      ) {
        return {
          status: 'ConfirmDecimalSlip',
          enteredDisplay: toMoneyString(price),
          suggestedDisplay: toMoneyString(divided),
          suggestedRaw: toDecimalString(divided, 2),
          message: `${toMoneyString(divided)} or ${toMoneyString(price)}?`,
        };
      }
    }
    // Check ~10x downward decimal slip (ratio between 1/13 and 1/7) using 2-decimal rounded suggestion
    const invRatio = div(referencePrice, price);
    if (cmp(invRatio, fromInteger(7)) >= 0 && cmp(invRatio, fromInteger(13)) <= 0) {
      const multiplied = fromDecimalString(toDecimalString(mul(price, fromInteger(10)), 2));
      if (
        isPositive(multiplied) &&
        cmp(div(multiplied, referencePrice), nearLo) >= 0 &&
        cmp(div(multiplied, referencePrice), nearHi) <= 0
      ) {
        return {
          status: 'ConfirmDecimalSlip',
          enteredDisplay: toMoneyString(price),
          suggestedDisplay: toMoneyString(multiplied),
          suggestedRaw: toDecimalString(multiplied, 2),
          message: `${toMoneyString(multiplied)} or ${toMoneyString(price)}?`,
        };
      }
    }

    const pctMove = div(abs(sub(price, referencePrice)), referencePrice);
    const fivePercent = fromDecimalString('0.05');
    if (cmp(pctMove, fivePercent) > 0) {
      const pctNum = toDecimalString(
        div(abs(sub(price, referencePrice)), div(referencePrice, fromInteger(100))),
        1,
      );
      return {
        status: 'ConfirmOutlier',
        pctMoveDisplay: `${pctNum}%`,
        message: `${pctNum}% move from ${toMoneyString(referencePrice)} — confirm?`,
      };
    }
  }

  return { status: 'Ok', price };
}

/**
 * Pure OV-03 option typo & outlier sanity check for the Marks grid:
 * - Allows $0.00 cleanly on expirationDate; prompts "Worth nothing?" pre-expiration
 * - Flags moves outside -50% / +100% of prior Mark (checking 10x/100x decimal slips in [0.4, 2.5])
 */
export function checkOptionMarkSanity(
  rawInput: string,
  referencePrice: Rational | null,
  options?: { readonly sessionDate?: string; readonly expirationDate?: string },
): MarkSanityCheck {
  const price = tryFromDecimalString(rawInput);
  if (!price || isNegative(price)) {
    return { status: 'Error', message: 'Enter a valid non-negative option price (e.g., 2.50).' };
  }
  if (isZero(price)) {
    if (options?.expirationDate && options?.sessionDate && options.sessionDate >= options.expirationDate) {
      return { status: 'Ok', price };
    }
    return { status: 'ConfirmZeroOption', message: 'Worth nothing?' };
  }

  if (referencePrice && isPositive(referencePrice)) {
    const ratio = div(price, referencePrice);
    const half = normalizeRational(1n, 2n);
    const two = fromInteger(2);
    if (cmp(ratio, half) < 0 || cmp(ratio, two) > 0) {
      const nearLo = fromDecimalString('0.4');
      const nearHi = fromDecimalString('2.5');
      const candidates = [
        div(price, fromInteger(10)),
        div(price, fromInteger(100)),
        mul(price, fromInteger(10)),
        mul(price, fromInteger(100)),
      ]
        .map((c) => fromDecimalString(toDecimalString(c, 2)))
        .filter((rounded) => {
          if (!isPositive(rounded)) return false;
          const cr = div(rounded, referencePrice);
          return cmp(cr, nearLo) >= 0 && cmp(cr, nearHi) <= 0;
        });
      if (candidates.length > 0) {
        let best = candidates[0]!;
        let bestErr = Number.POSITIVE_INFINITY;
        for (const c of candidates) {
          const crNum = Number(toDecimalString(div(c, referencePrice), 6));
          const err = Math.abs(Math.log(crNum));
          if (err < bestErr) {
            bestErr = err;
            best = c;
          }
        }
        return {
          status: 'ConfirmDecimalSlip',
          enteredDisplay: toMoneyString(price),
          suggestedDisplay: toMoneyString(best),
          suggestedRaw: toDecimalString(best, 2),
          message: `${toMoneyString(best)} or ${toMoneyString(price)}?`,
        };
      }

      const pctNum = toDecimalString(
        div(abs(sub(price, referencePrice)), div(referencePrice, fromInteger(100))),
        1,
      );
      const signedPrefix = cmp(price, referencePrice) >= 0 ? '+' : '-';
      return {
        status: 'ConfirmOutlier',
        pctMoveDisplay: `${signedPrefix}${pctNum}%`,
        message: `${signedPrefix}${pctNum}% from ${toMoneyString(referencePrice)}. Right?`,
      };
    }
  }

  return { status: 'Ok', price };
}

/**
 * Exact Option A intrinsic fallback value from one session's Underlying close and Option strike.
 * Call = max(0, U - K), Put = max(0, K - U). Returns null when Underlying close is absent/non-positive.
 */
export function computeOptionIntrinsicFromUnderlying(params: {
  readonly right: 'Call' | 'Put';
  readonly strike: Rational;
  readonly underlyingPriceRaw: string;
}): OptionIntrinsicSuggestion | null {
  const underlying = tryFromDecimalString(params.underlyingPriceRaw.trim());
  if (!underlying || !isPositive(underlying)) return null;
  const value = computeOptionIntrinsic(params.right, params.strike, underlying);
  return {
    value,
    raw: formatMarkRaw(value),
    display: toMoneyString(value),
    isItm: isPositive(value),
  };
}

/**
 * Validates and sanity-checks a full Marks grid submission (chronological skipped sessions + reviewDate)
 * as a pure in-process step, chaining each accepted prior session price as the reference for the next date.
 */
export function checkMarkBatchSanity(params: {
  readonly reviewDate: string;
  readonly rows: readonly MarkBatchRowContext[];
  readonly skippedSessionDates: readonly string[];
  readonly skippedDrafts: Readonly<Record<string, string>>;
  readonly todayDrafts: Readonly<Record<string, string>>;
  readonly confirmedKeys?: ReadonlySet<string>;
}): MarkBatchSanityResult {
  const orderedSkipped = [...params.skippedSessionDates]
    .filter((d) => d < params.reviewDate)
    .sort();

  const entries: MarkBatchSanityEntry[] = [];
  const checksByKey: Record<string, MarkSanityCheck> = {};
  const errors: MarkBatchCellFailure[] = [];
  const pendingConfirmations: Record<string, MarkSanityPendingConfirmation> = {};

  const checkCell = (
    row: MarkBatchRowContext,
    sessionDate: string,
    key: string,
    raw: string,
    saved: string,
    savedSource: 'Manual' | 'Provider' | null | undefined,
    rollingRef: Rational | null,
  ): Rational | null => {
    const check =
      row.instrumentKind === 'Option'
        ? checkOptionMarkSanity(raw, rollingRef, {
            sessionDate,
            expirationDate: row.expirationDate ?? undefined,
          })
        : checkStockMarkSanity(raw, rollingRef);
    checksByKey[key] = check;

    if (check.status === 'Error') {
      errors.push({
        key,
        symbol: row.symbol,
        sessionDate,
        message: check.message,
      });
      return rollingRef;
    }

    const intent: 'Initial' | 'Override' | 'Correction' = !saved
      ? 'Initial'
      : savedSource === 'Provider'
        ? 'Override'
        : 'Correction';
    if (check.status === 'Ok') {
      entries.push({ key, symbol: row.symbol, sessionDate, price: raw, intent });
      return check.price;
    }

    if (params.confirmedKeys?.has(key)) {
      entries.push({ key, symbol: row.symbol, sessionDate, price: raw, intent });
      return tryFromDecimalString(raw) ?? rollingRef;
    }

    pendingConfirmations[key] = check;
    return rollingRef;
  };

  for (const row of params.rows) {
    let rollingRef: Rational | null = row.referencePrice;

    for (const skDate of orderedSkipped) {
      if (skDate < row.earliestEntryDate) continue;
      const key = `${row.symbol}::${skDate}`;
      const saved = (row.skippedMarksByDate[skDate] ?? '').trim();
      const savedSource = row.skippedMarkSourcesByDate?.[skDate] ?? null;
      const raw = (params.skippedDrafts[key] ?? '').trim();
      if (!raw || raw === saved) {
        if (saved) {
          const parsedSaved = tryFromDecimalString(saved);
          if (parsedSaved) rollingRef = parsedSaved;
        }
        continue;
      }
      rollingRef = checkCell(row, skDate, key, raw, saved, savedSource, rollingRef);
    }

    const todayKey = `${row.symbol}::${params.reviewDate}`;
    const todaySaved = row.todayMarkRaw.trim();
    const todayRaw = (params.todayDrafts[row.symbol] ?? '').trim();
    if (todayRaw && todayRaw !== todaySaved) {
      checkCell(row, params.reviewDate, todayKey, todayRaw, todaySaved, row.todayMarkSource, rollingRef);
    }
  }

  return {
    readyToSave:
      errors.length === 0 &&
      Object.keys(pendingConfirmations).length === 0 &&
      entries.length > 0,
    entries,
    checksByKey,
    errors,
    pendingConfirmations,
  };
}
