/**
 * The worlds generators' small box (test/support/worlds/generate), against the harness's own rules, which judge what a
 * generator drew without the generator's help: from every reality of the box, after drawn steps, the box's actions in
 * a state are duplicate-free up to renaming the values the state does not hold, cover every kind the state offers, and
 * keep the serial rule (drive/index.ts serial).
 *
 * Oracle: the specification, the rules stated apart from the generator. Whether a kind is offered (the box's cover) is
 * judged by generate/offered.ts applicable and namesOffered, the policy the box draws through, so a fault in that policy
 * moves its judge with it; only the feature that every action kind is reached notices a kind it drops. Features: the
 * box's kinds.
 */
import { assert } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { serial } from "#test/support/worlds/drive/index.ts"
import {
	defaultScope,
	enumerateActions,
	enumerateInstalls,
	enumerateKind
} from "#test/support/worlds/generate/enumerate.ts"
import { applicable } from "#test/support/worlds/generate/offered.ts"
import { actionKinds } from "#test/support/worlds/generate/weights.ts"
import { createdIndexes } from "#test/support/worlds/model/session/compiled.ts"
import { compiledByGrizzle } from "#test/support/worlds/model/session/writes.ts"
import type { ActionKind, InstallSpec } from "#test/support/worlds/model/types.ts"
import {
	canonicalAction,
	draftsReading,
	type MigrationFeature,
	migrationFeature,
	migrationsOf,
	showWalk,
	walks
} from "#test/unit/world-model/generate.fixtures.ts"

/**
 * The worlds generators enumerate a finite box, duplicate-free up to renaming, covering every action kind the state
 * offers.
 *
 * Budget: its suite's count before its exhaustion (unit/world-model/generate-box: 24 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a); the walks are thousands (walks), so a sample of them is the property. Its six fixed
 * witnesses reach no arm with attachments, so that case is kept (its kept token, found by the kill's mutant at the
 * runner's budget and shrunk).
 */
