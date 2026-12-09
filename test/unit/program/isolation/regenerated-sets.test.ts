/**
 * An update's write states each stored generated column its assignments change, at its generation over the row it
 * makes (program/isolation/extract.ts regeneratedBy, regeneratedBinding; analysis/isolation/facts.ts WriteFact `sets`,
 * ReadBinding `computed`): PostgreSQL computes the column again from the row it writes, so a borrow keyed at it, a
 * foreign key check's or a law's, is keyed at that generation, never at the value the row it found held. Before (Neon
 * borrows.4, beside finding 1), a write stated only the columns it assigns, so the row it makes kept the found row's
 * generated column: a described put of R(b, p, h = p) assigning p, whose h is contained in T, borrowed T's unit shared at
 * the h a lookup of R at b finds, the row's before the update, and so held none of the T row the update's h names.
 *
 * The box, extracted: UPDATE app.w AS t SET c_a = <value> WHERE t.c_id = $1, W's c_g generated as app.f(c_a), c_h as
 * app.f2(c_a, c_b) and c_i a copy of c_a, the value $2, t.c_b, a value bound to nothing, or c_a kept with c_b assigned
 * $2: 4 cases. And compiled, as generate compiles it: R(b, p, h = p) keyed (b) in a unit at b, h contained in T(x) under
 * a unit at x, one role putting R by a rule that reads it at :b, its p :p: 1 case. And its digest: R's p a text, h its
SHA-256 (Crypto.sha256), T's x a digest, R put so or inserted at :b and :p: 1 case.
 *
 * Oracle: a model: W's write sets each column it assigns as it assigns it, and each generated column its assignments
 * change at that column's generation over its inputs, each assigned or kept by the row the update finds, none where an
 * input binds nothing, a copy's as its input's binding; and the put borrows T's unit shared at :p, faulting nothing; and
the digest's put faults as the insert of the row it makes does: a computed binding keys no unit (analysis/isolation/
borrows.ts), so both are refused at compile, the same law at the same occurrence, the update no longer borrowing at
the found row's old digest.
 *
 * Features: each value, and the put.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Result } from "effect"
import {
	type AssignedValue,
	bindingText,
	type ReadBinding
} from "#compiler/analysis/isolation/facts.ts"
import type { Borrow } from "#compiler/core/certificate.ts"
import {
	type ExtractNames,
	type Generation,
	memberFacts
} from "#compiler/program/isolation/extract.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { query } from "#compiler/public/query.ts"
import {
	contained,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import type { Assignment, Expr, QualifiedFunctionRef, Update } from "#compiler/sql/ast.ts"
import {
	binary,
	col,
	eq,
	lit,
	objectName,
	param,
	qualifiedCall,
	types
} from "#compiler/sql/build.ts"
import { assignments, ungenerated } from "#compiler/sql/generation.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

type Value =
	| "c_a assigned a parameter"
	| "c_a assigned the target's own c_b"
	| "c_a assigned a value bound to nothing"
	| "c_b assigned a parameter"

type Feature =
	| Value
	| "a put of a generated field's input"
	| "a put of a digest's input beside its insert"

const values = [
	"c_a assigned a parameter",
	"c_a assigned the target's own c_b",
	"c_a assigned a value bound to nothing",
	"c_b assigned a parameter"
] as const satisfies ReadonlyArray<Value>

const fnRef = (name: string): QualifiedFunctionRef => ({
	kind: "qualified",
	schema: "app",
	name,
	volatility: "IMMUTABLE"
})

/** A column of the row a generation expression reads: a column of no table. */
const input = (column: string): Expr => ({ kind: "column", table: undefined, column })

const F = qualifiedCall(fnRef("f"), [input("c_a")])
const F2 = qualifiedCall(fnRef("f2"), [input("c_a"), input("c_b")])

/** W's generated columns: c_g = app.f(c_a), c_h = app.f2(c_a, c_b), c_i = c_a. */
const GENERATIONS: ReadonlyArray<Generation> = [
	{ column: "c_g", expr: F },
	{ column: "c_h", expr: F2 },
	{ column: "c_i", expr: input("c_a") }
]

