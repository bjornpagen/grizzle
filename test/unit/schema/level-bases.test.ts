/**
 * A level over several bases (schema/schema.ts extend, basesOf, basesDeclared): schema.extend([a, b], ...) is a level
 * over both and every level below either, its record every base's relations and its own, its statements every base's,
 * each once, then its own; its bases are an antichain over one root and declare each name once. And a role over such a
 * level holds whole every highest level it holds every relation of (schema/world.ts wholeLevels), each of two levels
 * beside one another, so a program over either runs on it.
 *
 * The box: metis's layout, Qti -> {Standards, Identity} -> Blueprint, and each way to list a level's bases: two levels
 * beside one another, in either order, or over their root built twice, one level of one name and content; a base below
 * another; one base twice; two bases over two roots; two bases
 * declaring one name apart; and a derived relation over one of the bases. Then a role over Blueprint holding Qti's,
 * Standards' and Identity's relations whole, but Blueprint's own, and each level a program is over.
 *
 * Oracle (specification): docs/schema.md "Levels", its bullet on levels over several bases.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { levelOrder } from "#compiler/ir/desc.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import {
	contained,
	derived,
	on,
	relation,
	role,
	schema,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { isLevelOver, levelOf } from "#compiler/schema/level.ts"
import { schemaBuilder, schemaDescOf } from "#compiler/schema/schema.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"
import { throwsRefused } from "#test/support/assert.ts"
import {
	type Listing,
	listingGen,
	listings,
	programLevelGen,
	programLevels
} from "#test/unit/schema/level-bases.fixtures.ts"

const Item = relation("Item", { item: int4 }, ["item"])
const Seen = relation("Seen", { learner: int4, item: int4 }, ["learner", "item"])
const Mark = relation("Mark", { learner: int4, item: int4 }, ["learner", "item"])
const Badge = relation("Badge", { learner: int4 }, ["learner"])
const Plan = relation("Plan", { learner: int4 }, ["learner"])
const OtherBadge = relation("Badge", { learner: int4, kind: int4 }, ["learner"])

const Qti = schema("Qti", [Item, Seen], [])
const Standards = schema.extend(
	[Qti],
	"Standards",
	[Mark],
	[contained(on(Seen, "item"), on(Item, "item"))]
)
const Identity = schema.extend(
	[Qti],
	"Identity",
	[Badge],
	[contained(on(Seen, "item"), on(Item, "item"))]
)
const Blueprint = schema.extend(
	[Standards, Identity],
	"Blueprint",
	[Plan],
	[contained(on(Mark, "learner"), on(Badge, "learner"))]
)

/** The level a listing builds, through the run time's builder, whose refusals are the subject. */
const build = (listing: Listing): AnySchema => {
	switch (listing) {
		case "two beside one another":
			return schemaBuilder.extend([Standards, Identity], "Top", [], [], [])
		case "two beside one another, the other order":
			return schemaBuilder.extend([Identity, Standards], "Top", [], [], [])
		case "two beside one another, their root built twice": {
			const again = schema("Qti", [Item, Seen], [])
			const identity = schemaBuilder.extend(
				[again],
				"Identity",
				[Badge],
				[contained(on(Seen, "item"), on(Item, "item"))],
				[]
			)
			return schemaBuilder.extend([Standards, identity], "Top", [], [], [])
		}
		case "a base below another":
			return schemaBuilder.extend([Standards, Qti], "Top", [], [], [])
		case "one base twice":
			return schemaBuilder.extend([Standards, Standards], "Top", [], [], [])
		case "two roots":
			return schemaBuilder.extend([Standards, schema("Apart", [Plan], [])], "Top", [], [], [])
		case "one name apart":
			return schemaBuilder.extend(
				[Identity, schemaBuilder.extend([Qti], "Other", [OtherBadge], [], [])],
				"Top",
				[],
				[],
				[]
			)
		case "a derived relation over a base": {
			const Marked = derived(
				"Marked",
				query(Standards).rule((r) => {
					const { learner, item } = v(Mark, "m")
					return r.match(Mark, { learner, item }).find({ learner })
				})
			)
			return schemaBuilder.extend([Identity, Standards], "Top", [Marked], [], [])
		}
	}
}

const antichain =
	"schema.extend's bases are an antichain over one root: each level once, none a level of another, every one over the installation's one root schema"

