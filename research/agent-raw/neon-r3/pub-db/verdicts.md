# Verdicts: pub-db

Status: stop | Cost: $1.10 (1 attempt) | Verified against origin/main 9074d9dede

PROVED 12, DISPROVED 1, OPEN 3

| # | Finding | Verdict | Check & Evidence | Disposition |
|---|---------|---------|------------------|-------------|
| 1 | LiveSource.layer accepts a read-free login and provides a hollow LiveSourceService<Base> | OPEN | Duplicate of round 2 dup-live#9 (OPEN, owner decision). At origin/main 9074d9dede, pool/live.ts makeLiveSource returns `unsourced` for `source.kind === "none"` and its JSDoc says a read registered on it ends `failed`; LiveSourceConstructor.layer types the result LiveSourceService<LoginBase<L>> whatever L reads, so a read-free login's source satisfies a reading login's LiveOf of the same base and each live read fails at runtime (not LiveSourceMissing, which needs no service at all). ServedDbContext.subscriptions is the same registry. | Owner decision |
| 2 | recordedOf trusts unconstrained <L, R> over a login-erased served value and throws RecordsUnserved | PROVED | public/records.ts recordedOf<L, R extends AnyRecords>(served: Pick<ServedLogin<never>, "name" \| "file">, stem: R["name"]): neither type parameter is read off `served`, so any L and R (test/unit/served/records.fixtures.ts calls it with none, R inferred AnyRecords) type `facts`' RecordsInsert<L, R> over whatever layout the file holds; an unserved stem is `throw new RecordsUnserved(...)` from a function returning Recorded, not a typed failure; a malformed row in `facts` is `defect`. Re-exported publicly by packages/grizzle/src/runtime.ts (`export * from "#adapter/public/records.ts"`); RecordsUnserved is exported through public/errors.ts. Not in rounds 1 or 2. | Land |
| 3 | Public once and explain widen their error to the whole CallError | PROVED | types/db.ts OnceCall.once returns Effect<V, CallError> and ReadExplain/ChangeExplain Effect<..., CallError>, while the runtime types them narrower: db/handles.ts OnceCalls has once's error ShapeFailure<"list" \| "answeredList" \| "write"> and explainsOf maps every explain error through readCallError (FailureOf<"read">). engine live/events.ts failures/answers give each source its kinds (an answered read never `tokenExpired`, a read never `outsideWorld`/`commitUnknown`). handles.ts readCalls.once runs callEvents, no subscription, yet is typed ShapeFailure<"list"> (read+watch kinds), wider than the FailureOf<"read"> it can produce. public/db.ts exports neither ShapeFailure nor FailureOf. | Land |
| 4 | Every read and params-only change carries a mandatory `facts: {}` | OPEN | db/input.ts callInput reads exactly [params, facts] and windowedInput [params, facts, window]; handles.ts readInput, parseWindow and hostCallOf each call noFacts to refuse a non-empty `facts`. docs/reads-and-writes.md states the design: one record in process and over HTTP, `{ params, facts }`, both always present, `{}` where the program takes none. No settled decision or code rule decides it; the envelope already varies by kind (`window`). | Owner decision |
| 5 | Two write-outcome representations: ApplyOutcome (kind, rejections as values) and WriteOutcome (_tag, rejections as errors) | PROVED | types/db.ts ApplyOutcome is `kind: "accepted" \| "no-change" \| "invariant-rejected" \| "outside-world"`, built by adapter/outcomes/index.ts (ApplyOutcomeConstructor) and returned by changeApplication; handles.ts writtenOf translates each call into live WriteOutcome (`_tag: "accepted" \| "unchanged"`) and moves the two rejections into the error channel as CallError (outcomeReading). ApplyOutcome is not public (public/db.ts exports WriteOutcome only); its readers are adapter/apply/run.ts, live/call-error.ts, handles.ts, bench/write/support/writes.ts and about a dozen test supports (test/support/served-db.ts, oracle/write/run.ts, history/run.ts, worlds/execute/observe.ts, ...). One concept, two spellings and a shim per call. | Land |
| 6 | watch on writes but no stream on answered reads; internal `answer` vs `watch` | OPEN | handles.ts ServedCalls names a list's and a write's stream `watch` and an answered read's `answer`; handleCalls exposes `watch` on a write (writeCalls: outcome-or-error then end, from once) and nothing but once on an answered read; the HTTP handler (http/handler.ts) streams all three. MemberHandle's JSDoc drops watch from an answered read because no change wakes it, which holds of a write too. AnsweredListEvent is not exported from public/db.ts although EventOf resolves to it. A naming and surface choice no rule decides. | Owner decision |
| 7 | Db.open and Db.openMoved take one ServedRole type, so a moved file and a production file cross | PROVED | public/compile.ts compileServedMoved returns Effect<ServedLogin<L>, ServedRefusal>, the type compileServed returns, and types/db.ts gives Db.open and Db.openMoved the same `role: ServedRole<R, P>`. db/moved.ts's header states the two must not cross ("a production file ... is never a moved Db's, and a moved file is no production Db's"), enforced only per call, by the parameters refusing a missing instant. Both are public (@bjornpagen/grizzle/compile and /runtime). | Land |
| 8 | Db.open and DbConfig take optional `token?`, `attested?` and `verify?`, and a token with no verify is ignored | PROVED | types/db.ts TokenOptions is `{ readonly token?: string }` where the role reads no token, AttestedOptions `{ attested?: ... }` / `{ attested?: never }`, and types/layer.ts VerifyOf `{ readonly verify?: Verify }`: optional properties of public inputs, against CONTRIBUTING's Total records ("A public input has no optional property either"). db/served.ts dbClaims returns no facts when `check.kind === "none"`, so a token passed to Db.open on a layer built without verify is accepted and never verified. Neon's fail-open sub-claim is refuted: engine types/schema/world.ts ReadsToken is `[C] extends [never] ? false : true`, never `boolean` for a union, and ReadsAttested yields true for a union holding an attested role. | Land |
| 9 | DbConnection simulates its credential tag with `?: never`, rolePrefix is optional, PoolBounds is untagged | PROVED | types/layer.ts ConnectionTarget has `readonly rolePrefix?: string` (connection/config.ts parseRoleSpace tests `rolePrefix !== undefined`), an optional public input property against Total records. The four connection arms exclude credentials by `password?: never` / `bearer?: never`, and config.ts rebuilds the tag the input lacks (`{ kind: "password" } \| { kind: "bearer" }`, credentialSlot, faultAt(..., "credentialBeside")). PoolBounds = KeptPool \| ClosingPool is told apart by `Predicate.hasProperty(setting, "attach")`, a KeptPool-typed value admitting attach. Round 2 bnd-shell-inputs#2 fixed the pool's double read (edfc82868d), not its input shape. | Land |
| 10 | A read's explain and explainAnalyze return a list for its one statement | PROVED | served/explain.ts explainRead and explainReadAnalyzed plan `() => Result.succeed([statement])`, the one statement readStatement makes, and return ReadonlyArray<StatementPlan> / ReadonlyArray<ExecutedStatement>; types/db.ts ReadExplain states "the one statement its once sends" and types the result as a list. Reads are one statement by type (wire/batch.ts ReadFrame). | Land |
| 11 | The context-split tree of a ChangeSet's variants is declared five times, and WorkloadForm restates MemberForm | PROVED | db/workload.ts is not dead: served/login.ts, served/project.ts, test/support/served-reach.ts and test/unit/served/routes.fixtures.ts import it (the generate-side projection). But the same split on a context (`kind: "split", context, holding, lacking`) is declared in engine program/workload/change.ts Variants<E> and PreparedVariants, engine served/forms.ts ServedVariants, adapter/db/workload.ts ChangeVariants and adapter/served/load.ts LoadedVariants, each with its own leaf, and handles.ts variantOf walks one of them; WorkloadForm's read/paged/key/change arms restate engine served/forms.ts MemberForm<P>, which LoadedMember already instantiates. types/layer.ts's header still says the layer's workloads are "compiled once", where DbLayerConstructor says it compiles nothing. | Land |
| 12 | ServedRole and ServedLogin lack the Built brand | DISPROVED | engine core/phantom.ts `export interface Phantom<out Bundle> extends Built` with `readonly [built]: true`, a symbol no barrel exports, so ServedRole and ServedLogin, both `extends Phantom<...>`, already carry the brand and a plain literal is not assignable. A spread copy is refused at runtime by identity: pool/served.ts readServedLogin admits only a handle in served's registry (1628bb85a6, round 2 dup-served#13). | Drop |
| 13 | explain reports a custom plan for the call's values while every session runs force_generic_plan | PROVED | served/explain.ts sends each statement as `EXPLAIN <text>` on PostgreSQL's unnamed statement with the call's bound parameters (oneShotStatement(planning(served.text.sql), served.params)), which PostgreSQL plans with those values as constants whatever plan_cache_mode is; types/db.ts StatementPlan says so ("custom plan for the call's values ... a session that has run it often may run a generic plan instead"). But engine physical/ddl/startup.ts genericPlans sets plan_cache_mode = force_generic_plan for every session, so a session never runs the custom plan explain reports, and the JSDoc's "may" is stale. Same defect as round 2 h-judge#b6, fixed only in test/support/judge.ts (dae03767e3), not in the public explain. | Land |
| 14 | LiveSource.layer's public signature names LoginBase, which no barrel exports | PROVED | public/layer.ts imports LoginBase for LiveSource.layer's return Layer<LiveSourceService<LoginBase<L>>, OpenError> but its type re-export list omits it, so an inferred type over a generic L names an unexported internal (CONTRIBUTING's exported-type-surface item: no inferred type that names an unexported internal, TS4023). The timer part is refuted: connection/config.ts timerMinMs/timerMaxMs are the published bounds of HttpConfig's heartbeatMs (http/handler.ts timerDelay), a caller's input, read by tests and benches through gRuntime. | Land |
| 15 | ExplainOf dispatches the program's kind a second time and holds X | PROVED | types/db.ts MemberHandle = MemberCalls<X> & ExplainOf<X>: CallsOf dispatches on ServedShape<X> over X's parts so no call holds X (0b66aa63a8: a member over X instantiates the program whole at each call), while ExplainOf dispatches again (symbol extends keyof X, 0 extends 1 & X, Clocked/AnyChangeSet) and ReadExplain<X>/ChangeExplain<X> check input by InputCheck<I, X>, holding X. ExplainOf was written to tell deferrable, refresh and write members apart (0b66aa63a8); deferrable and refresh are gone, so its only split is read vs write, which ServedShape already gives. | Land |
| 16 | DrawnCall holds `shared: SharedCall \| undefined` beside `whole`, and the handle builders return `object` | PROVED | apply/run.ts `interface DrawnCall { whole: HostCall; shared: SharedCall \| undefined }`, and handles.ts applyChange branches on `drawn.shared !== undefined`, repeating the lease/scoped wrapper on each branch. handleCalls, explainsOf, handlesOf and servedHandles are typed `: object` (and `Record<string, object>`), the widening CONTRIBUTING's review list rejects; db/served.ts's one trust site then asserts the record is WorkloadHandles<R, P>. Related to round 2 bnd-shell-wire#16 (the calls/explains product), a different defect. | Land |

## 2. recordedOf trusts unconstrained <L, R> over a login-erased served value and throws RecordsUnserved

Location: `packages/grizzle/src/adapter/public/records.ts :: recordedOf, Recorded`

Evidence: public/records.ts recordedOf<L, R extends AnyRecords>(served: Pick<ServedLogin<never>, "name" | "file">, stem: R["name"]): neither type parameter is read off `served`, so any L and R (test/unit/served/records.fixtures.ts calls it with none, R inferred AnyRecords) type `facts`' RecordsInsert<L, R> over whatever layout the file holds; an unserved stem is `throw new RecordsUnserved(...)` from a function returning Recorded, not a typed failure; a malformed row in `facts` is `defect`. Re-exported publicly by packages/grizzle/src/runtime.ts (`export * from "#adapter/public/records.ts"`); RecordsUnserved is exported through public/errors.ts. Not in rounds 1 or 2.

Proposed fix: recordedOf takes `served: ServedLogin<L>` and a stem typed from L's served records, L and R derived from it with no type argument, and returns Result<Recorded<...>, RecordsUnserved> in place of throwing; the cast-free typing deletes the free <L, R> and the throw.

Files: `packages/grizzle/src/adapter/public/records.ts`, `packages/grizzle/src/adapter/types/layer.ts`, `packages/grizzle/src/adapter/errors/failures.ts`, `test/unit/served/records.fixtures.ts`

## 3. Public once and explain widen their error to the whole CallError

Location: `packages/grizzle/src/adapter/types/db.ts :: OnceCall, ReadExplain, ChangeExplain`

Evidence: types/db.ts OnceCall.once returns Effect<V, CallError> and ReadExplain/ChangeExplain Effect<..., CallError>, while the runtime types them narrower: db/handles.ts OnceCalls has once's error ShapeFailure<"list" | "answeredList" | "write"> and explainsOf maps every explain error through readCallError (FailureOf<"read">). engine live/events.ts failures/answers give each source its kinds (an answered read never `tokenExpired`, a read never `outsideWorld`/`commitUnknown`). handles.ts readCalls.once runs callEvents, no subscription, yet is typed ShapeFailure<"list"> (read+watch kinds), wider than the FailureOf<"read"> it can produce. public/db.ts exports neither ShapeFailure nor FailureOf.

Proposed fix: Type OnceCall's error by its shape (FailureOf<"read"> for a read's once, ShapeFailure<"write"> for a write's) and the explains by FailureOf<"read">, the kinds their producers already return, export those types, and type readCalls.once by FailureOf<"read">; the whole-CallError signatures go.

Files: `packages/grizzle/src/adapter/types/db.ts`, `packages/grizzle/src/adapter/db/handles.ts`, `packages/grizzle/src/adapter/public/db.ts`

## 5. Two write-outcome representations: ApplyOutcome (kind, rejections as values) and WriteOutcome (_tag, rejections as errors)

Location: `packages/grizzle/src/adapter/types/db.ts :: ApplyOutcome, ApplyOutcomeConstructor; adapter/db/handles.ts :: writtenOf`

Evidence: types/db.ts ApplyOutcome is `kind: "accepted" | "no-change" | "invariant-rejected" | "outside-world"`, built by adapter/outcomes/index.ts (ApplyOutcomeConstructor) and returned by changeApplication; handles.ts writtenOf translates each call into live WriteOutcome (`_tag: "accepted" | "unchanged"`) and moves the two rejections into the error channel as CallError (outcomeReading). ApplyOutcome is not public (public/db.ts exports WriteOutcome only); its readers are adapter/apply/run.ts, live/call-error.ts, handles.ts, bench/write/support/writes.ts and about a dozen test supports (test/support/served-db.ts, oracle/write/run.ts, history/run.ts, worlds/execute/observe.ts, ...). One concept, two spellings and a shim per call.

Proposed fix: The write runtime answers WriteOutcome for a committed application and reports the laws' rejection and outside-world as reasons of its error, read once by applyCallError; delete ApplyOutcome, ApplyOutcomeConstructor's rejection arms and writtenOf, and move the test supports to the one form.

Files: `packages/grizzle/src/adapter/types/db.ts`, `packages/grizzle/src/adapter/outcomes/index.ts`, `packages/grizzle/src/adapter/apply/run.ts`, `packages/grizzle/src/adapter/db/handles.ts`, `packages/grizzle/src/adapter/live/call-error.ts`, `packages/engine/src/public/changeset.ts`, `bench/write/support/writes.ts`, `test/support/served-db.ts`, `test/support/oracle/write/run.ts`, `test/support/history/run.ts`, `test/support/worlds/execute/observe.ts`

## 7. Db.open and Db.openMoved take one ServedRole type, so a moved file and a production file cross

Location: `packages/grizzle/src/adapter/types/db.ts :: DbConstructor; adapter/public/compile.ts :: compileServedMoved`

Evidence: public/compile.ts compileServedMoved returns Effect<ServedLogin<L>, ServedRefusal>, the type compileServed returns, and types/db.ts gives Db.open and Db.openMoved the same `role: ServedRole<R, P>`. db/moved.ts's header states the two must not cross ("a production file ... is never a moved Db's, and a moved file is no production Db's"), enforced only per call, by the parameters refusing a missing instant. Both are public (@bjornpagen/grizzle/compile and /runtime).

Proposed fix: compileServedMoved returns a moved login type of its own (kind movedLogin, roles MovedRole<R, P>) and Db.openMoved takes only a MovedRole, Db.open only a ServedRole, so the crossing does not compile; the per-call refusal of a crossed role becomes unreachable and goes.

Files: `packages/grizzle/src/adapter/types/db.ts`, `packages/grizzle/src/adapter/types/layer.ts`, `packages/grizzle/src/adapter/public/compile.ts`, `packages/grizzle/src/adapter/db/moved.ts`, `packages/grizzle/src/adapter/public/db.ts`

## 8. Db.open and DbConfig take optional `token?`, `attested?` and `verify?`, and a token with no verify is ignored

Location: `packages/grizzle/src/adapter/types/db.ts :: TokenOptions, AttestedOptions; adapter/types/layer.ts :: VerifyOf`

Evidence: types/db.ts TokenOptions is `{ readonly token?: string }` where the role reads no token, AttestedOptions `{ attested?: ... }` / `{ attested?: never }`, and types/layer.ts VerifyOf `{ readonly verify?: Verify }`: optional properties of public inputs, against CONTRIBUTING's Total records ("A public input has no optional property either"). db/served.ts dbClaims returns no facts when `check.kind === "none"`, so a token passed to Db.open on a layer built without verify is accepted and never verified. Neon's fail-open sub-claim is refuted: engine types/schema/world.ts ReadsToken is `[C] extends [never] ? false : true`, never `boolean` for a union, and ReadsAttested yields true for a union holding an attested role.

Proposed fix: State each by its variant: Db.open's options carry `token` exactly where the login verifies tokens and no key otherwise, `attested` exactly where the role declares an attested context, and DbConfig carries `verify` exactly where a role reads a token, the may-case a required variant; delete the optional keys and the silent drop of an unverified token.

Files: `packages/grizzle/src/adapter/types/db.ts`, `packages/grizzle/src/adapter/types/layer.ts`, `packages/grizzle/src/adapter/db/served.ts`, `packages/engine/src/types/schema/world.ts`

## 9. DbConnection simulates its credential tag with `?: never`, rolePrefix is optional, PoolBounds is untagged

Location: `packages/grizzle/src/adapter/types/layer.ts :: DbConnection, ConnectionTarget, PoolBounds`

Evidence: types/layer.ts ConnectionTarget has `readonly rolePrefix?: string` (connection/config.ts parseRoleSpace tests `rolePrefix !== undefined`), an optional public input property against Total records. The four connection arms exclude credentials by `password?: never` / `bearer?: never`, and config.ts rebuilds the tag the input lacks (`{ kind: "password" } | { kind: "bearer" }`, credentialSlot, faultAt(..., "credentialBeside")). PoolBounds = KeptPool | ClosingPool is told apart by `Predicate.hasProperty(setting, "attach")`, a KeptPool-typed value admitting attach. Round 2 bnd-shell-inputs#2 fixed the pool's double read (edfc82868d), not its input shape.

Proposed fix: Make the public input the parsed form: a credential union tagged by kind on the direct-TLS arm (none on socket and WebSocket arms), a required role space (named variant for no prefix), and PoolBounds tagged kept|closing; delete the `?: never` keys, the presence tests and the tag rebuilding in config.ts.

Files: `packages/grizzle/src/adapter/types/layer.ts`, `packages/grizzle/src/adapter/connection/config.ts`, `packages/grizzle/src/adapter/public/layer.ts`

## 10. A read's explain and explainAnalyze return a list for its one statement

Location: `packages/grizzle/src/adapter/types/db.ts :: ReadExplain; adapter/served/explain.ts :: explainRead, explainReadAnalyzed`

Evidence: served/explain.ts explainRead and explainReadAnalyzed plan `() => Result.succeed([statement])`, the one statement readStatement makes, and return ReadonlyArray<StatementPlan> / ReadonlyArray<ExecutedStatement>; types/db.ts ReadExplain states "the one statement its once sends" and types the result as a list. Reads are one statement by type (wire/batch.ts ReadFrame).

Proposed fix: ReadExplain.explain returns StatementPlan and explainAnalyze ExecutedStatement, the read path decoding its one answer; only ChangeExplain keeps a list.

Files: `packages/grizzle/src/adapter/types/db.ts`, `packages/grizzle/src/adapter/served/explain.ts`, `packages/grizzle/src/adapter/db/handles.ts`

## 11. The context-split tree of a ChangeSet's variants is declared five times, and WorkloadForm restates MemberForm

Location: `packages/grizzle/src/adapter/db/workload.ts :: WorkloadForm, ChangeVariants; adapter/served/load.ts :: LoadedVariants`

Evidence: db/workload.ts is not dead: served/login.ts, served/project.ts, test/support/served-reach.ts and test/unit/served/routes.fixtures.ts import it (the generate-side projection). But the same split on a context (`kind: "split", context, holding, lacking`) is declared in engine program/workload/change.ts Variants<E> and PreparedVariants, engine served/forms.ts ServedVariants, adapter/db/workload.ts ChangeVariants and adapter/served/load.ts LoadedVariants, each with its own leaf, and handles.ts variantOf walks one of them; WorkloadForm's read/paged/key/change arms restate engine served/forms.ts MemberForm<P>, which LoadedMember already instantiates. types/layer.ts's header still says the layer's workloads are "compiled once", where DbLayerConstructor says it compiles nothing.

Proposed fix: One generic split tree over its leaf (engine Variants<E> generalised, with its one map and one walk), each stage instantiating it, and WorkloadForm as MemberForm over its parts; delete the four restated trees and the stale "compiled once" sentence.

Files: `packages/grizzle/src/adapter/db/workload.ts`, `packages/grizzle/src/adapter/served/load.ts`, `packages/grizzle/src/adapter/served/project.ts`, `packages/grizzle/src/adapter/served/login.ts`, `packages/grizzle/src/adapter/db/handles.ts`, `packages/grizzle/src/adapter/types/layer.ts`, `packages/engine/src/program/workload/change.ts`, `packages/engine/src/served/forms.ts`

## 13. explain reports a custom plan for the call's values while every session runs force_generic_plan

Location: `packages/grizzle/src/adapter/types/db.ts :: StatementPlan; adapter/served/explain.ts :: planned`

Evidence: served/explain.ts sends each statement as `EXPLAIN <text>` on PostgreSQL's unnamed statement with the call's bound parameters (oneShotStatement(planning(served.text.sql), served.params)), which PostgreSQL plans with those values as constants whatever plan_cache_mode is; types/db.ts StatementPlan says so ("custom plan for the call's values ... a session that has run it often may run a generic plan instead"). But engine physical/ddl/startup.ts genericPlans sets plan_cache_mode = force_generic_plan for every session, so a session never runs the custom plan explain reports, and the JSDoc's "may" is stale. Same defect as round 2 h-judge#b6, fixed only in test/support/judge.ts (dae03767e3), not in the public explain.

Proposed fix: Explain through the generic path the sessions run (PREPARE the served text, then EXPLAIN [ANALYZE] EXECUTE under genericPlans, as bench/harness/explain.ts does) and state in StatementPlan that the plan is the session's generic plan; the custom-plan explain goes.

Files: `packages/grizzle/src/adapter/served/explain.ts`, `packages/grizzle/src/adapter/types/db.ts`, `packages/engine/src/sql/emit.ts`

## 14. LiveSource.layer's public signature names LoginBase, which no barrel exports

Location: `packages/grizzle/src/adapter/public/layer.ts :: LiveSource`

Evidence: public/layer.ts imports LoginBase for LiveSource.layer's return Layer<LiveSourceService<LoginBase<L>>, OpenError> but its type re-export list omits it, so an inferred type over a generic L names an unexported internal (CONTRIBUTING's exported-type-surface item: no inferred type that names an unexported internal, TS4023). The timer part is refuted: connection/config.ts timerMinMs/timerMaxMs are the published bounds of HttpConfig's heartbeatMs (http/handler.ts timerDelay), a caller's input, read by tests and benches through gRuntime.

