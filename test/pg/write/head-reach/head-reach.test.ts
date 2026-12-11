/**
 * No role reaches a place's head (physical/ddl/stamps.ts, physical/ddl/roles.ts), on PostgreSQL 19: a role that writes
 * a place's relation through a filtered query entry holds no privilege on any head's table, so it neither reads another
 * group's head nor deletes it, and no EXECUTE on the head's stamp function, which its flights call as the writer, so a
 * direct call of it at a group its filter excludes is refused (42501) and the group's next lawful insert takes the place
 * after its last, its places gapless from 0.
 *
 * Schema (head-reach.fixtures.ts): Claim(step, attempt place, kind) keyed (step, attempt); `clerk` writes Claim where
 * kind = 1, `filer` inserts any claim. The box, exhausted: filer files one or two claims of kind 2 at step 2, each call
 * its own transaction; then clerk, by SET ROLE in a session of the owner's, calls step 2's group's stamp directly once
 * or twice, each in its own transaction; then filer files one more claim of kind 2 at step 2.
 *
 * Properties, per case: no role but the owner holds any privilege on Claim's head's table; clerk holds EXECUTE on no
 * stamp function, and each direct call is refused 42501; filer's last call adds its claim; step 2's attempts are exactly
 * 0..n, n the claims filed.
 *
 * Oracle: the specification, docs/reads-and-writes.md "Places" ("Its group's own"). Red at grizzle 07a5d10d
 * (neon-cutover mig-roles-ddl#own-1 and #own-2): clerk held SELECT and DELETE on Claim's head's table, and a direct
 * stamp advanced the group's head, so filer's next claim stored attempt n + 1, a gap at n; red at grizzle dc411bcb
 * (NC-HEAD-GRANT): clerk held EXECUTE on the stamp, and its direct call was answered.
 *
 * Features: a group of one or two stored places, stamped directly once or twice.
 */
import { assert, nonEmpty } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { Db } from "#adapter/public/db.ts"
import { claimsAt, claimsTemplate } from "#test/pg/write/head-reach/head-reach.fixtures.ts"
import { writeAnswerOf } from "#test/support/calls.ts"
import { bounded } from "#test/support/deadline.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { servedFixture } from "#test/support/served-db.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"

type Reached = "one stored place" | "two stored places" | "stamped once" | "stamped twice"

/** A case: the claims filer files before clerk's stamps, and clerk's direct stamps of their group. */
interface Reach {
	readonly filed: 1 | 2
	readonly stamps: 1 | 2
}

const reaches: ReadonlyArray<Reach> = [
	{ filed: 1, stamps: 1 },
	{ filed: 1, stamps: 2 },
	{ filed: 2, stamps: 1 },
	{ filed: 2, stamps: 2 }
]

/** A filtered writer's direct stamp of a group outside its filter leaves the group's places gapless, and no role holds
 * any privilege on a head's table. */
