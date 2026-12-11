/**
 * The write oracle's judgement against planted realization mutants, on the one side the three-way harness cannot check
 * against PostgreSQL: its strictness. An expectation that accepts too much (an extra law among the acceptable
 * refusals, a key a witness may carry that is not a violating one, a keyless pass for a law whose witness carries its
 * key) lets a wrong realization pass silently, and no run on PostgreSQL can notice.
 *
 * Over the write oracle's own generated groups, facts and ChangeSets, and the planted group's wider member arm where a
 * domain refusal is pending (no database: law names come from the schema's real compiled installation, planned as the
 * pg oracle plans it), each case's expectation (expect.ts) judges, through
 * the harness's own judge (harness.ts), a faithful realization's outcome and mutants of it. The faithful one passes:
 * - a refusal by the first acceptable law, its witness the key of one of its violators, or keyless where that refusal
 *   may be;
 * - a keyless refusal by the domain's laws, where a stored value lies outside its column's domain, as the adapter
 *   classifies the server's check violation by the domain it names: the law of each column the domain types in the
 *   refused relation, `every` where one and `some` where several;
 * - a parameter passed outside its field refused by PostgreSQL as the admission the first statement a call sends
 *   carries binds it, ExecutionFailure with reason ParamRejected naming the parameter;
 * - an applied outcome where a described member reads a numeric of another typmod into its field, the value its fact
 *   holds the cast's, rounded to the field's scale (domain.ts castValue), never the source's, which the exact parse of
 *   a fact (scalar/values/identity.ts parseValue) refuses at the field's typmod.
 * Every mutant fails:
 * - a refusal by a law of the group that no acceptable refusal names;
 * - a witness naming another law than the outcome;
 * - a witness key that is no violating key of the law;
 * - a keyless witness where the law's witness carries its key;
 * - a witness carrying a key where the law's violation is native and keyless;
 * - a refusal where the change applies, and an applied outcome where the domain or the bind refuses, or where a
 *   stratum's writes the keys order in a cycle, which the compile refuses, or an equality reads a text of no byte
 *   bound, which generate refuses (expect.ts compileRefusalOf);
 * - a law's refusal where a parameter lies outside its field: the admission, which the first statement a call sends
 *   carries, refuses it as that statement is bound, before any statement runs, so no law of any stratum answers first;
 * - a domain's refusal naming, decided, one of the several laws of the columns it types in the refused relation;
 * - a domain's check violation left an operational failure, unclassified.
 *
 * The oracle is the specification: the faithful realization the expectation states passes the judge, and each mutant,
 * a planted fault of a realization, fails it. Features: every faithful outcome and every mutant above.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Result } from "effect"
import { ExecutionFailure } from "#adapter/errors/execution.ts"
import { ParamRejected } from "#adapter/errors/failures.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { castsTypmod } from "#test/support/oracle/write/changeset.ts"
import { expectChangeSet } from "#test/support/oracle/write/expect.ts"
import { judgeWrite } from "#test/support/oracle/write/harness.ts"
import type { GroupState, WriteOutcome } from "#test/support/oracle/write/run.ts"
import { nothingReported, serverError } from "#test/support/server-error.ts"
import {
	domainRefused,
	groupLaws,
	otherKey,
	refusedOutcome,
	someKey,
	unreported,
	violatingKey,
	type WriteExpectFeature,
	writeLawNames,
	writeSpace
} from "#test/unit/oracle/write-expect.fixtures.ts"

/**
 * The write oracle's judgement passes a faithful realization and refuses every planted mutant of it.
 *
 * Every situation is aimed: a witness pending one judges the planted arm whose expectation reaches it
 * (write-expect.fixtures.ts armOf), on the planted group its schema holds.
 */