Proposed fix: Export LoginBase beside LiveSourceService from the layer barrel (or type LiveSource.layer by an exported alias), so every type its signature names is public.

Files: `packages/grizzle/src/adapter/public/layer.ts`

## 15. ExplainOf dispatches the program's kind a second time and holds X

Location: `packages/grizzle/src/adapter/types/db.ts :: ExplainOf, ExplainByKey, ExplainOfProgram, ReadExplain, ChangeExplain`

Evidence: types/db.ts MemberHandle = MemberCalls<X> & ExplainOf<X>: CallsOf dispatches on ServedShape<X> over X's parts so no call holds X (0b66aa63a8: a member over X instantiates the program whole at each call), while ExplainOf dispatches again (symbol extends keyof X, 0 extends 1 & X, Clocked/AnyChangeSet) and ReadExplain<X>/ChangeExplain<X> check input by InputCheck<I, X>, holding X. ExplainOf was written to tell deferrable, refresh and write members apart (0b66aa63a8); deferrable and refresh are gone, so its only split is read vs write, which ServedShape already gives.

Proposed fix: Fold the explains into CallsOf's one dispatch on the shape, over the parts (InputCheckOf<I, In, A, Ps, Key>), a read shape's ReadExplain and a write's ChangeExplain; delete ExplainOf, ExplainByKey and ExplainOfProgram, and check the any- and never-typed handle cases in test/types still hold.

