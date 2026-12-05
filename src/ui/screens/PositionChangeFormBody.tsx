import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { UiFacade } from '../../app/compose.ts';
import type {
  EntryDefinitionRecord,
  PositionChangeMember,
  PositionChangeResult,
  TradeDetailView,
} from '../../app/types.ts';
import { fromWorkspaceLocal, toWorkspaceLocal } from '../../domain/time/index.ts';
import { formatDecimal, Rational } from '../../domain/values/index.ts';
import { PageTitle } from '../PageTitle.tsx';
import { CardTitle } from './CardTitle.tsx';
import type { FormHandle } from './form-handle.ts';
import { Badge } from '../Badge.tsx';
import { instrumentLabel } from '../calculation-words.ts';
import { money, plural, quantity } from '../format.ts';
import { useRuntime } from '../runtime.tsx';
import { answerChanged, fieldIssues, IssueSummary, nonNegativeDecimal, positiveDecimal } from './form-issues.tsx';
import type { FieldIssue } from './plan-issues.ts';
import { describePositionChangeIssues, rowField, SAY_WHY } from './position-change-issues.ts';
import { PositionChangeReceipt } from './PositionChangeReceipt.tsx';
import { ClosingTheTrade, type CloseReasonOption } from './ClosingTheTrade.tsx';
import { ExitReceipt } from './ExitReceipt.tsx';
import { checkSale, PlanCheck } from './PlanCheck.tsx';
import { ReflectionPrompts, type Answers } from './ReflectionPrompts.tsx';
import { ChoiceGroup, dispositionOf, type Choice } from './reflection-choice.tsx';
import { LOCAL_TIME_CODES, minuteOf } from './local-time.ts';
import { INCOHERENT_ENTRY_NOTE, plannedLegOf } from './trade-detail/words.ts';

type Recorded = Extract<PositionChangeResult, { kind: 'Recorded' }>;

// The form placed in a Review card (T95.40): what it reports to the card instead of the route's history and links.
export interface CardSale {
  // The sale was saved: the card refreshes its figures.
  readonly onRecorded: (result: Recorded) => void;
  // The receipt's way back to the Review.
  readonly onDismiss: () => void;
  // Offers the form's own save to the Review while it holds values (W128); undefined when it goes.
  readonly onForm: (handle: FormHandle | undefined) => void;
}

export interface PositionChangeFormBodyProps {
  readonly facade: UiFacade;
  // The Trade the change is recorded on.
  readonly tradeId: string;
  // True for the sale that exits the Position (D6 A93); false for the buy that enters it.
  readonly exit: boolean;
  // Leaves the form without recording anything.
  readonly onDone: () => void;
  // The words of the link back to the Trade.
  readonly backLabel: string;
  readonly timeZone: string;
  // The current instant, injectable so tests use a fixed clock.
  readonly now: () => string;
  // Reports whether any value differs from its initial value (update deferral, D1 A5).
  readonly onDirtyChange: (dirty: boolean) => void;
  // Present when a Review card places the sale form.
  readonly card?: CardSale;
}

interface Row {
  // A key that survives removing an earlier row.
  readonly key: number;
  readonly quantity: string;
  readonly price: string;
  readonly fee: string;
  readonly time: string;
  // The instant `time` was defaulted from, until the trader edits it: that exact instant is what
  // is submitted, since the wall time may occur twice at a fall-back.
  readonly defaultInstant?: string | undefined;
}

// What the Plan check owes: a reason, nothing, or no reading of the sale yet.
type CheckState = 'owes' | 'clear' | 'unmeasured';
type EditableField = 'quantity' | 'price' | 'fee' | 'time';

// At most 20 Executions per Position Change (D2 A18).
const MAX_ROWS = 20;

