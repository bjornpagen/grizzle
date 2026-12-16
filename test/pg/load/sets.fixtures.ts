/**
 * The set-based load's proof over commit-time laws (lane LOAD-PROOF, LOAD-LAWS's probes at 4da2c180): root Sets
 * (compiler/test/lower/fixtures/load-sets.desc, golden compiler/test/lower/golden/load-sets/), whose update program
 * addSets writes five relations in one call:
 * - Part (id; kind, name), with a partial key yName (name, where kind = 'y'), a UNIQUE index Part__yName__key;
 * - Tag (part, name), included in Part's id where kind = 'x' (tagOfX, a set-wise inclusion onto a selected side);
 * - Badge (part), included in XName's id (badgeOfXName, a derived parent: XName is Part's x rows, id and name);
 * - XName's declared key, name (XName__pkey, a derived key over a selection);
 * - Person (id) and Card (person; number), each included in the other (personCarded, cardPerson: a mutual cycle).
 *
 * A batch is a seed (rank 0) and documents in document order; the per-call oracle applies each document as its own call
 * in its own transaction (load.fixtures.ts's, over addSets), and `sequential` states what that application answers.
 */
import * as Gen from "@bjornpagen/testing/gen"
import { Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Order, Result, String as Str } from "effect"
import type * as Pg from "pg"
import { addSets } from "#lower-golden/load-sets/sets.schema.g.ts"
import { primaryKeyName } from "#scripts/codemod/physical-names.ts"
import {
	installable,
	keysDetail,
	query,
	superuser,
	type Verdict,
	witnessOf
} from "#test/pg/load/load.fixtures.ts"

export type PartRow = Readonly<{ id: string; kind: "x" | "y"; name: string }>
export type TagRow = Readonly<{ part: string; name: string }>
export type BadgeRow = Readonly<{ part: string }>
export type PersonRow = Readonly<{ id: string }>
export type CardRow = Readonly<{ person: string; number: string }>

/** One call's input: addSets' five relation parameters. */
export type SetsDoc = Readonly<{
	parts: ReadonlyArray<PartRow>
	tags: ReadonlyArray<TagRow>
	badges: ReadonlyArray<BadgeRow>
	persons: ReadonlyArray<PersonRow>
	cards: ReadonlyArray<CardRow>
}>

export type SetsBatch = Readonly<{ seed: SetsDoc; docs: ReadonlyArray<SetsDoc> }>

export type SetsContents = Readonly<{
	parts: ReadonlyArray<string>
	tags: ReadonlyArray<string>
	badges: ReadonlyArray<string>
	persons: ReadonlyArray<string>
	cards: ReadonlyArray<string>
}>

export type SetsOutcome = Readonly<{ verdicts: ReadonlyArray<Verdict>; contents: SetsContents }>

const nothing: SetsDoc = { parts: [], tags: [], badges: [], persons: [], cards: [] }

const refused = (sqlstate: string, constraint: string, detail: string): Verdict => ({
	kind: "Refused",
	witness: { sqlstate, constraint, detail }
})

/** The keys of `rows` whose payload differs from the stored row's or from another of the rows', each once. */
const clashing = <R>(
	rows: ReadonlyArray<R>,
	key: (r: R) => string,
	payload: (r: R) => string,
	stored: ReadonlyMap<string, string>
): ReadonlyArray<string> =>
	Arr.filter(Arr.dedupe(Arr.map(rows, key)), (k) => {
		const held = stored.get(k)
		const payloads = Arr.dedupe([
			...(held === undefined ? [] : [held]),
			...Arr.map(
				Arr.filter(rows, (r) => key(r) === k),
				payload
			)
		])
		return payloads.length > 1
	})

