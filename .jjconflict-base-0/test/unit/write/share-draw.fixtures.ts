/** What share-draw.test.ts reads: its schema, its shapes, and each shape's call drawn in shares. */

import { assert } from "@bjornpagen/testing/assert"
import { Array as Arr, Formatter, Predicate, Result, String as Str } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { drawShares, sendsAlone } from "#adapter/apply/shares.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { drawn, int8, natural } from "#compiler/public/fields.ts"
import { contained, counted, fin, on, relation, schema, tree } from "#compiler/public/schema.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import type { ShareDraw } from "#compiler/runtime/write/binding.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf } from "#test/support/unit/write/changeset/fixtures.ts"

/** A label, every field of it its asks reference: an immediate containment, its name sorting after theirs. */
const Zone = relation("Zone", { doc: int8, label: int8 }, ["doc", "label"])
const Ask = relation("Ask", { ask: int8, doc: int8, label: int8 }, ["ask"])

/** A tree's node, its children nested in it, as test/unit/program/decode's Node. */
const Node = relation(
	"Node",
	{
		root: int8,
		start: drawn(natural),
		end: drawn(natural),
		parent: drawn(natural),
		at: drawn(natural),
		children: drawn(natural),
		name: int8
	},
	["root", "start"]
)

/** Two counted families, a citation of a desk's naming a verse of a shelf's by every field of it: an immediate
 * containment between two families' members, the citing family's names sorting first, as FragmentTemplateRef's before
 * FragmentTemplateName's. */
const Shelf = relation("Shelf", { shelf: int8, verses: drawn(natural) }, ["shelf"])
const Verse = relation("Verse", { shelf: int8, verse: int8 }, ["shelf", "verse"])
const Desk = relation("Desk", { desk: int8, cites: drawn(natural) }, ["desk"])
const Cite = relation("Cite", { desk: int8, shelf: int8, verse: int8 }, ["desk", "shelf", "verse"])

/** Two counted families, a tag of an aisle's naming an item of a bin's: the citing family's owner sorting before the
 * cited family's, and its member after the cited family's member, so the citing owner's slot is met first. */
const Aisle = relation("Aisle", { aisle: int8, tags: drawn(natural) }, ["aisle"])
const Tag = relation("Tag", { aisle: int8, tag: int8, bin: int8, item: int8 }, ["aisle", "tag"])
const Bin = relation("Bin", { bin: int8, items: drawn(natural) }, ["bin"])
const Item = relation("Item", { bin: int8, item: int8 }, ["bin", "item"])

/** Two counted families of one owner, a pass of a hall's naming a seat of another hall's by every field of it: an
 * immediate containment between two families' members whose groups the owner's facts join, by no field of either
 * family's group. */
const Hall = relation("Hall", { hall: int8, seats: drawn(natural), passes: drawn(natural) }, [
	"hall"
])
const Seat = relation("Seat", { hall: int8, seat: int8 }, ["hall", "seat"])
const Pass = relation("Pass", { hall: int8, pass: int8, seatHall: int8, seat: int8 }, [
	"hall",
	"pass"
])

const Drawn = schema(
	"ShareDraw",
	[Zone, Ask, Node, Shelf, Verse, Desk, Cite, Aisle, Tag, Bin, Item, Hall, Seat, Pass],
	[
		contained(on(Ask, "doc", "label"), on(Zone, "doc", "label")),
		tree(on(Node, "parent", "at"), fin(Node, "children"), { root: ["root"] }),
		counted(on(Verse, "shelf"), fin(Shelf, "verses")),
		counted(on(Cite, "desk"), fin(Desk, "cites")),
		contained(on(Cite, "shelf", "verse"), on(Verse, "shelf", "verse")),
		counted(on(Tag, "aisle"), fin(Aisle, "tags")),
		counted(on(Item, "bin"), fin(Bin, "items")),
		contained(on(Tag, "bin", "item"), on(Item, "bin", "item")),
		counted(on(Seat, "hall"), fin(Hall, "seats")),
		counted(on(Pass, "hall"), fin(Hall, "passes")),
		contained(on(Pass, "seatHall", "seat"), on(Seat, "hall", "seat"))
	]
)

