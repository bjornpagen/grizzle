/** What regrant-work.test.ts reads: a schema's role worlds at k readers, each relation grown a column, and the draft's
 * counts. */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { CallCounter } from "@bjornpagen/testing/calls"
import { Array as Arr, Effect } from "effect"
import { draftMigration } from "#compiler/deploy/render/generate.ts"
import { noWorkload } from "#compiler/deploy/snapshot/build.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { draftCodebook, noPreviousRosters } from "#compiler/ir/codes.ts"
import { noSpellings } from "#compiler/ir/pattern.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { compileInstallation } from "#compiler/program/install.ts"
import { relation } from "#compiler/public/dynamic.ts"
import { int4, int8 } from "#compiler/public/fields.ts"
import { login, role, schema, unit } from "#compiler/public/schema.ts"
import { installationsOf, type OwnedLogin, ownLogin, rostersOf } from "#compiler/schema/own.ts"
import { loginDescOf } from "#compiler/schema/world.ts"
import { succeeded } from "#test/support/assert.ts"
import { Id } from "#test/support/ids.ts"
import { callCounts } from "#test/support/kernel/calls.ts"
import { owning } from "#test/support/policy.ts"

/**
 * The installation of `readers` relations, each its note alone or, `grown`, its note and a count, each read whole by a
 * reader role of its own of one login, each role's world its own view of its relation, as `grizzle generate` compiles
 * it with its login.
 */
const installationOf = (readers: number, grown: boolean): Installation => {
	const relations = Array.from({ length: readers }, (_, at) =>
		relation(
			`A${String(at + 1)}`,
			grown ? { id: Id, note: int4, count: int8 } : { id: Id, note: int4 },
			["id"]
		)
	)
	const base = schema("Worlds", relations, [unit("Entity", { id: Id })])
	const roles = Arr.map(relations, (r, at) =>
		role(base, `reader${String(at + 1)}`, { [r.name]: r })
	)
	if (!Arr.isArrayNonEmpty(roles)) {
		return assert.fail("a login of one reader role or more")
	}
	const desk: OwnedLogin = succeeded(
		ownLogin(defined(loginDescOf(login(base, "desk", roles)), "a login built by login(...)"))
	)
	const owned = owning(base)
	const codes = draftCodebook(noPreviousRosters, new Map(), rostersOf(owned), noSpellings)
	assert.ok(codes.ok, "the schema's rosters draw their codes")
	return succeeded(
		compileInstallation(
			owned,
			completeInstallOptions(owned, installationsOf(owned), [desk], [], codes.value)
		)
	)
}

/** The draft of `installation` over `previous`, nothing declared. */
const drafted = (installation: Installation, previous: DeploySnapshot) => {
	const draft = draftMigration({
		previous,
		installation,
		workload: noWorkload,
		declared: { writes: [], renames: [], drops: [] },
		abandoned: []
	})
	if (!draft.ok) {
		return assert.fail(`the draft: ${draft.error.message}`)
	}
	return draft.value
}

/** The functions of the draft's diff counted: each world object granted again, and each privilege keyed. */
const regrantSites = {
	regranted: { file: "packages/engine/src/deploy/diff/diff.ts", name: "regrantWorld" },
	keyed: { file: "packages/engine/src/deploy/diff/privileges.ts", name: "heldKey" }
} as const

/** What the draft that adds each relation's count under `readers` roles counted (regrantSites). */
export interface RegrantCounts {
	readonly regranted: number
	readonly keyed: number
}

/**
 * The counts of the draft that adds each relation's count, drafted from the snapshot of the installation of their notes
 * alone at `readers` roles: each role's world view of its relation, which reads it whole, is created again, its grants
 * with it (diff.ts regrantWorld).
 */
export const grownCounts = (readers: number): Effect.Effect<RegrantCounts, never, CallCounter> =>
	Effect.suspend(() => {
		const first = drafted(
			installationOf(readers, false),
			emptySnapshot({ schemaName: "Worlds", schema: "worlds" })
		)
		const grown = installationOf(readers, true)
		return Effect.map(
			callCounts(
				Effect.sync(() => drafted(grown, first.snapshot)),
				regrantSites
			),
			([, counted]) => counted
		)
	})
