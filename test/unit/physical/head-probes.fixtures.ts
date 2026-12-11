/**
 * What head-probes.test.ts reads: its box of clocked schemas, a unit's clocks sharing the unit's head or each clock its
 * child's own, keyed by one field or two, and every read of a head's table in a routine each case's installation
 * creates, with the advice the routine is planned under (sql/advice.ts).
 */

import { nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { regex } from "arkregex"
import { Array as Arr, Option, String as Str } from "effect"
import { headStamper } from "#compiler/physical/ddl/stamps.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { instant, int4 } from "#compiler/public/fields.ts"
import { type AnyRelation, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { FromSource, ObjectName, SqlStatement } from "#compiler/sql/ast.ts"
import { identityHooks, Transform } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { owning } from "#test/support/policy.ts"
import { pinnedAdvice } from "#test/support/unit/sql/advice.fixtures.ts"

/** Whose head a case's clocks stamp: the unit's every relation of it shares, or each clock its own child's. */
type Scope = "unit" | "child"

/** A clock's child, the key its head is keyed by: an integer, a text, or both. */
type Key = "int4" | "text" | "pair"

/** One case: `clocks` relations, each of one clock `at` keyed after its child `key`, stamped from `scope`'s head. */
export interface Shape {
	readonly scope: Scope
	readonly key: Key
	readonly clocks: 1 | 2
}

/** The box: each scope, each key and one or two clocks. */
const shapes: ReadonlyArray<Shape> = Arr.flatMap(["unit", "child"] as const, (scope) =>
	Arr.flatMap(["int4", "text", "pair"] as const, (key) =>
		Arr.map([1, 2] as const, (clocks): Shape => ({ scope, key, clocks }))
	)
)

export const shapeGen: Gen<Shape> = (s) =>
	s.draw(element(nonEmpty(shapes, "the box holds a shape")))

/** A text key's field. */
const word = str.regex("^[a-z]{1,8}$")

/** The relations M1 and M2 over the child `key`, a case's first `clocks` of them: each its child's fields, then its
 * clock `at`, all its key. */
const relationsOf = (key: Key): ReadonlyArray<AnyRelation> => {
	switch (key) {
		case "int4":
			return [
				relation("M1", { s: int4, at: instant }, ["s", "at"]),
				relation("M2", { s: int4, at: instant }, ["s", "at"])
			]
		case "text":
			return [
				relation("M1", { s: word, at: instant }, ["s", "at"]),
				relation("M2", { s: word, at: instant }, ["s", "at"])
			]
		case "pair":
			return [
				relation("M1", { s: int4, t: word, at: instant }, ["s", "t", "at"]),
				relation("M2", { s: int4, t: word, at: instant }, ["s", "t", "at"])
			]
	}
}

/** The unit `U` over the child `key`, which every relation of a case holds first. */
const unitOf = (key: Key) => {
	switch (key) {
		case "int4":
			return unit("U", { s: int4 }, "keyed")
		case "text":
			return unit("U", { s: word }, "keyed")
		case "pair":
			return unit("U", { s: int4, t: word }, "keyed")
	}
}

/** `shape`'s schema: its relations, M1 and M2 where it holds two, under U where its scope is the unit's. */
const schemaOf = (shape: Shape) =>
	schema(
		"head_probes",
		Arr.take(relationsOf(shape.key), shape.clocks),
		shape.scope === "unit" ? [unitOf(shape.key)] : []
	)

/** A read of a head's table in a routine an installation creates: the routine, its read's alias, the head's primary
 * key as an advice names it (`<schema>.<name>`), and the advice the routine is planned under. */
interface HeadRead {
	readonly routine: string
	readonly alias: string
	readonly key: string
	readonly advice: string
}

/** Whether two object names name one object. */
const sameName = (a: ObjectName, b: ObjectName): boolean =>
	a.schema === b.schema && a.name === b.name

/** Every head's table `statements` create, each a table of a stamper column (physical/ddl/stamps.ts), with its
 * primary key as an advice names it. */
const headsIn = (
	statements: ReadonlyArray<SqlStatement>
): ReadonlyArray<{ readonly table: ObjectName; readonly key: string }> =>
	Arr.flatMap(statements, (s) =>
		s.kind === "createTable" && Arr.some(s.columns, (c) => c.name === headStamper)
			? [{ table: s.table, key: `${s.table.schema}.${s.primaryKey.name}` }]
			: []
	)

/** The stored table a FROM source reads and the alias a plan names its read by: a read's, or a probe's per row, its
 * inner alias (sql/ast.ts FromSource `table`, `read`, `probe`); none for any other source. */
const storedReadOf = (
	source: FromSource
): { readonly table: ObjectName; readonly alias: string } | undefined => {
	switch (source.kind) {
		case "table":
		case "read":
			return { table: source.table, alias: source.alias }
		case "probe":
			return { table: source.table, alias: source.inner }
		case "view":
		case "arrays":
		case "context":
		case "cte":
		case "derived":
		case "enclosing":
		case "function":
		case "transition":
		case "values":
			return undefined
	}
}

/** Every read of a head's table in a routine `shape`'s installation creates, at any depth of its body. */
export const headReadsOf = (shape: Shape): ReadonlyArray<HeadRead> => {
	const owned = owning(schemaOf(shape))
	const { statements } = succeeded(compileInstallation(owned, installOptions(owned, "pinned")))
	const heads = headsIn(statements)
	return Arr.flatMap(statements, (s) => {
		if (s.kind !== "createFunction" || s.security !== "DEFINER") {
			return []
		}
		const reads: Array<HeadRead> = []
		new Transform({
			...identityHooks,
			fromSource: (source) => {
				const read = storedReadOf(source)
				const head =
					read === undefined
						? Option.none()
						: Arr.findFirst(heads, (h) => sameName(h.table, read.table))
				if (read !== undefined && Option.isSome(head)) {
					reads.push({
						routine: s.name.name,
						alias: read.alias,
						key: head.value.key,
						advice: pinnedAdvice(s.advice)
					})
				}
				return source
			}
		}).createFunction(s)
		return reads
	})
}

/** An item of advice text over no parenthesized group, `<TAG>(<targets>)`, a scan's among them, as sql/advice.ts
 * prints one; a join order's or a join method's item nesting a group matches as none. */
const adviceItem = regex("[A-Z_]+\\([^()]*\\)", "g")

/** Whether `read`'s routine is advised to read its head through the head's primary key: an index scan of it, or an
 * index-only one, at the read's alias. */
export const probesItsKey = (read: HeadRead): boolean =>
	Str.match(adviceItem)(read.advice).pipe(
		Option.getOrElse(() => []),
		Arr.some(
			(item) =>
				(Str.startsWith(`INDEX_SCAN(${read.alias}@`)(item) ||
					Str.startsWith(`INDEX_ONLY_SCAN(${read.alias}@`)(item)) &&
				Str.endsWith(` ${read.key})`)(item)
		)
	)
