# Verdicts: mig-domains

Status: exhausted (v2 exhausted at length, no Neon answer; reviewed by NCUT-b04 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks | Text normal form only: no column or domain CHECK holds NFC, so the database admits text the host refuses (t-text-nfc#own-1, reported there once). NUL/surrogates: unstorable in PostgreSQL either way. Numeric: integerNumeric (<> NaN), exactNumeric (scale() = s, refusing NaN/inf) and boundedNumeric (min_scale/abs) match the host's parseNumeric/withinBound/integerNumeric exactly; the host is stricter only where it refuses to round (by design, 'never rounds'). Ranges/closed subsets mirror admitRange/admitSubsetHandle. |
| 2 | Holds | sql/print.ts spellingOf: text quoted by quoteString (PostgreSQL 19 reads every string standard-conforming), decimals bare from Numeric's one text (no exponent) or quoted specials, negatives parenthesized and cast, floats quoted as shortest round-trip with -0/NaN/inf as floatSpecial, bits as X'hex'; each re-reads as the same value. |
| 3 | Holds | Closed content is installed as pack constants (IMMUTABLE functions) and domains owned by the installation; served roles get EXECUTE/USAGE only, so they read through the functions and cannot alter them; physical/ddl/literal.ts makes `grizzle check` refuse an edited pack literal whose elements do not digest to its stated content (PackFault content/layout/rows). |

## Findings

None: every question Holds on the code read (see the table).

## Notes

No separate finding: Q1's break is t-text-nfc#own-1 (the missing NFC storage form belongs in column-checks.ts forms, this slice's file).
