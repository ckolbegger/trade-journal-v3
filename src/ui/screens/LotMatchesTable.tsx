import type { CalculationResult, ExecutionFact } from '../../app/types.ts';
import type { Rational } from '../../domain/values/index.ts';
import { instrumentLabel } from '../calculation-words.ts';
import { calculation, signed } from '../figures.ts';
import { decimalMoney as price, localTime, money, quantity } from '../format.ts';

export interface LotMatchRow {
  readonly openingExecutionId: string;
  readonly disposingExecutionId: string;
  readonly quantity: Rational;
  readonly realized: CalculationResult<Rational>;
}

// The derived Lot Matches: each purchase and sale named by its price and time, the matched
// quantity, and the realized amount, rounded to cents for display (A80).
export function LotMatchesTable({
  rows,
  executions,
  settlements = [],
  timeZone,
  caption,
  describedBy,
}: {
  readonly rows: readonly LotMatchRow[];
  readonly executions: readonly ExecutionFact[];
  // The Expirations that disposed Lots: a Lot Match's disposing fact is one of these or an Execution.
  readonly settlements?: readonly { readonly factId: string; readonly economicTime: string }[];
  readonly timeZone: string;
  // Names the table where its section does not (the Detail's scroll region).
  readonly caption?: string;
  // The id of a note that describes the table, so a screen reader announces it with the table.
  readonly describedBy?: string;
}) {
  const instrumentOf = (executionId: string) => executions.find((e) => e.factId === executionId)!.instrument;
  // Matches of options are headed Opened and Closed (row 20.13); a stock's Bought and Sold.
  const option = rows.some((match) => instrumentOf(match.openingExecutionId).kind === 'Option');
  const at = (executionId: string) => {
    // A Lot an Expiration disposed names the settlement time and no price (row 21.15).
    const settlement = settlements.find((s) => s.factId === executionId);
    if (settlement) return `Expired on ${localTime(settlement.economicTime, timeZone)}`;
    const execution = executions.find((e) => e.factId === executionId)!;
    return `${price(execution.price)} on ${localTime(execution.economicTime, timeZone)}`;
  };
  return (
    <table aria-describedby={describedBy}>
      {caption !== undefined && <caption>{caption}</caption>}
      <thead>
        <tr>
          <th scope="col">Instrument</th>
          <th scope="col">{option ? 'Opened' : 'Bought'}</th>
          <th scope="col">{option ? 'Closed' : 'Sold'}</th>
          <th scope="col" className="number">
            Quantity
          </th>
          <th scope="col" className="number">
            Realized
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((match) => (
          <tr key={`${match.openingExecutionId}|${match.disposingExecutionId}`}>
            <td className="nowrap">{instrumentLabel(instrumentOf(match.openingExecutionId), timeZone)}</td>
            <td className="nowrap">{at(match.openingExecutionId)}</td>
            <td className="nowrap">{at(match.disposingExecutionId)}</td>
            <td className="number nowrap">{quantity(match.quantity)}</td>
            <td className="number nowrap">{calculation(match.realized, signed(money))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
