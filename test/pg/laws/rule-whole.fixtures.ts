/** What the properties of rule-whole.test.ts read: the schemas and their templates, the spaces, and each case's run. */

import { assert, defined } from "@bjornpagen/testing/assert"
import {
	array,
	boolean,
	element,
	type Gen,
	int,
	steeredAt,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option, Record as Rec } from "effect"
import { type PlanNode, planNodes, rowsRead } from "#bench/harness/explain.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { definedChecks, lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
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
	select,
	unit
} from "#compiler/public/schema.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { dataStepOf, refusedByRecheck } from "#test/support/data-step.ts"
import {
	type Installed,
	migratedTemplate,
	noPlaceholders,
	seededTemplate
} from "#test/support/install-migrate.ts"
import {
	foundQueryOf,
	type JudgeStatement,
	judgeRun,
	judgeStatementsOf
} from "#test/support/judge.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { storedSeed } from "#test/support/stored.ts"
import { firstRefusalOf, refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

/**
 * A document's place: three coordinates, doc, sub and part, which every row of a document holds. A relation's key reads
 * the first one, two or three of them, in that order, then the row's place in the document (`UnitShape` width); its
 * fields declare them in the key's order or reversed (`UnitShape` order), and every rule binds them in that order, so a
 * rule's variables for its unit come in an order of their own beside the unit key's. A document's sub and part are
 * fixed by its doc and apart from every doc (`placed`), so a unit's field read at another's position finds no row.
 */
type UnitShape = readonly [width: 1 | 2 | 3, order: "key" | "reversed"]

/** A unit shape by its name, as a case draws it. */
export type ShapeKey = "1 key" | "2 key" | "2 reversed" | "3 key" | "3 reversed"

const shapes: { readonly [K in ShapeKey]: UnitShape } = {
	"1 key": [1, "key"],
	"2 key": [2, "key"],
	"2 reversed": [2, "reversed"],
	"3 key": [3, "key"],
	"3 reversed": [3, "reversed"]
}

export const shapeKeys: Arr.NonEmptyReadonlyArray<ShapeKey> = [
	"1 key",
	"2 key",
	"2 reversed",
	"3 key",
	"3 reversed"
]

const shapeGen: Gen<ShapeKey> = element(shapeKeys)

/** A relation's key: its place's fields as wide as its shape is, and its start, in its judge's order. */
type PlacedKey = readonly ["doc" | "start", ...ReadonlyArray<"doc" | "sub" | "part" | "start">]

/** The key of a relation of a shape of width `width`: doc, then sub and part as wide as the shape is, then start. */
const placedKey = (width: UnitShape[0]): PlacedKey => {
	switch (width) {
		case 1:
			return ["doc", "start"]
		case 2:
			return ["doc", "sub", "start"]
		case 3:
			return ["doc", "sub", "part", "start"]
	}
}

/** A row's place, doc, sub and part, in the order `order` declares them, however it was written. */
const inOrder =
	(order: UnitShape[1]) =>
	<D, S, P>(place: { readonly doc: D; readonly sub: S; readonly part: P }) =>
		order === "key"
			? { doc: place.doc, sub: place.sub, part: place.part }
			: { part: place.part, sub: place.sub, doc: place.doc }

/**
 * The key of the probed judge's Expr and Tag (`judgeSchema`): their start, then their place as wide as the shape is, so
 * no rule binds one unit key across them and Node, keyed by its place first.
 */
const startedKey = (width: UnitShape[0]): PlacedKey => {
	switch (width) {
		case 1:
			return ["start", "doc"]
		case 2:
			return ["start", "doc", "sub"]
		case 3:
			return ["start", "doc", "sub", "part"]
	}
}

/** A node of a document, keyed by its place then its start: its parent's start, its start at a root, its kind. */
const nodeOf = (shape: UnitShape) =>
	relation(
		"Node",
		{
			...inOrder(shape[1])({ doc: int4, sub: int4, part: int4 }),
			start: int4,
			parent: int4,
			kind: int4
		},
		placedKey(shape[0])
	)

/** An expression at a node, keyed by `key`: its type. */
const exprOf = (shape: UnitShape, key: PlacedKey) =>
	relation(
		"Expr",
		{
			...inOrder(shape[1])({ doc: int4, sub: int4, part: int4 }),
			start: int4,
			type: int4
		},
		key
	)

/** A tag at a node, keyed by `key`: its mark. */
const tagOf = (shape: UnitShape, key: PlacedKey) =>
	relation(
		"Tag",
		{
			...inOrder(shape[1])({ doc: int4, sub: int4, part: int4 }),
			start: int4,
			mark: int4
		},
		key
	)

/**
 * Each shape's three stored relations of each judge, which its writes name: the sealed and the immutable judge's Expr
 * and Tag keyed as Node is, the probed judge's by their start first (`startedKey`); one name and one heading each, so
 * one write writes any judge's.
 */
const relationsOf = Rec.map(shapes, (shape) => {
	const placedRelations = {
		Node: nodeOf(shape),
		Expr: exprOf(shape, placedKey(shape[0])),
		Tag: tagOf(shape, placedKey(shape[0]))
	}
	return {
		sealed: placedRelations,
		immutable: placedRelations,
		probed: {
			Node: nodeOf(shape),
			Expr: exprOf(shape, startedKey(shape[0])),
			Tag: tagOf(shape, startedKey(shape[0]))
		}
	}
})

/**
 * The place every row of document `doc` holds, as an INSERT's values spell it: its doc, sub and part, its sub and part
 * apart from every doc, start and each other, so a unit's field read at another's position finds no row of the document.
 */
const placed = (doc: number): string => `${doc}, ${doc + 1000000}, ${doc + 2000000}`

/**
 * The judges of each shape: sealed, its relations in the sealed unit of their document, so a rule over them all is
 * judged whole; immutable, its relations closed and in no unit; and probed, its relations mutable and keyed apart. The
 * immutable and the probed judge judge every rule by its probes.
 */
export type Judge = "sealed" | "immutable" | "probed"

/** The kinds of node Expressed's selection holds, each an expression: a node of any other kind stands outside it. */
const expressedKinds = [1, 2] as const satisfies ReadonlyArray<Kind>

/**
 * The schema the properties judge of shape `shape`, by its rules over queries and its containments between selected
 * sides, each relation keyed by its document's place first in the sealed and the immutable judge, every rule joining
 * within one document.
 *
 * - The sealed judge's Node, Expr and Tag sit in the sealed unit of their document (`unit.sealed`): every row of a
 *   document is inserted by the one transaction that founds it (physical/ddl/seal.ts), every relation under it closed,
 *   so a removal is a migration's data step. Each derived relation a law reads is stored, founded with its document
 *   (analysis/derived/storage.ts), and each law over one stored relation alone is its table's native constraint; a rule
 *   that reads more than one, Rooted and Reached, is judged whole over the documents a transaction founded
 *   (analysis/theory/unit.ts wholeRule), every row of which it wrote; and each containment between the stored relations
 *   by its probes.
 * - The immutable judge's are closed and in no unit, so each rule is judged by its probes of the rows a write touches,
 *   a removal again a data step.
 * - The probed judge's are mutable, Node in the unit of its document and Expr and Tag, keyed by their start first
 *   (`startedKey`), in the unit of their start, so no rule over Expr or Tag is unit-local, each judged by its probes,
 *   while Fanout's and Leafed's checks, over Node alone, are their stored relations' native constraints.
 *
 * Reached reads a recursion, which no probe reads, so the sealed judge alone states it: a rule over a recursion compiles
 * only where every relation it reads sits in one sealed unit (analysis/theory/query.ts).
 *
 * - Expressed: a node of kind 1 or 2 is an expression: a containment from a side selected by a list of kinds, which
 *   a node's insert breaks and an expression's delete does.
 * - Parented: an expression of type 0 stands at a node whose parent is the root's place: a containment between two
 *   selected sides, which an expression's insert breaks and a node's delete does.
 * - Rooted: every expression's parent is an expression: a containment of a join into a table, which a node's insert
 *   breaks and an expression's delete does.
 * - Kinded: a node of kind 1 that is an expression is of type 1: a check over a join of a node matched at kind 1 and
 *   its expression, Expressed's selection holding every node the match reads, which an expression's insert breaks and
 *   its node's does.
 * - One type: the expressions below one parent share one type: a key over a projection of the join.
 * - Fanout: a node has at most three children, and one of kind 2 at least two, a root its own child among them: a
 *   check over a count of each node's children, zero by a second rule for a node with none, which a node's insert and
 *   its delete both break.
 * - Reached: every expression's node is reached from a root along parent links, at any depth: a containment into a
 *   recursion, seeded at each root, its own parent, and stepping to each child within the document, which a node's
 *   delete breaks below it and an expression's insert at a node no root reaches does; the parent links may cycle, and
 *   the walk ends at a set.
 * - Leafed: a node of kind 2 has a child that is a leaf, a node no other is a child of: a check over a negation of a
 *   query that negates in turn, which a child's insert under the leaf and the leaf's delete both break.
 * - Tagged: every tag stands at a node of a kind the cases write: a containment of every row of a relation into a
 *   selection of a keyed one, which the rule judge holds, where one into the keyed relation's every row would be its
 *   foreign key (laws/model/plan.ts containmentDischarge), and which proves Marks's node as one into every row does, a
 *   row in a selection of Node being a row of Node (analysis/theory/unit.ts regionFactsOf), which a tag's insert breaks
 *   and its node's delete does.
 * - Marked: a tag of mark 1 stands at a node of kind 0: a check over a join of Tag and Node, Tag contained in Node at
 *   Node's key, so the sealed judge's upkeep of Marks reads the documents a transaction founded only where it wrote a
 *   tag (analysis/theory/unit.ts proofsOf), which a tag's insert breaks and its node's replacement by one of another
 *   kind does.
 */
const judgeSchema = (judge: Judge, shape: ShapeKey) => {
	const [width, order] = shapes[shape]
	const name = `${judgeNames[judge]}Judge${width}${order === "key" ? "Keyed" : "Reversed"}`
	const { Node, Expr, Tag } = relationsOf[shape][judge]
	const ordered = inOrder(order)
	const Base = schema(
		name,
		[Node, Expr, Tag],
		[
			contained(
				on(
					select(Node, (n) => Logic.in(n.kind, expressedKinds)),
					"doc",
					"sub",
					"part",
					"start"
				),
				on(Expr, "doc", "sub", "part", "start")
			),
			contained(
				on(
					select(Expr, (e) => Logic.eq(e.type, 0)),
					"doc",
					"sub",
					"part",
					"start"
				),
				on(
					select(Node, (n) => Logic.eq(n.parent, 0)),
					"doc",
					"sub",
					"part",
					"start"
				)
			),
			contained(
				on(Tag, "doc", "sub", "part", "start"),
				on(
					select(Node, (n) => Logic.in(n.kind, [0, 1, 2])),
					"doc",
					"sub",
					"part",
					"start"
				)
			),
			...placementOf(judge, shape)
		]
	)
	const Typed = derived(
		"Typed",
		query(Base).rule((r) => {
			const { doc, sub, part, start, type } = v(Expr, "e")
			const { parent, kind } = v(Node, "n")
			const at = ordered({ doc, sub, part })
			return r
				.match(Expr, { ...at, start, type })
				.match(Node, { ...at, start, parent, kind })
				.find({ ...at, start, parent, kind, type })
		})
	)
	const Parents = derived(
		"Parents",
		query(Base).rule((r) => {
			const { doc, sub, part, start, type } = v(Expr, "e")
			const { parent } = v(Node, "n")
			const at = ordered({ doc, sub, part })
			return r
				.match(Expr, { ...at, start, type })
				.match(Node, { ...at, start, parent })
				.find({ ...at, parent, type })
		})
	)
	const KindOne = derived(
		"KindOne",
		query(Base).rule((r) => {
			const { doc, sub, part, start, type } = v(Expr, "e")
			const at = ordered({ doc, sub, part })
			return r
				.match(Expr, { ...at, start, type })
				.match(Node, { ...at, start, kind: 1 })
				.find({ ...at, start, type })
		})
	)
	const Marks = derived(
		"Marks",
		query(Base).rule((r) => {
			const { doc, sub, part, start, mark } = v(Tag, "t")
			const { kind } = v(Node, "n")
			const at = ordered({ doc, sub, part })
			return r
				.match(Tag, { ...at, start, mark })
				.match(Node, { ...at, start, kind })
				.find({ ...at, start, mark, kind })
		})
	)
	const Fanout = derived(
		"Fanout",
		query(Base)
			.rule((r) => {
				const { doc, sub, part, start, kind } = v(Node, "p")
				const { start: child } = v(Node, "c")
				const at = ordered({ doc, sub, part })
				return r
					.match(Node, { ...at, start, kind })
					.match(Node, { ...at, parent: start, start: child })
					.find({ ...at, node: start, kind, children: r.count() })
			})
			.rule((r) => {
				const { doc, sub, part, start, kind } = v(Node, "p")
				const at = ordered({ doc, sub, part })
				return r
					.match(Node, { ...at, start, kind })
					.where(r.not(Node, { ...at, parent: start }))
					.find({ ...at, node: start, kind, children: 0n })
			})
	)
	const LeafChild = derived(
		"LeafChild",
		query(Base).rule((r) => {
			const { doc, sub, part, start, parent } = v(Node, "c")
			const at = ordered({ doc, sub, part })
			return r
				.match(Node, { ...at, start, parent })
				.where(Logic.and([Logic.ne(start, parent), r.not(Node, { ...at, parent: start })]))
				.find({ ...at, parent })
		})
	)
	const Leaves = schema.extend([Base], `${name}_0`, [LeafChild], [])
	const Barren = derived(
		"Barren",
		query(Leaves).rule((r) => {
			const { doc, sub, part, start, kind } = v(Node, "p")
			const at = ordered({ doc, sub, part })
			return r
				.match(Node, { ...at, start, kind })
				.where(r.not(LeafChild, { ...at, parent: start }))
				.find({ ...at, start, kind })
		})
	)
	const probed = [
		contained(on(Typed, "doc", "sub", "part", "parent"), on(Expr, "doc", "sub", "part", "start")),
		check("Kinded", KindOne, (k) => Logic.eq(k.type, 1)),
		key(on(Parents, "doc", "sub", "part", "parent")),
		check("Marked", Marks, (m) => Logic.or([Logic.ne(m.mark, 1), Logic.eq(m.kind, 0)])),
		check("Fanout", Fanout, (f) =>
			Logic.and([
				Logic.le(f.children, 3n),
				Logic.or([Logic.ne(f.kind, 2), Logic.ge(f.children, 2n)])
			])
		),
		check("Leafed", Barren, (b) => Logic.ne(b.kind, 2))
	] as const
	const derivations = [Typed, Parents, KindOne, Fanout, Barren, Marks] as const
	if (judge !== "sealed") {
		return schema.extend([Leaves], `${name}_1`, derivations, probed)
	}
	/**
	 * The roots, each a node its own parent, as a union of those of kind 2 and the rest: read by the walk's seed, inside
	 * Reached's recursion, and again by Reach beside the walk, each read keeping it at the unit.
	 */
	const roots = query(Base)
		.rule((r) => {
			const { doc, sub, part, start } = v(Node, "root")
			const at = ordered({ doc, sub, part })
			return r.match(Node, { ...at, start, parent: start, kind: 2 }).find({ ...at, node: start })
		})
		.rule((r) => {
			const { doc, sub, part, start, kind } = v(Node, "root")
			const at = ordered({ doc, sub, part })
			return r
				.match(Node, { ...at, start, parent: start, kind })
				.where(Logic.ne(kind, 2))
				.find({ ...at, node: start })
		})
	const reached = query(Base).recursive("Reached", {
		row: { ...ordered({ doc: int4, sub: int4, part: int4 }), node: int4 },
		base: [
			(r) => {
				const { doc, sub, part, node } = v(roots, "root")
				const at = ordered({ doc, sub, part })
				return r.match(roots, { ...at, node }).find({ ...at, node })
			}
		],
		rec: [
			(r, self) => {
				const { doc, sub, part, node } = v(self, "at")
				const { start } = v(Node, "child")
				const at = ordered({ doc, sub, part })
				return r
					.match(self, { ...at, node })
					.match(Node, { ...at, parent: node, start })
					.where(Logic.ne(start, node))
					.find({ ...at, node: start })
			}
		]
	})
	/** The nodes the walk reaches, and the roots it starts from, which it reaches too. */
	const Reach = derived(
		"Reach",
		query(Base)
			.rule((r) => {
				const { doc, sub, part, node } = v(reached, "walked")
				const at = ordered({ doc, sub, part })
				return r.match(reached, { ...at, node }).find({ ...at, node })
			})
			.rule((r) => {
				const { doc, sub, part, node } = v(roots, "root")
				const at = ordered({ doc, sub, part })
				return r.match(roots, { ...at, node }).find({ ...at, node })
			})
	)
	return schema.extend(
		[Leaves],
		`${name}_1`,
		[...derivations, Reach],
		[
			...probed,
			contained(on(Expr, "doc", "sub", "part", "start"), on(Reach, "doc", "sub", "part", "node"))
		]
	)
}

/** Each judge's schema name's stem. */
const judgeNames = {
	sealed: "Sealed",
	immutable: "Immutable",
	probed: "Probed"
} as const satisfies { readonly [J in Judge]: string }

/** Where each judge's relations of shape `shape` sit: its schema's statements beside the containments. */
const placementOf = (judge: Judge, shape: ShapeKey) => {
	const { Node, Expr, Tag } = relationsOf[shape].probed
	switch (judge) {
		case "sealed":
			return [unit.sealed("Document", { doc: int4 }, "keyed")]
		case "immutable":
			return []
		case "probed":
			return [
				mutable(Node),
				mutable(Expr),
				mutable(Tag),
				unit("Document", { doc: int4 }, "keyed"),
				unit("Started", { start: int4 }, "keyed")
			]
	}
}

/** The judge `judge` of shape `shape`, installed through its first migration with no login. */
const judgeTemplate = (judge: Judge, shape: ShapeKey) => {
	const schemaValue = judgeSchema(judge, shape)
	const [width, order] = shapes[shape]
	return migratedTemplate({
		declaredIn: import.meta,
		name: `${judge} judge ${shape}`,
		content: { schema: schemaValue.name, logins: [] },
		versions: [{ schema: schemaValue, declarations: noDeclarations }],
		options: {
			label: `${judge}_judge_${width}_${order}`,
			extensions: [],
			compile: fixtureInstallation,
			ambient: ordinarySession,
			review: noPlaceholders
		}
	})
}

/**
 * The lawful documents `from` to `to`, each a unit of a root and two children: rows a case reads as stored beside the
 * ones it writes.
 */
const storedDocuments = (
	{ node, expr }: Tables,
	from: number,
	to: number
): ReadonlyArray<string> => [
	`INSERT INTO ${node} (doc, sub, part, start, parent, kind) SELECT d, d + 1000000, d + 2000000, s, 0, CASE WHEN s = 0 THEN 2 WHEN s = 1 THEN 1 ELSE 0 END FROM generate_series(${from}, ${to}) AS g(d), generate_series(0, 2) AS h(s)`,
	`INSERT INTO ${expr} (doc, sub, part, start, type) SELECT d, d + 1000000, d + 2000000, s, 1 FROM generate_series(${from}, ${to}) AS g(d), generate_series(0, 2) AS h(s)`
]

/** The documents stored beside the written ones, a template's: thousands, then twice as many, documents 10 and up. */
const storedSizes = { stored: 2500, more: 5000 } as const

/**
 * The sealed judge of `shape` installed, and `documents` lawful documents, 10 to documents + 9, committed through the
 * captures once per member, judged at their COMMIT (stored.ts storedSeed), each founded by that transaction: the
 * template a locality or a commute case of that shape writes beside.
 */
const storedTemplate = (shape: ShapeKey, documents: number): SubstrateTemplate<Installed> => {
	const [width, order] = shapes[shape]
	return seededTemplate({
		declaredIn: import.meta,
		name: `sealed judge ${shape} stored ${documents}`,
		schema: judgeSchema("sealed", shape),
		options: {
			ambient: ordinarySession,
			compile: fixtureInstallation,
			extensions: [],
			label: `sealed_judge_${width}_${order}`
		},
		seed: storedSeed((installed) => storedDocuments(tablesOf(installed, shape), 10, documents + 9))
	})
}

/** Each shape's sealed judge with its stored documents, and with twice as many. */
export const storedTemplates = (
	shape: ShapeKey
): {
	readonly stored: SubstrateTemplate<Installed>
	readonly more: SubstrateTemplate<Installed>
} => ({
	stored: storedTemplate(shape, storedSizes.stored),
	more: storedTemplate(shape, storedSizes.more)
})

/** Every shape's sealed judge with its stored documents, of which a commute case takes its shape's (Substrate.oneOf). */
export const commuteTemplates: Readonly<Record<ShapeKey, SubstrateTemplate<Installed>>> = {
	"1 key": storedTemplate("1 key", storedSizes.stored),
	"2 key": storedTemplate("2 key", storedSizes.stored),
	"2 reversed": storedTemplate("2 reversed", storedSizes.stored),
	"3 key": storedTemplate("3 key", storedSizes.stored),
	"3 reversed": storedTemplate("3 reversed", storedSizes.stored)
}

/** Every judge of every shape, of which a case takes the two of the shape it draws (Substrate.oneOf). */
export const judgeTemplates: Readonly<
	Record<`${Judge} ${ShapeKey}`, SubstrateTemplate<Installed>>
> = {
	"sealed 1 key": judgeTemplate("sealed", "1 key"),
	"sealed 2 key": judgeTemplate("sealed", "2 key"),
	"sealed 2 reversed": judgeTemplate("sealed", "2 reversed"),
	"sealed 3 key": judgeTemplate("sealed", "3 key"),
	"sealed 3 reversed": judgeTemplate("sealed", "3 reversed"),
	"immutable 1 key": judgeTemplate("immutable", "1 key"),
	"immutable 2 key": judgeTemplate("immutable", "2 key"),
	"immutable 2 reversed": judgeTemplate("immutable", "2 reversed"),
	"immutable 3 key": judgeTemplate("immutable", "3 key"),
	"immutable 3 reversed": judgeTemplate("immutable", "3 reversed"),
	"probed 1 key": judgeTemplate("probed", "1 key"),
	"probed 2 key": judgeTemplate("probed", "2 key"),
	"probed 2 reversed": judgeTemplate("probed", "2 reversed"),
	"probed 3 key": judgeTemplate("probed", "3 key"),
	"probed 3 reversed": judgeTemplate("probed", "3 reversed")
}

/** The tables of shape `shape`'s relations in an installation of one of its judges, as its writes name them. */
interface Tables {
	readonly node: string
	readonly expr: string
	readonly tag: string
}

export const tablesOf = (installed: Installed, shape: ShapeKey): Tables => {
	const names = namesOf(installed)
	const { Node, Expr, Tag } = relationsOf[shape].sealed
	return { node: names.table(Node), expr: names.table(Expr), tag: names.table(Tag) }
}

/**
 * What a transaction of `ops` runs around its writes on `judge`'s installation `installed`: on the sealed and the
 * immutable judge, whose relations are closed, one that removes a row (`removes`) is a migration's data step, inside the
 * one bracket a migration's runner sends (data-step.ts dataStepOf), `before` after its BEGIN and `after`, the judge and
 * the re-check, which judge it, after its last write; none for any other, and none on the probed judge, whose relations
 * are mutable, so a removal there is a served write, judged as any other is.
 */
export const bracketOf = (judge: Judge, installed: Installed, ops: ReadonlyArray<Op>) =>
	judge !== "probed" && Arr.some(ops, (op) => removes[op.kind])
		? Option.some(dataStepOf(installed.installation))
		: Option.none()

class Disagreed extends Data.TaggedError("Disagreed")<{ readonly message: string }> {}

/** The documents a schedule writes: the first two the judges probed elsewhere, all three the sealed judge's. */
const docs = [1, 2, 3] as const
type Doc = (typeof docs)[number]
const starts = [0, 1, 2, 3] as const
type Start = (typeof starts)[number]
const kinds = [0, 1, 2] as const
type Kind = (typeof kinds)[number]
const types = [0, 1] as const
type Type = (typeof types)[number]
const marks = [0, 1] as const
type Mark = (typeof marks)[number]

/** One write of a transaction over the documents, each a unit, by direct SQL. */
export type Op =
	| {
			readonly kind: "node"
			readonly doc: Doc
			readonly start: Start
			readonly parent: Start
			readonly nodeKind: Kind
	  }
	| { readonly kind: "expr"; readonly doc: Doc; readonly start: Start; readonly type: Type }
	| { readonly kind: "tag"; readonly doc: Doc; readonly start: Start; readonly mark: Mark }
	| { readonly kind: "unnode" | "unexpr" | "untag"; readonly doc: Doc; readonly start: Start }
	| {
			/** A node removed and one written at its key, of its own parent and kind, in one transaction. */
			readonly kind: "renode"
			readonly doc: Doc
			readonly start: Start
			readonly parent: Start
			readonly nodeKind: Kind
	  }
	| { readonly kind: "unit"; readonly doc: Doc; readonly type: Type }
	| { readonly kind: "drop"; readonly doc: Doc }
	| { readonly kind: "judge" }

/**
 * Whether each write removes a row, a removal's or a replacement's, which a closed relation loses only in a data step:
 * on the sealed and the immutable judge a transaction that removes one runs its writes inside a data step's bracket
 * (`bracketOf`).
 */
const removes: { readonly [K in Op["kind"]]: boolean } = {
	node: false,
	expr: false,
	tag: false,
	unnode: true,
	unexpr: true,
	untag: true,
	renode: true,
	unit: false,
	drop: true,
	judge: false
}

/**
 * Whether each write inserts a row, which on the sealed judge founds its document, or is refused where another
 * transaction founded it (physical/ddl/seal.ts): a sealed schedule inserts at a document no earlier transaction of it
 * wrote at (`sealedSpace`).
 */
const inserts: { readonly [K in Op["kind"]]: boolean } = {
	node: true,
	expr: true,
	tag: true,
	unnode: false,
	unexpr: false,
	untag: false,
	renode: true,
	unit: true,
	drop: false,
	judge: false
}

/** A case of an equivalence: the shape of its judges, and its transactions, each its writes in order. */
interface Schedule {
	readonly shape: ShapeKey
	readonly transactions: ReadonlyArray<ReadonlyArray<Op>>
}

const startGen = element(starts)

/** The writes that insert, each at a document `at` draws. */
const insertsAt = (at: Gen<Doc>): Arr.NonEmptyReadonlyArray<Weighted<Op>> => [
	[
		5,
		(s) => ({
			kind: "node",
			doc: s.draw(at),
			start: s.draw(startGen),
			parent: s.draw(startGen),
			nodeKind: s.draw(element(kinds))
		})
	],
	[
		4,
		(s) => ({
			kind: "expr",
			doc: s.draw(at),
			start: s.draw(startGen),
			type: s.draw(element(types))
		})
	],
	[
		3,
		(s) => ({ kind: "tag", doc: s.draw(at), start: s.draw(startGen), mark: s.draw(element(marks)) })
	],
	[
		2,
		(s) => ({
			kind: "renode",
			doc: s.draw(at),
			start: s.draw(startGen),
			parent: s.draw(startGen),
			nodeKind: s.draw(element(kinds))
		})
	],
	[2, (s) => ({ kind: "unit", doc: s.draw(at), type: s.draw(element(types)) })]
]

/** The writes that remove, each at a document `at` draws, and the judge. */
const removalsAt = (at: Gen<Doc>): Arr.NonEmptyReadonlyArray<Weighted<Op>> => [
	[
		3,
		(s) => ({
			kind: s.draw(element(["unnode", "unexpr"] as const)),
			doc: s.draw(at),
			start: s.draw(startGen)
		})
	],
	[1, (s) => ({ kind: "untag", doc: s.draw(at), start: s.draw(startGen) })],
	[1, (s) => ({ kind: "drop", doc: s.draw(at) })],
	[1, () => ({ kind: "judge" })]
]

/**
 * A transaction as it runs: one that removes a row (`removes`) is the closed judge's data step, which its bracket's
 * checks judge at its end alone (`bracketOf`), as a migration's runner judges a custom data step, so it runs no judge
 * of its own; any other as drawn.
 */
const asRun = (ops: ReadonlyArray<Op>): ReadonlyArray<Op> =>
	Arr.some(ops, (op) => removes[op.kind]) ? Arr.filter(ops, (op) => op.kind !== "judge") : ops

/** A case of transactions `transactions` draws, at a shape drawn first, each as it runs (`asRun`). */
const shaped =
	(transactions: Gen<Schedule["transactions"]>): Gen<Schedule> =>
	(s) => ({ shape: s.draw(shapeGen), transactions: Arr.map(s.draw(transactions), asRun) })

/** The two documents the judges probed elsewhere write, each written and rewritten across transactions. */
const twoDocs = element([1, 2] as const)

/** Up to four transactions of up to six single-row writes each over two documents, any write at either. */
const probedSchedule: Gen<Schedule> = shaped(
	array(array(weighted([...insertsAt(twoDocs), ...removalsAt(twoDocs)]), { min: 1, max: 6 }), {
		min: 1,
		max: 4
	})
)

/**
 * Up to four transactions of up to six writes each over three documents, each sealed: a transaction inserts only at a
 * document no earlier transaction of the schedule inserted at, which it founds, beside any removal at any document, so
 * the seal refuses no write (physical/ddl/seal.ts) and a document is written whole by the transaction that founds it,
 * row by row or at once, then only lost, a row or all of it, in a data step.
 */
const sealedTransactions: Gen<Schedule["transactions"]> = (s) =>
	Arr.reduce(
		Array.from({ length: s.draw(int(1, 4)) }),
		{ written: new Set<Doc>(), transactions: Arr.empty<ReadonlyArray<Op>>() },
		({ written, transactions }) => {
			const fresh = Arr.filter(docs, (d) => !written.has(d))
			const ops = s.draw(
				array(
					weighted(
						Arr.isReadonlyArrayNonEmpty(fresh)
							? Arr.prependAll(removalsAt(element(docs)), insertsAt(element(fresh)))
							: removalsAt(element(docs))
					),
					{ min: 1, max: 6 }
				)
			)
			return {
				written: new Set([
					...written,
					...Arr.flatMap(ops, (op) => (op.kind !== "judge" && inserts[op.kind] ? [op.doc] : []))
				]),
				transactions: [...transactions, ops]
			}
		}
	).transactions

/** The situations either equivalence must reach, each its own list's. */
type EquivalenceFeature =
	| "committed"
	| `refused by ${RuleName}`
	| "a node replaced under its tag"
	| "an expression written at a node that stood before"
	| "Rooted refusing an expression written at a node outside Expressed's selection that stood before"
	| "a whole unit inserted"
	| "a unit dropped whole"
	| "an expression removed under its member"
	| "two units written in one transaction"
	| "the judge run inside a transaction that writes on"
	| "a unit founded and written on after the judge ran"
	| "a data step that founds a unit"
	| ShapeFeature

/** The situation a case of each shape reaches. */
type ShapeFeature =
	| "a key of one place field"
	| "a key of two place fields, declared in its order"
	| "a key of two place fields, declared reversed"
	| "a key of three place fields, declared in its order"
	| "a key of three place fields, declared reversed"

const shapeFeatures: { readonly [K in ShapeKey]: ShapeFeature } = {
	"1 key": "a key of one place field",
	"2 key": "a key of two place fields, declared in its order",
	"2 reversed": "a key of two place fields, declared reversed",
	"3 key": "a key of three place fields, declared in its order",
	"3 reversed": "a key of three place fields, declared reversed"
}

/** The situations the equivalence of the immutable and the probed judge must reach: every rule but Reached refused. */
export const probedFeatures: Arr.NonEmptyReadonlyArray<EquivalenceFeature> = [
	"committed",
	"refused by Rooted",
	"refused by Kinded",
	"refused by One type",
	"refused by Fanout",
	"refused by Leafed",
	"refused by Expressed",
	"refused by Parented",
	"refused by Tagged",
	"refused by Marked",
	"a node replaced under its tag",
	"an expression written at a node that stood before",
	"Rooted refusing an expression written at a node outside Expressed's selection that stood before",
	"a whole unit inserted",
	"a unit dropped whole",
	"an expression removed under its member",
	"two units written in one transaction",
	"the judge run inside a transaction that writes on",
	...Rec.values(shapeFeatures)
]

/** The situations the equivalence of the sealed and the probed judge must reach: every rule refused, Reached among them. */
export const sealedFeatures: Arr.NonEmptyReadonlyArray<EquivalenceFeature> = [
	"committed",
	"refused by Rooted",
	"refused by Kinded",
	"refused by One type",
	"refused by Fanout",
	"refused by Reached",
	"refused by Leafed",
	"refused by Expressed",
	"refused by Parented",
	"refused by Tagged",
	"refused by Marked",
	"an expression written at a node that stood before",
	"Rooted refusing an expression written at a node outside Expressed's selection that stood before",
	"a whole unit inserted",
	"a unit dropped whole",
	"an expression removed under its member",
	"two units written in one transaction",
	"a unit founded and written on after the judge ran",
	"a data step that founds a unit",
	...Rec.values(shapeFeatures)
]

/**
 * A document written whole (`statementsOf` unit): a root of kind 2, its own parent, and its two children, each an
 * expression, the root's and the second child's of `type` and the first's, of kind 1, of type 1. It keeps every rule
 * at type 1; at type 0 its parent's expressions are of two types, which One type alone refuses.
 */
const lawful = (doc: Doc, type: Type): ReadonlyArray<Op> => [{ kind: "unit", doc, type }]

/**
 * An expression written at a node that stood before, outside Expressed's selection: a document written whole and a
 * node of kind 0 below its second child, also of kind 0; then the child's expression removed, which no rule refuses;
 * then the expression of the node below it, whose parent is no expression's now, which Rooted refuses. Expressed's
 * containment proves nothing of the node, which its selection does not hold.
 */
const writtenAtStanding: Gen<Schedule> = shaped((s) => {
	const doc = s.draw(twoDocs)
	return [
		[...lawful(doc, 1), { kind: "node", doc, start: 3, parent: 2, nodeKind: 0 }],
		[{ kind: "unexpr", doc, start: 2 }],
		[{ kind: "expr", doc, start: 3, type: s.draw(element(types)) }]
	]
})

/** The aims of the equivalence of the immutable and the probed judge: a case constructed to reach each rare situation. */
const probedAims = {
	"refused by One type": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			s.draw(boolean)
				? lawful(doc, 0)
				: [
						...lawful(doc, 1),
						{ kind: "unexpr", doc, start: 2 },
						{ kind: "expr", doc, start: 2, type: 0 }
					]
		]
	}),
	"refused by Fanout": shaped((s) => {
		const doc = s.draw(twoDocs)
		const changed: ReadonlyArray<Op> = s.draw(boolean)
			? [{ kind: "node", doc, start: 3, parent: 0, nodeKind: 0 }]
			: [
					{ kind: "unexpr", doc, start: 1 },
					{ kind: "unexpr", doc, start: 2 },
					{ kind: "unnode", doc, start: 1 },
					{ kind: "unnode", doc, start: 2 }
				]
		return [lawful(doc, 1), changed]
	}),
	"refused by Leafed": shaped((s) => {
		const doc = s.draw(twoDocs)
		const changed: ReadonlyArray<Op> = s.draw(boolean)
			? [
					{ kind: "unexpr", doc, start: 2 },
					{ kind: "unnode", doc, start: 2 },
					{ kind: "node", doc, start: 3, parent: 1, nodeKind: 0 }
				]
			: [
					{ kind: "node", doc, start: 3, parent: 1, nodeKind: 0 },
					{ kind: "unexpr", doc, start: 2 },
					{ kind: "unnode", doc, start: 2 }
				]
		return [lawful(doc, 1), changed]
	}),
	"refused by Kinded": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			[
				...lawful(doc, 0),
				{ kind: "unexpr", doc, start: 1 },
				{ kind: "expr", doc, start: 1, type: 0 }
			]
		]
	}),
	"refused by Rooted": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			lawful(doc, 1),
			[
				{ kind: "unexpr", doc, start: 2 },
				{ kind: "node", doc, start: 3, parent: 2, nodeKind: 0 },
				{ kind: "expr", doc, start: 3, type: 1 }
			]
		]
	}),
	"refused by Expressed": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [lawful(doc, 1), [{ kind: "unexpr", doc, start: 1 }]]
	}),
	"refused by Parented": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			lawful(doc, 1),
			[
				{ kind: "node", doc, start: 3, parent: 1, nodeKind: 0 },
				{ kind: "expr", doc, start: 3, type: 0 }
			]
		]
	}),
	"refused by Tagged": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			lawful(doc, 1),
			[
				s.draw(boolean)
					? { kind: "tag", doc, start: 3, mark: 0 }
					: { kind: "unnode", doc, start: 2 }
			],
			...(s.draw(boolean) ? [] : [[{ kind: "tag", doc, start: 2, mark: 0 } as const]])
		]
	}),
	"refused by Marked": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [lawful(doc, 1), [{ kind: "tag", doc, start: 1, mark: 1 }]]
	}),
	"a node replaced under its tag": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			[...lawful(doc, 1), { kind: "tag", doc, start: 2, mark: 1 }],
			[{ kind: "renode", doc, start: 2, parent: 0, nodeKind: s.draw(element(kinds)) }]
		]
	}),
	"an expression written at a node that stood before": writtenAtStanding,
	"Rooted refusing an expression written at a node outside Expressed's selection that stood before":
		writtenAtStanding,
	"an expression removed under its member": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [lawful(doc, 1), [{ kind: "unexpr", doc, start: 0 }]]
	}),
	"two units written in one transaction": shaped((s) => [
		[...lawful(1, 1), ...lawful(2, s.draw(element(types)))],
		[{ kind: "drop", doc: s.draw(twoDocs) }]
	]),
	"the judge run inside a transaction that writes on": shaped((s) => {
		const doc = s.draw(twoDocs)
		return [
			[
				...lawful(doc, 1),
				{ kind: "judge" },
				{
					kind: "node",
					doc,
					start: 3,
					parent: s.draw(startGen),
					nodeKind: s.draw(element(kinds))
				}
			]
		]
	})
} as const satisfies { readonly [S in EquivalenceFeature]?: Gen<Schedule> }

