/**
 * A read of a table by an equality of a field cast through its domain's base back to the domain (`(("id"::uuid)::Id)`,
 * a computed key, sql/requests.ts ComputedKey), as a union's arm reads its relation's column and a binding equates it,
 * reads a B-tree of the expression: the cast's value is the domain's, a value of its base, whose datum the domain of a
 * fixed-width base states (physical/indexes/coverage.ts computedDatum, over IndexedTable `types`), so a B-tree entry
 * holds it, alone, beside another such cast and beside a field. Over Doc, keyed by its id, an Id, the tests' domain over
 * uuid, beside its org's Id and its plan, a domain over int4. The world model's docs world reads Doc by its id's cast
 * beside its org's (test/pg/world-model/isolation-claims.test.ts case 221, test/unit/world-model/plan.test.ts at seed
 * 0x4274fc86 case 111, step.test.ts at seed 0xa62b7dce case 47), whose installation was refused as UnrepresentableKey,
 * "text whose pattern proves no byte bound", where no datum was read off a cast to a named type (lane RED-C).
 *
 * Oracle: the rule, stated over the read's keys: one created B-tree serving the request, every key of the read among
 * its keys and no other, each cast as an expression of it, the request resolving to it, storing the fields among its
 * keys and returning what it stores, as a B-tree does.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { printExpr } from "#compiler/sql/print.ts"
import { landedOn, succeeded } from "#test/support/assert.ts"
import {
	type DomainRead,
	domainLookup,
	domainReads,
	installDocs,
	keyTexts
} from "#test/unit/physical/domain-keys.fixtures.ts"

/** The fields among a read's keys, which the B-tree serving it stores. */
const storedFields = (read: DomainRead): number => (read === "the org beside the id's cast" ? 1 : 0)

/** A read by a field's cast to its domain, of a fixed-width base, reads a B-tree of the cast, alone and beside other keys. */
export const aReadByAFieldsCastToItsDomainReadsABTreeOfTheCast = property.exhaust(
	finite((source) => element(domainReads)(source)),
	{
		needs: {},
		box: "a read of Doc by its id's cast to Id beside its org's, alone, by its plan's cast alone and beside the id's, and by its org beside its id's cast",
		situations: domainReads satisfies ReadonlyArray<Reached<DomainRead>>,
		check: (_, c: Case<DomainRead>) => (read) =>
			Effect.sync(() => {
				const request = domainLookup(read)
				const installation = succeeded(installDocs([request]))
				const created = Arr.filter(
					installation.indexes,
					(x) => x.relation === "Doc" && x.index.kind === "created" && x.requests.includes(request)
				)
				const host = defined(created[0], `the created index serving the read by ${read}`)
				const statementKeys = Arr.flatMap(installation.statements, (st) =>
					st.kind === "createIndex" && st.name === host.index.name
						? Arr.map(st.keys, (k) =>
								k.key.kind === "expr" ? printExpr(k.key.expr) : k.key.column
							)
						: []
				)
				const ref = landedOn(installation.resolve.index(request, "planning"))
				assert.deepEqual(
					{
						indexes: created.length,
						method: ref.method,
						name: ref.name.name,
						stores: ref.stores.length,
						returns: ref.returns
					},
					{
						indexes: 1,
						method: "btree",
						name: host.index.name,
						stores: storedFields(read),
						returns: true
					},
					`the read by ${read} reads one created B-tree`
				)
				assertThat(
					statementKeys,
					multisetOf(keyTexts(read)),
					`the keys of the B-tree the read by ${read} reads, which are its keys, in any order`
				)
				c.note(read)
			}),
		oracle: {
			kind: "specification",
			name: "one created B-tree serving the read, its keys the read's, each cast an expression of it, the request resolved to it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: "\t\tnamed: (name) => entryOf(relation.types, name),\n",
				replacement: "\t\tnamed: () => undefined,\n",
				why: "A cast to a domain is read as a value no bound sizes: the read by the id's cast beside the org's finds no index, no B-tree entry holding either, and the installation is refused as UnrepresentableKey (the docs world's Doc, isolation-claims case 221); a cast alone is served by a hash index, where a B-tree of the expression holds it."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original:
					'\t\t\t\t\treturn type.kind === "named" && !type.array ? [[type.name, datum] as const] : []\n',
				replacement: "\t\t\t\t\treturn []\n",
				why: "No domain a field is declared by is given its base's datum: every cast to one is read as a value no bound sizes, and the read by the id's cast beside the org's is refused as UnrepresentableKey."
			}
		]
	}
)
