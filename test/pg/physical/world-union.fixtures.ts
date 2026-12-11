/**
 * What world-union.test.ts reads: its schema, its reader's union entry and the read that fixes its key, its template,
 * its space and its model.
 *
 * The base holds Org(id, plan), keyed by its id, and Doc(doc, org, owner), keyed by its document, both by the tests' Id
 * domain over a uuid. The role `reader` reads the context Session, the signed-in user, and holds the query entry Docs,
 * a union of two rules, the shape of the generated documents worlds' docs base views (world-model's View0): the
 * documents the signed-in user owns, each with its organization, and the documents of an organization of plan 5. Each
 * rule matches Doc and Org, so each arm reads its table at its own level, read through its wrapper, a level PostgreSQL
 * plans apart (sql/bind.ts armed, wrapper). Its login's workload reads Docs at a document (`docAt`), a qual of the
 * view's key PostgreSQL pushes past the view's barrier into each arm, past each arm's fence, onto its read of Doc.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { pipe, String as Str } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { Id } from "#test/support/ids.ts"
import { type Generated, generatedTemplate } from "#test/support/install-migrate.ts"
import type { SubstrateTemplate } from "#test/support/substrate/substrate.ts"

const Clerk = str.regex("^u_[a-z]{1,8}$")

const Org = relation("Org", { id: Id, plan: int4 }, ["id"])

const Doc = relation("Doc", { doc: Id, org: Id, owner: Clerk }, ["doc"])

/** The signed-in user. */
const Session = context.claims("Session", { sub: Clerk })

/** The plan whose organizations' documents every reader sees. */
const open = 5

/** The schema under `name`, its reader whose entry is Docs, the read of Docs at a document and the login serving it. */
export const builtOf = (name: string) => {
	const base = schema(name, [Org, Doc], [])
	/** The documents the signed-in user owns, and those of an organization of the open plan, each with its organization. */
	const docs = query(base)
		.rule((r) => {
			const { doc, org, owner } = v(Doc, "doc")
			const { plan } = v(Org, "org")
			return r
				.match(Doc, { doc, org, owner })
				.match(Org, { id: org, plan })
				.match(Session, { sub: owner })
				.find({ doc, org })
		})
		.rule((r) => {
			const { doc, org, owner } = v(Doc, "doc")
			return r
				.match(Doc, { doc, org, owner })
				.match(Org, { id: org, plan: open })
				.find({ doc, org })
		})
	const reader = role(
		base,
		"reader",
		{ Docs: docs },
		{ writes: {}, contexts: [Session], scope: {} }
	)
	const { Docs } = reader.relations
	/** The organization of Docs at the document `doc`. */
	const docAt = query(reader).rule((r) => {
		const { org } = v(Docs, "docs")
		return r.match(Docs, { doc: param("doc", Id), org }).find({ org })
	})
	const programs = { docAt }
	return {
		schema: base,
		Org,
		Doc,
		reader,
		programs,
		login: login(base, "web", [reader], {
			connections: 1000,
			sla: { millis: 600_000 },
			workload: [workload(reader, programs)]
		})
	}
}

/** The installation, a template each case clones. */
export const unionTemplate: SubstrateTemplate<Generated> = generatedTemplate({
	declaredIn: import.meta,
	name: "world_union",
	content: { programs: ["docAt"] },
	build: (name) => {
		const built = builtOf(name)
		return { schema: built.schema, logins: [built.login] }
	},
	ambient: ordinarySession
})

/** The signed-in user, and the other owner. */
export const signedIn = "u_ann"
export const other = "u_bob"

/** The organizations, numbered 1 to 4, the even ones of the open plan; the documents, 1 to 40. */
export const orgs = 4
export const docs = 40

/** The uuid numbered `n`: an organization's at 1000000 past its number, a document's at its own. */
export const uuidOf = (n: number): string =>
	`00000000-0000-0000-0000-${pipe(String(n), Str.padStart(12, "0"))}`

/** The organization of document `n`, 1 to 4 in turn, and its number's uuid. */
const orgOf = (n: number): number => 1 + (n % orgs)
const orgUuid = (o: number): string => uuidOf(1_000_000 + o)

/** Whether the signed-in user owns document `n`: every third. */
const ownedBySignedIn = (n: number): boolean => n % 3 === 0

/** Where a case's document stands. */
export type UnionFeature =
	| "a document the signed-in user owns, of a closed plan"
	| "a document another user owns, of the open plan"
	| "a document the signed-in user owns, of the open plan"
	| "a document neither rule holds"
	| "no document at the key"

/** Every document of the box and one past them. */
export const unionGen: Gen<number> = element([1, ...Array.from({ length: docs }, (_, i) => i + 2)])

/** The organizations the read answers at document `n`, the model: its own where either rule holds it, else none. */
export const orgsAnswered = (n: number): ReadonlyArray<string> =>
	n <= docs && (ownedBySignedIn(n) || orgOf(n) % 2 === 0) ? [orgUuid(orgOf(n))] : []

export const featureOf = (n: number): UnionFeature =>
	n > docs
		? "no document at the key"
		: ownedBySignedIn(n)
			? orgOf(n) % 2 === 0
				? "a document the signed-in user owns, of the open plan"
				: "a document the signed-in user owns, of a closed plan"
			: orgOf(n) % 2 === 0
				? "a document another user owns, of the open plan"
				: "a document neither rule holds"
