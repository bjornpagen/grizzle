/**
 * The objects an insert gates on and those a query entry probes hold apart every two facts a relation's unique objects
 * do, and a 23505 or 23P01 an INSERT raises is an unseen occupant exactly at an object whose every conflict the gate
 * holds (write/insert/unique.ts relationUniques, unseenAt). An insert settles its arbiter, the primary key, and probes
 * its checks before the INSERT runs, so the INSERT meets at an object they hold apart only a fact no snapshot of its
 * statement holds, a concurrent commit its caller runs again; at any other object a violation is that object's law.
 * Which object holds apart every two facts another does is the law model's one decision (laws/model/uniques.ts
 * objectSubsumes), and an insert's checks are the objects it keeps beyond the primary key (RelationLaws.beyond). A
 * write that dropped checks by a rule of its own read a guarded range object's guards as none, so a range key over the
 * facts of kind 1 dropped from the checks a range key over every fact comparing each field it does, whose stored fact
 * of kind 0 the INSERT then met as an unseen occupant, a transient failure its caller retried forever; and it let no
 * guarded object imply another, so it named no unseen occupant at an object a guarded key implies.
 *
 * Box: R keyed by id with one or two keys, a scalar key over a, b or both, referenced by a relation of its own or not,
 * which places its UNIQUE where another key implies it, or a range key over `during` beside any of id, a and b, each
 * over every fact or the facts of kind 1 (laws/model/ranged-keys.fixtures.ts), exhausted. Oracle: every unique object
 * of R read over every two of 48 facts, each two scalars equal or not, of either kind, their ranges overlapping or not,
 * a specification.
 *
 * Features: an object a gated object implies, an object a gated object over a selection implies, a range key a gated
 * object implies, a range key gated beside a range key over a selection, an object over a selection an entry probes.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import { identifierOf } from "#compiler/core/identity.ts"
import { compileLaws } from "#compiler/laws/model/model.ts"
import { relationUniques, unseenAt } from "#compiler/write/insert/unique.ts"
import { succeeded } from "#test/support/assert.ts"
import { ownedInput } from "#test/support/policy.ts"
import {
	guardReads,
	heldBy,
	rangedCaseGen,
	rangedKeyText,
	rangedSchemaOf,
	selective
} from "#test/unit/laws/model/ranged-keys.fixtures.ts"

type ProbedFeature =
	| "an object a gated object implies"
	| "a range key a gated object implies"
	| "an object a gated object over a selection implies"
	| "a range key gated beside a range key over a selection"
	| "an object over a selection an entry probes"

/**
 * An insert's gate and a query entry's probes hold apart every two facts a unique object does, and an INSERT meets an
 * unseen occupant exactly at an object whose every conflict the gate holds.
 */
