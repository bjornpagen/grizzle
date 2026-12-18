/**
 * A declaration's identity is its content: a name declared twice in one layer is one declaration where the two
 * canonical descriptions are one (a factory called twice with what it was called with), and refused GZ0104 where they
 * differ, naming both; so no caller memoizes a build to declare its name once.
 *
 * Oracle: the specification, desc-of.ts sameDeclarations' JSDoc.
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const Sitting = g.relation("Sitting", { stage: g.int8, child: g.int8 }, (r) => [r.stage])
const Delivery = g.schema("Delivery", [Sitting], [])

/** A factory's build: the sittings of a learner past `floor`, a query of one name whatever it is built with. */
const sittingsOf = (floor: bigint) =>
	g
		.query("sittings", Delivery)
		.params({ learner: g.int8 })
		.rule((r, p) => {
			const { stage, child } = r.vars({ s: Sitting }).s
			return r
				.atom(Sitting, { stage, child })
				.select(g.and(g.eq(child, p.learner), g.gt(stage, g.int8.of(floor))))
				.project({ stage })
		})

const cases = [
	"one generated value name",
	"same name in separate modules",
	"built twice alike",
	"built twice differently",
	"built twice alike, exported in one array"
] as const
type Case = (typeof cases)[number]

export const aNameDeclaredTwiceIsOneWhereItsDescriptionIsOne = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				if (c === "one generated value name" || c === "same name in separate modules") {
					const read = sittingsOf(1n)
					const role = g.principal(
						"reader",
						Delivery,
						[],
						[read],
						[],
						[],
						[],
						[g.policy(Sitting, g.allTuples)],
						[],
						[]
					)
					const login = g.loginRole("sittings", Delivery, [role], 2, 1000)
					const same = c === "one generated value name"
					const answer = descOf(repoRoot, [
						{ module: "queries.schema.ts", export: "Delivery", value: Delivery },
						{ module: "queries.schema.ts", export: "read", value: read },
						{ module: "logins.schema.ts", export: "reader", value: role },
						{
							module: same ? "queries.schema.ts" : "logins.schema.ts",
							export: "login",
							value: login
						}
					])
					return same
						? assert.ok(
								answer.kind === "refused" &&
									Arr.some(
										answer.refusals,
										(r) =>
											r.code === "GZ0104" &&
											Str.includes("bind the same generated value")(r.message)
									),
								"a program and login cannot bind one module's value twice"
							)
						: assert.ok(answer.kind === "described", "modules own separate value namespaces")
				}
				if (c === "built twice alike, exported in one array") {
					const both = descOf(repoRoot, [
						{ module: "twice.schema.ts", export: "Delivery", value: Delivery },
						{
							module: "twice.schema.ts",
							export: "declarations",
							value: [sittingsOf(1n), sittingsOf(1n)]
						}
					])
					assert.ok(both.kind === "described", "two declarations alike in one export are one")
					const [input] = both.inputs
					assert.ok(input !== undefined, "one installation")
					return assert.equal(
						encodeInput(input).kind,
						"text",
						"its description encodes: the emit map names the one declaration the description holds"
					)
				}
				const described = descOf(repoRoot, [
					{ module: "twice.schema.ts", export: "Delivery", value: Delivery },
					{ module: "twice.schema.ts", export: "first", value: sittingsOf(1n) },
					{
						module: "twice.schema.ts",
						export: "second",
						value: sittingsOf(c === "built twice alike" ? 1n : 2n)
					}
				])
				if (c === "built twice differently") {
					return assert.ok(
						described.kind === "refused" &&
							Arr.some(
								described.refusals,
								(r) =>
									r.code === "GZ0104" &&
									Str.includes("query sittings is declared twice, differently")(r.message)
							),
						"two differing declarations of a name are refused"
					)
				}
				assert.ok(described.kind === "described", "two declarations alike are one")
				return assert.equal(
					Arr.flatMap(described.inputs, (i) =>
						Arr.flatMap(i.description.schemas, (s) =>
							Arr.filter(s.queries, (q) => q.name === "sittings")
						)
					).length,
					1,
					"described once"
				)
			}),
		oracle: { kind: "specification", name: "desc-of.ts sameDeclarations' JSDoc" },
		box: "one query built twice alike, twice differently, and twice alike in one export",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: "if (readers.has(r.info) && kept.has(r.info)) {",
				replacement: "if (readers.has(r.info)) {",
				why: "The emit map names each of two declarations alike, a set holding two equal elements: the description does not encode."
			},
			{
				file: "packages/schema/src/desc-of.ts",
				original: "if (firstInfo !== info && firstText !== canonicalOf(x)) {",
				replacement: "if (firstInfo !== info) {",
				why: "Two declarations alike are refused, so a caller memoizes its builds."
			},
			{
				file: "packages/schema/src/desc-of.ts",
				original: "if (firstInfo !== info && firstText !== canonicalOf(x)) {",
				replacement: "if (false) {",
				why: "Two differing declarations of one name are described as the first."
			}
		]
	}
)