const reality = writeOver(succeeded(testArtifacts(Drawn, testCompile), "the schema compiles"))

export type Shape =
	| "a label and its asks"
	| "a tree"
	| "two families, the cited family's member first"
	| "two families, the citing family's owner first"
	| "two families of one owner, a member naming another group's member"

export const shapes: Arr.NonEmptyReadonlyArray<Shape> = [
	"a label and its asks",
	"a tree",
	"two families, the cited family's member first",
	"two families, the citing family's owner first",
	"two families of one owner, a member naming another group's member"
]

/** How many groups each shape's call states: enough that a draw of one group a share is several shares. */
const groups = 4

/** The groups 1 … `groups`. */
const each = Array.from({ length: groups }, (_, i) => BigInt(i + 1))

/** The group after `i`, the last's the first: references that close a cycle through every group. */
const next = (i: bigint): bigint => (i % BigInt(groups)) + 1n

/** The value of field `name` of a caller's fact. */
const fieldOf = (fact: unknown, name: string): unknown =>
	Predicate.isObject(fact) ? fact[name] : undefined

/** A fact's values at `names`, as text. */
const at =
	(...names: ReadonlyArray<string>) =>
	(fact: unknown): string =>
		Arr.join(
			Arr.map(names, (f) => String(fieldOf(fact, f))),
			"|"
		)

/**
 * A reference a shape's facts make by an immediate foreign key: each fact of the slot of `from` names, as `names` reads
 * it, the key of a fact of the slot of `to`, as `key` reads that fact's. Only an immediate key orders shares: a deferred
 * one is checked at the call's commit, every share sent in the call's one transaction, and the schema-wide rule defers
 * every key into a relation of a field it does not reference, a family's owner by its count among them, and every
 * reference of a relation into itself (laws/model/model.ts), so each shape's references are into relations every field
 * of which they name, between two relations.
 */
interface Reference {
	readonly from: string
	readonly names: (fact: unknown) => string
	readonly to: string
	readonly key: (fact: unknown) => string
}

/** Each shape's call, the references its facts make across facts, and whether a draw of it may send any unit whole. */
const shapeOf = (
	shape: Shape
): {
	readonly change: ReturnType<typeof ChangeSet.empty>
	readonly references: ReadonlyArray<Reference>
	readonly whole: "never" | "may"
} => {
	switch (shape) {
		case "a label and its asks":
			return {
				change: ChangeSet.empty(Drawn)
					.insert(
						Ask,
						Arr.map(each, (i) => ({ ask: i, doc: i, label: i }))
					)
					.insert(
						Zone,
						Arr.map(each, (i) => ({ doc: i, label: i }))
					),
				references: [
					{ from: "Ask", names: at("doc", "label"), to: "Zone", key: at("doc", "label") }
				],
				whole: "never"
			}
		case "a tree":
			return {
				change: ChangeSet.empty(Drawn).insertAll({
					Node: Arr.map(each, (root) => ({
						root,
						name: root,
						children: [
							{ name: root * 10n + 1n, children: [] },
							{ name: root * 10n + 2n, children: [] }
						]
					}))
				}),
				references: [],
				whole: "never"
			}
		case "two families, the cited family's member first":
			return {
				change: ChangeSet.empty(Drawn).insertAll({
					Cite: Arr.map(each, (i) => ({ desk: i, shelf: next(i), verse: 1n })),
					Desk: Arr.map(each, (desk) => ({ desk })),
					Shelf: Arr.map(each, (shelf) => ({ shelf })),
					Verse: Arr.flatMap(each, (shelf) => [
						{ shelf, verse: 1n },
						{ shelf, verse: 2n }
					])
				}),
				references: [
					{ from: "Cite", names: at("shelf", "verse"), to: "Verse", key: at("shelf", "verse") }
				],
				whole: "never"
			}
		case "two families, the citing family's owner first":
			return {
				change: ChangeSet.empty(Drawn).insertAll({
					Aisle: Arr.map(each, (aisle) => ({ aisle })),
					Bin: Arr.map(each, (bin) => ({ bin })),
					Item: Arr.flatMap(each, (bin) => [
						{ bin, item: 1n },
						{ bin, item: 2n }
					]),
					Tag: Arr.map(each, (i) => ({ aisle: i, tag: 1n, bin: next(i), item: 1n }))
				}),
				references: [{ from: "Tag", names: at("bin", "item"), to: "Item", key: at("bin", "item") }],
				whole: "never"
			}
		case "two families of one owner, a member naming another group's member":
			return {
				change: ChangeSet.empty(Drawn).insertAll({
					Hall: Arr.map(each, (hall) => ({ hall })),
					Pass: Arr.map(each, (hall) => ({ hall, pass: 1n, seatHall: next(hall), seat: 1n })),
					Seat: Arr.map(each, (hall) => ({ hall, seat: 1n }))
				}),
				references: [
					{ from: "Pass", names: at("seatHall", "seat"), to: "Seat", key: at("hall", "seat") }
				],
				whole: "may"
			}
	}
}

