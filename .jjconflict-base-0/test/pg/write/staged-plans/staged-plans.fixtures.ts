/** What staged-plans.test.ts reads: the Timeback-shaped write, its seeded template and its cases. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Effect, Number as EffectNumber } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Crypto, Logic, Num, Type } from "#compiler/public/compute.ts"
import { bool, drawn, generated, natural, sha256 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	counted,
	fin,
	mirrors,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { seededGeneratedTemplate } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

const Ident = str.bytes(128)

/** An item's changes, keyed by item and seq: the edit reads one and states the next. */
const Change = relation(
	"Change",
	{ identifier: Ident, seq: natural, version: natural, hasMetadata: bool, metadataSeq: natural },
	["identifier", "seq"]
)

/** A change's metadata: its JSON value and its count of strings. */
const Metadata = relation(
	"Metadata",
	{ identifier: Ident, seq: natural, strings: drawn(natural), value: str.bytes(8192) },
	["identifier", "seq"]
)

/** Each string of a change's metadata, by its path, keyed by its value's digest, which the host fills. */
const MString = relation.generated(
	"MString",
	{ identifier: Ident, seq: natural, depth: natural, path: str.bytes(128), value: str.bytes(1024) },
	["identifier", "seq", "depth", "path", "valueDigest"],
	(m) => ({ valueDigest: generated(sha256, Crypto.sha256(m.value)) })
)

/** The write's relations, whose tables a call's counted work is read over (staged-call.test.ts). */
export const itemRelations = [Change, Metadata, MString] as const

/**
 * The shape of qti-pie Timeback's metadata write (packages/timeback/src/logins.ts itemsMetadataWrite), as
 * test/unit/write/forming-heap.fixtures.ts states it: items in one unit each, a change mirrored by its metadata where
 * it says so, and the metadata's strings a counted family.
 */
const itemsOf = (name: string) =>
	schema(
		name,
		[...itemRelations],
		[
			unit("Item", { identifier: Ident }, "bulk"),
			mirrors(
				on(
					select(Change, (c) => Logic.and([c.hasMetadata, Logic.eq(c.metadataSeq, c.seq)])),
					"identifier",
					"seq"
				),
				on(Metadata, "identifier", "seq")
			),
			counted(on(MString, "identifier", "seq"), fin(Metadata, "strings"))
		]
	)

/** The metadata write over the schema under `name`: each edit's item's change after the one it read, and its facts. */
export const programsOf = (name: string) => {
	const items = itemsOf(name)
	return {
		edit: ChangeSet.empty(items)
			.insert(
				Change,
				query(items).rule((r) => {
					const edits = r.relation("edits", { identifier: Ident, read: natural })
					const { identifier, read } = v(edits, "edit")
					const before = v(Change, "before")
					const seq = Logic.when(
						Num.within(Num.add(Type.base(read), 1n), 0n, 9_223_372_036_854_775_807n),
						(y) => Type.cast(y, natural),
						read
					)
					return r
						.match(edits, { identifier, read })
						.match(Change, {
							identifier,
							seq: read,
							version: before.version,
							hasMetadata: before.hasMetadata,
							metadataSeq: before.metadataSeq
						})
						.find({
							identifier,
							seq,
							version: before.version,
							hasMetadata: Type.literal(bool, true),
							metadataSeq: seq
						})
				})
			)
			.insertAll({ Metadata: [], MString: [] })
	}
}

/** The served world over the installation's declared name: its one role holds and writes every relation whole. */
export const worldOf = (declared: string) => fullWorld(itemsOf(declared), programsOf(declared), [])

/** The most items one call of the write states: Timeback's widest route (forming-heap.fixtures.ts). */
export const mostItems = 850_000

/**
 * The calls staged-call.test.ts makes, each of its own items: from a size Bind carries to the widest, so its per-item
 * time and memory are read across sizes.
 */
export const callSizes = [20_000, 200_000, 400_000, mostItems] as const

/** The items the template seeds: every call's own, each call's after the calls before it, and the warming call's one. */
const seededItems = EffectNumber.sumAll(callSizes) + 1

/**
 * The CPU the seeded template's open may spend, its install and its seed of `mostItems` changes.
 *
 * @limitKind measured
 * @owner test/pg/write/staged-plans/staged-plans.test.ts
 * @unit CPU milliseconds of one template open
 * @scope one open of the seeded template per member
 * @derivation PENDING: measured on the first green run, twice its observed open
 */
const seededBudget = 160_000

/**
 * The installation, each item's change at seq 0 written once per member by the owner (`seededItems` of them, every
 * call's), every relation analyzed, as a table autovacuum has visited stands: the target every staged read probes.
 */
export const stagedTemplate = seededGeneratedTemplate(
	{
		declaredIn: import.meta,
		name: "staged_plans",
		content: { programs: ["edit"] },
		build: (name) => ({ schema: itemsOf(name), logins: [worldOf(name).server] }),
		ambient: ordinarySession
	},
	(installed) =>
		Effect.gen(function* () {
			const n = namesOf(installed)
			const { session } = yield* Substrate
			const owner = yield* session({ ...ownerSession(), label: "staged plans seed" })
			const column = (f: keyof typeof Change.fields) => n.column(Change, f)
			yield* owner.values(
				`INSERT INTO ${n.table(Change)} (${column("identifier")}, ${column("seq")}, ${column("version")}, ${column("hasMetadata")}, ${column("metadataSeq")}) SELECT g::text, 0, 0, false, 0 FROM pg_catalog.generate_series(1, ${String(seededItems)}) AS g`,
				[]
			)
			yield* owner.values(`ANALYZE ${n.table(Change)}`, [])
		}),
	seededBudget
)

/** A case: whether the flight's advice is in force or none is (PlanetScale's), and the order its stages' sizes come in. */
export interface StagedCase {
	readonly advice: "carried" | "absent"
	readonly order: "ascending" | "descending"
}

export const stagedCaseGen: Gen<StagedCase> = (s) => ({
	advice: s.draw(element(["carried", "absent"] as const)),
	order: s.draw(element(["ascending", "descending"] as const))
})
