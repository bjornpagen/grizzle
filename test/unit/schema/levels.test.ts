/**
 * What a level may state about the levels below it, against the rule restated as the oracle: a process over a lower
 * level holds none of the code above it, so a level reaches a lower ordinary relation only as one side of a containment
 * whose other side is its own, the lower side's terms fields with no range, every fact or a selection, into a side holding
 * a key the target relation declares (a foreign key PostgreSQL judges, its selected terms generated columns it computes;
 * test/unit/laws/lowered-rules draws the superkeys and constants), or as a row check over it, the level's own CHECK on
 * the lower table, and never by a key, `mutable`, `race` or a family.
 *
 * The box is every statement of a drawn space stated at the upper level `Up` over `Lo`: a key, a check, `mutable`,
 * `race` and a counted family over a lower and an upper relation; and every containment from one of four sources (an upper field
 * or a lower candidate key, every fact or a selection) into one of eight targets (the primary key of an upper relation no write changes, or the lower
 * primary key, candidate key or a field no key holds, every fact or a selection that fixes no field). Each is owned,
 * and refused with LevelRefused, naming the lower relation it reaches and both levels, exactly where the oracle refuses
 * it: a containment between two lower relations, or into a lower field no key holds; every other statement owns, a
 * selected lower side among them, its law columns generated columns PostgreSQL computes on the lower table.
 * An admitted statement's levels each install in the PostgreSQL schema their own declared name converts to.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { checkedReality, unservedReading } from "#compiler/analysis/schema.ts"
import { buildTheory } from "#compiler/analysis/theory/theory.ts"
import { conversionOf, identifierOf } from "#compiler/core/identity.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { keyedSchema } from "#test/support/kernel/naming.ts"
import {
	installedAlone,
	judgedLevels,
	ownedLo,
	ownedUp,
	statementTexts,
	levelRefusedAt,
	shapeGen,
	shapeText,
	type Situation,
	statementOf
} from "#test/unit/schema/levels.fixtures.ts"

/** A level's laws over the levels below it reach a lower relation only by a containment of fields, selected or not, into a key or a row check, every other reach LevelRefused. */
export const aLevelsLawsOverTheLevelsBelowItReachALowerRelationOnlyByAContainmentOfFieldsSelectedOrNotIntoAKeyOrARowCheckEveryOtherReachLevelRefused =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: [
			"admitted",
			"refused",
			"a lower source admitted",
			"a lower target admitted",
			"a lower check admitted",
			"a selected lower source admitted",
			"a lower source into a selected target admitted",
			"a lower target selected beyond constants admitted"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (shape) =>
			Effect.sync(() => {
				const owned = ownedUp(statementOf(shape))
				const expected = levelRefusedAt(shape)
				if (expected === undefined) {
					assert.equal(owned.ok, true, `${shapeText(shape)} owns`)
					if (owned.ok) {
						assert.deepEqual<ReadonlyArray<string>>(
							Arr.map(owned.value.levels, (l) => identifierOf(keyedSchema(testKey, l.level))),
							[`${testKey}_${conversionOf("Lo")}`, `${testKey}_${conversionOf("Up")}`],
							"each level installs in the schema its key and its own name convert to"
						)
					}
					c.note("admitted")
					if (shape.kind === "contained" && shape.source.place === "lower") {
						c.note("a lower source admitted")
						if (shape.source.selected) {
							c.note("a selected lower source admitted")
						}
						if (shape.target.selected) {
							c.note("a lower source into a selected target admitted")
						}
					}
					if (shape.kind === "contained" && shape.target.place === "lower") {
						c.note("a lower target admitted")
						if (shape.target.selected) {
							c.note("a lower target selected beyond constants admitted")
						}
					}
					if (shape.kind === "check" && shape.place === "lower") {
						c.note("a lower check admitted")
					}
					return
				}
				assert.equal(owned.ok, false, `${shapeText(shape)} is refused`)
				if (owned.ok) {
					return
				}
				const reason = owned.error.reason
				assert.equal(reason._tag, "LevelRefused", shapeText(shape))
				if (reason._tag === "LevelRefused") {
					assert.equal(reason.relation, expected)
					assert.equal(reason.level, "Up")
					assert.equal(reason.below, "Lo")
				}
				c.note("refused")
			}),
		oracle: {
			kind: "second-implementation",
			name: "the rule of what a level may state below it, restated per shape"
		},
		box: "a key, a check, mutable and a counted family over each level; every containment of four sources into eight targets",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original: "\t\t\tfor (const relation of relations) {",
				replacement: "\t\t\tfor (const relation of relations.slice(1)) {",
				why: "A statement reaching one lower relation admitted (schema/own.ts checkLevels reads past its first relation)."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: '\t\t\tcase "check":\n\t\t\t\treturn',
				replacement: '\t\t\tcase "check":\n\t\t\t\treturn decides([d.relation])\n',
				why: "A row check over a lower relation refused as LevelRefused."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "if (source !== undefined && changes(d.right.relation)) {",
				replacement: "if (changes(d.right.relation)) {",
				why: "A containment from an upper source into a lower target in a unit refused as changing, where the upper writer, compiled over the law, borrows what its check reads."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "if (source !== undefined && changes(d.right.relation)) {",
				replacement: "if (source === undefined && changes(d.right.relation)) {",
				why: "A lower source contained in a target a unit's delete removes admitted, its inserting write below borrowing nothing the law's check reads, and an upper source into one refused."
			},
			{
				file: "packages/engine/src/schema/own.ts",
				original: "if (source !== undefined && !fieldSide(d.left, source)) {",
				replacement:
					"if (source !== undefined && (d.left.selection.conjuncts.length > 0 || !fieldSide(d.left, source))) {",
				why: "A selected lower source refused as LevelRefused, as it was before a level could select a lower side."
			}
		]
	})

