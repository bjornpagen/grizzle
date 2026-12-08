/**
 * The worlds model's oracle on a write's compile phase alone, with no PostgreSQL: over an installation of the documents
 * base built through the public builders, a lawful reality and a Db of one of its roles (a writing one where the
 * installation holds any), one apply the worlds suites draw for that Db (generate/action.ts actionGen, its kinds
 * cut to apply under drawn validity weights, so its stale and wild facts and relations come along). The ChangeSet is
 * the one the executor serves (execute/session.ts plannedWrite), compiled with compileWrite against the role's
 * artifacts under every context's claims, as the workload's plan compiles it, then under the Db's, and its array
 * members served as a call supplies them (execute/offline.ts offlineServed), as the served compile compiles it, its
 * flight proved over what the installation's roles may write as its draft records it (execute/catalog.ts
 * draftedWrites), the writes the served compile reads from the snapshot. It compiles exactly where the model's outcomes
 * for the action exclude `compile-refused`, and the model refuses it when it compiles on every branch or on none.
 *
 * Every refusal over a write the model admits fails here, whatever its kind, so a description the compiler builds for
 * itself and then refuses is caught on every seed of the unit tier. Required: both verdicts, and the additions the
 * model admits, through a query entry and written whole. A witness whose turn aims at a situation no witness reached
 * yet writes under the documents base's README-shaped worlds, its action aimed at it (caseSpace): the exhaustive box
 * offers an apply the model admits past its compile, one it refuses there, and one of each addition, so the aimed draw
 * takes one (generate/weights.ts Aims `every`). A closed change, a put or a delete of an immutable relation, which no
 * draw states, is judged by the same check over a fixed box of each through each relation a role of the README-shaped
 * worlds writes (closedChangeGen).
 *
 * The oracle is a second implementation: the worlds model's compile rules against grizzle's compile of the write the
 * executor serves.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Record as Rec, Result } from "effect"
import type { CompileError } from "#compiler/core/errors.ts"
import type { UnservedMember } from "#compiler/served/unserved.ts"
import { messageOf } from "#test/support/message.ts"
import { draftedWrites } from "#test/support/worlds/execute/catalog.ts"
import { offlineServed, parsedChange } from "#test/support/worlds/execute/offline.ts"
import { plannedWrite } from "#test/support/worlds/execute/session.ts"
import { additionsOf } from "#test/support/worlds/features.ts"
import { settle, step } from "#test/support/worlds/model/step.ts"
import {
	type CompileCase,
	caseSpace,
	closedChangeGen,
	type CompileFeature,
	refusalOf
} from "#test/unit/world-model/compile.fixtures.ts"

/**
 * A case's apply compiles exactly where the model admits it past its compile: the model refuses it there on every
 * branch or on none, and grizzle refuses the write the executor serves, when it plans it or when it serves its members
 * offline, exactly where the model does. A case notes its verdict, and an admitted one its additions.
 */
const compilesWhereAdmitted =
	(c: Case<CompileFeature>) =>
	({ install, built, names, role, session, state, action }: CompileCase) =>
		Effect.gen(function* () {
			if (action.kind !== "apply") {
				return assert.fail(`an apply, not ${action.kind}`)
			}
			const branches = Arr.map(step(state, action), (s) => settle(s, () => names))
			const refused = Arr.filter(branches, (b) => b.observation.kind === "compile-refused")
			assert.ok(
				refused.length === 0 || refused.length === branches.length,
				`the model refuses ${Formatter.format(action)} when it compiles on some branches only`
			)
			const drafted = yield* Effect.orDie(draftedWrites(built, install.base.name))
			const value = defined(built.roles[role.name], `the role ${role.name} as built`)
			const write = yield* plannedWrite(install.base, { role, value }, action.strata, action.reads)
			const refusal: CompileError | UnservedMember | undefined = Result.isFailure(write)
				? write.failure
				: refusalOf(
						offlineServed(
							value,
							parsedChange(write.success.changes),
							new Set(Rec.keys(session.facts)),
							drafted
						)
					)
			if (refused.length === 0) {
				if (refusal !== undefined) {
					return assert.fail(
						`the model admits ${Formatter.format(action)} past its compile, and grizzle refuses it: ${messageOf(refusal)}`
					)
				}
				c.note("compiled")
				c.noteAll(additionsOf(state, action))
				return
			}
			assert.ok(
				refusal !== undefined,
				`the model refuses ${Formatter.format(action)} when it compiles, and grizzle compiles it`
			)
			c.note("compile-refused")
		})

