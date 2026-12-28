/**
 * Pre-state refused/unchanged and post-state committed outcome arm constructors, held by the type checker:
 * `g.refuseWhen`, `g.refuseUnless`, `g.unchangedWhen`, `g.unchangedUnless`, and `g.outcomeArm` each take a read over
 * the program's own parameters and a closed 4xx status on refused arms; each `@ts-expect-error` states an invalid
 * call tsc must refuse (an unused directive is itself an error).
 */

import type * as R from "@bjornpagen/grizzle-run"
import * as g from "@bjornpagen/grizzle-schema"
import type { Effect } from "effect"

const Owner = g.relation("Owner", { docId: g.int8, actor: g.int8 }, (o) => [o.docId, o.actor])
const Approval = g.relation("Approval", { docId: g.int8, actor: g.int8 }, (a) => [a.docId, a.actor])
const L = g.schema("OutcomeArmsTypes", [Owner, Approval], [])
const approve = g
	.transition(L)
	.params({ docId: g.int8, actor: g.int8 })
	.changes((u, p) => [u.insert(Approval, (r) => r.project({ docId: p.docId, actor: p.actor }))])

/** Every arm constructor accepted in one outcome list. */
export const approveWithArms = g.updateProgram(
	"approveWithArms",
	L,
	g.call,
	approve,
	[],
	[],
	(q) => [
		g.refuseUnless(
			"notOwner",
			403,
			q.rule((r, p) =>
				r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
			)
		),
		g.refuseWhen(
			"conflictOwner",
			409,
			q.rule((r, p) =>
				r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
			)
		),
		g.unchangedWhen(
			"alreadyApproved",
			q.rule((r, p) =>
				r.atom(Approval, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
			)
		),
		g.unchangedUnless(
			"noOwner",
			q.rule((r, p) =>
				r.atom(Owner, { docId: p.docId, actor: p.actor }).project({ docId: p.docId })
			)
		),
		g.outcomeArm(
			"recorded",
			q.rule((r, p) => r.project({ docId: p.docId }))
		)
	]
)

/** A refused arm rejects HTTP 200 (use `unchangedWhen`/`unchangedUnless` instead). */
export const refusedStatus200 = g.updateProgram(
	"refusedStatus200",
	L,
	g.call,
	approve,
	[],
	[],
	(q) => [
		g.refuseWhen(
			"bad",
			// @ts-expect-error refused arms accept only 403 | 404 | 409 | 412 | 422, never 200
			200,
			q.rule((r, p) => r.project({ docId: p.docId }))
		)
	]
)

/** A refused arm rejects an out-of-band HTTP status such as 500. */
export const refusedStatus500 = g.updateProgram(
	"refusedStatus500",
	L,
	g.call,
	approve,
	[],
	[],
	(q) => [
		g.refuseUnless(
			"bad",
			// @ts-expect-error refused arms accept only 403 | 404 | 409 | 412 | 422, never 500
			500,
			q.rule((r, p) => r.project({ docId: p.docId }))
		)
	]
)

/** An unchanged arm rejects a body reading a parameter the program does not declare. */
export const unchangedForeignParam = g.updateProgram(
	"unchangedForeignParam",
	L,
	g.call,
	approve,
	[],
	[],
	(q) => [
		g.unchangedWhen(
			"bad",
			q.rule((r, p) =>
				// @ts-expect-error the program has no parameter missingParam
				r.project({ x: p.missingParam })
			)
		)
	]
)

/** A refused arm rejects a non-read body. */
export const refusedNonReadBody = g.updateProgram(
	"refusedNonReadBody",
	L,
	g.call,
	approve,
	[],
	[],
	() => [
		// @ts-expect-error refuseUnless requires a RelExpr body
		g.refuseUnless("bad", 404, "not-a-read")
	]
)

type ArmedIn = { readonly id: string }
type ArmedRow = {
	readonly ended: ReadonlyArray<{ readonly how: "done" }>
	readonly leaseLost: ReadonlyArray<unknown>
	readonly approvals: ReadonlyArray<{ readonly actor: string }>
}
type ArmedOut =
	| { readonly tag: "completed"; readonly version: number; readonly row: ArmedRow }
	| { readonly tag: "recorded"; readonly pending: boolean; readonly row: ArmedRow }
	| { readonly tag: "blocked" }
type ArmedKs = { readonly ownerCheck: { readonly id: string } }

/**
 * An armed write literal typed as `R.Write` without `R.frozen` infers its exact `Ks` when passed to `R.write`,
 * `R.measureWrite`, and `R.den.bindExpected`.
 */
export const armedLiteralInfersKs = (
	runWrite: typeof R.write,
	runMeasure: typeof R.measureWrite,
	denBindExpected: typeof R.den.bindExpected,
	who: R.Principal<"l__app", "member">,
	call: R.Prepared<ArmedIn>,
	refusal: R.RefusalOf<ArmedIn, ArmedKs>,
	onBlocked: (tag: "blocked") => ReturnType<R.DenEnd<never, "l__app", "member", readonly []>>
) => {
	const program: R.Write<ArmedIn, ArmedOut, ArmedKs, "l__app", "member", readonly []> = {
		tag: "Write",
		name: "approve",
		logins: ["l__app"],
		roles: ["member"],
		patterns: [],
		calls: { member: call },
		outcome: () => ({
			tag: "recorded",
			pending: true,
			row: { ended: [], leaseLost: [], approvals: [] }
		}),
		expected: [{ sqlstate: "GZ006", arm: "blocked", status: 409, answer: { tag: "blocked" } }],
		commitTags: ["completed", "recorded"],
		refusals: [refusal],
		footprint: { fixed: 2, perRow: [] },
		wakes: []
	}
	const w: Effect.Effect<
		ArmedOut,
		R.WriteError<ArmedKs>,
		R.QueryDb<"l__app"> | R.Deadline
	> = runWrite(program, { id: "d1" }, who)
	const m: Effect.Effect<
		R.CallMeasure<ArmedOut>,
		R.ReadError | R.NotPermitted | R.OverShare | R.RefusedFor<ArmedKs>,
		R.QueryDb<"l__app"> | R.Deadline
	> = runMeasure(program, { id: "d1" }, who)
	const bound = denBindExpected(program, { id: "d1" }, (answer) => onBlocked(answer.tag))
	return { w, m, bound }
}
