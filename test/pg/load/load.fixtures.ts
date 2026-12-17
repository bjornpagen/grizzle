/**
 * The set-based load's proof (lane LOAD-PROOF), its batches and its oracle: root Load (compiler/test/lower/fixtures/
 * load.desc, its golden compiler/test/lower/golden/load/), whose one update program addGraph writes Node (keyed by id,
 * holding a sum cell Validity: `valid`, no field, or `invalid` {change: natural, note: text}, change < 100) and Edge
 * (keyed by src and dst, each included in Node's id: edgeSrc, edgeDst).
 *
 * A batch is the rows a database holds before it (its seed, rank 0) and its documents in document order, each one
 * call's input. Its outcome is each document's Applied or Refused (the per-call write's SQLSTATE, CONSTRAINT and DETAIL)
 * and the relations' final contents. The per-call oracle applies the documents one by one, each its own call in its
 * own transaction, in document order (perCall); the sequential model states what that application answers (sequential).
 */
import { jsonText, type Json } from "@bjornpagen/grizzle-text/utf8"
import * as Gen from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import {
	Array as Arr,
	Effect,
	FileSystem,
	Option,
	Order,
	Record as Rec,
	Result,
	String as Str
} from "effect"
import * as Pg from "pg"
import { addGraph } from "#lower-golden/load/load.schema.g.ts"
import { domainCheckName, primaryKeyName } from "#scripts/codemod/physical-names.ts"

/** A Validity cell as it is written: its tag (0 `invalid`, 1 `valid`, ValidityTag's codes) and its arm's array. */
export type Cell = Readonly<{
	tag: 0 | 1
	arm: ReadonlyArray<Readonly<{ change: number; note: string }>>
}>

/** A Node row as written: its id, its Label (a text refinement: at most 8 bytes, `^[a-z]+$`) and its cell. */
export type NodeRow = Readonly<{
	id: string
	slug: string
	code: string
	label: string
	validity: Cell
}>
export type EdgeRow = Readonly<{ src: string; dst: string }>

/** A Node's keys from its id: its id, a slug and a code of its own (nodeSlug and nodeCode hold no other row's). */
export const keyed = (id: string): Readonly<{ id: string; slug: string; code: string }> => ({
	id,
	slug: `s${id}`,
	code: `c${id}`
})

/** One call's input: addGraph's two relation parameters. */
export type Doc = Readonly<{ nodes: ReadonlyArray<NodeRow>; edges: ReadonlyArray<EdgeRow> }>

/** The rows the database holds before the batch, each valid, and the documents, in document order. */
export type Batch = Readonly<{ seed: Doc; docs: ReadonlyArray<Doc> }>

/** What the per-call write raised: its SQLSTATE, its CONSTRAINT and its DETAIL ("" where PostgreSQL sends none). */
export type Witness = Readonly<{ sqlstate: string; constraint: string; detail: string }>

export type Verdict =
	| Readonly<{ kind: "Applied" }>
	| Readonly<{ kind: "Refused"; witness: Witness }>

/** The relations' contents, each row as text, in the canonical order. */
export type Contents = Readonly<{ nodes: ReadonlyArray<string>; edges: ReadonlyArray<string> }>

export type Outcome = Readonly<{ verdicts: ReadonlyArray<Verdict>; contents: Contents }>

/** A cell's arm is its tag's: `invalid` holds exactly one field record within its bounds, `valid` none. */
const cellHolds = (c: Cell): boolean =>
	c.tag === 1
		? c.arm.length === 0
		: c.arm.length === 1 &&
			Arr.every(
				c.arm,
				(f) =>
					f.change >= 0 &&
					f.change < 100 &&
					new TextEncoder().encode(f.note).length <= 40 &&
					f.note === Str.normalize("NFC")(f.note)
			)

/** A cell as the model compares and the database reads it back: `<tag>` or `<tag>:<change>:<note>`. */
const cellText = (c: Cell): string =>
	Arr.join([String(c.tag), ...Arr.flatMap(c.arm, (f) => [String(f.change), f.note])], ":")

const edgeText = (e: EdgeRow): string => `${e.src}|${e.dst}`

/** A quote or a backslash, each of which a quoted element or field escapes. */
const QUOTED = regex('[\\\\"]', "g")

/** A character array_out quotes an element for: a separator, a quote, a backslash or a space. */
const ARRAY_QUOTES = regex('[{},"\\\\\\s]')

/** A character record_out quotes a field for: a separator, a quote, a backslash or a space. */
const ROW_QUOTES = regex('[(),"\\\\\\s]')

/** PostgreSQL's array_out of a text[]: an element holding a separator, a quote, a backslash or a space is quoted. */
const arrayText = (items: ReadonlyArray<string>): string =>
	`{${Arr.join(
		Arr.map(items, (s) =>
			ARRAY_QUOTES.test(s) || s === "" ? `"${Str.replace(QUOTED, "\\$&")(s)}"` : s
		),
		","
	)}}`

/** A ROW(...)::text of texts: a field holding a separator, a quote, a backslash or a space is quoted. */
const rowText = (fields: ReadonlyArray<string>): string =>
	`(${Arr.join(
		Arr.map(fields, (s) =>
			ROW_QUOTES.test(s) || s === "" ? `"${Str.replace(QUOTED, "$&$&")(s)}"` : s
		),
		","
	)})`

/** The DETAIL a per-call check raises: its violating keys, each ROW(key)::text, distinct and sorted (C.UTF-8). */
export const keysDetail = (keys: ReadonlyArray<ReadonlyArray<string>>): string =>
	arrayText(Arr.sort(Arr.dedupe(Arr.map(keys, rowText)), Order.String))

/**
 * The per-call write's laws (golden/load/load.ddl.sql's w__ function), each its SQLSTATE and CONSTRAINT: a document's
 * cells are checked as its call binds them (Validity's domain), before the body runs; the body inserts Node's rows (a
 * conflict does nothing), then Edge's, whose native foreign keys refuse an edge whose endpoint Node does not hold
 * (edgeDst, edgeSrc), then compares Node's stored rows with the document's (Node__pkey).
 */
const laws = {
	cell: { sqlstate: "23514", constraint: domainCheckName("arms") },
	edgeDst: { sqlstate: "23503", constraint: "edgeDst" },
	edgeSrc: { sqlstate: "23503", constraint: "edgeSrc" },
	nodeKey: { sqlstate: "23505", constraint: primaryKeyName("Node") }
} as const

/** A Node row's payload as the model compares it and the database reads it back: `<label>|<cell>`. */
const payloadText = (n: NodeRow): string => `${n.code}|${n.label}|${n.slug}|${cellText(n.validity)}`

/**
 * Label's domain checks (golden/load/load.ddl.sql's CREATE DOMAIN "Load"."Label"), in the order PostgreSQL tests them:
 * by name.
 */
const labelChecks: ReadonlyArray<readonly [string, (label: string) => boolean]> = [
	[domainCheckName("bytes"), (l) => new TextEncoder().encode(l).length <= 8],
	[domainCheckName("pattern"), (l) => regex("^[a-z]+$", "u").test(l)]
]

/**
 * The witness a document's call raises as it binds its ROW-ABI composite-array arguments, row by row in ordinal order:
 * each Node row's Label checks (by name), then its Validity cell's checks (arms__check); none when every row holds.
 */