// One Position Change on the Trade's single Planned Leg: Buy rows of the Plan's Stock (D2 A18, A33),
// or, with `exit`, Sell rows that exit it (D6 A93).
export function PositionChangeFormBody({ facade, tradeId, exit, onDone, backLabel, timeZone, now, onDirtyChange, card }: PositionChangeFormBodyProps) {
  const title = exit ? 'Record exit' : 'Record entry';
  const Title = card ? CardTitle : PageTitle;
  // The way back: the route's link to the Trade, or in a card a button that leaves the form.
  const back = card ? (
    <button type="button" className="pill secondary" onClick={onDone}>
      {backLabel}
    </button>
  ) : (
    <Link to={`/trades/${tradeId}`}>{backLabel}</Link>
  );
  const { writable, report } = useRuntime();
  const [view, setView] = useState<TradeDetailView | undefined>();
  const [definition, setDefinition] = useState<EntryDefinitionRecord | undefined>();
  // A load that settled without a form to show; an unknown Trade outranks a failed definition load.
  const [failure, setFailure] = useState<'NotFound' | 'Error' | undefined>();
  // Retry counts attempts; each one reloads both the Trade and the definition in place.
  const [attempt, setAttempt] = useState(0);
  // The route keeps this form mounted across Trades, so another Trade starts from a clean load.
  const [loadingFor, setLoadingFor] = useState({ facade, tradeId });
  // Retry and another Trade both show Loading until their own loads finish.
  const clearLoad = () => {
    setView(undefined);
    setDefinition(undefined);
    setCloseReasons(undefined);
    setFailure(undefined);
  };
  const [answers, setAnswers] = useState<Answers>({});
  // Declining is the trader's explicit alternative to completing the reflection; answers already
  // given stay on screen in case they complete it after all.
  const [choice, setChoice] = useState<Choice>('now');
  const [reason, setReason] = useState('');
  // The sale's earlier reflection prompts are asked only when the trader opens them.
  const [more, setMore] = useState(false);
  // The exit form's Closing the Trade inputs (P21): what its section loads, and what the trader chose.
  const [closeReasons, setCloseReasons] = useState<readonly CloseReasonOption[] | undefined>();
  const [closeReasonId, setCloseReasonId] = useState('');
  const nextKey = useRef(1);
  const blankRow = (): Row => {
    const defaultInstant = minuteOf(now());
    return { key: nextKey.current++, quantity: '', price: '', fee: '', time: toWorkspaceLocal(defaultInstant, timeZone), defaultInstant };
  };
  const [rows, setRows] = useState<readonly Row[]>(() => [blankRow()]);
  // The row as first shown; the form is unsaved while anything differs from it.
  const [initialRow, setInitialRow] = useState(() => rows[0]!);
  const [issues, setIssues] = useState<readonly FieldIssue[]>([]);
  // The values the issues were reported against, to tell which the trader has since corrected.
  const [reported, setReported] = useState<
    | {
        readonly rows: readonly Row[];
        readonly answers: Answers;
        readonly closeReasonId: string;
        // What the Plan check said when the issues were reported.
        readonly check: CheckState;
      }
    | undefined
  >();
  // The workflow found the exit terminal at this entered total, so the section shows whatever the
  // open quantity suggests (A93); another total is a different exit, which the workflow has not judged.
  const [closingRequiredAt, setClosingRequiredAt] = useState<Rational | undefined>();
  const [recorded, setRecorded] = useState<Recorded | undefined>();
  // The form's own save, as the latest render's submit, and the form to put focus back in.
  const latestSubmit = useRef<() => Promise<boolean>>(() => Promise.resolve(false));
  const formRef = useRef<HTMLFormElement>(null);
  const onForm = card?.onForm;
  useEffect(() => {
    onForm?.({
      save: () => (writable ? latestSubmit.current() : Promise.resolve(false)),
      focus: () => formRef.current?.querySelector<HTMLElement>('input, textarea')?.focus(),
    });
    return () => onForm?.(undefined);
  }, [onForm, writable]);
  // The Trade changed after the form loaded: nothing was saved, and the values stay for review.
  const [conflict, setConflict] = useState(false);
  // The Trade was read again after a Conflict; its current state shows above the kept values.
  const [reloaded, setReloaded] = useState(false);
  const [reloadFailed, setReloadFailed] = useState(false);
  if (loadingFor.facade !== facade || loadingFor.tradeId !== tradeId) {
    // Values entered for one Trade are never carried to another.
    if (loadingFor.tradeId !== tradeId) {
      const row = blankRow();
      setRows([row]);
      setInitialRow(row);
      setAnswers({});
      setChoice('now');
      setReason('');
      setCloseReasonId('');
      setIssues([]);
      setReported(undefined);
      setClosingRequiredAt(undefined);
      setConflict(false);
      setReloaded(false);
      setReloadFailed(false);
      setRecorded(undefined);
    }
    setLoadingFor({ facade, tradeId });
    clearLoad();
  }
  const values = (r: Row) => [r.quantity, r.price, r.fee, r.time].join('\u0000');
  const dirty =
    !recorded &&
    (rows.length !== 1 ||
      values(rows[0]!) !== values(initialRow) ||
      Object.keys(answers).length > 0 ||
      choice !== 'now' ||
      reason !== '' ||
      closeReasonId !== '');
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  // Leaving the form abandons it, so it no longer holds an update back.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  // Bumped whenever the load effect restarts and by each reload and each save, so a reload started
  // for an earlier Trade or attempt, or superseded by a newer reload or a save, settles unseen.
  const loadEpoch = useRef(0);
  // Conflict recovery reads the Trade again in place: the form and its values stay on screen.
  const reloadTrade = () => {
    const epoch = ++loadEpoch.current;
    setReloadFailed(false);
    void facade.TradeViewsAndReporting.getTradeDetail({ tradeId }).then(
      (result) => {
        if (epoch !== loadEpoch.current) return;
        if (result.kind !== 'Ready') return setReloadFailed(true);
        setView(result.view);
        setConflict(false);
        setReloaded(true);
      },
      () => {
        if (epoch === loadEpoch.current) setReloadFailed(true);
      },
    );
  };
  const conflictRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (conflict) conflictRef.current?.focus();
  }, [conflict]);

  // Each load that ends in a form (needs the Trade and the definition) or the incoherent note (needs
  // only the Trade) moves focus to the view's heading; a reload in place after a Conflict keeps the
  // form shown, so it never does.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loaded = definition !== undefined && (!exit || closeReasons !== undefined);
  const shown = view !== undefined && ('recordedPositionChanges' in view || loaded);
  useEffect(() => {
    if (shown) headingRef.current?.focus();
  }, [shown]);

  useEffect(() => {
    // A superseded attempt (after Retry, or another Trade) settles without touching the form.
    let superseded = false;
    const live =
      <T,>(settle: (value: T) => void) =>
      (value: T) => {
        if (!superseded) settle(value);
      };
    void facade.TradeViewsAndReporting.getTradeDetail({ tradeId }).then(
      live((result) => {
        if (result.kind === 'Ready') setView(result.view);
        else setFailure(result.kind === 'NotFound' ? 'NotFound' : 'Error');
      }),
      live(() => setFailure('Error')),
    );
    void facade.Journal.getDefinitions({ latestFor: 'entry-type.position-change-reflection' }).then(
      live((result) => {
        if (result.kind === 'Found') setDefinition(result.definition);
        else setFailure((current) => current ?? 'Error');
      }),
      live(() => setFailure((current) => current ?? 'Error')),
    );
    if (exit) {
      // Closing the Trade needs the selectable Close Reasons (A93); its Close Review is always put off, so it needs no form.
      void facade.ReferenceCatalog.query({ family: 'CloseReason', pageSize: 500 }).then(
        live((page) => {
          if (page.kind === 'Page') setCloseReasons(page.items.map(({ id, label }) => ({ id, label })));
          else setFailure((current) => current ?? 'Error');
        }),
        live(() => setFailure((current) => current ?? 'Error')),
      );
    }
    return () => {
      superseded = true;
      loadEpoch.current += 1;
    };
  }, [facade, tradeId, attempt, exit]);

  if (recorded) {
    return exit ? (
      <ExitReceipt result={recorded} timeZone={timeZone} closeReasons={closeReasons ?? []} {...(card && { onDismiss: card.onDismiss })} />
    ) : (
      <PositionChangeReceipt result={recorded} timeZone={timeZone} />
    );
  }
  // A Trade whose facts cannot be replayed would refuse the save, so no form is offered.
  if (view && 'recordedPositionChanges' in view) {
    return (
      <section className="card">
        <Title ref={headingRef} tabIndex={-1}>
          {title}
        </Title>
        <p>{INCOHERENT_ENTRY_NOTE}</p>
        {back}
      </section>
    );
  }
  if (failure === 'NotFound') {
    return (
      <section className="card">
        <Title>Trade not found</Title>
        <p>No Trade with this identity exists in this journal.</p>
        <Link to="/">Back to Trades</Link>
      </section>
    );
  }
  if (failure === 'Error') {
    return (
      <section className="card">
        <Title>{title}</Title>
        <p>{`We couldn’t load this ${exit ? 'exit' : 'entry'} form. Nothing was changed.`}</p>
        <button
          type="button"
          className="pill secondary"
          onClick={() => {
            clearLoad();
            setAttempt((n) => n + 1);
          }}
        >
          Retry
        </button>
      </section>
    );
  }
  if (!view || !definition || (exit && !closeReasons)) return <p role="status">{`Loading the ${exit ? 'exit' : 'entry'} form…`}</p>;

  const leg = plannedLegOf(view)!;
  // An option leg names the action by its side, never by the Strategy: a Long leg buys to open and
  // sells to close, a Short leg the reverse. A Stock leg keeps Buy and Sell.
  const option = leg.instrument.kind === 'Option' ? leg.instrument : undefined;
  const side = leg.side;
  const action = exit === (side === 'Long') ? 'Sell' : 'Buy';
  const actionWords = option ? `${action} to ${exit ? 'close' : 'open'}` : action;
  const unsigned = (amount: Rational) => (amount.compare(Rational.of(0n)) < 0 ? amount.mul(Rational.of(-1n)) : amount);
  // The quantity open on Detail, and whether the entered quantities total it: a presentation hint
  // for showing Closing the Trade; the workflow decides whether the change is terminal (A93).
  const sum = (amounts: readonly Rational[]) => amounts.reduce((total, amount) => total.add(amount), Rational.of(0n));
  const openQuantity = 'positions' in view ? sum(view.positions.map((p) => unsigned(p.quantity))) : Rational.of(0n);
  const entered = sum(rows.flatMap((r) => positiveDecimal(r.quantity) ?? []));
  const hasPosition = openQuantity.compare(Rational.of(0n)) > 0;
  const showClosing = exit && (closingRequiredAt?.equals(entered) === true || (hasPosition && entered.equals(openQuantity)));
  // Detail offers the exit only while a Position is open; the route can still be opened by hand.
  if (exit && !hasPosition) {
    return (
      <section className="card">
        <Title ref={headingRef} tabIndex={-1}>
          {title}
        </Title>
        <p>This Trade has no open Position to exit.</p>
        {back}
      </section>
    );
  }
  // The sale's measure against the Plan Exit, from the facts the view returned (A309); the question is the form's own prompt, asked only when the sale leaves the Plan.
  const saleCheck = exit && 'planExit' in view && view.planExit ? checkSale(view.planExit, action, formatDecimal(entered, 6), rows.map((r) => r.price)) : undefined;
  const departurePrompt = definition.prompts.find((p) => p.kind === 'Text' && p.role === 'PlanDepartureReason');
  // The save is the authority: when it refuses for want of the reason, the form asks for it whatever it measured.
  // An edit to the quantity or price changes the Plan check, so a refusal for want of the reason no longer holds the question open.
  // A refusal for want of the reason lapses once the Plan check, which said otherwise when the refusal came, owes no reason.
  const owesReason = saleCheck?.measure?.kind === 'Leaves' && !saleCheck.carried;
  const checkState: CheckState = owesReason ? 'owes' : (saleCheck?.measure && 'clear') || 'unmeasured';
  const reasonLapsed = checkState === 'clear' && reported !== undefined && reported.check !== 'clear';
  const reasonRefusal = (issue: FieldIssue) => issue.code === 'PlanDepartureReasonRequired';
  const refusedForReason = !reasonLapsed && issues.some(reasonRefusal);
  const asksWhy = (checkState === 'owes' || refusedForReason) && departurePrompt?.kind === 'Text';
  // W134: a sale that leaves the Plan only by selling part of it asks about the part.
  const onlyPart = saleCheck?.measure?.kind === 'Leaves' && saleCheck.measure.reasons.every((r) => r.kind === 'PartOnly');
  const textOf = (promptId: string) => {
    const answer = answers[promptId];
    return answer?.kind === 'Text' ? answer.text : '';
  };
  const setText = (promptId: string, text: string) => {
    const next = { ...answers };
    if (text === '') delete next[promptId];
    else next[promptId] = { kind: 'Text', text };
    setAnswers(next);
  };
  const setRow = (key: number, name: EditableField, value: string) =>
    setRows((current) =>
      current.map((r) => {
        if (r.key !== key) return r;
        // Editing the time leaves the instant it was defaulted from behind.
        return name === 'time' ? { ...r, time: value, defaultInstant: undefined } : { ...r, [name]: value };
      }),
    );

  // `later`: "Say why later" saves at once with the reflection put off.
  // True once the sale is saved: the card's own save (W128) reads it.
  const submit = async (event: FormEvent | undefined, later = false): Promise<boolean> => {
    event?.preventDefault();
    const rowKeys = rows.map((r) => r.key);
    const times = rows.map((row) =>
      row.defaultInstant !== undefined ? ({ ok: true, instant: row.defaultInstant } as const) : fromWorkspaceLocal(row.time, timeZone),
    );
    // A time that is not a Workspace-local date and time cannot be submitted at all.
    const timeIssues = times.flatMap((time, member) =>
      time.ok ? [] : [{ source: 'TradeWorkflows', member, field: 'economicTime', code: time.reason }],
    );
    const instants = times.flatMap((time) => (time.ok ? [time.instant] : []));
    if (timeIssues.length > 0) {
      setIssues(describePositionChangeIssues(timeIssues, rowKeys, definition, undefined, option));
      setReported({ rows, answers, closeReasonId, check: checkState });
      return false;
    }
    const members = rows.map(
      (row, index): PositionChangeMember => ({
        kind: 'Execution',
        tradeId,
        action,
        instrument: option ?? { kind: 'Stock', symbol: leg.instrument.symbol },
        intent: { kind: 'ServesPlannedLeg', plannedLegId: leg.plannedLegId },
        quantity: row.quantity.trim(),
        price: row.price.trim(),
        fee: row.fee.trim(),
        economicTime: instants[index]!,
      }),
    );
    // The question the form asks is answered or put off with "Say why later".
    if (!later && asksWhy && textOf(departurePrompt.id).trim() === '') {
      setIssues([{ field: departurePrompt.id, message: SAY_WHY, code: 'PlanDepartureReasonRequired' }]);
      setReported({ rows, answers, closeReasonId, check: checkState });
      return false;
    }
    // Hidden answers and reason are never submitted; only the chosen disposition is.
    const reflection = later ? ({ kind: 'Defer' } as const) : dispositionOf(choice, definition, answers, reason);
    loadEpoch.current += 1;
    const result = await facade.TradeWorkflows.recordPositionChange({
      originTradeId: tradeId,
      trades: [{ tradeId, expectedFactRevision: view.factRevision }],
      members,
      reflection,
      // The Close Reason and Close Review go only with the section that asks for them.
      ...(showClosing && {
        ...(closeReasonId !== '' && { closeReasonId }),
        // A closing sale always puts its Close Review off (A311).
        closeReview: { kind: 'Defer' },
      }),
    });
    // A refusal to write switches the whole shell to read only; the form keeps its values.
    report(result);
    setConflict(result.kind === 'Conflict');
    setReloaded(false);
    setReloadFailed(false);
    setIssues(result.kind === 'Rejected' ? describePositionChangeIssues(result.issues, rowKeys, definition, undefined, option) : []);
    setReported({ rows, answers, closeReasonId, check: checkState });
    if (result.kind === 'Rejected') {
      // The workflow decides whether the exit is terminal: what it requires shows the section, and
      // what it finds not applicable takes the section away again.
      const codes = result.issues.map((issue) => issue.code);
      if (codes.some((code) => code === 'CloseReasonRequired' || code === 'CloseReviewDispositionRequired')) setClosingRequiredAt(entered);
      else if (codes.some((code) => code === 'CloseReasonNotApplicable' || code === 'CloseReviewNotApplicable')) setClosingRequiredAt(undefined);
    }
    if (result.kind === 'Recorded') {
      setRecorded(result);
      // The saved form's history entry becomes the Trade's, so reload, or Back then Forward, shows
      // the Trade rather than a blank form. The router does not observe replaceState, so the
      // receipt stays on screen in place; the router's state object is kept as it is. A card has no history entry of its own.
      if (card) card.onRecorded(result);
      else window.history.replaceState(window.history.state, '', `/trades/${tradeId}`);
    }
    return result.kind === 'Recorded';
  };
  latestSubmit.current = () => submit(undefined);

  // Only what the form can judge from the values themselves clears on edit; the server's other
  // issues (an Economic Time before the Plan time, the reason's length) stay until the next save.
  const corrected = (issue: FieldIssue) => {
    if (!reported) return false;
    if (reasonLapsed && reasonRefusal(issue)) return true;
    const row = rows.find((r) => issue.field.startsWith(`row-${r.key}-`));
    // A removed row's issue can never be fixed, so it counts as corrected.
    if (!row && issue.field.startsWith('row-')) return true;
    if (row) {
      const name = issue.field.slice(`row-${row.key}-`.length);
      const before = reported.rows.find((r) => r.key === row.key);
      if (!before) return false;
      if (name === 'economicTime') return LOCAL_TIME_CODES.has(issue.code ?? '') && row.time !== before.time && fromWorkspaceLocal(row.time, timeZone).ok;
      if (name === 'quantity' || name === 'price') return row[name] !== before[name] && positiveDecimal(row[name]) !== undefined;
      if (name === 'fee') return row.fee !== before.fee && nonNegativeDecimal(row.fee) !== undefined;
      return false;
    }
    if (issue.field === 'closeReasonId') return closeReasonId !== '' && closeReasonId !== reported.closeReasonId;
    return definition.prompts.some((p) => p.id === issue.field) && answerChanged(reported.answers, answers, issue.field);
  };
  const { fieldError, describedBy, promptErrors } = fieldIssues(issues.filter((issue) => !corrected(issue)));
  const question = asksWhy && (
    <div className="field">
      <label>
        {onlyPart ? 'Why only part?' : departurePrompt.text}
        <textarea name={departurePrompt.id} value={textOf(departurePrompt.id)} onChange={(e) => setText(departurePrompt.id, e.target.value)} {...describedBy(departurePrompt.id)} />
      </label>
      {fieldError(departurePrompt.id)}
      <button type="button" className="pill secondary" disabled={!writable} onClick={() => void submit(undefined, true)}>
        Say why later
      </button>
    </div>
  );

  return (
    <form ref={formRef} className="plan-form" noValidate onSubmit={(event) => void submit(event)}>
      {/* Leaving records nothing; entered values are never saved as a draft. */}
      {back}
      <Title ref={headingRef} tabIndex={-1}>
        {title}
      </Title>
      <section className="card" aria-label="Trade">
        <p>
          <strong>{view.plan.underlying}</strong> · <span>{view.labels.strategy}</span> · <Badge tone="info">{view.lifecycle.stored}</Badge>
        </p>
        {'positions' in view && (
          <p className="number">
            {option
              ? `${quantity(openQuantity)} of ${quantity(leg.plannedQuantity)} contracts entered`
              : `${quantity(view.positions.reduce((total, p) => total.add(p.quantity), Rational.of(0n)))} of ${quantity(leg.plannedQuantity)} shares entered`}
          </p>
        )}
      </section>
      {conflict && (
        <section ref={conflictRef} tabIndex={-1} className="banner warning" aria-labelledby="entry-conflict-heading">
          <h2 id="entry-conflict-heading">This Trade changed after you opened this form</h2>
          <p>
            Nothing was saved. Another entry was recorded for this Trade, so review the Trade before recording this one. Your values are kept below.
          </p>
          <button type="button" className="pill secondary" onClick={reloadTrade}>
            Load the latest Trade
          </button>
          {reloadFailed && <p role="alert">We couldn’t load the latest Trade. Your values are kept; try again.</p>}
        </section>
      )}
      {reloaded && (
        <section className="banner" aria-labelledby="entry-latest-heading">
          <h2 id="entry-latest-heading">Latest Trade</h2>
          <p>The latest Trade is loaded. Your values are kept below; review them against it before saving again.</p>
          <dl>
            <dt>Position</dt>
            <dd className="number">
              {'positions' in view
                ? view.positions
                    .map((p) =>
                      p.instrument.kind === 'Option'
                        ? `${p.quantity.compare(Rational.of(0n)) < 0 ? 'Short' : 'Long'} ${plural(Number(unsigned(p.quantity).numerator), 'contract', 'contracts')} of ${instrumentLabel(p.instrument, timeZone)}`
                        : `${quantity(p.quantity)} shares of ${p.instrument.symbol}`,
                    )
                    .join(', ')
                : 'No Position yet'}
            </dd>
          </dl>
        </section>
      )}
      {/* A rejected entry moves focus to the summary of every issue. */}
      <IssueSummary id="entry-issues-heading" heading={`This ${exit ? 'exit' : 'entry'} can’t be saved yet`} issues={issues} corrected={corrected} />
      <section className="card" aria-labelledby="entry-terms-heading">
        <h2 id="entry-terms-heading">{exit ? 'Exit' : 'Entry'}</h2>
        <dl>
          <dt>{option ? 'Contract' : 'Symbol'}</dt>
          <dd>{option ? instrumentLabel(option, timeZone) :leg.instrument.symbol}</dd>
          <dt>Action</dt>
          <dd>{actionWords}</dd>
          <dt>Planned Leg</dt>
          <dd>
            {option
              ? `${leg.side} ${plural(Number(quantity(leg.plannedQuantity)), 'contract', 'contracts')} of ${instrumentLabel(option, timeZone)}`
              : `${leg.side} ${quantity(leg.plannedQuantity)} shares of ${leg.instrument.symbol}`}
          </dd>
        </dl>
      </section>
      {rows.map((row, index) => {
        const n = index + 1;
        // An option row's cash amount: contracts x 100 x price, a credit for any sale (C8).
        const contracts = positiveDecimal(row.quantity);
        const premium = positiveDecimal(row.price);
        const cash =
          option && contracts && premium && contracts.denominator === 1n
            ? `= ${money(contracts.mul(premium).mul(Rational.of(100n)))}${action === 'Sell' ? ' credit' : ''} for ${plural(Number(contracts.numerator), 'contract', 'contracts')}`
            : undefined;
        const input =(name: EditableField, label: string, type?: 'datetime-local', field: string = name, wide = false) => (
          <div className={wide ? 'field field-wide' : 'field'}>
            <label>
              {label}
              <input
                type={type}
                inputMode={type ? undefined : 'decimal'}
                value={row[name]}
                onChange={(e) => setRow(row.key, name, e.target.value)}
                {...describedBy(rowField(row.key, field))}
              />
            </label>
            {fieldError(rowField(row.key, field))}
          </div>
        );
        return (
          <fieldset key={row.key} aria-labelledby={`execution-${row.key}-legend`} className="execution-row">
            <legend id={`execution-${row.key}-legend`}>{`Execution ${n}`}</legend>
            {input('quantity', option ? 'Contracts' : 'Quantity')}
            {input('price', option ? 'Price (per share)' : 'Price')}
            {input('fee', 'Fee')}
            {input('time', 'Economic Time', 'datetime-local', 'economicTime', true)}
            {cash && <p className="hint">{cash}</p>}
            {rows.length > 1 && (
              <button type="button" className="pill secondary" onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}>
                {`Remove Execution ${n}`}
              </button>
            )}
          </fieldset>
        );
      })}
      <button
        type="button"
        className="pill secondary"
        disabled={rows.length >= MAX_ROWS}
        onClick={() => setRows((current) => [...current, blankRow()])}
      >
        Add Execution
      </button>
      {saleCheck ? (
        <PlanCheck check={saleCheck} leg={leg}>
          {question}
        </PlanCheck>
      ) : (
        question && <section className="card">{question}</section>
      )}
      <section className="card" aria-labelledby="reflection-heading">
        <h2 id="reflection-heading">{exit ? 'Reflection on this exit' : 'Position Change Reflection'}</h2>
        {!exit && <ChoiceGroup legend="Reflection" name="disposition" value={choice} onChange={setChoice} />}
        {choice === 'decline' && (
          <div className="field">
            <label>
              Reason for declining (optional)
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} {...describedBy('reason')} />
            </label>
            {fieldError('reason')}
          </div>
        )}
        {exit && (
          <button type="button" className="pill secondary" aria-expanded={more} onClick={() => setMore(!more)}>
            Add more
          </button>
        )}
        {choice === 'now' && (!exit || more) && (
          <ReflectionPrompts definition={definition} answers={answers} onChange={setAnswers} errors={promptErrors(definition)} />
        )}
      </section>
      {showClosing && closeReasons && (
        <ClosingTheTrade
          reasons={closeReasons}
          reasonId={closeReasonId}
          onReason={setCloseReasonId}
          fieldError={fieldError}
          describedBy={describedBy}
        />
      )}
      <button type="submit" className="pill primary" disabled={!writable}>
        {exit ? 'Save exit' : 'Save entry'}
      </button>
      {/* Leaving records nothing: entered values are never saved as a draft. */}
      <button type="button" className="pill secondary" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}
