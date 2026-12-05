import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { BackIcon } from '../icons.tsx';
import type { UiFacade } from '../../app/compose.ts';
import { instrumentKey } from '../../domain/instrument/index.ts';
import type { TradeDetailView, ViewBinding } from '../../app/types.ts';
import { PageTitle } from '../PageTitle.tsx';
import { clearHandedOver, handedOverConfirmed } from './confirmed-handoff.ts';
import { Cockpit, type ReplayRead } from './trade-detail/Cockpit.tsx';
import { drawerNamed } from './trade-detail/drawer-request.ts';
import { BackToTrades } from './trade-detail/Identity.tsx';
import { LatestPricesButton } from '../LatestPricesButton.tsx';
import { pricesAtLine, useLatestPrices } from '../useLatestPrices.ts';

export interface TradeDetailProps {
  readonly facade: UiFacade;
  readonly timeZone: string;
  // The page holds an unsaved reflection (only one form is open at a time).
  readonly onDirtyChange?: (dirty: boolean) => void;
}

// How many times both reads are tried while the Workspace keeps moving between them.
const READS = 3;

// Only an Open or Closed Detail whose facts are coherent has a history to replay: a Planned Trade was never exposed, and an incoherent one
// cannot be replayed (P95). A Settlement Due Detail is Open, so it is read like one.
const replayable = (view: TradeDetailView): boolean => 'positionChanges' in view;

// The replay as the screen has it: not wanted (or not available, so the cockpit shows what the Detail alone holds), pending, or read.
async function readReplay(facade: UiFacade, tradeId: string, binding: ViewBinding): Promise<ReplayRead | 'Moved'> {
  try {
    const replay = await facade.TradeViewsAndReporting.replayTrade({ tradeId, binding });
    if (replay.kind === 'ChangedDuringAssembly') return 'Moved';
    return replay.kind === 'Ready' ? { kind: 'Ready', replay: replay.view } : { kind: 'None' };
  } catch {
    return { kind: 'None' };
  }
}

type DetailState =
  | { readonly kind: 'Loading' }
  | { readonly kind: 'Ready'; readonly view: TradeDetailView; readonly replay: ReplayRead }
  | { readonly kind: 'NotFound' }
  | { readonly kind: 'Error' };

// One route element serves every Trade, so each Trade gets its own screen state: the address's drawer and session (and a Plan just
// confirmed) are read afresh when the address names another Trade.
export function TradeDetail(props: TradeDetailProps) {
  const { tradeId = '' } = useParams();
  return <TradeDetailOf key={tradeId} {...props} />;
}