export const theWriteOraclesJudgementPassesAFaithfulRealizationAndRefusesEveryPlantedMutantOfIt =
	property.explore(writeSpace, {
		needs: {},
		check:
			(_, n: Case<WriteExpectFeature>) =>
			({ schema, judged }) =>
				Effect.sync(() => {
					if (Option.isNone(judged)) {
						return
					}
					const laws = writeLawNames(schema)
					const { group, facts, c } = judged.value
					const expected = expectChangeSet({ group, laws }, facts, c)
					/** The state a side commits: the initial one, or none where the compile refuses the ChangeSet. */
					const state: GroupState =
						expected.kind === "unorderable" || expected.kind === "undigested"
							? { relations: new Map() }
							: { relations: expected.initial.relations }
					const verdict = (outcome: Result.Result<WriteOutcome, unknown>) =>
						judgeWrite(group, c, expected, outcome, state)
					const mutant = (
						name: WriteExpectFeature,
						outcome: Result.Result<WriteOutcome, unknown>
					) => {
						n.note(name)
						assert.notDeepEqual(verdict(outcome), [], `${name} passed the judge`)
					}
					const [anyLaw] = groupLaws(group, laws)
					switch (expected.kind) {
						case "unorderable":
							mutant(
								"mutant: applied where unorderable",
								Result.succeed({ kind: "unchanged", reads: {} })
							)
							return
						case "undigested":
							assert.notDeepEqual(
								verdict(Result.succeed({ kind: "unchanged", reads: {} })),
								[],
								"an applied outcome where generate refuses the workload passed the judge"
							)
							return
						case "applied":
							if (castsTypmod(c)) {
								n.note("applied: a typmod cast")
							}
							if (anyLaw !== undefined) {
								mutant("mutant: refused where applied", refusedOutcome(anyLaw, unreported))
							}
							return
						case "outsideDomain": {
							const refusing = Arr.findFirst([...expected.domain.typed], ([relation, laws]) =>
								expected.domain.refusing.has(relation) && Arr.isReadonlyArrayNonEmpty(laws)
									? Option.some(laws)
									: Option.none()
							)
							if (Option.isNone(refusing)) {
								throw new Error("a domain refusal expectation refuses no relation the domain types")
							}
							const laws = refusing.value
							n.note("faithful domain refusal")
							assert.deepEqual(verdict(domainRefused(laws)), [])
							if (laws.length > 1) {
								mutant(
									"mutant: one of a domain's several laws",
									refusedOutcome(Arr.headNonEmpty(laws), unreported)
								)
							}
							mutant(
								"mutant: applied where domain-refused",
								Result.succeed({ kind: "unchanged", reads: {} })
							)
							mutant(
								"mutant: a domain's violation unclassified",
								Result.fail(
									new ExecutionFailure({
										reason: serverError({
											...nothingReported,
											sqlstate: sqlstates.checkViolation
										})
									})
								)
							)
							return
						}
						case "unbound": {
							const [param] = [...expected.params]
							if (param === undefined) {
								throw new Error("a parameter's refusal names no parameter")
							}
							n.note("faithful refusal at bind")
							assert.deepEqual(
								new ExecutionFailure({
									reason: new ParamRejected({
										param: { kind: "scalar", name: param },
										patterns: [{ source: "^.{0,3}$", flags: "su" }],
										error: serverError({ ...nothingReported, sqlstate: sqlstates.checkViolation })
									})
								}).pipe(Result.fail, verdict),
								[]
							)
							mutant(
								"mutant: applied where refused at bind",
								Result.succeed({ kind: "unchanged", reads: {} })
							)
							if (anyLaw !== undefined) {
								mutant(
									"mutant: a law's refusal where refused at bind",
									refusedOutcome(anyLaw, unreported)
								)
							}
							mutant(
								"mutant: a parameter's refusal unclassified",
								Result.fail(
									new ExecutionFailure({
										reason: serverError({
											...nothingReported,
											sqlstate: sqlstates.checkViolation
										})
									})
								)
							)
							return
						}
						case "rejected": {
							const [first] = [...expected.refusals]
							if (first === undefined) {
								return
							}
							const [law, refusal] = first
							const [other] = Arr.filter(groupLaws(group, laws), (l) => !expected.refusals.has(l))
							if (other !== undefined) {
								mutant("mutant: an unacceptable law", refusedOutcome(other, unreported))
							}
							n.note("faithful refusal")
							switch (refusal.kind) {
								case "key": {
									assert.deepEqual(
										verdict(refusedOutcome(law, violatingKey(refusal.violations))),
										[]
									)
									const at = otherKey(group, refusal.violations)
									if (at !== undefined) {
										mutant("mutant: a non-violating key", refusedOutcome(law, at))
									}
									mutant(
										"mutant: a keyless witness of a keyed law",
										refusedOutcome(law, unreported)
									)
									return
								}
								case "keyOrUnreported": {
									assert.deepEqual(
										verdict(refusedOutcome(law, violatingKey(refusal.violations))),
										[]
									)
									assert.deepEqual(verdict(refusedOutcome(law, unreported)), [])
									const at = otherKey(group, refusal.violations)
									if (at !== undefined) {
										mutant("mutant: a non-violating key", refusedOutcome(law, at))
									}
									return
								}
								case "unreported":
									assert.deepEqual(verdict(refusedOutcome(law, unreported)), [])
									mutant(
										"mutant: a keyed witness of a native law",
										refusedOutcome(law, someKey(group))
									)
									return
							}
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "the expectation's faithful realization passes the judge and every planted mutant of it fails"
		},
		budget: { floor: 100 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/oracle/write-expect.test.ts#theWriteOraclesJudgementPassesAFaithfulRealizationAndRefusesEveryPlantedMutantOfIt:ffff.0:1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"the planted group's marked relation, keyed by a and c, held the projected key a where c, which its primary key implies, so the law model installed no UNIQUE for it (b178d293) and the oracle found no projected key G1R12(a): marked is keyed by a, b and c, its projected key a UNIQUE of its own",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "test/support/oracle/write/schema.ts",
				original:
					'\t\t"marked",\n\t\t[b("natural"), { name: "c", kind: "bool" }],\n\t\t["a", "b", "c"],\n',
				replacement:
					'\t\t"marked",\n\t\t[b("natural"), { name: "c", kind: "bool" }],\n\t\t["a", "c"],\n',
				why: "The planted marked relation keyed by a and c again, so its primary key implies its projected key a where c and the law model installs no UNIQUE for it: the oracle finds no installed projected key of it and the case dies a defect."
			},
			{
				file: "test/support/worlds/execute/build.ts",
				original:
					'\t\t\tif (typeof value === "boolean") {\n\t\t\t\treturn value ? compute.and([term]) : compute.not(term)\n\t\t\t}\n',
				replacement: "",
				why: "A selection compares a boolean field with its value again, the projected key's selector `c = true` over G1R2 and G1R12, which every builder refuses (a boolean term is a predicate itself): the planted group's schema dies a defect."
			},
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original: '\t\tif (!(lower || ch === "_" || (i > 0 && isAsciiDigit(ch.charCodeAt(0))))) {',
				replacement:
					'\t\tif ((lower || ch === "_" || (i > 0 && isAsciiDigit(ch.charCodeAt(0))))) {',
				why: 'Operator mutant (negation) at packages/engine/src/physical/install/compile.ts:239 in admittedSchema: `!(lower || ch === "_" || (i > 0 && ch >= "0" && ch <= "9"))` becomes `(lower || ch === "_" || (i > 0 && ch >= "0" && ch <= "9"))`; the property fails (lane CATCH, grizzle 0baff5d6).'
			}
		]
	})
