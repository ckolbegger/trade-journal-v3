// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AboutView } from '../../src/ui/about/AboutView';
import { snapshotAllStores } from '../helpers/store-snapshot';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

function makeFetchResponder(expectedKey: string): typeof fetch {
  return async (_input, init) => {
    const authHeader =
      init?.headers instanceof Headers
        ? init.headers.get('Authorization')
        : (init?.headers as Record<string, string> | undefined)?.Authorization;
    if (authHeader !== `Bearer ${expectedKey}`) {
      return new Response(JSON.stringify({ s: 'error', errmsg: 'Invalid token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(
      JSON.stringify({ s: 'ok', t: [1762979400], o: [100], h: [101], l: [99], c: [100.5], v: [10] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
}

describe('AboutView Pricing Provider card (D10-10)', () => {
  it('saves and enables a write-only API key without leaking the plaintext secret into DOM', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: makeFetchResponder('md-secret-9988'),
    });
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');

    const onDirtyChange = vi.fn();
    const onProviderChanged = vi.fn();

    const { container } = render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onProviderChanged={onProviderChanged}
        onDirtyChange={onDirtyChange}
      />,
    );

    expect(await screen.findByText('Disabled')).toBeInTheDocument();

    const keyInput = screen.getByLabelText('MarketData.app API Key') as HTMLInputElement;
    expect(keyInput.type).toBe('password');
    fireEvent.change(keyInput, { target: { value: 'md-secret-9988' } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Save & Enable' }));

    await waitFor(() => {
      expect(screen.getByText('Enabled (API key saved)')).toBeInTheDocument();
    });
    expect(keyInput.value).toBe('');
    expect(container.innerHTML).not.toContain('md-secret-9988');
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    expect(onProviderChanged).toHaveBeenCalledTimes(1);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBe('md-secret-9988');
  });

  it('shows an error alert without mutating workspace or secrets when testing an invalid API key', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: makeFetchResponder('md-valid-key'),
    });
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');
    const before = await snapshotAllStores(h.persistence);

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    await screen.findByText('Disabled');
    const keyInput = screen.getByLabelText('MarketData.app API Key') as HTMLInputElement;

    fireEvent.change(keyInput, { target: { value: 'wrong-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    const errAlert = await screen.findByRole('alert');
    expect(errAlert).toHaveTextContent(
      'MarketData.app rejected the API key (HTTP 401 Unauthorized).',
    );
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBeNull();
  });

  it('shows a connected status without enabling or mutating stores when testing a valid API key', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: makeFetchResponder('md-valid-key'),
    });
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');
    const before = await snapshotAllStores(h.persistence);

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    await screen.findByText('Disabled');
    const keyInput = screen.getByLabelText('MarketData.app API Key') as HTMLInputElement;

    fireEvent.change(keyInput, { target: { value: 'md-valid-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    const okBanner = await screen.findByRole('status');
    expect(okBanner).toHaveTextContent(
      'Connection verified. MarketData.app accepted this API key.',
    );

    expect(screen.getByText('Disabled')).toBeInTheDocument();
    expect((await h.marketData.getProviderConfiguration()).status).toBe('Disabled');
    expect(await snapshotAllStores(h.persistence)).toEqual(before);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBeNull();
  });

  it('disables provider and clears stored local credential cleanly', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-to-clear' });
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');
    const onProviderChanged = vi.fn();

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onProviderChanged={onProviderChanged}
        onDirtyChange={vi.fn()}
      />,
    );

    expect(await screen.findByText('Enabled (API key saved)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));
    await waitFor(() => {
      expect(screen.getByText('Disabled')).toBeInTheDocument();
    });
    expect(onProviderChanged).toHaveBeenCalledTimes(1);
    expect(await h.localSecrets.getSecret('marketdata_app')).toBeNull();
  });

  it('surfaces Needs Setup warning and re-entry guidance when local secret is missing', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-lost-key' });
    await h.localSecrets.deleteSecret('marketdata_app');
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    expect(await screen.findByText('Needs Setup')).toBeInTheDocument();
    expect(screen.getByText(/API key is missing on this device/i)).toBeInTheDocument();
  });

  it('locks provider mutations cleanly in Recovery Only mode when writable is false', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-locked-key' });
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={false}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    expect(await screen.findByText('Enabled (API key saved)')).toBeInTheDocument();
    expect(screen.getByLabelText('MarketData.app API Key')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save & Enable' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Disable' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Test connection' })).not.toBeDisabled();
    expect(screen.getByText(/locked in Recovery Only mode/i)).toBeInTheDocument();
  });

  it('updates configuration state and displays error alert on Conflict during Save & Enable', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    await screen.findByText('Disabled');
    // Mutate config concurrently behind AboutView's back to trigger revision Conflict
    await h.marketData.configureProvider({ kind: 'EnableMarketDataApp', apiKey: 'md-other-session' });

    fireEvent.change(screen.getByLabelText('MarketData.app API Key'), {
      target: { value: 'md-new-key' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Enable' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Provider settings changed concurrently. Review the updated status and try again.',
    );
    expect(screen.getByText('Enabled (API key saved)')).toBeInTheDocument();
  });

  it('clears stale providerMessage and apiKeyDraft when workspace bindingToken changes', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z', {
      pricingFetchImpl: makeFetchResponder('md-valid-key'),
    });
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');

    const { rerender } = render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    await screen.findByText('Disabled');
    const keyInput = screen.getByLabelText('MarketData.app API Key') as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: 'wrong-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    rerender(
      <AboutView
        workspaceStatus={{
          ...statusRes.workspaceStatus,
          binding: { ...statusRes.workspaceStatus.binding, bindingToken: 'v9:w2:c1' },
        }}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
    expect((screen.getByLabelText('MarketData.app API Key') as HTMLInputElement).value).toBe('');
  });

  it('recovers from Checking… and shows an error alert if getProviderConfiguration rejects', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');
    h.marketData.getProviderConfiguration = async () => {
      throw new Error('Failed to load provider settings');
    };

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Failed to load provider settings');
    expect(screen.queryByText('Checking…')).not.toBeInTheDocument();
    expect(screen.getByText('Load Error')).toBeInTheDocument();
    expect(screen.getByLabelText('MarketData.app API Key')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save & Enable' })).toBeDisabled();
  });

  it('keeps API key input and Save & Enable disabled while provider configuration is still Checking…', async () => {
    const h = await createTestJournalHarness('2026-11-12T22:00:00.000Z');
    const statusRes = await h.workspace.getStatus();
    if (statusRes.status !== 'Ready') throw new Error('expected Ready');
    let resolveCfg: ((v: Awaited<ReturnType<typeof h.marketData.getProviderConfiguration>>) => void) | null =
      null;
    const origGetCfg = h.marketData.getProviderConfiguration.bind(h.marketData);
    h.marketData.getProviderConfiguration = () =>
      new Promise((resolve) => {
        resolveCfg = resolve;
      });

    render(
      <AboutView
        workspaceStatus={statusRes.workspaceStatus}
        marketData={h.marketData}
        writable={true}
        durabilityBusy={false}
        onSaveTimeZone={vi.fn().mockResolvedValue({ ok: true, message: 'Saved' })}
        onRequestDurability={vi.fn().mockResolvedValue({ ok: true, message: 'Protected' })}
        onRerunReadiness={vi.fn().mockResolvedValue(undefined)}
        onDirtyChange={vi.fn()}
      />,
    );

    expect(screen.getByText('Checking…')).toBeInTheDocument();
    expect(screen.getByLabelText('MarketData.app API Key')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save & Enable' })).toBeDisabled();

    resolveCfg!(await origGetCfg());
    expect(await screen.findByText('Disabled')).toBeInTheDocument();
    expect(screen.getByLabelText('MarketData.app API Key')).not.toBeDisabled();
  });
});
