// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFixedClock as fixClock } from './trade-detail/test-support.ts';
import { OC_PC1 } from '../../../tests/support/option-trade-fixtures.ts';
import { cardProgress,reflectionsOwedProgress } from '../../../tests/support/card-progress.ts';
import { facadeDouble } from '../../../tests/support/facade-double.ts';
import { closeReviewDefinition, reflectionDefinition } from '../../../tests/support/position-change-form-facade.ts';
import { session, view } from '../cockpit/replay/view-doubles.props.ts';
import type { ReplayView } from '../cockpit/replay/replay.props.ts';
import type { UiFacade } from '../../app/compose.ts';
import type { DailyTradeReview, OpenDailyReviewResult, OwedReflection, OwedReflectionsCard, OwedReflectionsTrade, OwedTradeSummary, ReviewBinding, WalkedTrade } from '../../app/types.ts';
import { DAILY_TRADE_REVIEW_PROMPTS } from '../../domain/daily-trade-review-prompts.ts';
import { Rational } from '../../domain/values/index.ts';
import { RuntimeContext } from '../runtime.tsx';
import { ReviewView } from './ReviewView.tsx';
import { dayOf } from '../../../tests/support/review-day.ts';

afterEach(cleanup);
fixClock();

type Ready = Extract<OpenDailyReviewResult, { kind: 'Ready' }>;
type Empty = Extract<OpenDailyReviewResult, { kind: 'Empty' }>;

// The Tuesday Review of the closed-Trade fixture (D6 breakdown, section 4): T-X closed on Monday with its Close Review owed,
// T-N opened after the close with a reflection due in the next Review.
const CUTOFF = '2026-10-13T20:00:00Z';
const DATE = '2026-10-13';
const binding: ReviewBinding = {
  workspace: { databaseName: 'tj-ws-1', contentRevision: 3 },
  catalogRevision: 1,
  journalRevision: 1,
  marketDataSnapshotId: 'mds1:1:abc',
  factRevisions: {},
  outstandingDebts: {},
};
const rational = (n: bigint, d = 1n) => Rational.of(n, d);
const symbol = { kind: 'Stock' as const, symbol: 'XYZ' };

const walkedTrade = (tradeId: string, underlying: string): WalkedTrade => ({
  tradeId,
  underlying,
  lastActivity: '2026-10-13T14:00:00Z',
  band: 'Routine',
  reasons: [{ code: 'NoPressure' }],
  basis: { kind: 'Value', value: { side: 'None', share: rational(0n) } },
  progress: cardProgress(0, 0, { owed: false }),
});

// An Outstanding reflection of an owed Trade on the snapshot definition.
function reflection(debtId: string, classification: OwedReflection['classification'], economicTime: string, entryType = 'Position Change Reflection'): OwedReflection {
  return {
    debtId,
    entryType,
    definition: reflectionDefinition,
    economicTime,
    executions: [{ factId: `${debtId}-x`, economicTime, recordedSequence: 1, action: 'Sell', instrument: symbol, quantity: '100', price: '52.48', fee: '1.00' }] as unknown as OwedReflection['executions'],
    classification,
    saveBinding: { debtId, debtRevision: `${debtId}-rev-1`, definitionRevision: 'def-pcr-1' },
  };
}

const CLOSED_CARD: OwedReflectionsCard = {
  tradeId: 't-x',
  underlying: 'ABC',
  lifecycle: 'Closed',
  labels: { strategy: 'Long Stock', account: 'Main', institution: 'Broker' },
  summary: {
    kind: 'Closed',
    realizedPnl: rational(248n),
    realizedR: { kind: 'Value', value: rational(3n, 2n) },
    terminalDisposition: { kind: 'Value', value: [{ mechanism: 'Executions', quantity: rational(100n) }] },
    closeReason: { id: 'cr-1', label: 'Target Reached' },
    terminalTime: '2026-10-12T18:00:00Z',
    plannedLegs: [{ plannedLegId: 'pl-1', role: { side: 'Long', instrument: 'Stock' }, instrument: symbol, side: 'Long', plannedQuantity: rational(100n), intendedEntry: rational(50n), fulfillment: 'FilledAsPlanned' }],
    stops: [{ kind: 'UnderlyingPrice', price: '48.00' }],
    targets: [{ kind: 'UnderlyingPrice', price: '55.00' }],
    plannedReward: rational(500n),
    plannedR: rational(3n),
    fills: [
      { action: 'Buy', quantity: '100', price: '50.00', economicTime: '2026-10-09T14:30:00Z' },
      { action: 'Sell', quantity: '100', price: '52.48', economicTime: '2026-10-12T18:00:00Z' },
    ],
    expirations: [],
  },
  reflections: [reflection('d-close', 'Due', '2026-10-12T18:00:00Z')],
  progress: reflectionsOwedProgress(1, 0),
};
const OPEN_CARD: OwedReflectionsCard = {
  tradeId: 't-n',
  underlying: 'DEF',
  lifecycle: 'Open',
  labels: { strategy: 'Long Stock', account: 'Main', institution: 'Broker' },
  summary: { kind: 'Open', position: { kind: 'Stock', direction: 'Long', quantity: rational(40n), price: rational(2105n, 100n) }, entryResolution: { kind: 'Unresolved' } },
  reflections: [reflection('d-entry', 'DueInNextReview', '2026-10-13T21:30:00Z')],
  progress: reflectionsOwedProgress(0, 1),
};
const owedTrade = (card: OwedReflectionsCard): OwedReflectionsTrade => ({
  tradeId: card.tradeId,
  underlying: card.underlying,
  lifecycle: card.lifecycle,
  owed: card.reflections.map((r) => ({ debtId: r.debtId, entryTypeKey: 'entry-type.position-change-reflection', dueAnchor: r.economicTime, classification: r.classification })),
  progress: card.progress,
});
const CARDS = [CLOSED_CARD, OPEN_CARD];
const OWED = CARDS.map(owedTrade);

