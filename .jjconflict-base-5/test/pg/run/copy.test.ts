/**
 * A load's COPY on PostgreSQL 19 (lane LOAD-COPY): the PGCOPY binary stream packages/run's kit.copy writes for a
 * load's documents, COPYed by the runtime's own COPY (layers.ts copyInOf) into a stage laid out as Lower.LoadStage lays
 * one out (`__o int8, __document int4, __settled bool`, a text, an enumeration's code, a sum's tag's code and one array
 * per arm field, of int2, int4, int8, float8 and text elements), is exactly what the stage then holds: each row
 * numbered in stream order and by its document, unsettled, each scalar its value, each code its handle's, and each arm
 * field's array one element where the row's sum is in that arm and empty otherwise, its lower bound 1.
 *
 * Oracle: PostgreSQL's own reading of the stream (COPY ... FROM STDIN (FORMAT binary), read back by its text output),
 * against the documents as drawn.
 *
 * Features: documents of no row, rows in each arm (one with fields of each element type, one with none), and a
 * row repeated across two documents (two documents' rows, never refused).
 */

import { kit } from "@bjornpagen/grizzle-run"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { array, element, type Gen, int } from "@bjornpagen/testing/gen"
import { bootstrapSuperuser } from "@bjornpagen/testing/pg"
import { type Case, property } from "@bjornpagen/testing/property"
import {
	Database,
	type PgMember,
	Template,
	type TemplateDatabase
} from "@bjornpagen/testing/resources"
import { Array as Arr, Effect } from "effect"
import * as Pg from "pg"
import { copyInOf } from "#run/layers.ts"

/**
 * The CPU a worker may spend building the stage's template: one CREATE TABLE.
 *
 * @limitKind provisional
 * @owner the runtime's PostgreSQL tests (test/pg/run)
 * @unit milliseconds of CPU
 * @scope one template build of the stage on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 10_000

/** The stage, as Lower.LoadStage lays out one of an input (t text, kind Kind, shape Shape). */
const stageDdl = `CREATE UNLOGGED TABLE stage (
	__xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
	__o int8 NOT NULL, __document int4 NOT NULL, __settled bool NOT NULL,
	t text NOT NULL, kind int2 NOT NULL,
	c__0 int2 NOT NULL, c__1 float8[] NOT NULL, c__2 int4[] NOT NULL, c__3 int8[] NOT NULL, c__4 text[] NOT NULL,
	c__5 int2[] NOT NULL,
	PRIMARY KEY (__xact, __o))`

const copyStatement =
	"COPY stage (__o, __document, __settled, t, kind, c__0, c__1, c__2, c__3, c__4, c__5) FROM STDIN (FORMAT binary)"

const installed = Template.database({
	declaredIn: import.meta,
	name: "load-copy-stage",
	content: "one stage of a load's COPY, empty",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.acquireUseRelease(
			Effect.promise(() => superuserClient(target.member, target.name)),
			(client) => Effect.promise(() => client.query(stageDdl)),
			(client) => Effect.promise(() => client.end())
		)
})

/** A connected session of the member's bootstrap superuser over its socket, in `database`. */
const superuserClient = (member: PgMember, database: string): Promise<Pg.Client> => {
	const client = new Pg.Client({
		host: member.socket,
		port: member.port,
		user: bootstrapSuperuser(),
		database
	})
	return client.connect().then(() => client)
}

/** An enumeration's live handles by their codes (a retired code 1 left out). */
const kindCodes = { draft: 0, published: 2 } as const
type Kind = keyof typeof kindCodes

/** A sum's tags' codes, and its arms. */
const shapeCodes = { Circle: 0, Square: 1, Tagged: 2, Kinded: 3, Dot: 4 } as const
type Shape =
	| { readonly tag: "Circle"; readonly radius: number }
	| { readonly tag: "Square"; readonly side: number }
	| { readonly tag: "Tagged"; readonly id: bigint; readonly label: string }
	| { readonly tag: "Kinded"; readonly kind: Kind }
	| { readonly tag: "Dot" }