Files: `packages/grizzle/src/adapter/types/db.ts`, `packages/grizzle/src/adapter/public/db.ts`

## 16. DrawnCall holds `shared: SharedCall | undefined` beside `whole`, and the handle builders return `object`

Location: `packages/grizzle/src/adapter/apply/run.ts :: DrawnCall; adapter/db/handles.ts :: applyChange, handleCalls, explainsOf, handlesOf, servedHandles`

Evidence: apply/run.ts `interface DrawnCall { whole: HostCall; shared: SharedCall | undefined }`, and handles.ts applyChange branches on `drawn.shared !== undefined`, repeating the lease/scoped wrapper on each branch. handleCalls, explainsOf, handlesOf and servedHandles are typed `: object` (and `Record<string, object>`), the widening CONTRIBUTING's review list rejects; db/served.ts's one trust site then asserts the record is WorkloadHandles<R, P>. Related to round 2 bnd-shell-wire#16 (the calls/explains product), a different defect.

Proposed fix: DrawnCall becomes `{ kind: "whole", call } | { kind: "shared", shared }` dispatched exhaustively with the lease wrapper written once, and the builders return a runtime handle type (a union by shape of once/watch/explain members) in a typed record, so `object` goes and the trust site asserts only the phantom.

Files: `packages/grizzle/src/adapter/apply/run.ts`, `packages/grizzle/src/adapter/db/handles.ts`, `packages/grizzle/src/adapter/db/served.ts`, `packages/grizzle/src/adapter/db/moved.ts`

