// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeContext } from '../runtime.tsx';
import { PriceDataView, type PriceDataFacade, type PriceDataProvider } from './PriceDataView.tsx';

afterEach(cleanup);

type View = Awaited<ReturnType<PriceDataFacade['getProviderConfiguration']>>;
type Result = Awaited<ReturnType<PriceDataFacade['configureProvider']>>;

const PROVIDERS: readonly PriceDataProvider[] = [{ providerId: 'fake-provider', credentialFields: ['apiKey'] }];
const DISABLED: View = { state: 'Disabled', revision: 'None', providerId: null, keySaved: false };
const ENABLED: View = { state: 'Enabled', revision: 1, providerId: 'fake-provider', keySaved: true };
const NEEDS_SETUP: View = { state: 'NeedsSetup', revision: 1, providerId: 'fake-provider', keySaved: false };

function fake(initial: View, results: Result[] = []) {
  const getProviderConfiguration = vi.fn(() => Promise.resolve(initial));
  const configureProvider = vi.fn((): Promise<Result> => Promise.resolve(results.shift() ?? { kind: 'Saved', view: initial }));
  return { getProviderConfiguration, configureProvider } satisfies PriceDataFacade;
}

function show(facade: PriceDataFacade, writable = true) {
  return render(
    <RuntimeContext.Provider value={{ writable, report: () => undefined }}>
      <PriceDataView facade={facade} providers={PROVIDERS} />
    </RuntimeContext.Provider>,
  );
}

