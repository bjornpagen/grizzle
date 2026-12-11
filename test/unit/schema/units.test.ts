/**
 * unit(name, heading, borrows), unit.sealed(...) and series(R) at the schema door (schema/own.ts ownUnits): a unit holds exactly
 * the stored relations whose primary key leads with its heading's fields, by name and type, in any order, each relation under
 * one unit at most, stated at or below its members' level; every relation under a sealed unit is closed, it is stated
 * one way, sealed or not, and it states its seal law;
 * a series owns over an immutable relation keyed by one field of a type grizzle draws, natural or a domain over an
 * integer (ir/desc.ts isDrawnType, drawn's rule), and states its predecessor law. The box is every case of five
 * groups: R keyed leading with the unit's two fields, in its heading's order or the other, with a field of its name and
 * another type, or with a field of another name, a unit no relation sits under refused at its declaration; two units nested, over one heading, of one name over two headings, or apart; a unit stated at
 * its member's level or above it, or holding no relation at any level, below a highest level that states nothing,
 * refused where the schema installs, which judges a unit over every level; a series over a relation keyed by one natural, by one domain over int4 bounded
 * as an int4 serial is, by a natural beside another field, by a bare bigint, or by a domain over a uuid, mutable or
 * not; and a sealed unit over three closed relations, with one of them mutable, over two relations keyed by its key
 * alone, or stated both sealed and not. The oracle restates the rules per case: which schemas own, R's unit and the
 * fields holding its key, the series' law, and the sealed unit's relations and seal law.
 *
 * Features: each case of the space.
 */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { firstCodebook } from "#compiler/ir/codes.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { lawsByStatement } from "#compiler/program/laws.ts"
import { installationsOf, rostersOf } from "#compiler/schema/own.ts"
import { refused, succeeded, throwsRefused } from "#test/support/assert.ts"
import { ownInput } from "#test/support/policy.ts"
import {
	builds,
	emptyUnitRefusal,
	membersOf,
	caseText,
	leads,
	levels,
	mutableSealedRefusal,
	owns,
	pairs,
	schemaOf,
	sealedOwns,
	seals,
	seriesKeys,
	seriesLaw,
	unitCaseGen,
	type UnitFeature,
	unitOfR
} from "#test/unit/schema/units.fixtures.ts"