function ready(over: Partial<Ready> = {}): Ready {
  const built: Ready = {
    kind: 'Ready',
    reviewDate: DATE,
    cutoff: CUTOFF,
    families: [
      { family: 'Marks', earlierMarks: [], today: [], earlier: [] },
      { family: 'Trades', trades: [walkedTrade('t-w', 'XYZ')] },
    ],
    owed: OWED,
    completion: { kind: 'Incomplete', reasons: [{ code: 'ReflectionDue', tradeId: 't-x', debtIds: ['d-close'] }] },
    binding,
    ...over,
  };
  return over.day ? built : { ...built, day: dayOf(built) };
}
const empty = (): Empty => ({ kind: 'Empty', reviewDate: DATE, cutoff: CUTOFF, owed: OWED, binding });

// A walked Trade as getTrade returns it, with an Action still to take.
function walkedReview(walked: WalkedTrade, over: Partial<DailyTradeReview> = {}): DailyTradeReview {
  return {
    tradeId: walked.tradeId,
    underlying: walked.underlying,
    lifecycle: 'Open',
    attention: walked,
    labels: { strategy: 'Long Stock', account: 'Main', institution: 'Broker' },
    settlement: [],
    reflections: [],
    progress: walked.progress,
    form: { kind: 'New', viewState: { selectedAction: 'Hold' } },
    definitionRevision: 'def1',
    saveBinding: {
      reviewDate: DATE,
      tradeId: walked.tradeId,
      factRevision: 2,
      marketDataSnapshotId: 'mds1:1:abc',
      obligationKey: { entryType: 'DailyTradeReview', trade: walked.tradeId, reviewDate: DATE },
      definitionRevision: 'def1',
      databaseName: 'tj-ws-1',
    },
    ...over,
  };
}

// A facade whose getTrade answers an owed Trade with its card and a walked one with its form.
function reviewFacade(overview: OpenDailyReviewResult): UiFacade {
  const facade = facadeDouble();
  vi.mocked(facade.DailyReview.open).mockResolvedValue(overview);
  const walked = overview.kind === 'Ready' ? overview.families.flatMap((f) => (f.family === 'Trades' ? f.trades : [])) : [];
  vi.mocked(facade.DailyReview.getTrade).mockImplementation(({ reviewDate, tradeId }) => {
    const card = CARDS.find((c) => c.tradeId === tradeId);
    if (card) return Promise.resolve({ kind: 'ReflectionsOwed', reviewDate, cutoff: CUTOFF, card });
    const trade = walked.find((t) => t.tradeId === tradeId);
    if (!trade) throw new Error(`no Trade ${tradeId}`);
    return Promise.resolve({ kind: 'Ready', reviewDate, cutoff: CUTOFF, trade: walkedReview(trade) });
  });
  return facade;
}

function renderReview(facade: UiFacade, at = '/review') {
  render(
    <RuntimeContext.Provider value={{ writable: true, timeZone: 'America/New_York', report: () => undefined }}>
      <MemoryRouter initialEntries={[at]}>
        <ReviewView facade={facade} now={() => '2026-10-13T21:00:00Z'} onDirtyChange={() => undefined} />
      </MemoryRouter>
    </RuntimeContext.Provider>,
  );
}

const GROUP = 'Trades with owed reflections';

describe('the closed card (T95.58, W103, W150)', () => {
  it('should head the group Trades with owed reflections and not say how an open Trade ended', async () => {
    const user = userEvent.setup();
    renderReview(reviewFacade(ready()));
    expect(await screen.findByRole('heading', { name: 'Trades with owed reflections', level: 2 })).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /^Review DEF/ }));
    const open = await screen.findByRole('region', { name: 'DEF review' });
    expect(within(open).queryByText(/How it ended/)).toBeNull();
  });
});

describe('the closed card says how it ended (T95.58, W150)', () => {
  it('should say how the Trade ended in plain words, with the date and the result', async () => {
    renderReview(reviewFacade(ready()));
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    expect(within(closed).getByText('How it ended: sold all 100 shares, Mon Oct 12.', { exact: false }).textContent).toBe('How it ended: sold all 100 shares, Mon Oct 12. Target Reached.');
    expect(within(closed).getAllByText('+$248.00 · +1.50R')).toHaveLength(1);
  });

  it('should say a long option sold and expired as the contracts sold and the ones that expired worthless, and a short one bought back', async () => {
    const closed = CLOSED_CARD.summary as Extract<OwedTradeSummary, { kind: 'Closed' }>;
    const optionCard = (side: 'Long' | 'Short', mechanisms: { mechanism: 'Executions' | 'Expiration'; quantity: Rational }[]): OwedReflectionsCard => ({
      ...CLOSED_CARD,
      summary: { ...closed, plannedLegs: [{ ...closed.plannedLegs[0]!, side, instrument: { kind: 'Option', symbol: 'ABC', root: 'ABC', expiration: '2026-11-20', strike: '50', right: 'Call', multiplier: 100 } }], terminalDisposition: { kind: 'Value', value: mechanisms } },
    });
    const sentenceOf = async (card: OwedReflectionsCard): Promise<string> => {
      const facade = reviewFacade(ready());
      vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
      renderReview(facade);
      const region = await screen.findByRole('region', { name: 'ABC review' });
      const text = within(region).getByText(/^How it ended: /).textContent;
      cleanup();
      return text;
    };
    expect(await sentenceOf(optionCard('Long', [{ mechanism: 'Executions', quantity: rational(4n) }]))).toBe('How it ended: sold all 4 contracts, Mon Oct 12. Target Reached.');
    expect(await sentenceOf(optionCard('Short', [{ mechanism: 'Executions', quantity: rational(1n) }]))).toBe('How it ended: bought back all 1 contract, Mon Oct 12. Target Reached.');
    expect(await sentenceOf(optionCard('Long', [{ mechanism: 'Expiration', quantity: rational(2n) }]))).toBe('How it ended: expired worthless, Mon Oct 12. Target Reached.');
    expect(await sentenceOf(optionCard('Long', [{ mechanism: 'Executions', quantity: rational(2n) }, { mechanism: 'Expiration', quantity: rational(2n) }]))).toBe('How it ended: sold 2 contracts, 2 expired worthless, Mon Oct 12. Target Reached.');
  });
});

