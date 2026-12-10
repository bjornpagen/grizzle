/** What the property of key-once.test.ts reads: its box, the schema each case installs and the reads of its CHECK. */

import { defined } from "@bjornpagen/testing/assert"
import { type Gen, oneOf, constant } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { identity } from "#compiler/core/identity.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic } from "#compiler/public/compute.ts"
import { Bit, bit, closedId, int4 } from "#compiler/public/fields.ts"
import { check, closed, relation, schema } from "#compiler/public/schema.ts"
import { own, rostersOf } from "#compiler/schema/own.ts"
import { schemaDescOf } from "#compiler/schema/schema.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { identityHooks, transformExpr } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"

/** How one closed read of a chain is keyed: by the code before it alone, or by it and the row's own `b`. */
export type Link = "one field" | "two fields"

/** What the chain's last code is read by: an equality with the row's `b`, a membership in a closed row, or a closed
 * row read whole and compared with the row's set. */
export type End = "equality" | "member of a row" | "a row read whole"

/** One case: a chain of `depth` closed reads from the row's `a`, each keyed as `link` says, read at its end by `end`. */
export interface Chain {
	readonly depth: number
	readonly link: Link
	readonly end: End
}

/** The deepest chain the box holds: 3^6 = 729 copies of the row's `a` where a read stated its key three times. */
const deepest = 6

/** The box: every depth from 1 to `deepest`, each link and each end. */
export const box: Gen<Chain> = oneOf(
	Arr.flatMap(Arr.range(1, deepest), (depth) =>
		Arr.flatMap(["one field", "two fields"] as const, (link) =>
			Arr.map(["equality", "member of a row", "a row read whole"] as const, (end): Gen<Chain> =>
				constant({ depth, link, end })
			)
		)
	)
)

const Code = closed.ordered("Code", ["c0", "c1", "c2", "c3"])
/** Each code's next, every code's: a closed read stands only at a key its relation holds. */
const Next = closed.relation(
	"Next",
	{ from: closedId(Code), to: closedId(Code) },
	["from"],
	[
		{ from: "c0", to: "c1" },
		{ from: "c1", to: "c2" },
		{ from: "c2", to: "c0" },
		{ from: "c3", to: "c3" }
	]
)
const codes = ["c0", "c1", "c2", "c3"] as const
/** A code of each pair of codes, every pair's, their codes' sum modulo four: a read keyed by two fields. */
const Pair = closed.relation(
	"Pair",
	{ from: closedId(Code), with: closedId(Code), to: closedId(Code) },
	["from", "with"],
	Arr.flatMap(codes, (from, i) =>
		Arr.map(codes, (other, j) => ({
			from,
			with: other,
			to: defined(codes[(i + j) % codes.length], "a code")
		}))
	)
)
/** Which codes each code admits: the rows a chain's end reads. */
const Admits = closed.relation(
	"Admits",
	{ code: closedId(Code), admitted: closedId(Code) },
	["code", "admitted"],
	[
		{ code: "c0", admitted: "c1" },
		{ code: "c1", admitted: "c1" },
		{ code: "c1", admitted: "c3" },
		{ code: "c3", admitted: "c0" }
	]
)
const T = relation("T", { k: int4, a: closedId(Code), b: closedId(Code), codes: bit(Code) }, ["k"])

/** The one check a case's schema holds of T: its chain from `a`, read at its end. */
const checkOf = (chain: Chain) =>
	check("chained", T, (r) => {
		const step = (code: Parameters<typeof Next.at>[1]) =>
			chain.link === "one field" ? Next.at("to", code) : Pair.at("to", code, r.b)
		const read = (depth: number): ReturnType<typeof step> =>
			depth === 1 ? step(r.a) : step(read(depth - 1))
		const last = read(chain.depth)
		switch (chain.end) {
			case "equality":
				return Logic.eq(last, r.b)
			case "member of a row":
				return Bit.subset(Bit.singleton(r.b), Admits.row(last))
			case "a row read whole":
				return Bit.subset(Admits.row(last), r.codes)
		}
	})

/**
 * The column references of `predicate` once every row function it calls is read in its place: each call of a function
 * whose body `bodies` holds stands for its body with each positional parameter its argument at that position
 * (physical/ddl/row-functions.ts called), so a column is counted as often as the expression PostgreSQL evaluates
 * states it.
 */
const inlined = (predicate: Expr, bodies: ReadonlyMap<string, Expr>): Expr =>
	transformExpr(predicate, {
		...identityHooks,
		expr: (node) => {
			if (node.kind !== "call" || node.fn.kind !== "qualified") {
				return node
			}
			const body = bodies.get(node.fn.name)
			if (body === undefined) {
				return node
			}
			const args = node.args
			return inlined(
				transformExpr(body, {
					...identityHooks,
					expr: (e) =>
						e.kind === "param"
							? defined(args[e.slot.number - 1], `the argument of $${e.slot.number}`)
							: e
				}),
				bodies
			)
		}
	})

/** How many times `expr` states the column `column`. */
const referencesOf = (expr: Expr, column: string): number => {
	let count = 0
	transformExpr(expr, {
		...identityHooks,
		expr: (node) => {
			if (node.kind === "column" && node.column === column) {
				count += 1
			}
			return node
		}
	})
	return count
}

/** A case's CHECK as PostgreSQL evaluates it: how many times it states the chain's root `a`, and how many closed
 * reads (width_bucket searches) it makes. */
export const installedReads = (
	chain: Chain
): { readonly roots: number; readonly searches: number } => {
	const S = schema("KeyOnce", [Code, Next, Pair, Admits, T], [checkOf(chain)])
	const owned = succeeded(own(defined(schemaDescOf(S), "the case's description")))
	const installation = succeeded(
		compileInstallation(
			owned,
			completeInstallOptions(
				owned,
				[identity.schema(parsedSchemaName("keyonce"))],
				[],
				[],
				firstCodebook(rostersOf(owned)),
				"pinned"
			)
		)
	)
	const predicates = Arr.flatMap(installation.manifest.objects, (o) =>
		o.kind === "table"
			? Arr.flatMap(o.ddl, (statement) =>
					statement.kind === "createTable"
						? Arr.flatMap(statement.secondary, (c) =>
								c.kind === "check" && c.name === "chained" ? [c.predicate] : []
							)
						: []
				)
			: []
	)
	const bodies = new Map(
		Arr.flatMap(installation.manifest.objects, (o) =>
			Arr.flatMap(o.ddl, (statement) =>
				statement.kind === "createConstant" && statement.language === "plpgsql"
					? [[statement.name.name, statement.body] as const]
					: []
			)
		)
	)
	const predicate = inlined(
		defined(predicates.length === 1 ? predicates[0] : undefined, "the one CHECK asked"),
		bodies
	)
	let searches = 0
	transformExpr(predicate, {
		...identityHooks,
		expr: (node) => {
			if (node.kind === "call" && node.fn.kind === "builtin" && node.fn.name === "width_bucket") {
				searches += 1
			}
			return node
		}
	})
	return { roots: referencesOf(predicate, "a"), searches }
}