const boundWitness = (doc: Doc): Option.Option<Witness> => {
	for (const n of doc.nodes) {
		for (const [name, holds] of labelChecks) {
			if (!holds(n.label)) {
				return Option.some({ sqlstate: "23514", constraint: name, detail: "" })
			}
		}
		if (!cellHolds(n.validity)) {
			return Option.some({ ...laws.cell, detail: "" })
		}
	}
	return Option.none()
}

const byEdgeKey = Order.combine(
	Order.mapInput(Order.String, (e: EdgeRow) => e.src),
	Order.mapInput(Order.String, (e: EdgeRow) => e.dst)
)

/** Node's UNIQUE keys beside its primary key, in the order their UniqueChecks run (the golden's DDL). */
const uniques: ReadonlyArray<readonly [string, "slug" | "code"]> = [
	["Node__nodeCode__key", "code"],
	["Node__nodeSlug__key", "slug"]
]

/**
 * The UNIQUE check a document's Node insert breaks first: after INSERT ... ORDER BY id ON CONFLICT DO NOTHING (skipping
 * conflicts on id, code or slug), each UniqueCheck in index order reports every submitted row whose unique column is
 * held by a stored row under another id, 23505 with those rows' keys in DETAIL.
 */
const uniqueWitness = (stored: ReadonlyMap<string, NodeRow>, doc: Doc): Option.Option<Witness> => {
	const live = new Map(stored)
	for (const n of Arr.sort(
		doc.nodes,
		Order.mapInput(Order.String, (x: NodeRow) => x.id)
	)) {
		if (
			live.has(n.id) ||
			Arr.some(Array.from(live.values()), (r) => r.code === n.code || r.slug === n.slug)
		) {
			continue
		}
		live.set(n.id, n)
	}
	for (const [name, column] of uniques) {
		const violating = Arr.filter(doc.nodes, (n) =>
			Arr.some(Array.from(live.values()), (r) => r[column] === n[column] && r.id !== n.id)
		)
		if (violating.length > 0) {
			return Option.some({
				sqlstate: "23505",
				constraint: name,
				detail: keysDetail(Arr.map(violating, (n) => [n.id]))
			})
		}
	}
	return Option.none()
}

/**
 * The per-call write's answer to one batch, stated: each document in order, applied to the state the documents before
 * it left. A document is refused by the first law it violates: a label or a cell outside its domain; then, of its
 * Node rows in primary-key order, each whose id no stored or earlier-inserted row holds, the first UNIQUE (in index
 * order) whose value a stored or earlier-inserted row holds (23505 under its name, no DETAIL); then, of its new edges in
 * Edge's key order, the first whose endpoint no stored or own Node holds, checked by its row's foreign keys in their
 * order (edgeDst, then edgeSrc), its DETAIL every edge of the document missing that endpoint, ROW(dst, src); then a
 * key whose stored row (the seed's or an applied document's) or another of its own rows holds a differing cell, its
 * DETAIL every such key. Otherwise its rows are stored, a replayed equal row once.
 */
export const sequential = (batch: Batch): Outcome => {
	const nodes = new Map<string, string>()
	const rows = new Map<string, NodeRow>()
	const edges = new Set<string>()
	for (const n of batch.seed.nodes) {
		nodes.set(n.id, payloadText(n))
		rows.set(n.id, n)
	}
	for (const e of batch.seed.edges) {
		edges.add(edgeText(e))
	}
	const verdicts = Arr.map(batch.docs, (doc): Verdict => {
		const bound = boundWitness(doc)
		if (Option.isSome(bound)) {
			return { kind: "Refused", witness: bound.value }
		}
		const unique = uniqueWitness(rows, doc)
		if (Option.isSome(unique)) {
			return { kind: "Refused", witness: unique.value }
		}
		const known = (id: string): boolean => nodes.has(id) || Arr.some(doc.nodes, (n) => n.id === id)
		const inserted = Arr.sort(
			Arr.filter(doc.edges, (e) => !edges.has(edgeText(e))),
			byEdgeKey
		)
		for (const e of inserted) {
			const end = !known(e.dst) ? "dst" : !known(e.src) ? "src" : undefined
			if (end !== undefined) {
				const missing = Arr.filter(doc.edges, (x) => !known(x[end]))
				return {
					kind: "Refused",
					witness: {
						...(end === "dst" ? laws.edgeDst : laws.edgeSrc),
						detail: keysDetail(Arr.map(missing, (x) => [x.dst, x.src]))
					}
				}
			}
		}
		const clashing = Arr.filter(Arr.dedupe(Arr.map(doc.nodes, (n) => n.id)), (id) => {
			const cells = Arr.dedupe([
				...(nodes.has(id) ? [nodes.get(id) ?? ""] : []),
				...Arr.map(
					Arr.filter(doc.nodes, (n) => n.id === id),
					(n) => payloadText(n)
				)
			])
			return cells.length > 1
		})
		if (clashing.length > 0) {
			return {
				kind: "Refused",
				witness: { ...laws.nodeKey, detail: keysDetail(Arr.map(clashing, (id) => [id])) }
			}
		}
		for (const n of doc.nodes) {
			nodes.set(n.id, payloadText(n))
			rows.set(n.id, n)
		}
		for (const e of doc.edges) {
			edges.add(edgeText(e))
		}
		return { kind: "Applied" }
	})
	return {
		verdicts,
		contents: {
			nodes: Arr.sort(
				Arr.map(Array.from(nodes), ([id, payload]) => `${id}|${payload}`),
				Order.String
			),
			edges: Arr.sort(Array.from(edges), Order.String)
		}
	}
}

/**
 * The situations a batch's shapes reach, each a pattern of cross-document dependence the set-based load decides apart
 * from the per-call write (lanes/LOAD-LAWS.md's rulings): a key clash against the seed; an inclusion miss; a bad sum
 * cell; one document whose rows fail different checks of one domain (Label: its byte bound, its pattern);
 * a forward reference (a parent only a later document writes); a clash whose first writer is refused by another
 * law, so the next writer wins; an equal replay (two documents, one row, both applied); a cross-key clash (Z < A < B:
 * A loses K2 to Z, so B wins K1); a chain of inclusions whose first document is refused (each later one refused in
 * turn); a chain whose every document applies; and of Node's UNIQUE keys (nodeCode, nodeSlug): a row clashing with
 * a stored row under another id, with an earlier document's row, with an earlier document's row that another law
 * refuses (so the later one applies), with another row of its own document, a replay of a stored row (skipped by its
 * primary key), one document breaking both keys (its first row in primary-key order, then index order decides), and
 * one clashing on the primary key and a UNIQUE (the insert meets the UNIQUE first).
 */
export const shapes = [
	"keyClash",
	"inclusionMiss",
	"badCell",
	"mixedDomain",
	"forwardReference",
	"winnerRefused",
	"equalReplay",
	"crossKey",
	"refusedChain",
	"validChain",
	"uniqueStored",
	"uniqueEarlier",
	"uniqueWinnerRefused",
	"uniqueWithinDocument",
	"uniqueReplay",
	"uniqueTwoKeys",
	"keyAndUnique"
] as const
export type Shape = (typeof shapes)[number]

