// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../src/ui/shell/AppShell';
import { createTestJournalHarness } from '../helpers/workspace-harness';

afterEach(() => {
  cleanup();
});

describe('AppShell storage protection indicator', () => {
  it('replaces top warning banner with sidebar/header icon that reveals full message and Request Persistent Storage on hover/focus and dismisses on Escape/leave', async () => {
    const h = await createTestJournalHarness('2026-11-25T14:00:00.000Z');
    const res = await h.workspace.getStatus();
    if (res.status !== 'Ready') throw new Error('expected Ready');
    const status = res.workspaceStatus;
    const unprotectedStatus = {
      ...status,
      readiness: {
        ...status.readiness,
        showProtectionWarning: true,
        storageProtection: {
          state: 'BestEffort' as const,
          reason: 'Origin storage is currently best-effort.',
        },
      },
    };
    const onRequestDurability = vi.fn();

    render(
      <AppShell
        activeTab="trades"
        onSelectTab={vi.fn()}
        workspaceStatus={unprotectedStatus}
        recoveryOnly={false}
        hasUnsavedChanges={false}
        stagedUpdate={null}
        onRequestDurability={onRequestDurability}
        durabilityBusy={false}
      >
        <div>Workspace body</div>
      </AppShell>,
    );

    // Top banner is no longer rendered persistently
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    const sidebar = screen.getByRole('complementary', { name: 'Primary navigation' });
    const iconBtn = within(sidebar).getByRole('button', {
      name: 'Local storage is not protected',
    });
    expect(iconBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Hovering opens the popover with the full message and persistent storage button
    fireEvent.mouseEnter(iconBtn.parentElement!);
    const dialog = within(sidebar).getByRole('dialog', {
      name: 'Local storage protection warning',
    });
    expect(dialog).toHaveTextContent(
      'Local storage is not protected (BestEffort): Your browser may clear local data under storage pressure. Keep regular backups.',
    );
    const requestBtn = within(dialog).getByRole('button', {
      name: 'Request Persistent Storage',
    });
    fireEvent.click(requestBtn);
    expect(onRequestDurability).toHaveBeenCalledTimes(1);

    // Pressing Escape dismisses the popover
    fireEvent.keyDown(iconBtn.parentElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Hovering and leaving also dismisses cleanly
    fireEvent.mouseEnter(iconBtn.parentElement!);
    expect(within(sidebar).getByRole('dialog')).toBeInTheDocument();
    fireEvent.mouseLeave(iconBtn.parentElement!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('omits the storage protection icon when storage is Protected', async () => {
    const h = await createTestJournalHarness('2026-11-25T14:00:00.000Z');
    const res = await h.workspace.getStatus();
    if (res.status !== 'Ready') throw new Error('expected Ready');
    const status = res.workspaceStatus;
    const protectedStatus = {
      ...status,
      readiness: {
        ...status.readiness,
        showProtectionWarning: false,
        storageProtection: { state: 'Protected' as const },
      },
    };

    render(
      <AppShell
        activeTab="trades"
        onSelectTab={vi.fn()}
        workspaceStatus={protectedStatus}
        recoveryOnly={false}
        hasUnsavedChanges={false}
        stagedUpdate={null}
        onRequestDurability={vi.fn()}
        durabilityBusy={false}
      >
        <div>Workspace body</div>
      </AppShell>,
    );

    expect(
      screen.queryByRole('button', { name: 'Local storage is not protected' }),
    ).not.toBeInTheDocument();
  });

  it('pins popover when clicked while hover-opened and restores trigger focus on Escape without re-opening', async () => {
    const h = await createTestJournalHarness('2026-11-25T14:00:00.000Z');
    const res = await h.workspace.getStatus();
    if (res.status !== 'Ready') throw new Error('expected Ready');
    const unprotectedStatus = {
      ...res.workspaceStatus,
      readiness: {
        ...res.workspaceStatus.readiness,
        showProtectionWarning: true,
        storageProtection: {
          state: 'BestEffort' as const,
          reason: 'Origin storage is currently best-effort.',
        },
      },
    };

    render(
      <AppShell
        activeTab="trades"
        onSelectTab={vi.fn()}
        workspaceStatus={unprotectedStatus}
        recoveryOnly={false}
        hasUnsavedChanges={false}
        stagedUpdate={null}
        onRequestDurability={vi.fn()}
        durabilityBusy={false}
      >
        <div>Workspace body</div>
      </AppShell>,
    );

    const sidebar = screen.getByRole('complementary', { name: 'Primary navigation' });
    const iconBtn = within(sidebar).getByRole('button', {
      name: 'Local storage is not protected',
    });

    // Hover opens popover; clicking while hover-open pins it rather than closing
    fireEvent.mouseEnter(iconBtn.parentElement!);
    expect(within(sidebar).getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(iconBtn);
    expect(within(sidebar).getByRole('dialog')).toBeInTheDocument();

    // Moving mouse away leaves pinned popover open; second click closes it
    fireEvent.mouseLeave(iconBtn.parentElement!);
    expect(within(sidebar).getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(iconBtn);
    expect(within(sidebar).queryByRole('dialog')).not.toBeInTheDocument();

    // Open via focus, move focus to inner Request button, press Escape -> closes & restores focus to iconBtn
    fireEvent.focus(iconBtn);
    const requestBtn = within(sidebar).getByRole('button', {
      name: 'Request Persistent Storage',
    });
    requestBtn.focus();
    fireEvent.keyDown(requestBtn, { key: 'Escape' });
    await Promise.resolve();
    expect(within(sidebar).queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(iconBtn);
  });
});
