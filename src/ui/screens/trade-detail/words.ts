import type { NarrativeAnswer, OpenTradeDetail, TradeDetailView } from '../../../app/types.ts';
import { instrumentKey, type Instrument } from '../../../domain/instrument/index.ts';
import { Rational } from '../../../domain/values/index.ts';
import { localTime, money, quantity, rMultiple } from '../../format.ts';
import { holdingText } from '../option-words.ts';

// Why an incoherent Trade offers no Record entry; the entry route shows the same words.
export const INCOHERENT_ENTRY_NOTE = 'New entries cannot be recorded for this Trade until its records agree.';

// The query parameter that opens the entry form as an exit: `/trades/:tradeId/record-entry?action=Sell`.
// Defined here, which the form already imports from, so the two screens do not import each other.
export const EXIT_ACTION = 'Sell';

export function answerText(answer: NarrativeAnswer): string {
  if (answer.kind === 'Text') return answer.text;
  if (answer.kind === 'Scale') return String(answer.value);
  if (answer.kind === 'Option') return answer.label;
  return 'Not answered';
}

// A Planned Leg as the view carries it (design record 3.6): the Plan's intent, with its fulfillment once the facts replay.
export type PlannedLeg = TradeDetailView['holdings']['plannedLegs'][number];

// The Trade's Planned Leg: the view's answer, whose first Planned Leg is the one every Trade of this release has.
export const plannedLegOf = (view: Pick<TradeDetailView, 'holdings'>): PlannedLeg | undefined => view.holdings.plannedLegs[0];

// The Instruments the view's answer watches: none for a Planned Trade or one whose facts cannot be replayed.
export type Watched = readonly { readonly instrument: Instrument; readonly standing: string }[];
export const watchedOf = (view: Pick<TradeDetailView, 'holdings'>): Watched => ('watched' in view.holdings ? view.holdings.watched : []);

// An Instrument watched only as an option's Underlying: its price takes the Underlying's format (convention C3); a held Instrument's takes the ordinary one.
export const underlyingOnly = (watched: Watched, instrument: Instrument): boolean => watched.some((w) => w.standing === 'UnderlyingOnly' && instrumentKey(w.instrument) === instrumentKey(instrument));

// The Instrument the Trade holds, never an Underlying only, from the view's answer: it names a Mark that is missing or acknowledged even when
// the evaluation requires no Instrument (a provisional valuation of a contract past its expiration).
export const heldInstrumentOf = (view: Pick<TradeDetailView, 'holdings'>): Instrument | undefined => watchedOf(view).find((w) => w.standing !== 'UnderlyingOnly')?.instrument;

// The evaluation's entry for one Instrument: the price it used and its source (design 4.2).
export const entryOf = (evaluation: Pick<OpenTradeDetail['current']['evaluation'], 'instruments'>, instrument: Instrument): OpenTradeDetail['current']['evaluation']['instruments'][number] | undefined =>
  evaluation.instruments.find((i) => instrumentKey(i.instrument) === instrumentKey(instrument));

// The evaluation's entry for the Instrument the Trade holds: where its older Mark is read from.
export const heldEntryOf = (evaluation: Pick<OpenTradeDetail['current']['evaluation'], 'instruments'>): OpenTradeDetail['current']['evaluation']['instruments'][number] | undefined =>
  evaluation.instruments.find((i) => i.standing !== 'UnderlyingOnly');

// "Marks" when the Trade is watched in more than one Instrument (an option and its Underlying), "Mark" for one.
export const marksWord = (watched: Watched): 'Marks' | 'Mark' => (watched.length > 1 ? 'Marks' : 'Mark');

// A Planned Leg's quantity as the Plan stores it: a short option's is negative (A100), as the held quantity beside it is.
export const storedQuantity = (leg: Pick<PlannedLeg, 'side' | 'instrument' | 'plannedQuantity'>): string =>
  quantity(leg.instrument.kind === 'Option' && leg.side === 'Short' ? Rational.of(0n).sub(leg.plannedQuantity) : leg.plannedQuantity);

// A Planned Leg in words: an option leg by contracts and contract (C2), a stock leg by shares.
export const legText = (leg: Pick<PlannedLeg, 'side' | 'instrument' | 'plannedQuantity'>, timeZone: string): string =>
  leg.instrument.kind === 'Option' ? holdingText(leg.side, quantity(leg.plannedQuantity), leg.instrument, timeZone) : `${leg.side} ${quantity(leg.plannedQuantity)} shares of ${leg.instrument.symbol}`;

export const abs = (value: Rational): Rational => (value.compare(Rational.of(0n)) < 0 ? Rational.of(0n).sub(value) : value);

// An open position: an option by its direction, contracts and contract (23.4), a stock by shares.
export const positionText = (p: OpenTradeDetail['positions'][number], timeZone: string): string =>
  p.instrument.kind === 'Option'
    ? holdingText(p.quantity.compare(Rational.of(0n)) < 0 ? 'Short' : 'Long', quantity(abs(p.quantity)), p.instrument, timeZone)
    : `${quantity(p.quantity)} shares of ${p.instrument.symbol}`;

export const measureText = (measure: { readonly dollars: Rational; readonly planR: Rational }) => `${money(measure.dollars)} · ${rMultiple(measure.planR)}`;

// A Position Change's Economic Time in the Workspace zone, which is how the Detail names it.
export function changeTime(view: OpenTradeDetail, positionChangeId: string, timeZone: string): string {
  return localTime(view.positionChanges.find((c) => c.factId === positionChangeId)?.economicTime ?? '', timeZone);
}

export type Evaluation = OpenTradeDetail['current']['evaluation'];