/** A shape placed in a batch: its documents in their order and the verdict each must have, Applied or Refused. */
type Placed = Readonly<{
	shape: Shape
	docs: ReadonlyArray<Doc>
	expect: ReadonlyArray<"Applied" | "Refused">
	seed: Doc
}>

/** A batch with the shapes it holds: each shape's documents' positions in the batch, in their order. */
export type Drawn = Readonly<{
	batch: Batch
	placed: ReadonlyArray<
		Readonly<{
			shape: Shape
			at: ReadonlyArray<number>
			expect: ReadonlyArray<"Applied" | "Refused">
		}>
	>
}>

const valid: Cell = { tag: 1, arm: [] }
const invalid = (change: number, note: string): Cell => ({ tag: 0, arm: [{ change, note }] })

const noteGen: Gen.Gen<string> = Gen.string(Gen.characterOf(["n", "o", " ", ",", '"']), {
	min: 0,
	max: 3
})

/** A cell within its arm. */
const goodCell: Gen.Gen<Cell> = Gen.weighted<Cell>([
	[1, Gen.constant(valid)],
	[2, (s) => invalid(Gen.int(0, 99)(s), noteGen(s))]
])

/** A cell outside its arm: a change past the arm's check, another arm's field, or the arm's field missing. */
const badCell: Gen.Gen<Cell> = Gen.oneOf<Cell>([
	(s) => invalid(Gen.int(100, 130)(s), noteGen(s)),
	(s) => ({ tag: 1, arm: [{ change: Gen.int(0, 99)(s), note: noteGen(s) }] }),
	Gen.constant<Cell>({ tag: 0, arm: [] })
])

/** A label within Label's checks. */
const goodLabel: Gen.Gen<string> = Gen.string(Gen.characterOf(["a", "b", "z"]), { min: 1, max: 8 })

/**
 * A label failing Label's checks, by which: its byte bound alone (too long), its pattern alone (a capital, or a
 * decomposed letter, which the pattern's letters exclude), or its byte bound and its pattern (too long, with a capital).
 */
const badLabels = {
	bytes: Gen.string(Gen.characterOf(["a", "b"]), { min: 9, max: 12 }),
	pattern: Gen.string(Gen.characterOf(["A", "1", "-"]), { min: 1, max: 4 }),
	nfc: Gen.constant("e\u0301"),
	bytesAndPattern: Gen.map(
		Gen.string(Gen.characterOf(["A", "b"]), { min: 8, max: 11 }),
		(s) => `A${s}`
	)
} as const

const badLabel: Gen.Gen<string> = Gen.oneOf([
	badLabels.bytes,
	badLabels.pattern,
	badLabels.nfc,
	badLabels.bytesAndPattern
])

const anyLabel: Gen.Gen<string> = Gen.weighted<string>([
	[12, goodLabel],
	[1, badLabel]
])

const anyCell: Gen.Gen<Cell> = Gen.weighted<Cell>([
	[12, goodCell],
	[1, badCell]
])

/** A cell differing from `c`, within its arm. */
const otherCell = (c: Cell): Gen.Gen<Cell> =>
	Gen.map(goodCell, (d) =>
		cellText(d) === cellText(c) ? (c.tag === 1 ? invalid(0, "") : valid) : d
	)

/** The filler's ids: few, so filler documents clash and miss among themselves. Shapes take ids of their own. */
const pool = ["a", "b", "c", "d", "e", "f"] as const
const poolId: Gen.Gen<string> = Gen.element(pool)

const fillerDoc =
	(slugOf: (id: string) => string): Gen.Gen<Doc> =>
	(s) => ({
		nodes: Gen.array<NodeRow>(
			(t) => {
				const id = poolId(t)
				return { id, slug: slugOf(id), code: `c${id}`, label: anyLabel(t), validity: anyCell(t) }
			},
			{
				min: 0,
				max: 3
			}
		)(s),
		edges: Gen.array<EdgeRow>((t) => ({ src: poolId(t), dst: poolId(t) }), { min: 0, max: 2 })(s)
	})

/** A valid seed of the filler's ids: distinct nodes of good cells, and edges between them. */
const fillerSeed =
	(slugOf: (id: string) => string): Gen.Gen<Doc> =>
	(s) => {
		const ids = Arr.dedupeWith(
			Gen.subset(pool, { min: 0, max: 4 })(s),
			(x, y) => slugOf(x) === slugOf(y)
		)
		const nodes = Arr.map(ids, (id) => ({
			id,
			slug: slugOf(id),
			code: `c${id}`,
			label: goodLabel(s),
			validity: goodCell(s)
		}))
		const edges = !Arr.isReadonlyArrayNonEmpty(ids)
			? []
			: Arr.dedupeWith(
					Gen.array<EdgeRow>(
						(t) => ({
							src: Gen.element(ids)(t),
							dst: Gen.element(ids)(t)
						}),
						{ min: 0, max: 3 }
					)(s),
					(x, y) => x.src === y.src && x.dst === y.dst
				)
		return { nodes, edges }
	}

const none: Doc = { nodes: [], edges: [] }