/** The names the statement is read by: app.w is W, its columns its fields. */
const W_NAMES: ExtractNames = {
	relationOf: (t) => (t.schema === "app" && t.name === "w" ? "W" : undefined),
	fieldOf: (relation, column) =>
		relation === "W"
			? new Map([
					["c_id", "id"],
					["c_a", "a"],
					["c_b", "b"],
					["c_g", "g"],
					["c_h", "h"],
					["c_i", "i"]
				]).get(column)
			: undefined,
	callOf: () => ({ kind: "nothing" }),
	policyOf: () => undefined,
	definitionOf: () => undefined,
	generatedOf: (relation) => (relation === "W" ? GENERATIONS : []),
	generatedLawColumnsOf: () => []
}

const P2 = param(2, types.integer)

const assignmentOf = (v: Value): Assignment => {
	switch (v) {
		case "c_a assigned a parameter":
			return { column: "c_a", value: P2 }
		case "c_a assigned the target's own c_b":
			return { column: "c_a", value: col("t", "c_b") }
		case "c_a assigned a value bound to nothing":
			return { column: "c_a", value: binary("+", P2, lit.int(1, types.integer)) }
		case "c_b assigned a parameter":
			return { column: "c_b", value: P2 }
	}
}

/** `UPDATE app.w AS t SET <assignment> WHERE t.c_id = $1`. */
const updating = (v: Value): Update => ({
	kind: "update",
	with: undefined,
	table: objectName("app", "w"),
	alias: "t",
	set: assignments(ungenerated, "t", [assignmentOf(v)]),
	from: [],
	where: eq(col("t", "c_id"), param(1, types.integer)),
	returning: [],
	region: { kind: "rows", of: "the box's update" }
})

/** The model: W's write's sets, by field, given the place of the update's read of W among its reads. */
const expectedOf = (
	v: Value,
	w: number
): ReadonlyArray<{ readonly field: string; readonly by: AssignedValue }> => {
	const p2: ReadBinding = { kind: "param", name: "p2" }
	const own = (field: string): ReadBinding => ({
		kind: "stored",
		at: [{ uses: [], read: w, field }]
	})
	const bound = (binding: ReadBinding): AssignedValue => ({ kind: "bound", binding })
	const computed = (
		e: Expr,
		inputs: ReadonlyArray<{ readonly column: string; readonly by: ReadBinding }>
	): AssignedValue => bound({ kind: "computed", spelled: printExpr(e), inputs })
	switch (v) {
		case "c_a assigned a parameter":
			return [
				{ field: "a", by: bound(p2) },
				{ field: "g", by: computed(F, [{ column: "c_a", by: p2 }]) },
				{
					field: "h",
					by: computed(F2, [
						{ column: "c_a", by: p2 },
						{ column: "c_b", by: own("b") }
					])
				},
				{ field: "i", by: bound(p2) }
			]
		case "c_a assigned the target's own c_b":
			return [
				{ field: "a", by: bound(own("b")) },
				{ field: "g", by: computed(F, [{ column: "c_a", by: own("b") }]) },
				{
					field: "h",
					by: computed(F2, [
						{ column: "c_a", by: own("b") },
						{ column: "c_b", by: own("b") }
					])
				},
				{ field: "i", by: bound(own("b")) }
			]
		case "c_a assigned a value bound to nothing":
			return [
				{ field: "a", by: { kind: "unbound" } },
				{ field: "g", by: { kind: "unbound" } },
				{ field: "h", by: { kind: "unbound" } },
				{ field: "i", by: { kind: "unbound" } }
			]
		case "c_b assigned a parameter":
			return [
				{ field: "b", by: bound(p2) },
				{
					field: "h",
					by: computed(F2, [
						{ column: "c_a", by: own("a") },
						{ column: "c_b", by: p2 }
					])
				}
			]
	}
}

