/** What the property of unlocked-probe.test.ts reads: its schema and template, its space, and each case's run. */

import { array, element, type Gen, subset } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Data, Effect, Formatter, Option } from "effect"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { int4 } from "#compiler/public/fields.ts"
import { contained, on, relation, schema } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { attempt, refusalOf } from "#test/support/substrate.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** Content: a document of a package at a path, immutable, as qti-pie's sealed qti.document is. */
const Doc = relation("Doc", { package: int4, path: int4 }, ["package", "path"])
/** A writer's place at a document, as metis's ledger.member_place is: each concurrent start writes its own. */
const Place = relation("Place", { writer: int4, package: int4, path: int4 }, [
	"writer",
	"package",
	"path"
])

/** Every Place in the Doc it names: a plain containment into the target's primary key, a target no write changes. */
const Unlocked = schema(
	"UnlockedProbe",
	[Doc, Place],
	[contained(on(Place, "package", "path"), on(Doc, "package", "path"))]
)

export const unlockedTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "unlocked probe",
	content: { schema: Unlocked.name, logins: [] },
	versions: [{ schema: Unlocked, declarations: noDeclarations }],
	options: {
		label: "unlocked_probe",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})

/** A document's place: package 1 or 2, path 0 to 2. */
interface At {
	readonly package: number
	readonly path: number
}

const places: Arr.NonEmptyReadonlyArray<At> = [
	{ package: 1, path: 0 },
	{ package: 1, path: 1 },
	{ package: 1, path: 2 },
	{ package: 2, path: 0 },
	{ package: 2, path: 1 },
	{ package: 2, path: 2 }
]

/** A case: the documents stored first, then each concurrent writer's places, every writer's transaction open at once. */
interface Burst {
	readonly docs: ReadonlyArray<At>
	readonly writers: ReadonlyArray<ReadonlyArray<At>>
}

const sameAt = (a: At, b: At): boolean => a.package === b.package && a.path === b.path

/** A writer's places, each once, mostly at the first place so writers meet at one document. */
const writerGen: Gen<ReadonlyArray<At>> = (s) =>
	Arr.dedupeWith(s.draw(array(element([places[0], ...places]), { min: 1, max: 3 })), sameAt)

export const space: Gen<Burst> = (s) => ({
	docs: s.draw(subset(places, { min: 0, max: places.length })),
	writers: s.draw(array(writerGen, { min: 2, max: 4 }))
})

export type UnlockedFeature =
	| "writers at one document"
	| "a writer refused by the containment"
	| "every writer committed"

class Disagreed extends Data.TaggedError("Disagreed")<{ readonly message: string }> {}

/**
 * One case. The containment is held by its row probes, no foreign key of it installed. The documents are committed;
 * then every writer begins READ COMMITTED, inserts its places, and runs SET CONSTRAINTS ALL IMMEDIATE, which judges
 * them, every writer's transaction open at once; then each commits where its judging refused nothing. Oracle: a
 * writer is refused exactly when it names a document not stored, under 23503 and the containment's law; and no
 * writer locks a document, in flight or after its COMMIT: every Doc tuple's xmax stays 0, where a foreign key's
 * check of each Place locked it FOR KEY SHARE (ri_FastPathCheck), two writers' locks one MultiXact.
 */