/** One shape's documents, over ids of its own (`p`, an instance's prefix, so no other document touches them). */
const shapeOf =
	(shape: Shape, p: string): Gen.Gen<Placed> =>
	(s) => {
		const id = (n: string) => `${p}${n}`
		switch (shape) {
			case "keyClash": {
				const c = goodCell(s)
				return {
					shape,
					seed: { nodes: [{ ...keyed(id("k")), label: "l", validity: c }], edges: [] },
					docs: [
						{ nodes: [{ ...keyed(id("k")), label: "l", validity: otherCell(c)(s) }], edges: [] }
					],
					expect: ["Refused"]
				}
			}
			case "inclusionMiss":
				return {
					shape,
					seed: none,
					docs: [
						{
							nodes: [{ ...keyed(id("p")), label: "l", validity: goodCell(s) }],
							edges: Gen.boolean(s)
								? [{ src: id("p"), dst: id("q") }]
								: [{ src: id("q"), dst: id("p") }]
						}
					],
					expect: ["Refused"]
				}
			case "mixedDomain": {
				/**
				 * Every way a label fails Label's domain, one row each, laid in a drawn order among good rows: the witness
				 * is the first failing element's first failing check, as the call's coercion meets them.
				 */
				const bad = [badLabels.bytes, badLabels.pattern, badLabels.nfc, badLabels.bytesAndPattern]
				const labels = [
					...Arr.map(bad, (g) => g(s)),
					...Gen.array(goodLabel, { min: 0, max: 2 })(s)
				]
				const rows = Gen.shuffled(labels, { min: labels.length, max: labels.length })(s)
				return {
					shape,
					seed: none,
					docs: [
						{
							nodes: Arr.map(rows, (label, k) => ({
								...keyed(id(String(k))),
								label,
								validity: goodCell(s)
							})),
							edges: []
						}
					],
					expect: ["Refused"]
				}
			}
			case "badCell":
				return {
					shape,
					seed: none,
					docs: [{ nodes: [{ ...keyed(id("k")), label: "l", validity: badCell(s) }], edges: [] }],
					expect: ["Refused"]
				}
			case "forwardReference":
				return {
					shape,
					seed: none,
					docs: [
						{
							nodes: [{ ...keyed(id("c")), label: "l", validity: goodCell(s) }],
							edges: [{ src: id("p"), dst: id("c") }]
						},
						{ nodes: [{ ...keyed(id("p")), label: "l", validity: goodCell(s) }], edges: [] }
					],
					expect: ["Refused", "Applied"]
				}
			case "winnerRefused": {
				const c = goodCell(s)
				return {
					shape,
					seed: none,
					docs: [
						Gen.boolean(s)
							? {
									nodes: [{ ...keyed(id("k")), label: "l", validity: c }],
									edges: [{ src: id("k"), dst: id("q") }]
								}
							: {
									nodes: [
										{ ...keyed(id("k")), label: "l", validity: c },
										{ ...keyed(id("m")), label: "l", validity: badCell(s) }
									],
									edges: []
								},
						{ nodes: [{ ...keyed(id("k")), label: "l", validity: otherCell(c)(s) }], edges: [] }
					],
					expect: ["Refused", "Applied"]
				}
			}
			case "equalReplay": {
				const c = goodCell(s)
				return {
					shape,
					seed: Gen.boolean(s)
						? { nodes: [{ ...keyed(id("k")), label: "l", validity: c }], edges: [] }
						: none,
					docs: [
						{ nodes: [{ ...keyed(id("k")), label: "l", validity: c }], edges: [] },
						{
							nodes: [{ ...keyed(id("k")), label: "l", validity: c }],
							edges: [{ src: id("k"), dst: id("k") }]
						}
					],
					expect: ["Applied", "Applied"]
				}
			}
			case "crossKey": {
				const z = goodCell(s)
				const a = goodCell(s)
				return {
					shape,
					seed: none,
					docs: [
						{ nodes: [{ ...keyed(id("2")), label: "l", validity: z }], edges: [] },
						{
							nodes: [
								{ ...keyed(id("1")), label: "l", validity: a },
								{ ...keyed(id("2")), label: "l", validity: otherCell(z)(s) }
							],
							edges: []
						},
						{ nodes: [{ ...keyed(id("1")), label: "l", validity: otherCell(a)(s) }], edges: [] }
					],
					expect: ["Applied", "Refused", "Applied"]
				}
			}
			case "uniqueStored": {
				/** The key a row under a new id takes from a seed row under another: its slug or its code. */
				const column = Gen.element(["slug", "code"] as const)(s)
				return {
					shape,
					seed: { nodes: [{ ...keyed(id("a")), label: "l", validity: goodCell(s) }], edges: [] },
					docs: [
						{
							nodes: [
								{
									...keyed(id("b")),
									[column]: keyed(id("a"))[column],
									label: "l",
									validity: goodCell(s)
								}
							],
							edges: []
						}
					],
					expect: ["Refused"]
				}
			}
			case "uniqueEarlier":
				return {
					/** An earlier document's row holds the slug first: the later one is refused. */
					shape,
					seed: none,
					docs: [
						{ nodes: [{ ...keyed(id("a")), label: "l", validity: goodCell(s) }], edges: [] },
						{
							nodes: [
								{ ...keyed(id("b")), slug: keyed(id("a")).slug, label: "l", validity: goodCell(s) }
							],
							edges: []
						}
					],
					expect: ["Applied", "Refused"]
				}
			case "uniqueWinnerRefused":
				return {
					/** The earlier document holding the slug is refused for another law, so the later one takes it. */
					shape,
					seed: none,
					docs: [
						{
							nodes: [{ ...keyed(id("a")), label: "l", validity: goodCell(s) }],
							edges: [{ src: id("a"), dst: id("q") }]
						},
						{
							nodes: [
								{ ...keyed(id("b")), slug: keyed(id("a")).slug, label: "l", validity: goodCell(s) }
							],
							edges: []
						}
					],
					expect: ["Refused", "Applied"]
				}
			case "uniqueWithinDocument":
				return {
					/** Two rows of one document under two ids share a slug: the row later in primary-key order is refused. */
					shape,
					seed: none,
					docs: [
						{
							nodes: Gen.shuffled(
								[
									{ ...keyed(id("a")), label: "l", validity: goodCell(s) },
									{
										...keyed(id("b")),
										slug: keyed(id("a")).slug,
										label: "l",
										validity: goodCell(s)
									}
								],
								{ min: 2, max: 2 }
							)(s),
							edges: []
						}
					],
					expect: ["Refused"]
				}
			case "uniqueReplay": {
				/** A stored row replayed, its slug its own: skipped by its primary key, never judged by nodeSlug. */
				const row: NodeRow = { ...keyed(id("a")), label: "l", validity: goodCell(s) }
				return {
					shape,
					seed: { nodes: [row], edges: [] },
					docs: [
						{ nodes: [row, { ...keyed(id("b")), label: "l", validity: goodCell(s) }], edges: [] }
					],
					expect: ["Applied"]
				}
			}
			case "uniqueTwoKeys":
				return {
					/** One document whose rows break two UNIQUEs, one each: the first row in primary-key order decides. */
					shape,
					seed: {
						nodes: [
							{ ...keyed(id("x")), label: "l", validity: goodCell(s) },
							{ ...keyed(id("y")), label: "l", validity: goodCell(s) }
						],
						edges: []
					},
					docs: [
						{
							nodes: Gen.shuffled(
								[
									{
										...keyed(id("a")),
										slug: keyed(id("x")).slug,
										label: "l",
										validity: goodCell(s)
									},
									{
										...keyed(id("b")),
										code: keyed(id("y")).code,
										label: "l",
										validity: goodCell(s)
									},
									{
										...keyed(id("c")),
										slug: keyed(id("x")).slug,
										code: keyed(id("y")).code,
										label: "l",
										validity: goodCell(s)
									}
								],
								{ min: 2, max: 3 }
							)(s),
							edges: []
						}
					],
					expect: ["Refused"]
				}
			case "keyAndUnique": {
				/**
				 * The stored row's cell, which the document's row under its id differs from while another of its rows takes a
				 * stored slug: the insert meets the UNIQUE before the key check compares the stored row.
				 */
				const c = goodCell(s)
				return {
					shape,
					seed: {
						nodes: [
							{ ...keyed(id("k")), label: "l", validity: c },
							{ ...keyed(id("x")), label: "l", validity: goodCell(s) }
						],
						edges: []
					},
					docs: [
						{
							nodes: [
								{ ...keyed(id("k")), label: "l", validity: otherCell(c)(s) },
								{ ...keyed(id("b")), slug: keyed(id("x")).slug, label: "l", validity: goodCell(s) }
							],
							edges: []
						}
					],
					expect: ["Refused"]
				}
			}
			case "refusedChain":
			case "validChain": {
				const depth = Gen.int(1, 4)(s)
				const first: Doc = {
					nodes: [
						{
							...keyed(id("0")),
							label: "l",
							validity: shape === "refusedChain" ? badCell(s) : goodCell(s)
						}
					],
					edges: []
				}
				const links = Array.from({ length: depth }, (_, i): Doc => ({
					nodes: [{ ...keyed(id(String(i + 1))), label: "l", validity: goodCell(s) }],
					edges: [{ src: id(String(i)), dst: id(String(i + 1)) }]
				}))
				return {
					shape,
					seed: none,
					docs: [first, ...links],
					expect: Array.from({ length: depth + 1 }, () =>
						shape === "refusedChain" ? "Refused" : "Applied"
					)
				}
			}
		}
	}

