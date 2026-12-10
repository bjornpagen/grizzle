/** What extraction-once.test.ts reads: its login, drawn, compiled as generate compiles it. */

import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { nonEmpty } from "@bjornpagen/testing/assert"
import { boolean, type Gen, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query } from "#compiler/public/query.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin } from "#test/support/change-login.ts"

const Gate = relation("Gate", { v: int4 }, ["v"])
const Pub = relation("Pub", { v: int4, s: int4 }, ["v"])
const Seen = relation("Seen", { k: int4, v: int4 }, ["k"])

const stored = { Gate, Pub, Seen } as const

/** A reader's unit: each row of Seen is a reader's, at its k, so the learner's insert borrows Reader at its k. */
const Reader = unit("Reader", { k: int4 }, "keyed")

/** G3's fenced shape, one published relation: what a learner sees is published, each sighting under its reader. */
const Fenced = schema("ExtractionOnce", Rec.values(stored), [
	contained(on(Seen, "v"), on(Pub, "v")),
	Reader
])

/** The publisher's members, each an insert of what the learner references, Pub closed: a post of the proposed facts,
 * and a publish gated on Gate's absence, a read no borrow proves while the writer inserts Gate. */
const publishedNames = ["post", "publish"] as const

type Published = (typeof publishedNames)[number]

/** A case: the publisher's members, one or both, and whether the writer runs its gate. */
interface Drawn {
	readonly published: NonEmptyReadonlyArray<Published>
	readonly gate: boolean
}

export const drawnGen: Gen<Drawn> = (source) => ({
	published: nonEmpty(
		source.draw(subset(publishedNames, { min: 1, max: publishedNames.length })),
		"the publisher's members"
	),
	gate: source.draw(boolean)
})

/**
 * The login of `drawn` as its change members compile (ChangeLogin, test/support/change-login.ts changeLogin): the
 * publisher's drawn members, the learner's insert of what it sees, and the writer's gate
 * where drawn, compiled with no database over the artifacts its served file compiles over.
 */
export const fencedLoginOf = (drawn: Drawn) => {
	const writer = role(Fenced, "writer", stored, {
		writes: { Gate: "insert" },
		contexts: [],
		scope: {}
	})
	const publisher = role(Fenced, "publisher", stored, {
		writes: { Pub: "insert" },
		contexts: [],
		scope: {}
	})
	const learner = role(Fenced, "learner", stored, {
		writes: { Seen: "insert" },
		contexts: [],
		scope: {}
	})
	const p = publisher.relations
	const proposed = query(publisher).rule((r) =>
		r.find({ v: param("v", int4), s: param("s", int4) })
	)
	const published = {
		post: () => ChangeSet.empty(publisher).insert(p.Pub, proposed),
		publish: () =>
			ChangeSet.empty(publisher).insert(
				p.Pub,
				query(publisher).rule((r) =>
					r
						.where(r.not(p.Gate, { v: param("v", int4) }))
						.find({ v: param("v", int4), s: param("s", int4) })
				)
			)
	}
	const learn = ChangeSet.empty(learner).insert(
		learner.relations.Seen,
		query(learner).rule((r) => r.find({ k: param("k", int4), v: param("v", int4) }))
	)
	const gate = ChangeSet.empty(writer).insert(
		writer.relations.Gate,
		query(writer).rule((r) => r.find({ v: param("v", int4) }))
	)
	const value = login(Fenced, "app", [writer, publisher, learner], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [
			...(drawn.gate ? [workload(writer, { gate })] : []),
			workload(
				publisher,
				Rec.fromEntries(
					Arr.map(drawn.published, (member) => [member, published[member]()] as const)
				)
			),
			workload(learner, { learn })
		]
	})
	return changeLogin(value)
}