/** The space of the equivalence of the immutable and the probed judge: single-row writes, aimed at the rare situations. */
export const probedSpace = steeredAt(probedSchedule, probedAims)

/**
 * An expression written at a node that stood before, in a sealed document: a root of kind 0 and a child of kind 0,
 * outside Expressed's selection, founded, then the judge run, which reads them, and then the child's expression, in the
 * founding transaction, whose parent is no expression's, which Rooted refuses. Expressed's containment proves nothing of
 * the node, which its selection does not hold, so Typed's upkeep reads the expression written where no expression
 * stood (analysis/theory/unit.ts proofsOf), and Rooted, whole, the Typed row it adds.
 */
const foundedBeforeTheJudge: Gen<Schedule> = shaped((s) => {
	const doc = s.draw(element(docs))
	return [
		[
			{ kind: "node", doc, start: 0, parent: 0, nodeKind: 0 },
			{ kind: "node", doc, start: 1, parent: 0, nodeKind: 0 },
			{ kind: "judge" },
			{ kind: "expr", doc, start: 1, type: s.draw(element(types)) }
		]
	]
})

/**
 * The aims of the equivalence of the sealed and the probed judge, each a sealed schedule (`sealedTransactions`): a
 * document founded whole and broken by the writes beside it in its founding transaction, a data step among them where it
 * removes a row, or founded whole and then broken by a data step's removals alone: Reached's by a removal of the
 * document's root alone, which no other rule refuses, so only the re-check's refill of Reach and its check of Reached
 * over every row refuse it.
 */