/**
 * A document as a caller sends it: each relation input a set, an equal row once. The client refuses a repeated row
 * before any call is sent (packages/run kit.encode's refuseRepeated, test/unit/run/kit.test.ts), so a repeat is no
 * law of the write or the load; rows of one key with differing payloads stay, the key's law.
 */
const asSet = (d: Doc): Doc => ({
	nodes: Arr.dedupeWith(d.nodes, (a, b) => a.id === b.id && payloadText(a) === payloadText(b)),
	edges: Arr.dedupeWith(d.edges, (a, b) => edgeText(a) === edgeText(b))
})

/**
 * A batch: a valid seed and filler documents over the shared ids, and `aim`'s shapes (each over ids of its own) laid
 * among them at drawn positions, each shape's documents in their own order.
 */
export const batchOf =
	(aim: ReadonlyArray<Shape>): Gen.Gen<Drawn> =>
	(s) => {
		/**
		 * Each filler id's slug, one per batch, two ids sharing one where the draw says, so filler documents clash on
		 * nodeSlug among themselves and against the seed.
		 */
		const slugs = new Map<string, string>(
			Arr.map(pool, (id) => [id, `s${Gen.element(pool)(s)}`] as const)
		)
		const slugOf = (id: string): string => slugs.get(id) ?? id
		const seed = fillerSeed(slugOf)(s)
		const filler = Gen.array(fillerDoc(slugOf), { min: 0, max: 6 })(s)
		const placed = Arr.map(aim, (shape, i) => shapeOf(shape, `s${String(i)}${shape}`)(s))
		/** Each document beside the shape it came from (its index in `placed`), or -1 for a filler document. */
		let docs: Array<readonly [Doc, number]> = Arr.map(filler, (d) => [d, -1] as const)
		for (const [i, p] of placed.entries()) {
			const total = docs.length + p.docs.length
			const spots = new Set(
				Gen.increasing(0, total - 1, { min: p.docs.length, max: p.docs.length })(s)
			)
			const merged: Array<readonly [Doc, number]> = []
			let own = 0
			let rest = 0
			for (let k = 0; k < total; k += 1) {
				if (spots.has(k)) {
					merged.push([Arr.getUnsafe(p.docs, own), i])
					own += 1
				} else {
					merged.push(Arr.getUnsafe(docs, rest))
					rest += 1
				}
			}
			docs = merged
		}
		const at = Arr.map(placed, (_, i) =>
			Arr.filter(
				Array.from({ length: docs.length }, (_, k) => k),
				(k) => docs[k]?.[1] === i
			)
		)
		return {
			batch: {
				seed: {
					nodes: [...seed.nodes, ...Arr.flatMap(placed, (p) => p.seed.nodes)],
					edges: [...seed.edges, ...Arr.flatMap(placed, (p) => p.seed.edges)]
				},
				docs: Arr.map(docs, ([d]) => asSet(d))
			},
			placed: Arr.map(placed, (p, i) => ({
				shape: p.shape,
				at: Arr.getUnsafe(at, i),
				expect: p.expect
			}))
		}
	}

/** The installation's golden: its DDL, which states addGraph's write function. */
export const goldenDdl = new URL(
	"../../../compiler/test/lower/golden/load/load.ddl.sql",
	import.meta.url
).pathname

/** A role the golden makes, by its name. */
const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')

/** The DDL a template runs: each role made only where the cluster holds none yet (roles are the cluster's). */
export const installable = (ddl: string): string =>
	Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** addGraph's columns, each the argument it is bound to. */
const columns = ["dst", "src", "code", "id", "label", "slug", "validity"] as const
type Column = (typeof columns)[number]

/** One ROW-ABI composite-array parameter of addGraph: its heading's columns in attribute order and its row element type. */
type RowParam = Readonly<{
	columns: ReadonlyArray<Column>
	elemType: string
}>

/**
 * addGraph's write function as the golden states it: its name, each ROW-ABI composite-array parameter (its columns read
 * off the unnest in the golden and its element type off the call statement) and the Validity arm's composite type.
 */
export type WriteFunction = Readonly<{
	name: string
	args: ReadonlyArray<RowParam>
	arm: string
}>

/** The write function a call statement calls. */
const CALLED = regex("\\.(w__[a-z0-9]+)\\(")

/** An unnest a ROW-ABI relation parameter is read through: its placeholder number and the columns it names. */
const UNNEST = regex("unnest\\(\\$(\\d+)\\) AS g__\\d+\\(([^)]*)\\)", "g")

/** The composite type Validity's domain is over. */
const VALIDITY_DOMAIN = regex('CREATE DOMAIN "Load"\\."Validity" AS ([^ ]+) ')

/** A sum cell's composite type: its name and its arm's composite type, the element type of its c__1. */
const CELL_TYPE = regex("CREATE TYPE ([^ ]+) AS \\(c__0 [^,]+, c__1 ([^ ]+)\\[\\]\\);", "g")

/**
 * addGraph's own write function, as its binding calls it: the function its clerk's call statement names and that
 * statement's ROW-ABI composite-array parameter types (its OUT parameters are no argument). Each parameter's columns
 * are read off the unnest its golden reads it through.
 */
export const writeFunctionOf = (ddl: string): WriteFunction => {
	const statement = addGraph.calls.clerk.statement
	const name = CALLED.exec(statement.text)?.[1]
	if (name === undefined) {
		throw new Error("addGraph's call statement calls no write function")
	}
	const types = statement.params
	const bound = new Map<number, ReadonlyArray<Column>>()
	for (const m of Str.matchAll(UNNEST)(ddl)) {
		const idx = Number(m[1])
		const names = Arr.map(Str.split(m[2] ?? "", ","), (n) => Str.replaceAll('"', "")(Str.trim(n)))
		const cols = Arr.flatMap(names, (n) => Arr.filter(columns, (c) => c === n))
		if (cols.length > 0) {
			bound.set(idx, cols)
		}
	}
	const args = Arr.map(types, (type, k): RowParam => {
		const cols = bound.get(k + 1)
		if (cols === undefined) {
			throw new Error(`load.ddl.sql binds no row columns to $${String(k + 1)}`)
		}
		return { columns: cols, elemType: Str.slice(0, -2)(type) }
	})
	const cell = VALIDITY_DOMAIN.exec(ddl)?.[1]
	const arm = Arr.findFirst(Array.from(Str.matchAll(CELL_TYPE)(ddl)), (m) => m[1] === cell)
	if (Option.isNone(arm)) {
		throw new Error("load.ddl.sql states no Validity arm type")
	}
	return { name, args, arm: arm.value[2] ?? "" }
}

/** Cells as four arrays (tags, whether a field record is held, its change, its note), each one per cell. */
const cellArrays = (cells: ReadonlyArray<Cell>): ReadonlyArray<ReadonlyArray<unknown>> => [
	Arr.map(cells, (c) => c.tag),
	Arr.map(cells, (c) => c.arm.length > 0),
	Arr.map(cells, (c) => c.arm[0]?.change ?? 0),
	Arr.map(cells, (c) => c.arm[0]?.note ?? "")
]

