import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { MarketData, ProviderConfigurationView } from '../../market-data/market-data';
import type { WorkspaceStatusSnapshot } from '../../workspace/workspace';
import styles from '../shell/AppShell.module.css';
import { COMMON_IANA_TIME_ZONES } from '../shell/OnboardingScreen';

interface AboutViewProps {
  readonly workspaceStatus: WorkspaceStatusSnapshot;
  readonly marketData: MarketData;
  readonly writable: boolean;
  readonly durabilityBusy: boolean;
  readonly onSaveTimeZone: (timeZone: string) => Promise<{ ok: boolean; message: string }>;
  readonly onRequestDurability: () => Promise<{ ok: boolean; message: string }>;
  readonly onRerunReadiness: () => Promise<void>;
  readonly onProviderChanged?: () => void;
  readonly onDirtyChange: (dirty: boolean) => void;
}

export function AboutView({
  workspaceStatus,
  marketData,
  writable,
  durabilityBusy,
  onSaveTimeZone,
  onRequestDurability,
  onRerunReadiness,
  onProviderChanged,
  onDirtyChange,
}: AboutViewProps) {
  const [timeZoneDraft, setTimeZoneDraft] = useState(workspaceStatus.timeZone);
  const [savingTz, setSavingTz] = useState(false);
  const [tzMessage, setTzMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );
  const [providerConfig, setProviderConfig] = useState<ProviderConfigurationView | null>(null);
  const [providerLoadError, setProviderLoadError] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [providerAction, setProviderAction] = useState<'idle' | 'save' | 'test' | 'disable'>('idle');
  const providerBusy = providerAction !== 'idle';
  const [providerMessage, setProviderMessage] = useState<{
    kind: 'error' | 'success';
    text: string;
  } | null>(null);
  const [durabilityMessage, setDurabilityMessage] = useState<{
    kind: 'error' | 'success';
    text: string;
  } | null>(null);
  const [checkingReadiness, setCheckingReadiness] = useState(false);
  const mountedRef = useRef(true);
  const activeBindingRef = useRef(workspaceStatus.binding.bindingToken);
  activeBindingRef.current = workspaceStatus.binding.bindingToken;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setTimeZoneDraft(workspaceStatus.timeZone);
  }, [workspaceStatus.timeZone]);

  useEffect(() => {
    let cancelled = false;
    setProviderConfig(null);
    setProviderLoadError(false);
    setProviderMessage(null);
    setApiKeyDraft('');
    void marketData
      .getProviderConfiguration()
      .then((cfg) => {
        if (!cancelled) {
          setProviderConfig(cfg);
          setProviderLoadError(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setProviderConfig(null);
          setProviderLoadError(true);
          setProviderMessage({
            kind: 'error',
            text:
              error instanceof Error
                ? error.message
                : 'Failed to load MarketData.app settings.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [marketData, workspaceStatus.binding.bindingToken]);

  useEffect(() => {
    onDirtyChange(
      timeZoneDraft.trim() !== workspaceStatus.timeZone || apiKeyDraft.trim().length > 0,
    );
    return () => onDirtyChange(false);
  }, [timeZoneDraft, workspaceStatus.timeZone, apiKeyDraft, onDirtyChange]);

  const handleSaveTz = async (e: FormEvent) => {
    e.preventDefault();
    setTzMessage(null);
    setSavingTz(true);
    try {
      const result = await onSaveTimeZone(timeZoneDraft.trim());
      setTzMessage({ kind: result.ok ? 'success' : 'error', text: result.message });
    } catch (error) {
      setTzMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Failed to save time zone.',
      });
    } finally {
      setSavingTz(false);
    }
  };

  const handleDurability = async () => {
    setDurabilityMessage(null);
    try {
      const res = await onRequestDurability();
      setDurabilityMessage({ kind: res.ok ? 'success' : 'error', text: res.message });
    } catch (error) {
      setDurabilityMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Failed to request persistent storage.',
      });
    }
  };

  const handleRerun = async () => {
    setCheckingReadiness(true);
    try {
      await onRerunReadiness();
    } catch (error) {
      setTzMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Failed to re-run readiness checks.',
      });
    } finally {
      setCheckingReadiness(false);
    }
  };

  const handleEnableProvider = async (e: FormEvent) => {
    e.preventDefault();
    if (!writable || providerBusy || providerConfig === null) return;
    const startBinding = activeBindingRef.current;
    setProviderMessage(null);
    setProviderAction('save');
    try {
      const trimmed = apiKeyDraft.trim();
      const res = await marketData.configureProvider({
        kind: 'EnableMarketDataApp',
        ...(trimmed ? { apiKey: trimmed } : {}),
        expectedRevision: providerConfig.revision,
      });
      if (!mountedRef.current || activeBindingRef.current !== startBinding) return;
      if (res.status === 'Configured') {
        setProviderConfig(res.configuration);
        setApiKeyDraft('');
        setProviderMessage({
          kind: 'success',
          text: 'MarketData.app enabled. New Daily Review sessions will automatically fetch missing closing prices.',
        });
        onProviderChanged?.();
      } else if (res.status === 'Conflict') {
        setProviderConfig(res.currentConfiguration);
        setProviderMessage({ kind: 'error', text: res.message });
      } else if (res.status === 'Rejected') {
        setProviderMessage({ kind: 'error', text: res.message });
      } else if (res.status === 'RuntimeNotWritable') {
        setProviderMessage({
          kind: 'error',
          text: `Write blocked: runtime is ${res.reason}.`,
        });
      }
    } catch (error) {
      if (!mountedRef.current || activeBindingRef.current !== startBinding) return;
      setProviderMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Failed to save MarketData.app settings.',
      });
    } finally {
      if (mountedRef.current) {
        setProviderAction('idle');
      }
    }
  };

  const handleTestProvider = async () => {
    if (providerBusy) return;
    const startBinding = activeBindingRef.current;
    setProviderMessage(null);
    setProviderAction('test');
    try {
      const trimmed = apiKeyDraft.trim();
      const res = await marketData.configureProvider({
        kind: 'TestConnection',
        ...(trimmed ? { apiKey: trimmed } : {}),
      });
      if (!mountedRef.current || activeBindingRef.current !== startBinding) return;
      if (res.status === 'ConnectionTested') {
        setProviderMessage({
          kind: res.result.ok ? 'success' : 'error',
          text: res.result.ok
            ? 'Connection verified. MarketData.app accepted this API key.'
            : res.result.message,
        });
      } else if (res.status === 'Rejected') {
        setProviderMessage({ kind: 'error', text: res.message });
      } else if (res.status === 'RuntimeNotWritable') {
        setProviderMessage({ kind: 'error', text: `Runtime is ${res.reason}.` });
      }
    } catch (error) {
      if (!mountedRef.current || activeBindingRef.current !== startBinding) return;
      setProviderMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Connection test failed.',
      });
    } finally {
      if (mountedRef.current) {
        setProviderAction('idle');
      }
    }
  };

  const handleDisableProvider = async () => {
    if (!writable || providerBusy || providerConfig === null) return;
    const startBinding = activeBindingRef.current;
    setProviderMessage(null);
    setProviderAction('disable');
    try {
      const res = await marketData.configureProvider({
        kind: 'DisableProvider',
        clearCredential: true,
        expectedRevision: providerConfig.revision,
      });
      if (!mountedRef.current || activeBindingRef.current !== startBinding) return;
      if (res.status === 'Configured') {
        setProviderConfig(res.configuration);
        setApiKeyDraft('');
        setProviderMessage({
          kind: 'success',
          text: 'MarketData.app disabled and local API key cleared.',
        });
        onProviderChanged?.();
      } else if (res.status === 'Conflict') {
        setProviderConfig(res.currentConfiguration);
        setProviderMessage({ kind: 'error', text: res.message });
      } else if (res.status === 'Rejected') {
        setProviderMessage({ kind: 'error', text: res.message });
      } else if (res.status === 'RuntimeNotWritable') {
        setProviderMessage({
          kind: 'error',
          text: `Write blocked: runtime is ${res.reason}.`,
        });
      }
    } catch (error) {
      if (!mountedRef.current || activeBindingRef.current !== startBinding) return;
      setProviderMessage({
        kind: 'error',
        text: error instanceof Error ? error.message : 'Failed to disable MarketData.app.',
      });
    } finally {
      if (mountedRef.current) {
        setProviderAction('idle');
      }
    }
  };

  const providerBadgeText = !providerConfig
    ? providerLoadError
      ? 'Load Error'
      : 'Checking…'
    : providerConfig.status === 'Enabled'
      ? 'Enabled (API key saved)'
      : providerConfig.status === 'NeedsSetup'
        ? 'Needs Setup'
        : 'Disabled';

  const providerBadgeClass = !providerConfig
    ? providerLoadError
      ? `${styles.pill} ${styles.pillWarning}`
      : styles.pill
    : providerConfig.status === 'Enabled'
      ? `${styles.pill} ${styles.pillSuccess}`
      : providerConfig.status === 'NeedsSetup'
        ? `${styles.pill} ${styles.pillWarning}`
        : styles.pill;

  const { readiness, capabilities } = workspaceStatus;

  return (
    <section aria-labelledby="about-heading">
      <h1 id="about-heading" style={{ margin: '0 0 16px', fontSize: '1.45rem' }}>
        About &amp; Workspace Status
      </h1>

      <div className={styles.card}>
        <h2 className={styles.cardTitle}>Workspace Time Zone</h2>
        <p className={styles.muted}>
          Changing your Workspace time zone changes how future View Moments, Daily Review selection,
          and named Report Period boundaries resolve. It never rewrites stored instants, Economic
          Dates, U.S. Trading Dates, Journal history, or earlier calculations.
        </p>

        {tzMessage && (
          <div
            className={tzMessage.kind === 'error' ? styles.alertError : styles.alertSuccess}
            role={tzMessage.kind === 'error' ? 'alert' : 'status'}
          >
            {tzMessage.text}
          </div>
        )}

        <form onSubmit={handleSaveTz}>
          <div className={styles.row} style={{ marginBottom: 10 }}>
            <label className={styles.label} htmlFor="about-tz-select">
              Preset
            </label>
            <select
              id="about-tz-select"
              className={styles.select}
              disabled={!writable}
              value={
                (COMMON_IANA_TIME_ZONES as readonly string[]).includes(timeZoneDraft)
                  ? timeZoneDraft
                  : ''
              }
              onChange={(e) => {
                if (e.target.value) {
                  setTimeZoneDraft(e.target.value);
                }
              }}
            >
              <option value="">Custom IANA zone…</option>
              {COMMON_IANA_TIME_ZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.row}>
            <label className="sr-only" htmlFor="about-tz-input">
              IANA Time Zone
            </label>
            <input
              id="about-tz-input"
              className={styles.input}
              type="text"
              value={timeZoneDraft}
              onChange={(e) => setTimeZoneDraft(e.target.value)}
              disabled={!writable}
            />
            <button type="submit" className={styles.btnPrimary} disabled={!writable || savingTz}>
              {savingTz ? 'Saving…' : 'Save Time Zone'}
            </button>
          </div>
        </form>
      </div>

      <div className={styles.card}>
        <div className={styles.spaceBetween}>
          <h2 className={styles.cardTitle} style={{ margin: 0 }}>
            Pricing Provider (MarketData.app)
          </h2>
          <span className={providerBadgeClass}>{providerBadgeText}</span>
        </div>
        <p className={styles.muted}>
          Automatically fetches missing Stock Daily OHLC Bars (split-adjusted, unadjusted for
          dividends) and closing Option mid quotes when Daily Review opens. Your API key is stored
          write-only in this browser&apos;s local secret store and never enters workspace records or
          exports.
        </p>

        {providerConfig?.status === 'NeedsSetup' && (
          <div className={styles.alertWarning} role="status">
            Provider is enabled in workspace settings, but your API key is missing on this device
            (e.g., restored backup or new browser). Enter your MarketData.app API key below or
            disable automated recovery.
          </div>
        )}

        {!writable && (
          <p className={styles.muted}>
            Provider settings are locked in Recovery Only mode while storage writes are disabled.
          </p>
        )}

        {providerMessage && (
          <div
            className={providerMessage.kind === 'error' ? styles.alertError : styles.alertSuccess}
            role={providerMessage.kind === 'error' ? 'alert' : 'status'}
          >
            {providerMessage.text}
          </div>
        )}

        <form onSubmit={handleEnableProvider}>
          <div className={styles.row}>
            <label className={styles.label} htmlFor="about-md-key">
              MarketData.app API Key
            </label>
            <input
              id="about-md-key"
              className={styles.input}
              type="password"
              autoComplete="new-password"
              placeholder={
                providerConfig?.hasCredential
                  ? 'Saved on this device (enter new key to replace)'
                  : 'Enter API key…'
              }
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              disabled={!writable || providerBusy || providerConfig === null}
            />
            <button
              type="submit"
              className={styles.btnPrimary}
              disabled={!writable || providerBusy || providerConfig === null}
            >
              {providerAction === 'save' ? 'Saving…' : 'Save & Enable'}
            </button>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={providerBusy}
              onClick={() => {
                void handleTestProvider();
              }}
            >
              {providerAction === 'test' ? 'Testing…' : 'Test connection'}
            </button>
            {providerConfig && (providerConfig.enabled || providerConfig.hasCredential) && (
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={!writable || providerBusy}
                onClick={() => {
                  void handleDisableProvider();
                }}
              >
                {providerAction === 'disable' ? 'Disabling…' : 'Disable'}
              </button>
            )}
          </div>
        </form>
      </div>

      <div className={styles.card}>
        <div className={styles.spaceBetween}>
          <h2 className={styles.cardTitle} style={{ margin: 0 }}>
            Runtime Readiness
          </h2>
          <div className={styles.row}>
            <span
              className={`${styles.pill} ${
                readiness.state === 'Writable' ? styles.pillSuccess : styles.pillDanger
              }`}
            >
              {readiness.state}
            </span>
            <button
              type="button"
              className={styles.btnSecondary}
              disabled={checkingReadiness}
              onClick={() => {
                void handleRerun();
              }}
            >
              {checkingReadiness ? 'Checking…' : 'Re-run Checks'}
            </button>
          </div>
        </div>

        <p className={styles.muted}>
          Binding: <span className={styles.mono}>{workspaceStatus.binding.bindingToken}</span> ·
          Release: <span className={styles.mono}>{readiness.releaseId ?? 'none'}</span> · Schema v
          {workspaceStatus.schemaVersion}
        </p>

        <table className={styles.table} aria-label="Runtime readiness evidence">
          <thead>
            <tr>
              <th>Check</th>
              <th>Result</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {readiness.checks.map((check) => (
              <tr key={check.id}>
                <td>{check.label}</td>
                <td>
                  <span
                    className={`${styles.pill} ${
                      check.passed ? styles.pillSuccess : styles.pillDanger
                    }`}
                  >
                    {check.passed ? 'Pass' : 'Failed'}
                  </span>
                </td>
                <td>{check.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.card}>
        <div className={styles.spaceBetween}>
          <h2 className={styles.cardTitle} style={{ margin: 0 }}>
            Local Storage Protection
          </h2>
          <span
            className={`${styles.pill} ${
              readiness.storageProtection.state === 'Protected'
                ? styles.pillSuccess
                : styles.pillWarning
            }`}
          >
            {readiness.storageProtection.state}
          </span>
        </div>
        <p className={styles.muted}>
          Storage protection is advisory and never replaces backups. Even when protected, device
          loss or profile deletion can still erase local data.
        </p>
        {durabilityMessage && (
          <div
            className={
              durabilityMessage.kind === 'error' ? styles.alertError : styles.alertSuccess
            }
            role={durabilityMessage.kind === 'error' ? 'alert' : 'status'}
          >
            {durabilityMessage.text}
          </div>
        )}
        <button
          type="button"
          className={styles.btnSecondary}
          disabled={durabilityBusy}
          onClick={() => {
            void handleDurability();
          }}
        >
          {durabilityBusy ? 'Requesting…' : 'Request Persistent Storage'}
        </button>
      </div>

      <div className={styles.card}>
        <h2 className={styles.cardTitle}>
          Installed Capability Manifest (v{capabilities.manifestVersion} ·{' '}
          {capabilities.releaseDeliverable})
        </h2>
        <p className={styles.muted}>
          Only completed, dependency-closed capabilities installed in this release are listed below.
        </p>
        <ul className={styles.mono}>
          {capabilities.operations.map((op) => (
            <li key={op}>{op}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
