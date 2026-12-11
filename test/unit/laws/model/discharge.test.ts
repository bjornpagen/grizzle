/**
 * A scalar containment between ordinary relations is discharged one of two ways, chosen when the schema compiles
 * (laws/model/plan.ts ContainmentDischarge): natively, by its foreign key, the UNIQUE it references, the reverse index
 * over its source's columns and the law columns its selected sides lower to; or judged, by the rule judge whole or by
 * its probes, installing nothing on either relation but their triggers. A containment into a target a write changes, a mutable relation, is
 * the judge's by its probes wherever its sides lie (laws/model/plan.ts targetChanges), since its foreign key's RESTRICT
 * check is PostgreSQL's planned RI query, which no advice reaches; any other is the judge's where it is unit-local, the
 * admission a unit-local rule over a query passes (analysis/theory/unit.ts wholeRule, physical/ddl/rules.ts addRules).
 * The law is one law either way: its identity, its evidence and its violation query are the theory's.
 *
 * The box, exhausted: H, keyed by g, and B and C, keyed by g first; D, keyed apart; E, keyed by the unit at its every field; F, with a field beyond a superkey of its key; G,
 * with a declared key (g, j) beside its primary key; containments from C's facts of kind 1 into B, from B's facts of
 * kind 1 or 2 into C's of kind 2, from C into B at its primary key, into G at its declared key, into F at a superkey
 * and into E, from C's facts of kind 4 into E, from C's facts of kind 3 into D at i alone, and from C's facts whose
 * kind plus one is at least 4 into B; with one containment into a target no key holds or none, plain and unit-local,
 * across units, or selected by a computed value; and with no relation mutable, or B, C, both or D, each inside its
 * unit, the group's holding H, B, C, E, F and G; H is immutable.
 *
 * - **discharge**: the specification, the decision table: every containment into a mutable target judged, its sides
 *   selected by comparisons or a computed value, across units too, the plain ones among them; every plain containment
 *   into an immutable target a key holds judged by its probes, at its declared key or a superkey, a statement's distinct
 *   keys probed with no law column and no lock, the plain one into E's every field immediate, the existence evidence a
 *   read inside a transaction relies on; one with a side selected by a computed value into an immutable target native, its law column computing it
 *   where a query's site may refuse it; one joined across units into an immutable target native; the selected ones judged, over immutable
 *   relations or one unit's mutable ones alike; and the plain one into a target no key holds judged where it is
 *   unit-local, its relations immutable or all in one declared unit, or its target mutable, the schema refused anywhere
 *   else, as one across units or selected by a computed value into an immutable target is. Each law is held exactly one
 *   way, and the laws that give containment evidence are those whose source selects by fixed fields alone
 *   (analysis/theory/theory.ts evidenceSides), whatever their discharge, a judged one's committed-snapshot, which the
 *   law model's existence evidence reads too where its sides select nothing.
 * - **support**: the specification, a law column and a reverse index refuse nothing on their own: a model holding of
 *   its native objects those alone, and no rule trigger and no migration, discharges no law of its theory, though each
 *   lists the laws it serves (laws/model/model.ts undischargedLaws).
 * - **migration**: a migration that changes a containment's discharge checks its rows only where no previous
 *   installation held the law: the selected containment absent, native or judged before, and native or judged after,
 *   native where its source is mutable in a unit its immutable target is no member of, drafted from the previous
 *   version's snapshot. The law is checked over every row exactly when it is added judged, a new law the judge holds; a
 *   native one now judged is held already, its natives having held this very law on every write (deploy/diff/diff.ts
 *   heldBefore); and a native one PostgreSQL validates as it adds its foreign key.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case as CaseOf, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { undischargedLaws } from "#compiler/laws/model/model.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	asDrafted,
	compile,
	compilation,
	draftChain,
	fromEmpty,
	noDeclarations
} from "#test/support/migrate/kit.ts"
import {
	caseGen,
	checkedLaws,
	containments,
	dischargedIn,
	probedExpected,
	probedIn,
	evidenced,
	expected,
	lawOf,
	intoMutable,
	readsMutable,
	type MigrationCase,
	migrationCaseGen,
	schemaOf,
	unkeyedExpected,
	versionOf
} from "#test/unit/laws/model/discharge.fixtures.ts"

type Feature =
	| "a judged containment"
	| "a probed plain containment into a declared key"
	| "a probed plain containment into a superkey"
	| "the immediate evidence of a plain containment into a target referenced whole"
	| "a native containment selected by a computed value"
	| "a native containment across units"
	| "a judged containment over a mutable relation"
	| "the evidence of a judged containment"
	| "a judged plain containment into a target no key holds"
	| "the existence evidence of a judged containment"
	| "a judged plain containment into a target no key holds over a mutable relation"
	| "a judged containment into a mutable target"
	| "a judged plain containment into a mutable target"
	| "a judged containment across units into a mutable target"
	| "a judged containment into a target no key holds across units, its target mutable"
	| "a judged containment selected by a computed value into a mutable target"
	| "a refusal across units"
	| "a refusal of a computed selection"

/**
 * A containment is discharged by the rule judge into a mutable target, and where it is unit-local, selected by
 * comparisons, and selected or into a target no key holds, natively otherwise, and refused into a target no key holds
 * where it is not judged, its evidence the theory's either way.
 */