/** A write's sets in a canonical order: by field. */
const sorted = (
	sets: ReadonlyArray<{ readonly field: string; readonly by: AssignedValue }>
): ReadonlyArray<{ readonly field: string; readonly by: AssignedValue }> =>
	Arr.sort(
		sets,
		Order.mapInput(
			Order.String,
			(s: { readonly field: string; readonly by: AssignedValue }) => s.field
		)
	)

/**
 * The put: R(b, p, h = p) keyed (b), in a unit at b, h contained in T(x) under a unit at x, both mutable, one role
 * putting R by a rule that reads it at :b, its p :p: an UPDATE of R's p at the row the rule finds.
 */
const putLogin = () => {
	const T = relation("T", { x: int4 }, ["x"])
	const R = relation.generated("R", { b: int4, p: int4 }, ["b"], (row) => ({
		h: generated(int4, row.p)
	}))
	const S = schema(
		"RegeneratedSets",
		[T, R],
		[
			contained(on(R, "h"), on(T, "x")),
			unit("Ts", { x: int4 }),
			unit("Bs", { b: int4 }),
			mutable(T),
			mutable(R)
		]
	)
	const admin = role(S, "admin", { T }, { write: ["T"] })
	const writer = role(S, "writer", { R, T }, { write: ["R"] })
	const rows = query(writer).rule((r) =>
		r.match(R, { b: r.param("b", int4) }).find({ b: r.param("b", int4), p: r.param("p", int4) })
	)
	const act = ChangeSet.empty(writer).put(writer.relations.R, rows)
	return login(S, "app", [admin, writer], { workload: [workload(writer, { act })] })
}

/** A text of no bound: R's p, which the digest keys by. */
const Path = str.regex("^.*$", "su")

/**
 * The digest: R(b, p, h = sha256(p)) keyed (b), in a unit at b, h contained in T(x) under a unit at x, both mutable,
 * one role putting R by the rule `putLogin`'s does, or inserting a row at :b and :p.
 */
const digestLogin = (form: "put" | "insert") => {
	const T = relation("T", { x: sha256 }, ["x"])
	const R = relation.generated("R", { b: int4, p: Path }, ["b"], (row) => ({
		h: generated(sha256, Crypto.sha256(row.p))
	}))
	const S = schema(
		"RegeneratedSets",
		[T, R],
		[
			contained(on(R, "h"), on(T, "x")),
			unit("Ts", { x: sha256 }),
			unit("Bs", { b: int4 }),
			mutable(T),
			mutable(R)
		]
	)
	const admin = role(S, "admin", { T }, { write: ["T"] })
	const writer = role(S, "writer", { R, T }, { write: ["R"] })
	const act =
		form === "put"
			? ChangeSet.empty(writer).put(
					writer.relations.R,
					query(writer).rule((r) =>
						r
							.match(R, { b: r.param("b", int4) })
							.find({ b: r.param("b", int4), p: r.param("p", Path) })
					)
				)
			: ChangeSet.empty(writer).insert(
					writer.relations.R,
					query(writer).rule((r) => r.find({ b: r.param("b", int4), p: r.param("p", Path) }))
				)
	return login(S, "app", [admin, writer], { workload: [workload(writer, { act })] })
}

/** The writer's faults of a login's members. */
const writerFaults = (l: ReturnType<typeof digestLogin>) => {
	const writers = Arr.filter(compiledMembers(changeLogin(l)), (m) => m.role === "writer")
	return Arr.flatMap(writers, ({ entry }) => entry.compiled.locks.faults)
}

/** A borrow as the comparison reads it: its unit, its mode and each bound site's keys' fields with what binds them. */
const borrowText = (b: Borrow): string =>
	`${b.lock.kind === "unit" ? b.lock.unit : b.lock.kind} ${b.mode} ${Arr.join(
		Arr.map(b.keys, (k) =>
			k.kind === "bound"
				? Arr.join(
						Arr.map(k.keys, (key) =>
							Arr.join(
								Arr.map(key, (f) =>
									f.source.kind === "found"
										? `${f.field}=found`
										: `${f.field}=${bindingText(f.source)}`
								),
								","
							)
						),
						" | "
					)
				: k.kind
		),
		";"
	)}`

