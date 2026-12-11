/**
 * A range's endpoint CHECK of one domain of its endpoint's chain tests that domain's own predicate alone
 * (physical/range/storage.ts rangeEndpoints), so the host judges each such CHECK by its level's own refinement
 * (runtime/write/witness.ts verdictOf `endpoint`, Judge levelVerdict), never by its membership in the levels below: an
 * endpoint outside an inner domain is judged against the outer domain's CHECK too, which it may hold.
 *
 * The box: Booking, a range over Capped, a domain from 0 over at most 100, itself over Natural, a domain of int4 from 0; an
 * insert of one booking whose start is below 0, which breaks Natural's endpoint CHECK and holds Capped's, refused by
 * Natural's.
 *
 * The oracle, the specification: the refusal names every law the booking breaks, Natural's alone, its witness the booking.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { StoredRelationName } from "#compiler/core/ids.ts"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int4, range } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { bindWrite } from "#compiler/runtime/write/bind.ts"
import { prepareBinding } from "#compiler/runtime/write/binding.ts"
import { inForce } from "#compiler/runtime/write/transport.ts"
import { hostJudgement } from "#compiler/runtime/write/witness.ts"
import { CompilePatterns } from "#compiler/scalar/regex/patterns.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import { changeSetOver as ChangeSet } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { flightOf, servableWrite } from "#compiler/write/program/served.ts"
import { succeeded } from "#test/support/assert.ts"
import { unitBracket } from "#test/support/bracket.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { checking } from "#test/support/policy.ts"
import { descOf, parsedOf, uuidOf } from "#test/support/unit/write/changeset/fixtures.ts"

const naturalKey = Symbol("ChainedNatural")
const cappedKey = Symbol("ChainedCapped")

/** An int4 from 0. */
const Natural = domain(naturalKey, "ChainedNatural", int4, (n) => Logic.ge(n, 0))

/** A Natural of at most 100. */
const Capped = domain(cappedKey, "ChainedCapped", Natural, (n) => Logic.le(n, 100))

const Booking = relation("Booking", { id: Id, window: range(Capped) }, ["id"])

const chained = schema("ChainedEndpoints", [Booking], [])

/** A booking starting below 0 refused by Natural's endpoint CHECK names Natural's law alone, witnessed by the booking. */
export const anEndpointOutsideAnInnerDomainIsJudgedAgainstTheOuterDomainsOwnCheck =
	property.exhaust(
		finite((source) => source.draw(element(["a booking starting below 0"] as const))),
		{
			needs: {},
			situations: [],
			check: () => () =>
				Effect.sync(() => {
					const value = ChangeSet.empty(chained).insert(Booking, [
						{ id: uuidOf(1), window: { start: -5, end: 3 } }
					])
					const reality = writeOver(succeeded(testArtifacts(chained, testCompile)))
					const program = succeeded(compileWrite(checking(chained), descOf(value), reality))
					const bound = succeeded(
						bindWrite(
							flightOf(servableWrite(program, unitBracket), program.frontend.codes, noAdvice),
							{
								members: collectInputs(program.binding.groups, parsedOf(value).inputs),
								params: {},
								transport: inForce(bindFrame)
							}
						),
						"the insert binds"
					)
					assert.equal(bound.kind, "bound", "the insert binds")
					if (bound.kind !== "bound") {
						return
					}
					const witness = prepareBinding(
						program.binding,
						program.params,
						program.frontend.codes,
						program.frontend.schema.closedTable(),
						new CompilePatterns()
					).witness
					const name = StoredRelationName("Booking")
					const table = defined(
						Option.getOrUndefined(Arr.findFirst(witness.data.tables, (t) => t.name === name)),
						"Booking's witness table"
					)
					const endpoint = (domainName: string) =>
						defined(
							Option.getOrUndefined(
								Arr.findFirst(
									table.checks,
									(k) => k.test.kind === "endpoint" && k.test.level.domain?.name === domainName
								)
							),
							`the endpoint CHECK of ${domainName}`
						)
					const natural = endpoint("ChainedNatural")
					endpoint("ChainedCapped")
					const group = defined(program.binding.groups[0], "the insert's slot group")
					const judged = hostJudgement(
						witness,
						bound.stated,
						{ kind: "write", stratum: group.stratum, relations: [name] },
						{ kind: "check", owner: table.ident, name: natural.name }
					)
					assert.deepEqual(
						judged.witness,
						{ kind: "key", relation: "Booking", values: { id: uuidOf(1) } },
						"the booking is the witness"
					)
					assert.equal(judged.laws.kind, "every", "the host judges both endpoint CHECKs")
					if (judged.laws.kind === "every") {
						assert.deepEqual(
							Arr.map(judged.laws.laws, (l): string => l.id),
							Arr.map(natural.laws, (l): string => l.law),
							"Natural's law alone: the booking holds Capped's own predicate"
						)
					}
				}),
			oracle: { kind: "specification", name: "Natural's law alone, the booking its witness" },
			box: "one booking over a chain of two domains whose start breaks the inner and holds the outer",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/runtime/write/witness.ts",
					original: "\t\t\t\t\t\t\t\tjudge.levelVerdict(endpoint, test.level)\n",
					replacement:
						'\t\t\t\t\t\t\t\tbreaksLevel(judge, endpoint, test.level) === "precluded" ? "unjudged" : breaksLevel(judge, endpoint, test.level)\n',
					why: "An endpoint outside an inner domain is left unjudged by the outer domain's CHECK, as when its membership stood for the level's own predicate: the refusal names the first CHECK PostgreSQL tried, not every law."
				}
			]
		}
	)