/**
 * addSets' per-call answer to one batch, stated in its function body's order (golden/load-sets/sets.ddl.sql's w__):
 * Part's insert in id order, a row whose id is held skipped, any other refused by Part__yName__key (23505, no DETAIL)
 * where a held or earlier-inserted y row has its name; Card's and Person's inserts (the mutual cycle is enforced at
 * commit, so one call founds a new pair); Part's and Card's key payload checks (23505); then the commit-time probes:
 * cardPerson (a card whose person no Person holds after the call), personCarded (a person no Card holds after the
 * call), badgeOfXName (a badge whose part no x Part holds), tagOfX (a tag whose part no x Part holds), XName__pkey (an x part whose name another x part holds under another id), each 23514 with
 * DETAIL its document's violating rows.
 */
export const setsSequential = (batch: SetsBatch): SetsOutcome => {
	const parts = new Map<string, PartRow>()
	const tags = new Set<string>()
	const badges = new Set<string>()
	const persons = new Set<string>()
	const cards = new Map<string, string>()
	const apply = (d: SetsDoc) => {
		for (const p of d.parts) {
			if (!parts.has(p.id)) {
				parts.set(p.id, p)
			}
		}
		for (const t of d.tags) {
			tags.add(`${t.part}|${t.name}`)
		}
		for (const b of d.badges) {
			badges.add(b.part)
		}
		for (const c of d.cards) {
			if (!cards.has(c.person)) {
				cards.set(c.person, c.number)
			}
		}
		for (const p of d.persons) {
			persons.add(p.id)
		}
	}
	apply(batch.seed)
	const verdicts = Arr.map(batch.docs, (doc): Verdict => {
		const live = new Map(parts)
		for (const p of Arr.sort(
			doc.parts,
			Order.mapInput(Order.String, (x: PartRow) => x.id)
		)) {
			if (
				live.has(p.id) ||
				(p.kind === "y" &&
					Arr.some(Array.from(live.values()), (q) => q.kind === "y" && q.name === p.name))
			) {
				continue
			}
			live.set(p.id, p)
		}
		const yClash = Arr.filter(
			doc.parts,
			(p) =>
				p.kind === "y" &&
				Arr.some(
					Array.from(live.values()),
					(q) => q.kind === "y" && q.name === p.name && q.id !== p.id
				)
		)
		if (yClash.length > 0) {
			return refused("23505", "Part__yName__key", keysDetail(Arr.map(yClash, (p) => [p.id])))
		}
		const cardClash = clashing(
			doc.cards,
			(c) => c.person,
			(c) => c.number,
			cards
		)
		if (cardClash.length > 0) {
			return refused("23505", primaryKeyName("Card"), keysDetail(Arr.map(cardClash, (k) => [k])))
		}
		const partClash = clashing(
			doc.parts,
			(p) => p.id,
			(p) => `${p.kind}|${p.name}`,
			new Map(Arr.map(Array.from(parts.values()), (p) => [p.id, `${p.kind}|${p.name}`] as const))
		)
		if (partClash.length > 0) {
			return refused("23505", primaryKeyName("Part"), keysDetail(Arr.map(partClash, (k) => [k])))
		}
		const personed = (id: string) => persons.has(id) || Arr.some(doc.persons, (p) => p.id === id)
		const cardMiss = Arr.filter(doc.cards, (c) => !personed(c.person))
		if (cardMiss.length > 0) {
			return refused("23514", "cardPerson", keysDetail(Arr.map(cardMiss, (c) => [c.person])))
		}
		const carded = (id: string) => cards.has(id) || Arr.some(doc.cards, (c) => c.person === id)
		const personMiss = Arr.filter(doc.persons, (p) => !carded(p.id))
		if (personMiss.length > 0) {
			return refused("23514", "personCarded", keysDetail(Arr.map(personMiss, (p) => [p.id])))
		}
		const xs = Arr.filter(Array.from(live.values()), (p) => p.kind === "x")
		const isX = (id: string) => Arr.some(xs, (p) => p.id === id)
		const badgeMiss = Arr.filter(doc.badges, (b) => !isX(b.part))
		if (badgeMiss.length > 0) {
			return refused("23514", "badgeOfXName", keysDetail(Arr.map(badgeMiss, (b) => [b.part])))
		}
		const tagMiss = Arr.filter(doc.tags, (t) => !isX(t.part))
		if (tagMiss.length > 0) {
			return refused("23514", "tagOfX", keysDetail(Arr.map(tagMiss, (t) => [t.name, t.part])))
		}
		const named = Arr.filter(
			doc.parts,
			(p) => p.kind === "x" && Arr.some(xs, (q) => q.name === p.name && q.id !== p.id)
		)
		if (named.length > 0) {
			return refused("23514", primaryKeyName("XName"), keysDetail(Arr.map(named, (p) => [p.name])))
		}
		apply(doc)
		return { kind: "Applied" }
	})
	const sorted = (xs: Iterable<string>) => Arr.sort(Array.from(xs), Order.String)
	return {
		verdicts,
		contents: {
			parts: sorted(Arr.map(Array.from(parts.values()), (p) => `${p.id}|${p.kind}|${p.name}`)),
			tags: sorted(tags),
			badges: sorted(badges),
			persons: sorted(persons),
			cards: sorted(Arr.map(Array.from(cards), ([p, n]) => `${p}|${n}`))
		}
	}
}

