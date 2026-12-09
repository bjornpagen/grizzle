/** What the property of created-checks.test.ts reads: its space, its two versions and the second draft, counted. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, String as Str } from "effect"
import { planFiles } from "#compiler/deploy/phases/files.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	check,
	contained,
	derived,
	key,
	mutable,
	on,
	relation,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { installedCodes } from "#test/support/compile.ts"
import { everyCallCount } from "#test/support/kernel/calls.ts"
import {
	asDrafted,
	compile,
	draftChain,
	draftCodes,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations,
	asChange
} from "#test/support/migrate/kit.ts"

/** A rule's law over each D: a containment of S into it, a check over its facts, or a key over a projection of them. */
type Law = "contained" | "check" | "key"

/**
 * One case: its law; how many derived relations D1…Dk the second version adds, each with a rule of that law; and where
 * the tables its rules' checks start from stand: `held`, created by the first version, so they may hold rows when the
 * second runs; `created`, created by the second version itself, which holds no row of them in Validate.
 */
interface Shape {
	readonly law: Law
	readonly copies: 1 | 2 | 3
	readonly tables: "held" | "created"
}

export const shapeGen: Gen<Shape> = (s) => ({
	law: s.draw(element<Law>(["contained", "check", "key"])),
	copies: s.draw(element<Shape["copies"]>([1, 2, 3])),
	tables: s.draw(element<Shape["tables"]>(["held", "created"]))
})

export type Reached = "checks over held tables" | "no check over created tables"

const T = relation("T", { doc: int4, at: int4, a: int4, b: int4 }, ["doc", "at"])
const S = relation("S", { doc: int4, at: int4, ref: int4 }, ["doc", "at"])
const W = relation("W", { wdoc: int4, at: int4 }, ["wdoc", "at"])

/** T, S and W, mutable in their documents' units, so every rule over them is probed by the judge. */
const Base = schema(
	"created_checks",
	[T, S, W],
	[
		unit("Document", { doc: int4 }, "keyed"),
		unit("Ws", { wdoc: int4 }, "keyed"),
		mutable(T),
		mutable(S),
		mutable(W)
	]
)

/**
 * The second version: Base and D1…Dk, the k-th T's facts whose `a` is k at a place W holds, each with its rule: S's
 * containment in it, a check over its `b`, or a key over its `b` by document.
 */
const rulesOf = (shape: Shape) => {
	/** The k-th derived relation's definition: T's facts whose `a` is k, at a place W holds. */
	const facts = (k: number) =>
		query(Base).rule((r) => {
			const { doc, at, b } = v(T, "t")
			return r.match(T, { doc, at, a: k, b }).match(W, { wdoc: doc, at }).find({ doc, at, b })
		})
	const D1 = derived("D1", facts(1))
	const D2 = derived("D2", facts(2))
	const D3 = derived("D3", facts(3))
	switch (shape.law) {
		case "contained":
			return shape.copies === 1
				? schema.extend(
						[Base],
						"created_checks_1",
						[D1],
						[contained(on(S, "doc", "ref"), on(D1, "doc", "at"))]
					)
				: shape.copies === 2
					? schema.extend(
							[Base],
							"created_checks_1",
							[D1, D2],
							[
								contained(on(S, "doc", "ref"), on(D1, "doc", "at")),
								contained(on(S, "doc", "ref"), on(D2, "doc", "at"))
							]
						)
					: schema.extend(
							[Base],
							"created_checks_1",
							[D1, D2, D3],
							[
								contained(on(S, "doc", "ref"), on(D1, "doc", "at")),
								contained(on(S, "doc", "ref"), on(D2, "doc", "at")),
								contained(on(S, "doc", "ref"), on(D3, "doc", "at"))
							]
						)
		case "check":
			return shape.copies === 1
				? schema.extend(
						[Base],
						"created_checks_1",
						[D1],
						[check("Positive1", D1, (d) => Logic.ge(d.b, 0))]
					)
				: shape.copies === 2
					? schema.extend(
							[Base],
							"created_checks_1",
							[D1, D2],
							[
								check("Positive1", D1, (d) => Logic.ge(d.b, 0)),
								check("Positive2", D2, (d) => Logic.ge(d.b, 0))
							]
						)
					: schema.extend(
							[Base],
							"created_checks_1",
							[D1, D2, D3],
							[
								check("Positive1", D1, (d) => Logic.ge(d.b, 0)),
								check("Positive2", D2, (d) => Logic.ge(d.b, 0)),
								check("Positive3", D3, (d) => Logic.ge(d.b, 0))
							]
						)
		case "key":
			return shape.copies === 1
				? schema.extend([Base], "created_checks_1", [D1], [key(on(D1, "doc", "b"))])
				: shape.copies === 2
					? schema.extend(
							[Base],
							"created_checks_1",
							[D1, D2],
							[key(on(D1, "doc", "b")), key(on(D2, "doc", "b"))]
						)
					: schema.extend(
							[Base],
							"created_checks_1",
							[D1, D2, D3],
							[key(on(D1, "doc", "b")), key(on(D2, "doc", "b")), key(on(D3, "doc", "b"))]
						)
	}
}