export const runUnlocked = (
	installed: Installed,
	owner: RawSession,
	writers: ReadonlyArray<RawSession>,
	burst: Burst,
	c: Case<UnlockedFeature>
) =>
	Effect.gen(function* () {
		const installation = installed.installation
		const names = namesOf(installed)
		const where = `in ${Formatter.format(burst)}`
		const law = Arr.findFirst(
			installation.laws.theory.laws,
			(l) => l.detail.kind === "containment" && l.detail.from.relation === "Place"
		).pipe(Option.getOrThrow)
		const native = Arr.some(
			installation.laws.natives,
			(n) => n.object.kind === "ForeignKey" && Arr.some(n.object.lawIds, (l) => l === law.id)
		)
		const held = Arr.findFirst(installation.laws.rules, (r) => r.law.id === law.id)
		if (native || Option.isNone(held) || held.value.holder !== "rows") {
			return yield* new Disagreed({
				message: `the containment into Doc is held ${native ? "by its foreign key" : "by no row probe"}, where its row probes hold it unlocked`
			})
		}
		const doc = names.table(Doc)
		const place = names.table(Place)
		const column = (r: typeof Doc | typeof Place, f: "writer" | "package" | "path") =>
			names.column(r, f as never)
		if (burst.docs.length > 0) {
			const stored = yield* attempt(owner, [
				`INSERT INTO ${doc} (${column(Doc, "package")}, ${column(Doc, "path")}) VALUES ${Arr.join(
					Arr.map(burst.docs, (d) => `(${d.package}, ${d.path})`),
					", "
				)}`
			])
			if (stored.kind !== "committed") {
				return yield* new Disagreed({ message: `the documents were refused ${where}` })
			}
		}
		/** Every document tuple's xmax that is not 0: a lock or a delete of it. */
		const locked = Effect.map(
			owner.values(`SELECT ${column(Doc, "package")}::text, ${column(Doc, "path")}::text, xmax::text FROM ${doc} WHERE xmax::text <> '0'`, []),
			(rows) => Arr.map(rows, (r) => Arr.join(Arr.map(r, String), ","))
		)
		const verdicts: Array<Option.Option<{ readonly code: string; readonly constraint: string | undefined; readonly table: string | undefined }>> = []
		for (const [i, rows] of burst.writers.entries()) {
			const session = Arr.getUnsafe(writers, i)
			yield* session.begin
			const refused = yield* refusalOf(
				session
					.query(
						`INSERT INTO ${place} (${column(Place, "writer")}, ${column(Place, "package")}, ${column(Place, "path")}) VALUES ${Arr.join(
							Arr.map(rows, (r) => `(${i}, ${r.package}, ${r.path})`),
							", "
						)}`,
						[]
					)
					.pipe(Effect.andThen(session.query("SET CONSTRAINTS ALL IMMEDIATE", [])))
			)
			verdicts.push(
				Option.map(refused, (f) => ({
					code: f.code,
					constraint: f.constraint,
					table: Option.getOrUndefined(f.table)
				}))
			)
		}
		const inFlight = yield* locked
		for (const [i, verdict] of verdicts.entries()) {
			const session = Arr.getUnsafe(writers, i)
			yield* Option.isSome(verdict) ? session.rollback : session.commit
		}
		const after = yield* locked
		if (inFlight.length > 0 || after.length > 0) {
			return yield* new Disagreed({
				message: `writers locked documents ${Formatter.format({ inFlight, after })} ${where}`
			})
		}
		for (const [i, verdict] of verdicts.entries()) {
			const rows = Arr.getUnsafe(burst.writers, i)
			const missing = Arr.some(rows, (r) => !Arr.some(burst.docs, (d) => sameAt(d, r)))
			if (Option.isNone(verdict)) {
				if (missing) {
					return yield* new Disagreed({
						message: `writer ${i} named a document not stored and committed ${where}`
					})
				}
				continue
			}
			const { code, constraint, table } = verdict.value
			const relation = Arr.findFirst(
				["Doc", "Place"] as const,
				(r) => installation.names.relation(r).name === table
			)
			const laws =
				constraint === undefined || Option.isNone(relation)
					? []
					: (lawsOfConstraint(
							installation.constraintToLaw,
							{ kind: "table", name: installation.names.relation(relation.value).name },
							constraint
						) ?? [])
			if (!missing || code !== "23503" || !Arr.some(laws, (l) => l === law.id)) {
				return yield* new Disagreed({
					message: `writer ${i} refused with ${code} ${constraint ?? "naming no constraint"} on ${table ?? "no table"}, naming ${missing ? "a missing document" : "stored documents"}, ${where}`
				})
			}
			c.note("a writer refused by the containment")
		}
		if (Arr.every(verdicts, Option.isNone)) {
			c.note("every writer committed")
		}
		const named = Arr.flatMap(burst.writers, (rows) => rows)
		if (Arr.some(named, (a, i) => Arr.some(named, (b, j) => i !== j && sameAt(a, b)))) {
			c.note("writers at one document")
		}
	})
