import {
  ExactNumber,
  fromInteger,
  isPositive,
  mul,
  normalizeRational,
  sub,
  toDecimalString,
  type Rational,
  type SerializedRational,
} from './exact-number';

export type TradeInstrumentKind = 'Stock' | 'Option';
export type OptionRight = 'Call' | 'Put';
export type PositionSide = 'Long' | 'Short';
export type StructureCashflow = 'Debit' | 'Credit';
export type ExerciseIntent = 'NotAuthorizedInAdvance' | 'Authorized';
export type ConditionTarget = 'Underlying' | 'Option' | 'Spread';
export type ConditionDirection = 'AtOrBelow' | 'AtOrAbove';
export type ConditionMonetaryBasis = 'DirectPrice' | 'ExpirationIntrinsic' | 'FrozenLossBoundary';
export type PlannedLegMismatchField = 'underlying' | 'expirationDate' | 'strike' | 'right' | 'side';

export interface PlannedLegRecord {
  readonly id: string;
  readonly roleIndex: number;
  readonly instrument: 'Stock' | 'Call' | 'Put';
  readonly side: PositionSide;
  readonly relativeQuantity: number;
  readonly plannedQuantity: SerializedRational;
  readonly optionContract: OptionContractSpec | null;
  readonly selectionCriteria: ObjectiveSelectionCriteria | null;
  readonly exerciseIntent?: ExerciseIntent;
}

export interface OptionContractSpec {
  readonly underlyingSymbol: string;
  readonly expirationDate: string;
  readonly strike: SerializedRational;
  readonly right: OptionRight;
  readonly multiplier: 100;
  readonly occKey: string;
}

export interface ObjectiveSelectionCriteria {
  readonly expirationRule: string;
  readonly strikeRule: string;
}

export interface PlanConditionRecord {
  readonly id: string;
  readonly role: 'Stop' | 'Target';
  readonly target: ConditionTarget;
  readonly direction: ConditionDirection;
  readonly triggerPrice: SerializedRational;
  readonly monetaryBasis: ConditionMonetaryBasis;
  readonly frozenLossDollars?: SerializedRational;
  readonly frozenRewardDollars?: SerializedRational;
}

export interface StrategyShapeMeta {
  readonly instrumentKind: TradeInstrumentKind;
  readonly positionSide: PositionSide;
  readonly right: OptionRight | null;
  readonly multiplier: 1 | 100;
  readonly openingSide: 'Buy' | 'Sell';
  readonly closingSide: 'Buy' | 'Sell';
  readonly unitSingular: 'share' | 'contract';
  readonly unitPlural: 'shares' | 'contracts';
  readonly isMultiLeg: boolean;
  readonly legCount: number;
  readonly structureCashflow: StructureCashflow | null;
}

