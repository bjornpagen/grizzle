/**
 * The passes of a load's apply (load/types.ts, the module doc's steps 1-8): what a runner sends, in order, for one
 * apply, as typed steps, so the order the design proves equal to the per-call path is stated once, here, and every
 * runner (the adapter's, the proof harness's) sends exactly it, over the compiled Load or the served file's printing of
 * it alike (`Parts`).
 *
 * - `opening`: BEGIN, the stages' COPYs, the owner's mark, the borrow, the cut and the pre-insert checks over the stages,
 *   whose answers its runner reads before any insert, so no native constraint can fire on a document a check refuses: the least
 *   document any answers, where one does, is refused. Its COPYs, its session's own tables alone, run before the borrow,
 *   so an apply waiting on another's units waits with its rows staged.
 *
 * The invariant of the order: the store-alone window starts at the borrow. Nothing before it reads a unit's rows (a COPY
 * writes its session's stage, the mark sets a transaction-local setting), and every statement from it on that reads the
 * store reads the units the borrow locked, so what an apply reads of the store is what its borrow holds, from the
 * borrow to its COMMIT.
 * - `writing(d)`: the stages' rows of documents from d on dropped where a pre-insert check refused d, then a savepoint,
 *   the strata, the refills and the checks, whose answers its runner reads: the least document any answers is refused.
 * - `prefix(d)`: where a check of `writing` answered d: back to the savepoint, the stages' rows of documents d and after
 *   dropped, the strata and refills again over the documents before d alone, which passed every check against their
 *   prefix already, so none runs again; then d's `refusedClosing`.
 * - `refusedClosing(d)`: where a guard answered d and no check of `writing` answered an earlier document, or after
 *   `prefix(d)`: COMMIT, the store then holding the documents before d, then d's own per-call call (`call`), a
 *   transaction of its own over that store, as the per-call path runs it after the documents before it, always rolled
 *   back, whose error is d's refusal: the law the per-call path refuses d by is the one PostgreSQL raises there, in the
 *   order it raises them (a COPY's, each statement's prechecks, CHECKs, keys and triggers, then COMMIT's deferred
 *   events in their queue order), never a model of that order. A call that raises none, of a document a check refused,
 *   is a defect naming the check (LoadDefect).
 * - `closing`: COMMIT, where no document is refused.
 *
 * So an apply is two round trips, a third where a check of its writes refuses a document, its writes run at most twice,
 * the second time over fewer documents, and the documents after a refused one are its caller's next apply.
 *
 * @module
 */
import type { DocOrdinal } from "#compiler/load/types.ts"

/**
 * What an apply's passes are made of, whatever form each part takes (the compiled Load's, load/types.ts, or a served
 * file's printing of it), each in its order: its stages (St), its pre-insert checks (Gd), its strata (Sr), its refills
 * (Rf) and its checks (Ck).
 */
export interface Parts<St, Gd, Sr, Rf, Ck> {
	readonly stages: ReadonlyArray<St>
	readonly guards: ReadonlyArray<Gd>
	readonly strata: ReadonlyArray<Sr>
	readonly refills: ReadonlyArray<Rf>
	readonly checks: ReadonlyArray<Ck>
}

/**
 * One step of an apply: what its runner sends and what it reads back.
 *
 * - `begin`: the apply's transaction;
 * - `borrow`: the apply's one borrow statement, one lock per unit it writes, taken before any read of the store;
 * - `copy`: COPY of the apply's rows of one input into its stage;
 * - `cut`: the statement that answers the least document writing a key of a mutable or upkeep unit an earlier document
 *   of the apply writes and deletes every stage's rows of it and after, before which the apply ends (load/types.ts
 *   ApplyOutcome `ended`);
 * - `mark`: the transaction-local marker by which the installed captures, guards and judge stand aside for the
 *   installation owner's apply, so no apply takes a DDL lock a reader of its tables waits on;
 * - `guard`: a pre-insert check over the stages, answering documents;
 * - `savepoint` / `rollback`: the savepoint a prefix pass rolls back to;
 * - `truncate`: every stage's rows of documents from `from` on dropped;
 * - `stratum`: a stratum's inserts, in order;
 * - `refill`: a stored relation's refill, its removal then its addition;
 * - `measure`: once a refill's statements have ended, each document's bytes of each side of its change (load/types.ts
 *   SetRefill `measure`), whose answers its runner decides the apply by: it fits, it is cut again, or a document is
 *   refused as too large;
 * - `check`: a law's check, answering documents;
 * - `commit`;
 * - `call`: document `document`'s per-call call over the store the apply committed, a transaction of its own (the served
 *   call's own statements, as its once sends them: its login's role set, its COPYs, its statements, SET CONSTRAINTS ALL
 *   IMMEDIATE, then ROLLBACK), answering the error it raises.
 */
