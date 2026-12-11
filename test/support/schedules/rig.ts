import { Array as Arr, type Context, Effect, Layer, type Scope } from "effect"
import type { ServedDbContext } from "#adapter/db/context.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import type { Db } from "#adapter/public/db.ts"
import type { DbLayerOf, ServedLogin } from "#adapter/types/layer.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { type AnyLogin, type AnyRole, type AnySchema, login } from "#compiler/public/schema.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import {
	type Generated,
	generatedTemplate,
	type Installed,
	installGenerated
} from "#test/support/install-migrate.ts"
import { namesOf } from "#test/support/kernel/naming.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import type { SqlError } from "#test/support/pg.ts"
import { type GrizzleActor, grizzleActor } from "#test/support/schedules/actors.ts"
import { type ExploreEnv, exploreEnv } from "#test/support/schedules/interleave.ts"
import { servedGenerated } from "#test/support/served-db.ts"
import type { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import { headFills, installationGroup, replaceRows } from "#test/support/substrate/replace.ts"
import {
	Substrate,
	type SubstrateCase,
	type SubstrateTemplate
} from "#test/support/substrate/substrate.ts"

/**
 * A schedule's schema and the roles its actors take on, as it lists them: every actor a grizzle writer (ServedWorlds),
 * or direct SQL actors beside them (DirectWorlds).
 */
type RigWorlds = ServedWorlds | DirectWorlds

/** A schedule whose writers are grizzle writers alone: its schema, and the login `server` of the roles they open. */
interface ServedWorlds {
	readonly schema: AnySchema
	readonly server: AnyLogin
}

/**
 * A schedule whose direct SQL actors write beside its grizzle writers: the role `direct` they take on, which the rig
 * installs in a login of its own, `psql`, never `server` (`rigLogins`), and which they read as installed.world.
 */
interface DirectWorlds extends ServedWorlds {
	readonly direct: AnyRole
}

/** A grizzle writer of the served login: its role's Db and the context it reads, and its actor. */
interface ServedWriter<R, P> {
	readonly db: Db<R, P>
	readonly ctx: ServedDbContext
	readonly actor: GrizzleActor
}

export interface Rig<W extends RigWorlds> {
	readonly installed: Installed
	/**
	 * The schema and its worlds rebuilt under the installed name: ChangeSets and queries over them are the Dbs' own.
	 */
	readonly worlds: W
	/** The login `server` as an application serves it: the roles a served writer opens are reached through it. */
	readonly served: ServedLogin<W["server"], "transaction">
	readonly env: ExploreEnv
	/** Owner statements in one transaction. */
	readonly owner: (
		sql: ReadonlyArray<string>
	) => Effect.Effect<void, SqlError | TransactionRolledBack>
	/**
	 * Every relation's rows replaced with what `sql` inserts, as the owner, in one transaction after every stored
	 * relation's rows are deleted, each head then filled from the rows as a migration fills it (physical/ddl/stamps.ts
	 * headFill), so a stored row is at most its child's head as every stamp leaves it: a reset between runs that writes
	 * the whole state (installationGroup, replaceRows).
	 */
	readonly replace: (
		sql: ReadonlyArray<string>
	) => Effect.Effect<void, SqlError | TransactionRolledBack>
	/**
	 * Builds a DbLayer of the served login `server` of its own, opens a role's Db over it with `open` (the caller's
	 * openServed(served.roles.<role>, {}), provided the layer's context), as an application opens it, runs `first` on
	 * the Db, one call of its workload (the empty ChangeSet the schedule's login serves), and names the writer's grizzle
	 * actor `name` over the Db's pool, the backend its calls hold (grizzleActor).
	 */
	readonly servedWriter: <R, P, E>(
		name: string,
		open: (
			context: Context.Context<DbLayerOf<W["server"], "transaction">>
		) => Effect.Effect<{ readonly db: Db<R, P>; readonly ctx: ServedDbContext }, OpenError>,
		first: (db: Db<R, P>) => Effect.Effect<unknown, E>
	) => Effect.Effect<ServedWriter<R, P>, OpenError, Substrate | Scope.Scope>
}

/**
 * A schedule's installation and its grizzle writers.
 *
 * A schedule's schema and its worlds are declared through the public API as a function of the schema's name, installed
 * under a fresh schema name as `grizzle generate` drafts and serves it (installGenerated: roles are cluster-wide; each
 * role runs at the level its served workload certifies, and each table keeps its guard by those levels), and rebuilt
 * under the installed name, so the Dbs, their ChangeSets and their queries are typed by the schema and its roles
 * themselves. Each grizzle writer opens its role's Db through a DbLayer of its own over the login
 * `server`, exactly as an application does, and its grizzle actor is the backend that Db's call holds. A schedule's
 * direct SQL actors take on the role it lists for them (DirectWorlds), in a login of its own (installed.world), so no
 * direct session is ever mistaken for a writer's.
 * Seeds and constraint rebuilds name tables through the installation, so a caller runs them with `owner` after openRig
 * and before its writers open.
 *
 * Installs build(name) with its logins under a fresh name, serves the login `server` from the same draft, and opens the
 * observer.
 */
export const openRig = <W extends RigWorlds>(
	build: (name: string) => W
): Effect.Effect<
	Rig<W>,
	CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.flatMap(
		installGenerated((name) => rigLogins(build(name)), { label: "real", ambient: ordinarySession }),
		(generated) => rigOver(generated, build)
	)

/**
 * A schedule's schema and the logins its installation carries: `server`, whose roles the writers open, and, where the
 * schedule lists direct actors (DirectWorlds), `psql`, of their role alone.
 */
const rigLogins = (declared: RigWorlds) => ({
	schema: declared.schema,
	logins:
		"direct" in declared
			? [
					declared.server,
					login(declared.schema, "psql", [declared.direct], {
						connections: 1000,
						sla: { millis: 600_000 },
						workload: []
					})
				]
			: [declared.server]
})

/**
 * openRig's installation as a template (install-migrate.ts generatedTemplate): build(name) with its logins drafted and
 * served once per member under the template's name, `name` telling it from the other templates its declaring module
 * states. A case reads its rig over its clone (rigIn), installing nothing.
 */
export const rigTemplate = (
	declaredIn: ImportMeta,
	name: string,
	build: (name: string) => RigWorlds
): SubstrateTemplate<Generated> =>
	generatedTemplate({
		declaredIn,
		name,
		content: { rig: name },
		build: (installed) => rigLogins(build(installed)),
		ambient: ordinarySession
	})

/** The rig of a case over a clone of a schedule's template (rigTemplate), as openRig opens one over its install. */
export const rigIn = <W extends RigWorlds>(
	taken: SubstrateCase<Generated>,
	build: (name: string) => W
): Effect.Effect<Rig<W>, SqlError, Scope.Scope> =>
	Effect.provideService(rigOver(taken.value, build), Substrate, taken.substrate)

/**
 * The rig over a generated installation of build(name) in the substrate's database: the schema and its worlds rebuilt
 * under the installed name, the login `server` served from the same draft, and the observer opened.
 */
const rigOver = <W extends RigWorlds>(
	generated: Generated,
	build: (name: string) => W
): Effect.Effect<Rig<W>, SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const s = yield* Substrate
		const { installed } = generated
		const worlds = build(installed.declared)
		const fixture = servedGenerated<W["server"]>(generated, worlds.server)
		const env = yield* exploreEnv(s)
		return {
			installed,
			worlds,
			served: fixture.login,
			env,
			owner: (sql) => transaction(s.admin, sql),
			replace: (sql) =>
				replaceRows(
					s.admin,
					installationGroup(namesOf(installed)),
					Arr.map([...sql, ...headFills(installed.installation)], (text) => ({
						sql: text,
						params: []
					}))
				),
			servedWriter: (actorName, open, first) =>
				Effect.gen(function* () {
					const context = yield* Layer.build(fixture.layer)
					const { db, ctx } = yield* open(context)
					yield* Effect.orDie(first(db))
					const actor = yield* grizzleActor(actorName, ctx.pool)
					return { db, ctx, actor }
				})
		}
	})