/**
 * The worlds model's compile rules compile a write exactly where the model admits it past its compile.
 *
 * Every situation is aimed (caseSpace), so its steered phase takes one case per situation.
 */
export const theWorldsModelsCompileRulesCompileAWriteExactlyWhereTheModelAdmitsItPastItsCompile =
	property.explore(caseSpace, {
		needs: {},
		check: (_, c: Case<CompileFeature>) => compilesWhereAdmitted(c),
		oracle: {
			kind: "second-implementation",
			name: "the worlds model's compile rules, against grizzle's served compile of the write"
		},
		budget: { floor: 20 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/world-model/compile.test.ts#theWorldsModelsCompileRulesCompileAWriteExactlyWhereTheModelAdmitsItPastItsCompile:-:0.1.0.1.0.0.0.1.1.0.0.0.1.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.1.0.1.2.3q.0.0.0.0.0.1.0.0.1.1.0.0.1.1.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.1.0.0.0.0.1.1.0.0.0.1"
				),
				reason:
					"an insert through View0 then its delete in a stratum of its own, both sides of View0's delta read back, by a session whose claims hold no Tenant, the context View0 fills its doc from: the served member is planned under every context's claims, where both strata write Share, so grizzle refuses its read-backs as crossing statements for every caller, as the model does (NEGZERO2's replay at 46905a719 compiled it under the session's claims alone)",
				since: "2026-11-20"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/compile.test.ts#theWorldsModelsCompileRulesCompileAWriteExactlyWhereTheModelAdmitsItPastItsCompile:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.fuz.242.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.2.0.0.0.1.1"
				),
				reason:
					"a put of one Doc read back, Doc keyed on (org, words) beside its id: the put split by its unique values (uniqueSplit) made its added rows two statements', its update's and its insert half's, and generate refused the read-back (ReadBackCrossesStatements), a served put refused (lane STRANGER at main 74cca52e)",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/compile.test.ts#theWorldsModelsCompileRulesCompileAWriteExactlyWhereTheModelAdmitsItPastItsCompile:-:0.0.0.1.0.1.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.0.0.0.n6.2.0.1.0.0.0.0.0.0.0.0.0.1.1.0.0.1.0.0.0.0.1.0.0.0.0.0.0.1.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.1"
				),
				reason:
					"an insert of one Doc that reads View0 back, View0 a union over the closed Tier, so its view's definition holds each id's decoded name beside its code, a target of no column name of its own: the isolation facts read the view as a derived table of its definition by the view's column names, and died an ICE, a derived table's query naming every output it delivers (census I7, lane LOWER-ICE at main 0a6e28ed)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/compile.test.ts#theWorldsModelsCompileRulesCompileAWriteExactlyWhereTheModelAdmitsItPastItsCompile:-:0.0.0.1.0.0.0.1.1.0.0.0.0.0.0.0.1.0.1.0.0.1.1.1.0.1.1.0.1.0.0.1.11y4.3.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.1.0.0.0.0.1.0.0.0.1.7.0.0.0.0.0.0.1.0.0.0.1.0.1.0.1.0.9f.0.0.2.0.0.0.0.1.0.1.1.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.2.2.0.0.0.0"
				),
				reason:
					"a put of one Doc through View2, the docs at words 0 whose owner is the session's sub while Tier holds Free, beside an insert of a Share: the admission reads each row of the put's input under an alias of its statement's, and the entry's membership of the row, inlined under it, named its own FROM items from r1 and took that alias, so the row it read was its own subquery's and the printer's scope check died an ICE (lane G-BORROWS at main 99cb05d0, first bad 262c3d6e)",
				since: "2026-12-04"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/compile.test.ts#theWorldsModelsCompileRulesCompileAWriteExactlyWhereTheModelAdmitsItPastItsCompile:-:5.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.0.0.0.1.1.0.0.0.1.1.0.27.0.0.0.0.0.0.0.0.0.0.1.4.0.mn.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0.0.0.0.0"
				),
				reason:
					"an insert of one Doc through View0, whose flight reads Share, a relation no role of the installation writes, so sealed as served, the served compile proving the flight over the writes the installation's snapshot records: the offline compile proved it over every relation written by a direct writer (test/support/compile.ts writeLocks), so Share was a borrow site whose key needs a lookup of Doc, and it refused the write OutsideRole where the model and the served compile admit it (lane S-MODEL, COMPILE-LOCKS at main 4199d123)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t\tnamedQuery(this.#statement.fresh(definition.query), definition.columns),\n",
				replacement: "\t\t\t\t\tthis.#statement.fresh(definition.query),\n",
				why: "A read of a query entry's view reads its definition by the names its targets carry, not by the view's columns in order (program/isolation/extract.ts #defined), so a view of a closed id, whose decoded name names no column, is an ICE when its write's isolation facts are extracted."
			},
			{
				file: "packages/engine/src/write/put/choose.ts",
				original: '\t\t\t\t\t\treturn primary.kind === "key" && !deltaRead.has(action.relation)\n',
				replacement: '\t\t\t\t\t\treturn primary.kind === "key"\n',
				why: "A put of a relation a read-back reads a delta of is split by its unique values: its added rows are its update's and its insert half's, two statements', and the compile refuses the read-back Doc's put serves."
			},
			{
				file: "packages/engine/src/write/entry/precheck.ts",
				original:
					"\t\t\t\t\t\t\t\t\tnames: w.names,\n\t\t\t\t\t\t\t\t\tcatalog: check.catalog,\n\t\t\t\t\t\t\t\t\trow: value,\n\t\t\t\t\t\t\t\t\tcomposing: w.cx.supply\n",
				replacement:
					"\t\t\t\t\t\t\t\t\tnames: w.names,\n\t\t\t\t\t\t\t\t\tcatalog: check.catalog,\n\t\t\t\t\t\t\t\t\trow: value,\n\t\t\t\t\t\t\t\t\tcomposing: undefined\n",
				why: "An entry's membership inlined into its admission's statement composes none of its names with the statement's: it names its FROM items from r1 again, where its row reads the statement's aliases, so one of them takes the alias of the input whose row it reads, and View2's admitted put is an ICE at the printer's scope check (sql/scope.ts)."
			},
			{
				file: "packages/engine/src/core/errors.ts",
				original: '\tError.isError(value) && "_tag" in value && value._tag === "CompileError"',
				replacement: "\tfalse",
				why: 'Operator mutant (boolean-return) at packages/engine/src/core/errors.ts:1015 in isCompileError: `Error.isError(value) && "_tag" in value && value._tag === "CompileError"` becomes `false`; the property fails (lane CATCH, grizzle 0baff5d6).'
			}
		]
	})

