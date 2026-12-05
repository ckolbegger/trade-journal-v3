# D10 prefactor tech debt

Style-only ocr findings and low critic defects, one row each; reviewed with the user after the gate.

| Source | Kind | Item |
|---|---|---|
| ocr of T10P.2 (`681e7336`) | style | `src/domain/trade-analysis/derive.ts:714`: `contractStatusOf` nests a ternary (PastExpiration, DueToday, Live); explicit branches would read more plainly. Behaviour correct. |