function TradeDetailOf({ facade, timeZone, onDirtyChange }: TradeDetailProps) {
  const { tradeId = '' } = useParams();
  // A257: the drawer and the Replay session the address names are read once, on load; the slider and the tabs are state after that.
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [address] = useState(() => ({ drawer: drawerNamed(params.get('drawer')), session: params.get('session'), from: params.get('from'), panel: params.get('panel') }));
  // The Replay slider's session, for the way back to the Review (P129): the address's until the slider moves.
  const [session, setSession] = useState(address.session);
  // A274: the overlay is open while the address holds `replay=open`. Opening pushes one history entry, so Back closes it; Close and Escape go
  // back that entry when this visit pushed it, and otherwise (a reload, a link straight in) replace the address without `replay`.
  const replayOpen = params.get('replay') === 'open';
  // It stays set when the browser's Back closes the overlay: the entry is still in history, and Forward brings the overlay back on it.
  const pushed = useRef(false);
  const openReplay = () => {
    pushed.current = true;
    setParams((now) => {
      const next = new URLSearchParams(now);
      next.set('replay', 'open');
      if (session) next.set('session', session);
      return next;
    });
  };
  const closeReplay = () => {
    if (pushed.current) {
      // It stays set: the entry is still in history after this Back, and Forward brings the overlay back on it.
      void navigate(-1);
      return;
    }
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        next.delete('replay');
        return next;
      },
      { replace: true },
    );
  };
  // A Plan just confirmed arrives with its post-commit view, so it is shown without a read.
  // It is handed over in memory (not in history state, which the browser structured-clones and strips the Rational
  // values of), taken once; a reload, a back/forward or a later visit takes the normal read.
  const [confirmed] = useState(() => handedOverConfirmed(tradeId));
  useEffect(() => {
    clearHandedOver();
  }, []);
  const [state, setState] = useState<DetailState>(confirmed?.tradeId === tradeId ? { kind: 'Ready', view: confirmed, replay: { kind: 'None' } } : { kind: 'Loading' });

  // The Detail shows as soon as it is read; the replay is read with its binding and fills in when it arrives (P95, W20). Retry resets to
  // Loading itself.
  // Only the newest request's answers are applied: a slow read of another Trade, or one a Retry replaced, settles into nothing.
  const latest = useRef(0);
  const request = useCallback(() => {
    latest.current += 1;
    const ticket = latest.current;
    const show = (next: DetailState) => {
      if (latest.current === ticket) setState(next);
    };
    const read = async (): Promise<void> => {
      for (let attempt = 0; attempt < READS; attempt += 1) {
        const result = await facade.TradeViewsAndReporting.getTradeDetail({ tradeId });
        if (result.kind !== 'Ready') {
          show({ kind: result.kind === 'NotFound' ? 'NotFound' : 'Error' });
          return;
        }
        const { view, binding } = result;
        if (!replayable(view)) {
          show({ kind: 'Ready', view, replay: { kind: 'None' } });
          return;
        }
        show({ kind: 'Ready', view, replay: { kind: 'Pending' } });
        const replay = await readReplay(facade, tradeId, binding);
        // The Workspace moved since the Detail's binding: both are read again, so the screen shows one snapshot.
        if (replay !== 'Moved') {
          show({ kind: 'Ready', view, replay });
          return;
        }
      }
      // A Workspace that keeps moving ends as the read error, with Retry.
      show({ kind: 'Error' });
    };
    read().catch(() => show({ kind: 'Error' }));
  }, [facade, tradeId]);

  // "Get latest prices" re-reads the page in place: no Loading and no pending replay between (a pending replay would take an unsaved reflection's form away).
  // It resolves true only when the page took the answer, so the hook's completion re-read is tried again after one that was dropped; a Detail that cannot be read leaves the earlier figures and says so.
  const shown = useRef<DetailState>(state);
  useEffect(() => {
    shown.current = state;
  });
  const [rereadFailed, setRereadFailed] = useState(false);
  const reread = useCallback(async (): Promise<boolean> => {
    const before = shown.current;
    // A page still loading, or one that is not a Trade, has no figures to refresh.
    if (before.kind !== 'Ready') return false;
    latest.current += 1;
    const ticket = latest.current;
    const apply = (view: TradeDetailView, replay: ReplayRead): boolean => {
      if (latest.current !== ticket) return false;
      setState({ kind: 'Ready', view, replay });
      return true;
    };
    let applied = false;
    try {
      for (let attempt = 0; attempt < READS; attempt += 1) {
        const result = await facade.TradeViewsAndReporting.getTradeDetail({ tradeId });
        if (result.kind !== 'Ready') break;
        const { view, binding } = result;
        if (!replayable(view)) {
          applied = apply(view, { kind: 'None' });
          break;
        }
        const replay = await readReplay(facade, tradeId, binding);
        if (replay === 'Moved') continue;
        // A replay that could not be read this time leaves the earlier page, whose Journal and Price History came from one.
        if (replay.kind !== 'Ready' && before.replay.kind === 'Ready') break;
        applied = apply(view, replay);
        break;
      }
    } catch {
      applied = false;
    }
    // The first read's answer was dropped by this request, so a failed refresh must still end the Pending replay: the cockpit shows what the Detail alone holds.
    if (!applied && before.replay.kind === 'Pending' && latest.current === ticket) setState({ kind: 'Ready', view: before.view, replay: { kind: 'None' } });
    setRereadFailed(!applied && latest.current === ticket);
    return applied;
  }, [facade, tradeId]);
  // The Instruments the page holds, for a press of Get latest prices: each held Instrument and an option's Underlying.
  const keys = state.kind === 'Ready' ? heldKeys(state.view) : [];
  const prices = useLatestPrices(facade, keys, reread);

  const retry = () => {
    setState({ kind: 'Loading' });
    request();
  };

  const alreadyShown = confirmed?.tradeId === tradeId;
  useEffect(() => {
    if (!alreadyShown) request();
    // Leaving the Trade (or the screen) drops any read still pending for it.
    return () => {
      latest.current += 1;
    };
  }, [alreadyShown, request]);

  if (state.kind === 'Loading') {
    return (
      <>
        <BackToTrades />
        <p role="status">Loading the Trade…</p>
      </>
    );
  }
  if (state.kind === 'NotFound') {
    return (
      <section className="card">
        <BackToTrades />
        <PageTitle>Trade not found</PageTitle>
        <p>No Trade with this identity exists in this journal.</p>
      </section>
    );
  }
  if (state.kind === 'Error') {
    return (
      <section className="card">
        <BackToTrades />
        <p>We couldn’t load this trade. Nothing was changed.</p>
        <button type="button" className="pill secondary" onClick={retry}>
          Retry
        </button>
      </section>
    );
  }

  return (
    <article className="trade-detail">
      {address.from === 'review' && (
        <Link className="back-link" to={`/review?trade=${tradeId}&panel=${encodeURIComponent(address.panel ?? 'Action')}&replay=open${session ? `&session=${session}` : ''}`}>
          <BackIcon />
          Back to the Review
        </Link>
      )}
      {rereadFailed && <p role="status">Couldn't refresh the page. These are the earlier figures.</p>}
      <Cockpit
        railNotes={
          <>
            {holdsInstruments(state.view) && <LatestPricesButton latest={prices} />}
            {provisionalLabelOf(state.view) && <p className="provisional-line">{pricesAtLine(provisionalLabelOf(state.view)!.oldestPriceAt, timeZone)}</p>}
          </>
        }
        facade={facade}
        view={state.view}
        replay={state.replay}
        timeZone={timeZone}
        {...(address.drawer && { initialDrawer: address.drawer })}
        {...(session && { initialSession: session })}
        onSessionChange={setSession}
        replayOpen={replayOpen}
        onReplayOpen={openReplay}
        onReplayClose={closeReplay}
        {...(onDirtyChange && { onDirtyChange })}
      />
    </article>
  );
}

// The Instruments a Detail holds, and the Underlying of a held option: the Position's own Instruments from the view, each as its key.
function heldKeys(view: TradeDetailView): readonly string[] {
  if (!('positions' in view)) return [];
  const keys = new Set<string>();
  for (const { instrument } of view.positions) {
    keys.add(instrumentKey(instrument));
    if (instrument.kind === 'Option') keys.add(view.plan.underlying);
  }
  return [...keys];
}

// What labels a Detail valued from Provisional Prices; only an Open Detail has it (a Closed one has no current figures).
const provisionalLabelOf = (view: TradeDetailView) => ('current' in view && 'provisionalLabel' in view.current ? view.current.provisionalLabel : undefined);

// Only an Open Detail holds an Instrument to price: a Planned, Closed or incoherent one has none, and a Settlement Due one holds only expired contracts.
const holdsInstruments = (view: TradeDetailView): boolean => 'positionChanges' in view && 'current' in view && !('terminalDisposition' in view) && view.settlement.length === 0;
