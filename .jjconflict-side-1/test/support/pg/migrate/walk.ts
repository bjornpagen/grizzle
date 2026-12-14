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
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import { identifierOf, type InstallationKey } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { filledSql } from "#test/support/compile.ts"
import { parsedKey } from "#test/support/kernel/key.ts"
import { messageOf } from "#test/support/message.ts"
import type { ValueFacts } from "#test/support/oracle/gen/facts.ts"
import { factStatements } from "#test/support/oracle/install/load.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { PropertyFailed } from "#test/support/oracle/runner.ts"
import {
	type BrokenLaw,
	carryWalk,
	type GenVersion,
	planOf,
	type RenamedPath,
	versionsOf,
	type Walk,
	writesOf
} from "#test/support/pg/migrate-gen/support.ts"
import {
	carried,
	drafted,
	factRowsOf,
	factSetOf,
	fixturesOf,
	migrationRefusedLaws,
	refusedIn,
	sameCatalog,
	storedRowsOf
} from "#test/support/pg/migrate/support.ts"
import { fieldText } from "#test/support/server-fields.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** A path drafted into the installation of key `key` beside its carry walk: the steps by `directory`, step 0 the first
 * version's install, and `schema` its root level's PostgreSQL schema, `<key>_<root>`. */
export interface DraftedWalk {
	readonly path: RenamedPath
	readonly walk: Walk
	readonly key: InstallationKey
	readonly schema: string
	readonly steps: Effect.Success<ReturnType<typeof draftedSteps>>
}

const draftedSteps = (p: RenamedPath, key: InstallationKey) =>
	Effect.fromResult(drafted(versionsOf(p), key, p.choose))

/** The path `p` drafted into the installation of key `key`, its renames declared when the path chooses them, and its
 * carry walk. */
export const draftedWalk = (
	p: RenamedPath,
	key: InstallationKey
): Effect.Effect<DraftedWalk, PropertyFailed> =>
	Effect.flatMap(draftedSteps(p, key), (steps) => {
		const [first] = steps
		return first === undefined
			? Effect.die(new Error("a walk drafts its first version's install"))
			: Effect.succeed({
					path: p,
					walk: carryWalk(p, (from, to) => carried(from, to, p.choose)),
					key,
					schema: identifierOf(first.installation.names.levels[0]),
					steps
				})
	})

/** The loader's records `set` written into the installation of key `key`, an installation of `v`, in one transaction
 * of the admin. */
const loaded = (key: InstallationKey, v: GenVersion, set: ReturnType<typeof factSetOf>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const statements = factStatements(planOf(v, key), set)
		if (!statements.ok) {
			return yield* new PropertyFailed({ report: statements.error.message })
		}
		yield* transaction(substrate.admin, statements.value)
	})

/** `facts` written into the installation of key `key`, an installation of `v`, as one write: its rows alone, the
 * fixtures already there. */
export const written = (key: InstallationKey, v: GenVersion, facts: ValueFacts) =>
	loaded(key, v, factRowsOf(v, facts))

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
		: loaded(w.key, at.version, fixturesOf(at.version))
}

/** A fresh installation of `v` under a key of its own for the scope, loaded with `facts`: its key, its root level's
 * schema and its plan. */
export const freshOf = (v: GenVersion, facts: ValueFacts) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const allocated = yield* substrate.schema({ create: false, label: "walk_fresh" })
		const key = parsedKey(allocated)
		const plan = planOf(v, key)
		yield* transaction(substrate.admin, filledSql(plan.drafted, substrate.database))
		yield* loaded(key, v, factSetOf(v, facts))
		return { key, schema: identifierOf(plan.installation.names.levels[0]), plan }
	})

