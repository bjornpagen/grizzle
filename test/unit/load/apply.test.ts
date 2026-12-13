/**
 * A load's apply sends its passes in the one order load/types.ts proves equal to the per-call path (load/apply.ts): over
 * every box of parts (stages, pre-insert checks, strata, refills and checks, each none, one or two) and a refused
 * document,
 *
 * - **the opening** is BEGIN, the borrow, the owner's mark, every stage's COPY in order, the cut, then every pre-insert check in order,
 *   and nothing that writes;
 * - **the writing** over every document is a savepoint, every stratum in order, every refill in order, then every
 *   check in order; over the documents before a refused one, the same after the stages' rows of it and after are
 *   dropped;
 * - **the prefix** after a check refused a document is the rollback to that savepoint, the stages' rows of it and after
 *   dropped, then exactly the writing's writes, and no check, since every document before it passed its checks, then
 *   the refused document's close;
 * - **the close of a refused document** is COMMIT, then its own per-call call, a transaction of its own after it;
 * - **the close** of an apply that refuses none is COMMIT.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int, type Space } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type ApplyStep,
	closing,
	opening,
	type Parts,
	prefix,
	refusedClosing,
	writing
} from "#compiler/load/apply.ts"
import { docOrdinal } from "#compiler/load/types.ts"

/** A box: how many of each kind of part, and the refused document. */
interface Box {
	readonly stages: number
	readonly guards: number
	readonly strata: number
	readonly refills: number
	readonly checks: number
	readonly refused: number
}

/** The parts of a box: its count of each kind, named by kind and place. */
const partsOf = (n: Box): Parts<string, string, string, string, string> => {
	/** A box's parts of one kind, `count` of at most two, each named by its kind and place, so an order reads back as names. */
	const named = (kind: string, count: number) =>
		Arr.take(
			Arr.makeBy(2, (i) => `${kind}${i}`),
			count
		)
	return {
		stages: named("stage", n.stages),
		guards: named("guard", n.guards),
		strata: named("stratum", n.strata),
		refills: named("refill", n.refills),
		checks: named("check", n.checks)
	}
}

/** A step as a name: its kind, and the part it carries or the document it drops from. */
const nameOf = (step: ApplyStep<string, string, string, string, string>): string => {
	switch (step.kind) {
		case "copy":
			return `copy ${step.stage}`
		case "guard":
			return `guard ${step.guard}`
		case "check":
			return `check ${step.check}`
		case "stratum":
			return `stratum ${step.stratum}`
		case "refill":
			return `refill ${step.refill}`
		case "measure":
			return `measure ${step.refill}`
		case "truncate":
			return `truncate ${step.from}`
		case "call":
			return `call ${step.document}`
		case "begin":
		case "borrow":
		case "mark":
		case "cut":
		case "savepoint":
		case "rollback":
		case "commit":
			return step.kind
	}
}

const names = (steps: ReadonlyArray<ApplyStep<string, string, string, string, string>>) =>
	Arr.map(steps, nameOf)

/**
 * The boxes: none, one or two of each kind of part, at least one stratum (a load writes), and a refused document, 0
 * or 1.
 */
const boxes: Space<Box> = (source) => ({
	stages: int(0, 2)(source),
	guards: int(0, 2)(source),
	strata: int(1, 2)(source),
	refills: int(0, 2)(source),
	checks: int(0, 2)(source),
	refused: int(0, 1)(source)
})

type Situation = "no guard" | "no check" | "no refill" | "every kind twice"

export const anApplySendsItsPassesInTheOneOrderTheDesignProves = property.exhaust(finite(boxes), {
	needs: {},
	situations: ["no guard", "no check", "no refill", "every kind twice"] satisfies ReadonlyArray<
		Reached<Situation>
	>,
	check: (_, c: Case<Situation>) => (box) =>
		Effect.sync(() => {
			if (box.guards === 0) {
				c.note("no guard")
			}
			if (box.checks === 0) {
				c.note("no check")
			}
			if (box.refills === 0) {
				c.note("no refill")
			}
			if (
				Arr.every([box.stages, box.guards, box.strata, box.refills, box.checks], (n) => n === 2)
			) {
				c.note("every kind twice")
			}
			const parts = partsOf(box)
			const refused = docOrdinal(box.refused)
			const writes = [
				...Arr.map(parts.strata, (s) => `stratum ${s}`),
				...Arr.map(parts.refills, (r) => `refill ${r}`)
			]
			assert.deepEqual(names(opening(parts)), [
				"begin",
				...Arr.map(parts.stages, (s) => `copy ${s}`),
				"mark",
				"borrow",
				"cut",
				...Arr.map(parts.guards, (g) => `guard ${g}`)
			])
			const checks = Arr.map(parts.checks, (k) => `check ${k}`)
			const measured = [
				...Arr.map(parts.strata, (s) => `stratum ${s}`),
				...Arr.flatMap(parts.refills, (r) => [`refill ${r}`, `measure ${r}`])
			]
			assert.deepEqual(names(writing(parts, { kind: "all" })), ["savepoint", ...measured, ...checks])
			assert.deepEqual(names(writing(parts, { kind: "before", refused })), [
				`truncate ${box.refused}`,
				"savepoint",
				...measured,
				...checks
			])
			const attributed = ["commit", `call ${box.refused}`]
			assert.deepEqual(
				names(refusedClosing<string, string, string, string, string>(refused)),
				attributed
			)
			assert.deepEqual(names(prefix(parts, refused)), [
				"rollback",
				`truncate ${box.refused}`,
				...writes,
				...attributed
			])
			assert.deepEqual(names(closing()), ["commit"])
		}),
	oracle: {
		kind: "specification",
		name: "load/types.ts's module doc: the apply's steps 1-8 and the passes load/apply.ts states"
	},
	box: "0-2 stages, guards, refills and checks, 1-2 strata, a refused document 0 or 1",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/load/apply.ts",
			original: '\t\t{ kind: "refill", refill },\n\t\t{ kind: "measure", refill }\n',
			replacement: '\t\t{ kind: "refill", refill }\n',
			why: "A refill's change never measured, so no document's map past jsonb's bound is cut again or refused before its apply commits."
		},
		{
			file: "packages/engine/src/load/apply.ts",
			original: "\t...writes(load),\n\t...refusedClosing<St, Gd, Sr, Rf, Ck>(refused)\n]",
			replacement:
				'\t...writes(load),\n\t...load.checks.map((check): ApplyStep<St, Gd, Sr, Rf, Ck> => ({ kind: "check", check })),\n\t...refusedClosing<St, Gd, Sr, Rf, Ck>(refused)\n]',
			why: "A prefix pass that runs the checks again, though every document before the refused one passed them against its prefix."
		},
		{
			file: "packages/engine/src/load/apply.ts",
			original: '\t{ kind: "commit" },\n\t{ kind: "call", document: refused }\n]',
			replacement: '\t{ kind: "call", document: refused },\n\t{ kind: "commit" }\n]',
			why: "A refused document's call sent before the apply's COMMIT runs inside the apply's transaction, over the owner's mark and among the deferred events the documents before it queued, not as the per-call path runs it, its own transaction after theirs."
		}
	]
})