describe('the closed card sets the Plan beside what happened (T95.58, W150)', () => {
  it('should set the Plan beside what happened: Entry, Stop, Target, Exit, Result', async () => {
    renderReview(reviewFacade(ready()));
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    const table = within(closed).getByRole('table', { name: 'Plan and what happened' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Plan', 'What happened']);
    const rows = within(table).getAllByRole('row').slice(1).map((row) => [within(row).getByRole('rowheader').textContent, ...within(row).getAllByRole('cell').map((c) => c.textContent)]);
    expect(rows).toEqual([
      ['Entry', '100 shares at $50.00', 'Bought 100 at $50.00, Fri Oct 9'],
      ['Stop', '$48.00', ''],
      ['Target', '$55.00', ''],
      ['Exit', 'All at the Stop or the Target', 'Sold 100 at $52.48, Mon Oct 12'],
      ['Result', '$500.00 · 3.00R', '+$248.00 · +1.50R'],
    ]);
  });
});

describe('the closed card fills What happened for the Stop and the Target (T95.56, decision 136)', () => {
  it('should say Never reached, or Reached with the date, from the card strip', async () => {
    const facade = reviewFacade(ready());
    const original = vi.mocked(facade.DailyReview.getTrade).getMockImplementation()!;
    vi.mocked(facade.DailyReview.getTrade).mockImplementation(async (request) => {
      const got = await original(request);
      return got.kind === 'ReflectionsOwed' && got.card.tradeId === 't-x' ? { ...got, card: { ...got.card, strip: { sessions: 3, stop: {}, target: { first: '2026-10-12', since: '2026-10-12', sessions: 1 } } } } : got;
    });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    const table = within(closed).getByRole('table', { name: 'Plan and what happened' });
    const happened = (label: string) => within(within(table).getByRole('rowheader', { name: label }).closest('tr')!).getAllByRole('cell')[1]!.textContent;
    expect(happened('Stop')).toBe('Never reached');
    expect(happened('Target')).toBe('Reached Mon Oct 12');
  });
});

describe('the closed card drops the lifecycle words and shows dates as dates (T95.58, W150, X13)', () => {
  it('should show no Lifecycle or Terminal Disposition on the closed card, and each date of what it says as a date', async () => {
    renderReview(reviewFacade(ready()));
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    expect(within(closed).queryByText('Lifecycle')).toBeNull();
    expect(within(closed).queryByText('Terminal Disposition')).toBeNull();
    expect(within(closed).queryByText(/Closed via/)).toBeNull();
    const ended = within(closed).getByRole('region', { name: 'How it ended' });
    expect(ended.textContent).toContain('Mon Oct 12');
    expect(ended.textContent).toContain('Fri Oct 9');
    expect(ended.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}|T\d{2}:\d{2}/);
  });
});

describe('the closed card is labelled by its Close Review (T95.58, W151)', () => {
  const closeReviewDebt = (classification: 'Due' | 'DueInNextReview') => ({ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T18:00:00Z' as never, classification });
  async function headerOf(owed: OwedReflectionsTrade[], card?: OwedReflectionsCard): Promise<string> {
    const facade = reviewFacade(ready({ owed }));
    if (card) vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    renderReview(facade);
    const button = await screen.findByRole('button', { name: /^Review ABC/ });
    const text = button.textContent;
    if (button.getAttribute('aria-expanded') !== 'true') await userEvent.click(button);
    await screen.findByRole('region', { name: 'ABC review' });
    const loaded = screen.getByRole('button', { name: /^Review ABC/ }).textContent;
    cleanup();
    return card ? loaded : text;
  }
  const closedSummary = CLOSED_CARD.summary as Extract<OwedTradeSummary, { kind: 'Closed' }>;
  // A Position Change Reflection keeps a Trade whose Close Review is answered or declined in the group.
  const otherReflection = { debtId: 'd-pcr', entryTypeKey: 'entry-type.position-change-reflection', dueAnchor: '2026-10-12T18:00:00Z' as never, classification: 'DueInNextReview' as const };

  it('should label the card by its Close Review: due, next Review, saved or declined', async () => {
    const base = owedTrade(CLOSED_CARD);
    const later = { ...base, progress: reflectionsOwedProgress(0, 1) };
    expect(await headerOf([{ ...base, owed: [closeReviewDebt('Due')] }])).toContain('Close Review due');
    expect(await headerOf([{ ...later, owed: [closeReviewDebt('DueInNextReview')] }])).toContain('Close Review · next Review');
    const answered = (closeReviewOutcome: NonNullable<typeof closedSummary.closeReviewOutcome>): OwedReflectionsCard => ({ ...CLOSED_CARD, summary: { ...closedSummary, closeReviewOutcome } });
    expect(await headerOf([{ ...later, owed: [otherReflection] }], answered({ kind: 'Entry', id: 'e-1' }))).toContain('Close Review saved');
    expect(await headerOf([{ ...later, owed: [otherReflection] }], answered({ kind: 'Decline', id: 'x-1' }))).toContain('Close Review declined');
  });

  it('should show the Close Review state beside the reflections due on a closed card with a Position Change Reflection due', async () => {
    const base = { ...owedTrade(CLOSED_CARD), progress: reflectionsOwedProgress(1, 1) };
    const pcrDue = { ...otherReflection, classification: 'Due' as const };
    const answered = (closeReviewOutcome: NonNullable<typeof closedSummary.closeReviewOutcome>): OwedReflectionsCard => ({ ...CLOSED_CARD, summary: { ...closedSummary, closeReviewOutcome } });
    expect(await headerOf([{ ...base, owed: [pcrDue, closeReviewDebt('DueInNextReview')] }])).toContain('1 reflection due · Close Review · next Review');
    expect(await headerOf([{ ...base, owed: [pcrDue] }], answered({ kind: 'Entry', id: 'e-1' }))).toContain('1 reflection due · Close Review saved');
    expect(await headerOf([{ ...base, owed: [pcrDue] }], answered({ kind: 'Decline', id: 'x-1' }))).toContain('1 reflection due · Close Review declined');
  });

  it('should keep Close Review due when the Close Review itself is due beside a reflection due', async () => {
    const base = { ...owedTrade(CLOSED_CARD), progress: reflectionsOwedProgress(2, 0) };
    const pcrDue = { ...otherReflection, classification: 'Due' as const };
    const text = await headerOf([{ ...base, owed: [pcrDue, closeReviewDebt('Due')] }]);
    expect(text).toContain('Close Review due');
    expect(text).not.toContain('reflection');
  });
});

describe('the closed card offers the Close Review (T95.58, W151)', () => {
  const closeReview = (classification: OwedReflection['classification']): OwedReflection => ({ ...reflection('d-cr', classification, '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review' });
  const cardWith = (...reflections: OwedReflection[]): OwedReflectionsCard => ({ ...CLOSED_CARD, reflections });
  async function openCard(card: OwedReflectionsCard) {
    const facade = reviewFacade(ready());
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    renderReview(facade);
    return screen.findByRole('region', { name: 'ABC review' });
  }

  it('should offer Write the Close Review when it is due, and say when it is not yet due', async () => {
    const user = userEvent.setup();
    const due = await openCard(cardWith(closeReview('Due')));
    expect(within(due).queryByText('Not due until the next Review.')).toBeNull();
    expect(within(due).queryByRole('button', { name: /^Reflect on/ })).toBeNull();
    await user.click(within(due).getByRole('button', { name: 'Write the Close Review' }));
    expect(within(due).getByRole('form', { name: 'Reflection' })).toBeTruthy();
    cleanup();

    const later = await openCard(cardWith(closeReview('DueInNextReview')));
    expect(within(later).getByText('Not due until the next Review.')).toBeTruthy();
    expect(within(later).getByRole('button', { name: 'Write the Close Review' })).toBeTruthy();
  });

  it('should say the Review after next for a Close Review due then', async () => {
    const after = await openCard(cardWith(closeReview('DueInReviewAfterNext')));
    expect(within(after).getByText('Due in the Review after next.')).toBeTruthy();
    expect(within(after).getByRole('button', { name: 'Write the Close Review' })).toBeTruthy();
  });

  it('should say Not due until the next Review only for a Close Review due in the next Review', async () => {
    const after = await openCard(cardWith(closeReview('DueInReviewAfterNext')));
    expect(within(after).queryByText('Not due until the next Review.')).toBeNull();
    cleanup();
    const next = await openCard(cardWith(closeReview('DueInNextReview')));
    expect(within(next).getByText('Not due until the next Review.')).toBeTruthy();
    expect(within(next).queryByText('Due in the Review after next.')).toBeNull();
  });
});

describe('declining the Close Review on the closed card (T95.60, W151, W153)', () => {
  it('should mark the card Close Review declined after declining', async () => {
    const user = userEvent.setup();
    const closeReview = { ...reflection('d-cr', 'Due', '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review', definition: closeReviewDefinition };
    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [closeReview] };
    const owedClose = { ...owedTrade(card), owed: [{ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T18:00:00Z' as never, classification: 'Due' as const }] };
    const facade = reviewFacade(ready({ owed: [owedClose] }));
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    const post = { kind: 'Ready', cards: [], progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: ready().completion, nextStep: { kind: 'Done' }, binding, day: ready().day } as const;
    vi.mocked(facade.DailyReview.save).mockResolvedValue({ kind: 'DebtResolved', decline: { id: 'decl-1', authoredTime: '2026-10-13T21:05:00Z' } as never, debt: { debtId: 'd-cr', status: 'Settled', revision: 'd-cr-rev-2' } as never, review: post });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    expect(screen.getByRole('button', { name: /^Review ABC/ }).textContent).toContain('Close Review due');

    await user.click(within(closed).getByRole('button', { name: 'Decline…' }));
    await user.click(within(closed).getByRole('button', { name: 'Decline the Close Review' }));

    await within(closed).findByText('Declined to reflect.');
    const header = screen.getByRole('button', { name: /^Review ABC/ }).textContent;
    expect(header).toContain('Close Review declined');
    expect(header).not.toContain('Close Review due');
  });
});

describe('the closed card keeps a Position Change Reflection answerable (T95.58, A90)', () => {
  it('should keep an owed Position Change Reflection answerable on a closed card beside its Close Review', async () => {
    const user = userEvent.setup();
    const pcr = { ...reflection('d-pcr', 'DueInNextReview', '2026-10-12T18:00:00Z'), entryTypeKey: 'entry-type.position-change-reflection' };
    const close = { ...reflection('d-cr', 'DueInNextReview', '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review' };
    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [close, pcr] };
    const facade = reviewFacade(ready());
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    const post = { kind: 'Ready', cards: [], progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: ready().completion, nextStep: { kind: 'Done' }, binding, day: ready().day } as const;
    vi.mocked(facade.DailyReview.save).mockResolvedValue({ kind: 'DebtResolved', decline: { id: 'decl-1', reason: 'Not now.', authoredTime: '2026-10-13T21:05:00Z' } as never, debt: { debtId: 'd-pcr', status: 'Settled', revision: 'd-pcr-rev-2' } as never, review: post });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });

    await user.click(within(closed).getByRole('button', { name: /^Reflect on/ }));
    // The Close Review's own Decline link stands beside the reflection's form, so the form's is the one scoped.
    await user.click(within(within(closed).getByRole('form', { name: 'Reflection' })).getByRole('button', { name: 'Decline…' }));
    await user.type(within(closed).getByLabelText('Why? (optional)'), 'Not now.');
    await user.click(within(closed).getByRole('button', { name: 'Decline the reflection' }));

    expect(facade.DailyReview.save).toHaveBeenCalledWith({ kind: 'ResolveReviewDebt', reviewDate: DATE, binding: pcr.saveBinding, resolution: { kind: 'Decline', reason: 'Not now.' } });
    expect(await within(closed).findByText('Declined to reflect. Reason: Not now.')).toBeTruthy();
    expect(within(closed).getByRole('button', { name: 'Write the Close Review' })).toBeTruthy();
  });
});

describe('the owed card header (T95.40, W151)', () => {
  it('should label a Trade whose Close Review is owed from the next Review as Close Review · next Review', async () => {
    const closeReviewOwed = { ...owedTrade(OPEN_CARD), owed: [{ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-13T21:30:00Z' as never, classification: 'DueInNextReview' as const }] };
    renderReview(reviewFacade(ready({ owed: [closeReviewOwed] })));
    const header = await screen.findByRole('button', { name: /^Review DEF/ });
    expect(header.textContent).toContain('Close Review · next Review');
    expect(header.textContent).not.toContain('not yet due');
  });

  it('should keep the count of reflections not yet due on a card that owes no Close Review', async () => {
    renderReview(reviewFacade(ready()));
    const header = await screen.findByRole('button', { name: /^Review DEF/ });
    expect(header.textContent).toContain('1 not yet due');
    expect(header.textContent).not.toContain('Close Review');
  });
});

describe('owed-reflection group heading (T95.40-D1, W103)', () => {
  it('should head the owed group Trades with owed reflections', async () => {
    renderReview(reviewFacade(ready()));
    expect(await screen.findByRole('heading', { name: 'Trades with owed reflections', level: 2 })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Trades with owed reflections' })).toBeTruthy();
  });

  it('should list an open Trade owing only a Position Change Reflection under that heading with no Close Review label on its card', async () => {
    renderReview(reviewFacade(ready()));
    const group = await screen.findByRole('list', { name: 'Trades with owed reflections' });
    const header = within(group).getByRole('button', { name: /^Review DEF/ });
    expect(header.textContent).not.toContain('Close Review');
  });
});

describe('owed-reflection group (P19, P20)', () => {
  it('should show Trades with owed reflections after the walk, each card with its lifecycle summary and its Reflections section and no Action form', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(ready());
    renderReview(facade);

    // The group follows the walk, under its own heading.
    const heading = await screen.findByRole('heading', { name: GROUP });
    const walk = screen.getByRole('list', { name: 'Positions' });
    expect(walk.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const group = screen.getByRole('list', { name: GROUP });
    const headers = within(group).getAllByRole('button', { name: /^Review / });
    expect(headers.map((h) => h.textContent)).toEqual([expect.stringContaining('ABC'), expect.stringContaining('DEF')]);

    // The first card with a reflection due opens on load, as a walked card does.
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    expect(facade.DailyReview.getTrade).toHaveBeenCalledWith({ reviewDate: DATE, tradeId: 't-x', binding });
    const ended = within(closed).getByRole('region', { name: 'How it ended' });
    expect(ended.textContent).toContain('How it ended: sold all 100 shares, Mon Oct 12. Target Reached.');
    expect(within(ended).getByText('+$248.00 · +1.50R')).toBeTruthy();
    expect(within(closed).getByRole('region', { name: 'Reflections' })).toBeTruthy();
    expect(within(closed).getByRole('button', { name: /^Reflect on/ })).toBeTruthy();
    // No Action panel or form, and no Marks panel.
    expect(within(closed).queryByRole('form', { name: 'Action' })).toBeNull();
    expect(within(closed).queryByRole('button', { name: /^Action\b/ })).toBeNull();
    expect(within(closed).queryByRole('button', { name: /^Marks\b/ })).toBeNull();

    // The other card: an Open Trade's summary is its Position and entry status.
    await user.click(headers[1]!);
    const open = await screen.findByRole('region', { name: 'DEF review' });
    expect(screen.queryByRole('region', { name: 'ABC review' })).toBeNull();
    const position = within(open).getByRole('region', { name: 'Result' });
    expect(within(position).getByText('Open')).toBeTruthy();
    expect(within(position).getByText('Long 40 shares @ $21.05')).toBeTruthy();
    expect(within(open).getByText(/Due in the next Review/)).toBeTruthy();
    expect(within(open).queryByRole('form', { name: 'Action' })).toBeNull();
  });

  it('should open DebtForm for a not-yet-due reflection and, after Save, render it resolved from the result, leaving completion unchanged', async () => {
    const user = userEvent.setup();
    const incomplete = ready().completion;
    const facade = reviewFacade(ready());
    const post = { kind: 'Ready', cards: [], progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: incomplete, nextStep: { kind: 'Done' }, binding, day: ready().day } as const;
    vi.mocked(facade.DailyReview.save).mockResolvedValue({ kind: 'DebtResolved', decline: { id: 'decl-1', reason: 'Not now.', authoredTime: '2026-10-13T21:05:00Z' } as never, debt: { debtId: 'd-entry', status: 'Settled', revision: 'd-entry-rev-2' } as never, review: post });
    renderReview(facade);
    const status = await screen.findByRole('region', { name: 'The day' });
    expect(within(status).getByText('Incomplete')).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: /^Review DEF/ }));
    const card = await screen.findByRole('region', { name: 'DEF review' });

    // The reflection is not due yet, and can still be answered now.
    await user.click(within(card).getByRole('button', { name: /^Reflect on/ }));
    expect(within(card).getByRole('form', { name: 'Reflection' })).toBeTruthy();
    await user.click(within(card).getByRole('button', { name: 'Decline…' }));
    await user.type(within(card).getByLabelText('Why? (optional)'), 'Not now.');
    await user.click(within(card).getByRole('button', { name: 'Decline the reflection' }));

    expect(facade.DailyReview.save).toHaveBeenCalledWith({ kind: 'ResolveReviewDebt', reviewDate: DATE, binding: OPEN_CARD.reflections[0]!.saveBinding, resolution: { kind: 'Decline', reason: 'Not now.' } });
    expect(await within(card).findByText('Declined to reflect. Reason: Not now.')).toBeTruthy();
    // Completion is the Review's, and the result left it as it was: still Incomplete, with the same owed Trade listed.
    expect(within(status).getByText('Incomplete')).toBeTruthy();
    expect(within(within(status).getByRole('list', { name: 'Trade lines' })).getByRole('link', { name: 'ABC' })).toBeTruthy();
  });

  it('should open the owed card, from the save result, when an Action save names an owed Trade as the next step', async () => {
    const user = userEvent.setup();
    // The walked Trade still owes its Action; the saved Action leaves the owed group next (T6.13).
    const overview = ready({ families: [{ family: 'Marks', earlierMarks: [], today: [], earlier: [] }, { family: 'Trades', trades: [{ ...walkedTrade('t-w', 'XYZ'), progress: cardProgress() }] }] });
    const facade = reviewFacade(overview);
    const incomplete = ready().completion;
    vi.mocked(facade.DailyReview.save).mockResolvedValue({
      kind: 'Saved',
      action: {} as never,
      review: { kind: 'Ready', cards: [{ tradeId: 't-w', progress: cardProgress(0, 0, { owed: false }) }], progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: incomplete, nextStep: { kind: 'OwedTrade', card: CLOSED_CARD }, binding },
    });
    renderReview(facade);
    const walked = await screen.findByRole('region', { name: 'XYZ review' });
    vi.mocked(facade.DailyReview.getTrade).mockClear();

    await user.click(within(walked).getByRole('button', { name: /^Save( Hold| Exit| Roll| Adjust)?$/ }));

    // The owed card opens from the step's card, with no further read, and takes focus; the saved card closes.
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    expect(within(closed).getByRole('region', { name: 'Reflections' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'XYZ review' })).toBeNull();
    expect(facade.DailyReview.getTrade).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Review ABC/ })));
  });

  it('should name an owed Trade by its Underlying in its day line, and open its card from the link, and on load for its trade address', async () => {
    const user = userEvent.setup();
    renderReview(reviewFacade(ready()), '/review?trade=t-n');

    // The address names the other owed Trade, so it opens in place of the first one due.
    expect(await screen.findByRole('region', { name: 'DEF review' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'ABC review' })).toBeNull();
    const lines = within(screen.getByRole('region', { name: 'The day' })).getByRole('list', { name: 'Trade lines' });
    const link = within(lines).getByRole('link', { name: 'ABC' });
    expect(link.closest('li')!.textContent).toBe('ABC Closed To do: Reflection');
    expect(link.getAttribute('href')).toBe('/review?trade=t-x&panel=Reflections');

    await user.click(link);

    expect(await screen.findByRole('region', { name: 'ABC review' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'DEF review' })).toBeNull();
  });

  it('should name each owed reflection by its Entry Type, Close Review and Position Change Reflection for the same Position Change, and title the opened form with it', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(ready());
    const time = '2026-10-13T20:30:00Z';
    const both: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [reflection('d-pcr', 'Due', time), reflection('d-close', 'Due', time, 'Close Review')], progress: reflectionsOwedProgress(2, 0) };
    vi.mocked(facade.DailyReview.getTrade).mockImplementation(({ reviewDate }) => Promise.resolve({ kind: 'ReflectionsOwed', reviewDate, cutoff: CUTOFF, card: both }));
    renderReview(facade);
    const panel = await screen.findByRole('region', { name: 'Reflections' });
    const titles = within(panel).getAllByRole('heading', { level: 6 }).map((h) => h.textContent);
    expect(titles).toEqual(['Position Change Reflection', 'Close Review']);

    const close = within(panel).getAllByRole('listitem').find((li) => within(li).queryByRole('heading', { name: 'Close Review' }))!;
    await user.click(within(close).getByRole('button', { name: /^Reflect on/ }));
    const form = await within(close).findByRole('form', { name: 'Reflection' });
    expect(within(close).getByRole('heading', { name: 'Close Review' }).compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should name an option Execution in a Review reflection by the role action, count and label, Buy to open 1 XYZ Nov 20 $55 Call @ $2.10, with no fee', async () => {
    const facade = reviewFacade(ready());
    const option: OwedReflection = {
      ...reflection('d-opt', 'Due', '2026-10-12T14:00:00Z'),
      executions: OC_PC1.executions,
      executionEffects: { [OC_PC1.executions[0]!.factId]: 'Opens' },
    };
    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [option] };
    vi.mocked(facade.DailyReview.getTrade).mockImplementation(({ reviewDate }) => Promise.resolve({ kind: 'ReflectionsOwed', reviewDate, cutoff: CUTOFF, card }));
    renderReview(facade);
    const panel = await screen.findByRole('region', { name: 'Reflections' });
    expect(within(panel).getAllByRole('listitem').map((li) => li.textContent)).toContain('Buy to open 1 XYZ Nov 20 $55 Call @ $2.10');
  });

  it('should show the same Trades with owed reflections group inside the Empty view', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(empty());
    renderReview(facade);

    // The Empty message stays, and the group follows it; there is no walk and no status.
    expect(await screen.findByText("No Trades were open at this session's close")).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Positions' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'The day' })).toBeNull();
    const group = screen.getByRole('list', { name: GROUP });
    const headers = within(group).getAllByRole('button', { name: /^Review / });
    expect(headers.map((h) => h.textContent)).toEqual([expect.stringContaining('ABC'), expect.stringContaining('DEF')]);

    // The card with a reflection due opens on load, and the other one is one press away.
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    expect(within(closed).getByRole('region', { name: 'Reflections' })).toBeTruthy();
    expect(facade.DailyReview.getTrade).toHaveBeenCalledWith({ reviewDate: DATE, tradeId: 't-x', binding });
    await user.click(headers[1]!);
    const open = await screen.findByRole('region', { name: 'DEF review' });
    expect(within(open).getByRole('region', { name: 'Reflections' })).toBeTruthy();
    expect(within(open).queryByRole('form', { name: 'Action' })).toBeNull();
  });
});

