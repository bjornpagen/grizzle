/** What generated-bindings.test.ts reads: its drawn login, compiled for READ COMMITTED as generate compiles it. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import type { ReadBinding } from "#compiler/analysis/isolation/facts.ts"
import type { ExtractNames, Generation } from "#compiler/program/isolation/extract.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto } from "#compiler/public/compute.ts"
import { generated, int4, sha256 } from "#compiler/public/fields.ts"
import { param as queryParam, query, v } from "#compiler/public/query.ts"
import { key, login, on, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import type { Expr, QualifiedFunctionRef, SqlStatement } from "#compiler/sql/ast.ts"
import {
	col,
	core,
	eq,
	param,
	proved,
	qualifiedCall,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { changeLogin } from "#test/support/change-login.ts"

/** R's key beyond its primary key (b): its digest h of its text p, beside its caller field a, or h alone. */
export type Unique = "(a, h)" | "(h)"

/** Where the inserted rows' p comes from: a declared parameter, one value; or a relation input's rows, one per row. */
export type PathSource = "a parameter" | "a relation input"

/** A case: R's key beyond its primary key, and where its writer's p comes from. */
export interface Drawn {
	readonly unique: Unique
	readonly source: PathSource
}

/** A text of any length, which no key may hold: what a digest stands for in a key. */
const Path = str.regex("^.*$", "su")

const uniques = ["(a, h)", "(h)"] as const satisfies ReadonlyArray<Unique>
const sources = ["a parameter", "a relation input"] as const satisfies ReadonlyArray<PathSource>

export const drawnGen: Gen<Drawn> = (source) => ({
	unique: source.draw(element(uniques)),
	source: source.draw(element(sources))
})

/**
 * The login of a case as its change members compile (test/support/change-login.ts changeLogin): R(b, a, p,
 * h = Crypto.sha256(p)) keyed (b), with a key over h as `unique` says, and one role inserting it from its parameters, p a
 * parameter's or each row of a relation input's: its statement probes that key at h's generation over the p it proposes,
 * the arbitration PostgreSQL's unique check decides at that whole key.
 */
export const generatedLoginOf = ({ unique, source }: Drawn) => {
	const R = relation.generated("R", { b: int4, a: int4, p: Path }, ["b"], (row) => ({
		h: generated(sha256, Crypto.sha256(row.p))
	}))
	const Digests = schema(
		"GeneratedBindings",
		[R],
		[unique === "(a, h)" ? key(on(R, "a", "h")) : key(on(R, "h"))]
	)
	const writer = role(
		Digests,
		"writer",
		{ R },
		{ writes: { R: "insert" }, contexts: [], scope: {} }
	)
	const rows =
		source === "a parameter"
			? query(writer).rule((r) =>
					r.find({ b: queryParam("b", int4), a: queryParam("a", int4), p: queryParam("p", Path) })
				)
			: query(writer).rule((r) => {
					const texts = r.relation("texts", { p: Path })
					const { p } = v(texts, "text")
					return r
						.match(texts, { p })
						.find({ b: queryParam("b", int4), a: queryParam("a", int4), p })
				})
	const add = ChangeSet.empty(writer).insert(writer.relations.R, rows)
	const value = login(Digests, "app", [writer], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(writer, { add })]
	})
	return changeLogin(value)
}

/**
 * What the compared side of `w.c_g = <side>` is, where W's column c_g is generated as `app.f(c_a)`, c_h as
 * `app.f2(c_a, c_a)` and c_i as a copy of c_a: a generation over a parameter, over a literal, over the read's own column;
 * another function over a parameter; a generation over too many arguments; c_h's over one parameter twice, or over two
 * parameters; c_i's compared with a function of a parameter, which a copy's generation spells whole.
 */
export type Side =
	| "f over a parameter"
	| "f over a literal"
	| "f over the read's own column"
	| "another function over a parameter"
	| "f over two arguments"
	| "f2 over one parameter twice"
	| "f2 over two parameters"
	| "a copy over a function of a parameter"

const sides = [
	"f over a parameter",
	"f over a literal",
	"f over the read's own column",
	"another function over a parameter",
	"f over two arguments",
	"f2 over one parameter twice",
	"f2 over two parameters",
	"a copy over a function of a parameter"
] as const satisfies ReadonlyArray<Side>

export const sideGen: Gen<Side> = element(sides)

const fnRef = (name: string): QualifiedFunctionRef => ({
	kind: "qualified",
	schema: "app",
	name,
	volatility: "IMMUTABLE"
})

/** A column of the row a generation expression reads: a column of no table. */
const input = (column: string): Expr => ({ kind: "column", table: undefined, column })

