/**
 * The rule judge's settings are its definer's alone against a login that turns on everything it can, on PostgreSQL 19
 * (physical/ddl/rules.ts addRules, JudgeSettings): each is named under the installation's prefix, `grizzle.j` and the 32
 * hex digits of its secret, which only the definer may read, a placeholder no catalog view lists, and the judge
 * refuses a transaction whose settings were emptied under it. Over a judged installation (judge-secret.fixtures.ts), as
 * its login's role, each part in a transaction that captures a write:
 *
 * - **every message**: debug_print_parse, debug_print_rewritten and debug_print_plan on, client_min_messages debug5 and
 *   plan_cache_mode force_custom_plan, so the backend sends the login every parse, rewrite and plan of every statement
 *   it plans, the judge's among them, its parameters folded where PostgreSQL makes a custom plan; a lawful write judged
 *   at SET CONSTRAINTS ALL IMMEDIATE, then a breaking one: no message holds the secret, nor any byte list of a printed
 *   constant read as text;
 * - **every setting**: after a capture, pg_settings, pg_show_all_settings(), SHOW ALL and current_setting of every name
 *   they list name no setting of the judge's and hold no secret, and the captured breaking write is refused at COMMIT;
 * - **RESET ALL**: after a lawful capture, a COMMIT is refused, 55000, never judged over the settings the reset emptied;
 * - **guessed names**: set_config of names of the readable pattern, `grizzle.j` with a guessed secret or none, each
 *   suffix of the judge's settings, emptied or set to an empty array, after a breaking write: its COMMIT is refused,
 *   23503, the judge reading none of them.
 *
 * Oracle: the secret, read by the installation's owner from its prefix, searched for in every text the login received;
 * the COMMIT's SQLSTATE.
 *
 * Features: each part.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	runSecret,
	secretGen,
	type SecretPart,
	secretParts,
	secretTemplate
} from "#test/pg/laws/judge-secret.fixtures.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** No message, setting, reset or guessed name hands a login the rule judge's settings or forges what it reads. */
export const noMessageSettingResetOrGuessedNameHandsALoginTheJudgesSettingsOrForgesWhatItReads =
	property.exhaust(finite(secretGen), {
		needs: { installed: Substrate.fresh(secretTemplate) },
		situations: secretParts satisfies ReadonlyArray<Reached<SecretPart>>,
		check:
			({ installed }, c) =>
			(part) =>
				installed.pipe(
					Effect.flatMap((taken) =>
						Effect.provideService(runSecret(taken.value, part, c), Substrate, taken.substrate)
					),
					Effect.scoped
				),
		oracle: {
			kind: "postgresql",
			name: "the installation's secret, read by its owner, absent from every message, constant and setting the login received; the COMMIT's SQLSTATE, 55000 after a RESET ALL and 23503 after a breaking write whatever names the login set"
		},
		box: "Document(pkg, doc) in Package(pkg), closed, in a package's unit, the rule judge's; its login's role writing both directly, each part its own transaction",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\t...settingsSet([clearedSetting(tags)]),\n",
				replacement:
					'\t\t{ kind: "perform", query: core([{ expr: clearedSetting(tags), name: { kind: "derived" } }], [], []) },\n',
				why: "The judge's walk clears its tags by a PERFORM, a statement PL/pgSQL plans with its variables' values under force_custom_plan: the prefix is a constant of that plan, which debug_print_plan prints to the login; the part every message fails."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original: "\t\tarmedHeld(settings),\n",
				replacement: "",
				why: "The judge reads no nonce: after RESET ALL emptied its settings it judges the transaction over none of its writes and commits it; the part RESET ALL fails."
			}
		]
	})
