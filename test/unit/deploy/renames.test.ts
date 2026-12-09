/**
 * Declared renames and drops, drafted with no database: every one or two operations (a rename, a drop, an addition)
 * over at most three names, on relations, on the fields of one relation, on a roster's handles and on logins, and every
 * operation on relations beside one or two on logins, each operation declared or, a named invalid variant, its
 * declaration left out, exhausted.
 *
 * The oracle is a model of declared identities: it applies the operations to the previous names, predicts the target's
 * names, and predicts the verdict, accepted exactly when every name the previous schema holds and the target does not
 * keep is declared renamed or dropped, refused otherwise with UndeclaredDrop naming the first such name, a relation's
 * before a login's, in the previous snapshot's order. A name a declared rename takes from a name the previous schema
 * holds and does not rename, as a drop and then a rename onto the dropped name does, ends that name, so its drop is
 * declared though the target holds the name. An accepted draft is checked against the model: its snapshot holds exactly
 * the target's names; a declared rename of a relation is a chain of renames taking the old table to the target's, and
 * of a login a chain of ALTER ROLE ... RENAME taking the old login's role to the target's, which the draft neither
 * creates nor drops; a kept login's role is neither renamed, created nor dropped; a dropped login's role is dropped,
 * and a new login's created; and a renamed handle keeps its code, the codes read back from the snapshot. A relation or
 * field track stands at the root or at a level above it, its relations installed in the level's own schema, each there
 * keyed by its number, revision and position, contained in two root relations, as metis's recorded questions are, and
 * holding a field grizzle generates: a declared rename of one takes its table to the target's in that schema, neither
 * creates nor drops it, and neither adds nor drops a column of it.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { boolean, element, finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, Result } from "effect"
import { isCanonicalName } from "#compiler/analysis/derived/canonical.ts"
import type { Named } from "#compiler/core/errors.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { stepsOf } from "#test/support/migrate/kit.ts"
import {
	boxGen,
	type CanonicalOp,
	canonicalDeclarations,
	canonicalFirst,
	canonicalOps,
	canonicalRenamed,
	canonicalSubject,
	canonicalUndeclared,
	draft,
	type Feature,
	FEATURES,
	type Gone,
	goneDesc,
	type GoneFeature,
	judge,
	judgeLevelMove,
	type LevelMoveFeature,
	levelMoveFeatures,
	levelMoveGen,
	respelledDesc,
	type RespelledFeature,
	respellingSpace,
	rowStepsOf,
	statementsOf
} from "#test/unit/deploy/renames.fixtures.ts"

/** Declared renames and drops drop a field grizzle draws again with no declaration, and refuse a caller's field's undeclared drop. */
export const declaredRenamesAndDropsDropAFieldGrizzleDrawsAgainWithNoDeclarationAndRefuseACallersFieldsUndeclaredDrop =
	property.exhaust(
		finite((source): Gone => ({
			writing: source.draw(element(["caller", "generated"] as const)),
			declared: source.draw(boolean)
		})),
		{
			needs: {},
			situations: [
				"a caller's field refused",
				"a caller's field dropped",
				"a generated field dropped"
			] satisfies ReadonlyArray<Reached<GoneFeature>>,
			check: (_, c: Case<GoneFeature>) => (gone) =>
				Effect.sync(() => {
					const x: Named = { kind: "field", relation: parsedName("P"), field: parsedName("x") }
					const previous = draft(
						emptySnapshot({ schemaName: "Renames", schema: "renames" }),
						{ desc: goneDesc(gone, true), logins: [] },
						{ writes: [], renames: [], drops: [] }
					)
					if (Result.isFailure(previous)) {
						return assert.fail(`the starting draft: ${previous.failure.message}`)
					}
					const drafted = draft(
						previous.success.snapshot,
						{ desc: goneDesc(gone, false), logins: [] },
						{ writes: [], renames: [], drops: gone.declared ? [x] : [] }
					)
					if (gone.writing === "caller" && !gone.declared) {
						const reason = Result.isFailure(drafted) ? drafted.failure.reason : undefined
						assert.ok(
							reason?._tag === "UndeclaredDrop",
							"a caller's field dropped undeclared is refused"
						)
						assert.deepEqual(reason.dropped, x, "naming the field")
						c.note("a caller's field refused")
						return
					}
					if (Result.isFailure(drafted)) {
						return assert.fail(`the draft drafts: ${drafted.failure.message}`)
					}
					const p = drafted.success.snapshot.theory.relations["P"]
					const fields: ReadonlyArray<string> =
						p?.kind === "relation" ? Arr.map(p.fields, (y) => y.name) : []
					assert.deepEqual(fields, ["id", "n"], "the field is dropped")
					c.note(
						gone.writing === "caller" ? "a caller's field dropped" : "a generated field dropped"
					)
				}),
			oracle: {
				kind: "specification",
				name: "a generated, drawn or accumulated field holds no caller data, so its drop needs no declaration"
			},
			box: "a caller's field and a generated one dropped, each declared or not",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/core/lines.ts",
					original: `needed > limit\n\t\t? Result.err(resourceBound(at, { kind: "stringLength", limit, needed }))\n\t\t: Result.ok(\`\${open}\${parts.join(separator)}\${close}\`)`,
					replacement: `needed > limit ? Result.ok(\`\${open}\${parts.join(separator)}\${close}\`) : Result.err(resourceBound(at, { kind: "stringLength", limit, needed }))`,
					why: `Operator mutant 62cfe33fcc at packages/engine/src/core/lines.ts:107 in enclosedWithin: \`needed > limit   ? Result.err(resourceBound(at, { kind: "stringLength", limit, needed }))   : Result.ok(\`\${open}\${parts.join(separator)}\${close}\`)\` becomes \`needed > limit ? Result.ok(\`\${open}\${parts.join(separator)}\${close}\`) : Result.err(resourceBound(at, { kind: "stringLength", limit, needed }))\`; the property fails (the census, lane TESTPOLICY2).`
				}
			]
		}
	)