export const anInsertsGateAndAnEntrysProbesHoldApartWhatAUniqueObjectDoesAndAnUnseenOccupantIsMetWhereTheGateHoldsEveryConflict =
	property.exhaust(finite(rangedCaseGen), {
		needs: {},
		situations: [
			"an object a gated object implies",
			"a range key a gated object implies",
			"an object a gated object over a selection implies",
			"a range key gated beside a range key over a selection",
			"an object over a selection an entry probes"
		] satisfies ReadonlyArray<Reached<ProbedFeature>>,
		show: (keys) => Arr.join(Arr.map(keys, rangedKeyText), "; "),
		check: (_, k: Case<ProbedFeature>) => (keys) =>
			Effect.sync(() => {
				const owned = succeeded(ownedInput(rangedSchemaOf(keys)))
				const model = succeeded(compileLaws(owned, { kind: "planned" }), "the schema compiles")
				const u = relationUniques(defined(model.relations.get("R"), "R's laws"))
				const gated = [u.arbiter, ...Arr.map(u.checks, (c) => c.object)]
				const probed = Arr.map(u.probes, (p) => p.object)
				const unseen = unseenAt(u)
				for (const o of u.beside) {
					assert.ok(
						Arr.every(guardReads(o), (reads) => Arr.join(reads, ",") === "kind"),
						`${identifierOf(o.named)}'s guards each read kind, R's one selection`
					)
				}
				for (const o of [u.arbiter, ...u.beside]) {
					assert.ok(
						heldBy(o, gated),
						`every two facts ${identifierOf(o.named)} holds apart, the arbiter or an object the insert probes holds apart`
					)
					assert.ok(
						heldBy(o, probed),
						`every two facts ${identifierOf(o.named)} holds apart, a query entry's probe holds apart`
					)
					assert.equal(
						Arr.contains(unseen, identifierOf(o.named)),
						heldBy(o, gated),
						`a violation at ${identifierOf(o.named)} is an unseen occupant exactly where the gate holds its every conflict`
					)
					const implier = Arr.findFirst(gated, (g) => g !== o && heldBy(o, [g]))
					if (Option.isSome(implier) && !Arr.some(gated, (g) => g === o)) {
						k.note(
							selective(implier.value)
								? "an object a gated object over a selection implies"
								: "an object a gated object implies"
						)
						if (o.kind === "range") {
							k.note("a range key a gated object implies")
						}
					}
				}
				if (
					Arr.some(gated, (g) => g.kind === "range" && !selective(g)) &&
					Arr.some(gated, (g) => g.kind === "range" && selective(g))
				) {
					k.note("a range key gated beside a range key over a selection")
				}
				if (Arr.some(u.probes, (p) => p.kind === "unique" && selective(p.object))) {
					k.note("an object over a selection an entry probes")
				}
			}),
		oracle: {
			kind: "specification",
			name: "each unique object of R read over every two of 48 facts: the gate and the entry's probes hold apart every two any object does, and a violation is an unseen occupant exactly where the gate holds every two its object does"
		},
		box: "R keyed by id with one or two keys: a scalar key over a, b or both, referenced or not, or a range key over during beside any of id, a and b, each over every fact or the facts of kind 1",
		kept: [
			{
				token: ReplayToken(
					"test/unit/write/insert/probed-objects.test.ts#anInsertsGateAndAnEntrysProbesHoldApartWhatAUniqueObjectDoesAndAnUnseenOccupantIsMetWhereTheGateHoldsEveryConflict:-:1.0.1.2.1.1.1.1.2"
				),
				reason:
					"R keyed by (b, during WITHOUT OVERLAPS) over every fact and over the facts of kind 1: the write read the second's guards as none, so it held the first's conflicts and dropped the first from the insert's checks, and a stored fact of kind 0 the INSERT met there was an unseen occupant, a transient failure its caller retried forever (red before the write took the law model's decision, green at it)",
				since: "2026-12-08"
			},
			{
				token: ReplayToken(
					"test/unit/write/insert/probed-objects.test.ts#anInsertsGateAndAnEntrysProbesHoldApartWhatAUniqueObjectDoesAndAnUnseenOccupantIsMetWhereTheGateHoldsEveryConflict:-:0.0.1.0.0.1.0.1.1.0.1"
				),
				reason:
					"R keyed by a and by a over its facts of kind 1, which key (a) implies, the second referenced: since b178d293 the reference takes the superkey (a, kind), a UNIQUE comparing kind, and the oracle's facts held id, a and b alone (ranged-keys.fixtures.ts scalarOf)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/write/insert/probed-objects.test.ts#anInsertsGateAndAnEntrysProbesHoldApartWhatAUniqueObjectDoesAndAnUnseenOccupantIsMetWhereTheGateHoldsEveryConflict:-:0.1.1.0.0.1.0.1.2.1"
				),
				reason:
					"R keyed by a over the facts of kind 1 and by (a, b) over them, referenced, so its UNIQUE is placed: the first holds apart every two facts the second does, but the write let no guarded object imply another, so a concurrent commit's 23505 at the second read as its law, not as an unseen occupant (red before the write took the law model's decision, green at it)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/insert/unique.ts",
				original:
					"\t\tgated.some((g) => identifierOf(g.named) === identifierOf(o.named) || objectSubsumes(g, o))\n",
				replacement: "\t\tgated.some((g) => identifierOf(g.named) === identifierOf(o.named))\n",
				why: "write/insert/unique.ts unseenAt names no object a gated one implies: a concurrent commit's 23505 at a key the gate holds every conflict of reads as that key's law."
			},
			{
				file: "packages/engine/src/write/insert/unique.ts",
				original: "\t\tchecks: probedAt(others.toSorted(probing)),\n",
				replacement:
					'\t\tchecks: probedAt(others.toSorted(Order.thenBy(Order.mapInput(Order.compareBooleans, (u: UniqueObject) => u.kind === "guarded"), Order.mapInput(Order.compareNumbers, width))).reduce((kept: Array<UniqueObject>, o: UniqueObject) => ([primary, ...kept].some((c) => c.kind !== "guarded" && c.equal.every((f) => o.equal.includes(f)) && (c.kind !== "range" || (o.kind === "range" && c.range === o.range) || o.equal.includes(c.range))) ? kept : [...kept, o]), [])),\n',
				why: "write/insert/unique.ts drops from an insert's checks by a rule of its own, as before it read the law model's decision, a range object's guards read as none: a range key over the facts of kind 1 drops from the checks a range key over every fact comparing each field it does, whose stored fact of kind 0 the INSERT meets as an unseen occupant."
			}
		]
	})
