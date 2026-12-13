/** What role-levels.test.ts reads: its space, and a role over the base level read over the installation and alone. */

import * as Result from "@bjornpagen/grizzle-text/base/result"
import { boolean, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect } from "effect"
import {
	type CheckedSchema,
	checkedReality,
	unservedReading,
	type RealityWorld
} from "#compiler/analysis/schema.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import { closedId, int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { closed, derived, relation, role, schema, wholeEntriesOf } from "#compiler/public/schema.ts"
import { ownRole } from "#compiler/schema/own.ts"
import { succeeded } from "#test/support/assert.ts"
import { ownInput } from "#test/support/policy.ts"

/**
 * A case: the base level K holds T; the level above it, the installation N, adds the roster R1 (`roster`), the closed
 * relation C1 over it (`closedRelation`, which a roster's handles type, so it brings R1 with it) and the derived relation
 * D1 over T (`derivedRelation`), as the case draws; the role r0 is over K, holding K whole.
 */
interface RoleLevelCase {
	readonly roster: boolean
	readonly closedRelation: boolean
	readonly derivedRelation: boolean
}

export const roleLevelCaseGen: Gen<RoleLevelCase> = (source) => ({
	roster: source.draw(boolean),
	closedRelation: source.draw(boolean),
	derivedRelation: source.draw(boolean)
})

const T = relation("T", { n: int4 }, ["n"])
const K = schema("K", [T], [])
const R1 = closed.ordered("R1", ["a", "b"])
const C1 = closed.relation("C1", { kind: closedId(R1), w: int4 }, ["kind"], [{ kind: "a", w: 1 }])
const D1 = derived(
	"D1",
	query(K).rule((r) => {
		const { n } = v(T, "t")
		return r.match(T, { n }).find({ n })
	})
)

/** The relations N adds over K, as the case draws them. */
const added = (c: RoleLevelCase) => [
	...(c.roster || c.closedRelation ? [R1] : []),
	...(c.closedRelation ? [C1] : []),
	...(c.derivedRelation ? [D1] : [])
]

/** Every name a reading of the case may answer for: K's, N's and one neither declares. */
const names = ["T", "R1", "C1", "D1", "Nope"] as const

/** What a role's reading holds: its closed relations, its entries, and its answer for each name, held or refused. */
export const roleReading = (read: CheckedSchema) => ({
	closed: Arr.fromIterable(read.closed.keys()),
	entries: Arr.map(read.entries, (e) => (e.kind === "whole" ? e.entry.name : e.name)),
	relations: Arr.map(names, (name) => {
		const answer = catchRefusal(() => read.relation(name, SourceLoc(`relation ${name}`, [])))
		return answer.ok ? `${name}: ${answer.value.kind}` : `${name}: ${answer.error.reason._tag}`
	})
})

/** The role r0 over K read over N's checked schema, the installation's, and over K's alone. */
export const readingsOf = (c: RoleLevelCase) => {
	const N = schema.extend([K], "N", added(c), [])
	const r0 = role(K, "r0", wholeEntriesOf(K), { writes: {}, contexts: [], scope: {} })
	const owned = (s: unknown): Result.Result<CheckedSchema<RealityWorld>, CompileError> =>
		Result.flatMap(Result.flatMap(parseSchemaInput(s), ownInput), (owned) =>
			checkedReality(owned, unservedReading)
		)
	const input = succeeded(parseSchemaInput(r0))
	if (input.kind !== "role") {
		return Effect.die("role(...) is a role")
	}
	const roleOwned = succeeded(ownRole(input.desc))
	return Effect.succeed({
		installation: succeeded(
			Result.flatMap(owned(N), (installation) => installation.roleOver(roleOwned))
		),
		alone: succeeded(Result.flatMap(owned(K), (level) => level.roleOver(roleOwned)))
	})
}
