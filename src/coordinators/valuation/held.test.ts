import { describe, expect, it } from 'vitest';
import { heldDateOf } from './held.ts';

// A Trade holding one put past its expiration on Fri 2026-11-20, valued Mon 2026-11-23, its settlement item as the module builds it.
const put = { kind: 'Option', symbol: 'MNO', root: 'MNO', expiration: '2026-11-20', strike: '45', right: 'Put', multiplier: 100 } as const;
const valued = (settlementTime: unknown) => ({ state: { observationRequirements: [] }, marks: { valuationDate: '2026-11-23' }, settlement: [{ tradeId: 't1', instrument: put, quantity: '-2', expiration: '2026-11-20', settlementTime }] }) as never;
const calendar = { sessionDatesBetween: () => ({ kind: 'Sessions' as const, dates: ['2026-11-19', '2026-11-20'] }) };

describe('the held reading outside the calendar (A362)', () => {
  it('should keep Settlement Due for a contract with no expiration session in the calendar', () => {
    expect(heldDateOf(valued({ kind: 'Value', value: '2026-11-20T21:00:00Z' }), calendar)).toBe('2026-11-20');
    expect(heldDateOf(valued({ kind: 'Unavailable', reason: 'SessionPolicyNotCovered', instrument: put, date: '2026-11-20' }), calendar)).toBeUndefined();
  });
});
