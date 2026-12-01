import { useEffect, useRef, useState } from 'react';
import type { UiFacade } from '../../app/compose.ts';
import { PageTitle } from '../PageTitle.tsx';
import { useRuntime } from '../runtime.tsx';
import './price-data.css';

export type PriceDataFacade = Pick<UiFacade['MarketData'], 'getProviderConfiguration' | 'configureProvider'>;
type View = Awaited<ReturnType<PriceDataFacade['getProviderConfiguration']>>;

// What the page needs of an installed adapter's descriptor (D11 A333); the entry point supplies it.
export interface PriceDataProvider {
  readonly providerId: string;
  readonly credentialFields: readonly 'apiKey'[];
}

export interface PriceDataViewProps {
  readonly facade: PriceDataFacade;
  readonly providers: readonly PriceDataProvider[];
}

// W162, W163, W164: the status line of each state.
const STATUS = {
  Disabled: 'Not connected. Marks are typed by hand.',
  Enabled: 'Connected · key saved',
  NeedsSetup: 'Needs your API key again',
} as const;

// Proposed wording for a key the pricing provider refused (D11 tech debt review T11.36-D7): in place of W163 while the refusal stands.
const KEY_REFUSED = 'Connected · the pricing provider refused this key';

const UNAVAILABLE = "Your journal couldn't be read. Nothing was changed.";

const NOT_APPLIED = { KeySave: 'The key was not saved.', KeyRemoval: 'The key was not removed.' } as const;

// The Price data page: the pricing provider's key is entered here and never shown again (D11 U10, A342).
export function PriceDataView({ facade, providers }: PriceDataViewProps) {
  const { writable, report, keyRefused, setKeyRefused } = useRuntime();
  const [view, setView] = useState<View | undefined>();
  const [apiKey, setApiKey] = useState('');
  // A confirmation that stands in for the status line until the next press (W172).
  // Focus moves to the confirmation after each press, so a screen reader and a keyboard follow the result.
  const confirmation = useRef<HTMLDivElement>(null);
  const [pressed, setPressed] = useState(0);
  const [saving, setSaving] = useState(false);
  // What the last press did not do, in words.
  const [problem, setProblem] = useState<string | undefined>();
  const [note, setNote] = useState<string | undefined>();
  useEffect(() => {
    facade.getProviderConfiguration().then(setView, () => setProblem(UNAVAILABLE));
  }, [facade]);
  const press = async (change: Parameters<PriceDataFacade['configureProvider']>[0]['change']) => {
    if (!view || saving) return;
    setSaving(true);
    setProblem(undefined);
    let result: Awaited<ReturnType<PriceDataFacade['configureProvider']>>;
    try {
      result = await facade.configureProvider({ expectedRevision: view.revision, change });
    } catch {
      setProblem(UNAVAILABLE);
      return;
    } finally {
      setSaving(false);
    }
    setPressed((count) => count + 1);
    if (result.kind === 'Saved') {
      setKeyRefused?.(false);
      setView(result.view);
      setApiKey('');
      setNote(change.kind === 'Disable' && result.view.state === 'Disabled' && !result.view.keySaved ? 'Disconnected. Key removed.' : undefined);
    } else if (result.kind === 'Conflict' || result.kind === 'PartlySaved') {
      // The returned view is the truth, whatever part of the press did not happen.
      setView(result.view);
      setApiKey('');
      setNote(undefined);
      setProblem(result.kind === 'Conflict' ? 'Price data changed elsewhere. This is how it stands now.' : NOT_APPLIED[result.notApplied]);
      if (result.kind === 'PartlySaved') report(result.refusal);
    } else if (result.kind === 'Rejected') {
      setProblem(result.issues.some((issue) => issue.code === 'KeyRequired') ? 'Enter your API key.' : 'This pricing provider is not installed.');
    } else {
      report(result);
    }
  };
  useEffect(() => {
    if (pressed > 0) confirmation.current?.focus();
  }, [pressed]);
  if (!view) return problem ? <p role="alert">{problem}</p> : <p role="status">Loading…</p>;
  const provider = providers.find((candidate) => candidate.providerId === view.providerId) ?? providers[0];

  return (
    <article className="price-data">
      <PageTitle>Price data</PageTitle>
      <section className="card">
        <div className="price-data-result" tabIndex={-1} ref={confirmation}>
          <p role="status">{note ?? (keyRefused && view.state === 'Enabled' ? KEY_REFUSED : STATUS[view.state])}</p>
          {problem && <p role="alert">{problem}</p>}
        </div>
        {writable && (
          <>
            {provider?.credentialFields.map((field) => (
              <label key={field}>
                API key
                <input type="password" autoComplete="off" spellCheck={false} value={apiKey} onChange={(event) => setApiKey(event.target.value)} />
              </label>
            ))}
            <p>Stays on this device. Never shown again or backed up.</p>
            <button type="button" className="pill primary" disabled={saving} onClick={() => provider && void press({ kind: 'Enable', providerId: provider.providerId, apiKey })}>
              {view.state === 'Enabled' ? 'Replace key' : 'Save key'}
            </button>
            {view.keySaved && (
              <button type="button" className="pill secondary" disabled={saving} onClick={() => void press({ kind: 'Disable' })}>
                Disconnect
              </button>
            )}
          </>
        )}
      </section>
    </article>
  );
}
