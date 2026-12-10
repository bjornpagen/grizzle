/** What slot-chain.test.ts reads: its schema, its read and one case's run. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec } from "effect"
import { descentsOf, planNodes } from "#bench/harness/explain.ts"
import { Logic } from "#compiler/public/compute.ts"
import { bool, int4 } from "#compiler/public/fields.ts"
import { param, query, type TermOf, v } from "#compiler/public/query.ts"
import { relation, schema, unit } from "#compiler/public/schema.ts"
import {
	caseTransaction,
	fullWorldRole,
	type PgClassState,
	pgClassStates,
	servedRead,
	servedRun,
	standIn,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import type { CaseConnection } from "#test/support/substrate/substrate.ts"

const i = int4

/**
 * A text store's documents and their media slots, as qti-pie's Timeback holds them (packages/timeback/src/schema.ts):
 * each document by its key, the digest of its text, the extractor that read it, its package and its count of slots;
 * each file of a package by its path, with its digest, in the sealed unit of its package (pantry's Media); each slot of
 * a text by its place, with its fill and its range (XmlSlot); and each media slot's target, the path of a file in the
 * package (XmlSlotMedia). The slots are keyed by the text's digest and its extractor, a boolean here (a code, as
 * Timeback's closed roster of extractors is), and lie in the sealed unit of the text.
 */
const Doc = relation("Doc", { doc: i, digest: i, ext: bool, pkg: i, slots: i }, ["doc"])
const Media = relation("Media", { pkg: i, path: i, md: i }, ["pkg", "path"])
const Slot = relation("Slot", { xml: i, ext: bool, place: i, fill: i, from: i }, [
	"xml",
	"ext",
	"place"
])
const SlotMedia = relation("SlotMedia", { xml: i, ext: bool, place: i, target: i }, [
	"xml",
	"ext",
	"place"
])
const Store = schema(
	"SlotChain",
	[Doc, Media, Slot, SlotMedia],
	[unit.sealed("Pkg", { pkg: i }, "keyed"), unit.sealed("Text", { xml: i, ext: bool }, "keyed")]
)

/** The head row's columns a document's slots are read at. */
interface At {
	readonly digest: TermOf<typeof int4, unknown, unknown>
	readonly ext: TermOf<typeof bool, unknown, unknown>
	readonly pkg: TermOf<typeof int4, unknown, unknown>
	readonly slots: TermOf<typeof int4, unknown, unknown>
}

/**
 * An order a rule may state its three matches in: (slot, target, file), (slot, file, target), (target, slot, file),
 * (target, file, slot), (file, slot, target), (file, target, slot). The chain the read is lowered along is the region's,
 * never the rule's.
 */
const orders = [0, 1, 2, 3, 4, 5] as const
type Order = (typeof orders)[number]

/**
 * A document's media slots, as Timeback's xmlSlotsOf builds them, its matches stated in `order`: each slot of its text
 * whose fill is media, read at the text's digest and its extractor, the slot's target, and the file the target names in
 * the document's package. The text and the package are the head row's, so the slots and Media are each fixed at
 * columns from outside the attachment, and the targets join them.
 */
const slotsOf = (order: Order) => (at: At) =>
	query(Store).rule((r) => {
		const { place, from } = v(Slot, "slot")
		const { target } = v(SlotMedia, "slotMedia")
		const { md } = v(Media, "media")
		const matched = () => {
			switch (order) {
				case 0:
					return r
						.match(Slot, { xml: at.digest, ext: at.ext, place, fill: 0, from })
						.match(SlotMedia, { xml: at.digest, ext: at.ext, place, target })
						.match(Media, { pkg: at.pkg, path: target, md })
				case 1:
					return r
						.match(Slot, { xml: at.digest, ext: at.ext, place, fill: 0, from })
						.match(Media, { pkg: at.pkg, path: target, md })
						.match(SlotMedia, { xml: at.digest, ext: at.ext, place, target })
				case 2:
					return r
						.match(SlotMedia, { xml: at.digest, ext: at.ext, place, target })
						.match(Slot, { xml: at.digest, ext: at.ext, place, fill: 0, from })
						.match(Media, { pkg: at.pkg, path: target, md })
				case 3:
					return r
						.match(SlotMedia, { xml: at.digest, ext: at.ext, place, target })
						.match(Media, { pkg: at.pkg, path: target, md })
						.match(Slot, { xml: at.digest, ext: at.ext, place, fill: 0, from })
				case 4:
					return r
						.match(Media, { pkg: at.pkg, path: target, md })
						.match(Slot, { xml: at.digest, ext: at.ext, place, fill: 0, from })
						.match(SlotMedia, { xml: at.digest, ext: at.ext, place, target })
				case 5:
					return r
						.match(Media, { pkg: at.pkg, path: target, md })
						.match(SlotMedia, { xml: at.digest, ext: at.ext, place, target })
						.match(Slot, { xml: at.digest, ext: at.ext, place, fill: 0, from })
			}
		}
		return matched().where(Logic.gt(at.slots, 0)).find({ place, from, md })
	})

