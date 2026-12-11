/** What probe-keyed-reads.test.ts reads: its space, its schemas, and the keys each probe statement reads Node at. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Formatter } from "effect"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, type Rule, v } from "#compiler/public/query.ts"
import { check, contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { type FromSource, type LevelAccess, probedColumns } from "#compiler/sql/ast.ts"
import { inertVisitor, visitSelect } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { type FixtureSchema, fixtureInstallation } from "#test/support/compile.ts"
import { judgedStatementsOf } from "#test/support/judge.ts"
import { owning } from "#test/support/policy.ts"

/**
 * One case: a probed rule over definitions over Node, each read more than once, one read at a field another delivers.
 * `containment`: From ⊆ To over `level` (the union of two rules over Node, or a walk of two of its rows over it), To
 * its rows whose `b` is at least their `a` and, where `negated`, a rule reading the level twice, the second at the
 * first's `b`, negating the level's rows whose `b` is below their `a` at the second's `b`. `walk`: a check over a chain
 * `depth` deep of one-rule definitions, each reading the one below twice, the second at the first's `b`.
 */
type Keyed =
	| { readonly shape: "containment"; readonly level: 0 | 1; readonly negated: boolean }
	| { readonly shape: "walk"; readonly depth: 2 | 3 }

export const keyedGen: Gen<Keyed> = (s) =>
	s.draw(element<Keyed["shape"]>(["containment", "walk"])) === "containment"
		? {
				shape: "containment",
				level: s.draw(element<0 | 1>([0, 1])),
				negated: s.draw(element([false, true]))
			}
		: { shape: "walk", depth: s.draw(element<2 | 3>([2, 3])) }

export type KeyedReached =
	| "a union read at a field another read of it delivers"
	| "a negated definition over the union"
	| "a union over a union"
	| "a chain of one-rule definitions"

const Node = relation("Node", { doc: int4, start: int4, parent: int4, kind: int4 }, [
	"doc",
	"start"
])
const Base = schema("probe_keyed", [Node], [])

/** The nodes of kind 1, and those whose parent is of kind 2. */
const leaf = query(Base)
	.rule((r) => {
		const { doc, start, parent } = v(Node, "n")
		return r.match(Node, { doc, start, parent, kind: 1 }).find({ doc, a: start, b: parent })
	})
	.rule((r) => {
		const { doc, start, parent, kind } = v(Node, "n")
		return r
			.match(Node, { doc, start, parent, kind })
			.match(Node, { doc, start: parent, kind: 2 })
			.find({ doc, a: start, b: parent })
	})

/** A walk of two of the leaf's rows, the second at the first's `b`, and the leaf's rows as they are. */
const above = query(Base)
	.rule((r) => {
		const { doc, a, b } = v(leaf, "x")
		const { b: b1 } = v(leaf, "y")
		return r.match(leaf, { doc, a, b }).match(leaf, { doc, a: b, b: b1 }).find({ doc, a, b: b1 })
	})
	.rule((r) => {
		const { doc, a, b } = v(leaf, "x")
		return r.match(leaf, { doc, a, b }).find({ doc, a, b })
	})

type Level = typeof leaf | typeof above

/** The containment's schema over `level`: From its every row, To as the case says, From ⊆ To at (doc, a). */
const containmentOf = (level: Level, negated: boolean): FixtureSchema => {
	const lower = query(Base).rule((r) => {
		const { doc, a, b } = v(level, "w")
		return r.match(level, { doc, a, b }).where(Logic.lt(b, a)).find({ doc, a })
	})
	const metAt = (r: Rule<typeof Base>) => {
		const { doc, a, b } = v(level, "t")
		return r.match(level, { doc, a, b }).where(Logic.ge(b, a)).find({ doc, a })
	}
	const negating = (r: Rule<typeof Base>) => {
		const { doc, a, b } = v(level, "s0")
		const { b: c1 } = v(level, "s1")
		return r
			.match(level, { doc, a, b })
			.match(level, { doc, a: b, b: c1 })
			.where(r.not(lower, { doc, a: c1 }))
			.find({ doc, a })
	}
	const met = query(Base).rule(metAt)
	const From = derived(
		"From",
		query(Base).rule((r) => {
			const { doc, a, b } = v(level, "f")
			return r.match(level, { doc, a, b }).find({ doc, a, b })
		})
	)
	const To = derived("To", negated ? met.rule(negating) : met)
	return schema.extend(
		[Base],
		"probe_keyed_1",
		[From, To],
		[contained(on(From, "doc", "a"), on(To, "doc", "a"))]
	)
}

/** Each node with its parent and kind. */
const node = query(Base).rule((r) => {
	const { doc, start, parent, kind } = v(Node, "n")
	return r.match(Node, { doc, start, parent, kind }).find({ doc, a: start, b: parent, k: kind })
})