interface Row {
	readonly t: string
	readonly kind: Kind
	readonly shape: Shape
}

const labels = ["", "a", 'q"uote', "c,omma", "back\\slash", "é", "{x}", "NULL"] as const

const kindGen: Gen<Kind> = element(["draft", "published"] as const)

const shapeGen: Gen<Shape> = (source) => {
	switch (source.draw(int(0, 4))) {
		case 0:
			return { tag: "Circle", radius: source.draw(int(-40, 40)) / 4 }
		case 1:
			return { tag: "Square", side: source.draw(int(-2_147_483_648, 2_147_483_647)) }
		case 2:
			return {
				tag: "Tagged",
				id: BigInt(source.draw(int(-1_000_000, 1_000_000))) * 9_223_372_036_853n,
				label: source.draw(element(labels))
			}
		case 3:
			return { tag: "Kinded", kind: source.draw(kindGen) }
		default:
			return { tag: "Dot" }
	}
}

/** A document's rows: distinct by their text (a relation input is a set). */
const documentGen: Gen<ReadonlyArray<Row>> = (source) =>
	Arr.map(source.draw(array(int(0, 0), { min: 0, max: 4 })), (_, i) => ({
		t: `r${i}`,
		kind: source.draw(kindGen),
		shape: source.draw(shapeGen)
	}))

/** Documents, the last sometimes the first again (the same rows in two documents). */
const documentsGen: Gen<ReadonlyArray<ReadonlyArray<Row>>> = (source) => {
	const documents = source.draw(array(documentGen, { min: 1, max: 4 }))
	return source.draw(int(0, 2)) === 0 ? Arr.append(documents, documents[0] ?? []) : documents
}

/** The stage's rows' text forms, as the stream should leave them, in `__o` order. */
const expected = (
	documents: ReadonlyArray<ReadonlyArray<Row>>
): ReadonlyArray<ReadonlyArray<string>> => {
	const arrayText = <A>(held: ReadonlyArray<A>, text: (a: A) => string): string =>
		`{${Arr.join(Arr.map(held, text), ",")}}`
	let o = 0
	return Arr.flatMap(documents, (rows, d) =>
		Arr.map(rows, (row) => {
			o += 1
			const s = row.shape
			return [
				String(o),
				String(d + 1),
				"false",
				row.t,
				String(kindCodes[row.kind]),
				String(shapeCodes[s.tag]),
				arrayText(s.tag === "Circle" ? [s.radius] : [], String),
				arrayText(s.tag === "Square" ? [s.side] : [], String),
				arrayText(s.tag === "Tagged" ? [s.id] : [], String),
				s.tag === "Tagged" ? "1" : "0",
				s.tag === "Tagged" ? s.label : "",
				s.tag === "Tagged" ? "1" : "0",
				arrayText(s.tag === "Kinded" ? [kindCodes[s.kind]] : [], String)
			]
		})
	)
}

/** The stream kit.copy writes: each cell as the generated encoder states it (Emit.Codecs copyEncoder). */
const streamOf = (documents: ReadonlyArray<ReadonlyArray<Row>>) =>
	kit.copy(
		documents,
		(d) => d,
		["rows"],
		4096,
		(e: Row, c, q) => [
			c.text(e.t, 64, [...q, "t"]),
			c.handle(e.kind, kindCodes, [...q, "kind"]),
			c.handle(e.shape.tag, shapeCodes, [...q, "shape", "tag"]),
			c.armField(e.shape, "Circle", 701, (a, k) => k.float8(a.radius, [...q, "shape", "radius"])),
			c.armField(e.shape, "Square", 23, (a, k) => k.int4(a.side, [...q, "shape", "side"])),
			c.armField(e.shape, "Tagged", 20, (a, k) => k.int8(a.id, [...q, "shape", "id"])),
			c.armField(e.shape, "Tagged", 25, (a, k) => k.text(a.label, 64, [...q, "shape", "label"])),
			c.armField(e.shape, "Kinded", 21, (a, k) =>
				k.handle(a.kind, kindCodes, [...q, "shape", "kind"])
			)
		]
	)