describe('The Price data page', () => {
  it('should show W162 and the key field for a Disabled configuration, drawn from the descriptor label and credential fields', async () => {
    show(fake(DISABLED));
    expect(await screen.findByRole('heading', { name: 'Price data' })).toBeTruthy();
    expect(screen.getByText('Not connected. Marks are typed by hand.')).toBeTruthy();
    expect(screen.getByLabelText('API key')).toBeTruthy();
    expect(screen.getByText('Stays on this device. Never shown again or backed up.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save key' })).toBeTruthy();
  });

  it('should never show the key again, after saving or on reopening', async () => {
    const facade = fake(DISABLED, [{ kind: 'Saved', view: ENABLED }]);
    const first = show(facade);
    await userEvent.type(await screen.findByLabelText('API key'), 'canary-key-3');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await screen.findByText('Connected · key saved');
    const inputValues = () => Array.from(document.querySelectorAll('input')).map((input) => input.value);
    expect(document.body.textContent).not.toContain('canary-key-3');
    expect(inputValues()).not.toContain('canary-key-3');
    first.unmount();
    show(fake(ENABLED));
    await screen.findByText('Connected · key saved');
    expect(document.body.textContent).not.toContain('canary-key-3');
    expect(inputValues().every((value) => value === '')).toBe(true);
  });

  it('should show W164 and the key field for Needs Setup', async () => {
    show(fake(NEEDS_SETUP));
    expect(await screen.findByText('Needs your API key again')).toBeTruthy();
    expect(screen.getByLabelText('API key')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save key' })).toBeTruthy();
  });

  it('should replace the key with Replace key and disconnect with Disconnect, showing W172', async () => {
    const replaced: View = { ...ENABLED, revision: 2 };
    const disconnected: View = { ...DISABLED, revision: 3, providerId: 'fake-provider' };
    const facade = fake(ENABLED, [
      { kind: 'Saved', view: replaced },
      { kind: 'Saved', view: disconnected },
    ]);
    show(facade);
    await screen.findByText('Connected · key saved');
    expect(screen.queryByRole('button', { name: 'Save key' })).toBeNull();
    await userEvent.type(screen.getByLabelText('API key'), 'canary-key-5');
    await userEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    await waitFor(() => expect(facade.configureProvider).toHaveBeenCalledTimes(1));
    expect(facade.configureProvider).toHaveBeenLastCalledWith({ expectedRevision: 1, change: { kind: 'Enable', providerId: 'fake-provider', apiKey: 'canary-key-5' } });
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Disconnected. Key removed.')).toBeTruthy();
    expect(facade.configureProvider).toHaveBeenLastCalledWith({ expectedRevision: 2, change: { kind: 'Disable' } });
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save key' })).toBeTruthy();
  });

  it('should keep the buttons still and send nothing twice while a save is in progress', async () => {
    let release: (result: Result) => void = () => undefined;
    const facade = fake(ENABLED);
    facade.configureProvider.mockImplementation(() => new Promise<Result>((resolve) => (release = resolve)));
    show(facade);
    await screen.findByText('Connected · key saved');
    await userEvent.type(screen.getByLabelText('API key'), 'canary-key-6');
    const replace = screen.getByRole('button', { name: 'Replace key' });
    const disconnect = screen.getByRole('button', { name: 'Disconnect' });
    await userEvent.click(replace);
    fireEvent.click(replace);
    fireEvent.click(disconnect);
    expect(facade.configureProvider).toHaveBeenCalledTimes(1);
    expect((replace as HTMLButtonElement).disabled).toBe(true);
    expect((disconnect as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Replace key' })).toBe(replace);
    release({ kind: 'Saved', view: { ...ENABLED, revision: 2 } });
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Replace key' }).disabled).toBe(false));
    expect(facade.configureProvider).toHaveBeenCalledTimes(1);
  });

  it('should offer no save in a read-only Workspace', async () => {
    const first = show(fake(DISABLED), false);
    expect(await screen.findByText('Not connected. Marks are typed by hand.')).toBeTruthy();
    expect(screen.queryByLabelText('API key')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    first.unmount();
    show(fake(ENABLED), false);
    expect(await screen.findByText('Connected · key saved')).toBeTruthy();
    expect(screen.queryByLabelText('API key')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should show the conflict and the current state when the configuration changed meanwhile', async () => {
    const facade = fake(DISABLED, [{ kind: 'Conflict', view: { ...ENABLED, revision: 4 } }]);
    show(facade);
    await userEvent.type(await screen.findByLabelText('API key'), 'canary-key-8');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Price data changed elsewhere. This is how it stands now.');
    expect(screen.getByText('Connected · key saved')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Replace key' })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('API key').value).toBe('');
    expect(facade.getProviderConfiguration).toHaveBeenCalledTimes(1);
  });

  it('should show the returned state and say the key was not saved when only part was saved', async () => {
    const refusal = { kind: 'RuntimeNotWritable', runtimeReadiness: 'RecoveryOnly', failedChecks: [], workspaceStatus: 'RecoveryOnly', safeActions: [] } as const;
    const report = vi.fn();
    const facade = fake(DISABLED, [{ kind: 'PartlySaved', view: NEEDS_SETUP, notApplied: 'KeySave', refusal }]);
    render(
      <RuntimeContext.Provider value={{ writable: true, report }}>
        <PriceDataView facade={facade} providers={PROVIDERS} />
      </RuntimeContext.Provider>,
    );
    await userEvent.type(await screen.findByLabelText('API key'), 'canary-key-pp');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The key was not saved.');
    expect(screen.getByText('Needs your API key again')).toBeTruthy();
    expect(screen.queryByText('Connected · key saved')).toBeNull();
    expect(report).toHaveBeenCalledWith(refusal);
  });

  it('should ask for a key when none was entered and report a refused save to the shell', async () => {
    const refused = { kind: 'RuntimeNotWritable', runtimeReadiness: 'RecoveryOnly', failedChecks: [], workspaceStatus: 'RecoveryOnly', safeActions: [] } as const;
    const report = vi.fn();
    const facade = fake(DISABLED, [{ kind: 'Rejected', issues: [{ field: 'apiKey', code: 'KeyRequired' }] }, refused]);
    render(
      <RuntimeContext.Provider value={{ writable: true, report }}>
        <PriceDataView facade={facade} providers={PROVIDERS} />
      </RuntimeContext.Provider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Save key' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter your API key.');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await waitFor(() => expect(report).toHaveBeenCalledWith(refused));
  });

  it('should keep the same fields and actions at 375 wide, with focus on the confirmation after each press', async () => {
    const wide = window.innerWidth;
    window.innerWidth = 375;
    try {
      const facade = fake(ENABLED, [
        { kind: 'Saved', view: { ...ENABLED, revision: 2 } },
        { kind: 'Saved', view: { ...DISABLED, revision: 3 } },
      ]);
      show(facade);
      await screen.findByText('Connected · key saved');
      expect(screen.getByLabelText('API key')).toBeTruthy();
      expect(screen.getByText('Stays on this device. Never shown again or backed up.')).toBeTruthy();
      await userEvent.type(screen.getByLabelText('API key'), 'canary-key-9');
      await userEvent.click(screen.getByRole('button', { name: 'Replace key' }));
      await waitFor(() => expect(document.activeElement?.textContent).toBe('Connected · key saved'));
      await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      await waitFor(() => expect(document.activeElement?.textContent).toBe('Disconnected. Key removed.'));
    } finally {
      window.innerWidth = wide;
    }
  });

  it('should say so when the configuration cannot be read or saved', async () => {
    const words = "Your journal couldn't be read. Nothing was changed.";
    const unreadable = fake(DISABLED);
    unreadable.getProviderConfiguration.mockImplementation(() => Promise.reject(new Error('read failed')));
    const first = show(unreadable);
    expect((await screen.findByRole('alert')).textContent).toBe(words);
    expect(screen.queryByText('Loading…')).toBeNull();
    first.unmount();
    const facade = fake(DISABLED);
    facade.configureProvider.mockImplementation(() => Promise.reject(new Error('save failed')));
    show(facade);
    await userEvent.type(await screen.findByLabelText('API key'), 'canary-key-b1');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect((await screen.findByRole('alert')).textContent).toBe(words);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save key' }).disabled).toBe(false);
  });

  it('should offer Disconnect while a key is still saved, whatever the state', async () => {
    const kept: View = { ...DISABLED, revision: 2, providerId: 'fake-provider', keySaved: true };
    const facade = fake(kept, [{ kind: 'Saved', view: { ...kept, keySaved: false, revision: 3 } }]);
    show(facade);
    await screen.findByText('Not connected. Marks are typed by hand.');
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    expect(facade.configureProvider).toHaveBeenLastCalledWith({ expectedRevision: 2, change: { kind: 'Disable' } });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull());
  });

  it('should show the disconnect note only when the returned view is Disabled with no key', async () => {
    const facade = fake(ENABLED, [{ kind: 'Saved', view: { ...ENABLED, revision: 2 } }]);
    show(facade);
    await screen.findByText('Connected · key saved');
    await userEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(facade.configureProvider).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Connected · key saved')).toBeTruthy();
    expect(screen.queryByText('Disconnected. Key removed.')).toBeNull();
  });

  it('should show no provider name on the page', async () => {
    const first = show(fake(ENABLED));
    await screen.findByText('Connected · key saved');
    expect(document.body.textContent).not.toContain('Fake Prices');
    first.unmount();
    show(fake(DISABLED));
    await screen.findByText('Not connected. Marks are typed by hand.');
    expect(document.body.textContent).not.toContain('Fake Prices');
  });

  it('should save the key with Save key, clear the field, and show W163 from the returned view without a read', async () => {
    const facade = fake(DISABLED, [{ kind: 'Saved', view: ENABLED }]);
    show(facade);
    const field = await screen.findByLabelText('API key');
    await userEvent.type(field, 'canary-key-1');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect(await screen.findByText('Connected · key saved')).toBeTruthy();
    expect(facade.configureProvider).toHaveBeenCalledTimes(1);
    expect(facade.configureProvider).toHaveBeenCalledWith({ expectedRevision: 'None', change: { kind: 'Enable', providerId: 'fake-provider', apiKey: 'canary-key-1' } });
    expect(screen.getByLabelText<HTMLInputElement>('API key').value).toBe('');
    expect(facade.getProviderConfiguration).toHaveBeenCalledTimes(1);
  });
});

// The shell holds whether the pricing provider refused the key (until a reload); this stands in for it.
function showRefused(facade: PriceDataFacade, initiallyRefused: boolean) {
  const held = { refused: initiallyRefused };
  function Shell() {
    const [keyRefused, setKeyRefused] = useState(initiallyRefused);
    held.refused = keyRefused;
    return (
      <RuntimeContext.Provider value={{ writable: true, report: () => undefined, keyRefused, keyChanged: () => setKeyRefused(false) }}>
        <PriceDataView facade={facade} providers={PROVIDERS} />
      </RuntimeContext.Provider>
    );
  }
  render(<Shell />);
  return held;
}

describe('The Price data page when the key changes', () => {
  it('should tell the shell the key changed when a key is saved, and not when the save is refused', async () => {
    const keyChanged = vi.fn();
    const refused: Result = { kind: 'Rejected', issues: [{ field: 'apiKey', code: 'KeyRequired' }] };
    render(
      <RuntimeContext.Provider value={{ writable: true, report: () => undefined, keyChanged }}>
        <PriceDataView facade={fake(DISABLED, [refused, { kind: 'Saved', view: ENABLED }])} providers={PROVIDERS} />
      </RuntimeContext.Provider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Save key' }));
    await screen.findByRole('alert');
    expect(keyChanged).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('API key'), 'canary-key-2');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    await waitFor(() => expect(keyChanged).toHaveBeenCalledTimes(1));
  });
});

describe('The Price data page when the pricing provider refused the key', () => {
  const REFUSED = 'Connected · the pricing provider refused this key';

  it('should say the pricing provider refused the key, with Replace key and Disconnect still offered', async () => {
    showRefused(fake(ENABLED), true);
    expect(await screen.findByText(REFUSED)).toBeTruthy();
    expect(screen.queryByText('Connected · key saved')).toBeNull();
    expect(screen.getByRole('button', { name: 'Replace key' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disconnect' })).toBeTruthy();
  });

  it('should say Connected · key saved again once a new key is saved', async () => {
    const held = showRefused(fake(ENABLED, [{ kind: 'Saved', view: ENABLED }]), true);
    await userEvent.type(await screen.findByLabelText('API key'), 'canary-key-4');
    await userEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    expect(await screen.findByText('Connected · key saved')).toBeTruthy();
    expect(held.refused).toBe(false);
  });

  it('should forget the refusal when the key is removed', async () => {
    const held = showRefused(fake(ENABLED, [{ kind: 'Saved', view: DISABLED }]), true);
    await userEvent.click(await screen.findByRole('button', { name: 'Disconnect' }));
    expect(await screen.findByText('Disconnected. Key removed.')).toBeTruthy();
    expect(held.refused).toBe(false);
  });

  it('should say Connected · key saved when the refusal is not held, as after a reload', async () => {
    showRefused(fake(ENABLED), false);
    expect(await screen.findByText('Connected · key saved')).toBeTruthy();
  });
});