/** The relation a member slot inserts, the last segment of its name. */
const relationOf = (slot: string): string => Arr.lastNonEmpty(Str.split(slot, ":"))

/**
 * One shape's call drawn in shares of one byte each, each group or unit a share of its own: its draw, how many shares,
 * whether a draw of it may send a unit whole, and each reference a share's fact makes into a fact no share at or
 * before it sent, each as text, none where the draw keeps every immediate reference.
 */
export const drawnShares = (
	shape: Shape
): {
	readonly draw: ShareDraw
	readonly whole: "never" | "may"
	readonly shares: number
	readonly unkept: ReadonlyArray<string>
} => {
	const { change, references, whole } = shapeOf(shape)
	const program = succeeded(
		compileWrite(checking(Drawn), descOf(change), reality),
		`${shape}: the write compiles`
	)
	for (const r of references) {
		assert.ok(
			Arr.some(program.frontend.references, (i) => i.from === r.from && i.to === r.to),
			`${shape}: ${r.from}'s reference into ${r.to} is immediate`
		)
	}
	const write = flightOf(servableWrite(program), program.frontend.codes, noAdvice)
	const members = collectInputs(program.binding.groups, parsedOf(change).inputs)
	const none = new Map(Arr.map(write.binding.members, (m) => [m.slot, []] as const))
	const empty = bindWrite(write, { members: none, params: {}, transport: inForce(bindFrame) })
	if (!empty.ok || empty.value.kind !== "bound") {
		return assert.fail(`${shape}: a call of no facts binds`)
	}
	const read = drawShares(
		write,
		{ params: {}, bound: new Map(), members },
		1,
		sendsAlone(write, empty.value.skip)
	)
	if (Result.isFailure(read)) {
		return assert.fail(`${shape}: a call of lawful facts reads: ${Formatter.format(read.failure)}`)
	}
	const drawnShares = read.success.shares ?? [read.success.whole]
	/** Each key a share or one before it sent, by its relation and key fields. */
	const sent = new Set<string>()
	const unkept: Array<string> = []
	let shares = 0
	for (const share of drawnShares) {
		shares += 1
		const held = Arr.flatMap([...share.members], ([slot, given]) =>
			Arr.map(Arr.fromIterable(given), (fact) => ({ relation: relationOf(slot), fact }))
		)
		for (const { relation, fact } of held) {
			for (const r of references) {
				if (r.to === relation) {
					sent.add(`${r.to}:${r.key(fact)}`)
				}
			}
		}
		for (const { relation, fact } of held) {
			for (const r of references) {
				const named = `${r.to}:${r.names(fact)}`
				if (r.from === relation && !sent.has(named)) {
					unkept.push(`share ${shares}: a fact of ${relation} names ${named}, unsent`)
				}
			}
		}
	}
	return { draw: program.binding.draw, whole, shares, unkept }
}