/** The relations' contents as setsSequential states them, in C.UTF-8 order. */
export const setsContentsOf = (client: Pg.Client) =>
	Effect.gen(function* () {
		const read = (text: string) =>
			Effect.map(
				query<{ r: string }>(client, `SELECT r FROM (${text}) AS t ORDER BY r COLLATE "C"`, []),
				(q) => Arr.map(q.rows, (x) => x.r)
			)
		const parts = yield* read(`SELECT id || '|' || kind || '|' || name AS r FROM "Sets"."Part"`)
		const tags = yield* read(`SELECT part || '|' || name AS r FROM "Sets"."Tag"`)
		const badges = yield* read(`SELECT part AS r FROM "Sets"."Badge"`)
		const persons = yield* read(`SELECT id AS r FROM "Sets"."Person"`)
		const cards = yield* read(`SELECT person || '|' || number AS r FROM "Sets"."Card"`)
		const contents: SetsContents = { parts, tags, badges, persons, cards }
		return contents
	})

/** One ROW-ABI composite-array parameter of addSets: its relation, columns in attribute order, and row element type. */
type SetsRowParam = Readonly<{
	relation: string
	columns: ReadonlyArray<string>
	elemType: string
}>

/** addSets' write function: its name, and each ROW-ABI composite-array parameter (read off its insert's unnest). */
export type SetsWrite = Readonly<{ name: string; args: ReadonlyArray<SetsRowParam> }>

/** The write function a call statement calls. */
const SETS_CALLED = regex("\\.(w__[a-z0-9]+)\\(")

/** An insert of the write function: its relation, the ROW-ABI placeholder it reads through and the columns it names. */
const SETS_INSERT = regex(
	'INSERT INTO "Sets"\\."(\\w+)" AS g__1 \\([^)]*\\) SELECT .*? FROM unnest\\(\\$(\\d+)\\) AS g__0\\(([^)]*)\\)',
	"g"
)

/**
 * addSets' write function, as its binding calls it: the function its clerk's call statement names and that statement's
 * ROW-ABI composite-array parameter list (its OUT parameters are no argument).
 */
export const setsWriteOf = (ddl: string): SetsWrite => {
	const statement = addSets.calls.clerk.statement
	const name = SETS_CALLED.exec(statement.text)?.[1]
	if (name === undefined) {
		throw new Error("addSets' call statement calls no write function")
	}
	const bound = new Map<number, Readonly<{ relation: string; columns: ReadonlyArray<string> }>>()
	for (const m of Str.matchAll(SETS_INSERT)(ddl)) {
		const idx = Number(m[2])
		const names = Arr.map(Str.split(m[3] ?? "", ","), (n) => Str.replaceAll('"', "")(Str.trim(n)))
		bound.set(idx, { relation: m[1] ?? "", columns: names })
	}
	const args = Arr.map(statement.params, (type, k): SetsRowParam => {
		const b = bound.get(k + 1)
		if (b === undefined) {
			throw new Error(`sets.ddl.sql binds no row columns to $${String(k + 1)}`)
		}
		return { relation: b.relation, columns: b.columns, elemType: Str.slice(0, -2)(type) }
	})
	return { name, args }
}