/** A unit holds exactly the relations whose primary key leads with its heading, one unit a relation, stated at or below them, a sealed unit holds closed relations alone and states its seal law, and a series owns over an immutable relation keyed by one natural or domain over an integer, stating its predecessor law; every other case is refused. */
export const aUnitHoldsExactlyTheRelationsWhoseKeyLeadsWithItsHeadingOneUnitARelationAndASeriesStatesItsPredecessorLaw =
	property.exhaust(finite(unitCaseGen), {
		needs: {},
		situations: [
			...Arr.map(leads, (key) => caseText({ kind: "member", key })),
			...Arr.map(pairs, (pair) => caseText({ kind: "pair", pair })),
			...Arr.map(levels, (at) => caseText({ kind: "level", at })),
			...Arr.flatMap(seriesKeys, (key) =>
				Arr.map([false, true], (m) => caseText({ kind: "series", key, mutable: m }))
			),
			...Arr.map(seals, (seal) => caseText({ kind: "sealed", seal }))
		] satisfies ReadonlyArray<Reached<UnitFeature>>,
		check: (_, k: Case<UnitFeature>) => (c) =>
			Effect.sync(() => {
				k.note(caseText(c))
				if (!builds(c)) {
					const { reason } = throwsRefused(() => schemaOf(c), "Refused", caseText(c))
					assert.equal(
						reason.refusal,
						"a series' relation is keyed by one field alone, the series' numbers, of a type grizzle draws: natural or a domain over an integer",
						"series(S)'s refusal"
					)
					return
				}
				const stated = schemaOf(c)
				const owned = Result.flatMap(parseSchemaInput(stated.schema), ownInput)
				if (c.kind === "sealed") {
					const expected = sealedOwns(c.seal)
					if (expected.kind === "refused") {
						const { reason } = refused(owned, expected.tag, caseText(c))
						if (reason._tag === "Refused") {
							assert.equal(
								reason.refusal,
								mutableSealedRefusal,
								"a mutable relation's refusal under a sealed unit"
							)
						}
						return
					}
					const u = succeeded(owned, caseText(c)).units.get("U")
					assert.deepEqual(
						u === undefined
							? undefined
							: { sealed: u.sealed, members: Arr.map(u.members, (m) => m.relation) },
						{ sealed: true, members: Arr.fromIterable(expected.members) },
						"the sealed unit and its relations"
					)
					if (stated.sealed !== undefined) {
						assert.deepEqual(
							Arr.map(
								lawsByStatement(stated.schema)(stated.sealed),
								({ law: { entry: _, ...law } }) => law
							),
							[{ kind: "sealed", unit: "U" }],
							"the sealed unit's seal law"
						)
					}
					return
				}
				/** The schema installed: whether a unit holds a relation is judged over every level of the installation
				 * (physical/install/compile.ts admittedSettings), never where a level is owned alone. */
				const installed = Result.flatMap(owned, (o) =>
					Result.map(
						compileInstallation(
							o,
							completeInstallOptions(
								o,
								installationsOf(o),
								[],
								[],
								firstCodebook(rostersOf(o)),
								"pinned"
							)
						),
						() => o
					)
				)
				if (!owns(c)) {
					const { reason } = refused(installed, "MalformedDescription", caseText(c))
					if (c.kind === "member") {
						assert.deepEqual(
							reason.what,
							{ kind: "prose", sentence: emptyUnitRefusal },
							"a unit no relation sits under is refused at its declaration"
						)
					}
					return
				}
				const schema = succeeded(installed, caseText(c))
				const expected = unitOfR(c)
				const member = schema.unitOf.get("R")
				assert.deepEqual<
					{ readonly unit: string; readonly fields: ReadonlyArray<string> } | undefined
				>(
					member === undefined
						? undefined
						: { unit: member.unit, fields: Arr.fromIterable(member.fields) },
					expected === undefined
						? undefined
						: { unit: expected.unit, fields: Arr.fromIterable(expected.fields) },
					"R's unit"
				)
				assertThat(
					Arr.flatMap(Arr.fromIterable(schema.units.values()), (u) =>
						Arr.map(u.members, (m) => m.relation)
					),
					setOf([...membersOf(c)]),
					"the units' members, in any order: the units are in statement identity order, a digest's"
				)
				if (stated.series !== undefined) {
					const laws = lawsByStatement(stated.schema)(stated.series)
					assert.deepEqual(
						Arr.map(laws, ({ law: { entry: _, ...law } }) => law),
						[seriesLaw],
						"the series' law"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "docs/schema.md \"Units\" restated per case: membership by a key leading with the heading's fields, by name and type in any order, no empty unit, no nesting, one name one heading, a unit at or below its members, a sealed unit over closed relations stated one way and stating its seal, a series over an immutable relation keyed by one natural or domain over an integer, stating each number's predecessor"
		},
		box: "R keyed leading with a unit's two fields in either order, with a field of its name at another type, or by another name; two units nested, over one heading, of one name, or apart; a unit at its member's level or above, or empty below a highest level of no statements; a series keyed by one natural, by an int4 domain, wide, by a bigint or by a uuid domain, mutable or not; a sealed unit founded, with a mutable member, over two relations keyed by its key alone, or stated both ways",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/ir/desc.ts",
				original:
					"return leading.has(f.field) && type !== undefined && sameFieldType(type, f.type)",
				replacement: "return leading.has(f.field) && type !== undefined",
				why: "A key leads with a heading by its fields' names alone (ir/desc.ts leadsWithHeading), so a field of the name at another type joins the unit."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "if (nests(a.st.heading, b.st.heading)) {",
				replacement: "if (nests(a.st.heading, b.st.heading) && a === b) {",
				why: "Two units one of whose headings leads with the other's admitted (schema/own.ts ownUnits), so a relation sits under both."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "if (a.st.name === b.st.name) {",
				replacement: "if (a.st.name === b.st.name && a === b) {",
				why: "One unit name over two headings admitted (schema/own.ts ownUnits)."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\tconst leading = new Set(key.slice(0, heading.length))\n",
				replacement:
					"\tconst leading = new Set(key.slice(0, heading.length).filter((k, at) => k === heading[at]?.field))\n",
				why: "A key leads with a heading only in the heading's order: R keyed (n, k) sits under no unit of { k, n }, which then holds no relation and is refused, where its lock is the unit's whatever order the key holds them in (qti-pie PullUnit, whose members keyed (store, source) fell outside unit { source, store })."
			},
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original: "\tconst empty = [...owned.units.values()].find((u) => u.members.length === 0)\n",
				replacement:
					"\tconst empty = [...owned.units.values()].find((u) => u.members.length < 0)\n",
				why: "A unit no relation sits under admitted, silently: a member keyed by another name or type leaves it empty, and the writes it was declared for are refused far from the cause."
			},
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original: "\tconst empty = [...owned.units.values()].find((u) => u.members.length === 0)\n",
				replacement:
					"\tconst empty = [...owned.units.values()].find((u) => u.members.length === 0 && u.level === owned.levels.length - 1)\n",
				why: "Emptiness judged at the highest level alone: a unit below it, holding no relation at any level of the installation, admitted, the rule before a unit could be stated at a base shared by levels above it."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "if (!levelWithin(places, level, r.level)) {",
				replacement: "if (r.level < 0) {",
				why: "A unit stated above a level whose relation leads with its heading admitted (schema/own.ts ownUnits), whose writes a process over that level compiles without the unit."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: 'if (st.kind === "series" && isMutableRelation(relations, st.relation)) {',
				replacement: 'if (st.kind === "series" && !isMutableRelation(relations, st.relation)) {',
				why: "A series over a mutable relation admitted (schema/own.ts ownUnits)."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: 'from: { kind: "pred", field: s.field },',
				replacement: 'from: { kind: "field", field: s.field },',
				why: "The series' law states each number in the series rather than its predecessor (ir/desc.ts seriesPair), so a gap passes."
			},
			{
				file: "packages/engine/src/schema/statements.ts",
				original: "if (rest.length > 0 || !isDrawnType(fieldOf(rel, field, label))) {",
				replacement: "if (rest.length > 0 || !isNaturalDesc(fieldOf(rel, field, label))) {",
				why: "A series keyed by natural alone (schema/statements.ts admitSeries), so a domain over an integer, an int4 test number, is refused where drawn(c) takes it."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: 'desc.kind === "domain" && !isInstantDesc(desc) && countsFromZero(desc)',
				replacement: 'desc.kind === "domain" && !isInstantDesc(desc)',
				why: "A drawn type any domain but instant (ir/desc.ts isDrawnType), so a series keyed by a domain over a uuid is admitted."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original:
					"Object.freeze(st.sealed ? { ...parts, sealed: true, entry } : { ...parts, sealed: false })",
				replacement:
					"Object.freeze(false ? { ...parts, sealed: true, entry } : { ...parts, sealed: false })",
				why: "Ownership owns every unit unsealed, whatever its statement states (schema/own.ts ownUnits), so a sealed unit installs no seal and states no seal law; the founded case fails."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original:
					'if (st.kind === "mutable" && under !== undefined && units.get(under.unit)?.sealed === true) {',
				replacement:
					'if (st.kind === "mutable" && under !== undefined && units.get(under.unit)?.sealed === undefined) {',
				why: "A relation mutable under a sealed unit admitted (schema/own.ts ownUnits), so a later transaction changes a founded row in place."
			}
		]
	})