/** The facts the walk writes at step `k`'s predecessor before its migration, written there. */
export const writeAt = (w: DraftedWalk, k: number) =>
	Effect.gen(function* () {
		const before = versionsOf(w.path)[k]
		const facts = writesOf(w.walk)[k]
		if (before === undefined || facts === undefined) {
			return yield* Effect.die(new Error(`no step ${k} of the walk`))
		}
		yield* written(w.key, before.version, facts)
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
				planOf(after.version, w.key).installation,
				fresh.plan.installation,
				`(a) step ${k + 1}`
			)
			const freshRows = yield* storedRowsOf(reader, fresh.plan, after.version, fresh.schema)
			const migratedRows = yield* storedRowsOf(
				reader,
				planOf(after.version, w.key),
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

/**
 * Whether `failure`, a migration's refusal, refuses for `law`, a law of `v` (installed in `schema`) the carry model says
 * the migration breaks: a key's, naming the key of its relation over its fields; a containment's, naming a containment
 * from its relation (each by the target installation's own law of that relation and those fields); a removed handle's,
 * PostgreSQL's refusal of the roster domain's in-place validation at the field's table and column (23514), which names
 * the table and column and no constraint (typecmds.c validateDomainCheckConstraint, errtablecol): a roster's bits
 * domain, whose CHECK serves no law by design (adapter/witness/keylaw.ts), so no law: a removed code still held is refused
 * by table and column, as docs/operations.md states of codes.
 */
const refusesFor = (
	v: GenVersion,
	key: InstallationKey,
	law: BrokenLaw,
	failure: MigrateError
): boolean => {
	const plan = planOf(v, key)
	const named = (
		matches: (d: (typeof plan.installation.laws.theory.laws)[number]["detail"]) => boolean
	) => {
		const ids = new Set<string>(
			Arr.flatMap(plan.installation.laws.theory.laws, (l) => (matches(l.detail) ? [l.id] : []))
		)
		return failure.pipe(
			migrationRefusedLaws,
			Arr.some((id) => ids.has(id))
		)
	}
	switch (law.kind) {
		case "key":
			return named(
				(d) =>
					d.kind === "key" &&
					d.relation === law.relation &&
					Arr.join(
						Arr.sort(
							Arr.map(d.key.fields, (f) => f.name),
							Str.Order
						),
						","
					) === Arr.join(Arr.sort(law.fields, Str.Order), ",")
			)
		case "contained":
			return named((d) => d.kind === "containment" && d.from.relation === law.relation)
		case "removedHandle": {
			const table = plan.tables[law.relation]
			const column = Option.fromUndefinedOr(table).pipe(
				Option.flatMap((t) => Arr.findFirst(t.columns, (c) => c.field === law.field))
			)
			const reason = failure.reason
			return (
				reason._tag === "StatementFailed" &&
				reason.failure._tag === "ServerError" &&
				reason.failure.sqlstate === sqlstates.checkViolation &&
				table !== undefined &&
				fieldText(reason.failure.table) === table.name.name &&
				Option.exists(
					column,
					(c) =>
						reason.failure._tag === "ServerError" && fieldText(reason.failure.column) === c.column
				)
			)
		}
	}
}

/** A broken law as a refusal's report names it. */
const lawText = (law: BrokenLaw): string => {
	switch (law.kind) {
		case "key":
			return `the key (${Arr.join(law.fields, ", ")}) of ${law.relation}`
		case "contained":
			return `the containment from ${law.relation}`
		case "removedHandle":
			return `${law.relation}.${law.field} holding a handle its roster removed`
	}
}

/**
 * A migration's refusal held to the carry model's prediction: the migration to `v` drafted as `folder`, installed in
 * `schema`, is refused in its folder for a law of `laws`, the laws the model says its carry breaks over the rows the
 * installation holds (refusesFor); a refusal elsewhere, or for none of them, fails the property.
 */
export const refusedAs = (p: {
	readonly v: GenVersion
	readonly key: InstallationKey
	readonly folder: string
	readonly laws: Arr.NonEmptyReadonlyArray<BrokenLaw>
	readonly failure: MigrateError
	readonly what: string
}): Effect.Effect<void, PropertyFailed> =>
	p.failure.pipe(
		refusedIn,
		Option.exists((folder) => folder === p.folder)
	) && Arr.some(p.laws, (law) => refusesFor(p.v, p.key, law, p.failure))
		? Effect.void
		: Effect.fail(
				new PropertyFailed({
					report: `${p.what}: the carry breaks ${Arr.join(
						Arr.map(p.laws, lawText),
						"; "
					)} over the rows the installation holds, so its migration ${p.folder} is refused for one of them, but it was refused naming the laws [${p.failure.pipe(migrationRefusedLaws, Arr.join(", "))}]: ${p.failure.message}`
				})
			)
