# Verdicts: r-codec
Status: none (v2 exhausted) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism or finding |
|---|---|---|
| 1 | Holds | Every column is cast to text by the outermost SELECT and converted per carrier (values/convert.ts): int8/exactInteger by BigInt, numeric by Numeric.fromOutput (trailing zeros dropped, sign kept), floats exactly with -0 kept (float.ts), money via money::numeric at scale 2, ranges by range_out split, variants by record_out (values/record.ts handles quotes, doubled quotes and backslashes), bytes assembled from base64url chunks into a fresh array per value (delivery.ts assembleChunks, ordered by ord). Instants are int8 microseconds. |
| 2 | Holds | By design a result text is PostgreSQL's own output of grizzle's SQL and is not re-checked (codec/fault.ts); malformed input frames are refused on the encode side (byteaArray rechecks each value's digest and length, binaryArray bounds by messageMaxBytes). begunRows' partial assembly is used only by test support (test/support/oracle/runner.ts). |
| 3 | Holds | A relation's placeholders write column `part` of the spec's columns from facts keyed by field name (recordset.ts placeholderOf, normalArray, memberArray); rows are built by rowOf in the same column order. arrayTexts, whose short-row break could misalign, has no production caller. |

## Findings

No finding: none from Neon (v2 exhausted) and none of my own survived verification.
