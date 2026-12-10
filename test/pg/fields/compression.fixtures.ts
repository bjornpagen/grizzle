/** What the property of compression.test.ts reads: its schema, the template it installs, and its space. */

import { element, finite } from "@bjornpagen/testing/gen"
import { compileInstallation } from "#compiler/program/install.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import {
	bool,
	bytea,
	cidr,
	date,
	domain,
	float4,
	float8,
	inet,
	int2,
	int4,
	int8,
	money,
	numeric,
	sha256,
	uuid
} from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { check, derived, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { migratedTemplate, noPlaceholders } from "#test/support/install-migrate.ts"
import { fullWorldTemplate } from "#test/support/installed.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"

/** A text of no byte bound: a document. */
const Document = str.regex("^.*$", "su")

const gradeKey = Symbol("Grade")
const tokenKey = Symbol("Token")
const titleKey = Symbol("Title")

/** A grade, a domain over int4, which PostgreSQL stores plain. */
const Grade = domain(gradeKey, "Grade", int4, (g) => Logic.and([Logic.ge(g, 0), Logic.le(g, 12)]))

/** A token's id, a domain over uuid, which PostgreSQL stores plain. */
const Token = domain(tokenKey, "Token", uuid)

/** A title, a domain over a text, which PostgreSQL may compress. */
const Title = domain(titleKey, "Title", Document, (t) => Logic.ge(Text.charLength(t), 1))

/** A key, then a field of each stored type: the plain ones and the ones PostgreSQL may compress, a domain of each. */
export const Kinds = relation(
	"Kinds",
	{
		id: int4,
		small: int2,
		big: int8,
		single: float4,
		double: float8,
		cash: money,
		flag: bool,
		token: Token,
		day: date,
		grade: Grade,
		amount: numeric,
		address: inet,
		network: cidr,
		blob: bytea,
		digest: sha256,
		title: Title,
		body: Document
	},
	["id"]
)

/** A document store's relation: a canonical text keyed by its id. */
export const Doc = relation("Doc", { id: int4, body: Document }, ["id"])

const Compressed = schema("Compressed", [Kinds, Doc], [])

/** Compressed installed as `grizzle generate` drafts it, once per member: the template every case's transaction reads. */
export const compressedTemplate = fullWorldTemplate({
	declaredIn: import.meta,
	name: "compression",
	fixture: Compressed,
	programs: {},
	contexts: [],
	label: "compression",
	ambient: ordinarySession
})

/** The default_toast_compression a writing session holds, each a server's setting grizzle does not choose. */
export const sessionDefaults = ["pglz", "lz4"] as const
export type SessionDefault = (typeof sessionDefaults)[number]

/** A case: the session's default compression. */
export const space = finite((source): SessionDefault => source.draw(element(sessionDefaults)))

/** A document's notes, each of a kind, keyed by the document and its place. */
const Note = relation("Note", { doc: int4, at: int4, kind: int4, body: Document }, ["doc", "at"])

const Notes = schema("compressed_judged", [Note], [unit("NoteDocument", { doc: int4 }, "keyed")])

/** The notes of kind 1, which a rule over a query judges. */
const firstKind = derived(
	"FirstKind",
	query(Notes).rule((r) => {
		const { doc, at, body } = v(Note, "n")
		return r.match(Note, { doc, at, kind: 1, body }).find({ doc, at, body })
	})
)

/** The notes of kind 2 by document and place, stored at the document's unit: a stored derived relation's table, made
 * by CREATE TABLE ... AS, holding a text. */
const kept = derived(
	"Kept",
	query(Notes).rule((r) => {
		const { doc, at, body } = v(Note, "n")
		return r.match(Note, { doc, at, kind: 2, body }).find({ doc, at, body })
	})
)

const Judged = schema.extend(
	[Notes],
	"compressed_judged_1",
	[firstKind, kept],
	[check("FirstKindPlaced", firstKind, (f) => Logic.ge(f.at, 0))]
)

/** Judged installed through its first migration: the template whose every table a case reads. */
export const judgedTemplate = migratedTemplate({
	declaredIn: import.meta,
	name: "compression, judged",
	content: { schema: "compressed_judged", logins: [] },
	versions: [{ schema: Judged, declarations: noDeclarations }],
	options: {
		label: "compression_judged",
		extensions: [],
		compile: compileInstallation,
		ambient: ordinarySession,
		review: noPlaceholders
	}
})
