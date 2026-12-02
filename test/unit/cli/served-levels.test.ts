/**
 * A login's served file is one text whichever compile reaches it. `grizzle generate` and `grizzle check` compile every
 * login's ChangeSets once, in the draft's workload plan (cli/generate.ts plannedLogins): a login over the configured
 * schema's level over the installation's artifacts, and a login over a level below it over that level's artifacts,
 * compiled from the installation's basis under the derived facts a snapshot records of it (deploy/snapshot/build.ts
 * derivedFacts), before any snapshot is written. An application's test compiles a login from the committed snapshot
 * alone (adapter/served/compile.ts snapshotServedEntry), its level's artifacts compiled under the codes and the derived
 * facts snapshot.json records. Both compiles read the same facts, so each login's two texts are the same, byte for byte.
 *
 * The box: the ChangeSet agreement's schemas (test/support/agreement/changeset-schema.ts), Reports configured over Work,
 * its level below. A login over Work runs, on Work's writer, a drawn nonempty set of ChangeSets from a menu that writes
 * every kind of field Work holds: a closed id, a set and texts of two patterns (Tag), a domain (Budget), a serial
 * (Ticket), an immutable family owner (Order, Pool) and a tree (Node). A login over Reports runs, on a writer of
 * Reports, a drawn set of the same menu and a read of Reports' TaskCount. The oracle is the snapshot-only compile of
 * each login, under the snapshot.json text the draft lays out.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { snapshotServedEntry } from "#adapter/served/compile.ts"
import { resolveConfig } from "#cli/config.ts"
import { draftSchema, eachServedFile } from "#cli/generate.ts"
import { compileSchema, loadedConfig } from "#cli/installations.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { writeRuntimeSnapshot } from "#compiler/deploy/snapshot/build.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { workload } from "#compiler/program/workload/value.ts"
import { login } from "#compiler/public/schema.ts"
import { defineConfig } from "#index.ts"
import { Reports, Work } from "#test/support/agreement/changeset-schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { joined, jsonOf } from "#test/support/chunked.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import {
	caseGen,
	counts,
	type Feature,
	file,
	programsOf,
	reportsWriter,
	workWriter
} from "#test/unit/cli/served-levels.fixtures.ts"

/**
 * A login's served file is the same text from the draft's workload plan and from the committed snapshot alone, over
 * the configured level and a level below it.
 *
 * Budget: its suite's count before the conversion (unit/cli/served-levels: 24 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a).
 */
