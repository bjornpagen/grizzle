/**
 * The test kernel's structural audit of emitted SQL (test/support/oracle/verify/sql.ts), searched over Live statements
 * and their Wild breaks.
 *
 * The Live statements (audit/live.ts) are the kernel generator's statements, the lowering of generated query cases,
 * the installations and drafted migrations of the fixture schemas, and the compilations of generated write programs.
 * On every one of them:
 *
 * - both audits admit it, its twin built apart prints alike, the snapshot's own codec (the persisted statement
 *   schema's encoding, which reads it through the type side first, and writeJsonText, then canonical decode and the
 *   schema's decoding) reads it back as itself, emit prints it, and the audit hands back the type of each placeholder
 *   at its index;
 * - a lowered or written statement's text is its AST's print, and lowering or compiling the case again, or its twin,
 *   emits the same texts byte for byte.
 *
 * Its Wild breaks (audit/operators.ts) each break one rule at one site of one statement, picked by kind first so a
 * kind every draw holds once is reached as often as one it holds sixty times, and, where a case's sketch aims at the
 * situations still pending when it was drawn, among the statements holding a site of one: the statement audit reports
 * that rule and no other, under the reason the rule maps to (MalformedDescription for structure, UnsupportedOperation
 * for the emission discipline); a scope break, a name read where nothing binds it, is the printer's to refuse
 * (sql/scope.ts), so the audit reports nothing, the scope check exactly the escape the break plants, and the printer
 * refuses to print it, holding the statement as the lowering built it, before print once flattens a sub-query that
 * names an earlier FROM entry away.
 * Its faithful rewrites are admitted and print as declared.
 * Its print, broken at one token, is reported by the text audit as exactly the rule broken.
 * A partial generation's guarded term, the one CASE without ELSE, is admitted at every site a statement prints one, and
 * a simple CASE or a second WHEN there is refused.
 *
 * Oracle: the universal laws of a statement (its twin prints alike, the snapshot's codec reads it back, emit prints
 * it, lowering again emits the same text); each break's rule and reason as the operator declares it (a mutation
 * oracle).
 *
 * Features: each source, context, statement kind and shape of the Live population; each required break and rule; each
 * required faithful rewrite; each text break and its rule beside the print's leading words; each site of a guarded term
 * and each way its text is taken.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite, steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { costChosenStatement } from "#compiler/sql/bind.ts"
import { narrowedStatement } from "#compiler/sql/narrow.ts"
import { printStatement } from "#compiler/sql/print.ts"
import { scopeEscapes } from "#compiler/sql/scope.ts"
import {
	carrierFills,
	carrierReads,
	carrierReadsOutsideRowsFrom
} from "#test/support/carrier-reads.ts"
import { shapeFeatures, shapeOf } from "#test/support/kernel/shape.ts"
import { breaks, oneHole } from "#test/support/kernel/sqlgen.ts"
import {
	auditStatementViolations,
	auditTextViolations,
	guardedTermsOf,
	violationError
} from "#test/support/oracle/verify/sql.ts"
import { pickFrom } from "#test/support/pick.ts"
import { servable, sessionObjectsNamed } from "#test/support/session-objects.ts"
import {
	type AuditLiveFeature,
	auditLiveFeatures,
	breakAims,
	breakCaseOf,
	type BreakFeature,
	breakReaching,
	breakSituations,
	candidates,
	clip,
	type FaithfulFeature,
	faithfulReaching,
	faithfulSituations,
	guardedStatementAt,
	type GuardedSite,
	type GuardedText,
	guardedTextOf,
	holdsElseLookalike,
	liveSituations,
	marksMet,
	noteReached,
	pickedStatement,
	printerRefuses,
	ruleSet,
	scopeRuleSet,
	type TextBreakFeature,
	textBreakSituations,
	textReaching,
	universal,
	writesWhere,
	writtenSituations
} from "#test/unit/sql/audit.fixtures.ts"
import {
	breakSketchGen,
	liveSketchGen,
	resolveLive,
	writtenSketchGen
} from "#test/unit/sql/audit/live.ts"
import {
	auditRuleReason,
	faithfulRewrites,
	isScopeRule,
	statementBreaks,
	textBreaks
} from "#test/unit/sql/audit/operators.ts"

/**
 * Every Live statement passes both audits, prints as its twin does, survives the snapshot's codec and emit, and lowers
 * deterministically.
 *
 * Budget: 120 runs and 120 steered cases, what its suite stated before it became a property
 * (test/unit/sql/audit.test.ts:416 at 8cad5bce, its runs and its coverage's cases).
 */
