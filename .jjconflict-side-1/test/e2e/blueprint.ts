/**
 * Blueprint Builder's phases: test/e2e/consumer/blueprint's configuration and program over
 * test/fixtures/consumers/blueprint/standards.schema.ts, the schema its consumer owner restated, copied as it is;
 * installed into a database of its own, a release loaded and cut over through grizzle's programs, and currentRelease
 * read as a builder of attested claims.
 */

import { Array as Arr, Effect } from "effect"
import {
	answerOf,
	arrayOf,
	at,
	consumerOf,
	fail,
	freshDatabase,
	generate,
	generatedPair,
	installConsumer,
	migrate,
	migrationWritten,
	type Phase,
	type Run,
	sql,
	stringMember,
	succeed,
	tableOf,
	templateOf,
	typecheck
} from "#test/e2e/harness.ts"

/** The Learning Commons release the Blueprint consumer loads and cuts over to. */
const release = "v1.17.0"

/** Blueprint Builder's phases. */
export const blueprintPhases = (run: Run): ReadonlyArray<Phase> => {
	const blueprint = consumerOf(run, "blueprint")
	return [
		{
			name: "blueprint-install",
			setup: true,
			needs: ["pack"],
			body: installConsumer(run, "blueprint-install", blueprint, [
				templateOf(run, "blueprint"),
				`${run.repo}/test/fixtures/consumers/blueprint`
			])
		},
		{
			name: "blueprint-generate",
			setup: false,
			needs: ["blueprint-install"],
			body: generate(run, "blueprint-generate", blueprint)
		},
		{
			name: "blueprint-generated-pair",
			setup: false,
			needs: ["blueprint-generate"],
			body: generatedPair(run, "blueprint-generated-pair", blueprint, "standards", [
				"currentRelease",
				"loadRelease",
				"cutOver",
				"builder",
				"releaseAdmin",
				"blueprint_app",
				"standards_admin",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
				"commitRelease",
=======
				"LoadStandards",
				"LoadStandards$Manifest",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				"standardsLoader",
				"standards"
			])
		},
		{
			name: "blueprint-migration-written",
			setup: false,
			needs: ["blueprint-generate"],
			body: Effect.map(
				migrationWritten(run, "blueprint-migration-written", blueprint, "init", []),
				(written) => written.detail
			)
		},
		{
			name: "blueprint-database",
			setup: true,
			needs: [],
			body: freshDatabase(run, "blueprint-database", blueprint)
		},
		{
			name: "blueprint-migrate",
			setup: false,
			needs: ["blueprint-migration-written", "blueprint-database"],
			body: migrate(run, "blueprint-migrate", blueprint)
		},
		{
			name: "blueprint-typecheck",
			setup: false,
			needs: ["blueprint-generated-pair"],
			body: typecheck(run, "blueprint-typecheck", blueprint)
		},
		{
			name: "blueprint-populate",
			setup: false,
			needs: ["blueprint-typecheck", "blueprint-migrate"],
			body: Effect.gen(function* () {
				const command = (args: ReadonlyArray<string>) =>
					succeed(run, "blueprint-populate", at(blueprint), "node", ["main.ts", ...args])
				yield* command(["load", release])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
				yield* command(["commit", release])
=======
				const worked = yield* command(["work"])
				const answer = yield* answerOf(worked, "work")
				const ends = yield* arrayOf(answer, "the drain's ends", (w) => (typeof w === "string" ? w : undefined))
				if (Arr.join(ends, ", ") !== "ended done, ended done") {
					return yield* fail(`den's workers ended ${Arr.join(ends, ", ")}, not the Load and the Release's finish done`)
				}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const loaded = yield* tableOf(run, "blueprint-populate", blueprint, "ReleaseLoaded")
				yield* command(["cutOver", release])
				const activation = yield* tableOf(run, "blueprint-populate", blueprint, "ReleaseActivation")
				const rows = yield* sql(
					run,
					"blueprint-populate",
					blueprint,
					`select count(*) from ${activation} a join ${loaded} l on a.loaded = l.at and a.release = l.release`
				)
				return rows === "1"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
					? `loadRelease ${release} as releaseAdmin, commitRelease (a load of no rows but ReleaseLoaded) as standardsLoader, cutOver ${release}: one activation of the load's at`
=======
					? `loadRelease ${release} as releaseAdmin (its Release root requested), den's workers as standardsLoader (Load committed through commitRelease, no rows but ReleaseLoaded, then the finish), cutOver ${release}: one activation of the load's at`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					: yield* fail(`${rows} activations name the load's at, not one`)
			})
		},
		{
			name: "blueprint-read",
			setup: false,
			needs: ["blueprint-populate"],
			body: Effect.gen(function* () {
				const ran = yield* succeed(run, "blueprint-read", at(blueprint), "node", [
					"main.ts",
					"current"
				])
				const answer = yield* answerOf(ran, "current")
				const rows = yield* arrayOf(answer, "currentRelease's rows", (row) => {
					const at = stringMember(row, "at")
					const named = stringMember(row, "release")
					return at === undefined || named === undefined ? undefined : { at, release: named }
				})
				const [only, ...rest] = rows
				return only !== undefined && !Arr.isArrayNonEmpty(rest) && only.release === release
					? `currentRelease as builder (sub user_x, attested role editor) answers exactly ${release} at ${only.at}`
					: yield* fail(
							`currentRelease answered ${rows.length} rows (${Arr.join(
								Arr.map(rows, (r) => `${r.release} at ${r.at}`),
								"; "
							)}), not exactly ${release}`
						)
			})
		}
	]
}
