# Verdicts: mig-drift
Status: exhausted (Neon v2 used up its budget on thinking and gave no answer) | Cost: $0.00

Neon answers used: none. Every question was answered by the verifier against origin/main fb02f4a4.

## Questions

| Q | Answer | Mechanism / finding |
|---|---|---|
| 1 | Breaks (OPEN) | Most objects are covered. Relations, columns, constraints (validity included), indexes (indisvalid), triggers (enabled state), policies, rules, statistics and types are described through PostgreSQL's own deparse, together with the owner. String-bodied functions are described by their header plus the SHA-256 of prosrc (sourcesQuery). Every login's and role's attributes, settings, privileges (PUBLIC's included, through has_*_privilege), memberships, members and policies are judged on every run. The proofs are sound: a proven object's digest covers every fact it owns, including extra indexes or triggers on its table, so any edit leaves it unproven and compared. Two documented gaps let a real difference pass. own-1: an IMMUTABLE constant with an SQL body is described only by its owner and result type, so a hand-replaced body (or its SECURITY, SET, STRICT and PARALLEL clauses) passes. own-2: a grant on an installation object to a role the snapshot does not create is not drift. |
| 2 | Holds | Facts are keyed by quote_ident names, columns by name, not by attnum, and statistics columns by name. PL/pgSQL headers are cut by the deparser's own dollar-tag rule (plpgsqlHeader). The scratch schema is renamed back through quote_ident text. Both sides are deparsed by the same server under the closed search path. Proofs are keyed to the server environment digest, so a server change re-replays instead of reporting false drift. |
| 3 | Holds | Only the judged schemas are read (the installed schema, schemas the manifest creates, and role view schemas). Extension members are excluded (notExtensionMember). A fact owned by no manifest object is always compared, so an extra object inside the installation is `unexpected`. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---|---|---|---|---|
| own-1 | A constant's body (IMMUTABLE, SQL-standard body) is never compared, so a hand-replaced constant passes the drift check | OPEN | data | drift.ts descriptionRead, function arm: `provolatile = 'i' AND prosrc = ''` gives only "constant returning <type>" plus the owner. pg_get_functiondef is never read for these. No read anywhere touches prosqlbody. The snapshot records a constant by its header alone (snapshot/recorded.ts), and the replay installs a stub. A `CREATE OR REPLACE FUNCTION <constant>() ... IMMUTABLE RETURN <other value>` by the owner leaves both description and proof unchanged, and Dbs then serve the edited closed content. | Owner decision |
| own-2 | A grant on an installation object to a role outside the snapshot is not drift | OPEN | security | drift.ts header: "A grant to a role the snapshot does not create is not drift, unless it makes that role a member of a login or theory role". privilegesQuery judges only the snapshot's roles, plus PUBLIC through them. `GRANT SELECT ON <learner table> TO reporting` is never reported. | Owner decision |

## own-1 (OPEN): constants' bodies are not judged

**Evidence.** packages/grizzle/src/adapter/admission/drift.ts, the pg_proc arm of descriptionRead: `CASE WHEN provolatile = 'i' AND NOT (prosrc <> '') THEN 'constant returning ' || format_type(prorettype, -1) ...`. sourcesQuery reads only string-bodied functions. packages/engine/src/deploy/snapshot/recorded.ts: a constant is recorded by its header, "so no constant's content, whole or packed, is ever replayed". The design premise is that "its key already says what it holds" (the name digests the content). That holds only while nobody replaces the function in place.

**Options.**
- A: Keep it as it is. Replaying a closed relation's packed content costs the drift check kilobytes to megabytes per constant, and the check trusts that the name equals the content. Cost: an out-of-band edit of closed content (QTI items, rosters) is invisible to `grizzle migrate` and `grizzle drift`.
- B: Describe a constant by `sha256(pg_get_function_sqlbody(oid))`, plus prosecdef, proconfig, proisstrict and proparallel, and make the expected side known. Either record that digest in the proofs at install, after one full replay of the constant (paid once, then proven), or have generate record the server-independent canonical body digest and compare it with a canonical digest computed on the server. Cost: one replay of each constant on its first check, or a canonicalization the server must reproduce.

## own-2 (OPEN): grants to roles outside the snapshot are not drift

**Options.**
- A: Keep it as it is. The installation's tables may then be granted to operator roles (reporting, backups) without blocking a deploy, at the cost of learner-data access that the drift check never reports.
- B: Report every ACL entry on every installation object whose grantee is not a snapshot role and not the owner (aclexplode over relacl, proacl, typacl and nspacl of the judged schemas). Cost: every operator grant must then be declared in the schema, or the deploy is blocked.
