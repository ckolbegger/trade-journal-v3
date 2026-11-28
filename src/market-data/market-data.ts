import type {
  MarketAcknowledgmentRecord,
  MarketMarkRecord,
  MarketMetaRecord,
  PersistenceSeam,
  ReadTxHandle,
} from '../persistence/idb';
import type { Clock } from '../shared/clock';
import {
  abs,
  cmp,
  div,
  ExactNumber,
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
  readonly unavailableAcknowledged: boolean;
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
  ): Promise<{
    readonly snapshotId: number;
    readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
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
  readonly skippedMarksByDate: Readonly<Record<string, string>>;
}

export interface MarkBatchSanityEntry {
  readonly key: string;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly price: string;
  readonly intent: 'Initial' | 'Correction';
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

    const intent: 'Initial' | 'Correction' = saved ? 'Correction' : 'Initial';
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
      const raw = (params.skippedDrafts[key] ?? '').trim();
      if (!raw || raw === saved) {
        if (saved) {
          const parsedSaved = tryFromDecimalString(saved);
          if (parsedSaved) rollingRef = parsedSaved;
        }
        continue;
      }
      rollingRef = checkCell(row, skDate, key, raw, saved, rollingRef);
    }

    const todayKey = `${row.symbol}::${params.reviewDate}`;
    const todaySaved = row.todayMarkRaw.trim();
    const todayRaw = (params.todayDrafts[row.symbol] ?? '').trim();
    if (todayRaw && todayRaw !== todaySaved) {
      checkCell(row, params.reviewDate, todayKey, todayRaw, todaySaved, rollingRef);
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
}): MarketData {
  const { persistence, clock } = options;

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
  ) {
    const uniqueSymbols = [...new Set(symbols.map(normalizeSymbol).filter(Boolean))];
    const [meta, perSymbol] = await Promise.all([
      tx.get('market_meta', 'singleton'),
      Promise.all(
        uniqueSymbols.map(async (sym) => {
          const [marks, acks] = await Promise.all([
            tx.getAllByIndex('market_marks', 'by_symbol', sym),
            tx.getAllByIndex('market_acknowledgments', 'by_symbol', sym),
          ]);
          return { sym, marks, acks };
        }),
      ),
    ]);

    const marksBySymbol = new Map<string, MarketMarkRecord[]>();
    const activeAckSet = new Set<string>();
    const activeAckDatesBySymbol = new Map<string, string[]>();

    for (const { sym, marks, acks } of perSymbol) {
      const effectiveMarks = marks.filter((m) => m.effective);
      if (effectiveMarks.length > 0) {
        marksBySymbol.set(sym, effectiveMarks);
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
      activeAckSet,
      activeAckDatesBySymbol,
    };
  }

  return {
    resolveFramesInTx,
    loadEffectiveSeriesForSymbolsInTx,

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
        ['market_meta', 'market_marks', 'market_acknowledgments'],
        async (tx) => {
          const { snapshotId, marksBySymbol, activeAckDatesBySymbol } =
            await loadEffectiveSeriesForSymbolsInTx(tx, [sym]);
          const symMarks = marksBySymbol.get(sym) ?? [];
          const markByDate = new Map(symMarks.map((m) => [m.sessionDate, m]));
          const ackDates = new Set(activeAckDatesBySymbol.get(sym) ?? []);

          const rows: MarketSeriesRow[] = sessions.map((sessionDate) => ({
            sessionDate,
            mark: markByDate.get(sessionDate) ?? null,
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
      return persistence.runReadTransaction(['market_marks', 'market_acknowledgments'], async (tx) => {
        const [marks, acknowledgments] = await Promise.all([
          tx.getAllByIndex('market_marks', 'by_symbol_date', [sym, sessionDate]),
          tx.getAllByIndex('market_acknowledgments', 'by_symbol_date', [sym, sessionDate]),
        ]);
        return {
          marks: [...marks].sort((a, b) => a.revision - b.revision),
          acknowledgments: [...acknowledgments].sort((a, b) =>
            a.recordedAt.localeCompare(b.recordedAt),
          ),
        };
      });
    },
  };
}
