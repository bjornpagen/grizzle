/**
 * A schema layer's psql logins (Layer.psqlLogin): each is written into its layer's description by name with the
 * principals it reads as, in name order, at least one; no generated module names it (the emit map holds no psql login);
 * one of no principal is refused GZ0101.
 *
 * Oracle: the specification, Layer.psqlLogin's JSDoc and the description's PsqlLogin node.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record as Rec } from "effect"
import { repoRoot } from "#test/support/files.ts"

const cases = ["two principals", "no principal"] as const
type Case = (typeof cases)[number]

/** A layer of one relation and two principals, and the case's psql login over them. */
const exportsOf = (c: Case): Record<string, unknown> => {
	const L = g.schema("L")
	const R = L.relation("R", { k: g.sha256 }, ["k"])
	const writer = L.principal("writer", [], [R], [], [], [])
	const auditor = L.principal("auditor", [], [R], [], [], [])
	return {
		L,
		R,
		writer,
		auditor,
		desk: L.psqlLogin("desk", c === "two principals" ? [writer, auditor] : [])
	}
}

export const aPsqlLoginIsDescribedByItsPrincipals = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const described = descOf(
					repoRoot,
					Arr.map(Rec.toEntries(exportsOf(c)), ([name, value]) => ({
						module: "cases.schema.ts",
						export: name,
						value
					}))
				)
				if (c === "no principal") {
					assert.deepEqual(
						described.kind === "refused"
							? Arr.map(described.refusals, (r): string => r.code)
							: Arr.empty<string>(),
						["GZ0101"],
						"a psql login of no principal"
					)
					return
				}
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
		oracle: { kind: "specification", name: "Layer.psqlLogin's JSDoc and the PsqlLogin node" },
		box: "a psql login of two principals, and one of none",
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