export const everyLiveStatementPassesBothAuditsPrintsAsItsTwinDoesSurvivesTheSnapshotsCodecAndEmitAndLowersDeterministically =
	property.explore(liveSketchGen, {
		needs: {},
		budget: { floor: 30, steered: 120 },
		situations: liveSituations satisfies ReadonlyArray<Reached<AuditLiveFeature>>,
		check: (_, c: Case<AuditLiveFeature>) => (sketch) =>
			Effect.sync(() => {
				const live = resolveLive(sketch)
				for (const twinned of live.statements) {
					universal(twinned)
				}
				c.noteAll(auditLiveFeatures(live))
				for (const { ast, text } of live.emitted) {
					assert.equal(
						text,
						printStatement(costChosenStatement(ast).statement),
						"the emitted text is its AST's print as its logical rewrites leave it"
					)
				}
				const [first, ...runs] = live.again()
				if (first !== undefined) {
					for (const run of runs) {
						assert.deepEqual(run, first, "lowering the case again emits the same texts")
					}
				}
			}),
		oracle: {
			kind: "universal",
			name: "both audits admit it, its twin prints alike, the codec and emit read it back, lowering again emits the same text"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/emit.ts",
				original: "\t\ttext: emitted(printed.text),",
				replacement: `\t\ttext: emitted(\`\${printed.text} \`),`,
				why: "An emitted text carries a trailing space (sql/emit.ts); the Live and the written statements' searches fail."
			}
		]
	})

/**
 * Every statement a generated write program places passes both audits, prints as its twin does, survives the
 * snapshot's codec and emit, and compiles deterministically; and no statement it places names an object of its
 * session: a carrier travels in its transaction's settings (write/carriers/carriers.ts), filled by set_config and read
 * by current_setting, so every statement's text is its program's alone and one statement, one queryid, in every
 * session.
 *
 * Budget: 60 runs and 60 steered cases, what its suite stated before it became a property
 * (test/unit/sql/audit.test.ts:486 at 8cad5bce, its runs and its coverage's cases).
 */
