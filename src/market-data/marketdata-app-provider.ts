import {
  add,
  cmp,
  div,
  fromInteger,
  isNegative,
  isPositive,
  toDecimalString,
  tryFromDecimalString,
  type Rational,
} from '../shared/exact-number';
import { getExchangeDateForInstant, isUsTradingDay } from './session-calendar';
import type {
  PricingProvider,
  ProviderConnectionTestResult,
  ProviderDiagnostic,
  ProviderDiagnosticCode,
  ProviderFetchRequest,
  ProviderFetchResult,
  ProviderFetchSpan,
  ProviderOptionMarkObservation,
  ProviderStockBarObservation,
} from './pricing-provider';

export const DEFAULT_MARKETDATA_APP_BASE_URL = 'https://api.marketdata.app';
export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

export interface MarketDataAppProviderOptions {
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}

function normalizeBaseUrl(raw?: string): string {
  const trimmed = (raw ?? DEFAULT_MARKETDATA_APP_BASE_URL).trim();
  return trimmed.replace(/\/+$/, '') || DEFAULT_MARKETDATA_APP_BASE_URL;
}

/** Converts a finite JS number to a plain decimal string (expanding scientific notation cleanly). */
function finiteNumberToDecimalString(val: unknown): string | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (Object.is(val, -0) || val === 0) return '0';
  const raw = String(val);
  if (!/[eE]/.test(raw)) return raw;
  const fixed = val.toFixed(12).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
}

function parseFiniteRational(val: unknown): { readonly str: string; readonly rational: Rational } | null {
  const str = finiteNumberToDecimalString(val);
  if (str === null) return null;
  const rational = tryFromDecimalString(str);
  if (!rational) return null;
  return { str, rational };
}

function classifyHttpStatus(status: number): ProviderDiagnosticCode | null {
  if (status === 200 || status === 203) return null;
  if (status === 401) return 'Unauthorized';
  if (status === 403) return 'Forbidden';
  if (status === 429) return 'RateLimited';
  return 'UpstreamError';
}

function defaultHttpMessage(code: ProviderDiagnosticCode, status?: number): string {
  switch (code) {
    case 'Unauthorized':
      return 'MarketData.app rejected the API key (HTTP 401 Unauthorized).';
    case 'Forbidden':
      return 'MarketData.app denied access (HTTP 403 Forbidden).';
    case 'RateLimited':
      return 'MarketData.app rate limit reached (HTTP 429). Retry shortly.';
    case 'NetworkError':
      return 'Unable to reach MarketData.app (network error or offline).';
    case 'UpstreamError':
      return status
        ? `MarketData.app returned HTTP ${status}.`
        : 'MarketData.app returned an unexpected server error.';
    case 'InvalidPayload':
      return 'MarketData.app returned an invalid payload.';
    case 'NoBidAskQuote':
      return 'MarketData.app returned no closing bid/ask quote.';
    case 'UnsupportedInstrument':
      return 'Instrument type is not supported by MarketData.app.';
  }
}

function epochSecondsToNySession(epochSec: unknown): {
  readonly sessionDate: string;
  readonly observedAt: string;
} | null {
  if (typeof epochSec !== 'number' || !Number.isFinite(epochSec) || epochSec <= 0) return null;
  const dt = new Date(epochSec * 1000);
  if (Number.isNaN(dt.getTime())) return null;
  const sessionDate = getExchangeDateForInstant(dt);
  if (!isUsTradingDay(sessionDate)) return null;
  return { sessionDate, observedAt: dt.toISOString() };
}

