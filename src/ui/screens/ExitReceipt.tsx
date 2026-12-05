import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { DueClassification, PositionChangeResult } from '../../app/types.ts';
import { Rational } from '../../domain/values/index.ts';
import { Badge } from '../Badge.tsx';
import { calculation, closedViaSale, signed } from '../figures.ts';
import { decimalMoney as price, localTime, money, quantity, rMultiple } from '../format.ts';
import { PageTitle } from '../PageTitle.tsx';
import { CardTitle } from './CardTitle.tsx';
import type { CloseReasonOption } from './ClosingTheTrade.tsx';
import { executionWhat } from './execution-line.ts';
import { LotMatchesTable } from './LotMatchesTable.tsx';
import { closedViaOption } from './option-disposition.ts';
import { reflectionMessage } from './PositionChangeReceipt.tsx';

type Recorded = Extract<PositionChangeResult, { readonly kind: 'Recorded' }>;

export interface ExitReceiptProps {
  readonly result: Recorded;
  readonly timeZone: string;
  // The Close Reasons the form offered, to name the one the result holds by identity.
  readonly closeReasons: readonly CloseReasonOption[];
  // Present when a Review card shows the receipt: its way back is the card's, not the Trade's.
  readonly onDismiss?: () => void;
}

// A Close Review is not a reflection on the exit: its words name it.
function closeReviewMessage(outcome: NonNullable<Recorded['postCommit']['closeReview']>): string | undefined {
  switch (outcome.kind) {
    case 'Entry':
      return 'Close Review saved.';
    case 'Debt':
      return undefined;
    case 'Decline':
      return `Close Review declined${outcome.decline.reason ? `: ${outcome.decline.reason}` : '.'}`;
  }
}