export function isValidYmdDate(ymd: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

export function normalizeUnderlyingSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

export function buildOccOptionKey(params: {
  readonly underlyingSymbol: string;
  readonly expirationDate: string;
  readonly strike: Rational;
  readonly right: OptionRight;
}): string | null {
  const root = normalizeUnderlyingSymbol(params.underlyingSymbol);
  if (!/^[A-Z0-9.-]{1,12}$/.test(root)) return null;

  const exp = params.expirationDate;
  if (!isValidYmdDate(exp)) return null;
  const expYear = Number(exp.slice(0, 4));
  if (expYear < 2000 || expYear > 2099) return null;

  if (!isPositive(params.strike)) return null;
  // Strike must be < 100,000 and representable in exact thousandths of a dollar (OCC integer * 1000)
  const scaled = mul(params.strike, fromInteger(1000));
  if (scaled.den !== 1n) return null;
  if (scaled.num <= 0n || scaled.num > 99_999_999n) return null;

  const yy = exp.slice(2, 4);
  const mm = exp.slice(5, 7);
  const dd = exp.slice(8, 10);
  const rightChar = params.right === 'Call' ? 'C' : 'P';
  const strikePadded = scaled.num.toString().padStart(8, '0');
  return `${root}${yy}${mm}${dd}${rightChar}${strikePadded}`;
}

export function parseOccOptionKey(key: string): {
  readonly root: string;
  readonly expirationDate: string;
  readonly right: OptionRight;
  readonly strike: Rational;
} | null {
  const match = /^([A-Z0-9.-]{1,12})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/.exec(key.trim().toUpperCase());
  if (!match) return null;
  const root = match[1]!;
  const expirationDate = `20${match[2]!}-${match[3]!}-${match[4]!}`;
  if (!isValidYmdDate(expirationDate)) return null;
  const right: OptionRight = match[5] === 'C' ? 'Call' : 'Put';
  const milli = BigInt(match[6]!);
  if (milli <= 0n) return null;
  const strike = normalizeRational(milli, 1000n);
  return { root, expirationDate, right, strike };
}

export function isOccOptionKey(key: string): boolean {
  return parseOccOptionKey(key) !== null;
}

export function computeOptionIntrinsic(
  right: OptionRight,
  strike: Rational,
  underlyingPrice: Rational,
): Rational {
  const zero = fromInteger(0);
  const diff = right === 'Call' ? sub(underlyingPrice, strike) : sub(strike, underlyingPrice);
  return isPositive(diff) ? diff : zero;
}

export function formatStrikeShort(strike: Rational): string {
  if (strike.den === 1n) {
    return `$${strike.num.toString()}`;
  }
  const scaled1000 = mul(strike, fromInteger(1000));
  if (scaled1000.den === 1n && scaled1000.num % 10n !== 0n) {
    return `$${toDecimalString(strike, 3).replace(/0+$/, '')}`;
  }
  return `$${toDecimalString(strike, 2)}`;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function formatExpirationShort(expirationDate: string): string {
  const exp = expirationDate.trim();
  if (!isValidYmdDate(exp)) return expirationDate;
  const year = Number(exp.slice(0, 4));
  const month = Number(exp.slice(5, 7));
  const day = Number(exp.slice(8, 10));
  return `${day} ${SHORT_MONTHS[month - 1] ?? ''} ${year}`;
}

export function formatExpirationMonthDay(expirationDate: string): string {
  const exp = expirationDate.trim();
  if (!isValidYmdDate(exp)) return expirationDate;
  const month = Number(exp.slice(5, 7));
  const day = Number(exp.slice(8, 10));
  return `${SHORT_MONTHS[month - 1] ?? ''} ${day}`;
}

export function formatOptionContractLabel(spec: OptionContractSpec): string {
  const strike = formatStrikeShort(ExactNumber.fromJSON(spec.strike));
  return `${spec.underlyingSymbol} ${formatExpirationShort(spec.expirationDate)} ${strike} ${spec.right}`;
}

export function formatOptionContractShort(spec: OptionContractSpec): string {
  const strike = formatStrikeShort(ExactNumber.fromJSON(spec.strike));
  return `${formatExpirationMonthDay(spec.expirationDate)} ${strike} ${spec.right}`;
}

function buildOptionShapeMeta(params: {
  readonly right: OptionRight;
  readonly isShort: boolean;
  readonly isMultiLeg: boolean;
  readonly legCount: number;
  readonly structureCashflow: StructureCashflow | null;
}): StrategyShapeMeta {
  return {
    instrumentKind: 'Option',
    positionSide: params.isShort ? 'Short' : 'Long',
    right: params.right,
    multiplier: 100,
    openingSide: params.isShort ? 'Sell' : 'Buy',
    closingSide: params.isShort ? 'Buy' : 'Sell',
    unitSingular: 'contract',
    unitPlural: 'contracts',
    isMultiLeg: params.isMultiLeg,
    legCount: params.legCount,
    structureCashflow: params.structureCashflow,
  };
}

export function getStrategyShapeMeta(strategy?: {
  readonly productKey?: string | null;
  readonly shape?: {
    readonly roles: readonly {
      readonly instrument: 'Stock' | 'Call' | 'Put';
      readonly side: 'Long' | 'Short';
      readonly relativeQuantity?: number;
    }[];
  };
} | null): StrategyShapeMeta {
  const roles = strategy?.shape?.roles ?? [];
  const firstRole = roles[0];
  if (
    roles.length === 2 &&
    firstRole &&
    (firstRole.instrument === 'Call' || firstRole.instrument === 'Put') &&
    roles[1]!.instrument === firstRole.instrument &&
    roles[1]!.side !== firstRole.side
  ) {
    // Roles are ordered lower strike -> higher strike: Call Debit is [Long, Short], Put Debit is [Short, Long].
    const isDebit =
      (firstRole.instrument === 'Call' && firstRole.side === 'Long') ||
      (firstRole.instrument === 'Put' && firstRole.side === 'Short');
    return buildOptionShapeMeta({
      right: firstRole.instrument,
      isShort: !isDebit,
      isMultiLeg: true,
      legCount: 2,
      structureCashflow: isDebit ? 'Debit' : 'Credit',
    });
  }
  if (firstRole && (firstRole.instrument === 'Call' || firstRole.instrument === 'Put')) {
    return buildOptionShapeMeta({
      right: firstRole.instrument,
      isShort: firstRole.side === 'Short',
      isMultiLeg: false,
      legCount: 1,
      structureCashflow: null,
    });
  }
  const stockSide: PositionSide = firstRole?.side === 'Short' ? 'Short' : 'Long';
  const isShortStock = stockSide === 'Short';
  return {
    instrumentKind: 'Stock',
    positionSide: stockSide,
    right: null,
    multiplier: 1,
    openingSide: isShortStock ? 'Sell' : 'Buy',
    closingSide: isShortStock ? 'Buy' : 'Sell',
    unitSingular: 'share',
    unitPlural: 'shares',
    isMultiLeg: false,
    legCount: 1,
    structureCashflow: null,
  };
}

export interface OptionContractValidationError {
  readonly field: 'symbol' | 'expirationDate' | 'strike' | 'right';
  readonly code:
    | 'InvalidSymbol'
    | 'InvalidExpirationDate'
    | 'ExpirationYearOutOfRange'
    | 'ExpirationBeforeMinDate'
    | 'InvalidStrike'
    | 'StrikeOutOfOccBounds'
    | 'InvalidRight';
  readonly message: string;
}

export type BuildValidatedOptionContractSpecResult =
  | {
      readonly ok: true;
      readonly spec: OptionContractSpec;
      readonly strikeRational: Rational;
    }
  | {
      readonly ok: false;
      readonly errors: readonly OptionContractValidationError[];
    };

/**
 * Validates option contract inputs and builds a canonical OptionContractSpec and OCC key.
 */
export function buildValidatedOptionContractSpec(params: {
  readonly underlyingSymbol: string;
  readonly expirationDate: string;
  readonly strike: string | Rational | SerializedRational;
  readonly right: OptionRight | null | undefined;
  readonly minExpirationDate?: string | null;
}): BuildValidatedOptionContractSpecResult {
  const errors: OptionContractValidationError[] = [];
  const root = normalizeUnderlyingSymbol(params.underlyingSymbol);
  if (!/^[A-Z0-9.-]{1,12}$/.test(root)) {
    errors.push({
      field: 'symbol',
      code: 'InvalidSymbol',
      message: 'Underlying symbol must be 1–12 characters (A–Z, 0–9, ., -).',
    });
  }

  if (params.right !== 'Call' && params.right !== 'Put') {
    errors.push({
      field: 'right',
      code: 'InvalidRight',
      message: 'Option right must be Call or Put.',
    });
  }

  const exp = params.expirationDate.trim();
  if (!isValidYmdDate(exp)) {
    errors.push({
      field: 'expirationDate',
      code: 'InvalidExpirationDate',
      message: 'Enter a valid contract expiration date (YYYY-MM-DD).',
    });
  } else {
    const expYear = Number(exp.slice(0, 4));
    if (expYear < 2000 || expYear > 2099) {
      errors.push({
        field: 'expirationDate',
        code: 'ExpirationYearOutOfRange',
        message: 'Expiration year must be between 2000 and 2099 for OCC option contracts.',
      });
    } else if (params.minExpirationDate && exp < params.minExpirationDate) {
      errors.push({
        field: 'expirationDate',
        code: 'ExpirationBeforeMinDate',
        message: 'Contract expiration date cannot be earlier than execution date.',
      });
    }
  }

  let strikeRat: Rational | null = null;
  if (typeof params.strike === 'string') {
    strikeRat = ExactNumber.tryFromDecimalString(params.strike.trim());
  } else if (typeof params.strike === 'object' && params.strike !== null) {
    if (typeof params.strike.num === 'bigint' && typeof params.strike.den === 'bigint') {
      strikeRat =
        params.strike.den > 0n
          ? normalizeRational(params.strike.num, params.strike.den)
          : null;
    } else {
      try {
        strikeRat = ExactNumber.fromJSON(params.strike as SerializedRational);
      } catch {
        strikeRat = null;
      }
    }
  }

  let strikeValid = false;
  if (!strikeRat || !isPositive(strikeRat)) {
    errors.push({
      field: 'strike',
      code: 'InvalidStrike',
      message: 'Strike price must be greater than zero.',
    });
  } else {
    const scaled = mul(strikeRat, fromInteger(1000));
    if (scaled.den !== 1n || scaled.num <= 0n || scaled.num > 99_999_999n) {
      errors.push({
        field: 'strike',
        code: 'StrikeOutOfOccBounds',
        message: 'Strike price must be below $100,000 with at most 3 decimal places.',
      });
    } else {
      strikeValid = true;
    }
  }

  if (errors.length > 0 || !strikeValid || !strikeRat || !params.right) {
    return { ok: false, errors };
  }

  const occKey = buildOccOptionKey({
    underlyingSymbol: root,
    expirationDate: exp,
    strike: strikeRat,
    right: params.right,
  });
  if (!occKey) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    spec: {
      underlyingSymbol: root,
      expirationDate: exp,
      strike: ExactNumber.toJSON(strikeRat),
      right: params.right,
      multiplier: 100,
      occKey,
    },
    strikeRational: strikeRat,
  };
}
