import { createContext, useContext } from 'react';
import type { UiFacade } from '../app/compose.ts';

// The outcome of the trader's one explicit durability request.
export type Durability = Awaited<ReturnType<UiFacade['Workspace']['requestDurability']>>;

// What every screen needs to know about the session: whether authoritative writes are allowed,
// and where to report a mutation result so a refusal changes the whole shell at once.
export interface RuntimeState {
  readonly writable: boolean;
  // The Workspace time zone, once a Workspace exists.
  readonly timeZone?: string;
  readonly report: (result: { readonly kind: string }) => void;
  // The outcome of the durability request, if one was made. Held by the shell so it outlives any screen.
  readonly durability?: Durability;
  // Asks the browser to keep the data and records the outcome in the shell.
  readonly requestDurability?: () => void;
  // A durability request is in flight; further requests are ignored until it resolves.
  readonly requestingDurability?: boolean;
  // The last durability request was rejected, so the browser gave no answer.
  readonly durabilityRequestFailed?: boolean;
  // Where the storage warning icon on the page title links (About), present only while the icon shows.
  readonly storageIconTo?: string;
  // Where the calendar warning icon links (About), present only while today is outside the session policy's coverage.
  readonly calendarIconTo?: string;
  // Where the Backup page is, present only while the shell offers that route (installed operations and a composed screen).
  readonly backupTo?: string;
  // Where the Price data page is, present only while the shell offers that route (D11 U10).
  readonly priceDataTo?: string;
  // The pricing provider refused the API key, as far as any screen has been told since the page was loaded (memory only, never stored).
  readonly keyRefused?: boolean;
  readonly setKeyRefused?: (refused: boolean) => void;
  // Which key the shell is on: it moves on each time Price data saves or removes a key, so an answer to a request made under an earlier key can be told apart.
  readonly keyGenerationNow?: () => number;
  // A key was saved or removed on Price data: the refusal of the old key is cleared, and the generation moves on.
  readonly keyChanged?: () => void;
}

export const RuntimeContext = createContext<RuntimeState>({ writable: false, report: () => undefined });

export function useRuntime(): RuntimeState {
  return useContext(RuntimeContext);
}
