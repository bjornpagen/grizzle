# Verdicts: mig-format
Status: exhausted (Neon v2 used up its budget on thinking and gave no answer) | Cost: $0.00

Neon answers used: none. Every question was answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Holds | core/format.ts::formatOf records `<artifactFormat>:<shape digest>` for each formatted file, and a file of any other format, or of none, is refused before it is read (formatRefusal; input.ts ownMeta, `metaFormat`). meta.json has one fixed format (crossing.ts metaFormat) that no crossing rewrites, and an applied meta.json is held by its digest in the ledger. A snapshot.json of an older format is read only by `grizzle generate` through the declared crossing chain (crossingFrom → crossed), per AGENTS.md "Format crossings carry the data" (2026-12-09). Each step rewrites AST nodes matched by their own `kind` and members. Closed content reaches the record as typed literal nodes, and NULL content is banned, so no step's pattern (for example nullLiteralsAbsent, offsetZeroIsBarrier) can match a content value. A step that cannot carry a record refuses it (performHoldsItsCore, casesByKind). |
| 2 | Holds | core/fingerprint.ts::digest is SHA-256 over `<canonical format>\n<domain>\n<canonical text>`, the domain one of the compiler's own and well formed. identityDigest is a Merkle construction whose container tokens are tagged strings that no plain string writes as (canonical.ts escapes a leading `~`). Its cache of frozen containers is keyed by object identity under one EncodeOptions. Equal digests therefore mean equal canonical text, SHA-256 collisions aside. core/seal.ts is AES-256-GCM with the full 16-byte tag read from fixed offsets. A forged or truncated sealed text fails authentication (open returns undefined). |
| 3 | Holds | No installation content is "sealed" in the database. physical/ddl/seal.ts is the sealed-unit founding seal: each key is founded by the 64-bit top-level xid (pg_current_xact_id) through a founding table's PK, which no other transaction can hold. The database's admission of content is the snapshot guard: the head's target equals the Db's snapshot fingerprint, which is the content digest above (physical/ddl/ledger.ts snapshotGuardDdl). Another installation's content has another fingerprint, its schema identifiers among it. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| - | none | - | - | - | - |