/**
 * The worlds model's compile rules refuse every closed change, as grizzle does.
 *
 * Property: over the closed changes of the documents base's README-shaped worlds (compile.fixtures.ts closedChangeGen),
 * a put and a delete of no facts through each immutable relation a role writes, applied alone through the role's Db
 * with no claims over the empty reality, the write compiles exactly where the model admits it past its compile, as a
 * drawn apply does above (compilesWhereAdmitted): grizzle refuses each when it compiles (core/refusals.ts
 * closedChangeRefusals), and so must the model. No draw states a closed change (model/session/writes.ts writtenOps),
 * so this box is the model's one witness of refusing it. Oracle: a second implementation, the worlds model's compile
 * rules against grizzle's compile of the write the executor serves.
 */
export const theWorldsModelsCompileRulesRefuseEveryClosedChangeAsGrizzleDoes = property.exhaust(
	finite(closedChangeGen),
	{
		box: "the closed changes of the documents base's README-shaped worlds: a put and a delete of no facts through each immutable relation a role writes, the job's Org and the admin's Org and Visit (6 cases)",
		needs: {},
		situations: ["compile-refused"] satisfies ReadonlyArray<Reached<CompileFeature>>,
		check: (_, c: Case<CompileFeature>) => compilesWhereAdmitted(c),
		oracle: {
			kind: "second-implementation",
			name: "the worlds model's compile rules, against grizzle's served compile of the write"
		},
		kept: [],
		kills: [
			{
				file: "test/support/worlds/model/session/apply.ts",
				original:
					"\t\t\t\t({ op, written }) => written === undefined || !writtenOps(base, written).includes(op.kind)\n",
				replacement: "\t\t\t\t({ written }) => written === undefined\n",
				why: "The model's compile takes every op through a relation the role writes, a put or a delete of a closed one among them, and leaves grizzle's refusal of a closed relation's change to the SQL phase: the model admits each closed change past its compile, and grizzle refuses it there; this property fails."
			}
		]
	}
)
