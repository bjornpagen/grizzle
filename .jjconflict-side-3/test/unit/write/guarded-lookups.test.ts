/**
 * A borrow statement's guard refuses a moved lookup naming the relation the lookup reads, stored or derived
 * (write/borrow/statement.ts buildGuard, write/refusal.ts ArmRefusal `lookupMoved`): its arm raises LookupMoved under
 * 40Z01, the relation as the DETAIL's and as the constraint field, which names no constraint, as a derived relation has
 * no primary key to name. metis's student workload looks up a SittingTest, a stored derived relation held under the
 * unit of its holders, and its compile died at program start on "physical: SittingTest has no primary key" where the
 * guard named the relation's primary key.
 *
 * The box, exhausted: Doc (shelf, doc, at) under unit Shelf(shelf), Counted each document's places, stored derived and
 * kept under Shelf, and Seen (tally, n) under unit Tally(tally); the call inserts a Seen at the tally it looks up at the
 * shelf and document it names, in Counted or in Doc, a row held under Shelf, which every write of Doc borrows.
 *
 * Property, per case: the write compiles; its flight holds one guard, whose arm raises LookupMoved under 40Z01 naming
 * the looked-up relation as its constraint field and in its DETAIL at no key. Oracle: specification, write/refusal.ts's
 * header: a guard raises LookupMoved at no key, the relation whose row moved as the DETAIL's relation and the
 * constraint name. Kill: the guard's arm raising the relation's primary key's name, as a put's conflict does, so the
 * compile over Counted dies, a derived relation having no primary key, and the guard over Doc names Doc's key.
 *
 * Features: a lookup of a stored derived relation; a lookup of a stored one.
 *
 * And the refusal is classified where the role served: a moved lookup aborts the write as a concurrent change, and a
 * guard reads its lookup's relation held, which the role need not write, as the counter of this box writes Seen alone.
 * The classifier accepted LookupMoved only at the relations the role writes, as it accepts PutTargetConflict, so a
 * moved lookup of a relation the role only reads, or of a stored derived relation, went unclassified and the call failed
 * as an execution failure where it is a transient one.
 *
 * Box: the box above, served by a login of the role counter, writing Seen alone and calling the case's insertion, and
 * the role shelver, writing Doc, so Doc and Counted are held. Property, per case: the counter never writes the relation
 * it looks up; its write guards that lookup alone (test/support/served-reach.ts guardedBy), its served refusals name that
 * relation as the one a guard reads, and the installation's name it among them; and the guard's refusal, LookupMoved
 * under 40Z01 at no key, classifies as an aborted write over that relation, by the served classifier and by the
 * installation's alike. Oracle: specification, write/refusal.ts's header with adapter/witness/classify.ts's: a moved
 * lookup is a concurrent change. Kills: the classifier accepting a moved lookup only at a written relation, so neither
 * classifier reads the counter's; a served role naming no guarded relation, so its classifier reads none; the
 * installation naming only its ordinary relations, so its classifier reads no moved lookup of Counted.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option, Result, String as Str } from "effect"
import { installationRefusals, installationWitness } from "#adapter/served/refusals.ts"
import type { Violation, WrittenAt } from "#adapter/witness/classify.ts"
import { servedWitness } from "#adapter/witness/index.ts"
import { StoredRelationName } from "#compiler/core/ids.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { firstCodebook, rosterCodebook } from "#compiler/ir/codes.ts"
import { rostersOf } from "#compiler/schema/own.ts"
import { changeSetDesc } from "#compiler/write/changeset/value.ts"
import { compileWrite } from "#compiler/write/program/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { testArtifacts, testCompile, writeOver } from "#test/support/compile.ts"
import { encodeRefusalDetail } from "#test/support/oracle/write/detail.ts"
import { checking } from "#test/support/policy.ts"
import { compiledLogin, rolesOf } from "#test/support/served-login.ts"
import { guardedBy, writtenBy } from "#test/support/served-reach.ts"
import { nothingReported, serverError } from "#test/support/server-error.ts"
import {
	changeOf,
	loginOf,
	Shelved,
	type Via,
	viaGen
} from "#test/unit/write/guarded-lookups.fixtures.ts"

type Feature = `a lookup of ${Via}`

/** A text literal as the guard's SQL prints it. */
const textLiteral = (text: string): string => `'${text}'::"pg_catalog"."text"`

const checked = checking(Shelved)
const artifacts = succeeded(testArtifacts(Shelved, testCompile))

/** A borrow statement's guard refuses a moved lookup naming the relation it reads, stored or derived. */
export const aGuardRefusesAMovedLookupNamingTheRelationItReads = property.exhaust(finite(viaGen), {
	needs: {},
	situations: ["a lookup of Counted", "a lookup of Doc"] satisfies ReadonlyArray<Feature>,
	check: (_, k: Case<Feature>) => (via) =>
		Effect.sync(() => {
			k.note(`a lookup of ${via}`)
			const program = succeeded(
				compileWrite(
					checked,
					defined(changeSetDesc(changeOf(via)), "a ChangeSet"),
					writeOver(artifacts)
				),
				"the write compiles"
			)
			const guards = Arr.filter(
				program.artifact.statements,
				(s) => s.step.kind === "borrow" && s.step.statement === "guard"
			)
			assert.equal(guards.length, 1, "the flight holds one guard")
			const sql = defined(guards[0], "the guard").spec.sql
			assert.ok(
				Str.includes(
					Arr.join(Arr.map(["40Z01", via, `a["LookupMoved","${via}",[],[]]`], textLiteral), ", ")
				)(sql),
				`the guard raises LookupMoved under 40Z01 naming ${via} as its constraint field and in its DETAIL: ${sql}`
			)
		}),
	box: "Doc under unit Shelf, Counted its documents' places stored derived under Shelf, Seen under unit Tally; the call inserts a Seen at the tally it looks up in Counted or in Doc",
	oracle: {
		kind: "specification",
		name: "a guard raises LookupMoved at no key, the relation whose row moved as the DETAIL's relation and the constraint name (write/refusal.ts header)"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/write/borrow/statement.ts",
			original: 'refusal: { kind: "lookupMoved", relation: a.relation }',
			replacement:
				'refusal: { kind: "putTargetConflict", relation: a.relation, constraint: w.names.primaryKey(a.relation), key: [] }',
			why: "The guard's arm raising the looked-up relation's primary key's name, as a put's conflict does: the compile over Counted dies on its missing primary key, as metis's over SittingTest did, and the guard over Doc names Doc's key."
		}
	]
})

