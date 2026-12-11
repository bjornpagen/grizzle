/**
 * What world-seeks.test.ts reads: its schema, its reader's query entry and the reads of it, its template, its space and
 * its model.
 *
 * The base holds Item(doc, no, v), keyed by the document then the number. The role `reader` holds the query entry Open,
 * every item but number 0 of the numbers from 0, `no <> 0 AND no >= 0`: a range of `no` its point splits, so its view's
 * body reads Item as two seeks of `no`, each through its wrapper, fenced (sql/bind.ts tableEntry, the excluded points).
 * Its login's workload reads Open at a document (`openAt`) and at a document past a number (`openAfter`), quals of the
 * view PostgreSQL pushes past its barrier onto the seeks' derived table and no further.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { workload } from "#compiler/public/workload.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

const Item = relation("Item", { doc: int4, no: int4, v: int4 }, ["doc", "no"])

/** The schema under `name`, its reader whose entry is Open, the reads of Open and their login. */
export const builtOf = (name: string) => {
	const base = schema(name, [Item], [])
	/** Every item but number 0 of the numbers from 0. */
	const open = query(base).rule((r) => {
		const { doc, no, v: value } = v(Item, "item")
		return r
			.match(Item, { doc, no, v: value })
			.where(Logic.ne(no, 0), Logic.ge(no, 0))
			.find({ doc, no, v: value })
	})
	const reader = role(base, "reader", { Open: open }, { writes: {}, contexts: [], scope: {} })
	const { Open } = reader.relations
	/** The items of Open at document `doc`. */
	const openAt = query(reader).rule((r) => {
		const { no, v: value } = v(Open, "open")
		return r.match(Open, { doc: param("doc", int4), no, v: value }).find({ no, v: value })
	})
	/** The items of Open at document `doc` past the number `after`. */
	const openAfter = query(reader).rule((r) => {
		const { no, v: value } = v(Open, "open")
		return r
			.match(Open, { doc: param("doc", int4), no, v: value })
			.where(Logic.gt(no, param("after", int4)))
			.find({ no, v: value })
	})
	const programs = { openAt, openAfter }
	return {
		schema: base,
		Item,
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
export const seeksTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "world_seeks",
	content: { programs: ["openAfter", "openAt"] },
	build: (name) => {
		const built = builtOf(name)
		return { schema: built.schema, logins: [built.login] }
	},
	ambient: ordinarySession
})

/** The document every read reads, and the numbers each of the two documents holds, 0 to `numbers` − 1. */
export const doc = 1
export const numbers = 6

export type SeeksFeature = "a read at the document" | "a read past an anchor"

interface SeeksCase {
	readonly program: "openAt" | "openAfter"
	readonly after: number
}

/** Every read of the box: Open at the document, and past each anchor from below the first number to the last. */
export const seeksGen: Gen<SeeksCase> = element<SeeksCase>([
	{ program: "openAt", after: -1 },
	...Array.from({ length: numbers + 1 }, (_, i): SeeksCase => ({
		program: "openAfter",
		after: i - 1
	}))
])

/** The numbers a case's read answers, the model: every number of the document past `after` but 0. */
export const numbersAnswered = (c: SeeksCase): ReadonlyArray<number> =>
	Arr.filter(
		Array.from({ length: numbers }, (_, n) => n),
		(n) => n > c.after && n !== 0
	)

export const featureOf = (c: SeeksCase): SeeksFeature =>
	c.program === "openAt" ? "a read at the document" : "a read past an anchor"