export const theWorldsGeneratorsEnumerateAFiniteBoxDuplicateFreeUpToRenamingCoveringEveryActionKindTheStateOffers =
	property.explore(walks, {
		needs: {},
		show: showWalk,
		situations: [
			"kind open-db",
			"kind direct-begin",
			"kind migrate",
			"kind tamper",
			"kind drift",
			"kind wild"
		] satisfies ReadonlyArray<Reached<`kind ${ActionKind}`>>,
		check: (_resources, c: Case<`kind ${ActionKind}`>) => (walk) =>
			Effect.sync(() => {
				const state = walk.state
				const actions = enumerateActions(state, defaultScope)
				const keys = Arr.map(actions, (x) => canonicalAction(state, x))
				assert.equal(
					new Set(keys).size,
					keys.length,
					"the box holds one action twice, up to renaming unheld values"
				)
				for (const kind of actionKinds) {
					if (applicable(state, kind)) {
						assert.ok(
							Arr.some(actions, (x) => x.kind === kind),
							`the state offers a ${kind} and the box holds none`
						)
					}
				}
				for (const x of actions) {
					c.note(`kind ${x.kind}`)
					assert.ok(serial(state, x), `the box holds a ${x.kind} the serial rule refuses`)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the box's canonical form up to renaming, the offered kinds and the serial rule"
		},
		budget: { floor: 6, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/world-model/generate.test.ts#theWorldsGeneratorsEnumerateAFiniteBoxDuplicateFreeUpToRenamingCoveringEveryActionKindTheStateOffers:0:1.0.2.a"
				),
				reason:
					"a box whose enumeration reaches an arm with attachments, which the conservative delivery must hold",
				since: "2026-11-16"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/conservative/deliver.ts",
				original: "\t\t\tif (arm.attachments.length > 0) {",
				replacement: "\t\t\tif (arm.attachments.length <= 0) {",
				why: "Operator mutant (comparison) at packages/engine/src/lower/conservative/deliver.ts:495 in <module>: `>` becomes `<=`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/**
 * Every enumeration of a state's migrations offers the same installations, object for object, so the worlds model drafts
 * each once: the installations of the box are built once per base and scope (generate/enumerate.ts enumerateInstalls),
 * a planted one once per installation and kind (generate/install.ts plantedInstall), a roster's migration once per
 * installation (invalid/migrations.ts rosterTargetsOf) and a new law's once per installation and law (withLawOf), and
 * the model drafts an installation once an object (model/session/compiled.ts compiledOf), where each enumeration built
 * them again and each was drafted again: privileges' floor case 1 enumerated its migrations 77 times and drafted 18
 * installations 138 times, past its case's CPU.
 *
 * Property: from every reality of the box, after drawn steps (walks), two enumerations of the state's migrations
 * offer one installation at each place, and once what grizzle compiles of the box's installations is read (the indexes
 * each creates, model/session/compiled.ts createdIndexes), of each it compiles (model/session/writes.ts
 * compiledByGrizzle), as the model's migrations read it, reading it again, as a second enumeration offers them, drafts
 * none (draftsReading, V8's call counts of the model's draft). Oracle: the specification, one object and one draft an
 * installation.
 */
export const aStatesMigrationsAreTheSameInstallationsAtEveryEnumerationAndEachIsDraftedOnce =
	property.explore(walks, {
		needs: { calls: callCounting },
		show: showWalk,
		situations: [
			"an installation of the box",
			"a roster migration",
			"a law migration"
		] satisfies ReadonlyArray<Reached<MigrationFeature>>,
		check: (_resources, c: Case<MigrationFeature>) => (walk) =>
			Effect.gen(function* () {
				const state = walk.state
				const first = migrationsOf(enumerateKind(state, "migrate", defaultScope))
				const second = migrationsOf(enumerateKind(state, "migrate", defaultScope))
				assert.equal(second.length, first.length, "two enumerations offer as many migrations")
				Arr.forEach(Arr.zip(first, second), ([was, now]) => {
					assert.ok(
						was.to === now.to,
						`two enumerations offer one ${now.how} migration as two installations`
					)
					c.note(migrationFeature(state, now))
				})
				const compiled = (): ReadonlyArray<InstallSpec> =>
					Arr.filter(enumerateInstalls(state.install.base, defaultScope), compiledByGrizzle)
				Arr.forEach(compiled(), createdIndexes)
				const drafts = yield* draftsReading(compiled())
				assert.equal(drafts, 0, "a second read of the box's installations drafts them again")
			}),
		oracle: {
			kind: "specification",
			name: "one object an installation the box offers, and one draft an installation object"
		},
		kept: [],
		kills: [
			{
				file: "test/support/worlds/generate/enumerate.ts",
				original:
					"\tboxes\n\t\t.getOrInsertComputed(base, () => new WeakMap())\n\t\t.getOrInsertComputed(scope, () => installsOfBox(base, scope))\n",
				replacement: "\tinstallsOfBox(base, scope)\n",
				why: "Each enumeration builds the box's installations again: a second enumeration offers each as another object, and reading what grizzle compiles of it drafts it again."
			},
			{
				file: "test/support/worlds/generate/install.ts",
				original: "\tplantings\n\t\t.getOrInsertComputed(install, () => new Map())\n",
				replacement: "\tnew Map<InstallKind, InstallSpec>()\n",
				why: "Each enumeration plants the state's installation again: a second enumeration offers each planted installation as another object."
			},
			{
				file: "test/support/worlds/invalid/migrations.ts",
				original: "\trosterTargets.getOrInsertComputed(install, () => {\n",
				replacement:
					"\tnew WeakMap<InstallSpec, RosterTargets>().getOrInsertComputed(install, () => {\n",
				why: "Each enumeration builds the state's roster migrations again: a second enumeration offers each as another installation."
			},
			{
				file: "test/support/worlds/invalid/migrations.ts",
				original: "\tlawTargets\n\t\t.getOrInsertComputed(install, () => new Map())\n",
				replacement: "\tnew Map<string, InstallSpec>()\n",
				why: "Each enumeration builds the migrations to a new law the state's data breaks again: a second enumeration offers each as another installation."
			},
			{
				file: "test/support/worlds/model/session/compiled.ts",
				original: "\tcompiles.set(install, compiled)\n",
				replacement: "",
				why: "The worlds model keeps no compile: every read of what grizzle compiles of an installation drafts it again, so a second read of the box's installations drafts each again."
			}
		]
	})