// The saved exit, rendered from the command's post-commit result alone (AC-RESP-001): the Position
// Change, the derived Lot Matches, the realized figures, and, when the exit closed the Trade, its
// Terminal Disposition and Close Reason, with the outcome of each reflection.
export function ExitReceipt({ result, timeZone, closeReasons, onDismiss }: ExitReceiptProps) {
  const Title = onDismiss ? CardTitle : PageTitle;
  // The receipt replaces the form in place, so focus moves to its heading when it appears.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const { receipt, postCommit } = result;
  const { trade, derivation, closeReview } = postCommit;
  const savedId = receipt.createdFactIds[0]!;
  const saved = trade.positionChanges.find((c) => c.factId === savedId)!;
  const executions = new Map(trade.positionChanges.flatMap((c) => c.executions.map((e) => [e.factId, e] as const)));
  const closed = trade.storedLifecycle === 'Closed';
  const closeReason = trade.closeReason?.closeReasonId;
  const exitMessage = reflectionMessage(postCommit.reflection);
  const closeMessage = closeReview && closeReviewMessage(closeReview);
  // The coordinator classifies each owed item as the Review does (A327): one the Review asks for now says so, and one due in
  // the Review after next says so.
  const when = (classification: DueClassification | undefined, preposition: string) =>
    classification === 'Due' ? 'now' : `${preposition} ${classification === 'DueInReviewAfterNext' ? 'the Review after next' : 'the next Review'}`;
  const { dueIn } = postCommit;
  const at = (executionId: string) => {
    const execution = executions.get(executionId)!;
    return `${price(execution.price)} on ${localTime(execution.economicTime, timeZone)}`;
  };
  // An earlier-dated exit (P23) changes matches of other exits: a match that was revised or removed
  // always belonged to an earlier derivation, and a created one belongs to another exit when its
  // disposing Execution is not one of this Position Change's. A plain exit only creates its own.
  const ownExecutions = new Set(saved.executions.map((e) => e.factId));
  const { lotMatchChanges, realizedToDate } = receipt;
  const disclosed = lotMatchChanges.some((c) => c.kind !== 'Created' || !ownExecutions.has(c.disposingExecutionId));
  const leg = trade.plan.legs[0];
  const option = leg?.instrument.kind === 'Option';
  const optionSide = option ? leg.side : undefined;
  const matchQuantity = (amount: Rational | null) => (amount === null ? '—' : quantity(amount));

  return (
    <section className="card" aria-labelledby="receipt-heading">
      <Title id="receipt-heading" ref={headingRef} tabIndex={-1}>
        Exit recorded
      </Title>
      <section aria-labelledby="saved-change-heading">
        <h2 id="saved-change-heading">
          Position Change at <span className="nowrap">{localTime(saved.economicTime, timeZone)}</span>
        </h2>
        <ul className="executions">
          {saved.executions.map((e) => (
            <li key={e.factId} className="execution-line">
              <span className="execution-what">{executionWhat(e, derivation.executionEffects[e.factId], timeZone)}</span>{' '}
              <span className="execution-price number">{`@ ${price(e.price)}`}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="lot-matches-heading">
        <h2 id="lot-matches-heading">Lot Matches</h2>
        <div className="table-scroll" role="region" aria-label="Matched lots" tabIndex={0}>
          <LotMatchesTable
            caption="Lot Matches"
            rows={derivation.lotMatches.map((match, index) => ({ ...match, realized: derivation.lotMatchResults[index]!.realized }))}
            executions={trade.positionChanges.flatMap((c) => c.executions)}
            timeZone={timeZone}
            option={option}
          />
        </div>
      </section>
      {disclosed && (
        <section aria-labelledby="changed-matches-heading">
          <h2 id="changed-matches-heading">Changed Lot Matches</h2>
          <p>
            {option
              ? 'This exit is dated before a later recorded change, so the closing Executions are matched to the opening ones again in order. The matches that changed:'
              : 'This exit is dated before a later recorded change, so the sales are matched to the purchases again in order. The matches that changed:'}
          </p>
          <div className="table-scroll" role="region" aria-label="Changed matched lots" tabIndex={0}>
            <table aria-label="Changed Lot Matches">
              <thead>
                <tr>
                  <th scope="col">Change</th>
                  <th scope="col">{option ? 'Opened' : 'Bought'}</th>
                  <th scope="col">{option ? 'Closed' : 'Sold'}</th>
                  <th scope="col">Quantity before</th>
                  <th scope="col">Quantity after</th>
                </tr>
              </thead>
              <tbody>
                {lotMatchChanges.map((change) => (
                  <tr key={`${change.openingExecutionId}|${change.disposingExecutionId}`}>
                    <td>{change.kind}</td>
                    <td>{at(change.openingExecutionId)}</td>
                    <td>{at(change.disposingExecutionId)}</td>
                    <td className="number">{matchQuantity(change.quantity.before)}</td>
                    <td className="number">{matchQuantity(change.quantity.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl>
            <dt>Realized to date before</dt>
            <dd className="number">{signed(money)(realizedToDate.before)}</dd>
            <dt>Realized to date after</dt>
            <dd className="number">{signed(money)(realizedToDate.after)}</dd>
          </dl>
        </section>
      )}
      <section aria-labelledby="exit-result-heading">
        <h2 id="exit-result-heading">Result</h2>
        <dl>
          <dt>Lifecycle</dt>
          <dd>{trade.storedLifecycle}</dd>
          <dt>{closed ? 'Realized P&L' : 'Realized to date'}</dt>
          <dd className="number">{signed(money)(derivation.realizedToDate)}</dd>
          {closed && (
            <>
              <dt>Realized R</dt>
              <dd className="number">{calculation(derivation.realizedR, signed(rMultiple))}</dd>
              <dt>Terminal Disposition</dt>
              <dd>{calculation(derivation.terminalDisposition, optionSide ? (mechanisms) => closedViaOption(optionSide, mechanisms) : closedViaSale)}</dd>
              {closeReason !== undefined && (
                <>
                  <dt>Close Reason</dt>
                  <dd>{closeReasons.find((r) => r.id === closeReason)?.label ?? closeReason}</dd>
                </>
              )}
            </>
          )}
        </dl>
        {exitMessage && <p>{exitMessage}</p>}
        {closeReview?.kind === 'Debt' && closed && <p>{`Recorded. ${trade.plan.underlying} is closed. Its Close Review is due ${when(dueIn?.closeReview, 'in')}.`}</p>}
        {postCommit.reflection.kind === 'Debt' && postCommit.reflection.debt.requires?.includes('PlanDepartureReason') && <p>{`${closeReview?.kind === 'Debt' && closed ? '' : 'Recorded. '}Why you left the Plan is owed ${when(dueIn?.reflection, 'at')}.`}</p>}
        {postCommit.reflection.kind === 'Debt' && <Badge tone="warning">Reflection owed</Badge>}
        {closeMessage && <p>{closeMessage}</p>}
        {closeReview?.kind === 'Debt' && <Badge tone="warning">Close Review owed</Badge>}
      </section>
      {onDismiss ? (
        <button type="button" className="pill primary" onClick={onDismiss}>
          Back to the Review
        </button>
      ) : (
        <Link className="pill primary" to={`/trades/${receipt.tradeId}`}>
          Back to the Trade
        </Link>
      )}
    </section>
  );
}