describe('Save Marks from the Marks step while an owed card is open (T9R2.13-B2)', () => {
  it('should save Marks from the Marks step while an owed card is open and refresh the Review', async () => {
    const row = { instrumentKey: 'XYZ', instrument: symbol, tradingDate: DATE, trades: ['t-w'], resolution: { kind: 'Missing' }, resolutionRevision: 'None', task: 'Manual' } as const;
    const overview = ready();
    const withRow = { ...overview, families: [{ family: 'Marks' as const, earlierMarks: [], today: [row], earlier: [] }, overview.families[1]!] };
    const facade = reviewFacade(withRow);
    // The Review under the Marks reads only for a walked Trade; an owed Trade's read is not a Ready one (ChangedDuringAssembly).
    vi.mocked(facade.DailyReview.save).mockImplementation((request) => {
      const marks = [{ key: { instrumentKey: 'XYZ', tradingDate: DATE }, resolution: { kind: 'Available', mark: { revisionId: 'r9', revisionNumber: 1, price: '12', source: 'Manual', observedAt: CUTOFF, savedAt: CUTOFF } }, resolutionRevision: 1, classification: 'InitialManual' }] as const;
      if (request.kind !== 'SaveReviewMarks') throw new Error('unexpected save');
      const walked = withRow.families[1]!.family === 'Trades' ? withRow.families[1]!.trades : [];
      // The saved Review carries the card of the first walked Trade (A303).
      const trade = walked[0];
      if (!trade) return Promise.resolve({ kind: 'MarksSaved', marks, review: { kind: 'ChangedDuringAssembly' } });
      return Promise.resolve({ kind: 'MarksSaved', marks, review: { kind: 'Ready', progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: { kind: 'Complete' }, binding, trades: walked, trade: walkedReview(trade), nextStep: { kind: 'Done' } } } as never);
    });
    const user = userEvent.setup();
    renderReview(facade);
    await screen.findByRole('region', { name: 'ABC review' });

    // A draft typed in the walked card stays when another card opens; here the owed card is the open one.
    await user.click(within(screen.getByRole('list', { name: 'Positions' })).getByRole('button', { name: /^Review XYZ/ }));
    await user.type(await screen.findByRole('textbox', { name: 'XYZ Mark, Tue Oct 13' }), '12');
    await user.click(within(screen.getByRole('list', { name: GROUP })).getAllByRole('button', { name: /^Review / })[0]!);
    await screen.findByRole('region', { name: 'ABC review' });
    await user.click(within(screen.getByRole('region', { name: /^Marks for / })).getByRole('button', { name: 'Save Marks (1)' }));

    expect(facade.DailyReview.save).toHaveBeenCalledWith(expect.objectContaining({ kind: 'SaveReviewMarks' }));
    // The Review the save returned is the screen's: its completion replaces the held one, and the owed card stays open.
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'The day' })).getByText('Complete')).toBeTruthy());
    expect(screen.getByRole('region', { name: 'ABC review' })).toBeTruthy();
  });
});

