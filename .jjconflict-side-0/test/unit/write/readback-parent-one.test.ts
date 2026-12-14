/**
 * A read-back of the facts a write added, or of the state, attaching the target of a deferred containment out of their
 * relation at each row's contained fields, delivers it bare ("one"): every read-back is evaluated where every relation
 * it reads is as the whole write leaves it and each side it names is the whole netted side (write/schedule/plan.ts
 * placeReadBacks), so an added fact is a fact of its relation's state there, the containment's target read there is the
 * state COMMIT checks, and a delivery is decoded only after COMMIT has held the containment over that state
 * (logical/props.ts occurrenceRows, ir/rel.ts DeltaRows netted). A removed fact is no fact of the state, and its target
 * may be gone with it, so a read-back of the removed facts attaching it is an array, and stating it "one" is refused.
 *
 * The box, exhausted: Parent(k key, v) and Child(k, i key [k, i]), Child's k contained in Parent's k (deferred); one
 * read-back, of the added facts, of the removed facts or of Child's state, each row attaching its Parent fact, stated
 * "one"; and the write that makes them: a Child fact at the parameter k inserted, or Child's facts at k deleted for a
 * removed read-back, its Parent left as stored or written beside, inserted in the stratum before or deleted after.
 *
 * Property: the analysis judges the attachment one where the read-back reads the added facts or the state, and an
 * array, which a stated one is refused against when the read-back is bound, where it reads the removed facts. Oracle: specification, the
 * containment's proof over the state the whole write leaves. Kill: the added side read as a node's rows, as before, so
 * the read-back of the added facts is judged an array; and every netted side read as its relation's, the removed among
 * them, so the read-back of the removed facts is judged one.
 *
 * Features: an added, a removed and a state read-back, each with its parent stored and written beside.
 */

import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec } from "effect"
import { type Delivered, edgesOf, type NodeOf, type RelNode } from "#compiler/ir/rel.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param } from "#compiler/public/query.ts"
import { contained, mutable, on, relation, schema, unit } from "#compiler/public/schema.ts"
import { queryOver, varsOver } from "#compiler/query/build/query.ts"
import type { RuleValue } from "#compiler/query/build/rule.ts"
import { type ChangeSetValue, changeSetOver } from "#compiler/write/changeset/value.ts"
import type { DeltaValue } from "#compiler/write/delta/source.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf } from "#test/support/unit/write/changeset/fixtures.ts"

const Parent = relation("Parent", { k: int4, v: int4 }, ["k"])
const Child = relation("Child", { k: int4, i: int4 }, ["k", "i"])

const Box = schema(
	"ReadBackParentOne",
	[Parent, Child],
	[
		unit("K", { k: int4 }, "keyed"),
		mutable(Parent),
		mutable(Child),
		contained(on(Child, "k"), on(Parent, "k"))
	]
)

/** Whether the write leaves the Parent fact as it is stored, or writes it beside the Child fact. */
type ParentWrite = "stored" | "written beside"

interface Case {
	readonly read: Read
	readonly parent: ParentWrite
}

/** One fact at the parameter k: Parent's {k, 0}, Child's {k, 0}. */
const factAtK = (target: typeof Parent | typeof Child) =>
	queryOver(Box).rule((r: RuleValue) =>
		target === Parent
			? r.find({ k: param("k", int4), v: 0 })
			: r.find({ k: param("k", int4), i: 0 })
	)

/** The facts of `target` at the parameter k. */
const factsAtK = (target: typeof Parent | typeof Child) =>
	queryOver(Box).rule((r: RuleValue) => {
		const t = varsOver(target, "at")
		return target === Parent
			? r.match(Parent, { k: param("k", int4), v: t["v"] }).find({ k: param("k", int4), v: t["v"] })
			: r.match(Child, { k: param("k", int4), i: t["i"] }).find({ k: param("k", int4), i: t["i"] })
	})

/** The rows of `source`, each attaching, stated "one", its Parent fact at its k. */
const readOf = (source: unknown) =>
	queryOver(Box)
		.rule((r: RuleValue) => {
			const c = varsOver(Child, "read")
			return r.match(source, { k: c["k"], i: c["i"] }).find({ k: c["k"], i: c["i"] })
		})
		.attach(
			"parent",
			(row: Readonly<Record<string, unknown>>) =>
				queryOver(Box).rule((r: RuleValue) => {
					const p = varsOver(Parent, "parent")
					return r.match(Parent, { k: row["k"], v: p["v"] }).find({ v: p["v"] })
				}),
			"one"
		)

/** The Attach named parent at or beneath `node`. */
const attachmentUnder = (node: RelNode): Option.Option<NodeOf<"Attach">> =>
	node.kind === "Attach" && node.name === "parent"
		? Option.some(node)
		: Arr.findFirst(edgesOf(node), attachmentUnder)