/** Declared renames and drops a relation, a field or a roster respelled to an alike name is one installed object, and so is a set over the roster, a law column that reads it and a law over it, and every trigger, row type, log and function of the rule judge's, the row probes' and the immutability guards' over it: drafted with no declaration, nothing dropped or converted, no domain's check added again, no row checked again, no trigger, row type or log created anew and every function it creates one the previous installation holds, replaced in place. Its rotating stream runs its suite's 64 runs from before it was a property (test/unit/deploy/renames.test.ts at 4ca3036a); its space is aimed at each of its situations (respellingSpace), so its steered phase is one case per situation, derived. */
export const declaredRenamesAndDropsARelationAFieldOrARosterRespelledToAnAlikeNameIsOneInstalledObjectAndSoIsALawColumnThatReadsItDraftedWithNoDeclarationAndNothingDropped =
	property.explore(respellingSpace, {
		needs: {},
		budget: { floor: 16 },
		check: (_, c: Case<RespelledFeature>) => (respelling) =>
			Effect.sync(() => {
				const respelled = Arr.filter(
					["relation", "field", "roster"] as const,
					(r) => respelling[r].before !== respelling[r].after
				)
				c.noteAll(respelled)
				if (respelled.length === 3) {
					c.note("every name respelled")
				}
				const previous = draft(
					emptySnapshot({ schemaName: "Renames", schema: "renames" }),
					{ desc: respelledDesc(respelling, "before"), logins: [] },
					{ writes: [], renames: [], drops: [] }
				)
				if (Result.isFailure(previous)) {
					return assert.fail(`the starting draft: ${previous.failure.message}`)
				}
				const drafted = draft(
					previous.success.snapshot,
					{ desc: respelledDesc(respelling, "after"), logins: [] },
					{ writes: [], renames: [], drops: [] }
				)
				if (Result.isFailure(drafted)) {
					return assert.fail(`the respelled names draft: ${drafted.failure.message}`)
				}
				const statements = statementsOf(stepsOf(drafted.success))
				const drops = Arr.filter(
					statements,
					(st) =>
						st.kind === "drop" ||
						st.kind === "dropFunction" ||
						st.kind === "alterDomain" ||
						(st.kind === "alterTable" &&
							Arr.some(st.actions, (a) => a.kind === "dropColumn" || a.kind === "alterColumnType"))
				)
				assert.deepEqual(drops, [], "a respelling drops, converts and checks again nothing")
				assert.deepEqual(
					Arr.filter(
						statements,
						(st) =>
							st.kind === "dropTrigger" ||
							st.kind === "createConstraintTrigger" ||
							st.kind === "createTransitionTrigger" ||
							st.kind === "createImmutableGuardTrigger" ||
							st.kind === "createRowType" ||
							st.kind === "createJudgeMarker"
					),
					[],
					"a respelling creates no trigger, row type or marker of the rule judge's, the row probes' or the immutability guards' anew"
				)
				const held = new Set(
					Arr.flatMap(statementsOf(stepsOf(previous.success)), (st) =>
						st.kind === "createFunction" ? [st.name.name] : []
					)
				)
				assert.deepEqual(
					Arr.filter(statements, (st) => st.kind === "createFunction" && !held.has(st.name.name)),
					[],
					"a respelling creates no function anew: each it creates replaces one the previous installation holds"
				)
				assert.deepEqual(
					rowStepsOf(stepsOf(drafted.success)),
					[],
					"a respelling checks no stored row against a law again"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the naming door installs a declared name as its conversion, so two alike names name one table, column or roster domain"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					"\t\t\t\t\treturn was !== undefined && holds.has(was) && !into.has(was) ? was : undefined\n",
				replacement: "\t\t\t\t\treturn undefined\n",
				why: "A drawn law column is not found as the previous column its statement, restated under the previous names, names, so the witness's guarded id, which no respelling renames, is set aside and dropped."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					'\t\t\treturn from !== undefined && from !== to && before[from]?.kind === "closed"\n',
				replacement:
					'\t\t\treturn from !== undefined && renamed.has(from) && before[from]?.kind === "closed"\n',
				why: "A roster respelled with no declaration is no roster held under another name, so its names and live-codes constants are created anew and its domain's check added again over them, and its set's bits domain too, every column of it converted to the new one."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: "\t\t\t[installation, conversionOf(relation), side, declaration],\n",
				replacement: "\t\t\t[installation, relation, side, declaration],\n",
				why: "A delta is named by its relation's spelling, so a respelled relation's news is another row type, created anew with every capture, netting and part that holds it, and the old ones dropped."
			},
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original: `\t\torder: \`\${conversionOf(relation.name)}\\u0000\${deltaStem[side]}\`,\n`,
				replacement: `\t\torder: \`\${relation.name}\\u0000\${deltaStem[side]}\`,\n`,
				why: "The judge's deltas sort by their relations' spellings, so a relation respelled across the witness in code-unit order, HTTPRoute to http_route, reorders the judge's deltas: the judge and its parts are drafted anew where nothing of theirs changed, and the old ones dropped."
			},
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original:
					"\tconst columns = mapNonEmpty(deltaHeading(relation), (f): ColumnDefinition => {\n",
				replacement: "\tconst columns = mapNonEmpty(relation.heading, (f): ColumnDefinition => {\n",
				why: "A delta's columns stand in its relation's heading's order, so a field respelled across another, Note to note across id, reorders its attributes: its row type is another, created anew, and every function that takes it dropped and created anew."
			},
			{
				file: "packages/engine/src/physical/ddl/deltas.ts",
				original: `\tcolumns: deltaHeading(relation).map((f, at) => ({ field: f.name, column: \`c\${at + 1}\` }))\n`,
				replacement: `\tcolumns: relation.heading.map((f, at) => ({ field: f.name, column: \`c\${at + 1}\` }))\n`,
				why: "A Delta node reads each field from the column of its place in the heading, not its column's among the delta's, so a field respelled across another reads another column: the judge's and the row probes' blocks over it are other regions, each dropped and created anew."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: '\t\t\t"ruleCapture",\n\t\t\t[conversionOf(relation), event],\n',
				replacement: '\t\t\t"ruleCapture",\n\t\t\t[relation, event],\n',
				why: "A rule capture is named by its relation's spelling, so a respelled relation's captures are other functions, and its table's capture triggers are dropped and created anew to run them."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: '\t\t\t"immutableGuard",\n\t\t\t[conversionOf(relation)],\n',
				replacement: '\t\t\t"immutableGuard",\n\t\t\t[relation],\n',
				why: "An immutability guard is named by its relation's spelling, so a respelled relation's guard is another function, and its table's guard triggers are dropped and created anew to run it."
			},
			{
				file: "packages/engine/src/core/identity.ts",
				original: '\t\t\t"rowProbe",\n\t\t\t[conversionOf(relation)],\n',
				replacement: '\t\t\t"rowProbe",\n\t\t\t[relation],\n',
				why: "A row probe is named by its relation's spelling, so a respelled relation's probe is another function, and its table's row-probe trigger is dropped and created anew to run it."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\tidentity.ruleJudgeBlock(installedTrigger(b.model, rule), rule.law.named, region, taken)\n",
				replacement: "\t\t\tidentity.ruleJudgeBlock(rule.named, rule.law.named, region, taken)\n",
				why: "A judge's block is named by its rule's own trigger, minted from its law as the schema spells what it reads, so a respelled relation or field names another block: each of the rule's is dropped and created anew."
			},
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					"\t\t\t\tconst named = identity.rowProbeBlock(\n\t\t\t\t\tinstalledTrigger(b.model, rule),\n",
				replacement: "\t\t\t\tconst named = identity.rowProbeBlock(\n\t\t\t\t\trule.named,\n",
				why: "A row probe's block is named by its rule's own trigger, minted from its law as the schema spells what it reads, so a respelled relation or field names another block: each of the rule's is dropped and created anew."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original: "\trelation: (relation: string) => conversionOf(relation),\n",
				replacement: "\trelation: (relation: string) => relation,\n",
				why: "The installation's law names each relation it reads by its spelling, so a rule over a respelled relation names other blocks, each dropped and created anew."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original: "\tfield: (_relation: string, field: string) => conversionOf(field),\n",
				replacement: "\tfield: (_relation: string, field: string) => field,\n",
				why: "The installation's law names each field it reads by its spelling, so a rule over a respelled field names other blocks, each dropped and created anew."
			}
		]
	})

