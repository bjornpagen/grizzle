/**
 * The apply runner's pure parts (adapter/migrate): the input check before any connection, transaction-control refusal,
 * and the plan with its resume and refusals. The drift check after an apply is test/pg/admission's.
 *
 * - **Transaction control:** a statement is refused exactly when PostgreSQL's grammar reads it as controlling a
 *   transaction, past comments of both kinds, its keywords in any case.
 * - **The input check:** a target of a prefix of the shop's chain parses into its folders in name order, each file at
 *   its ordinal with its transaction mode; one fault planted at a drawn folder is refused at stage input with exactly
 *   that fault, at that folder.
 * - **The plan:** against a ledger of applied folders, the plan resumes the partial folder at its first file without a
 *   row, applies the rest, and refuses an applied file edited, renamed or deleted, or a file added to a completed
 *   folder, naming every such file. A partial folder redrafted since it started resumes under the redraft, its ledger
 *   rows to take the redraft's meta.json digest and target, when it keeps its source and file count, its meta.json
 *   records every completed file as it ran, and the file it resumes at runs in a transaction; otherwise it is refused.
 *
 * A folder's files as the reviewer leaves them: unedited, or each file's text through `edit`.
 *
 * Oracles: PostgreSQL's grammar of transaction control, per statement form; the documented input faults and the plan's
 * documented resume and refusals, restated over the drawn target and ledger.
 *
 * Features: each statement form and comment placement; each input fault; each plan's resume and refusal.
 */