export const aLoginsServedFileIsTheSameTextFromTheDraftsWorkloadPlanAndFromTheCommittedSnapshotAloneOverTheConfiguredLevelAndALevelBelowIt =
	property.explore(caseGen, {
		needs: {},
		situations: [
			"a closed id, a set and texts",
			"a domain",
			"a serial",
			"an immutable owner",
			"a counted family's owner",
			"a tree",
			"a delete",
			"a ChangeSet over the level below",
			"a ChangeSet over the configured level"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: CaseOf<Feature>) => (c) =>
			Effect.gen(function* () {
				for (const m of [...c.below, ...c.above]) {
					notes.note(m.kind)
				}
				notes.note("a ChangeSet over the level below")
				if (c.above.length > 0) {
					notes.note("a ChangeSet over the configured level")
				}
				const writer = workWriter()
				const reporter = reportsWriter()
				const below = login(Work, "app", [writer], {
					workload: [workload(writer, programsOf(c.below, writer))]
				})
				const above = login(Reports, "reports", [reporter], {
					workload: [workload(reporter, { ...programsOf(c.above, reporter), counts })]
				})
				const config = yield* Effect.flatMap(
					resolveConfig(
						defineConfig({
							installations: () => Promise.resolve({ schemas: [Reports], logins: [below, above] }),
							migrations: "migrations",
							rolePrefixBytes: 0,
							connection: Effect.succeed(offlineOwner)
						}),
						file
					),
					loadedConfig
				)
				const configured = defined(config.schemas[0], "the configured schema")
				const compiled = yield* Effect.fromResult(compileSchema(configured))
				const draft = yield* draftSchema(
					compiled,
					emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
					[],
					noDeclarations,
					silentPhases
				)
				const entries = yield* eachServedFile(
					compiled,
					draft,
					draft.served,
					silentPhases,
					Effect.succeed
				)
				const snapshot = jsonOf(
					succeeded(writeRuntimeSnapshot(draft.snapshot, draft.derived), "snapshot.json")
				)
				assert.equal(entries.length, compiled.logins.length, "a served file for each login")
				for (const [i, l] of compiled.logins.entries()) {
					const planned = defined(entries[i], `the planned file of login ${i}`)
					const alone = yield* snapshotServedEntry(l, snapshot)
					assert.equal(planned.login, alone.login)
					assert.equal(
						joined(planned.text),
						joined(alone.text),
						`login ${planned.login}: the plan's served file is the snapshot-only compile's`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "the snapshot-only compile of each login (adapter/served/compile.ts snapshotServedEntry)"
		},
		budget: { floor: 6, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/installations.ts",
				original:
					"\t\t\t!Arr.some(\n\t\t\t\tlevelsOf(entry.built),\n\t\t\t\t(level) => level.name === login.base.name && sameLevel(level.content, read.base.content)\n\t\t\t)",
				replacement:
					"\t\t\tArr.some(\n\t\t\t\tlevelsOf(entry.built),\n\t\t\t\t(level) => level.name === login.base.name && sameLevel(level.content, read.base.content)\n\t\t\t)",
				why: "Operator mutant (negation) at packages/grizzle/src/cli/config.ts:313 in resolveConfigWith: `!Arr.some(\n\t\t\t\tlevelsOf(entry.built),\n\t\t\t\t(level) => level.name === login.base.n` becomes `Arr.some(\n\t\t\t\tlevelsOf(entry.built),\n\t\t\t\t(level) => level.name === login.base.na`; the property fails (lane CATCH, grizzle 0baff5d6)."
			}
		]
	})

/** The calls a draft's collection of its law model's artifact objects is counted by: the write of the model's violation
 * queries (laws/model/violations.ts theoryViolations), which a level's own collection wrote once more for each level;
 * and each law model it compiles (laws/model/model.ts dischargedLaws) with each derivation of a model's derived
 * relations' evidence (laws/model/catalog.ts derivedEvidence), once a model (modelViews), where generate's configured
 * artifacts, its served ones and the draft's installation over one basis each derived it again. */
const objectsWork = Object.freeze({
	violations: { file: "packages/engine/src/laws/model/violations.ts", name: "theoryViolations" },
	models: { file: "packages/engine/src/laws/model/model.ts", name: "dischargedLaws" },
	views: { file: "packages/engine/src/laws/model/catalog.ts", name: "derivedEvidence" }
})

/** The configured schema of `config`, Reports over Work, compiled (compileSchema). */
const compiledOver = (config: Parameters<typeof resolveConfig>[0]) =>
	Effect.gen(function* () {
		const loaded = yield* Effect.flatMap(resolveConfig(config, file), loadedConfig)
		const configured = defined(loaded.schemas[0], "the configured schema")
		const compiled = yield* Effect.fromResult(compileSchema(configured))
		return { configured, compiled }
	})

/**
 * A draft collects its installation's artifact objects once, however many levels below the configured schema its
 * logins stand on: a level's artifacts compile under the facts the installation's plan records, its whole set of text
 * domains, library functions and served parameter types (program/schema.ts plannedArtifacts, adapter/served/login.ts
 * artifactsUnder), as a Db over that level compiles from its snapshot, and collect none of their own (physical/install/
 * plan.ts artifactObjects), where each level wrote its law model's violation queries to collect them (metis's suite:
 * ~60 s of its generate over its levels). The draft with a login over Work beside the one over Reports writes its
 * violation queries (laws/model/violations.ts theoryViolations) as often as the draft with the Reports login alone.
 * Each draft derives each law model's view evidence once (laws/model/catalog.ts modelViews), however many artifacts
 * and installations read it.
 */
export const aDraftCollectsItsInstallationsArtifactObjectsOnceHoweverManyLevelsBelowItsLoginsStandOn =
	property.explore(caseGen, {
		needs: {},
		situations: [
			"a ChangeSet over the level below",
			"a ChangeSet over the configured level"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: CaseOf<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.note("a ChangeSet over the level below")
				if (c.above.length > 0) {
					notes.note("a ChangeSet over the configured level")
				}
				const writer = workWriter()
				const reporter = reportsWriter()
				const below = login(Work, "app", [writer], {
					workload: [workload(writer, programsOf(c.below, writer))]
				})
				const above = login(Reports, "reports", [reporter], {
					workload: [workload(reporter, { ...programsOf(c.above, reporter), counts })]
				})
				const configOf = (withBelow: boolean) =>
					defineConfig({
						installations: () =>
							Promise.resolve({ schemas: [Reports], logins: withBelow ? [below, above] : [above] }),
						migrations: "migrations",
						rolePrefixBytes: 0,
						connection: Effect.succeed(offlineOwner)
					})
				const counted = (withBelow: boolean) =>
					Effect.flatMap(compiledOver(configOf(withBelow)), ({ configured, compiled }) =>
						callCounts(
							draftSchema(
								compiled,
								emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
								[],
								noDeclarations,
								silentPhases
							),
							objectsWork
						)
					)
				const [, alone] = yield* counted(false)
				const [, levels] = yield* counted(true)
				assert.equal(
					levels.violations,
					alone.violations,
					"a login over the level below writes no violation queries of its own"
				)
				for (const [draft, work] of [
					["alone", alone],
					["with the level below", levels]
				] as const) {
					assert.equal(
						work.views,
						work.models,
						`the draft ${draft} derives each law model's view evidence once`
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "a draft's writes of its violation queries, counted (kernel/calls.ts callCounts) the same with and without a login over a level below, and its derivations of view evidence one for each law model it compiles"
		},
		budget: { floor: 4, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/served/login.ts",
				original: '\t\t\tartifactsOver(basis, { kind: "recorded", installed: derived.params })\n',
				replacement: '\t\t\tartifactsOver(basis, { kind: "planned", types: noServedTypes })\n',
				why: "A level's artifacts are planned from its own law model's objects, as generate planned each level below the configured schema: each level writes its violation queries again to collect them."
			},
			{
				file: "packages/engine/src/laws/model/catalog.ts",
				original: "\tconst known = viewsOfModel.get(model)\n",
				replacement: "\tconst known: ViewEvidence | undefined = undefined\n",
				why: "Each reader of a law model's view evidence derives it again: generate's configured artifacts, its served ones and the draft's installation over one basis."
			}
		]
	})

/** The calls the served files' decode of the draft's snapshot is counted by (deploy/snapshot/served.ts decodedSnapshot). */
const decodeWork = Object.freeze({
	decodes: { file: "packages/engine/src/deploy/snapshot/served.ts", name: "decodedSnapshot" }
})

/**
 * The served files decode the snapshot.json their draft lays out once, however many logins compile under it, each at
 * its own level (cli/generate.ts runtimeSnapshot, adapter/served/compile.ts servedOf): the decode reads the
 * installation's derived facts whole (deploy/snapshot/served.ts servedDerived), which no level changes, where each login
 * decoded the snapshot again (metis's suite: 0.5 to 0.9 s a decode of its 30 MB snapshot.json, for each of its 29
 * logins). A draft with a login over Work beside the one over Reports decodes it once.
 */
export const theServedFilesDecodeTheirDraftsSnapshotOnceHoweverManyLoginsCompileUnderIt =
	property.explore(caseGen, {
		needs: {},
		situations: [
			"a ChangeSet over the level below",
			"a ChangeSet over the configured level"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: CaseOf<Feature>) => (c) =>
			Effect.gen(function* () {
				notes.note("a ChangeSet over the level below")
				if (c.above.length > 0) {
					notes.note("a ChangeSet over the configured level")
				}
				const writer = workWriter()
				const reporter = reportsWriter()
				const below = login(Work, "app", [writer], {
					workload: [workload(writer, programsOf(c.below, writer))]
				})
				const above = login(Reports, "reports", [reporter], {
					workload: [workload(reporter, { ...programsOf(c.above, reporter), counts })]
				})
				const { configured, compiled } = yield* compiledOver(
					defineConfig({
						installations: () => Promise.resolve({ schemas: [Reports], logins: [below, above] }),
						migrations: "migrations",
						rolePrefixBytes: 0,
						connection: Effect.succeed(offlineOwner)
					})
				)
				const draft = yield* draftSchema(
					compiled,
					emptySnapshot({ schemaName: configured.declared, schema: configured.ident }),
					[],
					noDeclarations,
					silentPhases
				)
				const [entries, work] = yield* callCounts(
					eachServedFile(compiled, draft, draft.served, silentPhases, Effect.succeed),
					decodeWork
				)
				assert.equal(entries.length, 2, "a served file for each login")
				assert.equal(work.decodes, 1, "the draft's snapshot is decoded once for both logins")
			}),
		oracle: {
			kind: "specification",
			name: "the served files' decodes of their draft's snapshot, counted (kernel/calls.ts callCounts): one for two logins"
		},
		budget: { floor: 4, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/generate.ts",
				original: "\t\tconst planned = served.logins.get(login.owned.name)\n",
				replacement:
					"\t\tEffect.runSync(Effect.orDie(runtimeSnapshot(schema, draft)))\n\t\tconst planned = served.logins.get(login.owned.name)\n",
				why: "Each login decodes the draft's snapshot again, as each login's servedEntry decoded it from its JSON value."
			}
		]
	})