export const everyStatementAGeneratedWriteProgramPlacesPassesBothAuditsPrintsAsItsTwinDoesSurvivesTheSnapshotsCodecAndEmitAndCompilesDeterministically =
	property.explore(writtenSketchGen, {
		needs: {},
		budget: { floor: 15, steered: 60 },
		situations: writtenSituations satisfies ReadonlyArray<Reached<AuditLiveFeature>>,
		check: (_, c: Case<AuditLiveFeature>) => (sketch) =>
			Effect.sync(() => {
				const live = resolveLive(sketch)
				c.noteAll(live.features)
				for (const twinned of live.statements) {
					universal(twinned)
					c.note(`statement ${twinned.statement.kind}`)
					c.noteAll(shapeFeatures(shapeOf(twinned.statement)))
					if (writesWhere(twinned.statement, marksMet)) {
						c.note("old under IS TRUE in an INSERT's RETURNING")
					}
					if (carrierReads(twinned.statement).size > 0) {
						c.note("a carrier read")
					}
					if (carrierFills(twinned.statement).size > 0) {
						c.note("a carrier filled")
					}
				}
				for (const twinned of Arr.filter(live.statements, (t) => servable(t.statement))) {
					assert.deepEqual(
						sessionObjectsNamed(twinned.statement),
						[],
						"a served statement names no object of its session: its text is its program's alone, one statement in every session"
					)
					assert.deepEqual(
						carrierReadsOutsideRowsFrom(printStatement(twinned.statement)),
						[],
						"a served statement reads every carrier through one ROWS FROM function scan, never a select list's unnest a rescan evaluates again"
					)
				}
				const [first, ...runs] = live.again()
				if (first !== undefined) {
					for (const run of runs) {
						assert.deepEqual(run, first, "compiling the program again places the same texts")
					}
				}
			}),
		oracle: {
			kind: "universal",
			name: "both audits admit it, its twin prints alike, the codec and emit read it back, compiling again places the same text"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/sql/audit.test.ts#everyStatementAGeneratedWriteProgramPlacesPassesBothAuditsPrintsAsItsTwinDoesSurvivesTheSnapshotsCodecAndEmitAndCompilesDeterministically@small-stack:3ff.0:0.1.0.0.0.0.0.2.0"
				),
				reason:
					"A mutable crew's insert then put, one merging statement: its relation's merged write read each source of its rows by a LEFT JOIN to their keyset (write/family/removals.ts mergedWrite at 6c6341a2), an outer join the text audit refuses",
				since: "2026-12-02"
			}
		],
		kills: [
			{
				file: "packages/engine/src/write/family/removals.ts",
				original:
					'\t\t\t\t\t\t\tfirst: cteRefAs(keyset.name, k),\n\t\t\t\t\t\t\tsteps: [\n\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\tkind: "on",',
				replacement:
					'\t\t\t\t\t\t\tfirst: cteRefAs(keyset.name, k),\n\t\t\t\t\t\t\tsteps: [\n\t\t\t\t\t\t\t\t{\n\t\t\t\t\t\t\t\t\tkind: "left",',
				why: "A merged write reads its stored rows by a LEFT JOIN to its sources' keys (write/family/removals.ts mergedWrite), an outer join the text audit refuses, as 6c6341a2's did; the kept case fails."
			},
			{
				file: "packages/engine/src/sql/emit.ts",
				original: "\t\ttext: emitted(printed.text),",
				replacement: `\t\ttext: emitted(\`\${printed.text} \`),`,
				why: "An emitted text carries a trailing space (sql/emit.ts); the Live and the written statements' searches fail."
			},
			{
				file: "packages/engine/src/write/family/scan.ts",
				original: "\t\t\t\t\t...ready.map(({ expr, name: n }) => targetAs(expr, n))",
				replacement: '\t\t\t\t\t...ready.map(({ expr, name: n }) => targetAs(expr, n + "_drawn"))',
				why: "A family scan's layer names the columns it draws other than as the scan names them (write/family/scan.ts), so the layer above reads no column of its by those names; the written statements' search fails."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original:
					"\t\t\t\t\t\t...outFields.map((f) => targetAs(requested(f), retCol(f))),\n\t\t\t\t\t\ttargetAs(integer(verdictClass.raised), cv),",
				replacement:
					"\t\t\t\t\t\t...outFields.map((f) => target(requested(f))),\n\t\t\t\t\t\ttargetAs(integer(verdictClass.raised), cv),",
				why: "The same-key pair's arm of an insert's verdict UNION ALL leaves its fact columns unnamed (write/insert/protocol.ts paired); the written statements' search fails."
			},
			{
				file: "packages/engine/src/sql/carriers.ts",
				original: "): FromSource => {\n\tif (!isNonEmpty(columns)) {\n",
				replacement:
					'): FromSource => {\n\tif (columns.length >= 0) {\n\t\treturn { kind: "table", table: { schema: "pg_temp", name: carrier }, alias }\n\t}\n\tif (!isNonEmpty(columns)) {\n',
				why: "A statement reads its carrier from a table of its session's own temporary schema, as format 8 did: its text names a session object, so its identity, its queryid, is its session's, a new statement in each session; the written statements' search fails."
			}
		]
	})

/**
 * A statement broken at one site is refused by the audit for exactly the rule it breaks, under that rule's reason, or,
 * broken in its scope, by the printer for exactly the escape it plants.
 *
 * Budget: 300 runs and 600 steered cases, what its suite stated before it became a property
 * (test/unit/sql/audit.test.ts:553 at 8cad5bce, its runs and its coverage's cases).
 */