export const aFilteredWriterReachesNoHeadOutsideItsRows = property.exhaust(
	finite((s) => s.draw(element(nonEmpty(reaches, "the box holds a reach")))),
	{
		needs: { claims: Substrate.fresh(claimsTemplate) },
		situations: [
			"one stored place",
			"two stored places",
			"stamped once",
			"stamped twice"
		] satisfies ReadonlyArray<ReachedOf<Reached>>,
		check:
			({ claims }, c: Case<Reached>) =>
			(reach: Reach) =>
				claims.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(
							Effect.gen(function* () {
								c.note(reach.filed === 1 ? "one stored place" : "two stored places")
								c.note(reach.stamps === 1 ? "stamped once" : "stamped twice")
								const m = taken.value
								const s0 = claimsAt(m.declared)
								const s = yield* Substrate
								const owner = yield* s.session({ ...ownerSession(), label: "claims owner" })
								const claim = namesOf(m).table(s0.Claim)
								const served = yield* servedFixture(m, s0.login)
								const file = Effect.gen(function* () {
									const db = yield* Db.open(served.login.roles.filer, {})
									return yield* db.workload.file
										.once({ params: {}, facts: { insert: { Claim: [{ step: 2, kind: 2 }] } } })
										.pipe(writeAnswerOf)
								}).pipe(withLayer(served.layer))
								for (let i = 0; i < reach.filed; i++) {
									yield* file
								}
								const heads = yield* owner.values(
									`SELECT c.oid::regclass::text, (SELECT count(*) FROM aclexplode(coalesce(c.relacl, '{}')) AS a WHERE a.grantee <> c.relowner) FROM pg_class AS c WHERE c.relkind = 'r' AND starts_with(c.relname, '__head_claim_attempt_')`,
									[]
								)
								assert.equal(
									heads.length,
									1,
									`the installation holds Claim's head: ${Formatter.format(heads)}`
								)
								assert.deepEqual(
									Arr.filter(heads, ([, granted]) => Number(granted) > 0),
									[],
									"no role but the owner holds any privilege on a head's table"
								)
								const roles = yield* owner.values(
									`SELECT rolname::text FROM pg_roles WHERE rolname = $1 || '__clerk'`,
									[m.declared]
								)
								assert.equal(roles.length, 1, "clerk's role, of this installation's schema")
								const clerk = String(roles[0]?.[0])
								const granted = yield* owner.values(
									`SELECT routine_name FROM information_schema.role_routine_grants WHERE grantee = $1 AND routine_name LIKE '\\_\\_stamp\\_%'`,
									[clerk]
								)
								assert.deepEqual(granted, [], "clerk holds EXECUTE on no stamp function")
								const stamps = yield* owner.values(
									`SELECT p.oid::regproc::text FROM pg_catalog.pg_proc AS p WHERE p.proname LIKE '\\_\\_stamp\\_%'`,
									[]
								)
								assert.equal(
									stamps.length,
									1,
									`Claim's one stamp function: ${Formatter.format(stamps)}`
								)
								const fn = String(stamps[0]?.[0])
								for (let i = 0; i < reach.stamps; i++) {
									yield* owner.query(`SET ROLE "${clerk}"`, [])
									const called = yield* Effect.result(
										owner.values(`SELECT * FROM ${fn}(ARRAY[2])`, [])
									)
									yield* owner.query(`RESET ROLE`, [])
									assert.equal(
										called._tag === "Failure" ? pgErrorFields(called.failure)?.code : undefined,
										"42501",
										"clerk's direct call of the stamp is refused: its flights call it as the writer"
									)
								}
								yield* file
								const attempts = yield* owner.values(
									`SELECT attempt FROM ${claim} WHERE step = 2 ORDER BY attempt`,
									[]
								)
								assert.deepEqual(
									Arr.map(attempts, ([a]) => BigInt(String(a))),
									Array.from({ length: reach.filed + 1 }, (_, i) => BigInt(i)),
									"step 2's attempts are gapless from 0 after the direct stamps"
								)
							}),
							Substrate,
							taken.substrate
						)
					),
					Effect.scoped,
					bounded
				),
		oracle: { kind: "specification", name: `docs/reads-and-writes.md "Places": its group's own` },
		box: "one or two claims filed at step 2, then one or two direct stamps of step 2's group by clerk, then one claim filed",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: "\t\t\t\t\torderBy: [desc(place)],\n",
				replacement: "\t\t\t\t\torderBy: [asc(place)],\n",
				why: "A place stamped one past its group's least place, not its greatest: filer's next claim at a group of two or more stamps a place the group holds, and is refused at the key."
			},
			{
				file: "packages/engine/src/physical/ddl/stamps.ts",
				original: "\t\t\t\tddl: [fn, revokeFunction],\n",
				replacement: "\t\t\t\tddl: [fn],\n",
				why: "A stamp function PUBLIC executes: clerk calls Claim's stamp directly and is answered, though only its flights may stamp, as the writer."
			}
		]
	}
)
