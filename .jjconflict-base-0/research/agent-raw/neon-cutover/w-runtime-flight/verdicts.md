# Verdicts: w-runtime-flight
Status: v2 done (stop; Q1-Q3 Undecided, 4 Also seen) | Cost: $0.96

## Questions

| Q | Answer | Mechanism / finding |
|---|--------|---------------------|
| 1 | Holds | The subject only builds texts and nets rows; the framing is adapter/wire/batch.ts: BEGIN and COMMIT/ROLLBACK are simple Queries around the statements in one pipeline, so after a refused statement the server answers 25P02 to every later one and COMMIT answers ROLLBACK; settledEnd reports a COMMIT answered by anything but COMMIT as CommitLost (CommitUnknown), never committed. Shares (runFramedFlights) roll back alone on any refused flight. Neon's Undecided is answered: Holds. |
| 2 | Holds | No flight is bound from an earlier flight's rows: shares are bound from the call's own facts (apply/shares.ts drawShares, run.ts shareFlights), `read` only accumulates counts; runWrite's second attempt and both diagnoses resend statements bound on the host; carriers live as transaction-local settings in the same transaction. (A shared call's carried delta read-back is wrong for another reason: w-adapter-apply#own-1.) |
| 3 | Holds | Every Execute asks for every row (wire/batch.ts bindFrame: "its Execute of every row", rowLimit 0); a statement's rows count only with its CommandComplete; a cut statement's executions' rows are concatenated in order before interpretRows (run.ts rowsByStatement); steps.ts partRows routes rows by tag, riders' tags read separately. |

## Findings

| # | Finding | Verdict | Severity | Check & Evidence | Disposition |
|---|---------|---------|----------|------------------|-------------|
| neon-A1 | net.ts countOf breaks added − deleted = |R'| − |R| for put/delete/insert and delete/put at a stored key | DISPROVED | other | The counts are per-stratum attributions by rule, not a cardinality identity: countOf's doc and the brute-force oracle test/support/oracle/delta.ts (lines 76-86) state exactly these cases ("a fact put, deleted and inserted again counts under the insert that made it present last"; a delete removal always counts deleted, a put at a held key counts put). No repo invariant states the identity. | Drop |
| neon-A2 | relationChange returns the shared module-level `noChange` map | DISPROVED | other | relationChange's one caller is outcomeCounts → countOf, which only iterates it (net.ts); addInto mutates only `first`, never noChange. No mutator reaches it. | Drop |
| neon-A3 | splitAddition maps a caller's member array outside hostRead (throwing Proxy/getter, sparse array) | PROVED | other | addition.ts::splitAddition: factRecord copies the fact inside hostRead, but `list.map` over the count field's array runs outside it; a sparse array (`ms: new Array(2)`) keeps its holes through `slots` and the `built` map, and levelOrder then pushes `{node: undefined}` and reads `undefined.families`: a TypeError crash instead of a factShape refusal. Only an unusual host value reaches it; no stored data is affected. | Record |
| neon-A4 | hostNodes copies decode's un-remapped `g.family` into HostNode | DISPROVED | other | fill.ts familyOf resolves a HostNode's family through `byKey.get(familyKey(id))`, the owner/count string, never object identity, and keptReadings re-keys by the same familyKey (decoded.ts); decode's FamilyName and the write's name the same key. | Drop |

## neon-A3 (PROVED, other)

**Evidence.** packages/engine/src/runtime/write/addition.ts::splitAddition: `const list = members; const slots = list.map(...)` outside hostRead; `g.members.map(m => defined(built[m], ...))` keeps holes; levelOrder (same file) iterates `for (const m of g.members)` and pushes undefined nodes, then reads `next.node.families`.

**Fix.** Read each count field's array once inside hostRead by index (`Array.from({length}, (_, i) => list[i])` under hostRead, an absent element refused as factShape at its path), so the walk only ever sees a dense, frozen array it copied.

**Witness sketch.** A unit test of additionSplitter over a fact whose count field is `new Array(2)` and one whose array is a Proxy with a throwing `map`: both answer factShape at the count's path. Red at main (TypeError).
