// The Pricing Provider port (D11 P181, A329 to A333, A339). Market Data owns this file; an adapter under
// src/adapters/pricing/ implements it and nothing else knows which provider is behind it (decision 14).
// Prices are exact decimal strings, as Market Data's Mark prices are; dates are YYYY-MM-DD trading dates; an
// instant is an ISO 8601 string.

export type ProviderId = string;

export type ProviderInstrumentKind = 'Stock' | 'Option';

// The descriptor the configuration page is drawn from (A333).
export interface ProviderDescriptor {
  readonly providerId: ProviderId;
  readonly label: string;
  readonly credentialFields: readonly 'apiKey'[];
  readonly supports: readonly ProviderInstrumentKind[];
  readonly bounds: {
    readonly maxInstrumentsPerRequest: number;
    // The most Instruments one Latest request holds (a bulk quote); absent, maxInstrumentsPerRequest applies.
    readonly maxInstrumentsPerLatestRequest?: number;
    readonly maxSessionsPerRequest: number;
    readonly maxRequestsPerRecovery: number;
  };
  readonly baseUrl: string;
}

// What is wanted for one Instrument: the closing data of a span of trading dates, or the latest price of a session
// that has not closed (a Provisional Price, A331).
export type ProviderSpan = { readonly kind: 'Closing'; readonly from: string; readonly to: string } | { readonly kind: 'Latest' };

export interface ProviderFetchRequest {
  // The app's exact Instrument keys; an option's is its OCC key (decision 77).
  readonly instruments: readonly { readonly instrumentKey: string; readonly span: ProviderSpan }[];
}

// Every observation arrives with what the provider stamped it with; Market Data decides what it counts as (P181).
export type ProviderObservation =
  // A price of one Instrument on a trading date: an option's mid (A329) or a stock's latest quote, stamped with the
  // provider's observation instant.
  | {
      readonly kind: 'Quote';
      readonly instrumentKey: string;
      readonly tradingDate: string;
      readonly price: string;
      readonly observedAt: string;
    }
  // A Daily Bar carries its date and no time stamp (A332).
  | {
      readonly kind: 'DailyBar';
      readonly instrumentKey: string;
      readonly tradingDate: string;
      readonly open: string;
      readonly high: string;
      readonly low: string;
      readonly close: string;
    };

// The adapter's own failures, safe to show: none holds a key, a URL or a raw body (A339).
export type ProviderDiagnostic =
  | { readonly kind: 'Unreachable' | 'RateLimited' | 'Unauthorized'; readonly instrumentKey?: string }
  | { readonly kind: 'Unsupported' | 'NoQuote'; readonly instrumentKey: string }
  // The Instruments the request's bounds left unfetched (A336).
  | { readonly kind: 'Partial'; readonly instrumentKeys: readonly string[] };

export interface ProviderFetchResult {
  readonly observations: readonly ProviderObservation[];
  readonly diagnostics: readonly ProviderDiagnostic[];
}

export interface PricingProvider {
  readonly descriptor: ProviderDescriptor;
  fetchClosingObservations(request: ProviderFetchRequest): Promise<ProviderFetchResult>;
}

// The adapter calls this to get the key each time it needs it; the credential store (T11.7) supplies it.
export type CredentialReader = () => Promise<string | null>;

export interface ProviderAdapterOptions {
  readonly readCredential: CredentialReader;
  readonly baseUrl: string;
  // The dates of the sessions from one date to another, or undefined past the calendar's coverage. Market Data passes
  // its session policy this way, so an adapter cuts a span by sessions without seeing the policy; absent, it cuts by weekdays.
  readonly sessionsBetween?: (from: string, to: string) => readonly string[] | undefined;
}

// What an adapter folder's index.ts exports.
export interface ProviderAdapterModule {
  readonly descriptor: ProviderDescriptor;
  create(options: ProviderAdapterOptions): PricingProvider;
}
