import type { PersistenceSeam, ReadTxHandle } from '../persistence/idb';
import type { LocalSecretStore } from '../persistence/local-secrets';
import type { Clock } from '../shared/clock';
import type {
  MarketAcknowledgmentRecord,
  MarketBarRecord,
  MarketMarkRecord,
  MarketMetaRecord,
  MarketProviderConfigRecord,
} from '../shared/domain-records';
import {
  cmp,
  ExactNumber,
  isNegative,
  isPositive,
  tryFromDecimalString,
  type Rational,
} from '../shared/exact-number';
import { generateId } from '../shared/id';
import { isOccOptionKey, isValidYmdDate } from '../shared/instrument';
import type { RuntimeNotWritableResult } from '../shared/result';
import type {
  PricingProvider,
  PricingProviderId,
  ProviderDiagnostic,
  ProviderFetchSpan,
  ProviderConnectionTestResult,
  ProviderStockBarObservation,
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
  readonly includeSnapshot?: boolean;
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

interface ValidatedProviderBar {
  readonly symbol: string;
  readonly sessionDate: string;
  readonly open: Rational;
  readonly high: Rational;
  readonly low: Rational;
  readonly close: Rational;
  readonly volume?: number;
  readonly observedAt?: string;
}

/**
 * Parses and validates one provider Stock OHLC bar observation (valid trading date, positive OHLC,
 * and `low <= min(open, close)` & `high >= max(open, close)`) before writing `market_bars` or derived Marks.
 */
function parseValidOhlcBar(b: ProviderStockBarObservation): ValidatedProviderBar | null {
  const symbol = normalizeSymbol(b.symbol);
  if (!symbol || !isValidYmdDate(b.sessionDate) || !isUsTradingDay(b.sessionDate)) {
    return null;
  }
  const open = tryFromDecimalString(b.open);
  const high = tryFromDecimalString(b.high);
  const low = tryFromDecimalString(b.low);
  const close = tryFromDecimalString(b.close);
  if (
    !open ||
    !isPositive(open) ||
    !high ||
    !isPositive(high) ||
    !low ||
    !isPositive(low) ||
    !close ||
    !isPositive(close) ||
    cmp(low, open) > 0 ||
    cmp(low, close) > 0 ||
    cmp(open, high) > 0 ||
    cmp(close, high) > 0
  ) {
    return null;
  }
  return {
    symbol,
    sessionDate: b.sessionDate,
    open,
    high,
    low,
    close,
    volume: b.volume,
    observedAt: b.observedAt,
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
  if (!isValidYmdDate(sessionDate)) {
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

  async function readProviderConfigState(includeSnapshotMeta = false): Promise<{
    readonly rec: MarketProviderConfigRecord | undefined;
    readonly hasCredential: boolean;
    readonly view: ProviderConfigurationView;
    readonly snapshotId: number;
  }> {
    const stores: ('market_provider_config' | 'market_meta')[] = includeSnapshotMeta
      ? ['market_provider_config', 'market_meta']
      : ['market_provider_config'];
    const [{ rec, snapshotId }, hasCredential] = await Promise.all([
      persistence.runReadTransaction(stores, async (tx) => {
        const [cfg, meta] = await Promise.all([
          tx.get('market_provider_config', 'singleton'),
          includeSnapshotMeta ? tx.get('market_meta', 'singleton') : Promise.resolve(undefined),
        ]);
        return { rec: cfg, snapshotId: meta?.snapshotId ?? 0 };
      }),
      localSecrets ? localSecrets.hasSecret('marketdata_app') : Promise.resolve(false),
    ]);
    return {
      rec,
      hasCredential,
      view: toProviderConfigView(rec, hasCredential),
      snapshotId,
    };
  }

  function toSymbolMarkFrame(params: {
    readonly symbol: string;
    readonly expectedSessionDate: string;
    readonly effectiveMarks: readonly MarketMarkRecord[];
    readonly todayAcknowledgment: MarketAcknowledgmentRecord | null;
  }): SymbolMarkFrame {
    const todayMark =
      params.effectiveMarks.find((m) => m.sessionDate === params.expectedSessionDate) ?? null;
    const priorMarks = params.effectiveMarks
      .filter((m) => m.sessionDate < params.expectedSessionDate)
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
    return {
      symbol: params.symbol,
      expectedSessionDate: params.expectedSessionDate,
      todayMark,
      todayAcknowledgment: params.todayAcknowledgment,
      priorMark: priorMarks[0] ?? null,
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
      bySymbol[sym] = toSymbolMarkFrame({
        symbol: sym,
        expectedSessionDate,
        effectiveMarks: marks.filter((m) => m.effective),
        todayAcknowledgment: acks.find((a) => a.status === 'Active') ?? null,
      });
    }

    return {
      snapshotId: meta?.snapshotId ?? 0,
      bySymbol,
    };
  }

  function buildSymbolFramesFromSeries(params: {
    readonly symbols: readonly string[];
    readonly expectedSessionDate: string;
    readonly marksBySymbol: ReadonlyMap<string, readonly MarketMarkRecord[]>;
    readonly activeAcksByKey: ReadonlyMap<string, MarketAcknowledgmentRecord>;
  }): Record<string, SymbolMarkFrame> {
    const bySymbol: Record<string, SymbolMarkFrame> = {};
    for (const rawSym of params.symbols) {
      const sym = normalizeSymbol(rawSym);
      if (!sym) continue;
      bySymbol[sym] = toSymbolMarkFrame({
        symbol: sym,
        expectedSessionDate: params.expectedSessionDate,
        effectiveMarks: params.marksBySymbol.get(sym) ?? [],
        todayAcknowledgment:
          params.activeAcksByKey.get(`${sym}::${params.expectedSessionDate}`) ?? null,
      });
    }
    return bySymbol;
  }

  async function loadEffectiveSeriesAndAcksInTx(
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
    const activeAcksByKey = new Map<string, MarketAcknowledgmentRecord>();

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
          const key = `${sym}::${a.sessionDate}`;
          activeAckSet.add(key);
          activeDates.push(a.sessionDate);
          if (!activeAcksByKey.has(key)) {
            activeAcksByKey.set(key, a);
          }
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
      activeAcksByKey,
    };
  }

  async function loadEffectiveSeriesForSymbolsInTx(
    tx: ReadTxHandle,
    symbols: readonly string[],
    opts?: { readonly includeBars?: boolean },
  ) {
    const { snapshotId, marksBySymbol, barsBySymbol, activeAckSet, activeAckDatesBySymbol } =
      await loadEffectiveSeriesAndAcksInTx(tx, symbols, opts);
    return {
      snapshotId,
      marksBySymbol,
      barsBySymbol,
      activeAckSet,
      activeAckDatesBySymbol,
    };
  }

  async function runProviderConfigWithSecretSync(params: {
    readonly prepareSecret: () => Promise<
      | { readonly ok: true; readonly rollback: () => Promise<void> }
      | { readonly ok: false; readonly response: ConfigureProviderResult }
    >;
    readonly buildNextRecord: (
      existing: MarketProviderConfigRecord | undefined,
      now: string,
    ) => MarketProviderConfigRecord;
    readonly conflictHasCredential: boolean;
    readonly expectedRevision?: number;
    readonly now: string;
  }): Promise<ConfigureProviderResult> {
    const prep = await params.prepareSecret();
    if (!prep.ok) {
      return prep.response;
    }

    const executeConfigTx = () =>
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
          if (params.expectedRevision !== undefined && currentRev !== params.expectedRevision) {
            return {
              status: 'Conflict',
              currentConfiguration: toProviderConfigView(existing, params.conflictHasCredential),
              message:
                'Provider settings changed concurrently. Review the updated status and try again.',
            };
          }
          const nextRec = params.buildNextRecord(existing, params.now);
          tx.put('market_provider_config', nextRec);
          return { status: 'Saved', rec: nextRec };
        },
      );

    let txRes: Awaited<ReturnType<typeof executeConfigTx>>;
    try {
      txRes = await executeConfigTx();
    } catch (err) {
      await prep.rollback();
      throw err;
    }

    if (txRes.status === 'RuntimeNotWritable') {
      await prep.rollback();
      return txRes;
    }
    if (txRes.value.status === 'Conflict') {
      await prep.rollback();
      return txRes.value;
    }

    const hasCred = localSecrets ? await localSecrets.hasSecret('marketdata_app') : false;
    return {
      status: 'Configured',
      configuration: toProviderConfigView(txRes.value.rec, hasCred),
    };
  }

  async function saveManualMarkBatchEntries(
    entries: readonly SaveManualMarkBatchItem[],
  ): Promise<MarketDataSaveResult> {
    if (entries.length === 0) {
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

    for (const item of entries) {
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
          // Supersede any active Unavailable acknowledgment while preserving history
          for (const oldAck of existingAcks) {
            if (oldAck.status === 'Active') {
              tx.put('market_acknowledgments', { ...oldAck, status: 'Superseded' });
            }
          }
          const newMark: MarketMarkRecord = {
            id: generateId('mrk'),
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
        return runProviderConfigWithSecretSync({
          now,
          expectedRevision: command.expectedRevision,
          conflictHasCredential: existingKey !== null,
          prepareSecret: async () => {
            if (wroteNewSecret) {
              const secRes = await localSecrets.setSecret('marketdata_app', trimmed!, now);
              if (secRes.status === 'Rejected') {
                return {
                  ok: false,
                  response: { status: 'Rejected', field: 'apiKey', message: secRes.message },
                };
              }
              if (secRes.status === 'RuntimeNotWritable') {
                return { ok: false, response: secRes };
              }
            }
            return {
              ok: true,
              rollback: async () => {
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
              },
            };
          },
          buildNextRecord: (existing, ts) => ({
            key: 'singleton',
            providerId: 'marketdata_app',
            enabled: true,
            revision: (existing?.revision ?? 0) + 1,
            updatedAt: ts,
          }),
        });
      }

      // DisableProvider
      const now = clock.nowIso();
      const existingKey = localSecrets ? await localSecrets.getSecret('marketdata_app') : null;
      let clearedExistingSecret = false;
      return runProviderConfigWithSecretSync({
        now,
        expectedRevision: command.expectedRevision,
        conflictHasCredential: existingKey !== null,
        prepareSecret: async () => {
          if (command.clearCredential && localSecrets) {
            const delRes = await localSecrets.deleteSecret('marketdata_app');
            if (delRes.status === 'RuntimeNotWritable') {
              return { ok: false, response: delRes };
            }
            clearedExistingSecret = existingKey !== null;
          }
          return {
            ok: true,
            rollback: async () => {
              if (!clearedExistingSecret || !existingKey || !localSecrets) return;
              try {
                await localSecrets.setSecret('marketdata_app', existingKey, now);
              } catch {
                // Preserve the primary write error if cleanup fails.
              }
            },
          };
        },
        buildNextRecord: (existing, ts) => ({
          key: 'singleton',
          providerId: existing?.providerId ?? null,
          enabled: false,
          revision: (existing?.revision ?? 0) + 1,
          updatedAt: ts,
        }),
      });
    },

    async recover(request: RecoverMarketDataRequest): Promise<MarketDataRecoveryResult> {
      const includeSnapshot = request.includeSnapshot !== false;
      const symbols = [...new Set(request.instruments.map((i) => normalizeSymbol(i.symbol)).filter(Boolean))];
      const readSnapshot = async (params: {
        readonly status: MarketDataRecoveryResult['status'];
        readonly providerStatus: ProviderConfigurationStatus;
        readonly recoveredMarksCount?: number;
        readonly recoveredBarsCount?: number;
        readonly diagnostics?: readonly ProviderDiagnostic[];
        readonly snapshotIdIfSkipped?: number;
        readonly preNetworkCachedSeries?: Awaited<ReturnType<typeof loadEffectiveSeriesAndAcksInTx>>;
      }): Promise<MarketDataRecoveryResult> => {
        const recoveredMarksCount = params.recoveredMarksCount ?? 0;
        const recoveredBarsCount = params.recoveredBarsCount ?? 0;
        const diagnostics = params.diagnostics ?? [];
        if (!includeSnapshot) {
          const snapshotId =
            params.snapshotIdIfSkipped ??
            (await persistence.runReadTransaction(
              ['market_meta'],
              async (tx) => (await tx.get('market_meta', 'singleton'))?.snapshotId ?? 0,
            ));
          return {
            status: params.status,
            snapshotId,
            providerStatus: params.providerStatus,
            recoveredMarksCount,
            recoveredBarsCount,
            diagnostics,
            bySymbol: {},
            barsBySymbol: new Map(),
          };
        }
        const series =
          params.preNetworkCachedSeries ??
          (await persistence.runReadTransaction(
            ['market_meta', 'market_marks', 'market_bars', 'market_acknowledgments'],
            (tx) => loadEffectiveSeriesAndAcksInTx(tx, symbols),
          ));
        return {
          status: params.status,
          snapshotId: series.snapshotId,
          providerStatus: params.providerStatus,
          recoveredMarksCount,
          recoveredBarsCount,
          diagnostics,
          bySymbol: buildSymbolFramesFromSeries({
            symbols,
            expectedSessionDate: request.reviewDate,
            marksBySymbol: series.marksBySymbol,
            activeAcksByKey: series.activeAcksByKey,
          }),
          barsBySymbol: series.barsBySymbol,
        };
      };

      const configState = await readProviderConfigState(!includeSnapshot);
      if (!configState.view.enabled || !configState.view.providerId) {
        return readSnapshot({
          status: 'NotConfigured',
          providerStatus: configState.view.status,
          snapshotIdIfSkipped: configState.snapshotId,
        });
      }
      if (configState.view.status === 'NeedsSetup') {
        return readSnapshot({
          status: 'NeedsSetup',
          providerStatus: 'NeedsSetup',
          diagnostics: [
            {
              code: 'Unauthorized',
              message: 'MarketData.app is enabled, but its API key needs to be re-entered in About.',
            },
          ],
          snapshotIdIfSkipped: configState.snapshotId,
        });
      }

      const provider = pricingProviders?.[configState.view.providerId];
      const apiKey = localSecrets ? await localSecrets.getSecret(configState.view.providerId) : null;
      if (!provider || !apiKey) {
        return readSnapshot({
          status: 'NeedsSetup',
          providerStatus: 'NeedsSetup',
          diagnostics: [
            {
              code: 'Unauthorized',
              message: 'MarketData.app API key is missing on this device.',
            },
          ],
          snapshotIdIfSkipped: configState.snapshotId,
        });
      }

      // Compute bounded gap spans per symbol using current persisted state (no IDB tx across network).
      const preSeries = await persistence.runReadTransaction(
        ['market_meta', 'market_marks', 'market_bars', 'market_acknowledgments'],
        (tx) => loadEffectiveSeriesAndAcksInTx(tx, symbols),
      );

      const spans: ProviderFetchSpan[] = [];
      const earliestBySym = new Map<string, { kind: 'Stock' | 'Option'; earliest: string }>();
      for (const inst of request.instruments) {
        const sym = normalizeSymbol(inst.symbol);
        if (!sym || !isValidYmdDate(inst.earliestRelevantDate) || inst.earliestRelevantDate > request.reviewDate) {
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
        return readSnapshot({
          status: 'Recovered',
          providerStatus: 'Enabled',
          snapshotIdIfSkipped: preSeries.snapshotId,
          preNetworkCachedSeries: preSeries,
        });
      }

      const fetchResult = await provider.fetchClosingObservations({ apiKey, spans });
      const validBars = fetchResult.bars
        .map(parseValidOhlcBar)
        .filter((b): b is ValidatedProviderBar => b !== null);
      const optionMarkObs = fetchResult.optionMarks;

      // Only valid OHLC bars (same gate as market_bars) may seed Stock Marks.
      const candidateMarks: {
        readonly symbol: string;
        readonly sessionDate: string;
        readonly price: Rational;
        readonly observedAt?: string;
      }[] = [];
      for (const b of validBars) {
        candidateMarks.push({
          symbol: b.symbol,
          sessionDate: b.sessionDate,
          price: b.close,
          observedAt: b.observedAt,
        });
      }
      for (const m of optionMarkObs) {
        const sym = normalizeSymbol(m.symbol);
        if (!sym || !isValidYmdDate(m.sessionDate) || !isUsTradingDay(m.sessionDate)) {
          continue;
        }
        const priceR = tryFromDecimalString(m.price);
        if (priceR && isPositive(priceR)) {
          candidateMarks.push({
            symbol: sym,
            sessionDate: m.sessionDate,
            price: priceR,
            observedAt: m.observedAt,
          });
        }
      }

      if (candidateMarks.length === 0) {
        return readSnapshot({
          status: 'Recovered',
          providerStatus: 'Enabled',
          diagnostics: fetchResult.diagnostics,
        });
      }

      const affectedSymbols = [
        ...new Set([
          ...validBars.map((b) => b.symbol),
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

          for (const b of validBars) {
            const sym = b.symbol;
            const data = bySymData.get(sym);
            const sameDateBars = (data?.bars ?? []).filter((x) => x.sessionDate === b.sessionDate);
            const effBar = sameDateBars.find((x) => x.effective);
            if (
              effBar &&
              cmp(ExactNumber.fromJSON(effBar.open), b.open) === 0 &&
              cmp(ExactNumber.fromJSON(effBar.high), b.high) === 0 &&
              cmp(ExactNumber.fromJSON(effBar.low), b.low) === 0 &&
              cmp(ExactNumber.fromJSON(effBar.close), b.close) === 0 &&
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
              id: generateId('bar'),
              symbol: sym,
              sessionDate: b.sessionDate,
              open: ExactNumber.toJSON(b.open),
              high: ExactNumber.toJSON(b.high),
              low: ExactNumber.toJSON(b.low),
              close: ExactNumber.toJSON(b.close),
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
              id: generateId('mrk'),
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

          const priorSnapshotId = meta?.snapshotId ?? 0;
          const nextSnapshotId =
            barsWritten > 0 || marksWritten > 0 ? priorSnapshotId + 1 : priorSnapshotId;
          if (barsWritten > 0 || marksWritten > 0) {
            tx.put('market_meta', {
              key: 'singleton',
              snapshotId: nextSnapshotId,
              sessionPolicyRevision: SESSION_POLICY_REVISION,
              updatedAt: now,
            });
          }

          return { barsWritten, marksWritten, nextSnapshotId };
        },
      );

      if (txRes.status === 'RuntimeNotWritable') {
        return readSnapshot({
          status: 'SkippedReadOnly',
          providerStatus: 'Enabled',
          diagnostics: fetchResult.diagnostics,
        });
      }

      return readSnapshot({
        status: 'Recovered',
        providerStatus: 'Enabled',
        recoveredMarksCount: txRes.value.marksWritten,
        recoveredBarsCount: txRes.value.barsWritten,
        diagnostics: fetchResult.diagnostics,
        snapshotIdIfSkipped: txRes.value.nextSnapshotId,
      });
    },

    async save(command: MarketDataSaveCommand): Promise<MarketDataSaveResult> {
      if (command.kind === 'SaveManualMarkBatch') {
        return saveManualMarkBatchEntries(command.entries);
      }

      if (command.kind === 'SaveManualMark') {
        const batchRes = await saveManualMarkBatchEntries([
          {
            symbol: command.symbol,
            sessionDate: command.sessionDate,
            price: command.price,
            intent: command.intent,
            reason: command.reason,
          },
        ]);
        if (batchRes.status === 'RuntimeNotWritable') {
          return batchRes;
        }
        if (batchRes.status === 'Rejected') {
          return { status: 'Rejected', message: batchRes.message };
        }
        return {
          status: 'Saved',
          snapshotId: batchRes.snapshotId,
          symbol: batchRes.symbol,
          sessionDate: batchRes.sessionDate,
          mark: batchRes.mark,
        };
      }

      const symbol = normalizeSymbol(command.symbol);
      if (!symbol) {
        return { status: 'Rejected', message: 'Symbol is required.' };
      }
      if (!isValidYmdDate(command.sessionDate)) {
        return { status: 'Rejected', message: 'Session date must be a valid YYYY-MM-DD date.' };
      }
      if (!isUsTradingDay(command.sessionDate)) {
        return {
          status: 'Rejected',
          message: `${command.sessionDate} is not a U.S. equity trading session.`,
        };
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
              id: generateId('ack'),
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