export type ApplyStep<St, Gd, Sr, Rf, Ck> =
	| { readonly kind: "begin" }
	| { readonly kind: "borrow" }
	| { readonly kind: "copy"; readonly stage: St }
	| { readonly kind: "mark" }
	| { readonly kind: "cut" }
	| { readonly kind: "guard"; readonly guard: Gd }
	| { readonly kind: "savepoint" }
	| { readonly kind: "stratum"; readonly stratum: Sr }
	| { readonly kind: "refill"; readonly refill: Rf }
	| { readonly kind: "measure"; readonly refill: Rf }
	| { readonly kind: "check"; readonly check: Ck }
	| { readonly kind: "rollback" }
	| { readonly kind: "truncate"; readonly from: DocOrdinal }
	| { readonly kind: "commit" }
	| { readonly kind: "call"; readonly document: DocOrdinal }

/** The strata, then the refills in upkeep order: what every pass writes. */
const writes = <St, Gd, Sr, Rf, Ck>(
	load: Parts<St, Gd, Sr, Rf, Ck>
): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
	...load.strata.map((stratum): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "stratum", stratum })),
	...load.refills.map((refill): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "refill", refill }))
]

/**
 * The opening of an apply of `load` (the module's doc), up to its pre-insert checks, whose answers its runner reads
 * before it sends `writing`.
 */
export const opening = <St, Gd, Sr, Rf, Ck>(
	load: Parts<St, Gd, Sr, Rf, Ck>
): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
	{ kind: "begin" },
	...load.stages.map((stage): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "copy", stage })),
	{ kind: "mark" },
	{ kind: "borrow" },
	{ kind: "cut" },
	...load.guards.map((guard): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "guard", guard }))
]

/**
 * Which documents an apply's writes run over: `all`, every document its stages hold; or `before`, the documents before
 * a refused one, `refused`, the stages' rows of it and after dropped first.
 */
export type Over =
	| { readonly kind: "all" }
	| { readonly kind: "before"; readonly refused: DocOrdinal }

/**
 * The writes of an apply of `load` over the documents `over` names, after its opening: a savepoint, the strata, each
 * refill followed by its measure, and the checks, whose answers, and each measure's, its runner reads.
 */
export const writing = <St, Gd, Sr, Rf, Ck>(
	load: Parts<St, Gd, Sr, Rf, Ck>,
	over: Over
): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
	...(over.kind === "before" ? [{ kind: "truncate", from: over.refused } as const] : []),
	{ kind: "savepoint" },
	...load.strata.map((stratum): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "stratum", stratum })),
	...load.refills.flatMap((refill): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
		{ kind: "refill", refill },
		{ kind: "measure", refill }
	]),
	...load.checks.map((check): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "check", check }))
]

/**
 * Where a check of `writing` answered `refused` as its least document: back to the savepoint, the documents from
 * `refused` on dropped, the documents before it written again, then the apply's `refusedClosing`.
 */
export const prefix = <St, Gd, Sr, Rf, Ck>(
	load: Parts<St, Gd, Sr, Rf, Ck>,
	refused: DocOrdinal
): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
	{ kind: "rollback" },
	{ kind: "truncate", from: refused },
	...writes(load),
	...refusedClosing<St, Gd, Sr, Rf, Ck>(refused)
]

/**
 * The close of an apply that refused `refused` (the module's doc), the documents before it written: COMMIT, then its own
 * per-call call, a transaction of its own after it, whose error its runner reads as its refusal.
 */
export const refusedClosing = <St, Gd, Sr, Rf, Ck>(
	refused: DocOrdinal
): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
	{ kind: "commit" },
	{ kind: "call", document: refused }
]

/** The close of an apply that refused no document: COMMIT, which ends the owner's mark with its transaction. */
export const closing = <St, Gd, Sr, Rf, Ck>(): ReadonlyArray<ApplyStep<St, Gd, Sr, Rf, Ck>> => [
	{ kind: "commit" }
]
