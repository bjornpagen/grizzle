/**
 * A full role's declared contexts are what its served Db decodes from the token: a program over the schema matching
 * them writes exactly as the token's claims say.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Result } from "effect"
import { Db } from "#adapter/public/db.ts"
import {
	Account,
	ActedAs,
	accounts,
	type ContextsFeature,
	contextsCases,
	expected,
	featuresOf,
	payloadOf,
	Sitting,
	sittingNumber,
	sittingsAt,
	sittingsTemplate,
	Started
} from "#test/pg/served/role-contexts.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf } from "#test/support/worlds.ts"

const situations = [
	"the student's own sitting started",
	"another student's sitting unchanged",
	"a subject with no account unchanged",
	"an act recorded",
	"no act recorded nothing",
	"no subject refused at token",
	"an act that is no object refused at token"
] as const satisfies ReadonlyArray<Reached<ContextsFeature>>

/** A full role's declared contexts are what its served Db decodes from the token, so a program over the schema matching them writes exactly as the token's claims say. */
export const aFullRolesDeclaredContextsAreWhatItsServedDbDecodesFromTheTokenSoAProgramOverTheSchemaMatchingThemWritesExactlyAsTheTokensClaimsSay =
	property.explore(contextsCases, {
		needs: { sittings: Substrate.fresh(sittingsTemplate) },
		situations,
		check:
			({ sittings }, cx: Case<ContextsFeature>) =>
			(c) =>
				Effect.scoped(
					Effect.flatMap(sittings, (taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								const m = taken.value
								const { desk } = sittingsAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "sittings owner" })
								const names = namesOf(m)
								yield* owner.query(
									`INSERT INTO ${names.table(Account)} (${names.column(Account, "clerk")}, ${names.column(Account, "person")}) VALUES ${Arr.join(
										Arr.map(accounts, (a) => `('${a.clerk}', '${a.person}')`),
										", "
									)}`,
									[]
								)
								yield* owner.query(
									`INSERT INTO ${names.table(Sitting)} (${names.column(Sitting, "number")}, ${names.column(Sitting, "student")}) VALUES (${sittingNumber}, '${c.student}')`,
									[]
								)
								for (const feature of featuresOf(c)) {
									cx.note(feature)
								}
								const answer = expected(c)
								const served = yield* servedFixture(m, desk)
								return yield* Effect.gen(function* () {
									const opened = yield* Effect.result(
										Db.open(served.login.roles.student, { token: tokenOf(payloadOf(c)) })
									)
									if (answer.kind === "refused") {
										assert.ok(
											Result.isFailure(opened),
											`a token of ${Formatter.format(payloadOf(c))} opens no Db`
										)
										assert.equal(opened.failure.stage, "token", "the stage the token is refused at")
										return
									}
									if (Result.isFailure(opened)) {
										return assert.fail(
											`a token of ${Formatter.format(payloadOf(c))} was refused: ${opened.failure.message}`
										)
									}
									const db = opened.success
									const params = { number: sittingNumber }
									const start = yield* writeAnswerOf(
										db.workload.startAsStudent.once({ params, facts: {} })
									)
									const act = yield* writeAnswerOf(db.workload.actedAs.once({ params, facts: {} }))
									assert.equal(
										start._tag,
										answer.started.length > 0 ? "accepted" : "unchanged",
										"the start's outcome"
									)
									assert.equal(
										act._tag,
										answer.acted.length > 0 ? "accepted" : "unchanged",
										"the act's outcome"
									)
									const started = yield* owner.values(
										`SELECT ${names.column(Started, "number")} FROM ${names.table(Started)}`,
										[]
									)
									const acted = yield* owner.values(
										`SELECT ${names.column(ActedAs, "number")}, ${names.column(ActedAs, "actor")} FROM ${names.table(ActedAs)}`,
										[]
									)
									assertThat(
										Arr.map(started, (row) => Number(row[0])),
										multisetOf(answer.started),
										"the sittings started: the student's own alone"
									)
									assertThat(
										Arr.map(acted, (row) => [Number(row[0]), String(row[1])] as const),
										multisetOf(answer.acted),
										"the acts recorded: the act claim's staff member alone"
									)
								}).pipe(Effect.scoped, withLayer(served.layer))
							}).pipe(Effect.scoped),
							Substrate,
							taken.substrate
						)
					)
				),
		oracle: {
			kind: "specification",
			name: "the start and the act each write exactly as the token's sub and act claims say"
		},
		/**
		 * Its budget:
		 *
		 * @limitKind derived
		 * @owner test/pg/served/role-contexts.test.ts, this property's search
		 * @unit cases: the rotating stream's runs, and the steered phase's most
		 * @scope one search of this property in one run, on any run seed: its floor, its steered phase and its rotating
		 *   stream
		 * @derivation runs 24, the rotating stream's exploration as it stood, which no claim reads; steered, one case per
		 *   situation: each steered case reaches the situation its turn aims at by construction (role-contexts.fixtures.ts
		 *   contextsCases, an aim for every situation), and the runner's turns aim a window's cases at distinct pending
		 *   situations (the toolchain's features.ts Turns), so none is pending after as many steered cases as there are
		 *   situations, where it was 24, the space's size. Each kill's witness is a situation's case: an act recorded,
		 *   which records the student where Acting reads the token's top-level sub and nothing where the served role
		 *   drops Acting; and no act recorded nothing, which records the student where Acting reads that sub
		 */
		budget: { runs: 24, steered: situations.length },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/db/claims.ts",
				original: "\tconst claim = context.claim\n",
				replacement: "\tconst claim: string | undefined = undefined\n",
				why: "every context is read from the token's top level, so Acting reads the student's own sub: an act records the student, and a token without an act claim records one too."
			},
			{
				file: "packages/grizzle/src/adapter/served/login.ts",
				original:
					'\tconst contexts = world.kind === "role" ? Rec.values(world.role.contexts) : []\n',
				replacement:
					'\tconst contexts = world.kind === "role" ? Rec.values(world.role.contexts).slice(1) : []\n',
				why: "the served role drops its first declared context, Acting, from what its Db decodes: an act claim records nothing."
			}
		]
	})
