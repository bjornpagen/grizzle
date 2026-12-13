/**
 * A load credits a refusal to its document by joining its stage at plain stage columns alone (load/stage.ts
 * keyWitnesses): a witness its arm's source computes from staged columns, an entry function's call, is matched by the
 * columns it reads, never evaluated again in the join at every staged row, so the entry function stands in the target
 * list of the source that computes it once, and in no join condition.
 *
 * Each case, a login of one loaded member inserting through an entry, Shelf's ShelvedEdition (the editions of shelved
 * books), alone or with the books its editions are contained in (`situations`). Compiled as `grizzle generate` drafts
 * the installation, with no database (test/support/compiled-served.ts compiledInstallation).
 *
 * Oracle: the specification: no join condition of a statement of the load calls a function of the installation's
 * schemas (one named outside pg_catalog).
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { builtLogin } from "#adapter/served/login.ts"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4, natural } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, login, on, relation, role, schema, unit } from "#compiler/public/schema.ts"
import { loaded, workload } from "#compiler/public/workload.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import type { Variants } from "#compiler/served/variants.ts"
import { succeeded } from "#test/support/assert.ts"
import { compiledInstallation } from "#test/support/compiled-served.ts"

const situations = ["the shelved editions alone", "the shelved editions with their books"] as const
type Situation = (typeof situations)[number]

/** The login of one loaded member inserting shelved editions through their entry, with their books or not. */
const loginOf = (situation: Situation) => {
	const Book = relation("Book", { book: int4, ordinal: int4 }, ["book"])
	const Edition = relation("Edition", { book: int4, n: natural, text: int4 }, ["book", "n"])
	const Shelved = relation("Shelved", { book: int4 }, ["book"])
	const base = schema(
		`witness_join_${situation === "the shelved editions alone" ? "alone" : "books"}`,
		[Book, Edition, Shelved],
		[unit("Books", { book: int4 }), contained(on(Edition, "book"), on(Book, "book"))]
	)
	const ShelvedEdition = query(base).rule((r) => {
		const { book, n, text } = v(Edition, "edition")
		return r.match(Edition, { book, n, text }).match(Shelved, { book }).find({ book, n, text })
	})
	const loader = role(
		base,
		"loader",
		{ Book, ShelvedEdition },
		{ writes: { Book: "insert", ShelvedEdition: "insert" }, contexts: [], scope: {} }
	)
	const load =
		situation === "the shelved editions alone"
			? ChangeSet.empty(loader).insertAll({ ShelvedEdition: [] })
			: ChangeSet.empty(loader).insertAll({ Book: [], ShelvedEdition: [] })
	return login(base, "server", [loader], {
		connections: 1000,
		sla: { millis: 600_000 },
		workload: [workload(loader, { load: loaded(load) })]
	})
}

/** Every change a load's variants hold. */
const changesOf = <C>(v: Variants<C>): ReadonlyArray<C> =>
	v.kind === "change" ? [v.change] : [...changesOf(v.holding), ...changesOf(v.lacking)]

/** A join's condition as printed: what follows a join's ON (no DISTINCT ON, no ON CONFLICT) to its clause's end. */
const joinCondition = regex(
	"(?<!DISTINCT) ON (?!CONFLICT)([\\s\\S]*?)(?= GROUP BY | WHERE | OFFSET |\\) AS |\n)",
	"g"
)

/** A call of a function named in a schema other than pg_catalog, as printed. */
const installedCall = regex('"(?!pg_catalog")[^"]+"\\."[^"]+"\\(')

/** No join condition of a load's statement calls an entry function. */
export const aLoadsWitnessJoinCallsNoEntryFunction = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const built = defined(builtLogin(loginOf(situation)), "a login built by login(...)")
				const owned = succeeded(built.base.content.owned(), "the login's base")
				const { installation } = Effect.runSync(
					compiledInstallation(built, owned, firstCodebook(rostersOf(owned)))
				)
				const forms = Arr.flatMap(installation.loads, (load) => changesOf(load.variants))
				assert.ok(forms.length > 0, "the login compiles a load")
				for (const form of forms) {
					const statements = [
						...(form.cut.kind === "query" ? [form.cut.query] : []),
						...form.guards,
						...form.strata.flat(),
						...Arr.flatMap(form.refills, (r) => [...r.statements, r.measure]),
						...form.checks
					]
					for (const statement of statements) {
						const text = String(statement.text)
						for (const m of Str.matchAll(joinCondition)(text)) {
							const condition = m[1] ?? ""
							assert.ok(
								!installedCall.test(condition),
								`a join condition calls no function of the installation: ${Str.slice(0, 300)(condition)}`
							)
						}
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "load/stage.ts keyWitnesses: a refusal's witness join compares plain stage columns, never an entry function's call"
		},
		box: "a loaded member inserting through Shelf's ShelvedEdition entry, alone or with its books",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/load/stage.ts",
				original: "\t\tconst keyed = keyWitnesses(witnesses)\n",
				replacement: "\t\tconst keyed = witnesses\n",
				why: "The witness join of the entry write's refusal recording calls the entry function again at every staged row to rebuild the value its source computed once (real14-I's r82: 3.98 ms of the apply's 6.92 ms of refusal recording, two calls)."
			}
		]
	}
)
