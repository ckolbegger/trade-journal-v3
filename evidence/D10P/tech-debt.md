# D10 prefactor tech debt

Style-only ocr findings and low critic defects, one row each; reviewed with the user after the gate.

| Source | Kind | Item |
|---|---|---|
| ocr of T10P.2 (`681e7336`) | style | `src/domain/trade-analysis/derive.ts:714`: `contractStatusOf` nests a ternary (PastExpiration, DueToday, Live); explicit branches would read more plainly. Behaviour correct. |
| ocr of T10P.7 (`f4f13c46`) | style | `src/ui/screens/execution-line.ts:13`: the role nests a ternary (no effect, Opens, Closes); an explicit conditional would read more plainly. Behaviour correct. |
| T10P.12 subagent (`e593384c`) | style | Two unit test names in `src/domain/trade-analysis` still say "coverage NotCovered" while they assert the Instrument entry's `OutsideCoverage`; rename. |
