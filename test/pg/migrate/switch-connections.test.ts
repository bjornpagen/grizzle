/**
 * The switch-time connection ceiling on PostgreSQL 19, for a deployment that flips before it migrates (QTI's, on ECS
 * Fargate, two colours): at the v1 crossing of the QTI-shaped installation drafted before keys at PS-1280's pin
 * (v1-adoption.fixtures.ts), the old colour's sessions, sealed by the former layout, the new colour's pools, kept
 * (types/layer.ts KeptPool), and migrate's own connections are every backend the deployment holds.
 *
 * Each case (switch-connections.fixtures.ts runSwitch) opens the old colour's sessions, builds the new colour's
 * runs the crossing while the old colour runs, drains the old colour, runs the crossing again, and only then builds
 * the new colour's instances, whose login role the crossing names, and calls them, while an observer reads the deployment's backends
 * at every look.
 *
 * Oracle: specification, the deployment's arithmetic and the crossing's guard: the database never holds more backends
 * of the deployment than the old colour's sessions, the new colour's calls at once and migrate's own two
 * (commandConnections), the ceiling max_connections less the reserve is sized by; no instance opens a session past its
 * calls at once; the new colour connects only after the crossing commits and its calls are answered; and the crossing is
 * refused OldColourSessions (55Z06) while any old-colour session runs, and applies once they closed.
 *
 * Features: the crossing refused while the old colour runs; the new colour connected only after it, and served.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runSwitch,
	type SwitchFeature,
	switchCases
} from "#test/pg/migrate/switch-connections.fixtures.ts"
import { baseSubstrate, Substrate } from "#test/support/substrate/substrate.ts"

/** Across the crossing, the deployment's two colours and migrate stay within the ceiling it sizes max_connections by, the old colour drained before the crossing applies. */
export const acrossTheCrossingTheDeploymentsTwoColoursAndMigrateStayWithinTheCeilingTheOldColourDrainedBeforeItApplies =
	property.exhaust(finite(switchCases), {
		box: "every old colour of one to three sessions, new colour of one or two instances, and one to three calls at once each: 18 cases",
		needs: { caseSubstrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"the crossing refused while the old colour runs",
			"the new colour connected only after the crossing",
			"the new colour served after the crossing"
		] satisfies ReadonlyArray<Reached<SwitchFeature>>,
		check:
			({ caseSubstrate }, c: Case<SwitchFeature>) =>
			(drawn) =>
				Effect.provideServiceEffect(
					runSwitch(drawn, (f) => c.note(f)),
					Substrate,
					Effect.map(caseSubstrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "the deployment's arithmetic (old colour + new colour's calls at once + migrate's two connections) and the crossing's old-colour guard"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/relocate.ts",
				original: "\t\t\t...carriedInOrder(carried),\n\t\t\t...guarded(carried)\n",
				replacement: "\t\t\t...carriedInOrder(carried)\n",
				why: "The crossing carries the installation under the old colour's live sessions: it applies at once, and the property fails at its refusal."
			}
		]
	})