/** A document at the parameter, as Timeback's replyOf reads a reply's head. */
const replyHead = query(Store).rule((r) => {
	const { digest, ext, pkg, slots } = v(Doc, "doc")
	return r
		.match(Doc, { doc: param("doc", i), digest, ext, pkg, slots })
		.find({ digest, ext, pkg, slots })
})

/** The read in each order: the head with its media slots attached (slotsOf). */
const replyReads = Arr.map(orders, (order) => replyHead.attach("media", slotsOf(order), "array"))

/** The schema installed through its first migration, with a reader whose workload's indexes the read earns. */
export const slotChainTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "slot chain",
	fixture: Store,
	programs: Rec.fromEntries(
		Arr.map(replyReads, (read, order) => [`replyRead${String(order)}`, read] as const)
	),
	contexts: [],
	label: "slot_chain",
	ambient: ordinarySession
})

/**
 * A case: the read document's text holds `media` slots, each naming one file of its package, which holds `unread` more
 * files no slot names; `beside` documents of other packages stand beside it, alike; the order its rule states its
 * matches in (Order); and the pg_class state its tables stand in as each load ends (test/support/advice.ts
 * PgClassState).
 */
interface SlotCase {
	readonly media: number
	readonly unread: number
	readonly beside: number
	readonly order: Order
	readonly state: PgClassState
}

export const slotGen: Gen<SlotCase> = (s) => ({
	media: s.draw(int(2, 24)),
	unread: s.draw(int(0, 24)),
	beside: s.draw(int(0, 3)),
	order: s.draw(element(orders)),
	state: s.draw(element(pgClassStates))
})

export type SlotFeature =
	| "one file a slot"
	| "many files"
	| "files no slot names"
	| `its matches in order ${Order}`
	| `its tables ${PgClassState}`

/**
 * The statements storing documents `from` to `to`, document d of package d and text d, each of `media` slots naming
 * files 1 to `media` of its package, which holds `media` + `unread` files.
 */
const stored = (installed: Installed, c: SlotCase, from: number, to: number) => {
	const names = namesOf(installed)
	const docs = `generate_series(${String(from)}, ${String(to)}) AS g(d)`
	const files = `generate_series(1, ${String(c.media)}) AS h(p)`
	const media = String(c.media)
	return [
		`INSERT INTO ${names.table(Doc)} SELECT d, d, true, d, ${media} FROM ${docs}`,
		`INSERT INTO ${names.table(Media)} SELECT d, p, d * 1000 + p FROM ${docs}, generate_series(1, ${String(c.media + c.unread)}) AS h(p)`,
		`INSERT INTO ${names.table(Slot)} SELECT d, true, p, 0, p * 10 FROM ${docs}, ${files}`,
		`INSERT INTO ${names.table(SlotMedia)} SELECT d, true, p, p FROM ${docs}, ${files}`
	]
}

/**
 * The index descents the read's plan may make at `c`'s slots: the document's key once, the text's slots once, and for
 * each slot one probe of its target and one of its file, 2 + 2 × media, linear in the slots, whatever files of the
 * package no slot names: the text's slots are one unit's rows, as the package's files are, and hold more of a key, so
 * they lead, and each target and each file is a key after them. Read from the package's files, every slot was read again
 * beside each file and each target probed per pair, (media + unread) × media.
 */
const slotDescents = (c: SlotCase): number => 2 + 2 * c.media

/**
 * One case in its one transaction, which the case's end rolls back: document 1 and `beside` more stored, the tables
 * stood in the case's pg_class state, and the read of document 1 run under its carried advice once the plan laws hold
 * over it (test/support/advice.ts servedRun): its slots are document 1's, and its plan's index descents
 * (bench/harness/explain.ts descentsOf) are no more than slotDescents.
 */
export const runSlots = (
	installed: Installed,
	connection: CaseConnection,
	c: SlotCase,
	k: Case<SlotFeature>
) =>
	Effect.gen(function* () {
		const session = caseTransaction(connection)
		const names = namesOf(installed)
		const load: StateLoad = {
			tables: [names.table(Doc), names.table(Media), names.table(Slot), names.table(SlotMedia)],
			units: 1 + c.beside,
			load: (from, to) =>
				Effect.forEach(stored(installed, c, from, to), (sql) => connection.query(sql, []), {
					discard: true
				})
		}
		yield* standIn(session, load, c.state)
		const read = yield* servedRead(
			installed,
			fullWorldRole(installed, Store, []),
			replyReads[c.order],
			"the reply"
		)
		const plan = yield* servedRun(session, read, { doc: 1 })
		const descents = planNodes(plan).reduce((sum, n) => sum + descentsOf(n), 0)
		assert.ok(
			descents <= slotDescents(c),
			`${Formatter.format(c)}: the reply's plan made ${String(descents)} index descents at ${String(c.media)} slots, past ${String(slotDescents(c))}\n${read.statement.sql}\n${read.scope.advice}`
		)
		k.note(c.media > 8 ? "many files" : "one file a slot")
		if (c.unread > 0) {
			k.note("files no slot names")
		}
		k.note(`its matches in order ${c.order}`)
		k.note(`its tables ${c.state}`)
	})