const sealedAims = {
	"refused by One type": shaped((s) => {
		const doc = s.draw(element(docs))
		return [
			s.draw(boolean)
				? lawful(doc, 0)
				: [
						...lawful(doc, 1),
						{ kind: "unexpr", doc, start: 2 },
						{ kind: "expr", doc, start: 2, type: 0 }
					]
		]
	}),
	"refused by Fanout": shaped((s) => {
		const doc = s.draw(element(docs))
		return s.draw(boolean)
			? [[...lawful(doc, 1), { kind: "node", doc, start: 3, parent: 0, nodeKind: 0 }]]
			: [
					lawful(doc, 1),
					[
						{ kind: "unexpr", doc, start: 1 },
						{ kind: "unexpr", doc, start: 2 },
						{ kind: "unnode", doc, start: 1 },
						{ kind: "unnode", doc, start: 2 }
					]
				]
	}),
	"refused by Reached": shaped((s) => {
		const doc = s.draw(element(docs))
		return s.draw(boolean)
			? [
					lawful(doc, 1),
					s.draw(boolean)
						? [{ kind: "unnode", doc, start: 0 }]
						: [
								{ kind: "unexpr", doc, start: 0 },
								{ kind: "unnode", doc, start: 0 }
							]
				]
			: [
					[
						{ kind: "node", doc, start: 0, parent: 1, nodeKind: 0 },
						{ kind: "node", doc, start: 1, parent: 0, nodeKind: 0 },
						{ kind: "expr", doc, start: 0, type: 1 },
						{ kind: "expr", doc, start: 1, type: 1 }
					]
				]
	}),
	"refused by Leafed": shaped((s) => {
		const doc = s.draw(element(docs))
		return [
			[
				...lawful(doc, 1),
				{ kind: "unexpr", doc, start: 2 },
				{ kind: "unnode", doc, start: 2 },
				{ kind: "node", doc, start: 3, parent: 1, nodeKind: 0 }
			]
		]
	}),
	"refused by Kinded": shaped((s) => {
		const doc = s.draw(element(docs))
		return [
			[
				...lawful(doc, 0),
				{ kind: "unexpr", doc, start: 1 },
				{ kind: "expr", doc, start: 1, type: 0 }
			]
		]
	}),
	"refused by Rooted": shaped((s) => {
		const doc = s.draw(element(docs))
		return [
			[
				...lawful(doc, 1),
				{ kind: "unexpr", doc, start: 2 },
				{ kind: "node", doc, start: 3, parent: 2, nodeKind: 0 },
				{ kind: "expr", doc, start: 3, type: 1 }
			]
		]
	}),
	"refused by Expressed": shaped((s) => {
		const doc = s.draw(element(docs))
		return [lawful(doc, 1), [{ kind: "unexpr", doc, start: 1 }]]
	}),
	"refused by Parented": shaped((s) => {
		const doc = s.draw(element(docs))
		return [
			[
				...lawful(doc, 1),
				{ kind: "node", doc, start: 3, parent: 1, nodeKind: 0 },
				{ kind: "expr", doc, start: 3, type: 0 }
			]
		]
	}),
	"refused by Tagged": shaped((s) => {
		const doc = s.draw(element(docs))
		return s.draw(boolean)
			? [[...lawful(doc, 1), { kind: "tag", doc, start: 3, mark: 0 }]]
			: [
					[...lawful(doc, 1), { kind: "tag", doc, start: 2, mark: 0 }],
					[{ kind: "unnode", doc, start: 2 }]
				]
	}),
	"refused by Marked": shaped((s) => {
		const doc = s.draw(element(docs))
		return [[...lawful(doc, 1), { kind: "tag", doc, start: 1, mark: 1 }]]
	}),
	"an expression removed under its member": shaped((s) => {
		const doc = s.draw(element(docs))
		return [lawful(doc, 1), [{ kind: "unexpr", doc, start: 0 }]]
	}),
	"two units written in one transaction": shaped((s) => [
		[...lawful(1, 1), ...lawful(2, s.draw(element(types)))],
		[{ kind: "drop", doc: s.draw(element([1, 2] as const)) }]
	]),
	"a unit founded and written on after the judge ran": shaped((s) => {
		const doc = s.draw(element(docs))
		return [
			[
				...lawful(doc, 1),
				{ kind: "judge" },
				{
					kind: "node",
					doc,
					start: 3,
					parent: s.draw(startGen),
					nodeKind: s.draw(element(kinds))
				}
			]
		]
	}),
	"a data step that founds a unit": shaped((s) => [
		lawful(1, 1),
		[{ kind: "drop", doc: 1 }, ...lawful(2, s.draw(element(types)))]
	]),
	"an expression written at a node that stood before": foundedBeforeTheJudge,
	"Rooted refusing an expression written at a node outside Expressed's selection that stood before":
		foundedBeforeTheJudge
} as const satisfies { readonly [S in EquivalenceFeature]?: Gen<Schedule> }

