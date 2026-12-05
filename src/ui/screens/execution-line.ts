import type { ExecutionEffect, ExecutionFact, ExpirationFact } from '../../app/types.ts';
import { instrumentLabel } from '../calculation-words.ts';

// An Expiration named in a receipt or Review line: it has no price or fee (row 21.14).
export const expirationLine = (settlement: ExpirationFact, timeZone: string): string => `Expiration of ${settlement.quantity} ${instrumentLabel(settlement.instrument, timeZone)}, no price or fee`;

// An Execution named in a receipt line, without its fee (C5): a stock Buy or Sell as it is, an option
// by its effect ("Buy to open") and the contract's label (C6). The effect is Trade Analysis's, from Lot matching; facts that
// cannot be replayed have none, so their option Execution is worded without it.
export function executionWhat(execution: ExecutionFact, effect: ExecutionEffect | undefined, timeZone: string): string {
  const { action, instrument, quantity } = execution;
  if (instrument.kind === 'Stock') return `${action} ${quantity} ${instrument.symbol}`;
  const role = effect === undefined ? '' : ` to ${effect === 'Opens' ? 'open' : 'close'}`;
  return `${action}${role} ${quantity} ${instrumentLabel(instrument, timeZone)}`;
}