/**
 * A level's own schema, owned alone, states a prefix of the statements of every schema over it, each at the index it
 * has there (schema/own.ts Owned `statements`: level by level, by identity within one), so a law's source and its
 * statements, indices into them, are the same in the level as above it, and the theory of the level is the theory of
 * the schema over it up to the level's last statement. The box: Up over Lo stating each admitted statement of the
 * shapes' space; Lo owned alone is the oracle.
 */
/** A result's value, its error thrown. */
const unwrapped = <A>(
	r: { readonly ok: true; readonly value: A } | { readonly ok: false; readonly error: unknown }
): A => {
	if (!r.ok) {
		throw new Error(`refused: ${String(r.error)}`)
	}
	return r.value
}

export const aLevelsOwnStatementsAreAPrefixOfTheStatementsOfEverySchemaOverIt = property.exhaust(
	finite(shapeGen),
	{
		needs: {},
		situations: ["admitted", "refused"] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (shape) =>
			Effect.sync(() => {
				const up = ownedUp(statementOf(shape))
				if (!up.ok) {
					c.note("refused")
					return
				}
				c.note("admitted")
				const lo = ownedLo()
				assert.equal(lo.ok, true, "Lo owns alone")
				if (!lo.ok) {
					return
				}
				const below = statementTexts(lo.value)
				assert.deepEqual<ReadonlyArray<string>>(
					statementTexts(up.value).slice(0, below.length),
					below,
					`${shapeText(shape)}: Up states Lo's statements first, each at its index in Lo`
				)
				assert.deepEqual<ReadonlyArray<number>>(
					Arr.map(up.value.statements.slice(0, below.length), (s) => s.level),
					Arr.map(lo.value.statements, (s) => s.level),
					`${shapeText(shape)}: each of Lo's statements at Lo's level`
				)
				/** Each law of an owned schema's theory with its source; none where the theory refuses it (Up's drawn count is
				 * named only by a counted family's statement). */
				const sources = (owned: typeof lo.value): ReadonlyArray<string> | undefined => {
					const theory = buildTheory(unwrapped(checkedReality(owned, unservedReading)))
					return theory.ok
						? Arr.map(
								theory.value.laws,
								(law) => `${law.id} ${law.source.kind} ${law.source.statement}`
							)
						: undefined
				}
				const loLaws = defined(sources(lo.value), "Lo's theory")
				const upLaws = sources(up.value)
				if (upLaws !== undefined) {
					assert.deepEqual<ReadonlyArray<string>>(
						Arr.filter(upLaws, (law) => loLaws.includes(law)),
						loLaws,
						`${shapeText(shape)}: each of Lo's laws sourced in Up at its index in Lo, in Lo's order`
					)
				}
			}),
		oracle: {
			kind: "second-implementation",
			name: "Lo owned alone: its statements, in its order"
		},
		box: "a key, a check, mutable and a counted family over each level; every containment of four sources into eight targets",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/own.ts",
				original:
					"\t\tconst ordered = checked.toSorted(\n\t\t\t(a, b) => a.stated.level - b.stated.level || compareStrings(a.identity, b.identity)\n",
				replacement:
					"\t\tconst ordered = checked.toSorted(\n\t\t\t(a, b) => compareStrings(a.identity, b.identity)\n",
				why: "Statements in identity order across levels: an upper statement whose identity sorts first moves every index of Lo's."
			},
			{
				file: "packages/engine/src/analysis/theory/theory.ts",
				original:
					"\t\t\t.toSorted((a, b) => a.level - b.level || compareStrings(a.name, b.name))\n",
				replacement: "\t\t\t.toSorted((a, b) => compareStrings(a.name, b.name))\n",
				why: "Primary keys in name order across levels: Up's C sorts between Lo's A and L, so L's primary key law is sourced at another index in Up than in Lo."
			}
		]
	}
)

/** Every law's check, at every level, is served by an index its level's installation plans: Lo installed alone and Up
 * over it each compile their judge and their laws' checks with no missed index, an upper law's over a lower relation
 * among them. */
export const everyLawsCheckAtEveryLevelIsServedByAnIndexItsLevelsInstallationPlans =
	property.exhaust(finite(shapeGen), {
		needs: {},
		situations: ["admitted", "refused"] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<"admitted" | "refused">) => (shape) =>
			Effect.sync(() => {
				const { lo, mid, up } = judgedLevels(shape)
				if (!up.ok) {
					c.note("refused")
					return
				}
				c.note("admitted")
				lawChecks(unwrapped(installedAlone(unwrapped(lo))))
				lawChecks(unwrapped(installedAlone(unwrapped(mid))))
				lawChecks(unwrapped(installedAlone(up.value)))
			}),
		oracle: {
			kind: "specification",
			name: "a missed index is an internal compiler error (physical/indexes/coverage.ts resolverOf), restated"
		},
		box: "a key, a check, mutable and a counted family over each level; every containment of four sources into eight targets",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/install/compile.ts",
				original: "\t\t\t...extensionRequests,\n\t\t\t...routineAsks,\n",
				replacement: "\t\t\t...extensionRequests,\n",
				why: "The judge's reads ask no index: its probe of a law's rows at a written key lands on none."
			}
		]
	})