export const aStatementBrokenAtOneSiteIsRefusedByTheAuditForExactlyTheRuleItBreaksUnderThatRulesReason =
	property.explore(
		steeredAtList(
			breakCaseOf<BreakFeature>(breakSketchGen, statementBreaks.length, []),
			breakAims(breakReaching, breakSituations)
		),
		{
			needs: {},
			budget: { floor: 75, steered: 600 },
			situations: breakSituations satisfies ReadonlyArray<Reached<BreakFeature>>,
			check:
				(_, c: Case<BreakFeature>) =>
				({ live: sketch, statement, sites, aims }) =>
					Effect.sync(() => {
						const live = resolveLive(sketch)
						const s = pickedStatement(candidates(live, aims, breakReaching), statement)
						const problems: Array<string> = []
						for (const [i, operator] of statementBreaks.entries()) {
							const [first, ...rest] = breaks(s, operator)
							if (first === undefined) {
								continue
							}
							const rewrite = pickFrom(
								[first, ...rest],
								defined(sites[i], "a site drawn per break")
							)
							const found = auditStatementViolations(rewrite.statement)
							const escapes = scopeEscapes(rewrite.statement)
							const got = Arr.join(
								Arr.filter([ruleSet(found), scopeRuleSet(escapes)], (r) => r !== ""),
								", "
							)
							if (got !== operator.rule) {
								problems.push(
									`${operator.name} (${rewrite.kind} ${rewrite.site}): reported [${got}], not [${operator.rule}]\n${escapes.length > 0 ? `${escapes.length} escapes, the first at ${escapes[0]?.at}` : clip(printStatement(rewrite.statement))}`
								)
								continue
							}
							if (isScopeRule(operator.rule)) {
								if (!printerRefuses(rewrite.statement)) {
									problems.push(`${operator.name}: the printer printed it`)
								}
								for (const situation of breakReaching.reaches(s, operator)) {
									noteReached(c, situation)
								}
								continue
							}
							const [violation] = found
							if (violation === undefined) {
								problems.push(`${operator.name}: the audit admitted it`)
								continue
							}
							const reason = auditRuleReason[operator.rule]
							const refused = violationError(violation, "statement").reason._tag
							if (refused !== reason) {
								problems.push(`${operator.name}: refused as ${refused}, not ${reason}`)
							}
							for (const situation of breakReaching.reaches(s, operator)) {
								noteReached(c, situation)
							}
						}
						assert.deepEqual(problems, [], `${live.label}\n${clip(printStatement(s))}`)
					}),
			oracle: {
				kind: "specification",
				name: "each break refused for exactly the rule it declares, under that rule's reason"
			},
			kept: [],
			kills: [
				{
					file: "test/support/oracle/verify/sql.ts",
					original:
						'\t\t\t\tthis.at("columns", () => this.columnList(selectNames(item.query), "derived table", true))',
					replacement:
						'\t\t\t\tthis.at("columns", () => this.columnList(Arr.map(selectNames(item.query), (n) => n ?? (() => { throw new Error("an unnamed output") })()), "derived table", true))',
					why: "A derived table's columns read by a defecting reading again, as through selectColumns: the break of a derived table delivering an output named by no rule kills the audit instead of being refused as columnList."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original:
						'\t\t\tthis.at("columns", () => this.columnList(selectNames(body), "CTE", true))',
					replacement:
						'\t\t\tthis.at("columns", () => this.columnList(Arr.map(selectNames(body), (n) => n ?? (() => { throw new Error("an unnamed output") })()), "CTE", true))',
					why: "A query CTE's columns read by a defecting reading again: the break of a query CTE delivering an output named by no rule kills the audit instead of being refused as columnList."
				},
				{
					file: "packages/engine/src/sql/ast.ts",
					original:
						'\texpr.kind === "column" || expr.kind === "excluded" || expr.kind === "returning"',
					replacement: '\texpr.kind === "column"',
					why: "An unaliased EXCLUDED or RETURNING column reference names no output again, where PostgreSQL names it by its column: the break of EXCLUDED as a derived table's output then leaves that output unnamed, and the audit reports columnList beside the context it plants."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original: "\t\t\t\t\tthis.among(among, exprCtx)\n",
					replacement: "",
					why: "The SQL audit walks no core's memberships: the break of a membership's rows reading a VALUES list naming a column twice is admitted, and the property fails."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original: 'const upperIdentifier = regex("^(?:_[0-9_]*)?[A-Z][A-Z0-9_]*$")',
					replacement: 'const upperIdentifier = regex("^[A-Z_][A-Z0-9_]*$")',
					why: "A whole view's alias read as any word of capitals, digits and underscores: `_` and `_0`, no letter among them and each an installed identifier's own spelling, are admitted, and the property fails."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original: '\t\t\tcase "isTrue":\n\t\t\t\tthis.at("expr", () => {',
					replacement: '\t\t\tcase "isTrue":\n\t\t\tcase "not":\n\t\t\t\tthis.at("expr", () => {',
					why: "NOT reads a row image as IS TRUE does: NOT (old.k = new.k) in an INSERT that returns the stored row it meets, NULL on a row it inserted, is admitted, and the property fails."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original:
						'\t\t\tcase "greatest":\n\t\t\tcase "least":\n\t\t\t\tthis.exprs(e.args, opaque(ctx), "args")\n\t\t\t\treturn\n\t\t\tcase "coalesce": {',
					replacement: '\t\t\tcase "greatest":\n\t\t\tcase "least":\n\t\t\tcase "coalesce": {',
					why: "GREATEST and LEAST read a row image as COALESCE does, absorbing its NULL in every argument but the last, though they skip a NULL rather than yield it: COALESCE(GREATEST(old.k, new.k), new.k) in an INSERT that returns the stored row it meets reads new.k as old.k on a row it inserted, is admitted, and the property fails."
				},
				{
					file: "packages/engine/src/sql/print-once.ts",
					original: "\tassertScoped(statement)\n",
					replacement: "",
					why: "The printer prints a statement without its scope check: every scope break is printed, a text PostgreSQL refuses (42P01, 42703), and the property fails."
				},
				{
					file: "packages/engine/src/sql/scope.ts",
					original: '\twalked({ kind: "statement", statement }, new Set(), unresolved).escapes\n',
					replacement: "\t[]\n",
					why: "The scope check finds no escape: no scope break is refused, at the printer or apart, and the property fails."
				},
				{
					file: "packages/engine/src/sql/scope.ts",
					original:
						"\t\treturn binder.index >= binder.frame.lo && binder.index < binder.frame.hi\n",
					replacement: "\t\treturn true\n",
					why: "Every name a frame binds reaches every place under it: a FROM item that is not LATERAL reads its siblings, a write's FROM its target and a MERGE's WHEN the side its match lacks, and the property fails."
				},
				{
					file: "packages/engine/src/sql/scope.ts",
					original: "\t\t\t\t\tframe.reachFrom(start)\n",
					replacement: "\t\t\t\t\tframe.reachFrom(lo)\n",
					why: "A join's ON reaches the FROM items before its chain, which PostgreSQL refuses (42P01), and the property fails."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original:
						"\t\t\t\t\treturn condition === b.condition && body === b.body ? b : { ...b, condition, body }",
					replacement: "\t\t\t\t\treturn b",
					why: "Lane CATCH's comparison mutant at sql/transform.ts plStatement (an if branch rebuilt where nothing in it changed and kept where its condition did: its module load passed the 5 min CPU bound), restated as a branch always kept: a break or a rewrite of a PL/pgSQL IF's condition or body is dropped, and the statement prints as it was."
				}
			]
		}
	)