async function fetchJsonSafe(
  fetchFn: typeof fetch,
  url: string,
  apiKey: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<
  | { readonly ok: true; readonly status: number; readonly body: Record<string, unknown> }
  | { readonly ok: false; readonly code: ProviderDiagnosticCode; readonly message: string }
> {
  const timeoutCtrl = new AbortController();
  const onCallerAbort = () => timeoutCtrl.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      return { ok: false, code: 'NetworkError', message: defaultHttpMessage('NetworkError') };
    }
    signal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timeoutCtrl.abort(new DOMException('Request timed out.', 'AbortError'));
  }, timeoutMs);

  const readJsonBounded = async (response: Response): Promise<unknown> => {
    if (timeoutCtrl.signal.aborted) {
      throw new DOMException('Request aborted.', 'AbortError');
    }
    let onAbort: (() => void) | null = null;
    try {
      return await Promise.race([
        response.json(),
        new Promise<never>((_resolve, reject) => {
          onAbort = () => reject(new DOMException('Request aborted.', 'AbortError'));
          timeoutCtrl.signal.addEventListener('abort', onAbort, { once: true });
        }),
      ]);
    } finally {
      if (onAbort) {
        timeoutCtrl.signal.removeEventListener('abort', onAbort);
      }
    }
  };

  try {
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
        signal: timeoutCtrl.signal,
      });
    } catch {
      return {
        ok: false,
        code: 'NetworkError',
        message: defaultHttpMessage('NetworkError'),
      };
    }

    if (response.status === 404) {
      try {
        const parsed = await readJsonBounded(response);
        if (
          typeof parsed === 'object' &&
          parsed !== null &&
          !Array.isArray(parsed) &&
          (parsed as Record<string, unknown>).s === 'no_data'
        ) {
          return { ok: true, status: 404, body: parsed as Record<string, unknown> };
        }
        const errMsg =
          typeof (parsed as { errmsg?: unknown })?.errmsg === 'string' &&
          (parsed as { errmsg: string }).errmsg.trim().length > 0
            ? (parsed as { errmsg: string }).errmsg
            : 'MarketData.app returned HTTP 404.';
        return { ok: false, code: 'UpstreamError', message: errMsg };
      } catch {
        if (timeoutCtrl.signal.aborted) {
          return { ok: false, code: 'NetworkError', message: defaultHttpMessage('NetworkError') };
        }
        return {
          ok: false,
          code: 'UpstreamError',
          message: 'MarketData.app returned HTTP 404.',
        };
      }
    }

    const errCode = classifyHttpStatus(response.status);
    if (errCode) {
      return {
        ok: false,
        code: errCode,
        message: defaultHttpMessage(errCode, response.status),
      };
    }

    try {
      const parsed = await readJsonBounded(response);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return {
          ok: false,
          code: 'InvalidPayload',
          message: 'MarketData.app response JSON was not an object.',
        };
      }
      return { ok: true, status: response.status, body: parsed as Record<string, unknown> };
    } catch {
      if (timeoutCtrl.signal.aborted) {
        return { ok: false, code: 'NetworkError', message: defaultHttpMessage('NetworkError') };
      }
      return {
        ok: false,
        code: 'InvalidPayload',
        message: 'MarketData.app returned malformed JSON.',
      };
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}

