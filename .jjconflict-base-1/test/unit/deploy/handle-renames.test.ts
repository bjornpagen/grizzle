/**
 * A declared rename of a roster's handles moves no code, so it changes no value any column holds and no domain: the
 * roster's domain and its sets' domain each ask only whether a code is live, of the roster's live-codes constant, named
 * by its live codes (physical/ddl/constants.ts rosterConstants), so the rename replaces the names constant alone,
 * which only a view's decoded closed id reads, and re-points, re-adds and validates no domain's CHECK.
 *
 * And a law whose statement a declared handle rename only renames is the law the previous snapshot states: its
 * statement restated under the previous snapshot's names (laws/model/restate.ts restatedLaw), each handle a variant
 * operation of a selection names, its tag's, an arm's field's and a make's, and each literal it meets among them,
 * by its handle's previous name, a selection over a live derived relation's head typed by its heading as one over a
 * stored relation is by its fields, is the first installation's statement of it, so the draft reads that
 * installation's record of the law.
 *
 * The oracle is a specification: the draft touches no domain, adds, drops and validates no constraint, and runs no step
 * over stored rows; the renamed schema's laws restated are the first schema's. The space: every injective rename of
 * the three handles onto themselves and a fresh name, over a relation holding a code of the roster, a set of it and a
 * value of a variant over it, a closed relation keyed by the roster, and a containment of its rows selected by each
 * variant operation; the laws' and the rule draft's too over a live derived relation of its rows joined to the closed
 * relation's, and a containment of those a literal, a closed read, a set's membership, a tag, cases and a make
 * select, a rule over a query; the laws' over the roster ordered and unordered, whose handles' names order its arms,
 * its subsets and its cases, so a rename may reorder them.
 *
 * And a rule whose check a declared handle rename only renames runs no check again: a rule's check is identified by its
 * form (ir/meaning-form.ts), which under the previous snapshot's names holds each handle as that installation names it,
 * in its roster, its literals, its closed facts and its variant operations and arms, so the renamed rule's form is the
 * one the previous installation recorded and the draft runs no violation query.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import {
	type RenamingFeature,
	renamedDraft,
	renamingGen,
	renamingNotes,
	restatedLaws
} from "#test/unit/deploy/handle-renames.fixtures.ts"

/** Whether a statement touches a domain or a constraint: a domain created or altered, or a table's constraint added,
 * dropped or validated, or a column's type converted. */
const touchesADomainOrAConstraint = (st: SqlStatement): boolean =>
	st.kind === "createDomain" ||
	st.kind === "alterDomain" ||
	(st.kind === "alterTable" &&
		Arr.some(
			st.actions,
			(a) =>
				a.kind === "addConstraint" ||
				a.kind === "dropConstraint" ||
				a.kind === "validateConstraint" ||
				a.kind === "alterColumnType"
		))

/** A declared rename of a roster's handles re-points, re-adds and validates no domain's CHECK and reads no stored row. */
export const aDeclaredHandleRenameTouchesNoDomainAndValidatesNothing = property.exhaust(
	finite(renamingGen),
	{
		needs: {},
		situations: [
			"renamed",
			"swapped",
			"renamed to a fresh name",
			"over an unordered roster"
		] satisfies ReadonlyArray<Reached<RenamingFeature>>,
		check: (_, c: Case<RenamingFeature>) => (r) =>
			Effect.sync(() => {
				c.noteAll(renamingNotes(r))
				const drafted = renamedDraft(r, false)
				assert.deepEqual(
					Arr.filter(drafted.statements, touchesADomainOrAConstraint),
					[],
					`a rename of the handles to ${Arr.join(r.to, ", ")} touches no domain and no constraint`
				)
				assert.deepEqual(drafted.rowSteps, [], "a rename of the handles reads no stored row")
			}),
		oracle: {
			kind: "specification",
			name: "a handle rename touches no domain and no constraint and reads no stored row"
		},
		box: "every injective rename of a roster's three handles onto themselves and a fresh name, the roster ordered and unordered, over a relation holding a code of it, a set of it and a value of a variant over it, and a containment of its rows selected by each variant operation, cases among them",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/constants.ts",
				original: '\t\tconstantDigest("roster-live", liveHex(codec), everyProperty)',
				replacement: '\t\tconstantDigest("roster-names", codec.names, everyProperty)',
				why: "The live-codes constant named by the roster's names: a handle's rename names it anew, and both domains' CHECKs re-point at it, dropped, added and validated, a scan of every column they type."
			},
			{
				file: "packages/engine/src/physical/closed/storage.ts",
				original: "\t\t\t(a, b) => a - b\n",
				replacement: "\t\t\t() => 0\n",
				why: "A closed id subset's codes in its handles' order: over the unordered roster, a swap of b's and c's names reorders arm c's j among b and c, so V's CHECK reads IN (2, 1) where it read IN (1, 2), dropped, added and validated, a scan of every column V types."
			},
			{
				file: "packages/engine/src/lower/conservative/expr/index.ts",
				original: "\t\t\tsortNonEmpty(arms, (a, b) => a.code - b.code),\n",
				replacement: "\t\t\tarms,\n",
				why: "A cases' WHENs in its arms' order: over the unordered roster, a rename that reorders the handles reorders the CASE the selection's law column is generated by, so the column, its foreign key and its index are made again, a scan of T."
			}
		]
	}
)

