# Verdicts: r-print

Status: exhausted (Neon v2 out of output on thinking; no answer used) | Cost: $0.00

Reviewer and verifier: NCUT-b11, against the read-only tree at fb02f4a4 (packages/engine/src/sql/bind.ts read whole for the r-bind slices).

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | Precedence (print.ts levels: or < and < not < is < compare < between < other < add < mul < collate < negate < cast < atom) matches PostgreSQL's table; comparisons non-associative (both sides wrapTighter), OPERATOR(schema.op) at 'any other operator', BETWEEN's low bound wrapped below COLLATE, IS TRUE over a parenthesized non-atom, unary minus never printed as `--`. The operator list holds no `^` (the one operator above `* /`). Literals other than a nonnegative int4 and booleans print typed; negative numbers parenthesized; -0, NaN and infinities are floatSpecial, quoted. |
| 2 | Holds | Identifiers via quoteIdent (quotes doubled), strings via quoteString (only `'` special; PostgreSQL 19 reads every standard string conforming) or E'' escapeString (backslash doubled, controls and separators as escapes); bit strings X'' over hex digits only; user data travels as typed placeholders, never in text; advice identifiers quoted per pgpa_scanner. |
| 3 | Holds | passedThrough folds only an outer core of no WHERE/GROUP/HAVING/DISTINCT ON over one derived table whose query is one clause-free core of no DISTINCT/GROUP/HAVING; an inner target read twice must be a column or literal; an unread computed target is dropped only where no inner target computes (call/sublink), so an aggregate's one row and an SRF's rows stay; placeholder and VOLATILE targets keep their order (sequenced). |

## Findings

No finding: every question holds (mechanisms above).
