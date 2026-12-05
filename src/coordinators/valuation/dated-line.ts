import { instrumentKey, instrumentOf } from '../../domain/instrument/index.ts';
import { derive, evaluate, type ObservationFrame, type TradeAnalysisRecord, type TradeEvaluation } from '../../domain/trade-analysis/index.ts';
import type { MarkFrame } from '../../modules/market-data/index.ts';

// Market Data's frame as Trade Analysis reads it: composition maps one into the other.
export function observationFrame(frame: MarkFrame): ObservationFrame {
  return {
    instrument: instrumentOf(frame.instrumentKey),
    tradingDate: frame.tradingDate,
    closeInstant: frame.closeInstant,
    resolution: frame.resolution,
  };
}

// The Position held at an earlier close, valued with that session's own exact Mark (P13, A54).
export interface DatedLine {
  readonly tradingDate: string;
  readonly evaluation: TradeEvaluation;
}

// The latest close at or before the frame with an exact Mark that values a Position the current
// figures cannot: the Stale context's, or the frame's own when Lots opened after its close (P12).
function datedSourceOf(frame: MarkFrame, evaluation: TradeEvaluation) {
  const price = evaluation.instruments.find((i) => instrumentKey(i.instrument) === frame.instrumentKey)?.price;
  const stale = price?.kind === 'None' ? price.olderMark : undefined;
  if (stale) return { tradingDate: stale.tradingDate, closeInstant: stale.closeInstant, mark: { revisionId: stale.revisionId, revisionNumber: stale.revisionNumber, price: stale.price } };
  if (frame.resolution.kind === 'Available' && evaluation.atEntry) return { tradingDate: frame.tradingDate, closeInstant: frame.closeInstant, mark: frame.resolution.mark };
  return undefined;
}

// The trading date of the close the dated line is valued at, or undefined when the current figures need no such line.
export const datedCloseOf = (frame: MarkFrame, evaluation: TradeEvaluation): string | undefined => datedSourceOf(frame, evaluation)?.tradingDate;

// The Position held at that close, valued with that session's own exact Mark; absent when the
// current figures need no such line, or the Trade had no exposure then (P12, P13, A54).
// An option's contract is the frame and its Underlying's frame at that same dated close supplies the Underlying's Mark (A110).
// When the Underlying has none there, the line stays: its contract-only figures are Values and the rest Unavailable (A110).
export function datedLineOf(analysis: TradeAnalysisRecord, frame: MarkFrame, evaluation: TradeEvaluation, underlyingFrame?: MarkFrame): DatedLine | undefined {
  const source = datedSourceOf(frame, evaluation);
  if (!source) return undefined;
  const instrument = instrumentOf(frame.instrumentKey);
  let underlying: ObservationFrame | undefined;
  if (instrument.kind === 'Option') {
    if (!underlyingFrame || underlyingFrame.tradingDate !== source.tradingDate) throw new Error('an option\'s dated line needs the Underlying\'s frame at the dated close');
    underlying = { ...observationFrame(underlyingFrame), closeInstant: source.closeInstant };
  }
  const atClose = derive({ record: analysis, cutoff: source.closeInstant, valuationDate: source.tradingDate });
  if (atClose.kind !== 'Derived') throw new Error('facts cannot be replayed at the dated close');
  if (!atClose.positions.some((p) => p.openLots.length > 0)) return undefined;
  const datedFrame: ObservationFrame = {
    instrument: instrument.kind === 'Option' ? instrument : { kind: 'Stock', symbol: frame.instrumentKey },
    tradingDate: source.tradingDate,
    closeInstant: source.closeInstant,
    resolution: { kind: 'Available', mark: source.mark },
  };
  return { tradingDate: source.tradingDate, evaluation: evaluate({ state: atClose, observations: [datedFrame, ...(underlying ? [underlying] : [])] }) };
}