describe('Exit Action records intent only (decision 72)', () => {
  it('should show a saved Exit Action with its Intent in the Action panel of the card, with no Record the exit, no exit form and no Refresh Review for an exit', async () => {
    const user = userEvent.setup();
    const walked = walkedTrade('t-w', 'XYZ');
    const intent = 'Sell into strength';
    const savedExit = {
      id: 'e1',
      entryType: 'Daily Trade Review',
      entryTypeKey: 'entry-type.daily-trade-review',
      source: 'Daily Review',
      anchor: { kind: 'Trade', tradeId: 't-w' },
      momentTime: CUTOFF,
      authoredTime: '2026-10-13T21:00:00Z',
      responses: [
        { prompt: 'Action', answer: { kind: 'Option', label: 'Exit' } },
        { prompt: DAILY_TRADE_REVIEW_PROMPTS.intent, answer: { kind: 'Text', text: intent } },
      ],
      entryRevision: 1,
      action: 'Exit',
      definitionId: 'def1',
    } as never;
    // The Trade still holds its 100 shares: the Review offers no way to exit them (decision 72).
    const trade = walkedReview(walked, { form: { kind: 'Saved', action: savedExit } });
    const facade = reviewFacade(ready({ owed: [], completion: { kind: 'Complete' }, families: [{ family: 'Marks', earlierMarks: [], today: [], earlier: [] }, { family: 'Trades', trades: [walked] }] }));
    vi.mocked(facade.DailyReview.getTrade).mockImplementation(({ reviewDate }) => Promise.resolve({ kind: 'Ready', reviewDate, cutoff: CUTOFF, trade }));
    renderReview(facade);
    await user.click(await screen.findByRole('button', { name: /^Review XYZ/ }));
    const card = await screen.findByRole('region', { name: 'XYZ review' });
    const header = within(card).getByRole('button', { name: /^Action\b/ });
    if (header.getAttribute('aria-expanded') !== 'true') await user.click(header);

    // The Action panel shows the saved Exit and its Intent, and nothing that records the exit.
    expect(within(card).getByText(`Tue Oct 13: Exit · “${intent}”`)).toBeTruthy();
    expect(within(card).queryByRole('button', { name: 'Record the exit' })).toBeNull();
    expect(within(card).queryByRole('heading', { name: 'Record exit' })).toBeNull();
    expect(within(card).queryByRole('group', { name: 'Execution 1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refresh Review' })).toBeNull();
    expect(facade.TradeViewsAndReporting.getTradeDetail).not.toHaveBeenCalled();
    expect(facade.TradeWorkflows.recordPositionChange).not.toHaveBeenCalled();
  });
});