/** A document's rows of `relation`, as records of its columns' texts. */
const rowsOf = (
	doc: SetsDoc,
	relation: string
): ReadonlyArray<Readonly<Record<string, string>>> => {
	switch (relation) {
		case "Part":
			return doc.parts
		case "Tag":
			return doc.tags
		case "Badge":
			return doc.badges
		case "Person":
			return doc.persons
		case "Card":
			return doc.cards
	}
	throw new Error(`addSets writes no relation ${relation}`)
}

/**
 * The seed's rows, stored as the owner in one transaction. Root Sets holds no foreign key and no trigger on its
 * relations: its inclusions (the cycle's among them) are judged by the write's commit-time probes alone, so a seed
 * stored by hand, which holds the cycle's both sides, meets none.
 */
export const setsSeeded = (client: Pg.Client, seed: SetsDoc) =>
	Effect.gen(function* () {
		yield* query(client, "BEGIN", [])
		for (const [relation, columns] of [
			["Part", ["id", "kind", "name"]],
			["Tag", ["part", "name"]],
			["Badge", ["part"]],
			["Person", ["id"]],
			["Card", ["person", "number"]]
		] as const) {
			const rows = rowsOf(seed, relation)
			yield* query(
				client,
				`INSERT INTO "Sets"."${relation}" (${Arr.join(columns, ", ")}) SELECT * FROM unnest(${Arr.join(
					Arr.map(columns, (_, k) => `$${String(k + 1)}::text[]`),
					", "
				)})`,
				Arr.map(columns, (c) => Arr.map(rows, (r) => r[c] ?? ""))
			)
		}
		yield* query(client, "COMMIT", [])
	})

/** The per-call oracle over addSets: each document its own ROW-ABI call in its own transaction, as the clerk. */
export const setsPerCall = (client: Pg.Client, w: SetsWrite, docs: ReadonlyArray<SetsDoc>) =>
	Effect.forEach(docs, (doc) =>
		Effect.gen(function* () {
			const values: Array<ReadonlyArray<string>> = []
			const argSql = Arr.map(w.args, (param) => {
				const rows = rowsOf(doc, param.relation)
				const unnestArgs: Array<string> = []
				const aliases: Array<string> = []
				for (const [j, col] of param.columns.entries()) {
					values.push(Arr.map(rows, (r) => r[col] ?? ""))
					unnestArgs.push(`$${String(values.length)}::text[]`)
					aliases.push(`c${String(j)}`)
				}
				return `(SELECT coalesce(array_agg(ROW(${Arr.join(
					Arr.map(aliases, (a) => `u.${a}`),
					", "
				)})::${param.elemType} ORDER BY u.o), '{}') FROM unnest(${Arr.join(unnestArgs, ", ")}) WITH ORDINALITY AS u(${Arr.join([...aliases, "o"], ", ")}))`
			})
			const text = `SELECT "__grizzle__Sets".${w.name}(${Arr.join(argSql, ", ")})`
			yield* query(client, "BEGIN ISOLATION LEVEL READ COMMITTED", [])
			yield* query(client, `SET LOCAL ROLE "r__Sets__clerk"`, [])
			yield* query(client, `SET LOCAL grizzle_r.claims = '{}'`, [])
			const ran = yield* Effect.result(
				Effect.tryPromise({ try: () => client.query({ text, values }), catch: witnessOf })
			)
			yield* query(client, Result.isSuccess(ran) ? "COMMIT" : "ROLLBACK", [])
			const verdict: Verdict = Result.isSuccess(ran)
				? { kind: "Applied" }
				: { kind: "Refused", witness: ran.failure }
			return verdict
		})
	)

/** The golden's DDL of root Sets. */
export const setsDdl = new URL(
	"../../../compiler/test/lower/golden/load-sets/sets.ddl.sql",
	import.meta.url
).pathname