/**
 * Each read-back the box reads, by what it reads: the Child write that makes its facts, the Parent write beside it, the
 * source it reads and the delivery the analysis judges its parent at. An added or a state read-back follows an
 * insertion, its Parent inserted in the stratum before; a removed read-back follows a deletion, its Parent deleted in
 * the stratum after.
 */
const reads = {
	added: {
		child: (empty: ChangeSetValue) => empty.insert(Child, factAtK(Child)),
		beside: (empty: ChangeSetValue, child: ChangeSetValue) =>
			changeSetOver.sequence(empty.insert(Parent, factAtK(Parent)), child),
		source: (d: DeltaValue): unknown => d.added(Child),
		judged: "one"
	},
	removed: {
		child: (empty: ChangeSetValue) => empty.delete(Child, factsAtK(Child)),
		beside: (empty: ChangeSetValue, child: ChangeSetValue) =>
			changeSetOver.sequence(child, empty.delete(Parent, factsAtK(Parent))),
		source: (d: DeltaValue): unknown => d.removed(Child),
		judged: "array"
	},
	state: {
		child: (empty: ChangeSetValue) => empty.insert(Child, factAtK(Child)),
		beside: (empty: ChangeSetValue, child: ChangeSetValue) =>
			changeSetOver.sequence(empty.insert(Parent, factAtK(Parent)), child),
		source: (_: DeltaValue): unknown => Child,
		judged: "one"
	}
} as const satisfies Readonly<
	Record<
		string,
		{
			readonly child: (empty: ChangeSetValue) => ChangeSetValue
			readonly beside: (empty: ChangeSetValue, child: ChangeSetValue) => ChangeSetValue
			readonly source: (d: DeltaValue) => unknown
			readonly judged: Delivered
		}
	>
>

type Read = keyof typeof reads

/** Each Parent write the box makes beside the Child write `child`: none, or the read's own (`beside`). */
const parentWrites = {
	stored: (_: Read, _empty: ChangeSetValue, child: ChangeSetValue) => child,
	"written beside": (read: Read, empty: ChangeSetValue, child: ChangeSetValue) =>
		reads[read].beside(empty, child)
} as const satisfies Readonly<
	Record<ParentWrite, (read: Read, empty: ChangeSetValue, child: ChangeSetValue) => ChangeSetValue>
>

const caseGen: Gen<Case> = element<Case>(
	nonEmpty(
		Arr.flatMap(Rec.keys(reads), (read) =>
			Arr.map(Rec.keys(parentWrites), (parent) => ({ read, parent }))
		),
		"the box's cases"
	)
)

/** The case's write: its read's Child write, the Parent write beside it where the case writes the parent, the read-back. */
const writeOf = (c: Case) => {
	const empty = changeSetOver.empty(Box)
	const written = parentWrites[c.parent](c.read, empty, reads[c.read].child(empty))
	return written.read("back", (d: DeltaValue) => readOf(reads[c.read].source(d)))
}

/** A read-back of the added facts or the state delivers the deferred containment's target bare; of the removed, never. */
export const aReadBackOfAddedFactsOrTheStateDeliversTheirDeferredContainmentsTargetBareOfRemovedFactsNever =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"added, its parent stored",
			"added, its parent written beside",
			"removed, its parent stored",
			"removed, its parent written beside",
			"state, its parent stored",
			"state, its parent written beside"
		],
		check: (_, k) => (c) =>
			Effect.sync(() => {
				k.note(`${c.read}, its parent ${c.parent}`)
				const compiled = succeeded(
					compileWrite(
						checking(Box),
						descOf(writeOf(c)),
						writeOver(succeeded(testArtifacts(Box, testCompile)))
					),
					"the case's write compiles"
				)
				const [read] = compiled.frontend.ir.reads
				const attached = attachmentUnder(defined(read, "the case's read-back").node)
				assert.ok(Option.isSome(attached), "the read-back attaches its parent")
				assert.equal(
					attached.value.judged,
					reads[c.read].judged,
					`a read-back of the ${c.read} facts delivers its parent as ${reads[c.read].judged}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a deferred containment's proof over the state the whole write leaves, where every read-back is evaluated"
		},
		box: "Parent(k key, v) and Child(k, i), Child's k contained in Parent's (deferred); one read-back of the added facts, the removed facts or Child's state, attaching its Parent fact stated one; the write inserting a Child fact at k, or deleting Child's at k for a removed read-back, its Parent stored or written beside",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'\tif (source.kind === "Delta" && source.side === "added" && source.rows.kind === "netted") {\n',
				replacement:
					'\tif (source.kind === "Delta" && source.side === "met" && source.rows.kind === "netted") {\n',
				why: "The added side read as a node's rows, as before: a read-back of the added facts is judged an array, which its stated one is refused against."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'\tif (source.kind === "Delta" && source.side === "added" && source.rows.kind === "netted") {\n',
				replacement: '\tif (source.kind === "Delta" && source.rows.kind === "netted") {\n',
				why: "Every netted side read as its relation's facts, the removed among them: a read-back of the removed facts is judged one, though its parent may be gone with it."
			}
		]
	})