/** A statement of the counter's write, which no classification of a moved lookup asks to judge. */
const anyStatement: WrittenAt = {
	relations: [],
	judge: () => assert.fail("a moved lookup's classification judges no facts"),
	above: () => assert.fail("a moved lookup's classification judges no CHECK above")
}

/** A moved lookup's refusal classifies as an aborted write, served and installed alike, at a relation it never writes. */
export const aMovedLookupClassifiesAsAConcurrentChangeAtTheRelationItReads = property.exhaust(
	finite(viaGen),
	{
		needs: {},
		situations: ["a lookup of Counted", "a lookup of Doc"] satisfies ReadonlyArray<Feature>,
		check: (_, k: Case<Feature>) => (via) =>
			Effect.gen(function* () {
				k.note(`a lookup of ${via}`)
				const compiled = yield* Effect.result(
					compiledLogin(loginOf(via), (owned) => firstCodebook(rostersOf(owned)))
				)
				if (Result.isFailure(compiled)) {
					return assert.fail(`the login compiles: ${Formatter.format(compiled.failure)}`)
				}
				const { back } = compiled.success
				const role = defined(
					Arr.findFirst(rolesOf(compiled.success), (r) => r.served.name === "counter").pipe(
						Option.getOrUndefined
					),
					"the role counter"
				)
				assert.ok(
					!writtenBy(role.served).has(StoredRelationName(via)),
					`the counter never writes ${via}`
				)
				assert.deepEqual(
					[...guardedBy(role.served)],
					[via],
					`the counter's write guards its lookup of ${via} alone`
				)
				assert.deepEqual(
					[...role.served.refusals.guarded],
					[via],
					`the counter's served refusals name ${via} as the one relation a guard reads`
				)
				assert.ok(
					installationRefusals(role.compiled.artifacts).guarded.has(via),
					`the installation's refusals name ${via} as a relation a guard reads`
				)
				const failure = serverError({
					...nothingReported,
					sqlstate: sqlstates.grizzleConcurrentChange,
					constraint: via,
					detail: encodeRefusalDetail({ kind: "change", reason: "LookupMoved", relation: via }, [])
				})
				const expected: Violation = {
					kind: "aborted",
					reason: { _tag: "LookupMoved", relation: via }
				}
				const cut = servedWitness(role.served.refusals, back.above, rosterCodebook(back.rosters))
				assert.deepEqual(
					cut.classify(failure, anyStatement),
					expected,
					`the served classifier reads the counter's moved lookup of ${via} as a concurrent change`
				)
				assert.deepEqual(
					installationWitness(role.compiled.artifacts, back.above).classify(failure, anyStatement),
					expected,
					`the installation's classifier reads the counter's moved lookup of ${via} as a concurrent change`
				)
			}),
		box: "Doc under unit Shelf, Counted its documents' places stored derived under Shelf, Seen under unit Tally; a login of the role counter, writing Seen alone, whose call inserts a Seen at the tally it looks up in Counted or in Doc, and the role shelver, writing Doc",
		oracle: {
			kind: "specification",
			name: "a guard raises LookupMoved naming the relation whose row moved (write/refusal.ts header), a relation it reads held and need not write, and a moved lookup aborts the write as a concurrent change (adapter/witness/classify.ts)"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/witness/classify.ts",
				original: 'const raisedAt = read.reason === "LookupMoved" ? names.guarded : names.stored',
				replacement: "const raisedAt = names.stored",
				why: "A moved lookup accepted only at a relation the role writes, as a put's conflict is: the counter never writes the relation it looks up, so its refusal goes unclassified, served and installed, and its call fails as an execution failure where it is a transient one."
			},
			{
				file: "packages/grizzle/src/adapter/served/project.ts",
				original: "new Set(guardedRelations(Arr.flatMap(writes, (write) => write.locks.borrows)))",
				replacement: "new Set<string>()",
				why: "A served role's refusals naming no relation a guard reads: its file classifies no moved lookup, though its writes' guards raise them."
			},
			{
				file: "packages/grizzle/src/adapter/served/refusals.ts",
				original:
					'\t\t\t\t\tcase "relation":\n\t\t\t\t\tcase "stored":\n\t\t\t\t\t\treturn [r.name]\n',
				replacement:
					'\t\t\t\t\tcase "relation":\n\t\t\t\t\t\treturn [r.name]\n\t\t\t\t\tcase "stored":\n',
				why: "An installation's refusals naming its ordinary relations alone as those a guard reads: a moved lookup of Counted, stored derived, goes unclassified by the installation's classifier."
			}
		]
	}
)