/** One call of addGraph over `doc`, as its ROW-ABI caller binds it: composite arrays built row-by-row from typed arrays. */
const callOf = (
	w: WriteFunction,
	doc: Doc
): Readonly<{ text: string; values: ReadonlyArray<unknown> }> => {
	const plain: Record<Exclude<Column, "validity">, ReadonlyArray<string>> = {
		dst: Arr.map(doc.edges, (e) => e.dst),
		src: Arr.map(doc.edges, (e) => e.src),
		id: Arr.map(doc.nodes, (n) => n.id),
		label: Arr.map(doc.nodes, (n) => n.label),
		slug: Arr.map(doc.nodes, (n) => n.slug),
		code: Arr.map(doc.nodes, (n) => n.code)
	}
	const values: Array<unknown> = []
	const args = Arr.map(w.args, (param) => {
		const unnestArgs: Array<string> = []
		const aliases: Array<string> = []
		const rowFields: Array<string> = []
		for (const column of param.columns) {
			if (column === "validity") {
				const at = values.length + 1
				for (const cells of cellArrays(Arr.map(doc.nodes, (n) => n.validity))) {
					values.push(cells)
				}
				unnestArgs.push(
					`$${String(at)}::int2[]`,
					`$${String(at + 1)}::bool[]`,
					`$${String(at + 2)}::int8[]`,
					`$${String(at + 3)}::text[]`
				)
				aliases.push("vt", "vk", "vc", "vn")
				rowFields.push(
					`ROW(u.vt::"Load"."ValidityTag", CASE WHEN u.vk THEN ARRAY[ROW(u.vc, u.vn)::${w.arm}] ELSE '{}'::${w.arm}[] END)::"Load"."Validity"`
				)
			} else {
				values.push(plain[column])
				const alias = `c_${column}`
				unnestArgs.push(`$${String(values.length)}::text[]`)
				aliases.push(alias)
				rowFields.push(column === "label" ? `u.${alias}::"Load"."Label"` : `u.${alias}`)
			}
		}
		return `(SELECT coalesce(array_agg(ROW(${Arr.join(rowFields, ", ")})::${param.elemType} ORDER BY u.o), '{}') FROM unnest(${Arr.join(unnestArgs, ", ")}) WITH ORDINALITY AS u(${Arr.join([...aliases, "o"], ", ")}))`
	})
	return { text: `SELECT "__grizzle__Load".${w.name}(${Arr.join(args, ", ")})`, values }
}

/** A superuser session of a database, closed with its scope. */
export const superuser = (member: Readonly<{ socket: string; port: number }>, database: string) =>
	Effect.acquireRelease(
		Effect.promise(() => {
			const client = new Pg.Client({
				host: member.socket,
				port: member.port,
				user: bootstrapSuperuser(),
				database
			})
			return client.connect().then(() => client)
		}),
		(client) => Effect.promise(() => client.end())
	)

/** One statement of a session, its rows. */
export const query = <R extends Pg.QueryResultRow>(
	client: Pg.Client,
	text: string,
	values: ReadonlyArray<unknown>
) => Effect.promise(() => client.query<R>({ text, values: [...values] }))

/** The seed's rows, stored as the owner: Node's, then Edge's. */
export const seeded = (client: Pg.Client, w: WriteFunction, seed: Doc) =>
	Effect.gen(function* () {
		yield* query(
			client,
			`INSERT INTO "Load"."Node" (id, label, slug, code, validity) SELECT i.id, i.label, i.slug, i.code, v.v FROM unnest($1::text[], $6::text[], $7::text[], $8::text[]) WITH ORDINALITY AS i(id, label, slug, code, o) JOIN (SELECT u.o, ROW(u.t::"Load"."ValidityTag", CASE WHEN u.k THEN ARRAY[ROW(u.c, u.n)::${w.arm}] ELSE '{}'::${w.arm}[] END)::"Load"."Validity" AS v FROM unnest($2::int2[], $3::bool[], $4::int8[], $5::text[]) WITH ORDINALITY AS u(t, k, c, n, o)) AS v USING (o)`,
			[
				Arr.map(seed.nodes, (n) => n.id),
				...cellArrays(Arr.map(seed.nodes, (n) => n.validity)),
				Arr.map(seed.nodes, (n) => n.label),
				Arr.map(seed.nodes, (n) => n.slug),
				Arr.map(seed.nodes, (n) => n.code)
			]
		)
		yield* query(
			client,
			`INSERT INTO "Load"."Edge" (src, dst) SELECT * FROM unnest($1::text[], $2::text[])`,
			[Arr.map(seed.edges, (e) => e.src), Arr.map(seed.edges, (e) => e.dst)]
		)
	})

/** The relations' contents as the model states them (sequential), each row as text, in C.UTF-8 order. */
export const contentsOf = (client: Pg.Client) =>
	Effect.gen(function* () {
		const nodes = yield* query<{ r: string }>(
			client,
			`SELECT r FROM (SELECT id || '|' || code || '|' || label || '|' || slug || '|' || concat_ws(':', (validity).c__0, (((validity).c__1)[1]).c__0, (((validity).c__1)[1]).c__1) AS r FROM "Load"."Node") AS t ORDER BY r COLLATE "C"`,
			[]
		)
		const edges = yield* query<{ r: string }>(
			client,
			`SELECT r FROM (SELECT src || '|' || dst AS r FROM "Load"."Edge") AS t ORDER BY r COLLATE "C"`,
			[]
		)
		const contents: Contents = {
			nodes: Arr.map(nodes.rows, (r) => r.r),
			edges: Arr.map(edges.rows, (r) => r.r)
		}
		return contents
	})

/** A PostgreSQL error's witness: its SQLSTATE, CONSTRAINT and DETAIL, "" where it sends none. */
export const witnessOf = (e: unknown): Witness => {
	const field = (k: "code" | "constraint" | "detail"): string => {
		const v: unknown = e instanceof Pg.DatabaseError ? e[k] : undefined
		return typeof v === "string" ? v : ""
	}
	return { sqlstate: field("code"), constraint: field("constraint"), detail: field("detail") }
}

/**
 * The per-call oracle: each document of the batch its own call of addGraph, in its own READ COMMITTED transaction, in
 * document order, as the clerk; a call that raises is rolled back, its witness read off the error.
 */
