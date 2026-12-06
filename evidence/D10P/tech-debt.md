# D10 prefactor tech debt

Style-only ocr findings and low critic defects, one row each; reviewed with the user after the gate.

| Source | Kind | Item |
|---|---|---|
| ocr of T10P.2 (`681e7336`) | style | `src/domain/trade-analysis/derive.ts:714`: `contractStatusOf` nests a ternary (PastExpiration, DueToday, Live); explicit branches would read more plainly. Behaviour correct. |
| ocr of T10P.7 (`f4f13c46`) | style | `src/ui/screens/execution-line.ts:13`: the role nests a ternary (no effect, Opens, Closes); an explicit conditional would read more plainly. Behaviour correct. |
| T10P.12 subagent (`e593384c`) | style | Two unit test names in `src/domain/trade-analysis` still say "coverage NotCovered" while they assert the Instrument entry's `OutsideCoverage`; rename. |
| main session, T10P.15 (`6d67f3fb`) | style | `src/coordinators/trade-views/provisional.test.ts`: the case "should give one evaluation as both current and marks with no Provisional Prices (O-C3 on Mon Marks)" runs on that file's Long Call (2 contracts), not O-C3; drop "O-C3" from its name. |
| gate audit, T10P.23 (`0cc15d32`) | dead code, unused at `claude-opus-5.5-d11` | `src/domain/trade-analysis/evaluate.ts:85` (+445, 464, 473): a condition's `evidence.instrument` and `evidence.date`; only tests read them. **Before removing:** it takes about 4,100 lines from 16 saved snapshots, and `provisional.test.ts` (the reading dated today), `replay-series.test.ts` ("never an earlier date across a gap") and `evaluate-conditions.test.ts` use the evidence date to prove which date a condition was read at; that proof would need another way. |
| gate audit, T10P.23 (`0cc15d32`) | dead code, unused at `claude-opus-5.5-d11` | `src/coordinators/valuation/value-trade.ts:41` (+88, 91): the Unavailable valuation's `reason: 'FactsIncoherent'`, a single-variant tag nobody reads. |
| gate audit, T10P.23 (`0cc15d32`) | dead code, unused at `claude-opus-5.5-d11` | `src/ui/screens/trade-detail/words.ts:72`: `export type Evaluation`, referenced nowhere (`plan-risk.props.ts` and `now-box.props.ts` define their own). |
| gate audit, T10P.23 (`0cc15d32`) | dead code, unused at `claude-opus-5.5-d11` | `src/app/types.ts:60-64, 115` (and the `WorkspaceStatus` import at `:3`): `MigrationBlockedStatus`, `IntegrityBlockedStatus`, `IntegrityBlockedReason`, `TradeLifecycle`, referenced nowhere. |
| critic-1, T10P.23 (minor observation; same at `claude-opus-5.5-d11`) | wording | The Marks table's acknowledged-unavailable note names the valuation date, not the acknowledged session's: on Wed Oct 14 at 10:00, provisional, DEF's note reads "Mark acknowledged unavailable for DEF on Wed Oct 14: your acknowledgment, not a price" for Tue Oct 13's acknowledgment. |
| critic-1, T10P.23 (minor observation; same at the tag) | wording | The Open row repeats its figure while provisional with an older dated Mark: "+$99.00 · +0.50R Mon Oct 12 close +$99.00 · +0.50R · provisional"; "close" names a Mark. |
| critic-1, T10P.23 (minor observation; same at the tag) | order | The Replay's journal cards with the same time (a closing sale's Position Change Reflection and its owed Close Review, both 11:00) swap order between runs. |