/**
 * A rule whose check a declared handle rename only renames is the check the previous installation ran: its check's
 * form under the previous snapshot's names is the form that installation recorded, so the draft runs no check again.
 */
export const aRuleCheckAHandleRenameOnlyRenamesRunsNoViolationQuery = property.exhaust(
	finite(renamingGen),
	{
		needs: {},
		situations: [
			"renamed",
			"swapped",
			"renamed to a fresh name",
			"over an unordered roster"
		] satisfies ReadonlyArray<Reached<RenamingFeature>>,
		check: (_, c: Case<RenamingFeature>) => (r) =>
			Effect.sync(() => {
				c.noteAll(renamingNotes(r))
				assert.deepEqual(
					renamedDraft(r, true).rowSteps,
					[],
					`a rename of the handles to ${Arr.join(r.to, ", ")} runs no violation query of a rule it only renames`
				)
			}),
		oracle: {
			kind: "specification",
			name: "ir/meaning-form.ts meaningForm: a check's form under the previous snapshot's names is the form that installation recorded where a declaration only renamed what it reads"
		},
		box: "every injective rename of a roster's three handles onto themselves and a fresh name, the roster ordered and unordered, over a live derived relation of a relation's rows holding a code of it, a set of it and a value of a variant over it, joined to a closed relation keyed by it, and a containment of those a literal, a closed read, a set's membership, a tag, cases and a make select",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/dag.ts",
				original:
					'\t\t\t\t\t\t\tnormalizeReach(context, narrowing, roots, "followed", casesRank(outside)),\n',
				replacement:
					'\t\t\t\t\t\t\tnormalizeReach(context, narrowing, roots, "followed", ownCasesRank),\n',
				why: "A cases' branches numbered in the order the target's names give its arms: over the unordered roster, a rename that reorders the handles numbers the cases' branches otherwise than the record's form, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t\treturn { handles: e.handles.map((h) => this.handle(roster, h)) }\n",
				replacement: "\t\t\t\treturn { handles: e.handles }\n",
				why: "A cases' arms stand as the target names them: the cases' arm a renamed is another arm than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\tpairs.map(([, to]) => to)\n",
				replacement: "\t\t\troster.handles\n",
				why: "A roster whose handles a rename moves keeps the digest the target's names give it: the check's types hold another roster than its record's, and the draft runs the violation query again over every stored row."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\thandles: new Map(pairs)\n",
				replacement: "\t\thandles: new Map(roster.handles.map((h) => [h, h] as const))\n",
				why: "Each handle a form holds stands as the target names it, though its roster is restated: the selection's literal b, the make's arm a and W's codes stand under their new names where the record's held their old ones, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t\treturn { value: this.literal(e.type, e.value) }\n",
				replacement: "\t\t\t\treturn { value: e.value }\n",
				why: "A literal's handle stands as the target names it: the selection's b, renamed, is another code than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t\treturn { ...op, handle: this.handle(roster, op.handle) }\n",
				replacement:
					"\t\t\t\treturn { ...op, handle: roster.has(op.handle) ? op.handle : this.handle(roster, op.handle) }\n",
				why: "A variant field's arm stands as the target names it: the cases' read of arm a's n names the arm by its new name where the record's named its old one, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original:
					"\t\t\t\treturn { ...op, handle: this.handle(variantRoster(e.type), op.handle) }\n",
				replacement: "\t\t\t\treturn { ...op, handle: op.handle }\n",
				why: "A make's arm stands as the target names it: the value made of arm a names the arm by its new name where the record's named its old one, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\thandle: held.handle(roster, arm.handle),\n",
				replacement:
					"\thandle: roster.has(arm.handle) ? arm.handle : held.handle(roster, arm.handle),\n",
				why: "A variant's arm stands as the target names it: V's type holds its arms under their new names where the record's held their old ones, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\tcheck: held.predicate(arm.check)\n",
				replacement: "\tcheck: arm.check\n",
				why: "An arm's check stands as the target names the handles it holds: arm a's check that its k is not c holds c's new name, V's type is another than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\tfields: arm.fields.map((f) => ({ ...f, type: held.type(f.type) })),\n",
				replacement: "\tfields: arm.fields,\n",
				why: "An arm's fields' types stand as the target names their rosters: arm a's k holds another roster than its record's, V's type is another, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: '\t\tif (order.kind === "stated") {\n',
				replacement: '\t\tif (order.kind === "stated" || rows.length > 0) {\n',
				why: "A closed relation's rows, restated, stand in the order the target's names give them: W's rows, b and c swapped, stand by their old names in another order than the record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t\trows: n.rows(closed, heading, rows)\n",
				replacement: "\t\t\t\trows\n",
				why: "A Closed node's rows stand as the target names their codes: W's facts D's query matches hold its codes by their new names where the record's held their old ones, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original: "\t\treturn p !== undefined && kept.get(p)?.has(h) === true ? h : undefined\n",
				replacement: "\t\treturn p !== undefined && kept.get(p)?.has(h) !== true ? h : undefined\n",
				why: "A handle the previous roster keeps, which no rename moved, reads as new to it: c, kept beside a swap of a and b, stands marked new in the check's roster, another roster than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/dag.ts",
				original: "this.#spelled(factsUnder(own, outside, this.key(relation)))",
				replacement: "this.#spelled(factsUnder(own, ownNames, this.key(relation)))",
				why: "A closed read's facts stand as the target names their codes: the weight W reads at D's code holds its codes by their new names where the record's held their old ones, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original:
					"\t\theading: Object.freeze(facts.heading.map((c) => ({ ...c, type: held.type(c.type) }))),\n",
				replacement: "\t\theading: Object.freeze(facts.heading),\n",
				why: "A closed read's heading stands as the target names its rosters: the code column of the weight W reads at D's code holds another roster than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\t\troster: held.roster(t.roster),\n",
				replacement: "\t\t\t\troster: t.roster,\n",
				why: "A closed id's roster stands as the target names its handles: D's code column holds another roster than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original:
					"\t\t\t\tonly: t.only === undefined ? undefined : held.handles(t.roster, t.only)\n",
				replacement: "\t\t\t\tonly: t.only\n",
				why: "A closed id's subset stands as the target names its handles: W's code among a and c holds them by their new names where the record's held their old ones, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\t\t\treturn { ...t, roster: held.roster(t.roster) }\n",
				replacement: "\t\t\treturn { ...t, roster: t.roster }\n",
				why: "A set's roster stands as the target names its handles: D's set column holds another roster than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original: "\tconst roster = held.roster(variant.roster)\n",
				replacement: "\tconst roster = variant.roster\n",
				why: "A variant's roster stands as the target names its handles: V's type holds another roster than its record's, and the draft runs the violation query again."
			},
			{
				file: "packages/engine/src/ir/meaning-form.ts",
				original:
					"\t\t\t\tvars: vars.map((v) => ({ ...v, name: n.column(v.name), type: n.type(v.type) })),\n",
				replacement: "\t\t\t\tvars: vars.map((v) => ({ ...v, name: n.column(v.name) })),\n",
				why: "A region's variables' types stand as the target names their rosters: the variable over D's code holds another roster than its record's, and the draft runs the violation query again."
			}
		]
	}
)