/** Declared renames and drops draft exactly the model's identities for every pair of renames, drops and additions over three names, refusing every drop no declaration names and every declaration the snapshots do not bear out, by what it misses. */
export const declaredRenamesAndDropsDraftExactlyTheModelsIdentitiesForEveryPairOfRenamesDropsAndAdditionsOverThreeNamesRefusingEveryDropNoDeclarationNamesAndEveryDeclarationTheSnapshotsDoNotBearOutByWhatItMisses =
	property.exhaust(finite(boxGen), {
		needs: {},
		situations: FEATURES satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (box) =>
			Effect.sync(() => judge(box, (feature) => c.note(feature))),
		oracle: {
			kind: "second-implementation",
			name: "a model of declared identities predicting the target's names and every verdict"
		},
		box: "every one or two operations (a rename, a drop, an addition, each rename and drop declared or not) over the names a, b, c, from a and b, on relations, on one relation's fields, on a roster's handles and on logins, the relations and the fields at the root or at a level above it, and every one operation on relations beside one or two on logins",
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/renames.test.ts#declaredRenamesAndDropsDraftExactlyTheModelsIdentitiesForEveryPairOfRenamesDropsAndAdditionsOverThreeNamesRefusingEveryDropNoDeclarationNamesAndEveryDeclarationTheSnapshotsDoNotBearOutByWhatItMisses@small-stack:-:0.0.1.0.1"
				),
				reason:
					"metis's RecordedQuestionAwaiting renamed alone to RecordedQuestionUngraded (METIS-DELIVERY-CUTOVER on dfc9f60e): A, at a level above the root, keyed by its number, revision and position and contained in two root relations, renamed to C by a declaration: generate died on an internal error, the manifest installing no a in the root's schema (deploy/diff/declared.ts holderOf), and with the holder found the manifest kept the level's table under its stale name, so the draft created C's table again",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/unit/deploy/renames.test.ts#declaredRenamesAndDropsDraftExactlyTheModelsIdentitiesForEveryPairOfRenamesDropsAndAdditionsOverThreeNamesRefusingEveryDropNoDeclarationNamesAndEveryDeclarationTheSnapshotsDoNotBearOutByWhatItMisses@small-stack:-:0.0.1.1.4.0"
				),
				reason:
					"A declared rename of relation a to c, then a new a (S-PHYS, main at 9b4582a9, case 38 of 1237): the rename in setup.drop named the old a, whose name the new a's CREATE TABLE in Structure takes again, so the run order (deploy/diff/diff.ts namedOrder) waited the rename on that later step and the draft died on an internal error",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "packages/engine/src/ir/codes.ts",
				original:
					"\t\tconst codes = rosterCodes(before, renames.get(roster.closed) ?? noHandleRenames, roster)",
				replacement: "\t\tconst codes = rosterCodes(before, noHandleRenames, roster)",
				why: "A roster's declared handle renames are ignored when its codes are drafted, so a renamed handle takes a new code."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: '\t\t\t\tif (code < 0) {\n\t\t\t\t\treturn "dropUnheld"\n\t\t\t\t}\n',
				replacement: '\t\t\t\tif (code < 0) {\n\t\t\t\t\treturn "dropKept"\n\t\t\t\t}\n',
				why: "A handle's drop over a roster that holds its code as a hole, as a draft run again over the folder it wrote finds it, is refused as a drop of a handle the schema keeps, naming the wrong side."
			},
			{
				file: "packages/engine/src/deploy/diff/aside.ts",
				original:
					"\t\t\t\tconst to = relations.get(nameKey({ schema: parsed.schema, name: parsed.name }))\n",
				replacement:
					"\t\t\t\tconst to = relations.get(nameKey({ schema: previous.schema, name: parsed.name }))\n",
				why: "The manifest keeps a level's renamed table under its stale name: renames are looked up in the root's schema alone, so a relation renamed at a level above the root, metis's RecordedQuestionAwaiting, is created again under its new name beside the old table, which is dropped."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t"dropPublication",\n\t"rename"\n',
				replacement: '\t"dropPublication"\n',
				why: "A rename waits for the step that creates the name it frees: a declared rename of relation a to c beside a new a waits on the new a's CREATE TABLE in Structure, and the draft dies on an internal error; within one slot the rename would run after the create, which finds the old a in place."
			}
		]
	})

