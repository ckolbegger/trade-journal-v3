export type PricingProviderId = 'marketdata_app';

export interface ProviderFetchSpan {
  readonly symbol: string;
  readonly instrumentKind: 'Stock' | 'Option';
  readonly fromDate: string;
  readonly toDate: string;
}

export interface ProviderStockBarObservation {
  readonly symbol: string;
  readonly sessionDate: string;
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly close: string;
  readonly volume?: number;
  readonly observedAt?: string;
}

export interface ProviderOptionMarkObservation {
  readonly symbol: string;
  readonly sessionDate: string;
  readonly price: string;
  readonly observedAt?: string;
}

export type ProviderDiagnosticCode =
  | 'Unauthorized'
  | 'Forbidden'
  | 'RateLimited'
  | 'NetworkError'
  | 'UpstreamError'
  | 'InvalidPayload'
  | 'NoBidAskQuote'
  | 'UnsupportedInstrument';

export interface ProviderDiagnostic {
  readonly code: ProviderDiagnosticCode;
  readonly symbol?: string;
  readonly sessionDate?: string;
  readonly message: string;
}

export interface ProviderFetchRequest {
  readonly apiKey: string;
  readonly spans: readonly ProviderFetchSpan[];
  readonly signal?: AbortSignal;
}

export interface ProviderFetchResult {
  readonly bars: readonly ProviderStockBarObservation[];
  readonly optionMarks: readonly ProviderOptionMarkObservation[];
  readonly diagnostics: readonly ProviderDiagnostic[];
}

export type ProviderConnectionTestResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: ProviderDiagnosticCode;
      readonly message: string;
    };

export interface PricingProvider {
  readonly providerId: PricingProviderId;
  fetchClosingObservations(request: ProviderFetchRequest): Promise<ProviderFetchResult>;
  testConnection(
    apiKey: string,
    options?: { readonly signal?: AbortSignal },
  ): Promise<ProviderConnectionTestResult>;
}
