/**
 * The configuration's planAdvice decides every statement an installation spells of pg_plan_advice, by construction
 * (core/advice.ts PlanAdvice): under `absent` its first migration names the library nowhere, no routine's CREATE
 * FUNCTION sets its advice (a placeholder setting, refused a role that is not a superuser, 42501), the snapshot guard
 * reads no loaded module and the Db prologue's entry sets no advice; under `pinned` every routine states its advice;
 * and turning the switch either way is a migration `grizzle generate` drafts, creating every routine again as an
 * installation under the new PlanAdvice installs it.
 *
 * Oracle: specification, read off the printed SQL: the library's name in no file under `absent`, and each routine's
 * CREATE FUNCTION as a fresh installation under the target's PlanAdvice prints it, in the migration that turns the
 * switch.
 *
 * Features: the switch turned on; the switch turned off.
 */

import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type AdviceFeature,
	adviceSpace,
	judgedAdvice
} from "#test/support/unit/deploy/plan-advice.fixtures.ts"

/** Under `absent` an installation names pg_plan_advice nowhere, under `pinned` every routine states its advice, and turning the switch drafts the migration that creates every routine again under the other. */
export const anInstallationUnderAbsentNamesPgPlanAdviceNowhereAndTurningTheSwitchCreatesEveryRoutineAgainUnderTheOther =
	property.explore(adviceSpace, {
		needs: {},
		budget: { floor: 8 },
		check: (_, c: Case<AdviceFeature>) => (drawn) => Effect.sync(() => judgedAdvice(drawn, c.note)),
		oracle: {
			kind: "specification",
			name: "the printed SQL: pg_plan_advice in no file under absent, and each routine as a fresh installation under the target's PlanAdvice prints it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/core/advice.ts",
				original: "\tabsent: () => unadvised\n",
				replacement: "\tabsent: (advice) => advice\n",
				why: "Every routine keeps its advice under absent: its CREATE FUNCTION sets pg_plan_advice.advice, which a database without the library refuses its owner (42501), and the first migration under absent names the library."
			},
			{
				file: "packages/engine/src/physical/ddl/session.ts",
				original: "\tabsent: []\n}\n",
				replacement:
					'\tabsent: [\n\t\trefuseWhen(\n\t\t\tnot(adviceLoaded("r1")),\n\t\t\traiseAs(adviceUnloadedMessage, sqlstates.grizzleAdviceUnloaded)\n\t\t)\n\t]\n}\n',
				why: "The session seal refuses a session that did not load pg_plan_advice under absent too, so every session on a database without the library is refused at its first lease (AdviceUnloaded), and the first migration under absent names the library."
			},
			{
				file: "packages/engine/src/deploy/ledger/ledger.ts",
				original: "\tabsent: []\n}\n",
				replacement:
					'\tabsent: [\n\t\ttargetAs(localSetting(adviceSettingName, enterParameters.pinned.number("advice")), "c4")\n\t]\n}\n',
				why: "The Db prologue's entry sets the transaction's advice under absent too, a setting of a library the database lacks."
			}
		]
	})
