/**
 * A body the names give, read at two places of one statement, is read apart at each (program/isolation/extract.ts
 * Statement.fresh): a row policy's predicate at each read of its table (Walk #policed), a world function's body at each
 * call (Walk #inlined), a view's definition at each read of the view (Walk #defined), as PostgreSQL's rewriter copies
 * each into every place it reads it. Each walk's reads bind its own row, its own argument and one another. Before, the
 * walk kept the place of the first read of each node (Walk `places`), and each query's columns the bindings its first
 * walk carried (Statement #carried), so a read of the second walk bound at a column of the body's own source bound the
 * first walk's read: education's teacher write read Enrollment, at the Assignment a second walk of its policy found, as
 * the row of the first walk's Assignment (census B5).
 *
 * The box: a body reading R and S at R's a, directly (`FROM app.r AS r, app.s AS s WHERE s.c_id = r.c_a`) or through a
 * derived table of R's a (`FROM (SELECT r.c_a AS v FROM app.r AS r OFFSET 0) AS d, app.s AS s WHERE s.c_id = d.v`), the
 * one node however often the names give it: W's policy, R at r.c_id = the row's b, read by `SELECT 1 FROM app.w AS w1,
 * app.w AS w2 WHERE w1.c_id = $1 AND w2.c_id = $2`; app.f's body, R at r.c_id = its argument, called by
 * `SELECT app.f($1), app.f($2)`; or app.v's definition, R at no key, read by `SELECT 1 FROM app.v AS v1, app.v AS v2`:
 * 6 cases.
 *
 * Oracle: a model: the k-th walk's reads are the statement's k-th R and k-th S; its S binds id to its own R's a
 * (ReadBinding `stored`), and its R binds id to its own W's b under the policy, and to its own call's argument, $k, in
 * the function.
 */

import { assert } from "@bjornpagen/testing/assert"
import { boolean, element, finite, type Gen } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import type { ReadBinding, ReadFact } from "#compiler/analysis/isolation/facts.ts"
import {
	argumentColumn,
	argumentsRow,
	type ExtractNames,
	memberFacts,
	policyRow
} from "#compiler/program/isolation/extract.ts"
import type { Expr, OperandSelect, QualifiedFunctionRef, Select } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	core,
	derived,
	eq,
	exists,
	lit,
	operandSelect,
	param,
	proved,
	qualifiedCall,
	select,
	table,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { writtenCorrelated } from "#compiler/sql/written.ts"
import { NAMES } from "#test/unit/program/isolation/extract.fixtures.ts"

type Via = "policy" | "function" | "view"

interface Case {
	/** What gives the body: W's policy, app.f, or app.v's definition. */
	readonly via: Via
	/** Whether S reads R's a through a derived table, else from R's own source. */
	readonly derived: boolean
}

const caseGen: Gen<Case> = (s) => ({
	via: s.draw(element(["policy", "function", "view"] as const)),
	derived: s.draw(boolean)
})

const F: QualifiedFunctionRef = {
	kind: "qualified",
	schema: "app",
	name: "f",
	volatility: "STABLE"
}

/** The body's query: R, at r.c_id = `key` where one is given, and S at R's a. */
const bodyQuery = (c: Case, key: Expr | undefined): OperandSelect => {
	const keyed = key === undefined ? undefined : eq(col("r", "c_id"), key)
	if (!c.derived) {
		const joined = eq(col("s", "c_id"), col("r", "c_a"))
		return operandSelect(
			core(
				[targetAs(col("s", "c_b"), "b")],
				[table("app", "r", "r"), table("app", "s", "s")],
				[keyed === undefined ? joined : and([keyed, joined])]
			)
		)
	}
	const inner: OperandSelect = {
		...operandSelect(
			core(
				[targetAs(col("r", "c_a"), "v")],
				[table("app", "r", "r")],
				keyed === undefined ? [] : [keyed]
			)
		),
		fence: "barrier"
	}
	return operandSelect(
		core(
			[targetAs(col("s", "c_b"), "b")],
			[derived(inner, "d"), table("app", "s", "s")],
			[eq(col("s", "c_id"), col("d", "v"))]
		)
	)
}

/** The names, each body the one node every call of theirs gives. */
const namesOf = (c: Case): ExtractNames => {
	const policy = exists(writtenCorrelated, () => bodyQuery(c, col(policyRow, "c_b")))
	const body = exists(writtenCorrelated, () => bodyQuery(c, col(argumentsRow, argumentColumn(0))))
	const definition = { query: bodyQuery(c, undefined), columns: ["b"] }
	return {
		...NAMES,
		policyOf: (t) =>
			c.via === "policy" && t.schema === "app" && t.name === "w" ? policy : undefined,
		callOf: (fn) =>
			c.via === "function" && fn.schema === F.schema && fn.name === F.name
				? { kind: "inlined", body }
				: NAMES.callOf(fn),
		definitionOf: (t) =>
			c.via === "view" && t.schema === "app" && t.name === "v" ? definition : undefined
	}
}