/** The space of the equivalence of the sealed and the probed judge: sealed schedules, aimed at the rare situations. */
export const sealedSpace = steeredAt(shaped(sealedTransactions), sealedAims)

/** The statements of one write, on an installation's tables. */
export const statementsOf = (
	{ node, expr, tag }: Tables,
	op: Exclude<Op, { readonly kind: "judge" }>
): ReadonlyArray<string> => {
	switch (op.kind) {
		case "node":
			return [
				`INSERT INTO ${node} (doc, sub, part, start, parent, kind) VALUES (${placed(op.doc)}, ${op.start}, ${op.parent}, ${op.nodeKind}) ON CONFLICT DO NOTHING`
			]
		case "renode":
			return [
				`DELETE FROM ${node} WHERE doc = ${op.doc} AND start = ${op.start}`,
				`INSERT INTO ${node} (doc, sub, part, start, parent, kind) VALUES (${placed(op.doc)}, ${op.start}, ${op.parent}, ${op.nodeKind}) ON CONFLICT DO NOTHING`
			]
		case "tag":
			return [
				`INSERT INTO ${tag} (doc, sub, part, start, mark) VALUES (${placed(op.doc)}, ${op.start}, ${op.mark}) ON CONFLICT DO NOTHING`
			]
		case "untag":
			return [`DELETE FROM ${tag} WHERE doc = ${op.doc} AND start = ${op.start}`]
		case "expr":
			return [
				`INSERT INTO ${expr} (doc, sub, part, start, type) VALUES (${placed(op.doc)}, ${op.start}, ${op.type}) ON CONFLICT DO NOTHING`
			]
		case "unnode":
			return [`DELETE FROM ${node} WHERE doc = ${op.doc} AND start = ${op.start}`]
		case "unexpr":
			return [`DELETE FROM ${expr} WHERE doc = ${op.doc} AND start = ${op.start}`]
		case "unit":
			return [
				`INSERT INTO ${node} (doc, sub, part, start, parent, kind) VALUES (${placed(op.doc)}, 0, 0, 2), (${placed(op.doc)}, 1, 0, 1), (${placed(op.doc)}, 2, 0, 0) ON CONFLICT DO NOTHING`,
				`INSERT INTO ${expr} (doc, sub, part, start, type) VALUES (${placed(op.doc)}, 0, ${op.type}), (${placed(op.doc)}, 1, 1), (${placed(op.doc)}, 2, ${op.type}) ON CONFLICT DO NOTHING`
			]
		case "drop":
			return [
				`DELETE FROM ${tag} WHERE doc = ${op.doc}`,
				`DELETE FROM ${expr} WHERE doc = ${op.doc}`,
				`DELETE FROM ${node} WHERE doc = ${op.doc}`
			]
	}
}

