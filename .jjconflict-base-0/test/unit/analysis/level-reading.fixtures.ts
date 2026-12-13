/** What level-reading.test.ts reads: the levels of a storage case, a chain of them, and each one's two readings. */

import { defined } from "@bjornpagen/testing/assert"
import { boolean, type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { type CheckedSchema, checkedReality } from "#compiler/analysis/schema.ts"
import type { QueryDesc } from "#compiler/ir/desc.ts"
import { queryInput } from "#compiler/program/input.ts"
import { query, v } from "#compiler/public/query.ts"
import { derived, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { everyDerivedServed } from "#test/support/compile.ts"
import { owning } from "#test/support/policy.ts"
import {
	type StorageCase,
	storageCase,
	storageSchemaOf
} from "#test/support/unit/derived/storage.fixtures.ts"

/**
 * A case: a storage case (test/support/unit/derived/storage.fixtures.ts), its base and above it the derived relation of its
 * shape, one level, and `above` levels over that one, one over another, the highest the installation: each level a
 * prefix of the installation's chain, as metis's logins' levels are of its schema's, all sharing the base. The first
 * level above declares, where `imported`, a derived relation whose definition imports a closed query no derived relation
 * may have, one of no field (`unadmittedOf`); every level above it declares nothing of its own. Every reading serves,
 * where `served`, that query as a served program's closed import.
 */
export interface LevelCase {
	readonly storage: StorageCase
	readonly above: number
	readonly imported: boolean
	readonly served: boolean
}

export const levelCaseGen: Gen<LevelCase> = (s) => ({
	storage: s.draw(storageCase),
	above: s.draw(int(1, 3)),
	imported: s.draw(boolean),
	served: s.draw(boolean)
})

/**
 * Over the storage case's top level `top`: the query of no field over its documents, a closed import a definition or a
 * served program may read but no derived relation may have for its definition (analyze.ts definitionShape: a derived
 * definition has at least one field), so admission makes no canonical relation of it; and `Unadmitted`, the places of
 * every document where no document is, whose definition imports it.
 */
const unadmittedOf = (top: ReturnType<typeof storageSchemaOf>["top"]) => {
	const { Doc } = top.relations
	const none = query(top).rule((r) => {
		const { doc } = v(Doc, "n")
		return r.match(Doc, { doc }).find({})
	})
	const unadmitted = derived(
		"Unadmitted",
		query(top).rule((r) => {
			const { doc, at } = v(Doc, "d")
			return r.match(Doc, { doc, at }).where(r.not(none, {})).find({ doc, at })
		})
	)
	const input = queryInput(none)
	if (!input.ok) {
		throw input.error
	}
	return { unadmitted, none: input.value.desc }
}

/** A case's levels, the storage case's top first, then each level above it, the installation last, and what it serves. */
const levelsOf = (c: LevelCase) => {
	const { top } = storageSchemaOf(c.storage)
	const { unadmitted, none } = unadmittedOf(top)
	const first = schema.extend([top], "LevelAbove1", c.imported ? [unadmitted] : [], [])
	const second = schema.extend([first], "LevelAbove2", [], [])
	const third = schema.extend([second], "LevelAbove3", [], [])
	const chain = [top, first, second, third] as const
	const levels = chain.slice(0, c.above + 1)
	const served: ReadonlySet<QueryDesc> = new Set(c.served ? [none] : [])
	return { levels, installation: defined(levels[levels.length - 1], "the installation"), served }
}

/** A level's checked schema read both ways: analyzed alone, and within its installation's checked schema. */
interface LevelReadings {
	readonly analyzed: CheckedSchema
	readonly within: CheckedSchema
}

/** The installation's checked schema, and each level's two readings (`LevelReadings`), in the case's order. */
export const readingsOf = (
	c: LevelCase
): { readonly installation: CheckedSchema; readonly levels: ReadonlyArray<LevelReadings> } => {
	const { levels, installation, served } = levelsOf(c)
	const owned = owning(installation)
	const installed = succeeded(
		checkedReality(owned, { kind: "analyzed", reach: everyDerivedServed(owned, served) }),
		"the installation's checked schema"
	)
	return {
		installation: installed,
		levels: Arr.map(levels, (level) => {
			const levelOwned = owning(level)
			return {
				analyzed: succeeded(
					checkedReality(levelOwned, {
						kind: "analyzed",
						reach: everyDerivedServed(owned, served)
					}),
					"the level analyzed alone"
				),
				within: succeeded(
					checkedReality(levelOwned, { kind: "within", installation: installed, imports: served }),
					"the level read within its installation"
				)
			}
		})
	}
}

/**
 * What a reading holds of its relations, each by what identifies it, in the reading's order: its ordinary, closed and
 * stored relations by name, each canonical relation by its digest, subject, placement and holding, each holding by its
 * relation's name and kind, and each stored derived relation's analysis by its name.
 */
export const readingOf = (c: CheckedSchema) => ({
	relations: [...c.relations.keys()],
	closed: [...c.closed.keys()],
	stored: Arr.map(c.stored, (r) => r.name),
	canonical: Arr.map(
		[...c.canonical.values()],
		(r) => `${r.digest} ${r.subject.name} at ${r.subject.level} ${r.holding.kind}`
	),
	holdings: Arr.map([...c.holdings()], ([name, h]) => `${name} ${h.kind}`),
	derived: Arr.map(c.derived, (a) => a.name)
})
