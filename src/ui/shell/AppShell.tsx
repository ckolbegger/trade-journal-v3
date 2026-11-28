import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SwUpdateHandle } from '../../runtime/sw-client';
import type { WorkspaceStatusSnapshot } from '../../workspace/workspace';
import styles from './AppShell.module.css';

export type NavTab = 'trades' | 'review' | 'new-plan' | 'accounts' | 'about';

interface AppShellProps {
  readonly activeTab: NavTab;
  readonly onSelectTab: (tab: NavTab) => void;
  readonly workspaceStatus: WorkspaceStatusSnapshot;
  readonly recoveryOnly: boolean;
  readonly hasUnsavedChanges: boolean;
  readonly stagedUpdate: SwUpdateHandle | null;
  readonly onRequestDurability: () => void;
  readonly durabilityBusy: boolean;
  readonly children: ReactNode;
}

interface StorageProtectionIndicatorProps {
  readonly storageState: string;
  readonly canRequestPersist: boolean;
  readonly durabilityBusy: boolean;
  readonly onRequestDurability: () => void;
  readonly placement: 'sidebar' | 'mobile';
}

function StorageProtectionIndicator({
  storageState,
  canRequestPersist,
  durabilityBusy,
  onRequestDurability,
  placement,
}: StorageProtectionIndicatorProps) {
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const suppressFocusOpenRef = useRef(false);

  const open = hoverOpen || focusOpen || pinnedOpen;

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node | null)) {
        setHoverOpen(false);
        setFocusOpen(false);
        setPinnedOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <div
      ref={containerRef}
      className={styles.protectionWrap}
      onMouseEnter={() => setHoverOpen(true)}
      onMouseLeave={() => setHoverOpen(false)}
      onFocus={() => {
        if (suppressFocusOpenRef.current) return;
        setFocusOpen(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setFocusOpen(false);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setHoverOpen(false);
          setFocusOpen(false);
          setPinnedOpen(false);
          suppressFocusOpenRef.current = true;
          triggerRef.current?.focus();
          queueMicrotask(() => {
            suppressFocusOpenRef.current = false;
          });
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={styles.protectionBtn}
        aria-label="Local storage is not protected"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (pinnedOpen) {
            setPinnedOpen(false);
            setHoverOpen(false);
            setFocusOpen(false);
          } else {
            setPinnedOpen(true);
          }
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M8 1.75L14.5 13.25H1.5L8 1.75Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M8 6.25V9.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="8" cy="11.5" r="0.85" fill="currentColor" />
        </svg>
      </button>

      {open && (
        <div
          className={`${styles.protectionPopoverBridge} ${
            placement === 'sidebar'
              ? styles.protectionPopoverSidebar
              : styles.protectionPopoverMobile
          }`}
        >
          <div
            className={styles.protectionPopover}
            role="dialog"
            aria-label="Local storage protection warning"
          >
            <p className={styles.protectionMessage}>
              <strong>Local storage is not protected ({storageState}):</strong> Your browser may
              clear local data under storage pressure. Keep regular backups.
            </p>
            {canRequestPersist && (
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={durabilityBusy}
                onClick={onRequestDurability}
              >
                {durabilityBusy ? 'Requesting…' : 'Request Persistent Storage'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({
  activeTab,
  onSelectTab,
  workspaceStatus,
  recoveryOnly,
  hasUnsavedChanges,
  stagedUpdate,
  onRequestDurability,
  durabilityBusy,
  children,
}: AppShellProps) {
  const [updateError, setUpdateError] = useState<string | null>(null);
  const { readiness } = workspaceStatus;
  const showProtectionWarning = readiness.showProtectionWarning;
  const canRequestPersist = readiness.storageProtection.state === 'BestEffort';
  const hasBanners = recoveryOnly || Boolean(stagedUpdate) || Boolean(updateError);

  const navItems: readonly { id: NavTab; label: string }[] = [
    { id: 'trades', label: 'Trades' },
    { id: 'review', label: 'Review' },
    { id: 'new-plan', label: 'New Plan' },
    { id: 'accounts', label: 'Accounts' },
    { id: 'about', label: 'About' },
  ];

  return (
    <div className={styles.layout}>
      <aside className={styles.sidebar} aria-label="Primary navigation">
        <div className={styles.brand}>
          <div className={styles.brandHeader}>
            <p className={styles.brandTitle}>Trade Journal V3</p>
            {showProtectionWarning && (
              <StorageProtectionIndicator
                storageState={readiness.storageProtection.state}
                canRequestPersist={canRequestPersist}
                durabilityBusy={durabilityBusy}
                onRequestDurability={onRequestDurability}
                placement="sidebar"
              />
            )}
          </div>
          <span className={styles.brandMeta}>
            {workspaceStatus.onboardingState === 'ReadyForTradePlanning'
              ? 'Ready for Trade Planning'
              : 'Needs Institution & Account'}
          </span>
        </div>

        <nav aria-label="Workspace sections">
          <ul className={styles.navList}>
            {navItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`${styles.navButton} ${
                    activeTab === item.id ? styles.navButtonActive : ''
                  }`}
                  aria-current={activeTab === item.id ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className={styles.mainColumn}>
        {showProtectionWarning && (
          <header className={styles.mobileHeader}>
            <span className={styles.brandTitle}>Trade Journal V3</span>
            <StorageProtectionIndicator
              storageState={readiness.storageProtection.state}
              canRequestPersist={canRequestPersist}
              durabilityBusy={durabilityBusy}
              onRequestDurability={onRequestDurability}
              placement="mobile"
            />
          </header>
        )}

        {hasBanners && (
          <div className={styles.banners}>
            {recoveryOnly && (
              <div className={`${styles.banner} ${styles.bannerDanger}`} role="alert">
                <div>
                  <strong>Recovery Only:</strong> Runtime readiness checks failed for this session.
                  Existing data remains readable, but writes are disabled until readiness is
                  restored.
                </div>
              </div>
            )}

            {stagedUpdate && (
              <div className={`${styles.banner} ${styles.bannerInfo}`} role="status">
                <div>
                  <strong>Update available:</strong>{' '}
                  {hasUnsavedChanges
                    ? 'A newer release is staged and ready, but activation is deferred while you have unsaved edits.'
                    : 'A newer verified release is ready to activate.'}
                </div>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={hasUnsavedChanges}
                  onClick={() => {
                    setUpdateError(null);
                    void stagedUpdate.activateUpdate().catch((err: unknown) => {
                      setUpdateError(
                        err instanceof Error ? err.message : 'Unable to activate update.',
                      );
                    });
                  }}
                >
                  {hasUnsavedChanges ? 'Save or Discard Edits First' : 'Reload to Activate Update'}
                </button>
              </div>
            )}

            {updateError && (
              <div className={`${styles.banner} ${styles.bannerDanger}`} role="alert">
                {updateError}
              </div>
            )}
          </div>
        )}

        <main className={styles.content}>{children}</main>
      </div>

      <nav className={styles.bottomNav} aria-label="Mobile navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.navButton} ${activeTab === item.id ? styles.navButtonActive : ''}`}
            aria-current={activeTab === item.id ? 'page' : undefined}
            onClick={() => onSelectTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
