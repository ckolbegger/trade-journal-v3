# Texts: screen words D10 changes, and every test that quotes them

Taken at `de5a6138` (branch `claude-opus-5.5`), 2026-12-06, by the D10 drafting session. Each block is one command and its whole output.

## W111 "Expired worth nothing: enter 0."

```sh
grep -rn 'Expired worth nothing' src e2e tests
```

4 lines.

```text
src/ui/screens/MarksStep.test.tsx:334:  it('should say "Expired worth nothing: enter 0." on a day a contract expires', async () => {
src/ui/screens/MarksStep.test.tsx:336:    expect(within(await marksPanel()).queryByText(/Expired worth nothing/)).toBeNull();
src/ui/screens/MarksStep.test.tsx:341:    expect(within(await marksPanel()).getByText('Expired worth nothing: enter 0.')).toBeTruthy();
src/ui/screens/MarksStep.tsx:660:      {walkedTrades.some((trade) => trade.expiresOnReviewDate) && <p>Expired worth nothing: enter 0.</p>}
```

## Entry cell "x of y" and Entry Quality "of ... entered"

```sh
grep -rn -e 'of ${planned} entered' -e 'entryStatus} · ' src
```

2 lines.

```text
src/ui/screens/TradeList.tsx:190:      derived ? `${derived.entryStatus} · ${quantity(derived.openQuantity)} of ${quantity(item.plannedQuantity)}` : NOT_AVAILABLE,
src/ui/screens/TradeList.tsx:312:                <td>{derived ? `${derived.entryStatus} · ${quantity(derived.openQuantity)} of ${quantity(item.plannedQuantity)}` : NOT_AVAILABLE}</td>
```

## Tests quoting a negative planned or held quantity

```sh
grep -rn -e "of -[0-9]" -e "of −[0-9]" -e "Resolved · -" -e "Entering · -" -e "Resolved · −" -e "Entering · −" e2e tests src
```

4 lines.

```text
src/domain/trade-analysis/replay-estimates.test.ts:59:  it("should split R-CORV-D's Mon 11-09 change of −0.95 a share into −0.19 from CORV, −0.32 from time and −0.44 from volatility", () => {
src/domain/trade-analysis/plan-option.test.ts:108:  it('should accept O-P (1R $150, reward $350, ratio 7/3) with its Stop above its Target, and O-S as a short leg of -2 (1R $360, reward $240, ratio 2/3) whose risk comes from its Stop value at expiration 3.00 above the credit, and reject an O-S Stop at 44.00 above the breakeven 43.80 with NoPositiveRisk', () => {
src/domain/trade-analysis/outcomes.test.ts:41:  it('should give R-AXIO-U on Mon 11-02 a result of -300.00 at the Stop and +600.00 at the Target, for the 100 shares held', () => {
src/domain/trade-analysis/outcomes.test.ts:72:  it('should give a result at the Worst case of -5,000.00 for R-AXIO-U on Mon 11-02 and -33,936.00 for R-DALE-D on Mon 11-09', () => {
```

## Tests quoting "Settlement Due:" with one contract

```sh
grep -rln 'Settlement Due' e2e tests src | grep -e test -e spec
```

60 lines.

```text
e2e/d10p/meter-due.spec.ts
e2e/d10p/held-reading.spec.ts
e2e/d8p/states.spec.ts
e2e/d8p/settlement-due-replay.spec.ts
e2e/d8p/journal-final-session.spec.ts
e2e/d9/open-list.spec.ts
e2e/d9ar/states.spec.ts
e2e/d7/runtime-failure.spec.ts
e2e/d7/settlement-due.spec.ts
e2e/d7/responsive-a11y.spec.ts
e2e/d8r/states.spec.ts
e2e/d8r/responsive-a11y.spec.ts
tests/integration/d10p/expiration-line.test.ts
tests/integration/d10p/held-reading.test.ts
tests/integration/d8p/detail.test.ts
tests/integration/d7s/support.ts
tests/integration/d9/lifetime.test.ts
tests/integration/d7/query-count.test.ts
tests/integration/d7/settlement-due.test.ts
tests/integration/d7/review.test.ts
tests/integration/d7/rebuild.test.ts
tests/integration/d8r/settlement.test.ts
tests/integration/d8r/support.ts
tests/integration/d8r/query-count.test.ts
tests/integration/d7sp/trade-detail-finished.test.ts
tests/integration/d95/expiration-reason.test.ts
tests/integration/d95/settle-later.test.ts
tests/integration/d95/support.ts
tests/integration/d95/open-order.test.ts
tests/integration/d95/not-writable.test.ts
tests/support/option-detail-fixtures.ts
src/ui/cockpit/rail/pnl.props.test.tsx
src/ui/calculation-words.test.ts
src/ui/cockpit/rail/needs-you.props.test.tsx
src/ui/cockpit/drawers/position.props.test.tsx
src/ui/cockpit/drawers/today.props.test.ts
src/ui/screens/ReviewSettlement.test.tsx
src/ui/screens/TradeListOptions.test.tsx
src/ui/cockpit/drawers/payoff.test.tsx
src/ui/cockpit/drawers/plan-risk.test.tsx
src/ui/screens/ReviewOptionMarks.test.tsx
src/ui/screens/trade-detail/Cockpit.test.tsx
src/ui/screens/ReviewExpiration.test.tsx
src/ui/screens/TradeList.test.tsx
src/ui/screens/trade-detail/SettlementDue.test.tsx
src/ui/screens/trade-detail/Placed.test.tsx
src/ui/screens/trade-detail/Payoff.test.tsx
src/coordinators/daily-review/order.test.ts
src/ui/screens/TradeDetail.test.tsx
src/coordinators/valuation/held.test.ts
src/coordinators/daily-review/settlement.test.ts
src/app/bench-generator.test.ts
src/coordinators/daily-review/day.test.ts
src/coordinators/daily-review/settle-later.test.ts
src/coordinators/trade-views/replay-trade.test.ts
src/coordinators/trade-views/provisional.test.ts
src/coordinators/daily-review/decisions.test.ts
src/coordinators/trade-views/option-views.test.ts
src/domain/trade-analysis/evaluate-observations.test.ts
src/domain/trade-analysis/evaluate-option.test.ts
```

## VariantNotInstalled texts on screen

```sh
grep -rn -e 'not installed' -e 'VariantNotInstalled' src/ui
```

1 lines.

```text
src/ui/price-data/PriceDataView.tsx:78:      setProblem(result.issues.some((issue) => issue.code === 'KeyRequired') ? 'Enter your API key.' : 'This pricing provider is not installed.');
```

## Expiration form one-contract texts

```sh
grep -rn -e 'Record expiration' src/ui/screens/ExpirationForm.tsx src/ui/screens/ReviewSettlement.tsx
```

2 lines.

```text
src/ui/screens/ReviewSettlement.tsx:166:              Record expiration
src/ui/screens/ReviewSettlement.tsx:209:            }} askWhy={opened === 'why'} submitLabel={opened === 'why' ? 'Record expiration anyway' : 'Record expiration'} />
```