## 1. LiveSource.layer accepts a read-free login and provides a hollow LiveSourceService<Base> (OPEN)

Options: (a) Keep unsourced: generic code may provide LiveSource.layer for any login; cost: a mis-wired source is found only at the first live read, as a failed call. (b) Type LiveSource.layer's result by ReadsOf<L> (Layer<never> or a Refusal for a `none` login) and refuse a file with no live source at config, deleting unsourced and the stub subscriptions; cost: a program generic over logins must decide by the login's type whether it provides a source.

## 4. Every read and params-only change carries a mandatory `facts: {}` (OPEN)

Options: (a) Keep one envelope `{ params, facts }`: a client, the CLI and the OpenAPI document build any member's input without its kind; cost: every read and params-only change passes an empty `facts`, and three noFacts checks refuse a value no read can use. (b) Per-kind input (`{ params }`, `{ params, window }`, `{ params, facts }`), deleting noFacts and the empty sentinel; cost: a wire-format change through live/program.ts InputOf, the OpenAPI document, the generated clients and CLIs and every consumer call site.

## 6. watch on writes but no stream on answered reads; internal `answer` vs `watch` (OPEN)

Options: (a) `watch` means live only: drop it from a write's handle (the HTTP layer keeps its two-event frame) and name the internal streams one way; cost: in-process and HTTP client surfaces differ for writes. (b) Every member streams one call's events in process (a write's and an answered read's), with AnsweredListEvent exported; cost: a non-live stream beside once on every non-live member, more surface to type and test.