/** The rules and containments the schemas state, by the names their features read. */
type RuleName =
	| "Rooted"
	| "Kinded"
	| "One type"
	| "Fanout"
	| "Reached"
	| "Leafed"
	| "Expressed"
	| "Parented"
	| "Tagged"
	| "Marked"

/** The rule each row check over a derived relation states, by its name. */
const checkNamed: Readonly<Record<string, RuleName>> = {
	Kinded: "Kinded",
	Fanout: "Fanout",
	Leafed: "Leafed",
	Marked: "Marked"
}

/**
 * The name of the rule a rule over a query's law states, whichever strategy judges it: a containment by the relation it
 * is into, Expr's Rooted's and the walk's Reached's.
 */
const nameOfLaw = (
	law:
		| { readonly kind: "contained"; readonly to: { readonly relation: string } }
		| { readonly kind: "key" }
		| { readonly kind: "check"; readonly name: string }
): RuleName => {
	switch (law.kind) {
		case "contained":
			return law.to.relation === "Reach" ? "Reached" : "Rooted"
		case "key":
			return "One type"
		case "check":
			return defined(checkNamed[law.name], `the rule of the check ${law.name}`)
	}
}

/**
 * The rule or containment law `law` of an installation states, by its name, whichever strategy discharges it, the
 * judge's, a stored table's native constraint or a containment's probes; none for a law of no rule the schemas state, a
 * relation's key, a domain's or the seal's.
 */
const ruleNameOf = (installation: Installation, law: LawId): RuleName | undefined => {
	const detail = defined(
		Arr.findFirst(installation.laws.theory.laws, (l) => l.id === law).pipe(Option.getOrUndefined),
		`the law ${law}`
	).detail
	switch (detail.kind) {
		case "containment":
			return detail.from.relation === "Node"
				? "Expressed"
				: detail.from.relation === "Tag"
					? "Tagged"
					: "Parented"
		case "rule": {
			const rule = detail.rule
			assert.ok(rule.kind !== "transition", `the law ${law} is no transition's`)
			return nameOfLaw(rule.kind === "whole" ? rule.law : rule)
		}
		case "check":
			return checkNamed[detail.name]
		case "storedKey":
			return "One type"
		case "key":
		case "projectedKey":
		case "domain":
		case "family":
		case "tree":
		case "fold":
			return undefined
	}
}

