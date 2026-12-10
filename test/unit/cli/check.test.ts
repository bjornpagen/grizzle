import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import { check } from "#cli/check.ts"
/**
 * `grizzle check` reports every finding at once, one per entry, never stopping at the first, generated: a committed
 * directory of one schema (its first draft, `init`, and a custom folder after it, `seed`) with a drawn set of faults
 * planted into it, and check's findings must be exactly the set the planted faults name, each at its entry.
 *
 * - **The faults:** snapshot.json unreadable; a folder's meta.json unreadable, or off the chain (its source no previous
 *   target); a statement that controls the transaction; a no-transaction marker below a file's first line; a file of no
 *   `NN-<words>.sql` name; a folder of no `<ordinal>_<name>` name, whose meta.json, `{}`, records no format; a
 *   placeholder marker left; a statement naming a variable no installation fills; a drafted file whose first line says
 *   it runs in another mode than its draft does; a stray entry beside the folders.
 * - **The model:** each fault is its own finding at its own entry, but for what the documented chain walk implies: the
 *   walk stops at the first folder whose meta.json is not the schema's link, so a later folder off the chain is no
 *   finding of its own; a file's mode is judged against its folder's meta.json, so none is where that meta.json does
 *   not read; and a stray entry leaves the directory unread, its one finding. Each fault is the one offline parse's of
 *   the committed files that `grizzle migrate` refuses by (adapter/migrate/input.ts committedTarget), so what check
 *   passes, migrate's parse passes. check exits 1 exactly when
 *   it finds anything; that a clean directory passes is the project suite's (project.test.ts).
 *
 * Oracle: the specification of each planted fault's finding at its own entry, as the documented chain walk reaches it
 * (findingsOf); the findings compared as a set of kinds at entries, each once.
 *
 * Features: each finding's kind, a stray entry alone, four findings at once, and a later folder off the chain the walk
 * never reaches.
 */
import { silentPhases } from "#compiler/core/phase.ts"
import { succeeded } from "#test/support/assert.ts"
import { cliOver, configName, resolvedConfig, workspace } from "#test/support/pg/cli/support.ts"
import {
	type CheckFeature,
	config,
	entryOf,
	findingsOf,
	fsNeed,
	notesOf,
	plant,
	plantedGen
} from "#test/unit/cli/check.fixtures.ts"

/**
 * Grizzle check reports every planted fault at once, each at its entry, exactly as the chain walk implies, and exits 1
 * exactly when it finds one.
 *
 * Budget: its rotating stream runs its suite's 40 independent cases from before the conversion (unit/cli/check-at-once,
 * Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (plantedGen), so its steered phase is one
 * case per situation, derived, where the runner's cap of 200 stood since the later folder off the chain went unreached
 * at TEST_SEED=1 (2026-11-16 08:21Z).
 */
export const grizzleCheckReportsEveryPlantedFaultAtOnceEachAtItsEntryExactlyAsTheChainWalkImpliesAndExits1ExactlyWhenItFindsOne =
	property.explore(plantedGen, {
		needs: { fsNeed },
		check:
			({ fsNeed }, c: Case<CheckFeature>) =>
			(p) =>
				Effect.gen(function* () {
					const { fs, base, layout } = yield* fsNeed
					return yield* Effect.scoped(
						Effect.gen(function* () {
							const ws = yield* workspace("check-planted")
							yield* fs.copy(base, ws, { overwrite: true })
							yield* plant(ws, p, layout)
							const expected = findingsOf(p, layout)
							c.noteAll(notesOf(p, expected))
							const ran = yield* cliOver(ws, config, ["check", configName])
							assert.equal(ran.code, expected.length > 0 ? 1 : 0, ran.stderr)
							const read = yield* resolvedConfig(config, `${ws}/${configName}`)
							const resolved = succeeded(read)
							const [checked] = yield* check(resolved, ws, silentPhases)
							unorderedEqual(
								Arr.map(defined(checked, "the schema's check").findings, (f) => ({
									kind: f.kind,
									entry: entryOf(f.where)
								})),
								expected,
								Formatter.format(p)
							)
						})
					)
				}),
		oracle: {
			kind: "specification",
			name: "each planted fault's own finding at its own entry, as the documented chain walk reaches it"
		},
		budget: { floor: 10 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/files-check.ts",
				original:
					'\t\t\t\tat("brokenChain", path(folder.name, "meta.json"), refusalText.brokenChain.problem)',
				replacement:
					'\t\t\t\tat("unreadableMeta", path(folder.name, "meta.json"), refusalText.unreadableMeta.problem)',
				why: "A folder off the chain is reported as an unreadable meta.json."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original: "\t\t...Arr.flatMap(sqlFiles, (file) => markersOf(folder, file)),\n",
				replacement:
					"\t\t...Arr.flatMap(sqlFiles, (file) => Arr.filter(markersOf(folder, file), () => false)),\n",
				why: "check reports no marker left in a file, and migrate's parse refuses none."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original:
					'\t\t\t\t: refusedBy({ kind: "variable", folder, file, statement: at, fault: read.error })\n',
				replacement: "\t\t\t\t: Result.succeed([])\n",
				why: "A statement naming a variable no installation fills passes check, as it did before the offline parse, and only binding to a connection refuses it."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original: '\t\tisNoTransaction(new ChunkView(file.text)) ? "apart" : "transaction"\n',
				replacement: '\t\t"transaction"\n',
				why: "A drafted file whose first line says it runs each statement alone, its draft a transaction, passes check as one that runs in its draft's mode."
			}
		]
	})
