import * as Gen from "@bjornpagen/testing/gen"
/**
 * The set-based load's proof (lane LOAD-PROOF), its batches and its oracle: root Load (compiler/lower/test/fixtures/
 * load.desc, its golden compiler/lower/test/golden/load/), whose one update program addGraph writes Node (keyed by id,
 * holding a sum cell Validity: `valid`, no field, or `invalid` {change: natural, note: text}, change < 100) and Edge
 * (keyed by src and dst, each included in Node's id: edgeSrc, edgeDst).
 *
 * A batch is the rows a database holds before it (its seed, rank 0) and its documents in document order, each one
 * call's input. Its outcome is each document's Applied or Refused (the per-call write's SQLSTATE, CONSTRAINT and DETAIL)
 * and the relations' final contents. The per-call oracle applies the documents one by one, each its own call in its
 * own transaction, in document order (perCall); the sequential model states what that application answers (sequential).
 */
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { Array as Arr, Effect, Order, Result, String as Str } from "effect"
import * as Pg from "pg"

/** A Validity cell as it is written: its tag (0 `invalid`, 1 `valid`, ValidityTag's codes) and its arm's array. */
export type Cell = Readonly<{
	tag: 0 | 1
	arm: ReadonlyArray<Readonly<{ change: number; note: string }>>
}>

export type NodeRow = Readonly<{ id: string; validity: Cell }>
export type EdgeRow = Readonly<{ src: string; dst: string }>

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