describe('owed card links (T6.20-B1)', () => {
  // Item 3: the owed Trade's day line names the open owed card's Reflections panel, which the trader has collapsed.
  it('should reopen the Reflections panel the trader collapsed when a day line links to the open owed card', async () => {
    const user = userEvent.setup();
    renderReview(reviewFacade(ready()));
    const card = await screen.findByRole('region', { name: 'ABC review' });
    const panel = within(card).getByRole('button', { name: /^Reflections/ });
    await user.click(panel);
    expect(panel.getAttribute('aria-expanded')).toBe('false');

    const lines = within(screen.getByRole('region', { name: 'The day' })).getByRole('list', { name: 'Trade lines' });
    await user.click(within(lines).getByRole('link', { name: 'ABC' }));

    expect(panel.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(panel);
    expect(within(card).getByRole('button', { name: /^Reflect on/ })).toBeTruthy();
  });
});

describe('the Replay opened from a closed Trade card (T95.65-D1, decision 140)', () => {
  it('should show What you did that day and the Action row in the Replay opened from the closed card', async () => {
    const user = userEvent.setup();
    const dates = ['2026-10-09', '2026-10-12'];
    const replay: ReplayView = { ...view(dates.map((date) => ({ ...session({ date, pnl: 100, held: 4 }), ...(date === dates[0] && { action: { action: 'Hold', intent: 'Wait for the bounce.' } }) }))), keyMoments: [{ date: dates[0]!, kinds: ['Entry'] }, { date: dates[1]!, kinds: ['Sale'] }] as unknown as ReplayView['keyMoments'] };
    const closeReview: OwedReflection = { ...reflection('d-cr', 'Due', '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review', definition: closeReviewDefinition, saveBinding: { debtId: 'd-cr', debtRevision: 'd-cr-rev-1', definitionRevision: 'def-cr-1' } };
    const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [closeReview], replay };
    const trade: OwedReflectionsTrade = { ...owedTrade(card), owed: [{ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T18:00:00Z', classification: 'Due' }] };
    const facade = reviewFacade(ready({ owed: [trade] }));
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });

    await user.click(within(closed).getByRole('button', { name: 'Write the Close Review' }));

    // Catches a Replay that draws no Action: the closed card's replay carries each session's saved Action.
    const dialog = await screen.findByRole('dialog', { name: 'Replay, ABC' });
    expect(within(dialog).getByRole('region', { name: 'What you did that day' }).textContent).toContain('Wait for the bounce.');
    expect(within(dialog).getByRole('list', { name: 'Action by session' })).toBeTruthy();
  });
});

describe('the Close Review walk from the closed card (T95.59, W152)', () => {
  const dates = ['2026-10-09', '2026-10-12'];
  const replay: ReplayView = { ...view(dates.map((date) => session({ date, pnl: 100, held: 4 }))), keyMoments: [{ date: dates[0]!, kinds: ['Entry'] }, { date: dates[1]!, kinds: ['Sale'] }] as unknown as ReplayView['keyMoments'] };
  const closeReview: OwedReflection = { ...reflection('d-cr', 'Due', '2026-10-12T18:00:00Z', 'Close Review'), entryTypeKey: 'entry-type.close-review', definition: closeReviewDefinition, saveBinding: { debtId: 'd-cr', debtRevision: 'd-cr-rev-1', definitionRevision: 'def-cr-1' } };
  const card: OwedReflectionsCard = { ...CLOSED_CARD, reflections: [closeReview], replay };
  const trade: OwedReflectionsTrade = { ...owedTrade(card), owed: [{ debtId: 'd-cr', entryTypeKey: 'entry-type.close-review', dueAnchor: '2026-10-12T18:00:00Z', classification: 'Due' }] };

  const post = { kind: 'Ready', cards: [], progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: ready().completion, nextStep: { kind: 'Done' }, binding, day: ready().day } as const;
  const resolvedDebt = { debtId: 'd-cr', status: 'Settled', revision: 'd-cr-rev-2' } as never;

  it('should leave focus on the card header after Save the Close Review, with the walk gone', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(ready({ owed: [trade] }));
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    vi.mocked(facade.DailyReview.save).mockResolvedValue({ kind: 'DebtResolved', entry: { id: 'e-cr', responses: [] } as never, debt: resolvedDebt, review: post });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    await user.click(within(closed).getByRole('button', { name: 'Write the Close Review' }));
    const dialog = screen.getByRole('dialog', { name: 'Replay, ABC' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Key moments' }), '2. Sale · Mon Oct 12');
    const form = within(dialog).getByRole('form', { name: 'Close Review' });
    await user.click(within(form).getByLabelText('Yes, as planned'));
    await user.type(within(form).getByLabelText('What is the key lesson?'), 'Sell into strength.');
    await user.click(within(form).getByRole('button', { name: 'Save the Close Review' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Review ABC/ }));
  });

  it('should leave focus on the card header after Decline the Close Review', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(ready({ owed: [trade] }));
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    vi.mocked(facade.DailyReview.save).mockResolvedValue({ kind: 'DebtResolved', decline: { id: 'decl-1', authoredTime: '2026-10-13T21:05:00Z' } as never, debt: resolvedDebt, review: post });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    await user.click(within(closed).getByRole('button', { name: 'Decline…' }));
    await user.click(within(closed).getByRole('button', { name: 'Decline the Close Review' }));
    await within(closed).findByText('Declined to reflect.');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Review ABC/ }));
  });

  it('should close the walk on Escape or Close and return focus to the button that opened it', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(ready({ owed: [trade] }));
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });
    const write = () => within(closed).getByRole('button', { name: 'Write the Close Review' });

    await user.click(write());
    await screen.findByRole('dialog', { name: 'Replay, ABC' });
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(write());

    await user.click(write());
    await user.click(within(await screen.findByRole('dialog', { name: 'Replay, ABC' })).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(write());
  });

  it('should resolve the Debt through ResolveReviewDebt on Save the Close Review and mark the card Close Review saved', async () => {
    const user = userEvent.setup();
    const facade = reviewFacade(ready({ owed: [trade] }));
    vi.mocked(facade.DailyReview.getTrade).mockResolvedValue({ kind: 'ReflectionsOwed', reviewDate: DATE, cutoff: CUTOFF, card });
    const post = { kind: 'Ready', cards: [], progress: { tradesWithAction: 1, tradesEligible: 1 }, completion: ready().completion, nextStep: { kind: 'Done' }, binding, day: ready().day } as const;
    const entry = { id: 'e-cr', responses: [{ promptId: 'prompt.close-review.take-again', value: { kind: 'Option', optionId: 'option.close-review.take-again.yes-as-planned' } }, { promptId: 'prompt.close-review.key-lesson', value: { kind: 'Text', text: 'Sell into strength.' } }] };
    vi.mocked(facade.DailyReview.save).mockResolvedValue({ kind: 'DebtResolved', entry: entry as never, debt: { debtId: 'd-cr', status: 'Settled', revision: 'd-cr-rev-2' } as never, review: post });
    renderReview(facade);
    const closed = await screen.findByRole('region', { name: 'ABC review' });

    await user.click(within(closed).getByRole('button', { name: 'Write the Close Review' }));
    // The walk opens over the page: the Replay with the questions, not the Debt form in the card.
    expect(within(closed).queryByRole('form', { name: 'Reflection' })).toBeNull();
    const dialog = screen.getByRole('dialog', { name: 'Replay, ABC' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Key moments' }), '2. Sale · Mon Oct 12');
    const form = within(dialog).getByRole('form', { name: 'Close Review' });
    await user.click(within(form).getByLabelText('Yes, as planned'));
    await user.type(within(form).getByLabelText('What is the key lesson?'), 'Sell into strength.');
    await user.click(within(form).getByRole('button', { name: 'Save the Close Review' }));

    expect(facade.DailyReview.save).toHaveBeenCalledWith({
      kind: 'ResolveReviewDebt',
      reviewDate: DATE,
      binding: closeReview.saveBinding,
      resolution: { kind: 'Answer', answers: { 'prompt.close-review.take-again': { kind: 'Option', optionId: 'option.close-review.take-again.yes-as-planned' }, 'prompt.close-review.key-lesson': { kind: 'Text', text: 'Sell into strength.' } } },
    });
    expect(await screen.findByRole('button', { name: /^Review ABC.*Close Review saved/ })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(closed).getByText('Sell into strength.')).toBeTruthy();
  });
});