/**
 * The laws `installation` states a rule by, each with its rule's name, whichever strategy discharges it: the rule
 * judge's, a stored relation's native constraint (Fanout and Leafed's checks over their stored relations, in the probed
 * judge too, where Node alone sits in the unit of its document) or a containment's probes.
 */
const statedLaws = (installation: Installation): ReadonlyMap<LawId, RuleName> =>
	new Map(
		Arr.flatMap(installation.laws.theory.laws, (l) =>
			Option.fromUndefinedOr(ruleNameOf(installation, l.id)).pipe(
				Option.map((rule) => [l.id, rule] as const),
				Option.toArray
			)
		)
	)

/** The rules `installation` states, whichever strategy discharges each. */
const statedRules = (installation: Installation): ReadonlySet<RuleName> =>
	new Set(statedLaws(installation).values())

/** The law of the rule or containment `rule` that `installation`'s judge holds, whichever strategy discharges it. */
export const lawNamed = (installation: Installation, rule: RuleName): LawId =>
	defined(
		Arr.findFirst(installation.laws.rules, (r) => ruleNameOf(installation, r.law.id) === rule).pipe(
			Option.getOrUndefined
		),
		`the law of ${rule} among ${installation.names.schema}'s rules`
	).law.id

/**
 * Every law a refusal's constraint serves, through the installation's constraint map: the table it names is a stored
 * relation's, an ordinary one's or a stored derived one's; none where it names none.
 */
const refusedLaws = (
	installation: Installation,
	fields: { readonly table: Option.Option<string>; readonly constraint: string | undefined }
): ReadonlyArray<LawId> => {
	const constraint = fields.constraint
	const owner = Option.flatMap(fields.table, (table) =>
		Arr.findFirst(
			Rec.keys(installation.laws.theory.relations),
			(r) => installation.names.relation(r).name === table
		)
	)
	return Option.isNone(owner) || constraint === undefined
		? []
		: (lawsOfConstraint(
				installation.constraintToLaw,
				{ kind: "table", name: installation.names.relation(owner.value).name },
				constraint
			) ?? [])
}

/** One judge of an equivalence: its kind, its installation, and the owner session it writes on. */
interface Side {
	readonly judge: Judge
	readonly installed: Installed
	readonly session: RawSession
}

/**
 * The rules every check of `sides`' laws finds broken in the state each side's session holds, one state on every side:
 * the violation query over every row of each law that states a rule (`statedLaws`), whichever strategy discharges it, a
 * stored relation's native check among them, every derived relation it reads read through its definition, lowered by
 * the oracle baseline (deploy/snapshot/violation.ts definedChecks), the state the judge judges whatever a stored
 * relation's table holds before its upkeep runs. Where a side's derived relations are all live, each rule's check over
 * every row, the judge of the transaction that writes every row, which the migration that adds the rule runs
 * (violation.ts lawChecks), must find a row exactly when its whole check does; the sealed judge's checks over every row
 * read its stored tables, which only its upkeep makes the definitions' rows, so it is held to that where nothing is
 * pending, by the immutable judge's equivalence.
 */
const brokenIn = (sides: ReadonlyArray<Side>, where: string) =>
	Effect.gen(function* () {
		const broken = new Set<RuleName>()
		for (const { installed, session, judge } of sides) {
			const installation = installed.installation
			const found = new Set<LawId>()
			const stated = statedLaws(installation)
			for (const lawCheck of definedChecks(installation, [...stated.keys()])) {
				const rows = yield* session.values(`SELECT EXISTS (${printStatement(lawCheck.query)})`, [])
				if (rows[0]?.[0] === true) {
					broken.add(defined(stated.get(lawCheck.law), `the rule of ${lawCheck.law}`))
					found.add(lawCheck.law)
				}
			}
			if (judge === "sealed") {
				continue
			}
			for (const check of lawChecks(installation).rules) {
				const rows = yield* session.values(foundQueryOf(check.check.query()), [])
				if ((rows[0]?.[0] === true) !== found.has(check.law)) {
					return yield* new Disagreed({
						message: `${installation.names.schema}: the check over every row of ${check.law} finds ${rows[0]?.[0] === true ? "a row" : "none"} where its whole check finds ${found.has(check.law) ? "the rule broken" : "nothing"}, ${where}`
					})
				}
			}
		}
		return broken
	})

/**
 * Runs `judge` on `side`, what judges the state its session's transaction leaves: at a served transaction's judge op or
 * end, SET CONSTRAINTS ALL IMMEDIATE, the judge, every deferred constraint and every stored table's native ones as the
 * judge's upkeep writes it; at a data step's end, its bracket's checks (`bracketOf`), the judge and then the re-check,
 * which makes every stored relation its definition's rows again and checks every rule over a closed relation over every
 * row, the judge reading none of the rows a data step removes of one. It must refuse exactly when `broken`, the rules
 * the checks find broken that the side states, holds one, naming one of them: the judge or a native constraint under
 * the law's SQLSTATE, the re-check under 23000 and the law's identity (data-step.ts refusedByRecheck).
 */
const judged = (
	side: Side,
	where: string,
	broken: ReadonlySet<RuleName>,
	judge: ReadonlyArray<string>
) =>
	Effect.gen(function* () {
		const installation = side.installed.installation
		const refused = yield* firstRefusalOf(judge, (sql) => side.session.query(sql, []))
		if (Option.isNone(refused)) {
			if (broken.size > 0) {
				return yield* new Disagreed({
					message: `the ${side.judge} judge ${installation.names.schema} accepted a state its whole checks find breaking ${Formatter.format([...broken])}, ${where}`
				})
			}
			return undefined
		}
		/** The law the re-check refused under, none where the judge or a native constraint refused. */
		const rechecked = Arr.filter(
			Arr.map(installation.laws.theory.laws, (l) => l.id),
			(law) => refusedByRecheck(refused.value, law)
		)
		const rule = Arr.findFirst(
			Arr.flatMap(
				Arr.isReadonlyArrayNonEmpty(rechecked)
					? rechecked
					: refusedLaws(installation, refused.value),
				(law) => Option.toArray(Option.fromUndefinedOr(ruleNameOf(installation, law)))
			),
			(r) => broken.has(r)
		).pipe(Option.getOrUndefined)
		if (
			rule === undefined ||
			(!Arr.isReadonlyArrayNonEmpty(rechecked) &&
				!["23503", "23505", "23514"].includes(refused.value.code))
		) {
			return yield* new Disagreed({
				message: `the ${side.judge} judge ${installation.names.schema} refused under ${refused.value.code} ${refused.value.constraint ?? "naming no constraint"} where the whole checks find ${Formatter.format([...broken])}, ${where}`
			})
		}
		return rule
	})

/** Whether `table` holds a row at the document and start `at`, as `session` sees it. */
const standing = (
	session: RawSession,
	table: string,
	at: { readonly doc: Doc; readonly start: Start }
) =>
	Effect.map(
		session.values(
			`SELECT EXISTS (SELECT FROM ${table} WHERE doc = ${at.doc} AND start = ${at.start})`,
			[]
		),
		(found) => found[0]?.[0] === true
	)

/** The kind of the node a write names, as the session holds it; none where no node stands there. */
const kindAt = (
	session: RawSession,
	table: string,
	at: { readonly doc: Doc; readonly start: Start }
) =>
	Effect.map(
		session.values(`SELECT kind FROM ${table} WHERE doc = ${at.doc} AND start = ${at.start}`, []),
		(rows) => Option.fromUndefinedOr(rows[0]?.[0]).pipe(Option.filter((k) => typeof k === "number"))
	)

/** The units one transaction's writes reach, by the documents they write. */
const unitsOf = (ops: ReadonlyArray<Op>): ReadonlySet<Doc> =>
	new Set(Arr.flatMap(ops, (op) => (op.kind === "judge" ? [] : [op.doc])))

/**
 * One case of an equivalence on a clone of each judge's installation, `closed` the sealed or the immutable judge's and
 * `probed` its probed twin's of the case's shape: each transaction's writes in order on an owner session of each at
 * SERIALIZABLE, in lockstep. At each judge op and at the transaction's end, both judges are held to every check of
 * their laws (`brokenIn`, `judged`), each refusing exactly when a rule it states is broken, and they refuse alike
 * wherever no rule only one states is broken: Reached, which the sealed judge alone states. A transaction that removes a
 * row is the closed judge's data step, inside its bracket (`bracketOf`), judged at its end by the bracket's checks, the
 * re-check refusing what the judge, which reads none of a closed relation's removed rows, does not; on the probed
 * judge, whose relations are mutable, it is a served write. A refusal of either rolls both back, so the two hold one
 * state throughout.
 */