const ONE = targetAs(lit.int(1, types.integer), "one")

const statementOf = (c: Case): Select => {
	switch (c.via) {
		case "policy":
			return select(
				proved(
					"keyed",
					core(
						[ONE],
						[table("app", "w", "w1"), table("app", "w", "w2")],
						[
							eq(col("w1", "c_id"), param(1, types.integer)),
							eq(col("w2", "c_id"), param(2, types.integer))
						]
					)
				)
			)
		case "function":
			return select(
				proved(
					"oneRow",
					core(
						[
							targetAs(qualifiedCall(F, [param(1, types.integer)]), "a"),
							targetAs(qualifiedCall(F, [param(2, types.integer)]), "b")
						],
						[],
						[]
					)
				)
			)
		case "view":
			return select(
				proved("keyed", core([ONE], [table("app", "v", "v1"), table("app", "v", "v2")], []))
			)
	}
}

/** The places of the reads of `relation`, in the order the walk found them. */
const placesOf = (reads: ReadonlyArray<ReadFact>, relation: string): ReadonlyArray<number> =>
	Arr.flatMap(reads, (r, i) => (r.relation === relation ? [i] : []))

/** What a read binds `field` to, none where it binds it to nothing. */
const boundAt = (read: ReadFact | undefined, field: string): ReadBinding | undefined =>
	Option.getOrUndefined(Arr.findFirst(read?.bound ?? [], (b) => b.field === field))?.by

const storedAt = (read: number | undefined, field: string): ReadBinding | undefined =>
	read === undefined ? undefined : { kind: "stored", at: { uses: [], read, field } }

export const aBodyReadAtTwoPlacesBindsEachWalksOwnReads = property.exhaust(finite(caseGen), {
	box: "R and S at R's a, directly or through a derived table, as W's policy read at two reads of W, app.f's body at two calls, or app.v's definition at two reads of the view",
	needs: {},
	situations: [],
	check: () => (c: Case) =>
		Effect.sync(() => {
			const label = `${c.via}, S at R's a ${c.derived ? "through a derived table" : "directly"}`
			const facts = memberFacts("member", [statementOf(c)], namesOf(c), (_s, n) => ({
				kind: "param",
				name: `p${n}`
			}))
			const reads = facts.statements[0].reads
			const rs = placesOf(reads, "R")
			const ss = placesOf(reads, "S")
			const ws = placesOf(reads, "W")
			assert.equal(rs.length, 2, `${label}: each walk reads R`)
			assert.equal(ss.length, 2, `${label}: each walk reads S`)
			for (const k of [0, 1]) {
				const r = rs[k]
				const s = ss[k]
				assert.deepEqual(
					boundAt(s === undefined ? undefined : reads[s], "id"),
					storedAt(r, "a"),
					`${label}: walk ${k}'s S is bound at id to walk ${k}'s R's a`
				)
				const own = r === undefined ? undefined : reads[r]
				if (c.via === "policy") {
					assert.deepEqual(
						boundAt(own, "id"),
						storedAt(ws[k], "b"),
						`${label}: walk ${k}'s R is bound at id to its own W's b`
					)
				}
				if (c.via === "function") {
					assert.deepEqual(
						boundAt(own, "id"),
						{ kind: "param", name: `p${k + 1}` },
						`${label}: walk ${k}'s R is bound at id to its own call's argument`
					)
				}
			}
		}),
	oracle: {
		kind: "second-implementation",
		name: "a model: the k-th walk's S is bound to the k-th R's a, its R to its own W's b or its own call's argument"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original:
				'found.context.reader === "owner" ? undefined : this.#statement.names.policyOf(table)',
			replacement: "undefined",
			why: "A read under the writer's row policy read as no policy's: the rows its USING holds it to go unread, so a read the policy narrows binds nothing its predicate binds (its policed-reads witness unreached since F-PUT 26dc2598, reached by this property's bodies)."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original: "\t\treturn structuredClone(body)\n",
			replacement: "\t\treturn body\n",
			why: "Every walk reads the one node, as before B5: the second walk's S binds the first walk's R; the property fails in every case."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original: "\t\t\tthis.#statement.fresh(policy),\n",
			replacement: "\t\t\tpolicy,\n",
			why: "Each read of W walks the one predicate: the second walk's S binds the first walk's R; the policy's cases fail."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original: "\t\t\tthis.#statement.fresh(body),\n",
			replacement: "\t\t\tbody,\n",
			why: "Each call of app.f walks the one body: the second call's S binds the first call's R; the function's cases fail."
		},
		{
			file: "packages/engine/src/program/isolation/extract.ts",
			original: "namedQuery(this.#statement.fresh(definition.query), definition.columns)",
			replacement: "namedQuery(definition.query, definition.columns)",
			why: "Each read of app.v walks the one definition: the second read's S binds the first read's R; the view's cases fail."
		}
	]
})
