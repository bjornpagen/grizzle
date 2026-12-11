/**
 * A domain's refusal of a row the ChangeSet states that breaks it, where the host leaves another column of the row the
 * domain types unjudged, names some of the laws of the domain's uses on the row's own table (runtime/write/witness.ts
 * domainRow, RefusedLaws `some`): PostgreSQL names the domain and never the column, and the row may break the law of
 * the column the host cannot read, but never a law the domain states only on another table the statement writes.
 *
 * The box: Count and Tally, two domains over int8 from 0, one definition with natural's, so one installed domain whose
 * CHECK states three laws; Turn, a group's turns, its place a natural PostgreSQL stamps and its count a Count; Tally's
 * one use on Mark. One insert of a turn whose count is below 0 beside a mark that holds Tally, refused by the domain's
 * CHECK in a statement writing both tables.
 *
 * The oracle, the specification: the refusal names some laws, Count's and natural's, the laws of the domain's uses on
 * Turn's table, and never Tally's, which only Mark's column states.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { collectInputs } from "#adapter/apply/collect.ts"
import { bindFrame } from "#adapter/wire/batch.ts"
import { StoredRelationName } from "#compiler/core/ids.ts"
import { Logic } from "#compiler/public/compute.ts"
import { domain, int4, int8, place } from "#compiler/public/fields.ts"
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

const countKey = Symbol("RowUsesCount")
const tallyKey = Symbol("RowUsesTally")

/** An int8 from 0: one definition with natural's, so natural's installed domain. */
const Count = domain(countKey, "RowUsesCount", int8, (n) => Logic.ge(n, 0n))

/** Another int8 from 0, a law of its own over the same installed domain. */
const Tally = domain(tallyKey, "RowUsesTally", int8, (n) => Logic.ge(n, 0n))

/** A group's turns: each turn's place, which PostgreSQL stamps and the host never holds, and its count. */
const Turn = relation("Turn", { group: int4, n: place, count: Count }, ["group", "n"])

/** A mark's tally: the domain's one use of Tally's law. */
const Mark = relation("Mark", { id: Id, tally: Tally }, ["id"])

const rowUses = schema("DomainRowUses", [Turn, Mark], [])

/** A turn whose count breaks Count, beside a mark that holds Tally, names the laws of the domain's uses on Turn alone. */
export const aDomainsRefusalOfARowWithAnUnjudgedColumnNamesSomeLawsOfItsUsesOnTheRowsTableAlone =
	property.exhaust(
		finite((source) => source.draw(element(["a turn whose count is below 0"] as const))),
		{
			needs: {},
			situations: [],
			check: () => () =>
				Effect.sync(() => {
					const value = ChangeSet.empty(rowUses)
						.insert(Turn, [{ group: 1, count: -1n }])
						.insert(Mark, [{ id: uuidOf(1), tally: 2n }])
					const artifacts = succeeded(testArtifacts(rowUses, testCompile))
					const program = succeeded(
						compileWrite(checking(rowUses), descOf(value), writeOver(artifacts))
					)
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
					const tableOf = (relation: string) =>
						defined(
							Option.getOrUndefined(
								Arr.findFirst(witness.data.tables, (t) => t.name === StoredRelationName(relation))
							),
							`${relation}'s witness table`
						)
					const turn = tableOf("Turn")
					const mark = tableOf("Mark")
					const shared = defined(
						Option.getOrUndefined(
							Arr.findFirst(
								artifacts.constraintLaws,
								(c) =>
									c.kind === "domainConstraint" && Arr.some(c.uses, (u) => u.table === turn.ident)
							)
						),
						"the domain CHECK typing Turn's columns"
					)
					assert.equal(shared.kind, "domainConstraint", "a domain's CHECK")
					if (shared.kind !== "domainConstraint") {
						return
					}
					const lawsOn = (table: typeof turn) =>
						Arr.dedupe(
							Arr.map(
								Arr.filter(shared.uses, (u) => u.table === table.ident),
								(u): string => u.law.law
							)
						)
					const onTurn = lawsOn(turn)
					const onMark = lawsOn(mark)
					assert.equal(
						onTurn.length,
						2,
						"Turn's columns state two laws of the domain, Count's and natural's"
					)
					assert.ok(
						Arr.every(onMark, (law) => !onTurn.includes(law)),
						"Mark's column states a law of the domain Turn's do not, Tally's"
					)
					const group = defined(program.binding.groups[0], "the insert's slot group")
					const judged = hostJudgement(
						witness,
						bound.stated,
						{ kind: "write", stratum: group.stratum, relations: [turn.name, mark.name] },
						{ kind: "domain", domain: shared.owner, name: shared.name, uses: shared.uses }
					)
					assert.equal(judged.laws.kind, "some", "some laws: the row's place is unjudged")
					if (judged.laws.kind === "some") {
						assertThat(
							Arr.map(judged.laws.laws, (l): string => l.id),
							setOf(onTurn),
							"the laws of the domain's uses on Turn's table, never Tally's"
						)
					}
				}),
			oracle: {
				kind: "specification",
				name: "some laws of the domain's uses on the row's own table"
			},
			box: "one turn breaking Count with its place unjudged beside one mark holding Tally, three laws over one installed domain",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/runtime/write/witness.ts",
					original: "\t\t\t...judged.map((j) => j.use.law)\n",
					replacement: "\t\t\t...refuser.uses.map((u) => u.law)\n",
					why: "A domain's refusal of a row with an unjudged column names the laws of every use of the domain the statement writes, Mark's Tally among them, as when it named every law its object discharges on the tables written."
				}
			]
		}
	)