/**
 * A draft over a snapshot that records an anonymous canonical relation beside the declared names keeps, renames,
 * respells and drops its stored relations as one without it does: the canonical relation's name is its form's, no
 * declared name, so no declaration renames, drops or writes it and no name is alike it (deploy/diff/declared.ts
 * AlikeNames), where the draft read it as a declared name and stopped on an internal error (den's slice, `grizzle check`
 * over its first migration, its programs importing its queues; and a `--writes`, whose search for its relation visits
 * the canonical one). The box, exhausted: the relation beside it kept, renamed by a declaration, respelled alike,
 * dropped by one, or written by a data step declared on it or, refused as writesUndeclared, on a relation the target
 * does not declare.
 */
export const aDraftOverASnapshotRecordingAnAnonymousCanonicalRelationKeepsRenamesRespellsAndDropsItsRelationsAsDeclared =
	property.exhaust(
		finite((source) => source.draw(element(canonicalOps))),
		{
			needs: {},
			situations: canonicalOps satisfies ReadonlyArray<Reached<CanonicalOp>>,
			check: (_, c: Case<CanonicalOp>) => (op) =>
				Effect.sync(() => {
					const previous = draft(
						emptySnapshot({ schemaName: "Renames", schema: "renames" }),
						canonicalSubject(op, "start"),
						{ writes: [], renames: [], drops: [] }
					)
					if (Result.isFailure(previous)) {
						return assert.fail(`the starting draft: ${previous.failure.message}`)
					}
					const recorded = Rec.keys(previous.success.snapshot.theory.relations)
					assert.ok(
						Arr.some(recorded, isCanonicalName),
						"the first draft's snapshot records the anonymous canonical relation"
					)
					const drafted = draft(
						previous.success.snapshot,
						canonicalSubject(op, "target"),
						canonicalDeclarations(op)
					)
					if (op === "writtenUndeclared") {
						if (Result.isSuccess(drafted)) {
							return assert.fail("a write of a relation the target does not declare is refused")
						}
						const { reason } = drafted.failure
						assert.deepEqual(
							reason._tag === "Misdeclared" ? reason.misdeclared : reason,
							{
								kind: "writesUndeclared",
								written: { kind: "relation", relation: parsedName(canonicalUndeclared) }
							},
							"the refusal is writesUndeclared, naming the undeclared relation"
						)
						return c.note(op)
					}
					if (Result.isFailure(drafted)) {
						return assert.fail(`the draft over it: ${drafted.failure.message}`)
					}
					const relations = drafted.success.snapshot.theory.relations
					const held = op === "renamed" ? canonicalRenamed : canonicalFirst
					assert.equal(
						Rec.has(relations, held) || op === "respelled",
						op !== "dropped",
						`the relation ${op === "dropped" ? "is dropped" : "stands"}`
					)
					assert.deepEqual(
						Arr.filter(Rec.keys(relations), isCanonicalName),
						Arr.filter(recorded, isCanonicalName),
						"the canonical relation stands under its own name"
					)
					c.note(op)
				}),
			oracle: {
				kind: "specification",
				name: "the declarations' rule over the declared names alone: a canonical relation's name is its form's, kept as it is"
			},
			box: "the relation beside an anonymous canonical relation kept, renamed, respelled alike or dropped",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/declared.ts",
					original: "\tisCanonicalName(name) ? undefined : declared(name)\n",
					replacement: "\tdeclared(name)\n",
					why: "A snapshot's anonymous canonical relation read as a declared name: every draft over a snapshot that records one stops on an internal error, den's `grizzle check` over its first migration among them."
				},
				{
					file: "packages/engine/src/deploy/diff/declared.ts",
					original:
						'\t\tconst name = names.first(w.relation, (n) => relations[n]?.kind === "relation")\n',
					replacement:
						"\t\tconst name = Object.keys(relations).find((n) => declaredAlike(declared(n), w.relation))\n",
					why: "A `--writes` searches the target's relations by reading every record name as a declared name: a draft whose target records an anonymous canonical relation, writing a relation it does not declare, stops on an internal error where it should be refused as writesUndeclared."
				}
			]
		}
	)

