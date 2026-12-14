/**
 * A schema layer's psql logins (g.psqlLogin): each is written into its layer's description by name with the
 * principals it reads as, in name order, at least one (a login of none is no value of its type); no generated module
 * names it (the emit map holds no psql login).
 *
 * Oracle: the specification, g.psqlLogin's JSDoc and the description's PsqlLogin node.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["two principals"] as const
type Case = (typeof cases)[number]

/** A layer of one relation and two principals, and a psql login over both. */
const exportsOf = (): Record<string, unknown> => {
	const R = g.relation("R", { k: g.sha256 }, (r) => [r.k])
	const L = g.schema("L", [R], [])
	const writer = g.principal("writer", L, [], [R], [], [], [], [], [], [])
	const auditor = g.principal("auditor", L, [], [R], [], [], [], [], [], [])
	return { L, writer, auditor, desk: g.psqlLogin("desk", L, [writer, auditor], 4) }
}

export const aPsqlLoginIsDescribedByItsPrincipals = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (_: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf()), ([name, value]) => ({
						module: "cases.schema.ts",
						export: name,
						value
					}))
				)
				assert.ok(described.kind !== "refused", "a psql login of two principals is described")
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				const layer = Option.getOrElse(Arr.head(input.description.schemas), () =>
					assert.fail("the layer L")
				)
				assert.deepEqual(
					Arr.map(layer.psqlLogins, (p) => ({
						name: p.name,
						principals: Arr.sort(p.principals, Order.String)
					})),
					[{ name: "desk", principals: ["auditor", "writer"] }],
					"the login and the principals it reads as"
				)
				assert.ok(
					Arr.every(input.emit.exports, (e) => e.name !== "desk"),
					"no generated module names a psql login"
				)
			}),
		oracle: { kind: "specification", name: "g.psqlLogin's JSDoc and the PsqlLogin node" },
		box: "a psql login of two principals",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "\t\t\t\tpsqlLogins.push(x.node)\n",
				replacement: "",
				why: "A psql login is dropped from its layer's description, so the installation grants no one its reads."
			},
			{
				file: "packages/schema/src/desc-of.ts",
				original: '\t"watch",\n\t"psqlLogin"\n',
				replacement: '\t"watch"\n',
				why: "A psql login is named in the emit map, a kind the engine's emit map has no slot for."
			}
		]
	}
)