/**
 * A statement broken at one site is admitted when the rewrite is faithful, and prints as the rewrite declares. Each
 * rewrite is of the statement as print narrow leaves it (sql/narrow.ts), whose every site prints: a target no reference
 * reads is never printed, so a rewrite of it would print as the statement it rewrote whatever it declares.
 *
 * Budget: 300 runs and 300 steered cases, what its suite stated before it became a property
 * (test/unit/sql/audit.test.ts:625 at 8cad5bce, its runs and its coverage's cases).
 */
export const aStatementBrokenAtOneSiteIsAdmittedWhenTheRewriteIsFaithfulAndPrintsAsTheRewriteDeclares =
	property.explore(
		steeredAtList(
			breakCaseOf<FaithfulFeature>(liveSketchGen, faithfulRewrites.length, []),
			breakAims(faithfulReaching, faithfulSituations)
		),
		{
			needs: {},
			budget: { floor: 75, steered: 300 },
			situations: faithfulSituations satisfies ReadonlyArray<Reached<FaithfulFeature>>,
			check:
				(_, c: Case<FaithfulFeature>) =>
				({ live: sketch, statement, sites, aims }) =>
					Effect.sync(() => {
						const live = resolveLive(sketch)
						const s = narrowedStatement(
							pickedStatement(candidates(live, aims, faithfulReaching), statement)
						)
						const before = printStatement(s)
						const problems: Array<string> = []
						for (const [i, r] of faithfulRewrites.entries()) {
							const [first, ...rest] = oneHole(s, r.holes)
							if (first === undefined) {
								continue
							}
							const v = pickFrom(
								[first, ...rest],
								defined(sites[i], "a site drawn per rewrite")
							).statement
							const found = auditStatementViolations(v)
							const after = printStatement(v)
							if (found.length > 0) {
								problems.push(`${r.name}: refused [${ruleSet(found)}]\n${clip(after)}`)
							}
							if (r.print === "different" && after === before) {
								problems.push(`${r.name}: prints as the statement it rewrote`)
							}
							for (const situation of faithfulReaching.reaches(s, r)) {
								noteReached(c, situation)
							}
						}
						assert.deepEqual(problems, [], `${live.label}\n${clip(before)}`)
					}),
			oracle: {
				kind: "specification",
				name: "each faithful rewrite admitted, printing as it declares"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/sql/audit.test.ts#aStatementBrokenAtOneSiteIsAdmittedWhenTheRewriteIsFaithfulAndPrintsAsTheRewriteDeclares@small-stack:-:1.8.1.0.0.1.1.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1b73.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"A semi-join of R0's grouped region by a take of R0's rows, LIMIT 2, ordered by a derived table's column whose target is the constant 0: the print pulls the derived tables up and reads the ORDER BY's column as that constant (sql/pull-up.ts), which it leaves out (sql/print.ts queryOrder), so the ORDER BY removed prints as the statement it rewrote, where the rewrite's guard read the item as written, a column, and declared a different print (main a4ee281e, seed 0x2cd38c7d, case 38).",
					since: "2026-12-08"
				}
			],
			kills: [
				{
					file: "test/unit/sql/audit/operators.ts",
					original: "\t\tArr.some(where.query.orderBy, (item) => !isConstant(item.expr))\n",
					replacement: "\t\tArr.some(q.orderBy, (item) => !isConstant(item.expr))\n",
					why: "The ORDER BY removal's guard reads a query's items as written, before the print pulls its sub-queries up: a column of a derived table whose target is a constant is a term to it, the print leaves the constant out, and the kept case fails."
				},
				{
					file: "packages/engine/src/sql/print.ts",
					original:
						"\t\tif (!isConstant(item.expr)) {\n\t\t\treturn [printOrderItem(item)]\n\t\t}\n",
					replacement: "\t\tif (!isConstant(item.expr)) {\n\t\t\treturn []\n\t\t}\n",
					why: "The print leaves a query's ORDER BY terms out as it leaves its constants out: a query's ORDER BY removed prints as the statement it rewrote, and the property fails."
				},
				{
					file: "packages/engine/src/sql/transform.ts",
					original: "\t\treturn query === c.query ? c : { ...c, query }",
					replacement: "\t\treturn c",
					why: "Lane CATCH's comparison mutant at sql/transform.ts cte (a CTE rebuilt where its query did not change and kept where it did: its module load passed the 5 min CPU bound), restated as a CTE always kept: a rewrite inside a WITH entry's query is dropped, and the statement prints as it was, not as the rewrite declares."
				}
			]
		}
	)

