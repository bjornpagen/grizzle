# Verdicts: t-values-rest

Status: exhausted (v2 exhausted at length, no Neon answer; reviewed by NCUT-b04 alone) | Neon answers used: none | Cost: $0.00

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | uuid: lowercase 8-4-4-4-12 only, = uuid_out; uuidIn mirrors string_to_uuid (hyphen after each 4 digits, braces). inet/cidr: a line-for-line port of pg_inet_net_pton/inet_net_ntop with cidr host-bit refusal, the host value as inet_out/cidr_out prints it. bytes: the caller's array, checked against its SHA-256 at serialization; sha256: 32 bytes; ranges: start < end, half-open, PostgreSQL's canonical text; vector: copied, finite, -0 written 0 (pgvector equality); records: record_out attribute parse. |
| 2 | Holds | Identity is the canonical text per carrier (identity.ts canonicalTexts); keyText folds float -0/+0 as PostgreSQL equality does; bytes identity is SHA-256 with an in-write collision refusal (byteaCollision); uuid case folded at admission. The documented vector-norm rounding near the cosine bounds (pgvector -fassociative-math) can differ host vs CHECK at the bound: known and documented, the CHECK the authority. |
| 3 | Holds | Each carrier's admitter refuses malformed input (uuidSyntax, inetSyntax/cidrSyntax with ASCII/NUL refusal, byteaType/Length incl. detached buffers, rangeType/Endpoint, vectorDimensions/NonFinite); base64 wire input reads only RFC 4648's one spelling (grizzle-text base64Bytes round-trip check). |

## Findings

None: every question Holds on the code read (see the table).