type Feature =
	| "a document of no row"
	| "a row in an arm of fields"
	| "a row in an arm of no field"
	| "a text element"
	| "an enumeration's element"
	| "the same rows in two documents"

export const whatALoadsCopyWritesIsWhatItsStageHolds = property.explore(documentsGen, {
	needs: { db: Database.fresh(installed) },
	situations: [
		"a document of no row",
		"a row in an arm of fields",
		"a row in an arm of no field",
		"a text element",
		"an enumeration's element",
		"the same rows in two documents"
	] satisfies ReadonlyArray<Reached<Feature>>,
	check:
		({ db }, c: Case<Feature>) =>
		(documents) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const client = yield* Effect.acquireRelease(
						Effect.promise(() => superuserClient(clone.member, clone.name)),
						(cl) => Effect.promise(() => cl.end())
					)
					const stream = streamOf(documents)
					assert.equal(stream.tag, "Encoded", "distinct rows of each document stream")
					if (stream.tag !== "Encoded") {
						return
					}
					yield* Effect.promise(() => client.query("BEGIN"))
					yield* Effect.orDie(copyInOf(client)(copyStatement, stream.value))
					const read = yield* Effect.promise(() =>
						client.query<Array<string>>({
							text: `SELECT __o::text, __document::text, __settled::text, t, kind::text, c__0::text, c__1::text,
								c__2::text, c__3::text, cardinality(c__4)::text, coalesce(c__4[1], ''), coalesce(array_lower(c__4, 1), 0)::text,
								c__5::text
								FROM stage AS s WHERE s.__xact = pg_current_xact_id() ORDER BY s.__o`,
							rowMode: "array"
						})
					)
					yield* Effect.promise(() => client.query("ROLLBACK"))
					assert.deepEqual<ReadonlyArray<ReadonlyArray<string>>>(
						read.rows,
						expected(documents),
						"the stage holds exactly the stream's rows"
					)
					const rows = Arr.flatten(documents)
					if (Arr.some(documents, (d) => d.length === 0)) {
						c.note("a document of no row")
					}
					if (Arr.some(rows, (r) => r.shape.tag !== "Dot")) {
						c.note("a row in an arm of fields")
					}
					if (Arr.some(rows, (r) => r.shape.tag === "Dot")) {
						c.note("a row in an arm of no field")
					}
					if (Arr.some(rows, (r) => r.shape.tag === "Tagged")) {
						c.note("a text element")
					}
					if (Arr.some(rows, (r) => r.shape.tag === "Kinded")) {
						c.note("an enumeration's element")
					}
					const first = documents[0] ?? []
					if (
						documents.length > 1 &&
						Arr.isReadonlyArrayNonEmpty(first) &&
						documents[documents.length - 1] === first
					) {
						c.note("the same rows in two documents")
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "PostgreSQL's own reading of the binary stream, against the documents as drawn"
	},
	kept: [],
	kills: [
		{
			file: "packages/run/src/wire.ts",
			original: "v.setInt32(16, 1)",
			replacement: "v.setInt32(16, 0)",
			why: "An array written at lower bound 0 is read as [0:0]={x}, not the stage's {x}."
		},
		{
			file: "packages/run/src/kit.ts",
			original: "wire.writeArray(inArm(value, tag) ? [element(value, c)] : [], oid)",
			replacement:
				"wire.writeArray(inArm(value, tag) ? [element(value, c)] : [element(value, c)], oid)",
			why: "An arm field written outside its arm holds a value the row's sum does not."
		},
		{
			file: "packages/run/src/kit.ts",
			original: "const ordinal = wire.writeInt4(d + 1)",
			replacement: "const ordinal = wire.writeInt4(d)",
			why: "A document numbered from 0 pairs every refused row with the document before it."
		}
	]
})