/**
 * A printed statement broken at one token is refused by the text audit for exactly the rule it breaks.
 *
 * Budget: 400 runs and 400 steered cases, what its suite stated before it became a property
 * (test/unit/sql/audit.test.ts:687 at 8cad5bce, its runs and its coverage's cases).
 */
export const aPrintedStatementBrokenAtOneTokenIsRefusedByTheTextAuditForExactlyTheRuleItBreaks =
	property.explore(
		steeredAtList(
			breakCaseOf<TextBreakFeature>(breakSketchGen, textBreaks.length, []),
			breakAims(textReaching, textBreakSituations)
		),
		{
			needs: {},
			budget: { floor: 100, steered: 400 },
			situations: textBreakSituations satisfies ReadonlyArray<Reached<TextBreakFeature>>,
			check:
				(_, c: Case<TextBreakFeature>) =>
				({ live: sketch, statement, sites, aims }) =>
					Effect.sync(() => {
						const live = resolveLive(sketch)
						const s = pickedStatement(candidates(live, aims, textReaching), statement)
						const printed = printStatement(s)
						const problems: Array<string> = []
						for (const [i, b] of textBreaks.entries()) {
							const [v, ...vs] = b.variants(printed)
							if (v === undefined) {
								continue
							}
							/** Every ELSE dropped where one may take a partial generation's shape, else the drawn site's. */
							const brokenAll =
								b.rule === "caseWithoutElse" && holdsElseLookalike(s)
									? [v, ...vs]
									: [pickFrom([v, ...vs], defined(sites[i], "a site drawn per text break"))]
							for (const broken of brokenAll) {
								const got = ruleSet(auditTextViolations(broken, guardedTermsOf(s)))
								if (got !== b.rule) {
									problems.push(`${b.name}: reported [${got}], not [${b.rule}]\n${clip(broken)}`)
								}
							}
							for (const situation of textReaching.reaches(textReaching.view(s), b)) {
								noteReached(c, situation)
							}
						}
						assert.deepEqual(problems, [], `${live.label}\n${clip(printed)}`)
					}),
			oracle: {
				kind: "specification",
				name: "each text break refused by the text audit for exactly the rule it declares"
			},
			kept: [
				{
					token: ReplayToken(
						"test/unit/sql/audit.test.ts#aPrintedStatementBrokenAtOneTokenIsRefusedByTheTextAuditForExactlyTheRuleItBreaks@small-stack:-:2.9.rkz.15dh.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"Payroll's shift, its stored hours a CASE whose ELSE the break drops, printing as a partial generation's guarded term does: the text audit admitted it by its shape alone, where the statement holds two partial generations and the text three guarded terms (rotating 0x9add1c84, case 312)",
					since: "2026-11-26"
				},
				{
					token: ReplayToken(
						"test/unit/sql/audit.test.ts#aPrintedStatementBrokenAtOneTokenIsRefusedByTheTextAuditForExactlyTheRuleItBreaks@small-stack:-:3.2.jnz.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"the rule judge's marker, CREATE UNLOGGED TABLE (\"nonce\" pg_catalog.uuid NOT NULL), drafted along shop: the break read a statement's shape by a copy of its own that knew CREATE TABLE and CREATE TEMPORARY TABLE but not CREATE UNLOGGED TABLE, so it planted NOT NULL after the marker's column name as outside a column definition, which the audit, reading the shape as table DDL, admits; the break now reads the audit's one statementShape",
					since: "2026-12-11"
				}
			],
			kills: [
				{
					file: "test/unit/sql/audit/operators.ts",
					original:
						'\t\t\tconst shape = statementShape(tokens)\n\t\t\tconst depths = depthsAfter(tokens)\n\t\t\treturn Arr.flatMap(tokens, (t, i) => {\n\t\t\t\tif (\n\t\t\t\t\tt.kind !== "quotedIdent" ||',
					replacement:
						'\t\t\tconst shape = word(tokens[1]) === "UNLOGGED" ? "other" : statementShape(tokens)\n\t\t\tconst depths = depthsAfter(tokens)\n\t\t\treturn Arr.flatMap(tokens, (t, i) => {\n\t\t\t\tif (\n\t\t\t\t\tt.kind !== "quotedIdent" ||',
					why: "The NOT NULL break reads CREATE UNLOGGED TABLE as no table DDL again, as its own copy of the shapes did: it plants NOT NULL after the judge's marker's column name, which the audit admits as a column's, and the kept token fails."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original:
						"\t\t\t\t\t\t\t\tif (!(closesGuardedTerm(tokens, i, top.form) && this.admitsGuardedTerm())) {\n",
					replacement: "\t\t\t\t\t\t\t\tif (!closesGuardedTerm(tokens, i, top.form)) {\n",
					why: "A guarded term admitted by its shape alone: a stored generation's CASE whose ELSE went missing prints as a partial generation's does, the text audit admits it, and the property fails."
				},
				{
					file: "packages/engine/src/sql/lexer.ts",
					original: "\t\t\tout += text.slice(from, k) + String.fromCharCode(c - 32)",
					replacement: "\t\t\tout += text.slice(from, k) + String.fromCharCode(c - 31)",
					why: "Operator mutant (bound) at packages/engine/src/sql/lexer.ts:151 in toUpperAscii: `32` becomes `31`; the property fails (lane CATCH, grizzle 0baff5d6)."
				}
			]
		}
	)

/** The sites a statement prints a guarded term at, and the ways the text audit takes its text (audit.fixtures.ts). */
const guardedSites: Arr.NonEmptyReadonlyArray<GuardedSite> = [
	"a table's column",
	"an added column",
	"a SET EXPRESSION",
	"a SET EXPRESSION before another action"
]
const guardedTexts: Arr.NonEmptyReadonlyArray<GuardedText> = [
	"as printed",
	"a simple CASE",
	"a second WHEN"
]

/**
 * A partial generation's guarded term is admitted by the text audit at every site a statement prints one, a column's
 * GENERATED ALWAYS AS (...) STORED or an ALTER COLUMN's SET EXPRESSION AS (...), and a CASE without ELSE that is no
 * guarded term there, a simple CASE or a searched one of two WHENs, is refused for caseWithoutElse, once for each.
 */
export const aPartialGenerationsGuardedTermIsAdmittedWhereverAStatementPrintsItAndASimpleCaseOrASecondWhenThereIsRefused =
	property.exhaust(
		finite(
			(source) => [source.draw(element(guardedSites)), source.draw(element(guardedTexts))] as const
		),
		{
			needs: {},
			situations: [...guardedSites, ...guardedTexts] satisfies ReadonlyArray<
				Reached<GuardedSite | GuardedText>
			>,
			check:
				(_, c: Case<GuardedSite | GuardedText>) =>
				([site, text]) =>
					Effect.sync(() => {
						c.note(site)
						c.note(text)
						const s = guardedStatementAt(site)
						const taken = guardedTextOf(printStatement(s), text)
						assert.deepEqual<ReadonlyArray<string>>(
							Arr.map(auditTextViolations(taken, guardedTermsOf(s)), (v) => v.rule),
							text === "as printed"
								? []
								: Array.from({ length: guardedTermsOf(s) }, () => "caseWithoutElse"),
							taken
						)
					}),
			oracle: {
				kind: "specification",
				name: "a guarded term's grammar: a searched CASE of one WHEN that closes a column's GENERATED ALWAYS AS (...) STORED or its SET EXPRESSION AS (...), the one CASE without ELSE"
			},
			box: "every site a statement prints a guarded term at, by every way of taking its text",
			kept: [],
			kills: [
				{
					file: "test/support/oracle/verify/sql.ts",
					original: '\t\t\treturn after === undefined || isPunct(after, ",")\n',
					replacement: '\t\t\treturn isWord(after, "STORED")\n',
					why: "A SET EXPRESSION's guarded term closed as a GENERATED one is: the text audit refuses a partial generation's re-expression, which deploy/diff re-expresses a partial law column by, and the property fails."
				},
				{
					file: "test/support/oracle/verify/sql.ts",
					original: '\t\t\t\t\t\ttop.kind === "guarded" && i !== top.at + 1\n',
					replacement: '\t\t\t\t\t\ttop.kind === "guarded" && i === top.at\n',
					why: "A second WHEN left in a guarded term's candidate: a CASE of two WHENs without ELSE passes as the guarded term, and the property fails."
				}
			]
		}
	)