/**
 * The CPU a worker may spend building the template: root Sets' installation, from its golden DDL.
 *
 * @limitKind provisional
 * @owner the set-based load's PostgreSQL tests (test/pg/load)
 * @unit milliseconds of CPU
 * @scope one template build of root Sets' installation on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

export const setsInstalled = Template.database({
	declaredIn: import.meta,
	name: "load-sets",
	content: "compiler/test/lower/golden/load-sets/sets.ddl.sql, root Sets' installation, empty",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				const ddl = yield* Effect.orDie(fs.readFileString(setsDdl))
				const client = yield* superuser(target.member, target.name)
				yield* Effect.promise(() => client.query(installable(ddl)))
			})
		)
})

/**
 * The commit-time shapes a batch reaches: the mutual cycle (a document supplying both sides, only one, or replaying a
 * stored pair); a tag of a selected side (its part of the wrong kind; its x part in its own document, an earlier one or
 * a later one); a badge of the derived parent (an x part's, a y part's); the derived key (two x parts of one name); the
 * partial key (two y parts of one name; an x and a y part of one name).
 */
export const setsShapes = [
	"cycleBoth",
	"cycleOne",
	"cycleReplay",
	"tagWrongKind",
	"tagOwnDocument",
	"tagEarlier",
	"tagLater",
	"badgeOfX",
	"badgeOfY",
	"derivedKey",
	"partialKey",
	"partialKeyOtherKind"
] as const
export type SetsShape = (typeof setsShapes)[number]

type SetsPlaced = Readonly<{
	shape: SetsShape
	seed: SetsDoc
	docs: ReadonlyArray<SetsDoc>
	expect: ReadonlyArray<"Applied" | "Refused">
}>

export type SetsDrawn = Readonly<{
	batch: SetsBatch
	placed: ReadonlyArray<
		Readonly<{
			shape: SetsShape
			at: ReadonlyArray<number>
			expect: ReadonlyArray<"Applied" | "Refused">
		}>
	>
}>

const doc = (d: Partial<SetsDoc>): SetsDoc => ({ ...nothing, ...d })

const kindGen: Gen.Gen<"x" | "y"> = Gen.element(["x", "y"] as const)
const namePool = ["n1", "n2", "n3"] as const
const partPool = ["p1", "p2", "p3", "p4"] as const
const personPool = ["q1", "q2"] as const

const fillerDoc: Gen.Gen<SetsDoc> = (s) =>
	doc({
		parts: Gen.array<PartRow>(
			(t) => ({ id: Gen.element(partPool)(t), kind: kindGen(t), name: Gen.element(namePool)(t) }),
			{ min: 0, max: 2 }
		)(s),
		tags: Gen.array<TagRow>(
			(t) => ({
				part: Gen.element([...partPool, "p9"] as const)(t),
				name: Gen.element(namePool)(t)
			}),
			{ min: 0, max: 2 }
		)(s),
		badges: Gen.array<BadgeRow>((t) => ({ part: Gen.element(partPool)(t) }), { min: 0, max: 1 })(s),
		persons: Gen.array<PersonRow>((t) => ({ id: Gen.element(personPool)(t) }), { min: 0, max: 1 })(
			s
		),
		cards: Gen.array<CardRow>(
			(t) => ({ person: Gen.element(personPool)(t), number: Gen.element(["1", "2"] as const)(t) }),
			{ min: 0, max: 1 }
		)(s)
	})

/** A valid seed of the filler's ids: parts whose y names and x names are each distinct, tags and badges of x parts, pairs. */
const fillerSeed: Gen.Gen<SetsDoc> = (s) => {
	const drawn = Gen.array<PartRow>(
		(t) => ({ id: Gen.element(partPool)(t), kind: kindGen(t), name: Gen.element(namePool)(t) }),
		{ min: 0, max: 4 }
	)(s)
	const parts = Arr.dedupeWith(
		Arr.dedupeWith(drawn, (a, b) => a.id === b.id),
		(a: PartRow, b: PartRow) => a.kind === b.kind && a.name === b.name
	)
	const xs = Arr.filter(parts, (p) => p.kind === "x")
	const paired = Gen.subset(personPool, { min: 0, max: 2 })(s)
	return doc({
		parts,
		tags: Arr.map(xs, (p) => ({ part: p.id, name: "n1" })),
		badges: Arr.map(Arr.take(xs, 1), (p) => ({ part: p.id })),
		persons: Arr.map(paired, (id) => ({ id })),
		cards: Arr.map(paired, (person) => ({ person, number: "1" }))
	})
}