/**
 * A stored relation or a roster moved between the root and the level above it, under the one name, is a new holder at
 * the level it moves to, and the one it leaves ends (docs/schema.md "Levels"): with no declaration the draft
 * is refused as UndeclaredDrop naming it, a rename across levels as Misdeclared renameAcross, and with its drop declared
 * the draft drops it at the level it leaves and creates it at the other. Where the draft read a relation kept by its
 * name and kind alone, it dropped the old level's table with its rows and created the new one empty, with no
 * declaration (neon-cutover mig-declared#own-1). The box, exhausted: a relation or a roster, moved down from the level
 * above or up from the root, undeclared, dropped or renamed.
 */
export const aStoredRelationOrRosterMovedToAnotherLevelIsANewHolderThereItsMoveRefusedUnlessItsDropIsDeclared =
	property.exhaust(finite(levelMoveGen), {
		needs: {},
		situations: levelMoveFeatures satisfies ReadonlyArray<Reached<LevelMoveFeature>>,
		check: (_, c: Case<LevelMoveFeature>) => (move) =>
			Effect.sync(() => judgeLevelMove(move, (feature) => c.note(feature))),
		oracle: {
			kind: "specification",
			name: 'docs/schema.md "Levels": a relation moved to another level is a new table there, the old one dropped as any stored relation'
		},
		box: "a relation or a roster moved down from the level above or up from the root, its move undeclared, its drop declared, or renamed across levels",
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/renames.test.ts#aStoredRelationOrRosterMovedToAnotherLevelIsANewHolderThereItsMoveRefusedUnlessItsDropIsDeclared@small-stack:-:0.0.0"
				),
				reason:
					"neon-cutover mig-declared#own-1, red at main 823cc5e3: relation B moved from the root to the level above with no declaration drafted DROP TABLE of the root's b and CREATE TABLE of the level's b, every row lost, with no --drop",
				since: "2026-12-10"
			}
		],
		kills: [
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					"was.kind === now.kind && levelSchemaOf(previous, was) === levelSchemaOf(target, now)",
				replacement: "was.kind === now.kind",
				why: "A relation or a roster is kept by its name and kind alone, whatever level it moves to: its move drops the old level's table or domain with its rows and creates the new one empty, with no declaration, and a rename across levels renames it within the old level's schema, the diff then dropping it there."
			}
		]
	})