export const perCall = (client: Pg.Client, w: WriteFunction, docs: ReadonlyArray<Doc>) =>
	Effect.forEach(docs, (doc) =>
		Effect.gen(function* () {
			const call = callOf(w, doc)
			yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
			yield* query(client, `SET LOCAL ROLE "r__Load__clerk"`, [])
			yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`, [])
			const ran = yield* Effect.result(
				Effect.tryPromise({
					try: () => client.query({ text: call.text, values: [...call.values] }),
					catch: witnessOf
				})
			)
			yield* query(client, Result.isSuccess(ran) ? "COMMIT" : "ROLLBACK", [])
			const verdict: Verdict = Result.isSuccess(ran)
				? { kind: "Applied" }
				: { kind: "Refused", witness: ran.failure }
			return verdict
		})
	)

/** A stage's column, as the golden states it. */
type StageColumn = Readonly<{ name: string; type: string }>

/** A stage: its table, and its columns in order. */
type Stage = Readonly<{ table: string; columns: ReadonlyArray<StageColumn> }>

/**
 * addGraphLoad's set-based load (addGraph's program in mode load) as the golden states it (lane N-SUMS2's LOAD-STAGE):
 * its apply function (a__), which returns one row per refused document and applies the rest through its own w__, and the stage of each relation parameter, Node's (the one holding `id`) and Edge's.
 */
export type LoadFunction = Readonly<{ name: string; nodes: Stage; edges: Stage }>

/** A column list's top-level items: its definitions and its table constraints. */
const items = (text: string): ReadonlyArray<string> => {
	const out: Array<string> = []
	let depth = 0
	let item = ""
	for (const ch of text) {
		depth += ch === "(" ? 1 : ch === ")" ? -1 : 0
		if (ch === "," && depth === 0) {
			out.push(Str.trim(item))
			item = ""
		} else {
			item += ch
		}
	}
	return [...out, Str.trim(item)]
}

/** The load function root Load's golden creates, by its name. */
const LOAD_FUNCTION = regex('CREATE FUNCTION "__grizzle__Load"\\.(a__[a-z0-9]+)\\(\\)')

/** A stage the golden creates, one line: its table and its column list. */
const STAGE_TABLE = regex(
	'^CREATE (?:UNLOGGED )?TABLE "__grizzle__Load"\\.("?st_[a-z0-9_]+"?) \\((.*)\\)[^)]*;$',
	"gm"
)

/** A column definition's name and type, at the start of a column list's item. */
const COLUMN_DEFINITION = regex('^"?([A-Za-z_][A-Za-z0-9_]*)"? ([a-z0-9_".]+(?:\\[\\])?)')

/** A sum cell's positional column. */
const CELL_COLUMN = regex("^c__\\d+$")

export const loadFunctionOf = (ddl: string): LoadFunction => {
	const name = LOAD_FUNCTION.exec(ddl)?.[1]
	if (name === undefined) {
		throw new Error("load.ddl.sql states no load function")
	}
	const stages = Arr.map(Array.from(Str.matchAll(STAGE_TABLE)(ddl)), (m): Stage => ({
		table: `"__grizzle__Load".${m[1] ?? ""}`,
		columns: Arr.flatMap(items(m[2] ?? ""), (def) => {
			const c = COLUMN_DEFINITION.exec(def)
			return c === null || c[1] === "CONSTRAINT" ? [] : [{ name: c[1], type: c[2] }]
		})
	}))
	const holding = (column: string): Stage => {
		const found = Arr.filter(stages, (s) => Arr.some(s.columns, (c) => c.name === column))
		const stage = found[0]
		if (stage === undefined || found.length !== 1) {
			throw new Error(`load.ddl.sql states no one stage holding ${column}`)
		}
		return stage
	}
	return { name, nodes: holding("id"), edges: holding("src") }
}

/**
 * One staged row's value for a stage's column: its document (a stage numbers its documents from 1, as the client's
 * COPY writes them: R.kit.copy's __document = index + 1), its ordinal, its own columns, and of a cell's positional
 * columns (`cell`, the column's place among them, in the stage's order) its tag, then its one fielded arm's
 * (`invalid`) change and note.
 */
const stagedValue = (
	column: string,
	cell: Option.Option<number>,
	at: Readonly<{ doc: number; o: number }>,
	row: Readonly<Partial<NodeRow & EdgeRow>>
): Json => {
	const arm = row.validity?.arm[0]
	switch (column) {
		case "__o":
			return at.o
		case "__document":
			return at.doc + 1
		case "__settled":
			return false
		case "id":
		case "label":
		case "slug":
		case "code":
		case "src":
		case "dst": {
			const own = row[column]
			if (own !== undefined) {
				return own
			}
			break
		}
	}
	const value = Option.flatMap(cell, (k) =>
		Option.fromUndefinedOr(
			[
				row.validity?.tag,
				arm === undefined ? [] : [arm.change],
				arm === undefined ? [] : [arm.note]
			][k]
		)
	)
	if (Option.isSome(value)) {
		return value.value
	}
	throw new Error(`a stage column the load's proof does not know: ${column}`)
}

/**
 * The rows of every document for one stage, in document order, each with its document and its ordinal, as the jsonb
 * text its INSERT reads (stagingOf).
 */
const stagedJson = (
	stage: Stage,
	docs: ReadonlyArray<Doc>,
	rows: (doc: Doc) => ReadonlyArray<Partial<NodeRow & EdgeRow>>
): string => {
	const written = Arr.filter(stage.columns, (c) => c.name !== "__xact")
	const cells = Arr.filter(written, (c) => CELL_COLUMN.test(c.name))
	let o = 0
	const staged: ReadonlyArray<Json> = Arr.flatMap(docs, (doc, k) =>
		Arr.map(rows(doc), (row) => {
			o += 1
			return Rec.fromEntries(
				Arr.map(
					written,
					(c) =>
						[
							c.name,
							stagedValue(
								c.name,
								Arr.findFirstIndex(cells, (x) => x.name === c.name),
								{ doc: k, o },
								row
							)
						] as const
				)
			)
		})
	)
	return jsonText(staged)
}

/** The INSERT that stages `rows` into `stage`, its columns read off one jsonb array of records. */
const stagingOf = (stage: Stage): string => {
	const written = Arr.filter(stage.columns, (c) => c.name !== "__xact")
	const names = Arr.join(
		Arr.map(written, (c) => `"${c.name}"`),
		", "
	)
	return `INSERT INTO ${stage.table} (${names}) SELECT ${names} FROM jsonb_to_recordset($1::jsonb) AS r(${Arr.join(
		Arr.map(written, (c) => `"${c.name}" ${c.type}`),
		", "
	)})`
}

/** What one load answers: each document's verdict, and the passes it took. */
export type Loaded = Readonly<{ verdicts: ReadonlyArray<Verdict>; passes: number }>

/**
 * The set-based load of a whole batch: every document's rows staged, as the clerk, in one READ COMMITTED transaction,
 * the load function called once in it, its refused documents read off its rows (any other document Applied) and its
 * pass count off grizzle_l.passes, then committed.
 */
export const loaded = (client: Pg.Client, l: LoadFunction, docs: ReadonlyArray<Doc>) =>
	Effect.gen(function* () {
		yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
		yield* query(client, `SET LOCAL ROLE "r__Load__clerk"`, [])
		yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`, [])
		const nodeRows = stagedJson(l.nodes, docs, (d) => d.nodes)
		const edgeRows = stagedJson(l.edges, docs, (d) => d.edges)
		yield* query(client, stagingOf(l.nodes), [nodeRows])
		yield* query(client, stagingOf(l.edges), [edgeRows])
		/** The apply function's refusals, its 7 columns positional: document, pass, SQLSTATE, domainSchema, domainName, constraint, DETAIL. */
		const refused = yield* Effect.promise(() =>
			client.query<[number, number, string, string, string, string, string]>({
				text: `SELECT * FROM "__grizzle__Load".${l.name}()`,
				rowMode: "array"
			})
		)
		const passes = yield* query<{ passes: string }>(
			client,
			`SELECT current_setting('grizzle_l.passes') AS passes`,
			[]
		)
		yield* query(client, "COMMIT", [])
		const byDoc = new Map(Arr.map(refused.rows, (r) => [r[0], r] as const))
		const verdicts = Arr.map(docs, (_, k): Verdict => {
			const r = byDoc.get(k + 1)
			return r === undefined
				? { kind: "Applied" }
				: {
						kind: "Refused",
						witness: { sqlstate: r[2], constraint: r[5], detail: r[6] }
					}
		})
		const out: Loaded = { verdicts, passes: Number(passes.rows[0]?.passes) }
		return out
	})

/**
 * The CPU a worker may spend building the template: root Load's installation, from its golden DDL.
 *
 * @limitKind provisional
 * @owner the set-based load's PostgreSQL tests (test/pg/load)
 * @unit milliseconds of CPU
 * @scope one template build of root Load's installation on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

export const installed = Template.database({
	declaredIn: import.meta,
	name: "load-graph",
	content: "compiler/test/lower/golden/load/load.ddl.sql, root Load's installation, empty",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const ddl = yield* Effect.orDie(fs.readFileString(goldenDdl))
				const client = yield* superuser(target.member, target.name)
				yield* Effect.promise(() => client.query(installable(ddl)))
			})
		)
})

/** Every shape at least once: a batch aimed at one holds it among filler; any other holds a drawn few. */
export const batches = Gen.aimed<Drawn, Shape>(
	(s) => batchOf(Arr.filter(shapes, () => s.choose(0, 3) === 0))(s),
	{
		keyClash: batchOf(["keyClash"]),
		inclusionMiss: batchOf(["inclusionMiss"]),
		badCell: batchOf(["badCell"]),
		mixedDomain: batchOf(["mixedDomain"]),
		forwardReference: batchOf(["forwardReference"]),
		winnerRefused: batchOf(["winnerRefused"]),
		equalReplay: batchOf(["equalReplay"]),
		crossKey: batchOf(["crossKey"]),
		refusedChain: batchOf(["refusedChain"]),
		validChain: batchOf(["validChain"]),
		uniqueStored: batchOf(["uniqueStored"]),
		uniqueEarlier: batchOf(["uniqueEarlier"]),
		uniqueWinnerRefused: batchOf(["uniqueWinnerRefused"]),
		uniqueWithinDocument: batchOf(["uniqueWithinDocument"]),
		uniqueReplay: batchOf(["uniqueReplay"]),
		uniqueTwoKeys: batchOf(["uniqueTwoKeys"]),
		keyAndUnique: batchOf(["keyAndUnique"])
	}
)

const good = (change: number): Cell => invalid(change, "")

/** A chain of `depth` inclusion edges: document 0 writes c0, document i writes ci and the edge (c(i-1), ci). */
const chain = (depth: number, first: Cell): ReadonlyArray<Doc> => [
	{ nodes: [{ ...keyed("c0"), label: "l", validity: first }], edges: [] },
	...Array.from({ length: depth }, (_, i) => ({
		nodes: [{ ...keyed(`c${String(i + 1)}`), label: "l", validity: valid }],
		edges: [{ src: `c${String(i)}`, dst: `c${String(i + 1)}` }]
	}))
]

/**
 * `docs` with `pad` independent documents laid between them (each a Node of its own and an edge to itself), so a load's
 * staged rows grow while its dependence chain stays: its passes must not grow with them.
 */
const padded = (docs: ReadonlyArray<Doc>, pad: number): ReadonlyArray<Doc> => {
	const own = (i: number): Doc => ({
		nodes: [{ ...keyed(`p${String(i)}`), label: "l", validity: good(i % 100) }],
		edges: [{ src: `p${String(i)}`, dst: `p${String(i)}` }]
	})
	const all = Array.from({ length: pad }, (_, i) => own(i))
	return Arr.flatMap(docs, (d, k) => [d, ...Arr.filter(all, (_, j) => j % docs.length === k)])
}

/** A pass-count case: its name, its batch, and the passes its load takes. */
export type PassCase = Readonly<{ name: string; batch: Batch; passes: number }>

/** The pass-count cases LOAD-LAWS.md's PASS COUNTS rules, each a named batch and the passes its load takes. */
export const passCases: Arr.NonEmptyReadonlyArray<PassCase> = [
	{
		name: "independent documents",
		batch: {
			seed: none,
			docs: Arr.makeBy(3, (i) => ({
				nodes: [{ ...keyed(`i${String(i)}`), label: "l", validity: valid }],
				edges: []
			}))
		},
		passes: 1
	},
	...Arr.flatMap([2, 3, 4], (k) => [
		{
			name: `${String(k)} same-key clashes`,
			batch: {
				seed: none,
				docs: Array.from({ length: k }, (_, i) => ({
					nodes: [{ ...keyed("k"), label: "l", validity: good(i) }],
					edges: []
				}))
			},
			passes: 1
		}
	]),
	...Arr.flatMap([1, 2, 3, 4], (d) => [
		{
			name: `a valid chain of depth ${String(d)}`,
			batch: { seed: none, docs: chain(d, valid) },
			passes: d + 1
		},
		{
			name: `a chain of depth ${String(d)} whose document 0 the domain prepass refuses`,
			batch: { seed: none, docs: chain(d, good(100)) },
			/**
			 * The domain prepass refuses the head before the loop: dependent i decides in pass i (its parent left the stage
			 * the pass before), so d passes (the lead's ruling: the count is where the first refusal falls).
			 */
			passes: d
		},
		{
			name: `a chain of depth ${String(d)} whose document 0 a loop law refuses`,
			batch: {
				seed: none,
				docs: [
					{
						nodes: [{ ...keyed("c0"), label: "l", validity: valid }],
						edges: [{ src: "c0", dst: "zz" }]
					},
					...Arr.drop(chain(d, valid), 1)
				]
			},
			/** A loop law refuses the head (its own edge misses a Node) in pass 1, dependent i in pass i + 1. */
			passes: d + 1
		}
	]),
	...Arr.flatMap([2, 4], (d) =>
		Arr.map([10, 100], (pad) => ({
			name: `a valid chain of depth ${String(d)} among ${String(pad)} independent documents`,
			batch: { seed: none, docs: padded(chain(d, valid), pad) },
			passes: d + 1
		}))
	),
	...Arr.map([10, 100], (pad) => ({
		name: `3 same-key clashes among ${String(pad)} independent documents`,
		batch: {
			seed: none,
			docs: padded(
				Arr.makeBy(3, (i) => ({
					nodes: [{ ...keyed("k"), label: "l", validity: good(i) }],
					edges: []
				})),
				pad
			)
		},
		passes: 1
	})),
	{
		name: "a cross-key clash Z < A < B",
		batch: {
			seed: none,
			docs: [
				{ nodes: [{ ...keyed("K2"), label: "l", validity: good(1) }], edges: [] },
				{
					nodes: [
						{ ...keyed("K1"), label: "l", validity: good(1) },
						{ ...keyed("K2"), label: "l", validity: good(2) }
					],
					edges: []
				},
				{ nodes: [{ ...keyed("K1"), label: "l", validity: good(2) }], edges: [] }
			]
		},
		passes: 2
	}
]