export const runEquivalence = (
	closed: Side,
	probed: Side,
	schedule: Schedule,
	c: Case<EquivalenceFeature>
) =>
	Effect.gen(function* () {
		const wholeRules = (side: Side): ReadonlyArray<string> =>
			Arr.flatMap(side.installed.installation.laws.rules, (r) =>
				r.rule.kind === "whole"
					? [ruleNameOf(side.installed.installation, r.law.id) ?? r.law.id]
					: []
			)
		assert.deepEqual(
			[wholeRules(closed), wholeRules(probed)],
			[closed.judge === "sealed" ? ["Rooted", "Reached"] : [], []],
			"the sealed judge judges the rules that read more than one of its relations whole, and no other judge any rule"
		)
		const sides = [closed, probed] as const
		/** The rules each side states, and the rules only one of them states. */
		const [closedRules, probedRules] = [
			statedRules(closed.installed.installation),
			statedRules(probed.installed.installation)
		] as const
		const stated = [closedRules, probedRules] as const
		const apart = new Set(
			Arr.filter(
				[...closedRules, ...probedRules],
				(r) => !(closedRules.has(r) && probedRules.has(r))
			)
		)
		const tables = Arr.map(sides, (side) => tablesOf(side.installed, schedule.shape))
		const closedTables = tables[0]
		c.note(shapeFeatures[schedule.shape])
		for (const [at, ops] of schedule.transactions.entries()) {
			const where = `transaction ${at} of ${Formatter.format(schedule)}`
			/** Each judge's bracket of the transaction, the closed judge's where it is a data step (`bracketOf`). */
			const brackets = Arr.map(sides, (side) => bracketOf(side.judge, side.installed, ops))
			assert.ok(
				Option.isNone(brackets[0]) || !Arr.some(ops, (op) => op.kind === "judge"),
				`a data step runs no judge of its own, its bracket's checks judging it at its end (asRun), ${where}`
			)
			for (const [i, side] of sides.entries()) {
				yield* side.session.begin
				for (const sql of Option.match(brackets[i] ?? Option.none(), {
					onNone: () => [],
					onSome: (b) => b.before
				})) {
					yield* side.session.query(sql, [])
				}
			}
			if (unitsOf(ops).size > 1) {
				c.note("two units written in one transaction")
			}
			if (Option.isSome(brackets[0]) && Arr.some(ops, (op) => inserts[op.kind])) {
				c.note("a data step that founds a unit")
			}
			/**
			 * Both judges at this point: each refuses exactly where the checks find a rule it states broken, and the two
			 * refuse alike wherever no rule only one of them states is broken.
			 */
			const both = (judging: (side: number) => ReadonlyArray<string>) =>
				Effect.gen(function* () {
					const broken = yield* brokenIn(sides, where)
					const [first, second] = yield* Effect.forEach(sides, (side, i) =>
						judged(
							side,
							where,
							new Set(Arr.filter([...broken], (r) => stated[i]?.has(r) === true)),
							judging(i)
						)
					)
					if (
						!Arr.some([...broken], (r) => apart.has(r)) &&
						(first === undefined) !== (second === undefined)
					) {
						return yield* new Disagreed({
							message: `the ${closed.judge} judge ${first === undefined ? "accepted" : `refused by ${first}`} where the probed judge ${second === undefined ? "accepted" : `refused by ${second}`}, ${where}`
						})
					}
					return first
				})
			/** What judges a served write's state: SET CONSTRAINTS ALL IMMEDIATE, the judge and the deferred constraints. */
			const served = (): ReadonlyArray<string> => ["SET CONSTRAINTS ALL IMMEDIATE"]
			let ended = false
			let judgedOnce = false
			/** Whether this transaction wrote an expression at a node that stood before outside Expressed's selection. */
			let outsideSelection = false
			/** The refusal of the transaction by `rule`, noted with what the transaction wrote. */
			const noteRefused = (rule: RuleName): void => {
				c.note(`refused by ${rule}`)
				if (rule === "Rooted" && outsideSelection) {
					c.note(
						"Rooted refusing an expression written at a node outside Expressed's selection that stood before"
					)
				}
			}
			/** The nodes this transaction wrote since it began or the judge last ran, each by its document and start. */
			const nodesWritten = new Set<string>()
			for (const op of ops) {
				if (op.kind === "judge") {
					const refused = yield* both(served)
					if (refused !== undefined) {
						noteRefused(refused)
						for (const side of sides) {
							yield* side.session.rollback
						}
						ended = true
						break
					}
					for (const side of sides) {
						yield* side.session.query("SET CONSTRAINTS ALL DEFERRED", [])
					}
					judgedOnce = true
					nodesWritten.clear()
					continue
				}
				if (op.kind === "renode" && (yield* standing(closed.session, closedTables.tag, op))) {
					c.note("a node replaced under its tag")
				}
				if (
					op.kind === "expr" &&
					!nodesWritten.has(`${op.doc}:${op.start}`) &&
					!(yield* standing(closed.session, closedTables.expr, op))
				) {
					const kind = yield* kindAt(closed.session, closedTables.node, op)
					if (Option.isSome(kind)) {
						c.note("an expression written at a node that stood before")
						outsideSelection ||= !Arr.contains<number>(expressedKinds, kind.value)
					}
				}
				if (op.kind === "node" || op.kind === "renode") {
					nodesWritten.add(`${op.doc}:${op.start}`)
				}
				if (op.kind === "unit") {
					for (const start of [0, 1, 2]) {
						nodesWritten.add(`${op.doc}:${start}`)
					}
				}
				for (const [i, side] of sides.entries()) {
					for (const sql of statementsOf(defined(tables[i], "a side's tables"), op)) {
						yield* side.session.query(sql, [])
					}
				}
				if (op.kind === "unit") {
					c.note("a whole unit inserted")
				}
				if (op.kind === "drop") {
					c.note("a unit dropped whole")
				}
				if (op.kind === "unexpr") {
					c.note("an expression removed under its member")
				}
				if (judgedOnce) {
					c.note("the judge run inside a transaction that writes on")
					if (closed.judge === "sealed" && inserts[op.kind]) {
						c.note("a unit founded and written on after the judge ran")
					}
				}
			}
			if (ended) {
				continue
			}
			/** The transaction's end: a data step's bracket's checks judge it, where it is one; else as at a judge op. */
			const refused = yield* both((i) =>
				Option.match(brackets[i] ?? Option.none(), {
					onNone: served,
					onSome: (b) => [...b.checks, ...b.after]
				})
			)
			if (refused === undefined) {
				for (const side of sides) {
					yield* side.session.commit
				}
				c.note("committed")
			} else {
				noteRefused(refused)
				for (const side of sides) {
					yield* side.session.rollback
				}
			}
		}
	})

/**
 * A case of the locality: its judge's shape, the documents stored beside the written one, then as many again, and the
 * statistics.
 */
interface Locality {
	/**
	 * Its judge's shape, drawn: at a key of two or three place fields as at one, every statement's work grows with the
	 * units written, Rooted's included, whose two sides it reads through queries inside one step
	 * (analysis/theory/unit.ts walkedRule).
	 */
	readonly shape: ShapeKey
	readonly statistics: "none" | "analyzed"
	/** The documents a transaction then writes beside the first, and three times as many again. */
	readonly written: number
}

/** A locality case of `shape`, its stored documents its templates' (storedTemplates). */
export const localityGen =
	(shape: ShapeKey): Gen<Locality> =>
	(s) => ({
		shape,
		statistics: s.draw(element(["none", "analyzed"] as const)),
		written: s.draw(int(30, 60))
	})

type LocalityFeature = "measured with no statistics" | "measured analyzed"

/**
 * The plans of `statements`, each the judge's, and their guards', as the judge runs them (EXPLAIN ANALYZE), on
 * `connection`; not the claims of the producers that feed them.
 */
const plansOf = (
	installed: Installed,
	connection: PgConnection,
	statements: (installation: Installation) => ReadonlyArray<JudgeStatement>
) =>
	Effect.map(
		judgeRun(
			(sql, params) => connection.queryValues(sql, params),
			installed.installation,
			statements(installed.installation)
		),
		Arr.flatMap((judged) => (judged.statement.kind === "producer" ? [] : [judged.plan]))
	)

/**
 * The rows each statement of the judge reads of the stored tables, as EXPLAIN ANALYZE counts them, on `connection`:
 * each stored relation's upkeep, each whole rule's and each probe's (judge.ts judgeStatementsOf). Its upkeeps write as
 * the judge's would, so a measurement after it reads over a write of its own once the judge has run.
 */
export const judgeReadsOf = (installed: Installed, connection: PgConnection) =>
	Effect.map(plansOf(installed, connection, judgeStatementsOf), Arr.map(rowsRead))

/** A plan node that runs more than once, with the rows it handles a run: its output and what its filters removed. */
interface Rerun {
	readonly node: string
	readonly loops: number
	readonly rows: number
}

/** The heaviest run of a node of `plan` that runs more than once (`Rerun`), none where every node runs once. */
const heaviestRerun = (plan: PlanNode): Rerun | undefined =>
	Iterator.from(planNodes(plan))
		.filter((n) => n.actualLoops > 1)
		.map((n): Rerun => ({
			node: n.nodeType,
			loops: n.actualLoops,
			rows: n.actualRows + n.rowsRemovedByFilter + n.rowsRemovedByJoinFilter
		}))
		.reduce<Rerun | undefined>(
			(most, r) => (most === undefined || r.rows > most.rows ? r : most),
			undefined
		)

/** Each statement of the judge's heaviest rerun node (`heaviestRerun`, `judgeReadsOf`), on `connection`. */
export const judgeRerunsOf = (installed: Installed, connection: PgConnection) =>
	Effect.map(plansOf(installed, connection, judgeStatementsOf), Arr.map(heaviestRerun))

/** The statements writing lawful documents `from` to `to` through the captures, as a publish writes them whole, their
 * rows standing in the deltas until the judge reads them. */
const writtenWhole = ({ node, expr }: Tables, from: number, to: number): ReadonlyArray<string> => [
	"SET CONSTRAINTS ALL DEFERRED",
	`INSERT INTO ${node} (doc, sub, part, start, parent, kind) SELECT d, d + 1000000, d + 2000000, s, 0, CASE WHEN s = 0 THEN 2 WHEN s = 1 THEN 1 ELSE 0 END FROM generate_series(${from}, ${to}) AS g(d), generate_series(0, 2) AS h(s)`,
	`INSERT INTO ${expr} (doc, sub, part, start, type) SELECT d, d + 1000000, d + 2000000, s, 1 FROM generate_series(${from}, ${to}) AS g(d), generate_series(0, 2) AS h(s)`
]

/** The judge's run, after every measurement of its statements, which reads and deletes the deltas' rows. */
const judgeNow = "SET CONSTRAINTS ALL IMMEDIATE"

