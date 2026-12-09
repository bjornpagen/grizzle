/**
 * A walked migration path on PostgreSQL 19: a path of the generator (migrate-gen/support.ts RenamedPath), drafted step by
 * step as `grizzle generate` drafts it and reviewed, its facts written at each version before the next migration as
 * an application writes between two deploys, and the oracle each migration's end is held to: the installation holds a
 * fresh install's catalog of the step's version, and the rows the carry walk (carryWalk) says.
 *
 * The suites that walk paths (paths, and the apply, drift and race properties over walks) start from any prefix: install
 * the first version (draftedWalk's step 0 by `directory`) and give it its fixtures (fixturesAt 0), then for each step
 * write its facts (writeAt), migrate (directory of the step), give the new version its fixtures (fixturesAt k + 1) and
 * hold the step (heldAtStep).
 */
import { assert } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { filledSql } from "#test/support/compile.ts"
import { messageOf } from "#test/support/message.ts"
import type { ValueFacts } from "#test/support/oracle/gen/facts.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { PropertyFailed } from "#test/support/oracle/runner.ts"
import {
	carryWalk,
	type GenVersion,
	planOf,
	type RenamedPath,
	versionsOf,
	type Walk
} from "#test/support/pg/migrate-gen/support.ts"
import {
	carried,
	drafted,
	factRowsOf,
	factSetOf,
	fixturesOf,
	sameCatalog,
	storedRowsOf
} from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A path drafted into `schema` beside its carry walk: the steps by `directory`, step 0 the first version's install. */
interface DraftedWalk {
	readonly path: RenamedPath
	readonly walk: Walk
	readonly schema: string
	readonly steps: Effect.Success<ReturnType<typeof draftedSteps>>
}

const draftedSteps = (p: RenamedPath, schema: string) =>
	Effect.fromResult(drafted(versionsOf(p), schema, p.choose))

/** The path `p` drafted into `schema`, its renames declared when the path chooses them, and its carry walk. */
export const draftedWalk = (
	p: RenamedPath,
	schema: string
): Effect.Effect<DraftedWalk, PropertyFailed> =>
	Effect.map(draftedSteps(p, schema), (steps) => ({
		path: p,
		walk: carryWalk(p, (from, to) => carried(from, to, p.choose)),
		schema,
		steps
	}))

/** The loader's records `set` written into `schema`, an installation of `v`, in one transaction of the admin. */
const loaded = (schema: string, v: GenVersion, set: ReturnType<typeof factSetOf>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const statements = factStatements(planOf(v, schema), set)
		if (!statements.ok) {
			return yield* new PropertyFailed({ report: statements.error.message })
		}
		yield* transaction(substrate.admin, statements.value)
	})

/** `facts` written into `schema`, an installation of `v`, as one write: its rows alone, the fixtures already there. */
export const written = (schema: string, v: GenVersion, facts: ValueFacts) =>
	loaded(schema, v, factRowsOf(v, facts))

/**
 * The fixtures version `k` of the walk first holds written into its installation, right after its install or migration
 * (k 0 the first version's install): the coded pair's fixed rows where the version holds the pair and the version
 * before it does not, so each installation of the pair is given them once.
 */
export const fixturesAt = (w: DraftedWalk, k: number) => {
	const versions = versionsOf(w.path)
	const at = versions[k]
	if (at === undefined) {
		return Effect.die(new Error(`no version ${k} of the walk`))
	}
	const before = versions[k - 1]
	return before?.version.extras.coded.kind === "present"
		? Effect.void
		: loaded(w.schema, at.version, fixturesOf(at.version))
}

/** A fresh installation of `v` in a schema of its own for the scope, loaded with `facts`. */
export const freshOf = (v: GenVersion, facts: ValueFacts) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const schema = yield* substrate.schema({ create: false, label: "walk_fresh" })
		const plan = planOf(v, schema)
		yield* transaction(substrate.admin, filledSql(plan.drafted, substrate.database))
		yield* loaded(schema, v, factSetOf(v, facts))
		return { schema, plan }
	})

/** The facts the walk writes at step `k`'s predecessor before its migration, written there. */
export const writeAt = (w: DraftedWalk, k: number) =>
	Effect.gen(function* () {
		const before = versionsOf(w.path)[k]
		const step = w.walk.steps[k]
		if (before === undefined || step === undefined) {
			return yield* Effect.die(new Error(`no step ${k} of the walk`))
		}
		yield* written(w.schema, before.version, step.written)
	})

/**
 * Step `k`'s migration held to its oracle, read by `reader` (a migrator's session): (a) the installation holds the
 * catalog a fresh installation of the step's version holds, and (b) its rows, every relation's, are the carry walk's,
 * against that fresh installation loaded with them.
 */
export const heldAtStep = (w: DraftedWalk, k: number, reader: Parameters<typeof storedRowsOf>[0]) =>
	Effect.scoped(
		Effect.gen(function* () {
			const after = w.path.successors[k]
			const step = w.walk.steps[k]
			if (after === undefined || step === undefined) {
				return yield* Effect.die(new Error(`no step ${k} of the walk`))
			}
			const fresh = yield* freshOf(after.version, step.expected)
			yield* sameCatalog(
				planOf(after.version, w.schema).installation,
				fresh.plan.installation,
				`(a) step ${k + 1}`
			)
			const freshRows = yield* storedRowsOf(reader, fresh.plan, after.version, fresh.schema)
			const migratedRows = yield* storedRowsOf(
				reader,
				planOf(after.version, w.schema),
				after.version,
				w.schema
			)
			yield* Effect.try({
				try: () => assert.deepEqual(migratedRows, freshRows),
				catch: (error) =>
					new PropertyFailed({
						report: `(b) the facts step ${k + 1} holds after its migration are not the carry walk's: ${messageOf(error)}`
					})
			})
		})
	)