/**
 * The first version: Base where the shape's tables are held, else W alone, so the second version creates T and S, the
 * tables every rule's check starts from (S its containment's, T its check's and its key's).
 */
const firstOf = (shape: Shape) =>
	shape.tables === "held"
		? Base
		: schema("created_checks", [W], [unit("Ws", { wdoc: int4 }, "keyed"), mutable(W)])

/** The module whose judged statements the second draft's compiles count: the judge's (physical/ddl/rules.ts). */
const counted = "packages/engine/src/physical/ddl/rules.ts"

/** The module whose bindings of a data step the second draft's bindings count: the binder's (sql/bind.ts). */
const binder = "packages/engine/src/sql/bind.ts"

/** The binder's entries of a data step (deploy/render/advise.ts boundDraft): a statement's and a law's check's. */
const bindingEntries = [" bindStatement", " bindBlock"] as const

/**
 * The second version's draft from the first's snapshot, its installation compiled before the count: the laws it checks
 * over every row (its plan's violation steps) and the judged statements its draft compiles (rules.ts lowerJudged,
 * kernel/calls.ts everyCallCount), each a rule's check compiled where the draft first reads it; and the data steps its
 * files write bound (render/advise.ts BoundDraft `step` and `violation`) beside the bindings its draft made of them
 * (sql/bind.ts bindStatement and bindBlock).
 */
export const secondDraft = (shape: Shape) =>
	Effect.gen(function* () {
		const [first] = draftChain(
			[{ desc: firstOf(shape), options: asDrafted, declared: noDeclarations }],
			fromEmpty
		)
		const from = fromSnapshot(defined(first, "the first migration").snapshot)
		const desc = rulesOf(shape)
		const codes = succeeded(draftCodes(desc, from, noDeclarations))
		const installation = compile(desc, { ...asDrafted, codes: installedCodes(codes) })
		const [drafted, counts] = yield* everyCallCount(
			Effect.sync(() =>
				succeeded(
					generate({
						installation,
						ordinal: draftedAt(2),
						previous: from,
						declared: noDeclarations,
						name: "step_2"
					})
				)
			),
			(file) => file === counted || file === binder
		)
		const compiles = Arr.reduce(
			Arr.filter([...counts], ([k]) => Str.endsWith(" lowerJudged")(k)),
			0,
			(n, [, k]) => n + k
		)
		const checked = Arr.flatMap(planFiles(asChange(drafted).plan), (file) =>
			Arr.flatMap(file.drafts, (d) => (d.kind === "violation" ? [d.law] : []))
		)
		const bindings = Arr.reduce(
			Arr.filter([...counts], ([k]) => Arr.some(bindingEntries, (entry) => Str.endsWith(entry)(k))),
			0,
			(n, [, k]) => n + k
		)
		const bound = Arr.flatMap(asChange(drafted).files, (f) =>
			Arr.filter(f.drafts, (d) => d.kind === "step" || d.kind === "violation")
		).length
		return { checked: checked.length, compiles, bindings, bound }
	})
