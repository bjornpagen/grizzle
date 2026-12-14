/**
 * A wait for the ledger's head (packages/grizzle/src/adapter/pool/head.ts, public adapter/public/head.ts waitForHead)
 * answers once, on the database's own signals, by its deadline: the head's NOTIFY at a migration's COMMIT, which every
 * apply transaction that may move the head sends (adapter/migrate/apply.ts fenceOf), and the ledger's lock taken in its
 * queue while a migration holds it; and the fence tells an image ahead of the head from one past it (engine
 * physical/ddl/ledger.ts snapshotGuardDdl: Behind where no folder records the image's target, Migrated where one does
 * and the head is past it), so an ordinary migration deployed before its migrate waits, never fences its new image.
 *
 * Each case, on a fresh clone: the real fence and guard in a fresh schema, one complete folder (test/support/flight/
 * model.ts fenceSql); the head watch over a session of the owner; and a migration of one transaction of the runner's own
 * statements (its fence, the next folder's row, the head), held until the fact each situation needs
 * (head-wait.fixtures.ts).
 *
 * Oracle: the specification (head-wait.fixtures.ts expectedHead): AtHead at the head, and once the migration to the
 * image commits, whether the wait joined before it began or while it held the ledger; PastHead once the head is past
 * the image, never AtHead read under a migration still running; DeadlineExpired while the migration outlasts the
 * deadline; the served call of an image ahead refused Behind, of one past it Migrated.
 *
 * Features: each situation (headSituations).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	expectedHead,
	headCases,
	type HeadSituation,
	runHeadCase
} from "#test/pg/adapter/head-wait.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A wait for the head answers its image's verdict once, by notification or the ledger's lock, by its deadline. */
export const aWaitForTheHeadAnswersOnceTheMigrationCommitsOrItsDeadlinePasses = property.exhaust(
	finite(headCases),
	{
		box: "the real fence and guard in a fresh schema, a head watch over the owner's session, and a migration of the runner's own statements, at each situation",
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"atHead",
			"behind",
			"midMigration",
			"oldMidMigration",
			"past",
			"deadline"
		] satisfies ReadonlyArray<Reached<HeadSituation>>,
		check:
			({ substrate }, cx: Case<HeadSituation>) =>
			(x) =>
				runHeadCase(x).pipe(
					Effect.map((outcome) => {
						cx.note(x)
						assert.deepEqual(outcome, expectedHead(x))
					}),
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "specification",
			name: "AtHead once the head admits the image, PastHead once it is past it, DeadlineExpired while a migration outlasts the deadline; a served call of an image ahead Behind, of one past it Migrated"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/pool/head.ts",
				original:
					"\t\tyield* rowsAlone(session, preparedStatement(spec.head.listen, []), unbounded).pipe(\n",
				replacement:
					"\t\tyield* rowsAlone(session, preparedStatement(spec.head.bound, [textParam(\"1\")]), unbounded).pipe(\n",
				why: "The watch never LISTENs: no migration's COMMIT wakes it, so a wait that joined before the migration began reads Behind once and waits out its deadline, DeadlineExpired where the property expects AtHead."
			},
			{
				file: "packages/grizzle/src/adapter/pool/head.ts",
				original:
					"\t\t\t\t[preparedStatement(spec.head.bound, [textParam(String(millis))]), lock, admission],\n",
				replacement:
					"\t\t\t\t[preparedStatement(spec.head.bound, [textParam(String(millis))]), admission, admission],\n",
				why: "A check takes no ledger lock: under a migration still running it reads the head as it stood, the old image admitted, AtHead where the property expects PastHead once the migration commits."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/apply.ts",
				original: "\t\t\t\tnotified\n\t\t\t]\n",
				replacement: "\t\t\t]\n",
				why: "The runner's transactions notify nothing: a wait joined before the migration began is woken by nothing and waits out its deadline, DeadlineExpired where the property expects AtHead."
			},
			{
				file: "packages/engine/src/physical/ddl/ledger.ts",
				original:
					"\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t{ kind: \"assign\", target: verdictName, value: verdictText(\"behind\") }\n",
				replacement:
					"\t\t\t\t\t\t\t\t\t\t\t\t\t\t\t{ kind: \"assign\", target: verdictName, value: verdictText(\"migrated\") }\n",
				why: "The guard reads an image no folder has reached as past the head, as before the split: an ordinary migration's new image, deployed before its migrate, is refused Migrated and its wait answers PastHead, where the property expects Behind and AtHead."
			}
		]
	}
)