/** A level's bases are an antichain over one root and declare each name once; a level over two beside one another holds both, each level once. */
export const aLevelOverSeveralBasesHoldsEachOnceAndItsBasesAreAnAntichainOverOneRootDeclaringEachNameOnce =
	property.exhaust(finite(listingGen), {
		needs: {},
		situations: listings,
		check: (_, c: Case<Listing>) => (listing: Listing) =>
			Effect.sync(() => {
				c.note(listing)
				switch (listing) {
					case "a base below another":
					case "one base twice": {
						const e = throwsRefused(() => build(listing), "Refused", listing)
						assert.equal(e.reason.refusal, antichain, listing)
						return
					}
					case "two roots": {
						const e = throwsRefused(() => build(listing), "CrossInstallation", listing)
						assert.deepEqual(
							[e.reason.installation, e.reason.read],
							["Qti", { kind: "installation", installation: "Apart", by: "base" }],
							`${listing}: a level over two installations, naming both`
						)
						return
					}
					case "one name apart": {
						throwsRefused(() => build(listing), "DuplicateIdentity", listing)
						return
					}
					case "two beside one another":
					case "two beside one another, the other order":
					case "two beside one another, their root built twice":
					case "a derived relation over a base": {
						const top = build(listing)
						const desc = schemaDescOf(top)
						assert.ok(desc !== undefined, listing)
						assert.deepEqual(
							Arr.map(levelOrder(desc), (l) => l.name),
							["Qti", "Identity", "Standards", "Top"],
							`${listing}: each level once, in Kahn's order, ties by name, whatever order the bases are listed in`
						)
						assertThat(
							Rec.keys(top.relations),
							setOf(
								listing === "a derived relation over a base"
									? ["Badge", "Item", "Mark", "Marked", "Seen"]
									: ["Badge", "Item", "Mark", "Seen"]
							),
							`${listing}: every base's relations, each once`
						)
						assert.equal(top.statements.length, 2, `${listing}: each base's statements, each once`)
					}
				}
			}),
		oracle: { kind: "specification", name: "docs/schema.md Levels, levels over several bases" },
		box: "each way to list a level's bases over metis's layout",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\tif (!basesApart(entries.map((e) => e.desc))) {\n",
				replacement: "\tif (!basesApart(entries.slice(0, 1).map((e) => e.desc))) {\n",
				why: "A base below another and one base twice admitted."
			},
			{
				file: "packages/engine/src/schema/schema.ts",
				original: "\t\t\tif (prior.d !== d && !sameContent(prior.d, d)) {\n",
				replacement: "\t\t\tif (prior.d !== d && sameContent(prior.d, d)) {\n",
				why: "Two bases declaring one name apart admitted, the first base's relation read under it by the other's statements."
			},
			{
				file: "packages/engine/src/ir/desc.ts",
				original: "\t\tconst same = ofName.find((o) => sameContent(o, level))\n",
				replacement: "\t\tconst same = ofName.find((o) => o === level)\n",
				why: "A level two bases reach, built once for each, read as two levels of one name, refused as an identifier collision where it is one level."
			}
		]
	})

/** A role over a level over several bases holds whole each highest level it holds every relation of, so a program over either of two levels beside one another runs on it. */
export const aRoleHoldsWholeEachHighestLevelItHoldsEveryRelationOfSoAProgramOverEitherOfTwoLevelsBesideOneAnotherRunsOnIt =
	property.exhaust(finite(programLevelGen), {
		needs: {},
		situations: programLevels,
		check: (_, c: Case<(typeof programLevels)[number]>) => (at) =>
			Effect.sync(() => {
				c.note(at)
				const held = role(
					Blueprint,
					"held",
					{ ...wholeEntriesOf(Standards), ...wholeEntriesOf(Identity) },
					{ writes: {}, contexts: [], scope: {} }
				)
				const level = { Qti, Standards, Identity, Blueprint }[at]
				const lower = levelOf(level)
				const higher = levelOf(held)
				assert.ok(lower !== undefined && higher !== undefined, at)
				assert.equal(
					isLevelOver(lower, higher),
					at !== "Blueprint",
					`a program over ${at} runs on a role holding every relation of Standards and Identity whole, and not Blueprint's Plan`
				)
			}),
		oracle: {
			kind: "specification",
			name: "schema/world.ts RoleLevel whole: the highest levels a role holds"
		},
		box: "a program over each level of Blueprint, on a role holding Standards' and Identity's relations whole",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/schema/world.ts",
				original: "\treturn isNonEmpty(highest) ? highest : [emptyLevel]\n",
				replacement: "\treturn isNonEmpty(highest) ? [highest[0]] : [emptyLevel]\n",
				why: "A role holds whole the first highest level it holds alone: a program over the other of two levels beside one another is refused on it."
			}
		]
	})