/** Walks of two rows of the level below each, the second at the first's `b`: one, two and three levels over Node. */
const walk1 = query(Base).rule((r) => {
	const { doc, a, b, k } = v(node, "x0")
	const { b: b1 } = v(node, "x1")
	return r
		.match(node, { doc, a, b, k })
		.match(node, { doc, a: b, b: b1 })
		.find({ doc, a, b: b1, k })
})
const walk2 = query(Base).rule((r) => {
	const { doc, a, b, k } = v(walk1, "x0")
	const { b: b1 } = v(walk1, "x1")
	return r
		.match(walk1, { doc, a, b, k })
		.match(walk1, { doc, a: b, b: b1 })
		.find({ doc, a, b: b1, k })
})
const walk3 = query(Base).rule((r) => {
	const { doc, a, b, k } = v(walk2, "x0")
	const { b: b1 } = v(walk2, "x1")
	return r
		.match(walk2, { doc, a, b, k })
		.match(walk2, { doc, a: b, b: b1 })
		.find({ doc, a, b: b1, k })
})

/** The walk's schema: Base, and Top over the walk `depth` deep with a check of its kind beside it. */
const walkOf = (depth: 2 | 3): FixtureSchema => {
	const Top = derived("Top", depth === 2 ? walk2 : walk3)
	return schema.extend(
		[Base],
		"probe_keyed_1",
		[Top],
		[check("Small", Top, (t) => Logic.le(t.k, 100))]
	)
}

const schemaOf = (c: Keyed): FixtureSchema =>
	c.shape === "walk" ? walkOf(c.depth) : containmentOf(c.level === 0 ? leaf : above, c.negated)

/** Node's columns past its unit's: a read that binds one by equality reads the rows a key reaches, never a document's. */
const pastDoc: ReadonlyArray<string> = ["start", "parent"]

/** The columns a read of a stored table binds by equality, its access's (sql/bind.ts): none where it reads it whole. */
const boundBy = (access: LevelAccess): ReadonlyArray<string> => {
	switch (access.kind) {
		case "seek":
		case "ordered":
		case "range":
		case "allen":
		case "network":
			return Arr.map(access.bound, (b) => b.column)
		case "row":
			return access.columns
		case "tid":
			return pastDoc
		case "whole":
		case "nearest":
		case "search":
			return []
	}
}

/** The columns of Node each read of it in a statement binds by equality, one entry for each read, at any depth. */
const nodeReadsIn = (
	visit: (visitor: typeof inertVisitor) => void
): ReadonlyArray<ReadonlyArray<string>> => {
	const reads: Array<ReadonlyArray<string>> = []
	const source = (s: FromSource): void => {
		if (s.kind === "read" && s.table.name === "node") {
			reads.push(boundBy(s.access))
		}
		if (s.kind === "probe" && s.table.name === "node") {
			reads.push(Arr.flatMap(s.by.columns, (c) => probedColumns(c.key)))
		}
	}
	visit({
		...inertVisitor,
		fromItem: (i) => {
			if (i.kind === "joins") {
				source(i.first)
				for (const step of i.steps) {
					source(step.source)
				}
				return
			}
			source(i)
		}
	})
	return reads
}

/**
 * Judges the case's probe statements: each reads Node, and every read of Node in each binds a column past the
 * document by equality, so it reads the rows the written rows reach, never every node of the document.
 */
export const keyedReads = (c: Keyed, note: (r: KeyedReached) => void): void => {
	const owned = owning(schemaOf(c))
	const installation = succeeded(fixtureInstallation(owned, installOptions(owned, "pinned")))
	const statements = judgedStatementsOf(installation)
	assert.ok(statements.length > 0, `${Formatter.format(c)}: the rule is probed`)
	if (c.shape === "walk") {
		note("a chain of one-rule definitions")
	} else {
		note("a union read at a field another read of it delivers")
		if (c.negated) {
			note("a negated definition over the union")
		}
		if (c.level === 1) {
			note("a union over a union")
		}
	}
	for (const { rule, query: statement } of statements) {
		const reads = nodeReadsIn((visitor) => visitSelect(statement, visitor))
		assert.ok(reads.length > 0, `${Formatter.format(c)}: the probe of ${rule} reads Node`)
		const unkeyed = Arr.filter(
			reads,
			(bound) => !Arr.some(bound, (column) => pastDoc.includes(column))
		)
		assert.equal(
			unkeyed.length,
			0,
			`${Formatter.format(c)}: the probe of ${rule} reads Node ${unkeyed.length} times binding no column past the document (${Formatter.format(unkeyed)})`
		)
	}
}
