import { assert } from "@bjornpagen/testing/assert"
/**
 * A read that matches a selective owner fact at the call's values and the entries at that fact's id finds them by one
 * range of the fact's index, each entry probed at its key per row of it, whether the entries are a base relation or a
 * stored derived relation: a stored derived relation's table is a table with keys like any other, and the read of it is
 * judged on the index that serves it (analysis/derived/storage.ts indexedKeys, ir/derived.ts servedDag). Before, Live,
 * qti-pie's LiveEntry over Entry(id, kind, at), was keyed in the lowering by its proof's order, (at, id, kind), which no
 * index of its table has, its primary key (id, kind, at), so the owner fact's pairs bound no prefix of it, the owner's
 * side never drove the existence test (cte-policy semiJoinDriven), and Live drove at its kind alone, O(kind), one
 * EXISTS subplan of Owner per entry of the kind (qti-pie TIMEBACK-PERF), where the base relation's read led with Owner.
 *
 * - **Property:** each variant (derived-drive.fixtures.ts) installs the schema as `grizzle generate` drafts it, compiles
 *   the read as a served Db of its world compiles it (test/support/advice.ts servedRead) and, in each pg_class state
 *   (test/pg/physical/serving.ts inEveryState), 4,096 entries of one kind filled, eight to an owner, runs its served
 *   statement at an owner under no advice (advice.ts unadvisedRun), as an installation whose planAdvice is "absent".
 * - **Oracle:** PostgreSQL 19's executed plan: Owner read once, by an index range at its owner, and the entries probed
 *   at the id of each of its eight rows, the owner's eight entries returned.
 * - **Box:** every variant: the stored derived relation and the four controls over Entry (plain, at a flag, beside a
 *   negation, both).
 * - **Kills:** the stored relation keyed in its proof's order again.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { inEveryState } from "#test/pg/physical/serving.ts"
import {
	calledOwner,
	type DriveVariant,
	entriesLoad,
	entriesOf,
	installationOf,
	ownerDrives,
	servedOf,
	variants
} from "#test/pg/plan-bounds/derived-drive.fixtures.ts"
import { servedRead, unadvisedRun } from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** The owner fact drives the read of its entries, base or stored derived, in every pg_class state, under no advice. */
export const theOwnerFactDrivesTheReadOfItsEntriesBaseOrStoredDerived = property.exhaust(
	finite((s) => s.draw(element<DriveVariant>(variants))),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: variants satisfies ReadonlyArray<Reached<DriveVariant>>,
		check:
			({ substrate }, c) =>
			(variant) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						c.note(variant)
						const generated = yield* installGenerated(installationOf(variant), {
							label: "derived_drive",
							ambient: ordinarySession
						})
						const installed = generated.installed
						const served = servedOf(variant, installed.declared)
						const read = yield* servedRead(
							installed,
							served.world.server.roles.app,
							served.programs.ofOwner,
							"the owner's entries"
						)
						const entries = entriesOf(variant, installed)
						const problems = yield* inEveryState(
							(session) => entriesLoad(session, installed, variant),
							(session) =>
								Effect.map(
									unadvisedRun(session, read, { kind: "item", owner: calledOwner }),
									(plan) =>
										ownerDrives(
											plan,
											installed.names.relation("Owner"),
											installed.names.column("Owner", "owner"),
											entries,
											installed.names.column(
												variant === "a stored derived relation" ? "Live" : "Entry",
												"id"
											)
										)
								)
						)
						assert.deepEqual(problems, [], "the owner fact drives the read of its entries")
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's executed generic plan of the served statement under no advice, in every pg_class state: Owner read once by an index range at its owner, the entries probed at the id of each of its rows"
		},
		box: "every variant: the stored derived relation and the four controls over Entry",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/derived/storage.ts",
				original:
					"\t\tinstalled.find((fields) => sameFields(fields, k.fields) && !sameOrder(fields, k.fields))\n",
				replacement: "\t\tundefined\n",
				why: "A stored derived relation is keyed in the lowering by its proof's order, (at, id, kind), which no index of its table has: the owner fact's pairs bind no prefix of Live's key, the owner's side never drives, and Live drives at its kind alone, an EXISTS subplan of Owner per entry of the kind."
			}
		]
	}
)
