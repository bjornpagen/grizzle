/** What the property of computed-identity.test.ts reads: its box, each case's installations, and its judgement. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, String as Str } from "effect"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import type { CreateIndex } from "#compiler/sql/ast.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { buildInstall } from "#test/support/worlds/execute/build.ts"
import { plannedVersion } from "#test/support/worlds/execute/catalog.ts"
import { docsBase } from "#test/support/worlds/model/bases/docs.ts"
import { declaring, installSpec, type Rule } from "#test/support/worlds/model/types.ts"

/** The role's read of its entry: a get, by the entry's key, or a page of it ordered by the org it carries. */
const reads = ["a get", "a page by its org"] as const

export type Read = (typeof reads)[number]

export const readGen: Gen<Read> = element(reads)

export type Feature = Read | "a key cast to the installation's domain"

/** The two names the box installs under, as the world model's migrations and fresh installs name theirs. */
const names = ["worlds_one", "worlds_two"] as const

/** An arm of View0: the Org of an id and the Doc of the same uuid as its doc, the head the Doc's org. */
const arm: Rule = {
	matches: [
		{ source: { kind: "ordinary", name: "Org" }, fields: { id: { kind: "var", name: "v_id" } } },
		{
			source: { kind: "ordinary", name: "Doc" },
			fields: { doc: { kind: "var", name: "v_id" }, org: { kind: "var", name: "w_org" } }
		}
	],
	negations: [],
	comparisons: [],
	head: { org_via: { kind: "var", name: "w_org" } }
}

/** The documents base, its role alpha's one entry View0 a union of two arms, read by `read`. */
const installOf = (read: Read) =>
	declaring(
		installSpec({
			base: docsBase,
			roles: [
				{ name: "alpha", entries: { View0: { kind: "query", rules: [arm, arm] } }, write: [] }
			],
			logins: [{ name: "web", roles: ["alpha"] }]
		}),
		"alpha",
		[
			read === "a get"
				? { entry: "View0", read: { kind: "get" } }
				: {
						entry: "View0",
						read: { kind: "page", order: [{ field: "org_via", direction: "asc" }] }
					}
		]
	)

/** The CREATE INDEX statements of the box's fresh installation under `name`. */
const indexesUnder = (read: Read, name: string) =>
	Effect.gen(function* () {
		const built = yield* buildInstall(installOf(read), name)
		const { plan } = yield* plannedVersion(
			built.base,
			built.drafting,
			name,
			emptySnapshot({ schemaName: name, schema: name }),
			{ step: 0, declarations: noDeclarations }
		)
		return Arr.flatMap(plan.installation.statements, (s) => (s.kind === "createIndex" ? [s] : []))
	})

/**
 * The installation under `name` creates an index of a key computed from Doc's org, the union's head, cast to the domain
 * it declares for a uuid, so the index's expression reads the installation's own schema.
 */
const castsToItsDomain = (name: string, indexes: ReadonlyArray<CreateIndex>): void => {
	const computed = Arr.flatMap(indexes, (index) =>
		Arr.flatMap(index.keys, (k) => (k.key.kind === "expr" ? [printExpr(k.key.expr)] : []))
	)
	assert.ok(
		computed.length > 0,
		`the installation under ${name} creates an index of a key computed from Doc's org, the union's head`
	)
	assert.ok(
		Arr.every(computed, (text) => Str.includes(`"${name}".`)(text)),
		`each computed key of the installation under ${name} casts to its own domain: ${Arr.join(computed, "; ")}`
	)
}

/** The names of an installation's indexes. */
const namesOf = (indexes: ReadonlyArray<CreateIndex>): ReadonlyArray<string> =>
	Arr.map(indexes, (index) => index.name)

/**
 * One case: under each name the installation creates an index of a key computed from Doc's org, cast to its own
 * domain; and the two installations name their indexes alike, one key one name in every installation.
 */
export const judged = (read: Read, note: (f: Feature) => void): Effect.Effect<void> =>
	Effect.orDie(
		Effect.gen(function* () {
			const [one, two] = names
			const first = yield* indexesUnder(read, one)
			const second = yield* indexesUnder(read, two)
			castsToItsDomain(one, first)
			castsToItsDomain(two, second)
			note("a key cast to the installation's domain")
			assertThat(
				namesOf(first),
				multisetOf(namesOf(second)),
				`the installations under ${one} and ${two} name their indexes alike, whatever schema a computed key's cast reads`
			)
			note(read)
		})
	)
