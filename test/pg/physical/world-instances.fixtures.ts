/**
 * What world-instances.test.ts reads: its schema, its reader's query entry and the programs that read it more than once
 * in one statement, its template, its space and its model.
 *
 * The base holds Note(doc, k) and Pin(doc, k), each keyed by the document then the place, so both sit under the unit
 * Doc: `copy` reads every place of one document and writes at another, which only the document's unit holds against
 * another call's note there under READ COMMITTED. The role `reader` holds Note,
 * which it inserts into, and the query entry Seen, the places of a document a note or a pin holds: a union of two rules,
 * whose view's body holds levels of its own, one for each rule, which PostgreSQL plans apart and names by their aliases
 * (planner.c choose_plan_name). Its login's workload reads Seen at a document twice in one statement (`pairs`, each two
 * places of it), three times (`triples`), and once with its every place attached to each row (`attached`), and writes a
 * note at a second document of each place of Seen at the first, reading Seen twice (`copy`), so the installation holds
 * the view and two instances of it, one for each further time one statement reads it (sql/bind.ts Binder `#world`,
 * physical/ddl/roles.ts InstalledRole `instances`).
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

const Note = relation("Note", { doc: int4, k: int4 }, ["doc", "k"])

const Pin = relation("Pin", { doc: int4, k: int4 }, ["doc", "k"])

/**
 * A second query entry of Seen's definition, named so its view's name takes every byte PostgreSQL allows, 63: an
 * instance of it past the view is named within them by construction (core/identity.ts roleViewInstance).
 */
const longEntry = "SegmentSegmentSegmentSegmentSegmentSegmentSegmentCharlie"

/** The schema under `name`, its reader whose one entry is Seen, the programs reading Seen and the login serving them. */
export const builtOf = (name: string) => {
	const base = schema(name, [Note, Pin], [unit("Doc", { doc: int4 }, "keyed")])
	/** The places of a document a note or a pin holds: Seen's definition, a union of two rules. */
	const seen = query(base)
		.rule((r) => {
			const { doc, k } = v(Note, "note")
			return r.match(Note, { doc, k }).find({ doc, k })
		})
		.rule((r) => {
			const { doc, k } = v(Pin, "pin")
			return r.match(Pin, { doc, k }).find({ doc, k })
		})
	const reader = role(
		base,
		"reader",
		{ Note, Seen: seen, [longEntry]: seen },
		{ writes: { Note: "insert" }, contexts: [], scope: {} }
	)
	const Seen = reader.relations.Seen
	const Long = reader.relations[longEntry]
	/** Each two places of Seen at document `doc`: Seen read twice in one statement. */
	const pairs = query(reader).rule((r) => {
		const doc = param("doc", int4)
		const { k: a } = v(Seen, "first")
		const { k: b } = v(Seen, "second")
		return r.match(Seen, { doc, k: a }).match(Seen, { doc, k: b }).find({ a, b })
	})
	/** Each three places of Seen at document `doc`: Seen read three times in one statement. */
	const triples = query(reader).rule((r) => {
		const doc = param("doc", int4)
		const { k: a } = v(Seen, "first")
		const { k: b } = v(Seen, "second")
		const { k: c } = v(Seen, "third")
		return r
			.match(Seen, { doc, k: a })
			.match(Seen, { doc, k: b })
			.match(Seen, { doc, k: c })
			.find({ a, b, c })
	})
	/** Each place of Seen at document `doc`, with every place of Seen at its document attached: Seen attached to Seen. */
	const attached = query(reader)
		.rule((r) => {
			const { doc, k } = v(Seen, "seen")
			return r
				.match(Seen, { doc, k })
				.where(Logic.eq(doc, param("doc", int4)))
				.find({ doc, k })
		})
		.attach(
			"places",
			(row) =>
				query(reader).rule((r) => {
					const { k: other } = v(Seen, "other")
					return r.match(Seen, { doc: row.doc, k: other }).find({ other })
				}),
			"array"
		)
	/** A note at document `to` of each place of Seen at document `doc` a second place of it stands beside: a write reading
	 * Seen twice in one statement. */
	const copy = ChangeSet.empty(reader).insert(
		reader.relations.Note,
		query(reader).rule((r) => {
			const doc = param("doc", int4)
			const { k: a } = v(Seen, "first")
			const { k: b } = v(Seen, "second")
			return r
				.match(Seen, { doc, k: a })
				.match(Seen, { doc, k: b })
				.find({ doc: param("to", int4), k: b })
		})
	)
	/** Each two places of the long-named entry at document `doc`: a view of PostgreSQL's longest name read twice. */
	const longPairs = query(reader).rule((r) => {
		const doc = param("doc", int4)
		const { k: a } = v(Long, "first")
		const { k: b } = v(Long, "second")
		return r.match(Long, { doc, k: a }).match(Long, { doc, k: b }).find({ a, b })
	})
	const programs = { pairs, triples, attached, copy, longPairs }
	return {
		schema: base,
		reader,
		programs,
		login: login(base, "server", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(reader, programs)]
		})
	}
}

/** The installation, a template each case clones. */
export const instancesTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "world_instances",
	content: { programs: ["attached", "copy", "longPairs", "pairs", "triples"] },
	build: (name) => {
		const built = builtOf(name)
		return { schema: built.schema, logins: [built.login] }
	},
	ambient: ordinarySession
})

/** The document every program reads. */
export const doc = 1

/** The document `copy` writes its notes at, which no case's facts hold. */
export const copiedTo = 9

/** A case: the places of each document a note holds and a pin holds, by document. */
export interface InstancesCase {
	readonly kind: "no place at the document" | "places of one source" | "places both sources hold"
	readonly notes: ReadonlyArray<readonly [number, number]>
	readonly pins: ReadonlyArray<readonly [number, number]>
}

/**
 * The cases: no place at the document read, document 2's alone; places only notes hold; and places notes and pins hold,
 * one of them both, which Seen's union holds once, beside document 2's.
 */
export const instancesGen: Gen<InstancesCase> = element<InstancesCase>([
	{ kind: "no place at the document", notes: [[2, 1]], pins: [[2, 2]] },
	{
		kind: "places of one source",
		notes: [
			[1, 1],
			[1, 2],
			[2, 1]
		],
		pins: []
	},
	{
		kind: "places both sources hold",
		notes: [
			[1, 1],
			[1, 2],
			[2, 3]
		],
		pins: [
			[1, 2],
			[1, 3],
			[2, 1]
		]
	}
])

/** A case's facts, by relation. */
export const factsOf = (c: InstancesCase) => ({
	Note: Arr.map(c.notes, ([d, k]) => ({ doc: d, k })),
	Pin: Arr.map(c.pins, ([d, k]) => ({ doc: d, k }))
})

/** Seen at the document read, the model: each place a note or a pin of it holds, once, in order. */
export const seenAt = (c: InstancesCase): ReadonlyArray<number> =>
	Arr.sort(
		Arr.dedupe(Arr.flatMap([...c.notes, ...c.pins], ([d, k]) => (d === doc ? [k] : []))),
		Order.Number
	)
