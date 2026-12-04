import type {
  MarketAcknowledgmentRecord,
  MarketBarRecord,
  MarketMarkRecord,
  MarketMetaRecord,
  MarketProviderConfigRecord,
  PersistenceSeam,
  ReadTxHandle,
} from '../persistence/idb';
import type { LocalSecretStore } from '../persistence/local-secrets';
import type { Clock } from '../shared/clock';
import {
  abs,
  cmp,
  div,
  ExactNumber,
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
import { isOccOptionKey } from '../shared/instrument';
import type { RuntimeNotWritableResult } from '../shared/result';
import type {
  PricingProvider,
  PricingProviderId,
  ProviderDiagnostic,
  ProviderFetchSpan,
  ProviderConnectionTestResult,
} from './pricing-provider';
import {
  getCompletedSessionsBetween,
  isUsTradingDay,
  SESSION_POLICY_REVISION,
} from './session-calendar';

export interface SaveManualMarkBatchItem {
  readonly symbol: string;
  readonly sessionDate: string;
  readonly price: string;
  readonly intent: 'Initial' | 'Override' | 'Correction';
  readonly reason?: string;
}

export type MarketDataSaveCommand =
  | {
      readonly kind: 'SaveManualMark';
      readonly symbol: string;
      readonly sessionDate: string;
      readonly price: string;
      readonly intent: 'Initial' | 'Override' | 'Correction';
      readonly reason?: string;
    }
  | {
      readonly kind: 'SaveManualMarkBatch';
      readonly entries: readonly SaveManualMarkBatchItem[];
    }
  | {
      readonly kind: 'AssertUnavailable';
      readonly symbol: string;
      readonly sessionDate: string;
      readonly reason?: string;
    }
  | {
      readonly kind: 'WithdrawAcknowledgment';
      readonly symbol: string;
      readonly sessionDate: string;
    };

export type MarketDataSaveResult =
  | {
      readonly status: 'Saved';
      readonly snapshotId: number;
      readonly symbol: string;
      readonly sessionDate: string;
      readonly mark?: MarketMarkRecord;
      readonly savedMarks?: readonly MarketMarkRecord[];
      readonly acknowledgment?: MarketAcknowledgmentRecord;
    }
  | {
      readonly status: 'Rejected';
      readonly message: string;
      readonly failures?: readonly {
        readonly symbol: string;
        readonly sessionDate: string;
        readonly message: string;
      }[];
    }
  | RuntimeNotWritableResult;

export interface SymbolMarkFrame {
  readonly symbol: string;
  readonly expectedSessionDate: string;
  readonly todayMark: MarketMarkRecord | null;
  readonly todayAcknowledgment: MarketAcknowledgmentRecord | null;
  readonly priorMark: MarketMarkRecord | null;
}

export interface MarketSeriesRow {
  readonly sessionDate: string;
  readonly mark: MarketMarkRecord | null;
  readonly bar: MarketBarRecord | null;
  readonly unavailableAcknowledged: boolean;
}

export type ProviderConfigurationStatus = 'Disabled' | 'Enabled' | 'NeedsSetup';

export interface ProviderConfigurationView {
  readonly providerId: PricingProviderId | null;
  readonly enabled: boolean;
  readonly status: ProviderConfigurationStatus;
  readonly hasCredential: boolean;
  readonly revision: number;
  readonly updatedAt: string | null;
}

export type ConfigureProviderCommand =
  | {
      readonly kind: 'EnableMarketDataApp';
      readonly apiKey?: string;
      readonly expectedRevision?: number;
    }
  | {
      readonly kind: 'DisableProvider';
      readonly clearCredential?: boolean;
      readonly expectedRevision?: number;
    }
  | {
      readonly kind: 'TestConnection';
      readonly apiKey?: string;
    };

export type ConfigureProviderResult =
  | {
      readonly status: 'Configured';
      readonly configuration: ProviderConfigurationView;
    }
  | {
      readonly status: 'ConnectionTested';
      readonly result: ProviderConnectionTestResult;
    }
  | {
      readonly status: 'Rejected';
      readonly field: 'apiKey' | 'provider';
      readonly message: string;
    }
  | {
      readonly status: 'Conflict';
      readonly currentConfiguration: ProviderConfigurationView;
      readonly message: string;
    }
  | RuntimeNotWritableResult;

export interface RecoverInstrumentTarget {
  readonly symbol: string;
  readonly instrumentKind: 'Stock' | 'Option';
  readonly earliestRelevantDate: string;
}

export interface RecoverMarketDataRequest {
  readonly reviewDate: string;
  readonly instruments: readonly RecoverInstrumentTarget[];
  readonly forceRefresh?: boolean;
}

export interface MarketDataRecoveryResult {
  readonly status: 'Recovered' | 'NotConfigured' | 'NeedsSetup' | 'SkippedReadOnly';
  readonly snapshotId: number;
  readonly providerStatus: ProviderConfigurationStatus;
  readonly recoveredMarksCount: number;
  readonly recoveredBarsCount: number;
  readonly diagnostics: readonly ProviderDiagnostic[];
  readonly bySymbol: Record<string, SymbolMarkFrame>;
  readonly barsBySymbol: ReadonlyMap<string, readonly MarketBarRecord[]>;
}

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

export interface MarketData {
  save(command: MarketDataSaveCommand): Promise<MarketDataSaveResult>;
  getProviderConfiguration(): Promise<ProviderConfigurationView>;
  configureProvider(command: ConfigureProviderCommand): Promise<ConfigureProviderResult>;
  recover(request: RecoverMarketDataRequest): Promise<MarketDataRecoveryResult>;
  resolveFramesInTx(
    tx: ReadTxHandle,
    request: {
      readonly symbols: readonly string[];
      readonly expectedSessionDate: string;
    },
  ): Promise<{
    readonly snapshotId: number;
    readonly bySymbol: Record<string, SymbolMarkFrame>;
  }>;
  loadEffectiveSeriesForSymbolsInTx(
    tx: ReadTxHandle,
    symbols: readonly string[],
    options?: { readonly includeBars?: boolean },
  ): Promise<{
    readonly snapshotId: number;
    readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
    readonly barsBySymbol: ReadonlyMap<string, readonly MarketBarRecord[]>;
    readonly activeAckSet: ReadonlySet<string>;
    readonly activeAckDatesBySymbol: ReadonlyMap<string, readonly string[]>;
  }>;
  resolveFrames(request: {
    readonly symbols: readonly string[];
    readonly expectedSessionDate: string;
  }): Promise<{
    readonly snapshotId: number;
    readonly bySymbol: Record<string, SymbolMarkFrame>;
  }>;
  readSeries(request: {
    readonly symbol: string;
    readonly fromDate: string;
    readonly toDate: string;
  }): Promise<{
    readonly snapshotId: number;
    readonly rows: readonly MarketSeriesRow[];
  }>;
  inspectObservations(request: {
    readonly symbol: string;
    readonly sessionDate: string;
  }): Promise<{
    readonly marks: readonly MarketMarkRecord[];
    readonly bars: readonly MarketBarRecord[];
    readonly acknowledgments: readonly MarketAcknowledgmentRecord[];
  }>;
}

function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function genId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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
  const diff =
    params.right === 'Call'
      ? sub(underlying, params.strike)
      : sub(params.strike, underlying);
  const value = isPositive(diff) ? diff : fromInteger(0);
  return {
    value,
    raw: formatMarkRaw(value),
    display: toMoneyString(value),
    isItm: isPositive(value),
  };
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

function validateManualMarkEntry(
  rawSymbol: string,
  sessionDate: string,
  rawPrice: string,
):
  | { readonly ok: true; readonly symbol: string; readonly sessionDate: string; readonly parsedPrice: Rational }
  | { readonly ok: false; readonly symbol: string; readonly sessionDate: string; readonly message: string } {
  const symbol = normalizeSymbol(rawSymbol);
  if (!symbol) {
    return { ok: false, symbol, sessionDate, message: 'Symbol is required.' };
  }
  if (!isValidYmd(sessionDate)) {
    return {
      ok: false,
      symbol,
      sessionDate,
      message: 'Session date must be a valid YYYY-MM-DD date.',
    };
  }
  if (!isUsTradingDay(sessionDate)) {
    return {
      ok: false,
      symbol,
      sessionDate,
      message: `${sessionDate} is not a U.S. equity trading session.`,
    };
  }
  const parsedPrice = tryFromDecimalString(rawPrice);
  if (!parsedPrice) {
    return {
      ok: false,
      symbol,
      sessionDate,
      message: 'Enter a valid price (e.g., 145.50).',
    };
  }
  const isOptionKey = isOccOptionKey(symbol);
  if (isOptionKey) {
    if (isNegative(parsedPrice)) {
      return {
        ok: false,
        symbol,
        sessionDate,
        message: 'Option Mark price cannot be negative.',
      };
    }
  } else if (!isPositive(parsedPrice)) {
    return {
      ok: false,
      symbol,
      sessionDate,
      message: 'Stock Mark price must be greater than $0.00.',
    };
  }
  return { ok: true, symbol, sessionDate, parsedPrice };
}

export function createMarketData(options: {
  readonly persistence: PersistenceSeam;
  readonly clock: Clock;
  readonly localSecrets?: LocalSecretStore;
  readonly pricingProviders?: Readonly<Partial<Record<PricingProviderId, PricingProvider>>>;
}): MarketData {
  const { persistence, clock, localSecrets, pricingProviders } = options;

  function toProviderConfigView(
    rec: MarketProviderConfigRecord | undefined,
    hasCredential: boolean,
  ): ProviderConfigurationView {
    if (!rec || !rec.enabled || !rec.providerId) {
      return {
        providerId: rec?.providerId ?? null,
        enabled: false,
        status: 'Disabled',
        hasCredential,
        revision: rec?.revision ?? 0,
        updatedAt: rec?.updatedAt ?? null,
      };
    }
    return {
      providerId: rec.providerId,
      enabled: true,
      status: hasCredential ? 'Enabled' : 'NeedsSetup',
      hasCredential,
      revision: rec.revision,
      updatedAt: rec.updatedAt,
    };
  }

  async function readProviderConfigState(): Promise<{
    readonly rec: MarketProviderConfigRecord | undefined;
    readonly hasCredential: boolean;
    readonly view: ProviderConfigurationView;
  }> {
    const [rec, hasCredential] = await Promise.all([
      persistence.runReadTransaction(['market_provider_config'], (tx) =>
        tx.get('market_provider_config', 'singleton'),
      ),
      localSecrets ? localSecrets.hasSecret('marketdata_app') : Promise.resolve(false),
    ]);
    return {
      rec,
      hasCredential,
      view: toProviderConfigView(rec, hasCredential),
    };
  }

  async function resolveFramesInTx(
    tx: ReadTxHandle,
    {
      symbols,
      expectedSessionDate,
    }: {
      readonly symbols: readonly string[];
      readonly expectedSessionDate: string;
    },
  ) {
    const uniqueSymbols = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))];
    const [meta, perSymbol] = await Promise.all([
      tx.get('market_meta', 'singleton'),
      Promise.all(
        uniqueSymbols.map(async (sym) => {
          const [marks, acks] = await Promise.all([
            tx.getAllByIndex('market_marks', 'by_symbol', sym),
            tx.getAllByIndex('market_acknowledgments', 'by_symbol_date', [
              sym,
              expectedSessionDate,
            ]),
          ]);
          return { sym, marks, acks };
        }),
      ),
    ]);

    const bySymbol: Record<string, SymbolMarkFrame> = {};
    for (const { sym, marks, acks } of perSymbol) {
      const symMarks = marks.filter((m) => m.effective);
      const todayMark =
        symMarks.find((m) => m.sessionDate === expectedSessionDate) ?? null;

      const priorMarks = symMarks
        .filter((m) => m.sessionDate < expectedSessionDate)
        .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
      const priorMark = priorMarks[0] ?? null;

      const todayAcknowledgment = acks.find((a) => a.status === 'Active') ?? null;

      bySymbol[sym] = {
        symbol: sym,
        expectedSessionDate,
        todayMark,
        todayAcknowledgment,
        priorMark,
      };
    }

    return {
      snapshotId: meta?.snapshotId ?? 0,
      bySymbol,
    };
  }

  async function loadEffectiveSeriesForSymbolsInTx(
    tx: ReadTxHandle,
    symbols: readonly string[],
    opts?: { readonly includeBars?: boolean },
  ) {
    const includeBars = opts?.includeBars !== false;
    const uniqueSymbols = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))];
    const [meta, perSymbol] = await Promise.all([
      tx.get('market_meta', 'singleton'),
      Promise.all(
        uniqueSymbols.map(async (sym) => {
          const [marks, bars, acks] = await Promise.all([
            tx.getAllByIndex('market_marks', 'by_symbol', sym),
            includeBars ? tx.getAllByIndex('market_bars', 'by_symbol', sym) : Promise.resolve([]),
            tx.getAllByIndex('market_acknowledgments', 'by_symbol', sym),
          ]);
          return { sym, marks, bars, acks };
        }),
      ),
    ]);

    const marksBySymbol = new Map<string, MarketMarkRecord[]>();
    const barsBySymbol = new Map<string, MarketBarRecord[]>();
    const activeAckSet = new Set<string>();
    const activeAckDatesBySymbol = new Map<string, string[]>();

    for (const { sym, marks, bars, acks } of perSymbol) {
      const effectiveMarks = marks.filter((m) => m.effective);
      if (effectiveMarks.length > 0) {
        marksBySymbol.set(sym, effectiveMarks);
      }
      const effectiveBars = bars
        .filter((b) => b.effective)
        .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate));
      if (effectiveBars.length > 0) {
        barsBySymbol.set(sym, effectiveBars);
      }
      const activeDates: string[] = [];
      for (const a of acks) {
        if (a.status === 'Active') {
          activeAckSet.add(`${sym}::${a.sessionDate}`);
          activeDates.push(a.sessionDate);
        }
      }
      if (activeDates.length > 0) {
        activeAckDatesBySymbol.set(sym, activeDates);
      }
    }

    return {
      snapshotId: meta?.snapshotId ?? 0,
      marksBySymbol,
      barsBySymbol,
      activeAckSet,
      activeAckDatesBySymbol,
    };
  }

  return {
    resolveFramesInTx,
    loadEffectiveSeriesForSymbolsInTx,

    async getProviderConfiguration(): Promise<ProviderConfigurationView> {
      return (await readProviderConfigState()).view;
    },

    async configureProvider(command: ConfigureProviderCommand): Promise<ConfigureProviderResult> {
      if (command.kind === 'TestConnection') {
        const provider = pricingProviders?.marketdata_app;
        if (!provider) {
          return {
            status: 'Rejected',
            field: 'provider',
            message: 'MarketData.app provider adapter is not available in this build.',
          };
        }
        const supplied = command.apiKey?.trim() ?? '';
        const token =
          supplied.length > 0
            ? supplied
            : ((localSecrets ? await localSecrets.getSecret('marketdata_app') : null) ?? '');
        if (!token) {
          return {
            status: 'Rejected',
            field: 'apiKey',
            message: 'Enter a MarketData.app API key to test the connection.',
          };
        }
        const result = await provider.testConnection(token);
        return { status: 'ConnectionTested', result };
      }

      if (command.kind === 'EnableMarketDataApp') {
        const current = await readProviderConfigState();
        if (
          command.expectedRevision !== undefined &&
          current.view.revision !== command.expectedRevision
        ) {
          return {
            status: 'Conflict',
            currentConfiguration: current.view,
            message: 'Provider settings changed concurrently. Review the updated status and try again.',
          };
        }

        const trimmed = command.apiKey?.trim();
        const existingKey = localSecrets ? await localSecrets.getSecret('marketdata_app') : null;
        if (command.apiKey !== undefined && (!trimmed || trimmed.length === 0)) {
          return {
            status: 'Rejected',
            field: 'apiKey',
            message: 'MarketData.app API key is required.',
          };
        }
        const finalKey = trimmed && trimmed.length > 0 ? trimmed : existingKey;
        if (!finalKey) {
          return {
            status: 'Rejected',
            field: 'apiKey',
            message: 'MarketData.app API key is required.',
          };
        }
        if (!localSecrets) {
          return {
            status: 'Rejected',
            field: 'provider',
            message: 'Local secret storage is unavailable.',
          };
        }

        const now = clock.nowIso();
        const wroteNewSecret = Boolean(trimmed && trimmed.length > 0);
        if (wroteNewSecret) {
          const secRes = await localSecrets.setSecret('marketdata_app', trimmed!, now);
          if (secRes.status === 'Rejected') {
            return {
              status: 'Rejected',
              field: 'apiKey',
              message: secRes.message,
            };
          }
          if (secRes.status === 'RuntimeNotWritable') {
            return secRes;
          }
        }

        const rollbackSecretIfNeeded = async () => {
          if (!wroteNewSecret) return;
          try {
            if (existingKey) {
              await localSecrets.setSecret('marketdata_app', existingKey, now);
            } else {
              await localSecrets.deleteSecret('marketdata_app');
            }
          } catch {
            // Preserve the primary write error if cleanup fails.
          }
        };

        const executeEnableTx = () =>
          persistence.runWriteTransaction(
            ['market_provider_config'],
            async (
              tx,
            ): Promise<
              | { readonly status: 'Saved'; readonly rec: MarketProviderConfigRecord }
              | {
                  readonly status: 'Conflict';
                  readonly currentConfiguration: ProviderConfigurationView;
                  readonly message: string;
                }
            > => {
              const existing = await tx.get('market_provider_config', 'singleton');
              const currentRev = existing?.revision ?? 0;
              if (command.expectedRevision !== undefined && currentRev !== command.expectedRevision) {
                return {
                  status: 'Conflict',
                  currentConfiguration: toProviderConfigView(existing, existingKey !== null),
                  message:
                    'Provider settings changed concurrently. Review the updated status and try again.',
                };
              }
              const nextRec: MarketProviderConfigRecord = {
                key: 'singleton',
                providerId: 'marketdata_app',
                enabled: true,
                revision: currentRev + 1,
                updatedAt: now,
              };
              tx.put('market_provider_config', nextRec);
              return { status: 'Saved', rec: nextRec };
            },
          );
        let txRes: Awaited<ReturnType<typeof executeEnableTx>>;
        try {
          txRes = await executeEnableTx();
        } catch (err) {
          await rollbackSecretIfNeeded();
          throw err;
        }

        if (txRes.status === 'RuntimeNotWritable') {
          await rollbackSecretIfNeeded();
          return txRes;
        }
        if (txRes.value.status === 'Conflict') {
          await rollbackSecretIfNeeded();
          return txRes.value;
        }

        const hasCred = await localSecrets.hasSecret('marketdata_app');
        return {
          status: 'Configured',
          configuration: toProviderConfigView(txRes.value.rec, hasCred),
        };
      }

      // DisableProvider
      const now = clock.nowIso();
      const existingKey = localSecrets ? await localSecrets.getSecret('marketdata_app') : null;
      let clearedExistingSecret = false;
      if (command.clearCredential && localSecrets) {
        const delRes = await localSecrets.deleteSecret('marketdata_app');
        if (delRes.status === 'RuntimeNotWritable') {
          return delRes;
        }
        clearedExistingSecret = existingKey !== null;
      }

      const restoreSecretIfCleared = async () => {
        if (!clearedExistingSecret || !existingKey || !localSecrets) return;
        try {
          await localSecrets.setSecret('marketdata_app', existingKey, now);
        } catch {
          // Preserve the primary write error if cleanup fails.
        }
      };

      const executeDisableTx = () =>
        persistence.runWriteTransaction(
          ['market_provider_config'],
          async (
            tx,
          ): Promise<
            | { readonly status: 'Saved'; readonly rec: MarketProviderConfigRecord }
            | {
                readonly status: 'Conflict';
                readonly currentConfiguration: ProviderConfigurationView;
                readonly message: string;
              }
          > => {
            const existing = await tx.get('market_provider_config', 'singleton');
            const currentRev = existing?.revision ?? 0;
            if (command.expectedRevision !== undefined && currentRev !== command.expectedRevision) {
              return {
                status: 'Conflict',
                currentConfiguration: toProviderConfigView(existing, existingKey !== null),
                message:
                  'Provider settings changed concurrently. Review the updated status and try again.',
              };
            }
            const nextRec: MarketProviderConfigRecord = {
              key: 'singleton',
              providerId: existing?.providerId ?? null,
              enabled: false,
              revision: currentRev + 1,
              updatedAt: now,
            };
            tx.put('market_provider_config', nextRec);
            return { status: 'Saved', rec: nextRec };
          },
        );

      let txRes: Awaited<ReturnType<typeof executeDisableTx>>;
      try {
        txRes = await executeDisableTx();
      } catch (err) {
        await restoreSecretIfCleared();
        throw err;
      }

      if (txRes.status === 'RuntimeNotWritable') {
        await restoreSecretIfCleared();
        return txRes;
      }
      if (txRes.value.status === 'Conflict') {
        await restoreSecretIfCleared();
        return txRes.value;
      }

      const hasCred = localSecrets ? await localSecrets.hasSecret('marketdata_app') : false;
      return {
        status: 'Configured',
        configuration: toProviderConfigView(txRes.value.rec, hasCred),
      };
    },

    async recover(request: RecoverMarketDataRequest): Promise<MarketDataRecoveryResult> {
      const symbols = [...new Set(request.instruments.map((i) => normalizeSymbol(i.symbol)).filter(Boolean))];
      const readSnapshot = async (
        status: MarketDataRecoveryResult['status'],
        providerStatus: ProviderConfigurationStatus,
        recoveredMarksCount: number,
        recoveredBarsCount: number,
        diagnostics: readonly ProviderDiagnostic[],
      ): Promise<MarketDataRecoveryResult> => {
        const { frames, series } = await persistence.runReadTransaction(
          ['market_meta', 'market_marks', 'market_bars', 'market_acknowledgments'],
          async (tx) => {
            const [framesOut, seriesOut] = await Promise.all([
              resolveFramesInTx(tx, {
                symbols,
                expectedSessionDate: request.reviewDate,
              }),
              loadEffectiveSeriesForSymbolsInTx(tx, symbols),
            ]);
            return { frames: framesOut, series: seriesOut };
          },
        );
        return {
          status,
          snapshotId: frames.snapshotId,
          providerStatus,
          recoveredMarksCount,
          recoveredBarsCount,
          diagnostics,
          bySymbol: frames.bySymbol,
          barsBySymbol: series.barsBySymbol,
        };
      };

      const configState = await readProviderConfigState();
      if (!configState.view.enabled || !configState.view.providerId) {
        return readSnapshot('NotConfigured', configState.view.status, 0, 0, []);
      }
      if (configState.view.status === 'NeedsSetup') {
        return readSnapshot('NeedsSetup', 'NeedsSetup', 0, 0, [
          {
            code: 'Unauthorized',
            message: 'MarketData.app is enabled, but its API key needs to be re-entered in About.',
          },
        ]);
      }

      const provider = pricingProviders?.[configState.view.providerId];
      const apiKey = localSecrets ? await localSecrets.getSecret(configState.view.providerId) : null;
      if (!provider || !apiKey) {
        return readSnapshot('NeedsSetup', 'NeedsSetup', 0, 0, [
          {
            code: 'Unauthorized',
            message: 'MarketData.app API key is missing on this device.',
          },
        ]);
      }

      // Compute bounded gap spans per symbol using current persisted state (no IDB tx across network).
      const preSeries = await persistence.runReadTransaction(
        ['market_meta', 'market_marks', 'market_bars', 'market_acknowledgments'],
        (tx) => loadEffectiveSeriesForSymbolsInTx(tx, symbols),
      );

      const spans: ProviderFetchSpan[] = [];
      const earliestBySym = new Map<string, { kind: 'Stock' | 'Option'; earliest: string }>();
      for (const inst of request.instruments) {
        const sym = normalizeSymbol(inst.symbol);
        if (!sym || !isValidYmd(inst.earliestRelevantDate) || inst.earliestRelevantDate > request.reviewDate) {
          continue;
        }
        const prev = earliestBySym.get(sym);
        if (!prev || inst.earliestRelevantDate < prev.earliest) {
          earliestBySym.set(sym, { kind: inst.instrumentKind, earliest: inst.earliestRelevantDate });
        }
      }

      for (const [sym, info] of earliestBySym.entries()) {
        const sessions = getCompletedSessionsBetween(info.earliest, request.reviewDate);
        if (sessions.length === 0) continue;
        if (request.forceRefresh) {
          spans.push({
            symbol: sym,
            instrumentKind: info.kind,
            fromDate: sessions[0]!,
            toDate: sessions[sessions.length - 1]!,
          });
          continue;
        }

        const markedDates = new Set((preSeries.marksBySymbol.get(sym) ?? []).map((m) => m.sessionDate));
        const barDates = new Set((preSeries.barsBySymbol.get(sym) ?? []).map((b) => b.sessionDate));
        const missingDates = sessions.filter(
          (d) => !markedDates.has(d) || (info.kind === 'Stock' && !barDates.has(d)),
        );
        if (missingDates.length > 0) {
          spans.push({
            symbol: sym,
            instrumentKind: info.kind,
            fromDate: missingDates[0]!,
            toDate: missingDates[missingDates.length - 1]!,
          });
        }
      }

      if (spans.length === 0) {
        return readSnapshot('Recovered', 'Enabled', 0, 0, []);
      }

      const fetchResult = await provider.fetchClosingObservations({ apiKey, spans });
      const barObs = fetchResult.bars;
      const optionMarkObs = fetchResult.optionMarks;

      // Also track eligible Marks to write (Stock close seeds/refreshes Stock Marks + Option Marks).
      const candidateMarks: {
        readonly symbol: string;
        readonly sessionDate: string;
        readonly price: Rational;
        readonly observedAt?: string;
      }[] = [];
      for (const b of barObs) {
        const openR = tryFromDecimalString(b.open);
        const highR = tryFromDecimalString(b.high);
        const lowR = tryFromDecimalString(b.low);
        const closeR = tryFromDecimalString(b.close);
        if (
          openR &&
          isPositive(openR) &&
          highR &&
          isPositive(highR) &&
          lowR &&
          isPositive(lowR) &&
          closeR &&
          isPositive(closeR)
        ) {
          candidateMarks.push({
            symbol: normalizeSymbol(b.symbol),
            sessionDate: b.sessionDate,
            price: closeR,
            observedAt: b.observedAt,
          });
        }
      }
      for (const m of optionMarkObs) {
        const priceR = tryFromDecimalString(m.price);
        if (priceR && isPositive(priceR)) {
          candidateMarks.push({
            symbol: normalizeSymbol(m.symbol),
            sessionDate: m.sessionDate,
            price: priceR,
            observedAt: m.observedAt,
          });
        }
      }

      if (barObs.length === 0 && candidateMarks.length === 0) {
        return readSnapshot('Recovered', 'Enabled', 0, 0, fetchResult.diagnostics);
      }

      const affectedSymbols = [
        ...new Set([
          ...barObs.map((b) => normalizeSymbol(b.symbol)),
          ...candidateMarks.map((m) => m.symbol),
        ]),
      ];

      const txRes = await persistence.runWriteTransaction(
        ['market_meta', 'market_marks', 'market_bars', 'market_acknowledgments'],
        async (tx) => {
          const now = clock.nowIso();
          const [meta, perSym] = await Promise.all([
            tx.get('market_meta', 'singleton'),
            Promise.all(
              affectedSymbols.map(async (sym) => {
                const [marks, bars, acks] = await Promise.all([
                  tx.getAllByIndex('market_marks', 'by_symbol', sym),
                  tx.getAllByIndex('market_bars', 'by_symbol', sym),
                  tx.getAllByIndex('market_acknowledgments', 'by_symbol', sym),
                ]);
                return { sym, marks, bars, acks };
              }),
            ),
          ]);

          const bySymData = new Map(perSym.map((x) => [x.sym, x]));
          let barsWritten = 0;
          let marksWritten = 0;

          for (const b of barObs) {
            const sym = normalizeSymbol(b.symbol);
            const openR = tryFromDecimalString(b.open);
            const highR = tryFromDecimalString(b.high);
            const lowR = tryFromDecimalString(b.low);
            const closeR = tryFromDecimalString(b.close);
            if (
              !openR ||
              !isPositive(openR) ||
              !highR ||
              !isPositive(highR) ||
              !lowR ||
              !isPositive(lowR) ||
              !closeR ||
              !isPositive(closeR) ||
              cmp(lowR, openR) > 0 ||
              cmp(lowR, closeR) > 0 ||
              cmp(openR, highR) > 0 ||
              cmp(closeR, highR) > 0
            ) {
              continue;
            }
            const data = bySymData.get(sym);
            const sameDateBars = (data?.bars ?? []).filter((x) => x.sessionDate === b.sessionDate);
            const effBar = sameDateBars.find((x) => x.effective);
            if (
              effBar &&
              cmp(ExactNumber.fromJSON(effBar.open), openR) === 0 &&
              cmp(ExactNumber.fromJSON(effBar.high), highR) === 0 &&
              cmp(ExactNumber.fromJSON(effBar.low), lowR) === 0 &&
              cmp(ExactNumber.fromJSON(effBar.close), closeR) === 0 &&
              effBar.volume === b.volume
            ) {
              continue;
            }
            const maxRev = sameDateBars.reduce((m, r) => Math.max(m, r.revision), 0);
            if (data) {
              for (let i = 0; i < data.bars.length; i += 1) {
                const oldBar = data.bars[i]!;
                if (oldBar.sessionDate === b.sessionDate && oldBar.effective) {
                  const superseded = { ...oldBar, effective: false };
                  tx.put('market_bars', superseded);
                  data.bars[i] = superseded;
                }
              }
            }
            const newBar: MarketBarRecord = {
              id: genId('bar'),
              symbol: sym,
              sessionDate: b.sessionDate,
              open: ExactNumber.toJSON(openR),
              high: ExactNumber.toJSON(highR),
              low: ExactNumber.toJSON(lowR),
              close: ExactNumber.toJSON(closeR),
              ...(b.volume !== undefined ? { volume: b.volume } : {}),
              source: 'Provider',
              providerId: 'marketdata_app',
              ...(b.observedAt ? { observedAt: b.observedAt } : {}),
              revision: maxRev + 1,
              effective: true,
              recordedAt: now,
            };
            tx.put('market_bars', newBar);
            data?.bars.push(newBar);
            barsWritten += 1;
          }

          for (const m of candidateMarks) {
            const data = bySymData.get(m.symbol);
            const sameDateMarks = (data?.marks ?? []).filter((x) => x.sessionDate === m.sessionDate);
            const effMark = sameDateMarks.find((x) => x.effective);

            // AC-MARK-002: Effective Manual Mark is sticky; never overwrite or write hidden Provider revisions.
            if (effMark && effMark.source === 'Manual') {
              continue;
            }
            // Identical Provider price -> no-op
            if (
              effMark &&
              effMark.source === 'Provider' &&
              cmp(ExactNumber.fromJSON(effMark.price), m.price) === 0
            ) {
              continue;
            }

            const maxRev = sameDateMarks.reduce((acc, r) => Math.max(acc, r.revision), 0);
            if (data) {
              for (let i = 0; i < data.marks.length; i += 1) {
                const oldMark = data.marks[i]!;
                if (oldMark.sessionDate === m.sessionDate && oldMark.effective) {
                  const superseded = { ...oldMark, effective: false };
                  tx.put('market_marks', superseded);
                  data.marks[i] = superseded;
                }
              }
              // AC-MARK-003: Supersede any Active AcknowledgedUnavailable while preserving history.
              for (let i = 0; i < data.acks.length; i += 1) {
                const oldAck = data.acks[i]!;
                if (oldAck.sessionDate === m.sessionDate && oldAck.status === 'Active') {
                  const superseded = { ...oldAck, status: 'Superseded' as const };
                  tx.put('market_acknowledgments', superseded);
                  data.acks[i] = superseded;
                }
              }
            }

            const newMark: MarketMarkRecord = {
              id: genId('mrk'),
              symbol: m.symbol,
              sessionDate: m.sessionDate,
              price: ExactNumber.toJSON(m.price),
              source: 'Provider',
              providerId: 'marketdata_app',
              intent: effMark ? 'ProviderRefresh' : 'Initial',
              ...(m.observedAt ? { observedAt: m.observedAt } : {}),
              revision: maxRev + 1,
              effective: true,
              recordedAt: now,
            };
            tx.put('market_marks', newMark);
            data?.marks.push(newMark);
            marksWritten += 1;
          }

          if (barsWritten > 0 || marksWritten > 0) {
            tx.put('market_meta', {
              key: 'singleton',
              snapshotId: (meta?.snapshotId ?? 0) + 1,
              sessionPolicyRevision: SESSION_POLICY_REVISION,
              updatedAt: now,
            });
          }

          return { barsWritten, marksWritten };
        },
      );

      if (txRes.status === 'RuntimeNotWritable') {
        return readSnapshot('SkippedReadOnly', 'Enabled', 0, 0, fetchResult.diagnostics);
      }

      return readSnapshot(
        'Recovered',
        'Enabled',
        txRes.value.marksWritten,
        txRes.value.barsWritten,
        fetchResult.diagnostics,
      );
    },

    async save(command: MarketDataSaveCommand): Promise<MarketDataSaveResult> {
      if (command.kind === 'SaveManualMarkBatch') {
        if (command.entries.length === 0) {
          return {
            status: 'Rejected',
            message: 'At least one Mark entry is required.',
            failures: [],
          };
        }

        const validated: {
          readonly symbol: string;
          readonly sessionDate: string;
          readonly parsedPrice: Rational;
          readonly intent: SaveManualMarkBatchItem['intent'];
          readonly reason?: string;
        }[] = [];
        const failures: {
          readonly symbol: string;
          readonly sessionDate: string;
          readonly message: string;
        }[] = [];
        const seenKeys = new Set<string>();

        for (const item of command.entries) {
          const check = validateManualMarkEntry(item.symbol, item.sessionDate, item.price);
          if (!check.ok) {
            failures.push({
              symbol: check.symbol,
              sessionDate: check.sessionDate,
              message: check.message,
            });
            continue;
          }
          const cellKey = `${check.symbol}::${check.sessionDate}`;
          if (seenKeys.has(cellKey)) {
            failures.push({
              symbol: check.symbol,
              sessionDate: check.sessionDate,
              message: `Duplicate Mark entry in batch for ${check.symbol} on ${check.sessionDate}.`,
            });
            continue;
          }
          seenKeys.add(cellKey);
          validated.push({
            symbol: check.symbol,
            sessionDate: check.sessionDate,
            parsedPrice: check.parsedPrice,
            intent: item.intent,
            reason: item.reason,
          });
        }

        if (failures.length > 0) {
          return {
            status: 'Rejected',
            message: failures[0]!.message,
            failures,
          };
        }

        const txResult = await persistence.runWriteTransaction(
          ['market_meta', 'market_marks', 'market_acknowledgments'],
          async (tx): Promise<Exclude<MarketDataSaveResult, RuntimeNotWritableResult>> => {
            const now = clock.nowIso();
            const [meta, existingPerItem] = await Promise.all([
              tx.get('market_meta', 'singleton'),
              Promise.all(
                validated.map((entry) =>
                  Promise.all([
                    tx.getAllByIndex('market_marks', 'by_symbol_date', [
                      entry.symbol,
                      entry.sessionDate,
                    ]),
                    tx.getAllByIndex('market_acknowledgments', 'by_symbol_date', [
                      entry.symbol,
                      entry.sessionDate,
                    ]),
                  ]),
                ),
              ),
            ]);

            const nextSnapshotId = (meta?.snapshotId ?? 0) + 1;
            const nextMeta: MarketMetaRecord = {
              key: 'singleton',
              snapshotId: nextSnapshotId,
              sessionPolicyRevision: SESSION_POLICY_REVISION,
              updatedAt: now,
            };

            const savedMarks: MarketMarkRecord[] = [];
            for (let i = 0; i < validated.length; i += 1) {
              const entry = validated[i]!;
              const [existingMarks, existingAcks] = existingPerItem[i]!;
              const maxRev = existingMarks.reduce((m, r) => Math.max(m, r.revision), 0);
              for (const oldMark of existingMarks) {
                if (oldMark.effective) {
                  tx.put('market_marks', { ...oldMark, effective: false });
                }
              }
              for (const oldAck of existingAcks) {
                if (oldAck.status === 'Active') {
                  tx.put('market_acknowledgments', { ...oldAck, status: 'Superseded' });
                }
              }
              const newMark: MarketMarkRecord = {
                id: genId('mrk'),
                symbol: entry.symbol,
                sessionDate: entry.sessionDate,
                price: ExactNumber.toJSON(entry.parsedPrice),
                source: 'Manual',
                intent: entry.intent,
                reason: entry.reason?.trim() || undefined,
                revision: maxRev + 1,
                effective: true,
                recordedAt: now,
              };
              tx.put('market_marks', newMark);
              savedMarks.push(newMark);
            }

            tx.put('market_meta', nextMeta);

            return {
              status: 'Saved',
              snapshotId: nextSnapshotId,
              symbol: savedMarks[0]!.symbol,
              sessionDate: savedMarks[0]!.sessionDate,
              mark: savedMarks[0],
              savedMarks,
            };
          },
        );

        if (txResult.status === 'RuntimeNotWritable') {
          return txResult;
        }
        return txResult.value;
      }

      const symbol = normalizeSymbol(command.symbol);
      if (!symbol) {
        return { status: 'Rejected', message: 'Symbol is required.' };
      }
      if (!isValidYmd(command.sessionDate)) {
        return { status: 'Rejected', message: 'Session date must be a valid YYYY-MM-DD date.' };
      }
      if (!isUsTradingDay(command.sessionDate)) {
        return {
          status: 'Rejected',
          message: `${command.sessionDate} is not a U.S. equity trading session.`,
        };
      }

      if (command.kind === 'SaveManualMark') {
        const entryCheck = validateManualMarkEntry(command.symbol, command.sessionDate, command.price);
        if (!entryCheck.ok) {
          return { status: 'Rejected', message: entryCheck.message };
        }
      }

      const txResult = await persistence.runWriteTransaction(
        ['market_meta', 'market_marks', 'market_acknowledgments'],
        async (tx): Promise<Exclude<MarketDataSaveResult, RuntimeNotWritableResult>> => {
          const now = clock.nowIso();
          const [meta, existingMarks, existingAcks] = await Promise.all([
            tx.get('market_meta', 'singleton'),
            tx.getAllByIndex('market_marks', 'by_symbol_date', [symbol, command.sessionDate]),
            tx.getAllByIndex('market_acknowledgments', 'by_symbol_date', [
              symbol,
              command.sessionDate,
            ]),
          ]);

          const nextSnapshotId = (meta?.snapshotId ?? 0) + 1;
          const nextMeta: MarketMetaRecord = {
            key: 'singleton',
            snapshotId: nextSnapshotId,
            sessionPolicyRevision: SESSION_POLICY_REVISION,
            updatedAt: now,
          };

          if (command.kind === 'SaveManualMark') {
            const parsedPrice = tryFromDecimalString(command.price);
            if (!parsedPrice) {
              return {
                status: 'Rejected',
                message: 'Enter a valid price (e.g., 145.50).',
              };
            }
            const isOptionKey = isOccOptionKey(symbol);
            if (isOptionKey) {
              if (isNegative(parsedPrice)) {
                return {
                  status: 'Rejected',
                  message: 'Option Mark price cannot be negative.',
                };
              }
            } else if (!isPositive(parsedPrice)) {
              return {
                status: 'Rejected',
                message: 'Stock Mark price must be greater than $0.00.',
              };
            }

            const maxRev = existingMarks.reduce((m, r) => Math.max(m, r.revision), 0);
            for (const oldMark of existingMarks) {
              if (oldMark.effective) {
                tx.put('market_marks', { ...oldMark, effective: false });
              }
            }

            // Supersede any active Unavailable acknowledgment while preserving history
            for (const oldAck of existingAcks) {
              if (oldAck.status === 'Active') {
                tx.put('market_acknowledgments', { ...oldAck, status: 'Superseded' });
              }
            }

            const newMark: MarketMarkRecord = {
              id: genId('mrk'),
              symbol,
              sessionDate: command.sessionDate,
              price: ExactNumber.toJSON(parsedPrice),
              source: 'Manual',
              intent: command.intent,
              reason: command.reason?.trim() || undefined,
              revision: maxRev + 1,
              effective: true,
              recordedAt: now,
            };

            tx.put('market_marks', newMark);
            tx.put('market_meta', nextMeta);

            return {
              status: 'Saved',
              snapshotId: nextSnapshotId,
              symbol,
              sessionDate: command.sessionDate,
              mark: newMark,
            };
          }

          if (command.kind === 'AssertUnavailable') {
            if (existingMarks.some((m) => m.effective)) {
              return {
                status: 'Rejected',
                message:
                  'A Mark already exists for this session; correct it instead of marking unavailable.',
              };
            }
            for (const oldAck of existingAcks) {
              if (oldAck.status === 'Active') {
                tx.put('market_acknowledgments', { ...oldAck, status: 'Superseded' });
              }
            }
            const ack: MarketAcknowledgmentRecord = {
              id: genId('ack'),
              symbol,
              sessionDate: command.sessionDate,
              status: 'Active',
              reason: command.reason?.trim() || undefined,
              recordedAt: now,
            };
            tx.put('market_acknowledgments', ack);
            tx.put('market_meta', nextMeta);

            return {
              status: 'Saved',
              snapshotId: nextSnapshotId,
              symbol,
              sessionDate: command.sessionDate,
              acknowledgment: ack,
            };
          }

          // WithdrawAcknowledgment
          let updatedAck: MarketAcknowledgmentRecord | undefined;
          for (const oldAck of existingAcks) {
            if (oldAck.status === 'Active') {
              updatedAck = { ...oldAck, status: 'Withdrawn' };
              tx.put('market_acknowledgments', updatedAck);
            }
          }
          if (!updatedAck) {
            return {
              status: 'Rejected',
              message: 'No active unavailable acknowledgment to withdraw for this session.',
            };
          }
          tx.put('market_meta', nextMeta);

          return {
            status: 'Saved',
            snapshotId: nextSnapshotId,
            symbol,
            sessionDate: command.sessionDate,
            acknowledgment: updatedAck,
          };
        },
      );

      if (txResult.status === 'RuntimeNotWritable') {
        return txResult;
      }
      return txResult.value;
    },

    async resolveFrames(request) {
      return persistence.runReadTransaction(
        ['market_meta', 'market_marks', 'market_acknowledgments'],
        (tx) => resolveFramesInTx(tx, request),
      );
    },

    async readSeries({ symbol, fromDate, toDate }) {
      const sym = normalizeSymbol(symbol);
      const sessions = getCompletedSessionsBetween(fromDate, toDate);
      return persistence.runReadTransaction(
        ['market_meta', 'market_marks', 'market_bars', 'market_acknowledgments'],
        async (tx) => {
          const { snapshotId, marksBySymbol, barsBySymbol, activeAckDatesBySymbol } =
            await loadEffectiveSeriesForSymbolsInTx(tx, [sym]);
          const symMarks = marksBySymbol.get(sym) ?? [];
          const symBars = barsBySymbol.get(sym) ?? [];
          const markByDate = new Map(symMarks.map((m) => [m.sessionDate, m]));
          const barByDate = new Map(symBars.map((b) => [b.sessionDate, b]));
          const ackDates = new Set(activeAckDatesBySymbol.get(sym) ?? []);

          const rows: MarketSeriesRow[] = sessions.map((sessionDate) => ({
            sessionDate,
            mark: markByDate.get(sessionDate) ?? null,
            bar: barByDate.get(sessionDate) ?? null,
            unavailableAcknowledged: ackDates.has(sessionDate),
          }));

          return {
            snapshotId,
            rows,
          };
        },
      );
    },

    async inspectObservations({ symbol, sessionDate }) {
      const sym = normalizeSymbol(symbol);
      return persistence.runReadTransaction(
        ['market_marks', 'market_bars', 'market_acknowledgments'],
        async (tx) => {
          const [marks, bars, acknowledgments] = await Promise.all([
            tx.getAllByIndex('market_marks', 'by_symbol_date', [sym, sessionDate]),
            tx.getAllByIndex('market_bars', 'by_symbol_date', [sym, sessionDate]),
            tx.getAllByIndex('market_acknowledgments', 'by_symbol_date', [sym, sessionDate]),
          ]);
          return {
            marks: [...marks].sort((a, b) => a.revision - b.revision),
            bars: [...bars].sort((a, b) => a.revision - b.revision),
            acknowledgments: [...acknowledgments].sort((a, b) =>
              a.recordedAt.localeCompare(b.recordedAt),
            ),
          };
        },
      );
    },
  };
}