export function createMarketDataAppProvider(
  options: MarketDataAppProviderOptions = {},
): PricingProvider {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const timeoutMs = Math.max(1, options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);
  const getFetch = (): typeof fetch => options.fetchImpl ?? globalThis.fetch;

  async function fetchStockSpan(
    span: ProviderFetchSpan,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<{
    readonly bars: readonly ProviderStockBarObservation[];
    readonly diagnostics: readonly ProviderDiagnostic[];
  }> {
    const sym = encodeURIComponent(span.symbol.trim().toUpperCase());
    // A1: split-adjusted only (adjustsplits=true&adjustdividends=false), matching TradingView ADJ=OFF.
    const url = `${baseUrl}/v1/stocks/candles/D/${sym}/?from=${encodeURIComponent(span.fromDate)}&to=${encodeURIComponent(span.toDate)}&adjustsplits=true&adjustdividends=false`;
    const res = await fetchJsonSafe(getFetch(), url, apiKey, timeoutMs, signal);
    if (!res.ok) {
      return {
        bars: [],
        diagnostics: [{ code: res.code, symbol: span.symbol, message: res.message }],
      };
    }

    const s = res.body.s;
    if (s === 'no_data') {
      return { bars: [], diagnostics: [] };
    }
    if (s !== 'ok') {
      return {
        bars: [],
        diagnostics: [
          {
            code: 'UpstreamError',
            symbol: span.symbol,
            message:
              typeof res.body.errmsg === 'string' && res.body.errmsg.trim().length > 0
                ? res.body.errmsg
                : `MarketData.app candle status was "${String(s ?? 'unknown')}".`,
          },
        ],
      };
    }

    const tArr = Array.isArray(res.body.t) ? (res.body.t as unknown[]) : null;
    const oArr = Array.isArray(res.body.o) ? (res.body.o as unknown[]) : null;
    const hArr = Array.isArray(res.body.h) ? (res.body.h as unknown[]) : null;
    const lArr = Array.isArray(res.body.l) ? (res.body.l as unknown[]) : null;
    const cArr = Array.isArray(res.body.c) ? (res.body.c as unknown[]) : null;
    const vArr = Array.isArray(res.body.v) ? (res.body.v as unknown[]) : null;

    if (!tArr || !oArr || !hArr || !lArr || !cArr) {
      return {
        bars: [],
        diagnostics: [
          {
            code: 'InvalidPayload',
            symbol: span.symbol,
            message: `Missing OHLC arrays for ${span.symbol}.`,
          },
        ],
      };
    }

    const count = Math.min(tArr.length, oArr.length, hArr.length, lArr.length, cArr.length);
    const bars: ProviderStockBarObservation[] = [];
    const diagnostics: ProviderDiagnostic[] = [];

    for (let i = 0; i < count; i += 1) {
      const dateInfo = epochSecondsToNySession(tArr[i]);
      if (!dateInfo) continue;
      if (dateInfo.sessionDate < span.fromDate || dateInfo.sessionDate > span.toDate) continue;

      const open = parseFiniteRational(oArr[i]);
      const high = parseFiniteRational(hArr[i]);
      const low = parseFiniteRational(lArr[i]);
      const close = parseFiniteRational(cArr[i]);

      if (
        !open ||
        !high ||
        !low ||
        !close ||
        !isPositive(open.rational) ||
        !isPositive(high.rational) ||
        !isPositive(low.rational) ||
        !isPositive(close.rational) ||
        cmp(low.rational, open.rational) > 0 ||
        cmp(open.rational, high.rational) > 0 ||
        cmp(low.rational, close.rational) > 0 ||
        cmp(close.rational, high.rational) > 0
      ) {
        diagnostics.push({
          code: 'InvalidPayload',
          symbol: span.symbol,
          sessionDate: dateInfo.sessionDate,
          message: `Invalid OHLC candle for ${span.symbol} on ${dateInfo.sessionDate}.`,
        });
        continue;
      }

      const rawVol = vArr && i < vArr.length ? vArr[i] : undefined;
      const volume =
        typeof rawVol === 'number' && Number.isFinite(rawVol) && rawVol >= 0 ? rawVol : undefined;

      bars.push({
        symbol: span.symbol.trim().toUpperCase(),
        sessionDate: dateInfo.sessionDate,
        open: open.str,
        high: high.str,
        low: low.str,
        close: close.str,
        ...(volume !== undefined ? { volume } : {}),
        observedAt: dateInfo.observedAt,
      });
    }

    return { bars, diagnostics };
  }

  async function fetchOptionSpan(
    span: ProviderFetchSpan,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<{
    readonly optionMarks: readonly ProviderOptionMarkObservation[];
    readonly diagnostics: readonly ProviderDiagnostic[];
  }> {
    const occ = encodeURIComponent(span.symbol.trim().toUpperCase());
    const dateQuery =
      span.fromDate === span.toDate
        ? `date=${encodeURIComponent(span.fromDate)}`
        : `from=${encodeURIComponent(span.fromDate)}&to=${encodeURIComponent(span.toDate)}`;
    const url = `${baseUrl}/v1/options/quotes/${occ}/?${dateQuery}`;
    const res = await fetchJsonSafe(getFetch(), url, apiKey, timeoutMs, signal);
    if (!res.ok) {
      return {
        optionMarks: [],
        diagnostics: [{ code: res.code, symbol: span.symbol, message: res.message }],
      };
    }

    const s = res.body.s;
    if (s === 'no_data') {
      return { optionMarks: [], diagnostics: [] };
    }
    if (s !== 'ok') {
      return {
        optionMarks: [],
        diagnostics: [
          {
            code: 'UpstreamError',
            symbol: span.symbol,
            message:
              typeof res.body.errmsg === 'string' && res.body.errmsg.trim().length > 0
                ? res.body.errmsg
                : `MarketData.app option quote status was "${String(s ?? 'unknown')}".`,
          },
        ],
      };
    }

    const updatedArr = Array.isArray(res.body.updated) ? (res.body.updated as unknown[]) : null;
    const bidArr = Array.isArray(res.body.bid) ? (res.body.bid as unknown[]) : null;
    const askArr = Array.isArray(res.body.ask) ? (res.body.ask as unknown[]) : null;
    const midArr = Array.isArray(res.body.mid) ? (res.body.mid as unknown[]) : null;

    if (!updatedArr || !bidArr || !askArr) {
      return {
        optionMarks: [],
        diagnostics: [
          {
            code: 'InvalidPayload',
            symbol: span.symbol,
            message: `Missing option quote arrays for ${span.symbol}.`,
          },
        ],
      };
    }

    const count = Math.min(updatedArr.length, bidArr.length, askArr.length);
    const optionMarks: ProviderOptionMarkObservation[] = [];
    const diagnostics: ProviderDiagnostic[] = [];

    for (let i = 0; i < count; i += 1) {
      const dateInfo = epochSecondsToNySession(updatedArr[i]);
      if (!dateInfo) continue;
      if (dateInfo.sessionDate < span.fromDate || dateInfo.sessionDate > span.toDate) continue;

      const bid = parseFiniteRational(bidArr[i]);
      const ask = parseFiniteRational(askArr[i]);
      const hasActiveBidAsk =
        bid !== null &&
        ask !== null &&
        !isNegative(bid.rational) &&
        isPositive(ask.rational) &&
        cmp(bid.rational, ask.rational) <= 0;

      // A2 Option A: never fall back to `last`, never accept 0/0 / bid-only / crossed quotes, never auto-save $0.00.
      if (!hasActiveBidAsk) {
        diagnostics.push({
          code: 'NoBidAskQuote',
          symbol: span.symbol,
          sessionDate: dateInfo.sessionDate,
          message: `No active closing bid/ask quote for ${span.symbol} on ${dateInfo.sessionDate}.`,
        });
        continue;
      }

      const midFromPayload = midArr && i < midArr.length ? parseFiniteRational(midArr[i]) : null;
      let priceStr: string;
      if (
        midFromPayload &&
        isPositive(midFromPayload.rational) &&
        cmp(midFromPayload.rational, bid.rational) >= 0 &&
        cmp(midFromPayload.rational, ask.rational) <= 0
      ) {
        priceStr = midFromPayload.str;
      } else {
        const computedMid = div(add(bid.rational, ask.rational), fromInteger(2));
        priceStr = toDecimalString(computedMid, 6).replace(/\.?0+$/, '');
      }

      optionMarks.push({
        symbol: span.symbol.trim().toUpperCase(),
        sessionDate: dateInfo.sessionDate,
        price: priceStr,
        observedAt: dateInfo.observedAt,
      });
    }

    return { optionMarks, diagnostics };
  }

  return {
    providerId: 'marketdata_app',

    async fetchClosingObservations(request: ProviderFetchRequest): Promise<ProviderFetchResult> {
      const apiKey = request.apiKey.trim();
      if (!apiKey) {
        return {
          bars: [],
          optionMarks: [],
          diagnostics: [
            {
              code: 'Unauthorized',
              message: 'MarketData.app API key is missing.',
            },
          ],
        };
      }

      const allBars: ProviderStockBarObservation[] = [];
      const allOptionMarks: ProviderOptionMarkObservation[] = [];
      const allDiagnostics: ProviderDiagnostic[] = [];

      for (const span of request.spans) {
        if (request.signal?.aborted) {
          break;
        }
        const spanDiagnostics =
          span.instrumentKind === 'Stock'
            ? await (async () => {
                const out = await fetchStockSpan(span, apiKey, request.signal);
                allBars.push(...out.bars);
                return out.diagnostics;
              })()
            : await (async () => {
                const out = await fetchOptionSpan(span, apiKey, request.signal);
                allOptionMarks.push(...out.optionMarks);
                return out.diagnostics;
              })();
        allDiagnostics.push(...spanDiagnostics);
        if (
          spanDiagnostics.some(
            (d) => d.code === 'Unauthorized' || d.code === 'Forbidden' || d.code === 'RateLimited',
          )
        ) {
          break;
        }
      }

      return {
        bars: allBars,
        optionMarks: allOptionMarks,
        diagnostics: allDiagnostics,
      };
    },

    async testConnection(
      apiKeyRaw: string,
      opts?: { readonly signal?: AbortSignal },
    ): Promise<ProviderConnectionTestResult> {
      const apiKey = apiKeyRaw.trim();
      if (!apiKey) {
        return {
          ok: false,
          code: 'Unauthorized',
          message: 'Enter a non-empty MarketData.app API key.',
        };
      }
      const url = `${baseUrl}/v1/stocks/candles/D/SPY/?countback=1&adjustsplits=true&adjustdividends=false`;
      const res = await fetchJsonSafe(getFetch(), url, apiKey, timeoutMs, opts?.signal);
      if (!res.ok) {
        return { ok: false, code: res.code, message: res.message };
      }
      if (res.body.s === 'ok') {
        return { ok: true };
      }
      return {
        ok: false,
        code: 'UpstreamError',
        message:
          typeof res.body.errmsg === 'string' && res.body.errmsg.trim().length > 0
            ? res.body.errmsg
            : `MarketData.app returned unexpected status "${String(res.body.s ?? 'unknown')}".`,
      };
    },
  };
}