const setsShapeOf =
	(shape: SetsShape, p: string): Gen.Gen<SetsPlaced> =>
	(s) => {
		const id = (n: string) => `${p}${n}`
		const x = (n: string, name: string): PartRow => ({ id: id(n), kind: "x", name: id(name) })
		const y = (n: string, name: string): PartRow => ({ id: id(n), kind: "y", name: id(name) })
		switch (shape) {
			case "cycleBoth":
				return {
					shape,
					seed: nothing,
					docs: [doc({ persons: [{ id: id("a") }], cards: [{ person: id("a"), number: "1" }] })],
					expect: ["Applied"]
				}
			case "cycleOne":
				return {
					shape,
					seed: nothing,
					docs: [doc({ persons: [{ id: id("a") }] })],
					expect: ["Refused"]
				}
			case "cycleReplay": {
				const pair = doc({ persons: [{ id: id("a") }], cards: [{ person: id("a"), number: "1" }] })
				return { shape, seed: pair, docs: [pair], expect: ["Applied"] }
			}
			case "tagWrongKind":
				return {
					shape,
					seed: doc({ parts: [y("a", "m")] }),
					docs: [doc({ tags: [{ part: id("a"), name: "t" }] })],
					expect: ["Refused"]
				}
			case "tagOwnDocument":
				return {
					shape,
					seed: nothing,
					docs: [doc({ parts: [x("a", "m")], tags: [{ part: id("a"), name: "t" }] })],
					expect: ["Applied"]
				}
			case "tagEarlier":
				return {
					shape,
					seed: nothing,
					docs: [doc({ parts: [x("a", "m")] }), doc({ tags: [{ part: id("a"), name: "t" }] })],
					expect: ["Applied", "Applied"]
				}
			case "tagLater":
				return {
					shape,
					seed: nothing,
					docs: [doc({ tags: [{ part: id("a"), name: "t" }] }), doc({ parts: [x("a", "m")] })],
					expect: ["Refused", "Applied"]
				}
			case "badgeOfX":
				return {
					shape,
					seed: Gen.boolean(s) ? doc({ parts: [x("a", "m")] }) : nothing,
					docs: [doc({ parts: [x("a", "m")], badges: [{ part: id("a") }] })],
					expect: ["Applied"]
				}
			case "badgeOfY":
				return {
					shape,
					seed: nothing,
					docs: [doc({ parts: [y("a", "m")], badges: [{ part: id("a") }] })],
					expect: ["Refused"]
				}
			case "derivedKey":
				return Gen.boolean(s)
					? {
							shape,
							seed: nothing,
							docs: [doc({ parts: [x("a", "m"), x("b", "m")] })],
							expect: ["Refused"]
						}
					: {
							shape,
							seed: doc({ parts: [x("a", "m")] }),
							docs: [doc({ parts: [x("b", "m")] })],
							expect: ["Refused"]
						}
			case "partialKey":
				return Gen.boolean(s)
					? {
							shape,
							seed: nothing,
							docs: [doc({ parts: [y("a", "m"), y("b", "m")] })],
							expect: ["Refused"]
						}
					: {
							shape,
							seed: nothing,
							docs: [doc({ parts: [y("a", "m")] }), doc({ parts: [y("b", "m")] })],
							expect: ["Applied", "Refused"]
						}
			case "partialKeyOtherKind":
				return {
					shape,
					seed: nothing,
					docs: [doc({ parts: [x("a", "m"), y("b", "m")] })],
					expect: ["Applied"]
				}
		}
	}

/**
 * A document as a caller sends it: each relation input a set, an equal row once (the client refuses a repeat before any
 * call is sent: packages/run kit.encode's refuseRepeated).
 */