/**
 * One locality case over two clones of the sealed judge, each in one transaction the case's end rolls back: on
 * `stored`'s, beside its template's committed lawful documents (storedTemplates), ANALYZE where the case draws it, and
 * one document founded whole, which the captures hold; every statement of the judge, each stored relation's upkeep and
 * each rule's, whole or probed, is explained over the deltas that hold its rows (test/support/judge.ts judgeRun); then
 * the same on `more`'s, beside twice as many. Each must read fewer rows than there are documents beside the written
 * one, each three rows of each table, both times: the written document's rows, three of each table, read once per unit
 * of the region or once per fact a negation reads them at, whichever plan PostgreSQL chooses, and never a row of
 * another document, a read of which reads past the written unit's key range into all of them.
 *
 * Then, on `more`'s, after the judge has run over the first, `written` more documents are founded whole, and three
 * times as many again, each batch explained over the deltas that hold it and the judge run after, since it deletes every
 * row of a delta it reads and its upkeeps' writes stand: every node of each statement's plan that runs more than once
 * must handle fewer rows a run than there are documents in the batch. A node runs more than once inside a step, once
 * per written unit, and reads that unit's rows alone, a few of each table, whatever the units written; one that reads
 * the region again inside a step, or a second copy of it that an anti join loops over, handles every written unit at
 * every run, so the statement's work grows with the square of the units written.
 */
export const runLocality = (
	stored: { readonly installed: Installed; readonly connection: PgConnection },
	more: { readonly installed: Installed; readonly connection: PgConnection },
	locality: Locality,
	c: Case<LocalityFeature>
) =>
	Effect.gen(function* () {
		/** The judge's reads over document 0 founded whole on one clone, the judge run after. */
		const measured = (installed: Installed, connection: PgConnection) =>
			Effect.gen(function* () {
				assert.ok(
					Arr.some(installed.installation.laws.rules, (r) => r.rule.kind === "whole"),
					"the judge holds a whole rule's statement"
				)
				const tables = tablesOf(installed, locality.shape)
				const written = 0
				for (const sql of [
					...(locality.statistics === "analyzed"
						? [`ANALYZE ${tables.node}`, `ANALYZE ${tables.expr}`]
						: []),
					`INSERT INTO ${tables.node} (doc, sub, part, start, parent, kind) VALUES (${placed(written)}, 0, 0, 2), (${placed(written)}, 1, 0, 1), (${placed(written)}, 2, 0, 0)`,
					`INSERT INTO ${tables.expr} (doc, sub, part, start, type) VALUES (${placed(written)}, 0, 1), (${placed(written)}, 1, 1), (${placed(written)}, 2, 1)`
				]) {
					yield* connection.query(sql, [])
				}
				const reads = yield* judgeReadsOf(installed, connection)
				yield* connection.query(judgeNow, [])
				return reads
			})
		const first = yield* measured(stored.installed, stored.connection)
		const again = yield* measured(more.installed, more.connection)
		const beside = storedSizes.stored
		assert.ok(
			Arr.every([...first, ...again], (rows) => rows < beside),
			`${Formatter.format(locality)}: each statement of the judge reads the written document's rows alone, fewer than the ${beside} documents beside it, ${Formatter.format(first)} and then ${Formatter.format(again)} beside ${storedSizes.more}`
		)
		const { installed, connection } = more
		const tables = tablesOf(installed, locality.shape)
		for (const [from, to] of [
			[-locality.written, -1],
			[-4 * locality.written, -locality.written - 1]
		] as const) {
			for (const sql of writtenWhole(tables, from, to)) {
				yield* connection.query(sql, [])
			}
			const documents = to - from + 1
			const reruns = yield* judgeRerunsOf(installed, connection)
			yield* connection.query(judgeNow, [])
			assert.ok(
				Arr.every(reruns, (r) => r === undefined || r.rows < documents),
				`${Formatter.format(locality)}: each node a statement of the judge runs more than once reads one written unit a run, fewer rows than the ${documents} documents written: ${Formatter.format(reruns)}`
			)
		}
		c.note(locality.statistics === "none" ? "measured with no statistics" : "measured analyzed")
	})

/**
 * A case of two units written at once: its judge's shape, and the lawful documents stored and committed beside them
 * first, each a root and two children, so every stored table ranges many pages.
 */
interface Commute {
	readonly shape: ShapeKey
}

/** A commute case's shape, its stored documents, thousands, its template's (commuteTemplates). */
export const commuteGen: Gen<Commute> = (s) => ({ shape: s.draw(shapeGen) })

/**
 * The relations, Node's and Expr's tables and their indexes, that `session`'s transaction holds a SIRead lock on whole,
 * by name: each a relation the other transaction writes, so a lock on all of it is broken by any row the other writes.
 */
const wholeLocksOn = (session: RawSession, { node, expr }: Tables) =>
	Effect.map(
		session.values(
			`SELECT c.relname FROM pg_catalog.pg_locks AS l JOIN pg_catalog.pg_class AS c ON c.oid = l.relation WHERE l.mode = 'SIReadLock' AND l.locktype = 'relation' AND l.pid = ${session.pid} AND l.relation IN (SELECT i.indexrelid FROM pg_catalog.pg_index AS i WHERE i.indrelid IN ('${node}'::regclass, '${expr}'::regclass) UNION ALL SELECT '${node}'::regclass UNION ALL SELECT '${expr}'::regclass) ORDER BY 1`,
			[]
		),
		Arr.map(([name]) => (typeof name === "string" ? name : assert.fail("a relation's name")))
	)

/**
 * One case of two units written at once, on a fresh clone of its shape's sealed judge: `stored` lawful documents loaded
 * and committed with the captures off, then two transactions at SERIALIZABLE on two sessions, each writing one document
 * whole, the first left of every stored one in key order and the second right of them, and each running its judge,
 * both open before either commits. Neither's judge may hold a SIRead lock on all of a relation the other writes, Node,
 * Expr or an index of theirs, and both commit: each judge reads its own unit's rows, its key range's index pages, so
 * the two writes share no row and no page and PostgreSQL's SSI finds no conflict between them. A relation neither writes
 * is not asked after: Tag stands empty, and PostgreSQL reads a table of no page by a sequential scan and locks an empty
 * index whole at its first scan (nbtsearch.c _bt_first), its limits on a young table, not the judge's reads.
 */
export const runCommute = (
	installed: Installed,
	first: RawSession,
	second: RawSession,
	commute: Commute,
	c: Case<"two units written at once, both committed">
) =>
	Effect.gen(function* () {
		const tables = tablesOf(installed, commute.shape)
		const right = 20 + storedSizes.stored
		const written: ReadonlyArray<readonly [RawSession, number]> = [
			[first, 0],
			[second, right]
		]
		for (const [session, doc] of written) {
			yield* session.begin
			for (const sql of [...writtenWhole(tables, doc, doc), judgeNow]) {
				yield* session.query(sql, [])
			}
			const locked = yield* wholeLocksOn(session, tables)
			assert.deepEqual(
				locked,
				[],
				`${Formatter.format(commute)}: the judge of document ${doc} holds no SIRead lock on all of a relation the other transaction writes`
			)
		}
		const ended = yield* Effect.forEach(written, ([session]) => refusalOf(session.commit))
		assert.deepEqual(
			Arr.map(
				ended,
				Option.map((f) => f.code)
			),
			[Option.none(), Option.none()],
			`${Formatter.format(commute)}: two transactions each writing a unit of its own beside ${storedSizes.stored} stored both commit`
		)
		c.note("two units written at once, both committed")
	})

/**
 * A case of the narrowed region: its judge's shape, the documents a transaction writes whole, three nodes and three
 * expressions each, and how many of them it tags, one tag each.
 */
interface Narrowed {
	readonly shape: ShapeKey
	readonly documents: number
	readonly tagged: number
}

/** Tens of documents written whole, a few of them tagged. */
export const narrowedGen: Gen<Narrowed> = (s) => ({
	shape: s.draw(shapeGen),
	documents: s.draw(int(40, 80)),
	tagged: s.draw(int(1, 10))
})

/**
 * One case of the narrowed region in its one transaction, which the case's end rolls back, on the sealed judge:
 * `documents` lawful documents founded whole through the captures, as a publish writes them, the first `tagged` of them
 * tagged at their start 2, a node of kind 0 at mark 1, every statement of the judge explained over the deltas that hold
 * them, and then the judge. Each scan of Tag runs at most once per tag written: Marks joins Tag and Node at Node's key,
 * Tag contained in Node there, so the region its upkeep reads at holds the tags' units and no node's, every node
 * founded fresh (analysis/theory/unit.ts proofsOf); where the region held every node written, Marks's upkeep would read
 * Tag once per document written.
 */
export const runNarrowed = (
	installed: Installed,
	connection: PgConnection,
	narrowed: Narrowed,
	c: Case<"documents written whole beside a few tags">
) =>
	Effect.gen(function* () {
		const tables = tablesOf(installed, narrowed.shape)
		for (const sql of [
			...writtenWhole(tables, 1, narrowed.documents),
			`INSERT INTO ${tables.tag} (doc, sub, part, start, mark) SELECT d, d + 1000000, d + 2000000, 2, 1 FROM generate_series(1, ${narrowed.tagged}) AS g(d)`
		]) {
			yield* connection.query(sql, [])
		}
		const tag = installed.installation.names.relation("Tag").name
		const plans = yield* plansOf(installed, connection, judgeStatementsOf)
		yield* connection.query(judgeNow, [])
		const loops = Arr.flatMap(plans, (plan) =>
			Iterator.from(planNodes(plan))
				.filter((n) => Option.contains(n.relation, tag))
				.map((n) => n.actualLoops)
				.toArray()
		)
		assert.ok(loops.length > 0, "a statement of the judge reads Tag")
		assert.ok(
			Arr.every(loops, (n) => n <= narrowed.tagged),
			`${Formatter.format(narrowed)}: each scan of Tag runs at most once per tag written, ${narrowed.tagged}, beside the ${3 * narrowed.documents} nodes written: ${Formatter.format(loops)}`
		)
		c.note("documents written whole beside a few tags")
	})