/**
 * A law whose statement a declared handle rename only renames restates, under the previous snapshot's names, to the
 * identifier the first installation states it under: the renamed schema's laws restated are the first schema's.
 */
export const aLawAHandleRenameOnlyRenamesRestatesToTheFirstInstallationsIdentifier =
	property.exhaust(finite(renamingGen), {
		needs: {},
		situations: [
			"renamed",
			"swapped",
			"renamed to a fresh name",
			"over an unordered roster"
		] satisfies ReadonlyArray<Reached<RenamingFeature>>,
		check: (_, c: Case<RenamingFeature>) => (r) =>
			Effect.sync(() => {
				c.noteAll(renamingNotes(r))
				const { first, restated } = restatedLaws(r)
				assert.deepEqual(
					restated,
					first,
					`the laws of the schema whose ${r.order} roster's handles are renamed to ${Arr.join(r.to, ", ")}, restated, are the first schema's`
				)
			}),
		oracle: {
			kind: "specification",
			name: "laws/model/restate.ts restatedLaw: a law whose statement a declaration only renames is the law the previous snapshot states"
		},
		box: "every injective rename of a roster's three handles onto themselves and a fresh name, the roster ordered and unordered, over a relation holding a code of it, a set of it and a value of a variant over it, and a containment of its rows selected by each variant operation, and a live derived relation of its rows, a containment of those a literal, a literal set, a tag and cases select, and a make of a value whose arm holds a domain's code",
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/handle-renames.test.ts#aLawAHandleRenameOnlyRenamesRestatesToTheFirstInstallationsIdentifier@small-stack:-:0.0.1.0"
				),
				reason:
					"c renamed to a fresh name d: the selection's cases read arm c's field by its handle, and the arm check of the variant its make makes holds a code apart from c, each kept as the target names it, so the containment restated to a law the first installation never stated (Neon laws.4 #1, red before its fix, green at it)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\tconst handle = variant === undefined ? op.handle : names.handle(variant.roster, op.handle)\n",
				replacement: "\t\t\tconst handle = variant === undefined ? op.handle : op.handle\n",
				why: "An arm's field op keeps the target's handle: a rename of a or c restates the selection's cases to an arm the previous snapshot names otherwise, a law it never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\t\tconst roster = field === undefined ? unhandled : descRoster(field.desc)\n",
				replacement: "\t\t\t\tconst roster = unhandled\n",
				why: "A make's arguments typed by nothing: the code a make gives its arm's closed id field keeps the target's handle, so a rename of b restates the make to another value."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\t\t\tarm.check === undefined ? undefined : restatedExpr(arm.check, unhandled, value, names)\n",
				replacement: "\t\t\t\t\tarm.check === undefined ? undefined : arm.check\n",
				why: "A variant's arm check kept as the target states it: the handle its arm's field op names and the code it holds apart keep the target's names, so the type a make makes restates to another variant."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\tconst handled = new Map<string, Handled>(\n\t\theading.map((c) => [c.name, typeHandled(c.type)] as const)\n\t)\n",
				replacement: "\tconst handled = new Map<string, Handled>()\n",
				why: "A live derived relation's head typed by nothing, as before Neon laws.4 #1's follow-up: the literals D's selection holds its code and its tag apart from keep the target's handles, and its cases read the arms by them, so a rename of the handles restates D's containment to a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original: '\tif (base.carrier !== "variant") {\n',
				replacement: '\tif (base.carrier !== "variant" || roster === undefined) {\n',
				why: "A live derived relation's head's variant typed by nothing: the literal D's selection holds its tag apart from keeps the target's handle and its cases read the arms by the target's handles, so a rename of the handles restates D's containment to another law."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\treturn was === undefined ? undefined : handlesInOrder(names.order(roster), was)\n",
				replacement: '\treturn was === undefined ? undefined : handlesInOrder("ordered", was)\n',
				why: "A list of an unordered roster's handles restated keeps the order the target's names give it: a swap of b's and c's names restates arm c's code among b and c with its handles in another order than the previous snapshot's, so the make restates to another variant, a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original: "\t\t\tconst only = previousHandles(t.roster, t.only ?? [], names)\n",
				replacement: "\t\t\tconst only = t.only ?? []\n",
				why: "A closed id's subset kept as the target names it: arm c's code among b and c holds a renamed b or c by its new name, so the make restates to another variant, a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\t\t\t\tarms: membersInRosterOrder(names.order(t.roster), arms, (arm) => arm.handle)\n",
				replacement: "\t\t\t\t\t\tarms\n",
				why: "A variant's arms restated keep the order the target's names give them: over the unordered roster, a rename that reorders the handles restates the make's variant with its arms in another order than the previous snapshot's, another variant."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\t\t\t\tarms: nonEmptyInRosterOrder(names.order(tags.roster), arms, (arm) => arm.handle)\n",
				replacement: "\t\t\t\t\t\tarms\n",
				why: "A cases restated keeps its arms in the order the target's names give them: over the unordered roster, a rename that reorders the handles restates the selection's cases with its arms in another order than the previous snapshot's, a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					'\t\t\t\tconst handle = tags.kind === "none" ? undefined : names.handle(tags.roster, arm.handle)\n',
				replacement: '\t\t\t\tconst handle = tags.kind === "none" ? undefined : arm.handle\n',
				why: "A cases' arm keeps the target's handle: a rename of a or c restates the selection's cases to arms the previous snapshot names otherwise, a law it never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\t\t\t: restatedExpr(t.predicate, unhandled, valueScope(descHandled(t.base)), names)\n",
				replacement:
					"\t\t\t\t\t: restatedExpr(t.predicate, unhandled, valueScope(unhandled), names)\n",
				why: "A domain's predicate restated over a VALUE typed by nothing: NotB's b, which arm a's q of the make's variant holds apart, keeps the target's name, so a rename of b restates the make to another variant, a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original: "\t\t\tconst base = restatedType(t.base, names)\n",
				replacement: "\t\t\tconst base = t.base\n",
				why: "A domain's base kept as the target states it: NotB's code among a and b holds them by the target's names, so a rename of a or b restates the make to another variant, a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					'\tif (typeof value === "object" && "handles" in value) {\n\t\tconst handles = previousHandles(roster, value.handles, names)\n',
				replacement:
					'\tif (typeof value === "object" && "handles" in value) {\n\t\tconst handles = value.handles\n',
				why: "A set literal's handles kept as the target names them: the literal set of a and c D's set lies within holds a renamed a or c by its new name, so D's containment restates to a law the first installation never stated."
			}
		]
	})