const asSet = (d: SetsDoc): SetsDoc => ({
	parts: Arr.dedupeWith(d.parts, (a, b) => a.id === b.id && a.kind === b.kind && a.name === b.name),
	tags: Arr.dedupeWith(d.tags, (a, b) => a.part === b.part && a.name === b.name),
	badges: Arr.dedupeWith(d.badges, (a, b) => a.part === b.part),
	persons: Arr.dedupeWith(d.persons, (a, b) => a.id === b.id),
	cards: Arr.dedupeWith(d.cards, (a, b) => a.person === b.person && a.number === b.number)
})

/** A batch: a valid seed and filler documents over shared ids, `aim`'s shapes laid among them over ids of their own. */
export const setsBatchOf =
	(aim: ReadonlyArray<SetsShape>): Gen.Gen<SetsDrawn> =>
	(s) => {
		const seed = fillerSeed(s)
		const filler = Gen.array(fillerDoc, { min: 0, max: 5 })(s)
		const placed = Arr.map(aim, (shape, i) => setsShapeOf(shape, `s${String(i)}${shape}`)(s))
		let docs: Array<readonly [SetsDoc, number]> = Arr.map(filler, (d) => [d, -1] as const)
		for (const [i, pl] of placed.entries()) {
			const total = docs.length + pl.docs.length
			const spots = new Set(
				Gen.increasing(0, total - 1, { min: pl.docs.length, max: pl.docs.length })(s)
			)
			const merged: Array<readonly [SetsDoc, number]> = []
			let own = 0
			let rest = 0
			for (let k = 0; k < total; k += 1) {
				if (spots.has(k)) {
					merged.push([Arr.getUnsafe(pl.docs, own), i])
					own += 1
				} else {
					merged.push(Arr.getUnsafe(docs, rest))
					rest += 1
				}
			}
			docs = merged
		}
		return {
			batch: {
				seed: {
					parts: Arr.flatMap([seed, ...Arr.map(placed, (pl) => pl.seed)], (d) => d.parts),
					tags: Arr.flatMap([seed, ...Arr.map(placed, (pl) => pl.seed)], (d) => d.tags),
					badges: Arr.flatMap([seed, ...Arr.map(placed, (pl) => pl.seed)], (d) => d.badges),
					persons: Arr.flatMap([seed, ...Arr.map(placed, (pl) => pl.seed)], (d) => d.persons),
					cards: Arr.flatMap([seed, ...Arr.map(placed, (pl) => pl.seed)], (d) => d.cards)
				},
				docs: Arr.map(docs, ([d]) => asSet(d))
			},
			placed: Arr.map(placed, (pl, i) => ({
				shape: pl.shape,
				at: Arr.filter(
					Array.from({ length: docs.length }, (_, k) => k),
					(k) => docs[k]?.[1] === i
				),
				expect: pl.expect
			}))
		}
	}

/** Every commit-time shape at least once: a batch aimed at one holds it among filler; any other a drawn few. */
export const setsBatches = Gen.aimed<SetsDrawn, SetsShape>(
	(s) => setsBatchOf(Arr.filter(setsShapes, () => s.choose(0, 3) === 0))(s),
	{
		cycleBoth: setsBatchOf(["cycleBoth"]),
		cycleOne: setsBatchOf(["cycleOne"]),
		cycleReplay: setsBatchOf(["cycleReplay"]),
		tagWrongKind: setsBatchOf(["tagWrongKind"]),
		tagOwnDocument: setsBatchOf(["tagOwnDocument"]),
		tagEarlier: setsBatchOf(["tagEarlier"]),
		tagLater: setsBatchOf(["tagLater"]),
		badgeOfX: setsBatchOf(["badgeOfX"]),
		badgeOfY: setsBatchOf(["badgeOfY"]),
		derivedKey: setsBatchOf(["derivedKey"]),
		partialKey: setsBatchOf(["partialKey"]),
		partialKeyOtherKind: setsBatchOf(["partialKeyOtherKind"])
	}
)