import { inspect } from "node:util"
import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import {
	committedTarget,
	filledTarget,
	folderSource,
	type ParsedFolder,
	reviewedTarget,
	transactionControl
} from "#adapter/migrate/input.ts"
import { planApply, runFiles } from "#adapter/migrate/plan.ts"
import type { CompleteFolder, LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import { metaTarget, parseFolderName } from "#compiler/deploy/render/folder.ts"
import { emptyFingerprint } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { failed, succeeded } from "#test/support/assert.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { draftFiles } from "#test/support/migrate/review.ts"
import {
	chainOf,
	holdsDatabaseWide,
	type ControlFeature,
	type FolderRecord,
	gaps,
	inputSituations,
	inputSpace,
	type InputFeature,
	marked,
	type PartialCase,
	partialOf,
	planCases,
	planSituations,
	type PlanFeature,
	plantedFolders,
	type PlanVerdict,
	recordedOf,
	reviewedText,
	reviewedSource,
	type RunVerdict,
	shop,
	shopChain,
	source,
	statementGen,
	drawnStatementText,
	stemsInstallation,
	underDraft,
	unedited,
	unrecordedStatement
} from "#test/unit/adapter/migrate.fixtures.ts"

/**
 * Transaction control in a migration file refuses exactly the statements PostgreSQL's grammar reads as controlling a
 * transaction, past comments of both kinds.
 *
 * Budget: its suite's count before the conversion (unit/adapter/transaction-control: 600 independent cases and 0
 * steered, Vitest at grizzle 4ca3036a).
 */
export const transactionControlInAMigrationFileRefusesExactlyTheStatementsPostgreSQLsGrammarReadsAsControllingATransactionPastCommentsOfBothKinds =
	property.explore(statementGen, {
		needs: {},
		situations: [
			"BEGIN",
			"START TRANSACTION",
			"COMMIT",
			"COMMIT PREPARED",
			"END",
			"ABORT",
			"ROLLBACK",
			"ROLLBACK PREPARED",
			"PREPARE TRANSACTION",
			"SAVEPOINT",
			"RELEASE",
			"ROLLBACK TO",
			"PREPARE a statement",
			"DO a block that commits",
			"a plain statement",
			"a keyword continued past its letters",
			"a line comment ended by a lone carriage return before a part",
			"a nested block comment before a part",
			"a comment between two parts"
		] satisfies ReadonlyArray<Reached<ControlFeature>>,
		check: (_, c: Case<ControlFeature>) => (d) =>
			Effect.sync(() => {
				const text = drawnStatementText(d)
				assert.equal(transactionControl(text), d.form.control, inspect(text))
				c.note(d.form.name)
				const pieces = gaps(d).flat()
				if (Arr.some(pieces, (p) => p.kind === "line ended by a lone carriage return")) {
					c.note("a line comment ended by a lone carriage return before a part")
				}
				if (Arr.some(pieces, (p) => p.kind === "nested block")) {
					c.note("a nested block comment before a part")
				}
				if (Arr.some(gaps(d).slice(1), (g) => Arr.some(g, (p) => p.kind !== "space"))) {
					c.note("a comment between two parts")
				}
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's grammar of transaction control (gram.y TransactionStmt), per statement form"
		},
		budget: { floor: 150, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original:
					'\t\t\tconst next = wordAt(after, 0) === "WORK" || wordAt(after, 0) === "TRANSACTION" ? 1 : 0',
				replacement: '\t\t\tconst next = wordAt(after, 0) === "TRANSACTION" ? 1 : 0',
				why: "ROLLBACK WORK TO is read as a transaction's rollback; the transaction control property fails."
			}
		]
	})

/**
 * The input check before any connection orders the folders by their ordinals, 10 after 9, and the files by ordinal with
 * each one's mode, and refuses each fault planted in them at stage input, naming it.
 *
 * Budget: its rotating stream runs its suite's 150 independent cases from before the conversion
 * (unit/adapter/migrate-input, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (inputSpace), so
 * its steered phase is one case per situation, derived.
 */
export const theInputCheckBeforeAnyConnectionOrdersTheFoldersByNameAndTheFilesByOrdinalWithEachOnesModeAndRefusesEachFaultPlantedInThemAtStageInputNamingIt =
	property.explore(inputSpace, {
		needs: {},
		situations: inputSituations satisfies ReadonlyArray<Reached<InputFeature>>,
		check: (_, k: Case<InputFeature>) => (c) =>
			Effect.sync(() => {
				const drafts = Arr.take(shopChain, c.versions)
				/** The folder name of the version at `i`, renumbered to its place from the case's first ordinal. */
				const renumbered = (i: number) => {
					const drafted = defined(drafts[i], "a version's draft").folder.name
					const migration = defined(parseFolderName(drafted), "a draft's folder name").migration
					return defined(parseFolderName(`${c.first + i}_${migration}`), "a renumbered name").name
				}
				const handed = Arr.map(c.order, (i) => {
					const g = defined(drafts[i], "a version's draft")
					return {
						...source(g.folder, c.reviewed[i] === true ? reviewedText : unedited),
						name: renumbered(i)
					}
				})
				const snapshot = defined(
					Arr.last(drafts).pipe(Option.getOrUndefined),
					"a version's draft"
				).snapshot
				const planted = plantedFolders(handed, c.fault)
				const parse = committedTarget({
					snapshot,
					folders: Arr.map(planted.folders, folderSource)
				})
				const parsed = reviewedTarget(parse)
				/** A fault as the property names it: its kind, at its folder. */
				type Named = { readonly kind: string; readonly folder: string }
				const sameFault = (a: Named, b: Named) => a.kind === b.kind && a.folder === b.folder
				const expected = Arr.dedupeWith<Named>(
					[
						...(planted.refusal === undefined ? [] : [planted.refusal]),
						...(planted.refusal?.kind === "repeatedFile"
							? [{ kind: "fileNames", folder: planted.refusal.folder } as const]
							: []),
						...Arr.flatMap(planted.folders, (f) =>
							Arr.some(f.files, (file) => file.name !== "meta.json" && marked(joined(file.text)))
								? [{ kind: "marker", folder: f.name } as const]
								: []
						)
					],
					sameFault
				)
				if (Arr.isArrayNonEmpty(expected)) {
					const faults = failed(parsed)
					unorderedEqual(
						Arr.dedupeWith<Named>(
							Arr.map(faults, (f) => ({ kind: f.kind, folder: f.folder })),
							sameFault
						),
						expected,
						"every fault planted, and each unreviewed folder's markers, at its folder, and no other"
					)
					if (planted.refusal === undefined) {
						assert.equal(
							parse.kind,
							"unreviewed",
							"markers alone are the review migrate refuses, never a fault of the form drift reads"
						)
					}
					k.note(
						planted.refusal === undefined ? "refused marker" : `refused ${planted.refusal.kind}`
					)
					return
				}
				const target = succeeded(parsed)
				assert.deepEqual(
					Arr.map(target.folders, (f) => ({
						name: f.name,
						files: Arr.map(
							f.files,
							(file) => [file.name, file.ordinal, file.standing.mode === "apart"] as const
						)
					})),
					Arr.map(drafts, (g, at) => ({
						name: renumbered(at),
						files: Arr.map(draftFiles(g), (d, i) => [d.name, i + 1, !d.transaction] as const)
					}))
				)
				if (String(c.first).length < String(c.first + drafts.length - 1).length) {
					k.note("ordinals across a power of ten")
				}
				if (Arr.some(c.order, (position, i) => position !== i)) {
					k.note("folders handed over out of order")
				}
				if (
					Arr.some(target.folders, (f) =>
						Arr.some(f.files, (file) => file.standing.mode === "apart")
					)
				) {
					k.note("a file outside a transaction")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the chain's drafts in ordinal order, each fault's refusal planted at its folder"
		},
		budget: { floor: 38, steered: inputSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original: "\t\t[...parsed].sort((a, b) => compareOrdinals(a.ordinal, b.ordinal))\n",
				replacement: "\t\t[...parsed].sort((a, b) => (a.name < b.name ? -1 : 1))\n",
				why: "The folders taken in their names' code point order, as before ordinals: a chain's 10th folder runs before its 9th."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/input.ts",
				original: '\t\t\treason._tag === "ArtifactFormat"\n\t\t\t\t? { kind: "metaFormat"',
				replacement: '\t\t\tfalse\n\t\t\t\t? { kind: "metaFormat"',
				why: "A meta.json of another format is judged unreadable, so migrate refuses it as malformed where check and generate refuse it at its format (neon-r2 repr-errors#5)."
			},
			{
				file: "packages/engine/src/deploy/snapshot/read.ts",
				original: `\t\twrite(members, \`\${JSON.stringify(key)}: \`, member, i === entries.length - 1 ? "" : ",")`,
				replacement: `\t\twrite(members, \`\${JSON.stringify(key)}: \`, member, i === entries.length - 1 ? "," : "")`,
				why: 'Operator mutant (arm-swap) at packages/engine/src/deploy/snapshot/build.ts:1305 in nestedValue: `i === entries.length - 1 ? "" : ","` becomes `i === entries.length - 1 ? "," : ""`; the property fails (lane CATCH, grizzle 0baff5d6).'
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: "\tif (draftMode !== mode) {\n",
				replacement: "\tif (false) {\n",
				why: "A drafted file whose no-transaction marker was added or taken away stands as written in the other mode: a drafted transaction run statement by statement, its record's locks counted for the mode it was not drafted in."
			},
			{
				file: "packages/engine/src/deploy/render/folder.ts",
				original: '\t\t? "apart"\n\t\t: "transaction"\n',
				replacement: '\t\t? "transaction"\n\t\t: "transaction"\n',
				why: "A draft's concurrent index build is read as drafted in a transaction: its file, as drafted, is refused as written in another mode."
			}
		]
	})

/**
 * The plan: skip, resume, run, or refuse before any statement runs exactly the folders the ledger has not applied,
 * resuming the partial one, or refuses in the documented order.
 *
 * Budget: its rotating stream runs its suite's 200 independent cases from before the conversion
 * (unit/adapter/migrate-plan, Vitest at grizzle 4ca3036a); its space is aimed at each of its situations (planCases), so
 * its steered phase is one case per situation, derived.
 */
export const thePlanSkipResumeRunOrRefuseBeforeAnyStatementRunsExactlyTheFoldersTheLedgerHasNotAppliedResumingThePartialOneOrRefusesInTheDocumentedOrder =
	property.explore(planCases, {
		needs: {},
		situations: planSituations satisfies ReadonlyArray<Reached<PlanFeature>>,
		check: (_2, k: Case<PlanFeature>) => (c) =>
			Effect.sync(() => {
				const chain = chainOf(c.chain)
				const partial = partialOf(c)
				/** Every folder as the reviewer left it, the extra statement of the partial folder's file in it. */
				const sources = Arr.map(chain, (g, i) => {
					const reviewed = reviewedSource(g.folder)
					const extra = partial?.index === i ? partial.extra : Option.none()
					return Option.match(extra, {
						onNone: () => reviewed,
						onSome: (at) => ({
							...reviewed,
							files: Arr.map(reviewed.files, (f, j) =>
								j === at ? { ...f, text: chunked(`${joined(f.text)}${unrecordedStatement}`) } : f
							)
						})
					})
				})
				/** Every folder as it ran, which the ledger's digests record. */
				const ran = succeeded(
					filledTarget(
						succeeded(
							reviewedTarget(
								committedTarget({
									snapshot: defined(Arr.last(chain).pipe(Option.getOrUndefined), "a draft")
										.snapshot,
									folders: Arr.map(sources, folderSource)
								})
							)
						),
						stemsInstallation
					)
				).folders
				const recordedFolders = [
					...Arr.map(Arr.take(ran, c.complete), (f) => ({
						folder: f,
						files: f.files.length
					})),
					...(partial === undefined
						? []
						: [{ folder: defined(ran[partial.index]), files: partial.recorded }])
				]
				/** The recorded folder whose ledger rows name the empty snapshot as its target, which none of the
				 * chain's folders targets. */
				const moved =
					c.edit.kind === "a recorded folder of another target" && recordedFolders.length > 0
						? c.edit.pick % recordedFolders.length
						: undefined
				const recordedAt = (i: number, folder: ParsedFolder, files: number): FolderRecord =>
					i === moved
						? { ...recordedOf(folder, files), target: emptyFingerprint(shop) }
						: recordedOf(folder, files)
				const latest =
					c.complete === 0
						? emptyFingerprint(shop)
						: metaTarget(defined(ran[c.complete - 1], "the latest complete folder").meta)
				const complete = Arr.map(Arr.take(ran, c.complete), (f, i): CompleteFolder => ({
					...recordedAt(i, f, f.files.length),
					kind: "complete"
				}))
				const partialFolder = partial === undefined ? undefined : defined(ran[partial.index])
				const state: LedgerState =
					partial === undefined || partialFolder === undefined
						? { kind: "complete", latest, complete }
						: {
								kind: "partial",
								latest,
								complete,
								partial: underDraft(
									partial,
									recordedAt(partial.index, partialFolder, partial.recorded),
									partialFolder.files.length,
									partialFolder.files[partial.recorded]?.standing.mode === "apart"
										? "withinFile"
										: "betweenFiles"
								)
							}
				/** The edit, resolved: the recorded file it edits, or the complete folder a file is added to. */
				const recordedFiles = Arr.flatMap(recordedFolders, ({ folder, files }) =>
					Arr.map(Arr.take(folder.files, files), (f) => ({
						folder: folder.name,
						file: f.name
					}))
				)
				const edit = c.edit
				const edited =
					edit.kind === "a recorded file edited" && recordedFiles.length > 0
						? defined(recordedFiles[edit.pick % recordedFiles.length])
						: undefined
				if (
					edited !== undefined &&
					partial !== undefined &&
					edited.folder === defined(ran[partial.index], "the partial folder").name
				) {
					k.note("a partial folder's completed file edited")
				}
				const added =
					edit.kind === "a file added to a complete folder" && c.complete > 0
						? defined(ran[edit.pick % c.complete]).name
						: undefined
				const heldSources = Arr.filter(sources, (_, i) => c.held[i] === true)
				const target = Arr.map(heldSources, (folder) => ({
					...folder,
					files: [
						...Arr.map(folder.files, (f) =>
							edited !== undefined && edited.folder === folder.name && edited.file === f.name
								? { ...f, text: chunked(`${joined(f.text)}\n-- edited after it ran\n`) }
								: f
						),
						...(added === folder.name
							? [
									{
										name: `${Str.padStart(2, "0")(String(folder.files.length + 1))}-added.sql`,
										text: chunked("SELECT 1;\n")
									}
								]
							: [])
					]
				}))
				const known: DeploySnapshot = defined(chain[c.known], "the known version").snapshot
				/** The model's notes of the partial folder's decision. */
				const notes: Array<PlanFeature> = []
				/** Whether a redraft fails to record a completed file of the partial folder as it ran: one ran with a
				 * statement no draft records. */
				const unrecorded = (p: PartialCase): boolean => Option.isSome(p.extra)
				const verdict = ((): PlanVerdict => {
					const recordedIndices = [
						...indices(c.complete),
						...(partial === undefined ? [] : [partial.index])
					]
					if (
						Arr.some(recordedIndices, (i) => c.held[i] !== true) ||
						(edited !== undefined &&
							Arr.some(
								recordedIndices,
								(i) => c.held[i] === true && defined(ran[i]).name === edited.folder
							)) ||
						(added !== undefined &&
							Arr.some(
								indices(c.complete),
								(i) => c.held[i] === true && defined(ran[i]).name === added
							))
					) {
						return { kind: "refused", reason: "AppliedEdited" }
					}
					const runs: Array<{ readonly index: number; readonly run: RunVerdict }> = []
					let latest = c.complete - 1
					for (const i of indices(chain.length)) {
						const redrafted = partial?.index === i && partial.draft.kind === "a redraft"
						if (i === moved && c.held[i] === true && !redrafted) {
							return { kind: "refused", reason: "FolderRefused" }
						}
						if (c.held[i] !== true || i < c.complete) {
							continue
						}
						const folder = defined(ran[i])
						const ordinals = Arr.map(folder.files, (f) => f.ordinal)
						if (partial?.index === i) {
							const draft = partial.draft
							const run = Arr.drop(ordinals, partial.recorded)
							if (draft.kind === "a redraft" && draft.source === "another") {
								notes.push("a redraft of another source refused")
								return { kind: "refused", reason: "FolderRefused" }
							}
							if (partial.files === "one more") {
								notes.push("a partial folder of another file count refused")
								return { kind: "refused", reason: "FolderRefused" }
							}
							if (draft.kind === "its own") {
								runs.push({
									index: i,
									run: { folder: folder.name, kind: "resume", ordinals: run }
								})
							} else if (unrecorded(partial)) {
								notes.push("a redraft not recording a completed file refused")
								return { kind: "refused", reason: "FolderRefused" }
							} else if (folder.files[partial.recorded]?.standing.mode === "apart") {
								notes.push("a redraft of a folder stopped within a no-transaction file refused")
								return { kind: "refused", reason: "FolderRefused" }
							} else {
								runs.push({
									index: i,
									run: {
										folder: folder.name,
										kind: "redraft",
										ordinals: run
									}
								})
							}
						} else if (i === latest + 1) {
							runs.push({ index: i, run: { folder: folder.name, kind: "start", ordinals } })
						} else {
							return { kind: "refused", reason: "FolderRefused" }
						}
						latest = i
					}
					if (latest !== c.known) {
						return { kind: "refused", reason: "SnapshotUnreached" }
					}
					return {
						kind: "plan",
						runs: Arr.map(runs, ({ run }) => run),
						after: known.fingerprint
					}
				})()
				const parsed = succeeded(
					filledTarget(
						succeeded(
							reviewedTarget(
								committedTarget({ snapshot: known, folders: Arr.map(target, folderSource) })
							)
						),
						stemsInstallation
					)
				)
				const planned = planApply(parsed, state)
				if (verdict.kind === "refused") {
					const refusal: MigrateError = failed(planned)
					assert.equal(refusal.reason._tag, verdict.reason)
					k.note(`refused ${verdict.reason}`)
					Arr.forEach(notes, (n) => k.note(n))
					return
				}
				const plan = succeeded(planned)
				assert.deepEqual<PlanVerdict>(
					{
						kind: "plan" as const,
						runs: Arr.map(plan.runs, (r): RunVerdict => {
							const ordinals = Arr.map(runFiles(r), (f) => f.ordinal)
							return { folder: r.folder.name, kind: r.kind, ordinals }
						}),
						after: plan.after
					},
					verdict
				)
				if (plan.runs.length === 0) {
					k.note("nothing to run")
				}
				if (
					c.complete === 0 &&
					partial === undefined &&
					plan.runs.length === chain.length &&
					chain.length > 1
				) {
					k.note("every folder run from the empty snapshot")
				}
				if (c.complete > 0 && plan.runs.length > 0) {
					k.note("the applied folders skipped")
				}
				if (Arr.some(plan.runs, (r) => r.kind === "resume")) {
					k.note("a partial folder resumed")
				}
				for (const r of plan.runs) {
					if (r.kind === "redraft") {
						k.note(
							state.kind === "partial" && state.partial.target === metaTarget(r.folder.meta)
								? "a partial folder resumed under a redraft of its target"
								: "a partial folder resumed under a redraft of another target"
						)
						if (
							partial !== undefined &&
							holdsDatabaseWide(Arr.take(defined(ran[partial.index]).files, partial.recorded))
						) {
							k.note("a partial folder resumed under a redraft past a database-wide statement")
						}
					}
				}
				if (
					Arr.some(plan.runs, (r) => r.kind !== "start") &&
					Arr.some(plan.runs, (r) => r.kind === "start")
				) {
					k.note("a folder started after a resumed one")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the planner's documented order, restated over the chain's positions"
		},
		budget: { floor: 50, steered: planSituations.length },
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/migrate/plan.ts",
				original: "\t\t\treturn file.value.digest === row.digest",
				replacement: "\t\t\treturn file.value.ordinal === row.ordinal",
				why: "An applied file edited afterwards goes unnoticed (its ledger row is compared by ordinal, not by digest); the plan's property fails."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: "\tif (partial.source !== metaSource(folder.meta)) {",
				replacement:
					"\tif (partial.source !== metaSource(folder.meta) && partial.meta === folder.metaDigest) {",
				why: "A redraft of another source resumes; the plan's property fails."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: '\tconst unrecorded = done.find((f) => f.standing.kind !== "asWritten")',
				replacement:
					'\tconst unrecorded = done.find((f) => f.standing.kind !== "asWritten" && folder.meta.kind === "custom")',
				why: "A redraft whose meta.json does not record a completed file as it ran resumes, unless it is a custom folder's; the plan's property fails."
			},
			{
				file: "packages/grizzle/src/adapter/migrate/plan.ts",
				original: '\t\t...(state.kind === "partial" ? editsOf(state.partial, () => []) : [])',
				replacement:
					'\t\t...(state.kind === "partial" ? editsOf({ ...state.partial, completed: [] }, () => []) : [])',
				why: "The partial folder's completed files are not compared with the texts that ran; the plan's property fails."
			},
			{
				file: "packages/engine/src/deploy/ledger/decide.ts",
				original: '\t\tcase "withinFile":\n\t\t\treturn refused({',
				replacement:
					'\t\tcase "withinFile":\n\t\t\treturn { kind: "redraft", run }\n\t\t\treturn refused({',
				why: "A redraft resumes over a no-transaction file the folder stopped within; the plan's property fails."
			},
			{
				file: "packages/engine/src/deploy/render/sql.ts",
				original:
					"\treturn [{ above, write: first }, ...rest.map((write): Spelled => ({ above: [], write }))]",
				replacement:
					"\treturn [\n\t\t{\n\t\t\tabove,\n\t\t\twrite: (out) => {\n\t\t\t\tlet pending = first\n\t\t\t\tfor (const next of rest) {\n\t\t\t\t\tterminated(out, pending)\n\t\t\t\t\tpending = next\n\t\t\t\t}\n\t\t\t\tpending(out)\n\t\t\t}\n\t\t}\n\t]",
				why: "meta.json records a statement of two commands (a database-wide statement and its database lock) as one text, so a drafted file no longer records as it is written; the plan's property fails."
			}
		]
	})
