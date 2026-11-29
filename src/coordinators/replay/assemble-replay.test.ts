import { describe, expect, it } from 'vitest';
import type { Instrument } from '../../domain/instrument/index.ts';
import type { ReplayedSession } from '../../domain/trade-analysis/index.ts';
import type { FrameBar, SeriesPoint } from '../../modules/market-data/index.ts';
import { placeJournal, replaySessions, replayView } from './assemble-replay.ts';

// T11.12: the replay view's Mark resolutions carry the source and the Daily Bar (A335).

const XYZ: Instrument = { kind: 'Stock', symbol: 'XYZ' };
const CLOSE = '2026-10-12T20:00:00Z';
const BAR: FrameBar = {
  revisionId: 'bar-1',
  revisionNumber: 1,
  open: '12.5',
  high: '14',
  low: '12',
  close: '13',
  source: { provider: 'testprov' },
  observedAt: CLOSE,
  savedAt: '2026-10-13T16:00:00Z',
};
const point = (own: Partial<Extract<SeriesPoint, { kind: 'Available' }>>): SeriesPoint => ({
  kind: 'Available',
  tradingDate: '2026-10-12',
  closeInstant: CLOSE,
  price: '13',
  revisionNumber: 1,
  resolutionRevision: 1,
  source: { provider: 'testprov' },
  observedAt: CLOSE,
  savedAt: '2026-10-13T16:00:00Z',
  ...own,
});

// The one session's Mark resolution for XYZ, as the replay view gives it.
function resolutionFor(series: SeriesPoint) {
  const sessions = replaySessions([XYZ], [[series]], '2026-10-12T14:00:00Z', null);
  const replayed = { sessions: [{ date: '2026-10-12', tradePnl: { kind: 'Unavailable' }, positions: [], marks: [{ instrument: XYZ, change: null }] }] as unknown as readonly ReplayedSession[] };
  const view = replayView('t-1', [XYZ], replayed, sessions, placeJournal([], sessions.inputs, '2026-10-12T14:00:00Z', false), undefined, false, undefined);
  return view.sessions[0]!.marks[0]!.resolution;
}

describe('the replay view Mark resolutions (T11.12)', () => {
  it('should carry the source and the Bar into the replay view Mark resolutions', () => {
    expect(resolutionFor(point({ bar: BAR }))).toEqual({
      kind: 'Available',
      mark: { price: '13', revisionNumber: 1, source: 'testprov', savedAt: '2026-10-13T16:00:00Z', providerId: 'testprov', observedAt: CLOSE },
      bar: { revisionNumber: 1, open: '12.5', high: '14', low: '12', close: '13', source: 'testprov', savedAt: '2026-10-13T16:00:00Z' },
    });
    // A Manual Mark keeps its source, and a close-only session has no Bar.
    const manual = resolutionFor(point({ source: 'Manual' }));
    expect(manual).toEqual({ kind: 'Available', mark: { price: '13', revisionNumber: 1, source: 'Manual', savedAt: '2026-10-13T16:00:00Z' } });
    expect(manual).not.toHaveProperty('bar');
  });

  it('should carry when a provider Mark was observed and which provider, and that a Manual override overrode it (T11.18)', () => {
    expect(resolutionFor(point({}))).toMatchObject({ kind: 'Available', mark: { source: 'testprov', providerId: 'testprov', observedAt: CLOSE } });
    const overridden = resolutionFor(point({ source: 'Manual', overridden: true }));
    expect(overridden).toMatchObject({ kind: 'Available', mark: { source: 'Manual', overridden: true } });
    // A Manual Mark names no provider and no observed time: its saved time says when it came.
    const manual = resolutionFor(point({ source: 'Manual' }));
    expect(manual.kind === 'Available' && manual.mark).not.toHaveProperty('providerId');
    expect(manual.kind === 'Available' && manual.mark).not.toHaveProperty('observedAt');
    expect(manual.kind === 'Available' && manual.mark).not.toHaveProperty('overridden');
  });
});
