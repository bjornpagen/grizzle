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
 * value of a variant over it, and a containment of its rows selected by each variant operation; the laws' too over a
 * live derived relation of its rows, and a containment of those a literal, a tag and cases select, a rule over a
 * query. The draft's property reads no such rule: a rule's check is identified by its form, which holds a handle as
 * its own installation names it (ir/meaning-form.ts), so a handle rename it reads runs its check again.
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
		situations: ["renamed", "swapped", "renamed to a fresh name"] satisfies ReadonlyArray<
			Reached<RenamingFeature>
		>,
		check: (_, c: Case<RenamingFeature>) => (r) =>
			Effect.sync(() => {
				c.noteAll(renamingNotes(r))
				const drafted = renamedDraft(r)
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
		box: "every injective rename of a roster's three handles onto themselves and a fresh name, over a relation holding a code of it, a set of it and a value of a variant over it, and a containment of its rows selected by each variant operation",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/constants.ts",
				original: '\t\tconstantDigest("roster-live", liveHex(codec), everyProperty)',
				replacement: '\t\tconstantDigest("roster-names", codec.names, everyProperty)',
				why: "The live-codes constant named by the roster's names: a handle's rename names it anew, and both domains' CHECKs re-point at it, dropped, added and validated, a scan of every column they type."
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
		situations: ["renamed", "swapped", "renamed to a fresh name"] satisfies ReadonlyArray<
			Reached<RenamingFeature>
		>,
		check: (_, c: Case<RenamingFeature>) => (r) =>
			Effect.sync(() => {
				c.noteAll(renamingNotes(r))
				const { first, restated } = restatedLaws(r)
				assert.deepEqual(
					restated,
					first,
					`the laws of the schema whose handles are renamed to ${Arr.join(r.to, ", ")}, restated, are the first schema's`
				)
			}),
		oracle: {
			kind: "specification",
			name: "laws/model/restate.ts restatedLaw: a law whose statement a declaration only renames is the law the previous snapshot states"
		},
		box: "every injective rename of a roster's three handles onto themselves and a fresh name, over a relation holding a code of it, a set of it and a value of a variant over it, and a containment of its rows selected by each variant operation, and a live derived relation of its rows, a containment of those a literal, a tag and cases select",
		kept: [
			{
				token: ReplayToken(
					"test/unit/deploy/handle-renames.test.ts#aLawAHandleRenameOnlyRenamesRestatesToTheFirstInstallationsIdentifier@small-stack:-:0.0.1"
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
					"\t\t\t\tconst roster = field === undefined ? undefined : descRoster(field.desc)\n",
				replacement: "\t\t\t\tconst roster = undefined\n",
				why: "A make's arguments typed by nothing: the code a make gives its arm's closed id field keeps the target's handle, so a rename of b restates the make to another value."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\t\t\t\t\tarm.check === undefined ? undefined : restatedExpr(arm.check, undefined, value, names)\n",
				replacement: "\t\t\t\t\tarm.check === undefined ? undefined : arm.check\n",
				why: "A variant's arm check kept as the target states it: the handle its arm's field op names and the code it holds apart keep the target's names, so the type a make makes restates to another variant."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original:
					"\tconst handled = new Map<string, Handled | undefined>(\n\t\theading.map((c) => [c.name, typeHandled(c.type)] as const)\n\t)\n",
				replacement: "\tconst handled = new Map<string, Handled | undefined>()\n",
				why: "A live derived relation's head typed by nothing, as before Neon laws.4 #1's follow-up: the literals D's selection holds its code and its tag apart from keep the target's handles, and its cases read the arms by them, so a rename of the handles restates D's containment to a law the first installation never stated."
			},
			{
				file: "packages/engine/src/laws/model/restate.ts",
				original: '\tif (base.carrier !== "variant") {\n',
				replacement: '\tif (base.carrier !== "variant" || roster === undefined) {\n',
				why: "A live derived relation's head's variant typed by nothing: the literal D's selection holds its tag apart from keeps the target's handle and its cases read the arms by the target's handles, so a rename of the handles restates D's containment to another law."
			}
		]
	})
