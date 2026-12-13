# Verdicts: t-numeric

Status: exhausted (v2 exhausted at length, no Neon answer; reviewed by NCUT-b04 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | normalizeNumeric rounds half away to the typmod scale (round_var), negative scales included, then refuses /units/ >= 10^p as apply_typmod; parseNumeric refuses rather than rounds a caller's value (numericScale); exponent bound PG_INT32_MAX/2 as set_var_from_str; toReal = dtof (fround, overflow/underflow refused); money from numeric rounds half away into int64 as numeric_cash; int2/int4/int8 range-checked. NaN at numeric(p,0) is refused where PostgreSQL stores it: by design, its host value is a bigint and its column carries the <> NaN CHECK. |
| 2 | Holds | Numeric has one form (trailing zeros dropped, -0 is 0, exponent folded): '1.50', '1.5E0', '15e-1' are one value; fromOutput trims numeric_out's display scale; floats keep -0 as a value with keyText folding -0 to 0 for keys, as float8eq holds them equal; money is its minor-unit count. |
| 3 | Holds | Every Numeric is within numeric's format (#fromSignificant refuses > numericMaxIntegerDigits or > NUMERIC_DSCALE_MAX by value); typmod and bound checks are exact at the host door and mirrored by the column CHECKs (physical/numeric/storage.ts); float4 values are binary32-exact so float4in reads the same value. |

## Findings

None: every question Holds on the code read (see the table).
