import { createElement } from 'react';
import type { ClosedTradeDetail, OpenTradeDetail, PlannedTradeDetail, TradeDetailView } from '../../../app/types.ts';
import { Rational } from '../../../domain/values/index.ts';
import { calculation, closedViaSale, FACTS_INCOHERENT_FIGURE, settlementDueFigure, signed } from '../../figures.ts';
import { money, quantity, rMultiple, shortDate } from '../../format.ts';
import { closedViaOption, timingWords } from '../../screens/option-disposition.ts';
import { contractCount } from '../../screens/option-words.ts';
import { abs, marksWord, plannedLegOf, watchedOf } from '../../screens/trade-detail/words.ts';
import { PnlCardView } from './pnl-card.tsx';
import type { PnlCardProps, Tone } from './pnl.types.ts';

// The slice of the replay this card reads: the Trade's Change on Marks alone, from Valuation (Q19), against the session just before. It is
// declared here because a UI file may not import the coordinator's type; `TradeReplayView` is assignable to it.
export interface PnlReplay {
  readonly change?: { readonly trade?: { readonly since: string; readonly dollars: Rational } };
}

const ZERO = Rational.of(0n);
// The figure where there is none yet.
const NO_FIGURE = '—';

// A gain or a loss; a zero has neither.
const toneProps = <K extends string>(key: K, value: Rational): { readonly [P in K]?: Tone } => {
  const sign = value.compare(ZERO);
  if (sign === 0) return {};
  return { [key]: sign > 0 ? 'gain' : 'loss' } as { readonly [P in K]?: Tone };
};

// "1 of 2 contracts open", "100 of 100 shares open" (A221): what is held against what the Plan sets out to hold.
function openLineOf(view: PlannedTradeDetail | OpenTradeDetail): string {
  const leg = plannedLegOf(view);
  const held = 'heldQuantity' in view ? view.heldQuantity : ZERO;
  if (leg?.instrument.kind === 'Option') return `${quantity(abs(held))} of ${contractCount(quantity(leg.plannedQuantity))} open`;
  return `${quantity(held)} of ${leg ? quantity(leg.plannedQuantity) : ''} shares open`;
}

// W22: with no figure today, the Position's value at the last session with Marks, from the view's dated line: "+$340.00 at the Tue Nov 10 Marks"
// ("Mark" for a stock Trade). A dated figure that is itself unavailable shows nothing.
function datedLineProps(view: OpenTradeDetail): Pick<PnlCardProps, 'datedLine' | 'datedTone'> {
  const dated = view.current.datedLine;
  const pnl = dated?.evaluation.currentMarkedPnl;
  if (!dated || pnl?.kind !== 'Value') return {};
  const noun = marksWord(watchedOf(view));
  return { datedLine: `${signed(money)(pnl.value)} at the ${shortDate(dated.tradingDate)} ${noun}`, ...toneProps('datedTone', pnl.value) };
}

function openProps(view: OpenTradeDetail, replay: PnlReplay | undefined, timeZone: string | undefined): Omit<PnlCardProps, 'name'> {
  const pnl = view.current.evaluation.currentMarkedPnl;
  // The Detail's own Change while the figure is provisional, else the replay's: chosen by which is present, then read as given.
  const change = (view.current.change ?? replay?.change)?.trade;
  // Before any Marks, Trade Views names the session whose close brings them (revision 90); the card infers nothing.
  const { firstMarksDue } = view.current;
  if (firstMarksDue !== undefined) return { figure: NO_FIGURE, line: `Trade P&L once the ${shortDate(firstMarksDue)} session ends`, openLine: openLineOf(view) };
  // A contract due for settlement has no figure: its reason names the contract, and the line says what the figure waits for.
  const due = view.settlement[0];
  if (due && pnl.kind === 'Unavailable') return { figure: settlementDueFigure(due, timeZone), line: 'Trade P&L once the expiration is recorded' };
  return {
    figure: calculation(pnl, money, timeZone),
    ...(pnl.kind !== 'Value' && datedLineProps(view)),
    ...(pnl.kind === 'Value' && toneProps('tone', pnl.value)),
    ...(pnl.kind === 'Value' && change && { line: `${signed(money)(change.dollars)} since ${shortDate(change.since)}`, ...toneProps('lineTone', change.dollars) }),
    openLine: openLineOf(view),
  };
}

// A Closed Trade's realized P&L and its R, then how it ended in the Result rows' existing labels: no Mark stands behind them (A92).
function closedProps(view: ClosedTradeDetail): Omit<PnlCardProps, 'name'> {
  const leg = plannedLegOf(view);
  const side = leg?.instrument.kind === 'Option' ? leg.side : undefined;
  const rows = [
    { label: 'Terminal Disposition', value: calculation(view.terminalDisposition, side ? (mechanisms) => closedViaOption(side, mechanisms) : closedViaSale) },
    ...(view.optionDispositionTiming ? [{ label: 'Option Disposition Timing', value: calculation(view.optionDispositionTiming, timingWords) }] : []),
    ...(view.closeReason ? [{ label: 'Close Reason', value: view.closeReason.label }] : []),
  ];
  return {
    figure: money(view.realizedToDate),
    ...toneProps('tone', view.realizedToDate),
    line: calculation(view.realizedR, (r) => `${signed(rMultiple)(r)} realized, final`),
    ...(view.realizedR.kind === 'Value' && toneProps('lineTone', view.realizedR.value)),
    result: rows,
  };
}

// The adapter from a Detail to the P&L card's plain props (A216, W3, W4). The change line needs the replay on Marks alone (T8P.22 passes it).
export function pnlProps(view: TradeDetailView, replay?: PnlReplay, timeZone?: string): PnlCardProps {
  return { name: 'Trade P&L', ...figuresOf(view, replay, timeZone) };
}

function figuresOf(view: TradeDetailView, replay: PnlReplay | undefined, timeZone: string | undefined): Omit<PnlCardProps, 'name'> {
  if ('recordedPositionChanges' in view) return { figure: FACTS_INCOHERENT_FIGURE, line: 'Trade P&L' };
  if ('terminalDisposition' in view) return closedProps(view);
  if ('current' in view) return openProps(view, replay, timeZone);
  return { figure: NO_FIGURE, line: 'Trade P&L once the entry is recorded and marked', openLine: openLineOf(view) };
}

// The card the shell renders: the Detail's view in, the card's plain props out.
export function PnlCardFromView({ view, replay, timeZone }: { readonly view: TradeDetailView; readonly timeZone: string; readonly replay?: PnlReplay }) {
  return createElement(PnlCardView, pnlProps(view, replay, timeZone));
}