/** The field each column of W's table holds. */
const W_FIELDS: ReadonlyMap<string, string> = new Map([
	["c_a", "a"],
	["c_b", "b"],
	["c_g", "g"],
	["c_h", "h"],
	["c_i", "i"]
])

/** W's generated columns: c_g = app.f(c_a), c_h = app.f2(c_a, c_a), c_i = c_a. */
const GENERATIONS: ReadonlyArray<Generation> = [
	{
		relation: "W",
		field: "g",
		column: "c_g",
		expr: qualifiedCall(fnRef("f"), [input("c_a")]),
		fields: W_FIELDS
	},
	{
		relation: "W",
		field: "h",
		column: "c_h",
		expr: qualifiedCall(fnRef("f2"), [input("c_a"), input("c_a")]),
		fields: W_FIELDS
	},
	{ relation: "W", field: "i", column: "c_i", expr: input("c_a"), fields: W_FIELDS }
]

const P1 = param(1, types.integer)
const P2 = param(2, types.integer)
const THREE = { kind: "literal", value: { kind: "int", value: 3n }, type: types.integer } as const

/** The column `side` is compared with, and the side itself. */
const comparedOf = (side: Side): readonly [string, Expr] => {
	switch (side) {
		case "f over a parameter":
			return ["c_g", qualifiedCall(fnRef("f"), [P1])]
		case "f over a literal":
			return ["c_g", qualifiedCall(fnRef("f"), [THREE])]
		case "f over the read's own column":
			return ["c_g", qualifiedCall(fnRef("f"), [col("w", "c_b")])]
		case "another function over a parameter":
			return ["c_g", qualifiedCall(fnRef("other"), [P1])]
		case "f over two arguments":
			return ["c_g", qualifiedCall(fnRef("f"), [P1, P2])]
		case "f2 over one parameter twice":
			return ["c_h", qualifiedCall(fnRef("f2"), [P1, P1])]
		case "f2 over two parameters":
			return ["c_h", qualifiedCall(fnRef("f2"), [P1, P2])]
		case "a copy over a function of a parameter":
			return ["c_i", qualifiedCall(fnRef("other"), [P1])]
	}
}

/** `SELECT 1 FROM app.w AS w WHERE w.<column> = <side>`. */
export const sideStatement = (side: Side): SqlStatement => {
	const [column, compared] = comparedOf(side)
	return select(
		proved(
			"keyed",
			core([targetAs(THREE, "x")], [table("app", "w", "w")], [eq(col("w", column), compared)])
		)
	)
}

/** The names the statement is read by: app.w is W, its columns its fields, every function reads no table. */
export const SIDE_NAMES: ExtractNames = {
	relationOf: (t) => (t.schema === "app" && t.name === "w" ? "W" : undefined),
	columnOf: (relation, column) => {
		const field = relation === "W" ? W_FIELDS.get(column) : undefined
		return field === undefined ? undefined : { kind: "field", field }
	},
	callOf: () => ({ kind: "nothing" }),
	policyOf: () => undefined,
	definitionOf: () => undefined,
	generatedOf: (relation) => (relation === "W" ? GENERATIONS : []),
	generatedLawColumnsOf: () => []
}

/**
 * The model: the field a side binds and its binding, where it binds one. A generation over values the call holds binds
 * its column to that generation (ReadBinding `computed`), its column read once per input; a generation over the read's
 * own column, another function or another shape binds nothing, and so does a copy's: it computes nothing of its input.
 */
export const expectedOf = (
	side: Side
): { readonly field: string; readonly by: ReadBinding } | undefined => {
	const p1: ReadBinding = { kind: "param", name: "p1" }
	switch (side) {
		case "f over a parameter":
			return {
				field: "g",
				by: { kind: "computed", relation: "W", field: "g", inputs: [{ field: "a", by: p1 }] }
			}
		case "f over a literal":
			return {
				field: "g",
				by: {
					kind: "computed",
					relation: "W",
					field: "g",
					inputs: [
						{
							field: "a",
							by: {
								kind: "constant",
								spelled: printExpr(THREE),
								value: THREE.value,
								type: THREE.type
							}
						}
					]
				}
			}
		case "f2 over one parameter twice":
			return {
				field: "h",
				by: { kind: "computed", relation: "W", field: "h", inputs: [{ field: "a", by: p1 }] }
			}
		case "f over the read's own column":
		case "another function over a parameter":
		case "f over two arguments":
		case "f2 over two parameters":
		case "a copy over a function of a parameter":
			return undefined
	}
}
