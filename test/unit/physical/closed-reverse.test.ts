/**
 * A foreign key into a closed relation plans an index on its source exactly where no index of the source leads with
 * one of its referencing columns (laws/model/plan.ts ReverseProbe, ir/law.ts LawIndexKeys `led`). No write deletes or
 * re-keys a closed row, so only a migration's statement under a lifted guard meets PostgreSQL's RI probe of the
 * source, once per deleted row, which any index a referencing column leads serves by an index scan; an index beside a
 * key that one leads served no write while it stood as a second index a key read could be planned by where no advice
 * pins its plan (planAdvice absent, PlanetScale's; qti-pie's row 73, TIMEBACK-PERF). A plain containment into a closed
 * target is held by its statement probes, no foreign key; a selected source's is a foreign key from its law columns,
 * as qti-pie's attribute and document_id references into closed targets are.
 *
 * The box is closed-reverse.fixtures.ts: Child's heading in each order of its three fields, its live rows contained in
 * Parent at (k, n), with or without a key of its live rows over (k, place), which the law column of k leads; Parent
 * closed or open inside the unit of its k. An open Parent, whose delete the rule judge's probes read Child at, keeps an
 * index there.
 *
 * Oracle: the specification, over the installation's own planned natives and indexes.
 *
 * Features: a closed parent with a key a referencing column leads, or none; an open parent.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	type SharedHeading,
	sharedHeadings,
	sharedInstallationOf,
	createdOf,
	fewestMeeting,
	installationOf,
	keyServes,
	referencesOf,
	type ReverseCase,
	type ReverseFeature,
	reverseGen
} from "#test/unit/physical/closed-reverse.fixtures.ts"

export const aContainmentIntoAClosedRelationPlansAnIndexOnItsSourceOnlyWhereNoIndexOneOfItsColumnsLeadsIs =
	property.exhaust(finite(reverseGen), {
		needs: {},
		situations: [
			"a closed parent, a key a referencing column leads",
			"a closed parent, no key a referencing column leads",
			"an open parent"
		],
		check: (_, k: Case<ReverseFeature>) => (c: ReverseCase) =>
			Effect.sync(() => {
				const installation = installationOf(c)
				const created = createdOf(installation, "Child")
				const label = `Child(${Arr.join(c.heading, ", ")}), ${c.led ? "its live rows keyed over (k, place)" : "no key of its live rows"}, Parent ${c.open ? "open" : "closed"}`
				if (c.open) {
					assert.ok(
						created.length > 0,
						`${label}: the judge's probe of Child at (k, n) reads an index`
					)
					k.note("an open parent")
				} else {
					const [references, ...more] = referencesOf(installation, "Child", ["Parent"])
					assert.ok(
						references !== undefined && more.length === 0,
						`${label}: the live rows' containment into the closed Parent is one foreign key`
					)
					const served = keyServes(installation, "Child", references)
					assert.equal(
						created.length,
						served ? 0 : 1,
						`${label}: an index on Child beside its keys exactly where none of them, led by a referencing column of (${Arr.join(references, ", ")}), holds every row the probe finds`
					)
					k.note(
						served
							? "a closed parent, a key a referencing column leads"
							: "a closed parent, no key a referencing column leads"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "an index on a containment's source into a closed relation only where no index a referencing column leads is"
		},
		box: "qti-pie's row-73 schema over a selected source, Child's heading in each order of n, place and k, keyed by its place, its live rows contained at (k, n) in Parent keyed by k, with or without a key of its live rows over (k, place), Parent closed or open inside the unit of k",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: '\t\t\t\t\tkind: n.target === "changing" ? "equality" : "led",\n',
				replacement: '\t\t\t\t\tkind: "equality",\n',
				why: "A reverse probe into a closed target is served only by an index its referencing columns lead together: Child holds an index over its live rows' (k, n) beside their key over (k, place), which no write reads and a one-k read may be skip-scanned through (qti-pie row 73)."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\tplanLed(relationPlan.filter(led))\n",
				replacement: "",
				why: "A reverse probe into a closed target is planned no index: Child, keyed by its place alone, holds none a referencing column leads, so a migration's delete of Parent rows reads the whole of Child once per row."
			}
		]
	})

/** Each heading of Shared, drawn. */
const sharedGen: Gen<SharedHeading> = (source) => source.draw(element(sharedHeadings))

/**
 * Two foreign keys into closed targets, from a source's live rows over (k, m) and (k, n), no key of their source led by
 * a referencing column of either, take the fewest indexes that meet both: one where they share a referencing column,
 * as where the guard of each falls on m and n and both hold k itself, else two (ir/chains.ts fewestLeads,
 * physical/indexes/engine.ts planLed).
 */
export const twoReferencesIntoClosedTargetsTakeTheFewestIndexesMeetingBoth = property.exhaust(
	finite(sharedGen),
	{
		needs: {},
		situations: ["sharing a column", "sharing none"],
		check: (_, k: Case<"sharing a column" | "sharing none">) => (heading: SharedHeading) =>
			Effect.sync(() => {
				const installation = sharedInstallationOf(heading)
				const references = referencesOf(installation, "Shared", ["Left", "Right"])
				const created = createdOf(installation, "Shared")
				const label = `Shared(place, ${Arr.join(heading, ", ")}): references ${Arr.join(
					Arr.map(references, (r) => `(${Arr.join(r, ", ")})`),
					", "
				)}, created ${Arr.join(
					Arr.map(created, (keys) => `(${Arr.join(keys, ", ")})`),
					", "
				)}`
				assert.equal(references.length, 2, `${label}: two foreign keys`)
				assert.equal(
					created.length,
					fewestMeeting(references),
					`${label}: the fewest indexes meeting both`
				)
				assert.ok(
					Arr.every(references, (r) =>
						Arr.some(created, (keys) => keys[0] !== undefined && Arr.contains(r, keys[0]))
					),
					`${label}: each led by one of its referencing columns`
				)
				k.note(fewestMeeting(references) === 1 ? "sharing a column" : "sharing none")
			}),
		oracle: {
			kind: "specification",
			name: "the fewest indexes, each led by a referencing column, that meet every foreign key into a closed target no key serves"
		},
		box: "Shared keyed by its place, its live rows contained in closed Left at (k, m) and closed Right at (k, n), k first, between or last among k, m and n",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original:
					"\t\t\t\tfor (const lead of fewestLeads(keyIdentity)(chained.map((c) => c.blocks[0]))) {\n",
				replacement:
					"\t\t\t\tfor (const lead of chained.flatMap((c) => c.blocks[0].slice(-1))) {\n",
				why: "Each led probe no index serves takes an index led by its own last key: Shared holds two where one led by k meets both references."
			}
		]
	}
)