export const aContainmentIsJudgedIntoAMutableTargetOrWhereItIsUnitLocalAndSelectedOrIntoATargetNoKeyHoldsNativeOtherwiseItsEvidenceTheSame =
	property.exhaust(finite(caseGen), {
		needs: {},
		situations: [
			"a judged containment",
			"a probed plain containment into a declared key",
			"a probed plain containment into a superkey",
			"the immediate evidence of a plain containment into a target referenced whole",
			"a native containment selected by a computed value",
			"a native containment across units",
			"a judged containment over a mutable relation",
			"the evidence of a judged containment",
			"a judged plain containment into a target no key holds",
			"the existence evidence of a judged containment",
			"a judged plain containment into a target no key holds over a mutable relation",
			"a judged containment into a mutable target",
			"a judged plain containment into a mutable target",
			"a judged containment across units into a mutable target",
			"a judged containment into a target no key holds across units, its target mutable",
			"a judged containment selected by a computed value into a mutable target",
			"a refusal across units",
			"a refusal of a computed selection"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, k: CaseOf<Feature>) => (c) =>
			Effect.sync(() => {
				const result = compilation(schemaOf(c), asDrafted)
				const unkeyed = unkeyedExpected(c)
				if (unkeyed === "refused") {
					refused(
						result,
						"UnsupportedLawFamily",
						`the ${c.unkeyed} containment, ${c.mutable} mutable`
					)
					k.note(
						c.unkeyed === "unkeyed across"
							? "a refusal across units"
							: "a refusal of a computed selection"
					)
					return
				}
				const installation = succeeded(result)
				const theory = installation.laws.theory
				for (const of of containments) {
					const law = lawOf(theory.laws, of)
					const want = expected(c, of)
					assert.equal(
						dischargedIn(installation, law.id),
						want,
						`the ${of} containment, ${c.mutable} mutable`
					)
					assert.equal(
						probedIn(installation, law.id),
						probedExpected(c, of),
						`the ${of} containment held by its probes, ${c.mutable} mutable`
					)
					if (want === "judged") {
						k.note("a judged containment")
						if (readsMutable(c, of)) {
							k.note("a judged containment over a mutable relation")
						}
						if (intoMutable(c, of)) {
							k.note("a judged containment into a mutable target")
							if (of === "plain" || of === "into declared key") {
								k.note("a judged plain containment into a mutable target")
							}
							if (of === "across") {
								k.note("a judged containment across units into a mutable target")
							}
						}
						/** Held by its probes at every statement where it references its closed target whole off a cycle and its
						 * source is closed: a mutable source's UPDATE is probed at COMMIT, row by row (laws/model/model.ts
						 * #heldBy), so its evidence is COMMIT's. */
						const immediate = of === "into whole" && !readsMutable(c, of)
						for (const e of Arr.filter(theory.evidence.containments, (e) =>
							e.laws.includes(law.id)
						)) {
							assert.equal(
								e.context,
								immediate ? "immediate" : "committedSnapshot",
								`the ${of} containment holds ${immediate ? "at every statement" : "at COMMIT"}`
							)
							k.note(
								immediate
									? "the immediate evidence of a plain containment into a target referenced whole"
									: "the evidence of a judged containment"
							)
						}
						if (!intoMutable(c, of)) {
							switch (of) {
								case "plain":
								case "into declared key":
									k.note("a probed plain containment into a declared key")
									break
								case "into superkey":
									k.note("a probed plain containment into a superkey")
									break
								case "into whole":
								case "selected":
								case "listed":
								case "selected into whole":
								case "computed":
								case "across":
									break
							}
						}
						continue
					}
					switch (of) {
						case "computed":
							k.note("a native containment selected by a computed value")
							break
						case "across":
							k.note("a native containment across units")
							break
						case "plain":
						case "into declared key":
						case "into superkey":
						case "into whole":
						case "selected":
						case "listed":
						case "selected into whole":
							return assert.fail(`the ${of} containment is judged`)
					}
				}
				const judged = unkeyed === "judged" ? [lawOf(theory.laws, "unkeyed")] : []
				for (const law of judged) {
					assert.equal(
						dischargedIn(installation, law.id),
						"judged",
						`the ${c.unkeyed} containment, ${c.mutable} mutable`
					)
					assert.ok(
						!probedIn(installation, law.id),
						`the ${c.unkeyed} containment, into a target no key holds, is no probes', ${c.mutable} mutable`
					)
					k.note(
						c.unkeyed === "unkeyed across"
							? "a judged containment into a target no key holds across units, its target mutable"
							: c.unkeyed === "unkeyed computed"
								? "a judged containment selected by a computed value into a mutable target"
								: "a judged plain containment into a target no key holds"
					)
					if (c.unkeyed === "unkeyed" && c.mutable !== "none" && c.mutable !== "D") {
						k.note("a judged plain containment into a target no key holds over a mutable relation")
					}
					const existence = Arr.filter(installation.laws.existence, (e) => e.laws.includes(law.id))
					if (c.unkeyed === "unkeyed computed") {
						assert.deepEqual(
							existence,
							[],
							"the unkeyed computed containment, its source selected by a computed value, gives no existence evidence"
						)
						continue
					}
					assert.deepEqual(
						Arr.map(existence, (e) => e.context),
						["committedSnapshot"],
						`the existence evidence a query reads of the ${c.unkeyed} containment, its sides unselected`
					)
					k.note("the existence evidence of a judged containment")
				}
				assertThat(
					Arr.map(theory.evidence.containments, (e) => String(e.laws[0])),
					multisetOf([
						...Arr.map(evidenced, (of) => String(lawOf(theory.laws, of).id)),
						...Arr.map(c.unkeyed === "unkeyed computed" ? [] : judged, (law) => String(law.id))
					]),
					`the containments that give evidence, each whose source selects by fixed fields alone, whichever way it is discharged, ${c.mutable} mutable, ${c.unkeyed}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the decision table: a containment into a mutable target judged; a plain containment into an immutable target a key holds judged by its probes; a computed selection or a join across units into an immutable target native; every other judged where it is unit-local over immutable relations or one declared unit's, a containment into a target no key holds refused where it is not judged; the evidence the same either way"
		},
		box: "H and B and C keyed by its unit first, D keyed apart, E keyed by the unit at its every field, F with a field beyond a superkey, G with a declared key beside its primary key, nine containments into a key of each, one into a target no key holds or none, and no relation mutable, or B, C, both or D",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\tif (all.some((r) => r.mutable) && membership.kind === "outside") {\n',
				replacement: "\t\tif (all.some((r) => r.mutable)) {\n",
				why: "A containment over a mutable relation is native, as before, its declared unit unread: the selected containment with B mutable inside the group's unit is native, its law columns, UNIQUE and index restored; its discharge fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tif (!targetChanges(d.to)) {\n",
				replacement: "\tif (true) {\n",
				why: "A containment into a mutable target is discharged as one into an immutable target is: the plain ones into a mutable B are their foreign keys, whose RESTRICT check is PostgreSQL's planned RI query, and the one across units into a mutable D is native; the plain containment's discharge fails where B is mutable."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: 'boolean => to.rel.kind === "relation" && to.rel.mutable\n',
				replacement: 'boolean => to.rel.kind === "relation" && false\n',
				why: "A mutable target counts as one no write changes, where its rows are deleted and changed in place: the plain containment into a mutable B is its foreign key; its discharge fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tif (isPlain(d) && keyHolds(projected, d.to)) {",
				replacement:
					"\tif (isPlain(d) && d.to.rel.fields.every((f) => d.to.terms.some((t) => t.column === f))) {",
				why: "A plain containment into a declared key of a target holding a field it does not reference is the set judge's where it is unit-local, as 59de77629 judged it, where its probes read each distinct key once; the into-declared-key containment's holder fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\tfixedKeyOf(projected, to) !== undefined || keysOf(projected, to).some((k) => keyedBy(k, to))",
				replacement:
					"\tfixedKeyOf(projected, to) !== undefined || keysOf(projected, to).some((k) => keyedBy(k, to) && k.terms.length === to.terms.length)",
				why: "A target a key holds within a superkey counts as no key's, so the plain containment into F at (g, i, kind) is the set judge's where its probes read F's key; the into-superkey containment's holder fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: "\tif (isPlain(d) && keyHolds(projected, d.to)) {",
				replacement: "\tif (isPlain(d)) {",
				why: "Every plain containment into an immutable target is held by its probes, into a target no key holds too, where the unit-local one is the set judge's; the unkeyed containment's holder fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\tfixedKeyOf(projected, to) !== undefined || keysOf(projected, to).some((k) => keyedBy(k, to))",
				replacement: "\ttrue",
				why: "Every target counts as one a key holds, so the plain containment into B at (g, kind) is held by its probes where it is the set judge's, and the one across units compiles where it is refused: the unkeyed containment's holder fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original:
					"\td.from.selection.conjuncts.length === 0 && d.to.selection.conjuncts.length === 0",
				replacement: "\ttrue",
				why: "A selected containment into a target a key holds is native, its law columns, UNIQUE and index restored; the selected containment's discharge fails."
			},
			{
				file: "packages/engine/src/laws/model/plan.ts",
				original: '\t\tcase "field":\n\t\tcase "literal":\n\t\t\treturn true',
				replacement:
					'\t\tcase "field":\n\t\tcase "literal":\n\t\tcase "compute":\n\t\t\treturn true',
				why: "A computed selection reads alike in a query: the computed containment's discharge fails, and a pattern's match over an unbounded text would be refused where it compiles."
			},
			{
				file: "packages/engine/src/laws/model/model.ts",
				original: "\t\t\texistence: existenceConstraints(evidence.containments),",
				replacement:
					"\t\t\texistence: existenceConstraints(evidence.containments.filter((c) => natives.some((n) => n.object.lawIds.includes(c.law)))),",
				why: "A containment gives existence evidence only where a native object enforces it, as the reader of pg_constraint's foreign keys did: the unkeyed containment the judge holds loses the existence evidence a query's rewrite reads at a committed snapshot; the existence evidence fails."
			},
			{
				file: "packages/engine/src/analysis/theory/theory.ts",
				original:
					'\t\t\tcase "containment": {\n\t\t\t\tconst sides = evidenceSides(d.from, d.to)\n',
				replacement:
					'\t\t\tcase "containment": {\n\t\t\t\tconst sides = immediate.has(law.id) ? evidenceSides(d.from, d.to) : undefined\n',
				why: "Only an immediately enforced containment gives evidence, so a judged one and a deferred native one lose the evidence their law gives; the evidence fails."
			}
		]
	})

/**
 * A law column and a reverse index refuse nothing on their own, the objects reading them refusing by them: a model
 * holding of its native objects those alone, and no rule trigger and no migration, discharges no law of its theory
 * (laws/model/model.ts undischargedLaws), though each lists the laws it serves. The box draws no reverse index: each of
 * its foreign keys references a target no write changes, which reads none (laws/model/plan.ts ReverseProbe), and each
 * containment into a mutable one is judged; test/unit/laws/model/tree.test.ts's mutable trees list theirs.
 */
export const aLawColumnAndAReverseIndexDischargeNoLawOnTheirOwn = property.exhaust(
	finite(caseGen),
	{
		needs: {},
		situations: ["a law a law column lists"] satisfies ReadonlyArray<
			Reached<"a law a law column lists">
		>,
		check: (_, k: CaseOf<"a law a law column lists">) => (c) =>
			Effect.sync(() => {
				const result = compilation(schemaOf(c), asDrafted)
				if (unkeyedExpected(c) === "refused") {
					refused(
						result,
						"UnsupportedLawFamily",
						`the ${c.unkeyed} containment, ${c.mutable} mutable`
					)
					return
				}
				const model = succeeded(result).laws
				const support = Arr.filter(
					model.natives,
					(n) => n.object.kind === "LawColumn" || n.object.kind === "ReverseIndex"
				)
				for (const n of support) {
					if (n.object.kind === "LawColumn" && n.object.lawIds.length > 0) {
						k.note("a law a law column lists")
					}
				}
				assert.deepEqual(
					undischargedLaws({
						...model,
						natives: support,
						rules: [],
						migrationLaws: [],
						rosterLaws: [],
						domains: new Map()
					}),
					[
						...Arr.map(model.theory.primaryKeys, (pk) => pk.law.id),
						...Arr.map(model.theory.laws, (law) => law.id)
					],
					`the law columns and reverse indexes alone discharge no law, ${c.mutable} mutable, ${c.unkeyed}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "a law column and a reverse index refuse nothing on their own, so a model of them alone discharges no law"
		},
		box: "H and B and C keyed by its unit first, D keyed apart, E keyed by the unit at its every field, F with a field beyond a superkey, G with a declared key beside its primary key, nine containments into a key of each, one into a target no key holds or none, and no relation mutable, or B, C, both or D",
		kept: [
			{
				token: ReplayToken(
					"test/unit/laws/model/discharge.test.ts#aLawColumnAndAReverseIndexDischargeNoLawOnTheirOwn:-:0.0"
				),
				reason:
					"no relation mutable and no unkeyed containment: undischargedLaws counted any native listing a law as its discharge, so the law columns and reverse indexes alone discharged the laws they list (Neon laws.1 #2, red before 5dde96d2, green at it)",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/laws/model/model.ts",
				original:
					'\t\treturn migrated.has(law.id) || (at !== undefined && at !== "support") ? [] : [law.id]\n',
				replacement: "\t\treturn migrated.has(law.id) || at !== undefined ? [] : [law.id]\n",
				why: "Any native object listing a law discharges it, as before: the computed containment's law column and every native containment's reverse index discharge the laws they serve, which no object of theirs refuses a breaking state of; the supporting objects' discharge fails."
			}
		]
	}
)

/** A migration case's versions, its feature. */
type MigrationFeature = `${MigrationCase["before"]} then ${MigrationCase["after"]}`

/** A migration checks a containment's rows only where no previous installation held its law. */
export const aMigrationChecksAContainmentsRowsOnlyWhereNoPreviousInstallationHeldItsLaw =
	property.exhaust(finite(migrationCaseGen), {
		needs: {},
		situations: [
			"absent then judged",
			"native then judged",
			"judged then judged",
			"judged then native",
			"absent then native",
			"native then native"
		] satisfies ReadonlyArray<Reached<MigrationFeature>>,
		check: (_, k: CaseOf<MigrationFeature>) => (c) =>
			Effect.sync(() => {
				const after = versionOf(c.after)
				const drafted = draftChain(
					[
						{ desc: versionOf(c.before), options: asDrafted, declared: noDeclarations },
						{ desc: after, options: asDrafted, declared: noDeclarations }
					],
					fromEmpty
				)
				const second = defined(drafted[1], "the second migration")
				const law = lawOf(compile(after, asDrafted).laws.theory.laws, "selected")
				const checked = Arr.filter(checkedLaws(second), (id) => id === law.id).length
				assert.equal(
					checked,
					c.before === "absent" && c.after === "judged" ? 1 : 0,
					`the selected containment's checks, ${c.before} then ${c.after}`
				)
				k.note(`${c.before} then ${c.after}`)
			}),
		oracle: {
			kind: "specification",
			name: "the plan's own steps: a containment's check exactly where it is added judged"
		},
		box: "the selected containment absent, native or judged, then native or judged, each drafted from the previous version's snapshot",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\tif (all.some((r) => r.mutable) && membership.kind === "outside") {\n',
				replacement: '\t\tif (false && membership.kind === "outside") {\n',
				why: "A containment over mutable relations of two units is judged, its borrows unread: the native version is judged, so a containment added native is checked over every row as one added judged is; absent then native fails."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\treturn check.meaning === "stated"',
				replacement: "\t\t\treturn false",
				why: "A containment its natives held is checked again over every row when the rule judge discharges it, as a new law is; native then judged fails."
			}
		]
	})