type Drawn =
	| { readonly kind: "extracted"; readonly value: Value }
	| { readonly kind: "compiled" }
	| { readonly kind: "digest" }

const drawnGen: Gen<Drawn> = (source) =>
	source.draw(
		element<Drawn>([
			...Arr.map(values, (value): Drawn => ({ kind: "extracted", value })),
			{ kind: "compiled" },
			{ kind: "digest" }
		])
	)

/** An update's write sets each generated column its assignments change at its generation over the row it makes. */
export const anUpdatesWriteSetsEachGeneratedColumnItsAssignmentsChangeAtItsGenerationOverTheRowItMakes =
	property.exhaust(finite(drawnGen), {
		box: "UPDATE app.w AS t SET c_a = $2 | t.c_b | $2 + 1, or c_b = $2, WHERE t.c_id = $1, c_g = app.f(c_a), c_h = app.f2(c_a, c_b), c_i = c_a; and a put of R(b, p, h = p) at :b, h contained in T; and h = sha256(p), put or inserted",
		needs: {},
		situations: [
			...values,
			"a put of a generated field's input",
			"a put of a digest's input beside its insert"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				if (drawn.kind === "digest") {
					c.note("a put of a digest's input beside its insert")
					assert.deepEqual(
						writerFaults(digestLogin("put")),
						writerFaults(digestLogin("insert")),
						"the digest's put faults as its insert does"
					)
					return
				}
				if (drawn.kind === "compiled") {
					c.note("a put of a generated field's input")
					const writers = Arr.filter(
						compiledMembers(changeLogin(putLogin())),
						(m) => m.role === "writer"
					)
					assert.deepEqual(
						Arr.flatMap(writers, ({ entry }) => entry.compiled.locks.faults),
						[],
						"the put's faults"
					)
					assert.deepEqual(
						Arr.flatMap(writers, ({ entry }) =>
							Arr.filterMap(entry.compiled.locks.borrows, (b) =>
								b.lock.kind === "unit" && b.lock.unit === "Ts"
									? Result.succeed(borrowText(b))
									: Result.failVoid
							)
						),
						["Ts shared x=:p"],
						"the put borrows T's unit at the h its update writes"
					)
					return
				}
				c.note(drawn.value)
				const facts = memberFacts("member", [updating(drawn.value)], W_NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const [statement] = facts.statements
				const w = Option.getOrThrowWith(
					Arr.findFirstIndex(statement.reads, (r) => r.relation === "W"),
					() => new Error("the statement reads W")
				)
				assert.deepEqual(
					Arr.map(statement.writes, (write) => ({
						relation: write.relation,
						sets: sorted(write.sets)
					})),
					[{ relation: "W", sets: expectedOf(drawn.value, w) }],
					`${drawn.value}: W's write`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model: each assigned column as assigned, each generated column they change at its generation over the assigned or kept inputs, none where an input binds nothing; the put borrows T at :p"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t...regenerated.map(\n\t\t\t\t\t(g) => [g.column, regeneratedBinding(g, assigned, target, scope)] as const\n\t\t\t\t)\n",
				replacement: "",
				why: "An update's write states no generated column its assignments change, as before: the row it makes keeps the found row's h, the put borrows T at the h a lookup of R at :b finds, and every extracted case but the one bound to nothing fails, and the digest's put borrows T at the old digest, faulting nothing where its insert faults `law`."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\t\t\t: carriedAt(scope, target, column)\n",
				replacement: "\t\t\t\t: undefined\n",
				why: "A generated column's input the update keeps binds nothing, so every generation over a kept column reads as bound to nothing: c_h, over c_a and c_b, is unbound wherever one alone is assigned."
			}
		]
	})