/** PostgreSQL's array_out of a text[]: an element holding a separator, a quote, a backslash or a space is quoted. */
const arrayText = (items: ReadonlyArray<string>): string =>
	`{${Arr.join(
		Arr.map(items, (s) =>
			/[{},"\\\s]/.test(s) || s === "" ? `"${Str.replace(/[\\"]/g, "\\$&")(s)}"` : s
		),
		","
	)}}`

/** A ROW(...)::text of texts: a field holding a separator, a quote, a backslash or a space is quoted. */
const rowText = (fields: ReadonlyArray<string>): string =>
	`(${Arr.join(
		Arr.map(fields, (s) =>
			/[(),"\\\s]/.test(s) || s === "" ? `"${Str.replace(/[\\"]/g, "$&$&")(s)}"` : s
		),
		","
	)})`

/** The DETAIL a per-call check raises: its violating keys, each ROW(key)::text, distinct and sorted (C.UTF-8). */
const keysDetail = (keys: ReadonlyArray<ReadonlyArray<string>>): string =>
	arrayText(Arr.sort(Arr.dedupe(Arr.map(keys, rowText)), Order.String))

/**
 * The per-call write's laws (golden/load/load.ddl.sql's w__ function), each its SQLSTATE and CONSTRAINT: a document's
 * cells are checked as its call binds them (Validity's domain), before the body runs; the body inserts Node's rows (a
 * conflict does nothing), then Edge's, whose native foreign keys refuse an edge whose endpoint Node does not hold
 * (edgeDst, edgeSrc), then compares Node's stored rows with the document's (Node__pkey).
 */
const laws = {
	cell: { sqlstate: "23514", constraint: "arms__check" },
	edgeDst: { sqlstate: "23503", constraint: "edgeDst" },
	edgeSrc: { sqlstate: "23503", constraint: "edgeSrc" },
	nodeKey: { sqlstate: "23505", constraint: "Node__pkey" }
} as const

const byEdgeKey = Order.combine(
	Order.mapInput(Order.String, (e: EdgeRow) => e.src),
	Order.mapInput(Order.String, (e: EdgeRow) => e.dst)
)

/**
 * The per-call write's answer to one batch, stated: each document in order, applied to the state the documents before
 * it left. A document is refused by the first law it violates: a cell outside its arm; then, of its new edges in
 * Edge's key order, the first whose endpoint no stored or own Node holds, checked by its row's foreign keys in their
 * order (edgeDst, then edgeSrc), its DETAIL every edge of the document missing that endpoint, ROW(dst, src); then a
 * key whose stored row (the seed's or an applied document's) or another of its own rows holds a differing cell, its
 * DETAIL every such key. Otherwise its rows are stored, a replayed equal row once.
 */
export const sequential = (batch: Batch): Outcome => {
	const nodes = new Map<string, string>()
	const edges = new Set<string>()
	for (const n of batch.seed.nodes) nodes.set(n.id, cellText(n.validity))
	for (const e of batch.seed.edges) edges.add(edgeText(e))
	const verdicts = Arr.map(batch.docs, (doc): Verdict => {
		if (!Arr.every(doc.nodes, (n) => cellHolds(n.validity))) {
			return { kind: "Refused", witness: { ...laws.cell, detail: "" } }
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
					(n) => cellText(n.validity)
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
		for (const n of doc.nodes) nodes.set(n.id, cellText(n.validity))
		for (const e of doc.edges) edges.add(edgeText(e))
		return { kind: "Applied" }
	})
	return {
		verdicts,
		contents: {
			nodes: Arr.sort(
				Arr.map(Array.from(nodes), ([id, cell]) => `${id}|${cell}`),
				Order.String
			),
			edges: Arr.sort(Array.from(edges), Order.String)
		}
	}
}

/**
 * The situations a batch's shapes reach, each a pattern of cross-document dependence the set-based load decides apart
 * from the per-call write (lanes/LOAD-LAWS.md's rulings): a key clash against the seed; an inclusion miss; a bad sum
 * cell; a forward reference (a parent only a later document writes); a clash whose first writer is refused by another
 * law, so the next writer wins; an equal replay (two documents, one row, both applied); a cross-key clash (Z < A < B:
 * A loses K2 to Z, so B wins K1); a chain of inclusions whose first document is refused (each later one refused in
 * turn); and a chain whose every document applies.
 */
export const shapes = [
	"keyClash",
	"inclusionMiss",
	"badCell",
	"forwardReference",
	"winnerRefused",
	"equalReplay",
	"crossKey",
	"refusedChain",
	"validChain"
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

const fillerDoc: Gen.Gen<Doc> = (s) => ({
	nodes: Gen.array<NodeRow>((t) => ({ id: poolId(t), validity: anyCell(t) }), { min: 0, max: 3 })(
		s
	),
	edges: Gen.array<EdgeRow>((t) => ({ src: poolId(t), dst: poolId(t) }), { min: 0, max: 2 })(s)
})

/** A valid seed of the filler's ids: distinct nodes of good cells, and edges between them. */
const fillerSeed: Gen.Gen<Doc> = (s) => {
	const ids = Gen.subset(pool, { min: 0, max: 4 })(s)
	const nodes = Arr.map(ids, (id) => ({ id, validity: goodCell(s) }))
	const edges =
		ids.length === 0
			? []
			: Arr.dedupeWith(
					Gen.array<EdgeRow>(
						(t) => ({
							src: Gen.element(ids as Arr.NonEmptyReadonlyArray<string>)(t),
							dst: Gen.element(ids as Arr.NonEmptyReadonlyArray<string>)(t)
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
					seed: { nodes: [{ id: id("k"), validity: c }], edges: [] },
					docs: [{ nodes: [{ id: id("k"), validity: otherCell(c)(s) }], edges: [] }],
					expect: ["Refused"]
				}
			}
			case "inclusionMiss":
				return {
					shape,
					seed: none,
					docs: [
						{
							nodes: [{ id: id("p"), validity: goodCell(s) }],
							edges: Gen.boolean(s)
								? [{ src: id("p"), dst: id("q") }]
								: [{ src: id("q"), dst: id("p") }]
						}
					],
					expect: ["Refused"]
				}
			case "badCell":
				return {
					shape,
					seed: none,
					docs: [{ nodes: [{ id: id("k"), validity: badCell(s) }], edges: [] }],
					expect: ["Refused"]
				}
			case "forwardReference":
				return {
					shape,
					seed: none,
					docs: [
						{
							nodes: [{ id: id("c"), validity: goodCell(s) }],
							edges: [{ src: id("p"), dst: id("c") }]
						},
						{ nodes: [{ id: id("p"), validity: goodCell(s) }], edges: [] }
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
							? { nodes: [{ id: id("k"), validity: c }], edges: [{ src: id("k"), dst: id("q") }] }
							: {
									nodes: [
										{ id: id("k"), validity: c },
										{ id: id("m"), validity: badCell(s) }
									],
									edges: []
								},
						{ nodes: [{ id: id("k"), validity: otherCell(c)(s) }], edges: [] }
					],
					expect: ["Refused", "Applied"]
				}
			}
			case "equalReplay": {
				const c = goodCell(s)
				return {
					shape,
					seed: Gen.boolean(s) ? { nodes: [{ id: id("k"), validity: c }], edges: [] } : none,
					docs: [
						{ nodes: [{ id: id("k"), validity: c }], edges: [] },
						{ nodes: [{ id: id("k"), validity: c }], edges: [{ src: id("k"), dst: id("k") }] }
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
						{ nodes: [{ id: id("2"), validity: z }], edges: [] },
						{
							nodes: [
								{ id: id("1"), validity: a },
								{ id: id("2"), validity: otherCell(z)(s) }
							],
							edges: []
						},
						{ nodes: [{ id: id("1"), validity: otherCell(a)(s) }], edges: [] }
					],
					expect: ["Applied", "Refused", "Applied"]
				}
			}
			case "refusedChain":
			case "validChain": {
				const depth = Gen.int(1, 4)(s)
				const first: Doc = {
					nodes: [{ id: id("0"), validity: shape === "refusedChain" ? badCell(s) : goodCell(s) }],
					edges: []
				}
				const links = Arr.makeBy(depth, (i): Doc => ({
					nodes: [{ id: id(String(i + 1)), validity: goodCell(s) }],
					edges: [{ src: id(String(i)), dst: id(String(i + 1)) }]
				}))
				return {
					shape,
					seed: none,
					docs: [first, ...links],
					expect: Arr.makeBy(depth + 1, () => (shape === "refusedChain" ? "Refused" : "Applied"))
				}
			}
		}
	}

/**
 * A batch: a valid seed and filler documents over the shared ids, and `aim`'s shapes (each over ids of its own) laid
 * among them at drawn positions, each shape's documents in their own order.
 */
export const batchOf =
	(aim: ReadonlyArray<Shape>): Gen.Gen<Drawn> =>
	(s) => {
		const seed = fillerSeed(s)
		const filler = Gen.array(fillerDoc, { min: 0, max: 6 })(s)
		const placed = Arr.map(aim, (shape, i) => shapeOf(shape, `s${String(i)}${shape}`)(s))
		// Each document beside the shape it came from (its index in `placed`), or none for a filler document.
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
				Arr.makeBy(docs.length, (k) => k),
				(k) => docs[k]?.[1] === i
			)
		)
		return {
			batch: {
				seed: {
					nodes: [...seed.nodes, ...Arr.flatMap(placed, (p) => p.seed.nodes)],
					edges: [...seed.edges, ...Arr.flatMap(placed, (p) => p.seed.edges)]
				},
				docs: Arr.map(docs, ([d]) => d)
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
	"../../../compiler/lower/test/golden/load/load.ddl.sql",
	import.meta.url
).pathname

/** The DDL a template runs: each role made only where the cluster holds none yet (roles are the cluster's). */
export const installable = (ddl: string): string =>
	Arr.join(
		Arr.map(Str.split(ddl, "\n"), (line) => {
			const role = /^CREATE ROLE "([^"]+)"/.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/** addGraph's columns, each the argument it is bound to. */
const columns = ["dst", "src", "id", "validity"] as const
type Column = (typeof columns)[number]

/**
 * addGraph's write function as the golden states it: its name, each argument's column (read off the unnest each
 * relation parameter is read through) and the Validity arm's composite type.
 */
export type WriteFunction = Readonly<{ name: string; args: ReadonlyArray<Column>; arm: string }>

export const writeFunctionOf = (ddl: string): WriteFunction => {
	const fn = /CREATE FUNCTION "__grizzle__Load"\.(w__[a-z0-9]+)\(([^)]*)\)/.exec(ddl)
	if (fn === null) throw new Error("load.ddl.sql states no write function")
	const arity = Str.split(fn[2] ?? "", ",").length
	const bound = new Map<number, Column>()
	for (const m of Str.matchAll(/unnest\(([^)]*)\) AS g__\d+\(([^)]*)\)/g)(ddl)) {
		const args = Arr.map(Str.split(m[1] ?? "", ","), (a) => Number(/\$(\d+)/.exec(a)?.[1]))
		const names = Arr.map(Str.split(m[2] ?? "", ","), (n) => Str.replaceAll('"', "")(Str.trim(n)))
		for (const [k, a] of args.entries()) {
			const name = names[k]
			for (const column of Arr.filter(columns, (c) => c === name)) bound.set(a, column)
		}
	}
	const args = Arr.makeBy(arity, (k) => {
		const column = bound.get(k + 1)
		if (column === undefined) throw new Error(`load.ddl.sql binds no column to $${String(k + 1)}`)
		return column
	})
	const cell = /CREATE DOMAIN "Load"\."Validity" AS ([^ ]+) /.exec(ddl)?.[1]
	const arm =
		cell === undefined
			? undefined
			: new RegExp(
					`CREATE TYPE ${Str.replace(/[.$]/g, "\\$&")(cell)} AS \\(c__0 [^,]+, c__1 ([^ ]+)\\[\\]\\);`
				).exec(ddl)?.[1]
	if (arm === undefined) throw new Error("load.ddl.sql states no Validity arm type")
	return { name: fn[1] ?? "", args, arm }
}

/** Cells as four arrays (tags, whether a field record is held, its change, its note), each one per cell. */
const cellArrays = (cells: ReadonlyArray<Cell>): ReadonlyArray<ReadonlyArray<unknown>> => [
	Arr.map(cells, (c) => c.tag),
	Arr.map(cells, (c) => c.arm.length > 0),
	Arr.map(cells, (c) => c.arm[0]?.change ?? 0),
	Arr.map(cells, (c) => c.arm[0]?.note ?? "")
]

/** The Validity cells $from..$from+3 state (cellArrays), in their order, as one array of the domain. */
const cellsSql = (w: WriteFunction, from: number): string =>
	`(SELECT coalesce(array_agg(ROW(u.t::"Load"."ValidityTag", CASE WHEN u.k THEN ARRAY[ROW(u.c, u.n)::${w.arm}] ELSE '{}'::${w.arm}[] END)::"Load"."Validity" ORDER BY u.o), '{}') FROM unnest($${String(from)}::int2[], $${String(from + 1)}::bool[], $${String(from + 2)}::int8[], $${String(from + 3)}::text[]) WITH ORDINALITY AS u(t, k, c, n, o))`

/** One call of addGraph over `doc`, as the caller binds it: the statement and its values. */
const callOf = (
	w: WriteFunction,
	doc: Doc
): Readonly<{ text: string; values: ReadonlyArray<unknown> }> => {
	const plain: Record<Exclude<Column, "validity">, ReadonlyArray<string>> = {
		dst: Arr.map(doc.edges, (e) => e.dst),
		src: Arr.map(doc.edges, (e) => e.src),
		id: Arr.map(doc.nodes, (n) => n.id)
	}
	const values: Array<unknown> = []
	const args = Arr.map(w.args, (column) => {
		if (column === "validity") {
			const at = values.length + 1
			values.push(...cellArrays(Arr.map(doc.nodes, (n) => n.validity)))
			return cellsSql(w, at)
		}
		values.push(plain[column])
		return `$${String(values.length)}::text[]`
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
const query = <R extends Pg.QueryResultRow>(
	client: Pg.Client,
	text: string,
	values: ReadonlyArray<unknown> = []
) => Effect.promise(() => client.query<R>({ text, values: [...values] }))

/** The seed's rows, stored as the owner: Node's, then Edge's. */
export const seeded = (client: Pg.Client, w: WriteFunction, seed: Doc) =>
	Effect.gen(function* () {
		yield* query(
			client,
			`INSERT INTO "Load"."Node" (id, validity) SELECT i.id, v.v FROM unnest($1::text[]) WITH ORDINALITY AS i(id, o) JOIN (SELECT u.o, ROW(u.t::"Load"."ValidityTag", CASE WHEN u.k THEN ARRAY[ROW(u.c, u.n)::${w.arm}] ELSE '{}'::${w.arm}[] END)::"Load"."Validity" AS v FROM unnest($2::int2[], $3::bool[], $4::int8[], $5::text[]) WITH ORDINALITY AS u(t, k, c, n, o)) AS v USING (o)`,
			[Arr.map(seed.nodes, (n) => n.id), ...cellArrays(Arr.map(seed.nodes, (n) => n.validity))]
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
			`SELECT r FROM (SELECT id || '|' || concat_ws(':', (validity).c__0, (((validity).c__1)[1]).c__0, (((validity).c__1)[1]).c__1) AS r FROM "Load"."Node") AS t ORDER BY r COLLATE "C"`
		)
		const edges = yield* query<{ r: string }>(
			client,
			`SELECT r FROM (SELECT src || '|' || dst AS r FROM "Load"."Edge") AS t ORDER BY r COLLATE "C"`
		)
		const contents: Contents = {
			nodes: Arr.map(nodes.rows, (r) => r.r),
			edges: Arr.map(edges.rows, (r) => r.r)
		}
		return contents
	})

/** A PostgreSQL error's witness: its SQLSTATE, CONSTRAINT and DETAIL, "" where it sends none. */
const witnessOf = (e: unknown): Witness => {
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
			yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED")
			yield* query(client, `SET LOCAL ROLE "r__Load__clerk"`)
			yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`)
			const ran = yield* Effect.result(
				Effect.tryPromise({
					try: () => client.query({ text: call.text, values: [...call.values] }),
					catch: witnessOf
				})
			)
			yield* query(client, Result.isSuccess(ran) ? "COMMIT" : "ROLLBACK")
			const verdict: Verdict = Result.isSuccess(ran)
				? { kind: "Applied" }
				: { kind: "Refused", witness: ran.failure }
			return verdict
		})
	)
