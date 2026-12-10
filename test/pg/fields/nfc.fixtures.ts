/**
 * What nfc.test.ts reads: texts drawn where Unicode Normalization Form C turns, and a schema of one relation holding a
 * text of an ASCII pattern, free texts and a text PostgreSQL generates from two of them.
 */

import { codePoints } from "@bjornpagen/grizzle-text/text"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { array, codePoint, element, type Gen, map, weighted } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import {
	Array as Arr,
	Effect,
	Formatter,
	Layer,
	Number as Num,
	Result,
	String as Str
} from "effect"
import { Db } from "#adapter/public/db.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Text } from "#compiler/public/compute.ts"
import { generated, natural, variant } from "#compiler/public/fields.ts"
import { param, query, v as variable } from "#compiler/public/query.ts"
import { closed, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { servedGenerated } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * The scalars a text's NFC turns on: ASCII and Latin letters, which every text below U+0300 is in NFC over; the
 * combining marks of U+0300-U+036F, which compose with a letter before them or reorder among themselves by their
 * classes; precomposed letters, which a mark after them may compose with again; Hangul's conjoining jamo, a leading
 * consonant, a vowel and a trailing consonant, which compose into a syllable, and its precomposed syllables, which a
 * trailing jamo composes with; and the singletons NFC never holds, each replaced by another scalar (U+0340, U+0341,
 * U+0343, U+0374, U+037E, U+0387, U+1F71, U+2000, U+2001, U+2126, U+212A, U+212B, U+F900, U+FA10).
 */
const scalar: Gen<string> = weighted([
	[2, codePoint(0x61, 0x7a)],
	[1, codePoint(0xc0, 0xff)],
	[3, codePoint(0x03_00, 0x03_6f)],
	[1, element(["\u00e9", "\u00c5", "\u1e69", "\u01d5"])],
	[2, codePoint(0x11_00, 0x11_12)],
	[2, codePoint(0x11_61, 0x11_75)],
	[2, codePoint(0x11_a8, 0x11_c2)],
	[1, codePoint(0xac_00, 0xd7_a3)],
	[
		2,
		element([
			"\u0340",
			"\u0341",
			"\u0343",
			"\u0374",
			"\u037e",
			"\u0387",
			"\u1f71",
			"\u2000",
			"\u2001",
			"\u2126",
			"\u212a",
			"\u212b",
			"\uf900",
			"\ufa10"
		])
	]
])

/** A text of up to six of those scalars, the empty text among them. */
const text: Gen<string> = map(array(scalar, { min: 0, max: 6 }), Arr.join(""))

/** A batch of texts, sent to PostgreSQL in one recordset. */
export const textBatch: Gen<ReadonlyArray<string>> = array(text, { min: 1, max: 64 })

/** What a case of the agreement notes it reached. */
export const agreementFeatures = [
	"a text in no NFC",
	"a text in NFC past U+0300",
	"a singleton",
	"conjoining jamo"
] as const satisfies ReadonlyArray<Reached<AgreementFeature>>

export type AgreementFeature =
	| "a text in no NFC"
	| "a text in NFC past U+0300"
	| "a singleton"
	| "conjoining jamo"

/** The singletons the scalars draw, each a code point NFC replaces by another. */
const singletons: ReadonlySet<number> = new Set([
	0x03_40, 0x03_41, 0x03_43, 0x03_74, 0x03_7e, 0x03_87, 0x1f_71, 0x20_00, 0x20_01, 0x21_26, 0x21_2a,
	0x21_2b, 0xf9_00, 0xfa_10
])

/** Whether a code point is a leading conjoining jamo, a consonant, or a vowel jamo. */
const leadingJamo = Num.between({ minimum: 0x11_00, maximum: 0x11_12 })
const vowelJamo = Num.between({ minimum: 0x11_61, maximum: 0x11_75 })

/** The features a text and its verdict reach. */
export const agreementFeaturesOf = (t: string, nfc: boolean): ReadonlyArray<AgreementFeature> => {
	const points = codePoints(t)
	return [
		...(nfc ? [] : ["a text in no NFC" as const]),
		...(nfc && Arr.some(points, (p) => p >= 0x3_00) ? ["a text in NFC past U+0300" as const] : []),
		...(Arr.some(points, (p) => singletons.has(p)) ? ["a singleton" as const] : []),
		...(Arr.some(points, (p, i) => leadingJamo(p) && vowelJamo(points[i + 1] ?? 0))
			? ["conjoining jamo" as const]
			: [])
	]
}

/** The recordset each text of a batch is sent in, by its position. */
export const batchSource = "jsonb_to_recordset($1::text::jsonb) AS r(ord int4, v text)"

/** A batch as its recordset's one parameter. */
export const batchPayload = (batch: ReadonlyArray<string>): string =>
	jsonText(Arr.map(batch, (v, ord) => ({ ord, v })))

/** An ASCII code: a language whose every member is in NFC, so its column carries no NFC CHECK. */
const Code = str.regex("^[a-z0-9_]{1,16}$")

/** A free text: every text, a column of which carries the NFC CHECK. */
const Free = str.regex("^.*$", "su")

/** A free text within 64 bytes, which a query concatenates within PostgreSQL's allocation bound. */
const Short = str.and(str.bytes(64), Free)

const nfcSchemaOf = (name: string) => {
	const Doc = relation.generated(
		"Doc",
		{ id: natural, code: Code, title: Free, head: Free, tail: Free },
		["id"],
		(row) => ({ joined: generated(Free, Text.concat(row.head, row.tail)) })
	)
	const Src = relation("Src", { id: natural, code: Code, a: Short, b: Short }, ["id"])
	const Kind = closed.unordered("Kind", ["note", "tag"])
	const Body = variant("Body", Kind, { note: { text: Free }, tag: { code: Code } })
	const Note = relation("Note", { id: natural, body: Body }, ["id"])
	const level = schema(name, [Doc, Src, Kind, Body, Note], [])
	const programs = {
		write: ChangeSet.empty(level).insert(Doc, []),
		seed: ChangeSet.empty(level).insert(Src, []),
		copy: ChangeSet.empty(level).insert(
			Doc,
			query(level).rule((r) => {
				const id = param("id", natural)
				const { code, a, b } = variable(Src, "s")
				return r
					.match(Src, { id, code, a, b })
					.find({ id, code, title: Text.concat(a, b), head: a, tail: a })
			})
		)
	}
	const world = fullWorld(level, programs, [])
	return { level, world }
}

const nfcVersion = (name: string) => {
	const { level, world } = nfcSchemaOf(name)
	return { schema: level, logins: [world.server] }
}

/** The witness's cases: the installation's CHECKs, a direct writer's row, and a write through grizzle. */
export type NfcWitness =
	| { readonly kind: "checks" }
	| { readonly kind: "direct"; readonly title: string; readonly admitted: boolean }
	| { readonly kind: "computed"; readonly head: string; readonly tail: string }
	| { readonly kind: "query"; readonly a: string; readonly b: string }

const nfcWitnesses: Arr.NonEmptyReadonlyArray<NfcWitness> = [
	{ kind: "checks" },
	{ kind: "direct", title: "e\u0301", admitted: false },
	{ kind: "direct", title: "\u00e9", admitted: true },
	{ kind: "computed", head: "e", tail: "\u0301" },
	{ kind: "query", a: "e", b: "\u0301" }
]

/** A case of the witness: one of its cases. */
export const nfcWitnessGen: Gen<NfcWitness> = (source) => source.draw(element(nfcWitnesses))

export type WitnessFeature =
	| "the free texts checked and the code not"
	| "a decomposed title refused by its CHECK"
	| "a composed title admitted"
	| "a generated text in no NFC refused at its field"
	| "a query's text in no NFC refused at its field"

export const witnessFeatures = [
	"the free texts checked and the code not",
	"a decomposed title refused by its CHECK",
	"a composed title admitted",
	"a generated text in no NFC refused at its field",
	"a query's text in no NFC refused at its field"
] as const satisfies ReadonlyArray<Reached<WitnessFeature>>

/** The fields of Doc whose columns carry an NFC CHECK: its free texts, the one PostgreSQL generates among them. */
const checkedFields = ["head", "joined", "tail", "title"] as const

/**
 * One witness case over the schema, installed as `grizzle generate` drafts it:
 * - checks: Doc's table holds the NFC CHECK of each free text, by the naming door's nfcCheck, and none of its code,
 *   whose ASCII language is proved in NFC, nor its id; Note's table holds the NFC CHECK of its variant body, whose note
 *   arm holds a free text, and the variant's domain CHECK holds no NFC term;
 * - direct: the owner, a direct writer, inserts a row whose title is decomposed e acute, e and U+0301, refused by a CHECK (23514), or
 *   composed e acute, U+00E9, admitted;
 * - computed: grizzle writes a Doc whose head and tail are each in NFC and whose joined, their concatenation PostgreSQL
 *   generates, is in none, refused as textNotNfc at Doc.joined by its column's CHECK;
 * - query: grizzle writes a Src whose a and b are each in NFC, then copies it into Doc by a query whose title is their
 *   concatenation, in none, refused as textNotNfc at Doc.title by its column's CHECK.
 */
export const witnessCase = (w: NfcWitness, c: Case<WitnessFeature>) =>
	Effect.gen(function* () {
		const generatedSchema = yield* installGenerated(nfcVersion, {
			label: "nfc_checks",
			ambient: ordinarySession
		})
		const names = generatedSchema.installed.names
		const table = names.relation("Doc")
		const qualified = `${quoteIdent(table.schema)}.${quoteIdent(table.name)}`
		const owner = yield* Substrate.pipe(
			Effect.flatMap((s) => s.session({ ...ownerSession(), label: "nfc direct writer" }))
		)
		switch (w.kind) {
			case "checks": {
				const rows = yield* owner.values(
					`SELECT conname::text FROM pg_catalog.pg_constraint WHERE conrelid = '${qualified}'::regclass AND contype = 'c'`,
					[]
				)
				const held = new Set(Arr.map(rows, (r) => String(r[0])))
				for (const field of checkedFields) {
					assert.ok(
						held.has(identifierOf(identity.nfcCheck("Doc", field))),
						`Doc.${field}, a free text, carries its NFC CHECK`
					)
				}
				for (const field of ["code", "id"]) {
					assert.ok(
						!held.has(identifierOf(identity.nfcCheck("Doc", field))),
						`Doc.${field} carries no NFC CHECK`
					)
				}
				const noteRows = yield* owner.values(
					`SELECT conname::text FROM pg_catalog.pg_constraint WHERE conrelid = '${quoteIdent(names.relation("Note").schema)}.${quoteIdent(names.relation("Note").name)}'::regclass AND contype = 'c'`,
					[]
				)
				const notes = new Set(Arr.map(noteRows, (r) => String(r[0])))
				assert.ok(
					notes.has(identifierOf(identity.nfcCheck("Note", "body"))),
					"Note.body, a variant whose note arm holds a free text, carries its NFC CHECK"
				)
				const domainChecks = yield* owner.values(
					`SELECT pg_catalog.pg_get_constraintdef(k.oid) FROM pg_catalog.pg_constraint AS k JOIN pg_catalog.pg_attribute AS a ON k.contypid = a.atttypid WHERE a.attrelid = '${quoteIdent(names.relation("Note").schema)}.${quoteIdent(names.relation("Note").name)}'::regclass AND a.attname = '${names.column("Note", "body")}'`,
					[]
				)
				assert.ok(domainChecks.length > 0, "Note.body's variant domain holds its CHECK")
				for (const [definition] of domainChecks) {
					assert.ok(
						!Str.includes("is_normalized")(String(definition)),
						"the variant's domain CHECK holds no NFC term, which a read's cast would evaluate"
					)
				}
				c.note("the free texts checked and the code not")
				return
			}
			case "direct": {
				const column = (field: string) => quoteIdent(names.column("Doc", field))
				const written = yield* Effect.result(
					owner.query(
						`INSERT INTO ${qualified} (${column("id")}, ${column("code")}, ${column("title")}, ${column("head")}, ${column("tail")}) VALUES (1, 'ab', $1::text, 'x', 'y')`,
						[w.title]
					)
				)
				if (Result.isFailure(written)) {
					assert.equal(
						pgErrorFields(written.failure)?.code,
						sqlstates.checkViolation,
						"a decomposed title is refused by a CHECK (23514)"
					)
					assert.ok(!w.admitted, "a composed title is admitted")
					c.note("a decomposed title refused by its CHECK")
					return
				}
				assert.ok(w.admitted, "a decomposed title is refused")
				c.note("a composed title admitted")
				return
			}
			case "computed":
			case "query": {
				const { world } = nfcSchemaOf(generatedSchema.installed.declared)
				const served = servedGenerated(generatedSchema, world.server)
				const context = yield* Layer.build(served.layer)
				const db = yield* Db.open(served.login.roles.app, {}).pipe(Effect.provideContext(context))
				const answer =
					w.kind === "computed"
						? yield* db.workload.write
								.once({
									params: {},
									facts: {
										insert: {
											Doc: [{ id: 1n, code: "ab", title: "t", head: w.head, tail: w.tail }]
										}
									}
								})
								.pipe(writeAnswerOf, Effect.result)
						: yield* db.workload.seed
								.once({
									params: {},
									facts: { insert: { Src: [{ id: 1n, code: "ab", a: w.a, b: w.b }] } }
								})
								.pipe(
									Effect.andThen(db.workload.copy.once({ params: { id: 1n }, facts: {} })),
									writeAnswerOf,
									Effect.result
								)
				const field = w.kind === "computed" ? "joined" : "title"
				const shown = Formatter.format(answer)
				assert.ok(
					Result.isFailure(answer) &&
						Str.includes("textNotNfc")(shown) &&
						Str.includes(`"relation":"Doc","field":"${field}"`)(shown),
					`a text in no NFC is refused as textNotNfc at Doc.${field}: ${shown}`
				)
				c.note(
					w.kind === "computed"
						? "a generated text in no NFC refused at its field"
						: "a query's text in no NFC refused at its field"
				)
				return
			}
		}
	})
