import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Layer, Option, Record as Rec, Result, type Scope } from "effect"
import { liveSourceSettings, parseConnection } from "#adapter/connection/config.ts"
import type { ServedDbContext } from "#adapter/db/context.ts"
import {
	changeApplication,
	memberCalls,
	type OnceCalls,
	variantOf,
	type WrittenOutcome
} from "#adapter/db/handles.ts"
import { openServed, writerContextOver } from "#adapter/db/served.ts"
import type { CallDeadline } from "#adapter/deadline.ts"
import { fromEngine, toResult } from "#adapter/engine.ts"
import type { ApplyError, OpenError } from "#adapter/errors/execution.ts"
import { loginConnection } from "#adapter/pool/served.ts"
import { compileServed, compileServedMoved, type ServedRefusal } from "#adapter/public/compile.ts"
import type { WriterContext } from "#adapter/served/explain.ts"
import type { OwnFlight } from "#adapter/served/flights.ts"
import { compiledWrite } from "#adapter/served/forms.ts"
import { type LoadedLogin, type LoadedMember, loadServed } from "#adapter/served/load.ts"
import type { RoleContext } from "#adapter/served/role.ts"
import { served } from "#adapter/served/served.ts"
import type { ServedClock, ServedLogin, ServedRole } from "#adapter/types/layer.ts"
import type { Json } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { projectWrite } from "#compiler/plan/change.ts"
import { defect } from "#compiler/plan/runtime.ts"
import type { ServedTables } from "#compiler/plan/serve.ts"
import { programsOn } from "#compiler/program/workload/roles.ts"
import {
	answeredMember,
	isAnswerableRead,
	parseWorkload,
	workload
} from "#compiler/program/workload/value.ts"
import type { AnyLogin, AnyLoginRole, AnyRole } from "#compiler/public/schema.ts"
import type { ServedMember, ServedRoleForm, ServedVariants } from "#compiler/served/forms.ts"
import { servedText } from "#compiler/served/json.ts"
import type { UnservedMember } from "#compiler/served/unserved.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { AnyWorkload } from "#compiler/types/db/workload.ts"
import { transactionLocks } from "#compiler/write/borrow/function.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { conservativeChange } from "#test/support/conservative.ts"
import type { Generated, Installed } from "#test/support/install-migrate.ts"
import { type SourcedLayer, sourcedDbLayer } from "#test/support/live-layer.ts"
import { clusterConnection } from "#test/support/pg.ts"
import {
	installOwnFlight,
	type RoleSetupError,
	servedRoleContext
} from "#test/support/served-role.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"
import {
	ownerSession,
	Substrate,
	type SubstrateCase,
	type SubstrateShape,
	type TemplateNeed
} from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { openingFor, servedConfigOf, tokenOf } from "#test/support/worlds.ts"

/**
 * Served programs for the tests: every program a test runs on PostgreSQL is a member of a login's served workload, compiled
 * in process by the one compile `grizzle generate` and `grizzle check` run, through the public compile entry an
 * application's tests use (adapter/public/compile.ts compileServed), its file's text parsed as an application's import of
 * the committed file yields it, and loaded by the layer's own loader (adapter/served/load.ts loadServed). Nothing here compiles a program at a call: a test that draws its programs at run
 * time compiles them into a served file of its own first, as a deployment's generate would.
 *
 * - servedFixture: a login serving its own workloads, typed by its login's type, through the public served(...) and
 *   DbLayer.make, as an application serves it: `Db.open(fixture.login.roles.<role>, { token })` and
 *   `db.workload.<member>`.
 * - withServedDb: one Db of a role per installation, opened through its login's served layer, whose `serve` compiles a
 *   test's drawn programs into members of the role's workload, each loaded and run on that Db's context: the same pool,
 *   prologue and claims, each by its once (adapter/db/handles.ts memberCalls): the programs are drawn after the
 *   installation, which installed no live source for them, so each read is served answered (answeredPrograms), never
 *   live.
 * - servedOn: the same `load` and `serve` over a served Db's context a test opened itself.
 *
 * The served login `login` with `workloads` in place of its own, compiled under the snapshot the installation reached:
 * what an application's served module serves. A program the compile refuses is its ServedRefusal, naming the role and
 * the program.
 */
const servedOver = <L extends AnyLogin>(
	installed: Installed,
	login: L,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<ServedLogin<L, "transaction">, ServedRefusal> =>
	Effect.suspend(() =>
		compileServed(login, snapshotValue(installed.snapshot, installed.installation), workloads)
	)

/**
 * `login`'s served file over `installed` with `workloads` (servedOver), each change member's program its conservative
 * realization (test/support/conservative.ts conservativeChange) in place of the optimized one generate serves, each
 * variant compiled for the contexts its path holds (adapter/served/load.ts LoadedVariants), for its role as generate
 * reads it (test/support/served-role.ts servedRoleContext): a file a suite serves beside the optimized one, so a write's
 * two artifacts run through two served Dbs of one installation and are held to each other. Each conservative leaf
 * calls a flight of a generation of its own, which it installs first (served-role.ts installOwnFlight).
 */
export const conservativeServed = <L extends AnyLogin>(
	installed: Installed,
	login: L,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<
	ServedLogin<L, "transaction">,
	ServedRefusal | CompileError | UnservedMember | RoleSetupError,
	Substrate
> =>
	Effect.gen(function* () {
		const file = (yield* servedOver(installed, login, workloads)).file
		const conservativeRole = (form: ServedRoleForm) =>
			Effect.gen(function* () {
				const reached = defined(
					Option.getOrUndefined(
						Arr.findFirst(Rec.values(login.roles), (r) => r.role.name === form.name)
					),
					`role ${form.name} of login ${login.name}`
				)
				const role = yield* servedRoleContext(installed, reached)
				const programs = programsOn(
					role.schema,
					Arr.map(workloads, (w) => defined(parseWorkload(w), "a workload built by workload(...)"))
				)
				const members: Array<ServedMember> = []
				const flights: Array<OwnFlight> = []
				for (const member of form.members) {
					if (member.kind !== "change") {
						members.push(member)
						continue
					}
					const changes = defined(
						Option.getOrUndefined(
							Arr.findFirst(programs, (program) =>
								program.kind === "changeSet" && program.name === member.name
									? Option.some(program.value)
									: Option.none()
							)
						),
						`the ChangeSet of member ${member.name}`
					)
					const conservative = yield* Effect.fromResult(
						conservativeVariants(role, changes, member.variants, new Set())
					)
					flights.push(...conservative.flights)
					members.push({ ...member, variants: conservative.variants })
				}
				/** Each conservative leaf's flight, a generation of its own no migrate installs, installed before it serves. */
				for (const flight of flights) {
					yield* Effect.orDie(installOwnFlight(installed, flight))
				}
				return { ...form, members }
			})
		const [first, ...rest] = file.roles
		const head = yield* conservativeRole(first)
		const roles: Arr.NonEmptyArray<ServedRoleForm> = [head]
		for (const form of rest) {
			const next = yield* conservativeRole(form)
			roles.push(next)
		}
		const text = yield* fromEngine(servedText({ ...file, roles }))
		return yield* Effect.fromResult(
			served<L, "transaction">(jsonOf(text), login.name, "transaction")
		)
	})

/**
 * A change member's variants with each leaf's program its conservative realization, compiled for `claims`, the contexts
 * the leaf's path holds, as the served compile compiles a leaf for them.
 */
const conservativeVariants = (
	role: RoleContext,
	changes: unknown,
	variants: ServedVariants,
	claims: ReadonlySet<string>
): Result.Result<
	{ readonly variants: ServedVariants; readonly flights: ReadonlyArray<OwnFlight> },
	CompileError | UnservedMember
> => {
	switch (variants.kind) {
		case "change":
			return Result.flatMap(compiledWrite(role, changes, claims), (compiled) =>
				Result.map(toResult(conservativeChange(compiled, role)), (conservative) => ({
					variants: {
						kind: "change",
						change: {
							...variants.change,
							program: projectWrite(conservative.entry.compiled, noAdvice, transactionLocks),
							readBacks: conservative.entry.compiled.readBacks,
							flight: conservative.flight.call
						}
					},
					flights: [conservative.flight]
				}))
			)
		case "split":
			return Result.flatMap(
				conservativeVariants(
					role,
					changes,
					variants.holding,
					new Set([...claims, variants.context])
				),
				(holding) =>
					Result.map(conservativeVariants(role, changes, variants.lacking, claims), (lacking) => ({
						variants: {
							kind: "split",
							context: variants.context,
							holding: holding.variants,
							lacking: lacking.variants
						},
						flights: [...holding.flights, ...lacking.flights]
					}))
			)
	}
}

/**
 * A login served as an application serves it: its served login, typed by L, of a file of the clock C, and its DbLayer
 * over the installation.
 */
export interface ServedFixture<L, C extends ServedClock> {
	readonly login: ServedLogin<L, C>
	readonly layer: SourcedLayer<L, C>
}

/**
 * The served login `file` over `installed`: the login, and the DbLayer of it on the cluster's connection with the
 * login's password, the test pool and its verify (servedConfigOf), in the database the installation was migrated in, given the
 * installation's live source (test/support/live-layer.ts).
 */
export const servedFixtureOf = <L extends AnyLogin, C extends ServedClock>(
	installed: Installed,
	login: L,
	file: ServedLogin<L, C>
): ServedFixture<L, C> => ({
	login: file,
	layer: sourcedDbLayer(
		installed,
		servedConfigOf(
			{
				...clusterConnection(installed.cluster, installed.database, installed.as(login).password)
			},
			file
		)
	)
})

/**
 * `login` serving the file `grizzle generate` wrote for it over a generated installation (test/support/install-migrate.ts
 * Generated, servedFixtureOf): a login generate served no file for is a defect of the test.
 */
export const servedGenerated = <L extends AnyLogin>(
	generated: Generated,
	login: L
): ServedFixture<L, "transaction"> =>
	servedFixtureOf(
		generated.installed,
		login,
		Result.getOrThrow(
			served<L, "transaction">(
				defined(generated.served.get(login.name), `the served file of login ${login.name}`),
				login.name,
				"transaction"
			)
		)
	)

/** `login` serving its own workloads over `installed` (servedFixtureOf), its served login compiled by servedOver. */
export const servedFixture = <L extends AnyLogin>(
	installed: Installed,
	login: L
): Effect.Effect<ServedFixture<L, "transaction">, ServedRefusal> =>
	servedFixtureServing(installed, login, login.workload)

/**
 * `login` over `installed` (servedFixtureOf), its served login compiled by servedOver with `workloads`: a writer that
 * serves each program when it runs (servedOn) serves none of its login's own, which its installation was planned from.
 */
export const servedFixtureServing = <L extends AnyLogin>(
	installed: Installed,
	login: L,
	workloads: ReadonlyArray<AnyWorkload>
): Effect.Effect<ServedFixture<L, "transaction">, ServedRefusal> =>
	Effect.map(servedOver(installed, login, workloads), (file) =>
		servedFixtureOf(installed, login, file)
	)

/**
 * `login` serving its own workloads over `installed` (servedFixtureOf) from its served file compiled for a moved clock
 * (adapter/public/compile.ts compileServedMoved), under the snapshot the installation reached: the fixture whose roles
 * a test opens with Db.openMoved, to read the database's clock at the instants it states. Its login may move the
 * installation's clock (physical/ddl/clock.ts): the owner grants it EXECUTE on the clock first, as every test setup of
 * a moved Db does, `GRANT EXECUTE ON FUNCTION "<schema>"."__now"() TO "<login>"`, which no production installation
 * grants and the drift check reports.
 */
export const movedServedFixture = <L extends AnyLogin>(
	installed: Installed,
	login: L
): Effect.Effect<ServedFixture<L, "moved">, ServedRefusal, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		yield* substrate.session({ ...ownerSession(), label: "the clock's grant" }).pipe(
			Effect.flatMap((owner) =>
				owner.query(
					`GRANT EXECUTE ON FUNCTION ${quoteIdent(installed.installation.names.schema)}.${quoteIdent(identifierOf(identity.clockNow()))}() TO ${quoteIdent(installed.as(login).role)}`,
					[]
				)
			),
			Effect.orDie,
			Effect.scoped
		)
		const file = yield* Effect.suspend(() =>
			compileServedMoved(
				login,
				snapshotValue(installed.snapshot, installed.installation),
				login.workload
			)
		)
		return servedFixtureOf(installed, login, file)
	})

/** A case serving a login over its own installation: its substrate, the installation, and the login's fixture over it. */
interface ServedCase<L> {
	readonly substrate: SubstrateShape
	readonly installed: Installed
	readonly fixture: ServedFixture<L, "transaction">
}

/**
 * The served forms of a property's needs. `Served.of(login, cases)`: each case of `cases` (Substrate.fresh over a
 * generated template, install-migrate.ts generatedTemplate) with `login` serving the file `grizzle generate` wrote for
 * it over the case's installation (servedGenerated): the file is the template's plan's, the same in every case and
 * worker, and each case's layer connects to its own clone with the password its template derives. A login generate
 * served no file for is a defect of the test.
 */
export const Served = {
	of: <L extends AnyLogin>(
		login: L,
		cases: TemplateNeed<SubstrateCase<Generated>>
	): TemplateNeed<ServedCase<L>> => ({
		key: `grizzle Served.of ${login.name} ${cases.key}`,
		template: cases.template,
		budget: cases.budget,
		runNeeds: cases.runNeeds,
		open: Effect.map(cases.open, (take) =>
			Effect.map(take, ({ substrate, value }) => ({
				substrate,
				installed: value.installed,
				fixture: servedGenerated(value, login)
			}))
		)
	})
} as const

/**
 * One Db of a role over an installation: its context, which every member it serves runs over; `load`, which compiles
 * `programs`, each a program workload(...) admits (a query, an ordered query, paged(...) of one, a ChangeSet, a
 * relation's key), into members of the role's workload under their names, and gives each one loaded, by
 * name, for a test that runs it over a context of its own (adapter/db/handles.ts memberCalls) or reads its loaded
 * program; and `serve`, which gives each one's once over the context, by name, by its answer's shape (OnceCalls). Each
 * read among `programs` is served answered (answeredPrograms).
 */
export interface ServedDb {
	readonly ctx: ServedDbContext
	/**
	 * The context its writes are explained under (served/explain.ts WriterContext): its claims over the installation
	 * owner's sessions, as the writer (db/served.ts writerContextOver), what gDeploy.openExplain explains by.
	 */
	readonly writer: WriterContext
	readonly load: (
		programs: Readonly<Record<string, unknown>>
	) => Effect.Effect<ReadonlyMap<string, LoadedMember>, ServedRefusal | OpenError>
	/** `load`'s members, beside the installed tables the login's file names them by, which its explains read. */
	readonly loadWithTables: (programs: Readonly<Record<string, unknown>>) => Effect.Effect<
		{
			readonly members: ReadonlyMap<string, LoadedMember>
			readonly tables: ServedTables
		},
		ServedRefusal | OpenError
	>
	readonly serve: (
		programs: Readonly<Record<string, unknown>>
	) => Effect.Effect<ReadonlyMap<string, OnceCalls>, ServedRefusal | OpenError>
}

/** The operations `load` and `serve` give over one served Db's context (ServedDb). */
export type ServedOn = Pick<ServedDb, "load" | "loadWithTables" | "serve">

/** The members of the role `role` of a loaded login, by its name in the login. */
const roleMembers = (
	members: ReadonlyArray<{ readonly name: string; readonly members: ReadonlyArray<LoadedMember> }>,
	role: string
): ReadonlyArray<LoadedMember> =>
	defined(
		Option.getOrUndefined(Arr.findFirst(members, (r) => r.name === role)),
		`role ${role} of the served login`
	).members

/** The token of `role`, reached through its login, of the login's served file. */
const servedRoleOf = (
	file: ServedLogin<AnyLogin, "transaction">,
	role: AnyLoginRole
): ServedRole<AnyRole, unknown, "transaction"> =>
	defined(file.roles[role.role.name], `role ${role.role.name} of login ${file.name}'s served file`)

/**
 * Opens `role`, a role reached through its login, over `installed`, with a token whose payload is `payload`, through a
 * served layer of its login of its own, built in the caller's scope, so each open is a Db with a pool of its own. Each
 * `serve` compiles its programs into one served file of the login (servedOver), the role's workload holding exactly
 * them, loads it, and runs its members on the opened Db's context, so a case's programs share its Db's pool and claims.
 */
export const openServedDb = (
	installed: Installed,
	role: AnyLoginRole,
	payload: Json
): Effect.Effect<ServedDb, ServedRefusal | OpenError, Scope.Scope> =>
	Effect.flatMap(servedFixture(installed, role.login), (fixture) =>
		openServedDbOf(fixture, installed, role, payload)
	)

/**
 * openServedDb over `fixture`, its login's served fixture over `installed` (servedFixture), compiled already: a case
 * that opens the same login over the same installation again reads the fixture it compiled once.
 */
export const openServedDbOf = (
	fixture: ServedFixture<AnyLogin, "transaction">,
	installed: Installed,
	role: AnyLoginRole,
	payload: Json
): Effect.Effect<ServedDb, OpenError, Scope.Scope> =>
	Effect.gen(function* () {
		const context = yield* Layer.build(fixture.layer)
		const { ctx, sessions } = yield* Effect.provideContext(
			openServed(
				servedRoleOf(fixture.login, role),
				openingFor(fixture.login, role.role.name, tokenOf(payload))
			),
			context
		)
		return {
			ctx,
			writer: yield* ownerWriter(installed, ctx, sessions.login),
			...servedOn(snapshotValue(installed.snapshot, installed.installation), role, ctx)
		}
	})

/**
 * The context `ctx`'s writes are explained under (db/served.ts writerContextOver), its sessions the installation's
 * owner's, logging in as `installed`'s own migrations do (Installed ambientOwner).
 */
const ownerWriter = (
	installed: Installed,
	ctx: ServedDbContext,
	login: LoadedLogin
): Effect.Effect<WriterContext, never, Scope.Scope> => {
	const owner = installed.ambientOwner.credentials
	const parsed = Result.getOrThrow(
		parseConnection(
			clusterConnection(installed.cluster, installed.database, owner.password),
			["owner"],
			liveSourceSettings
		)
	)
	return writerContextOver(ctx, login, loginConnection(parsed, owner.role))
}

/**
 * `body` run with a Db of `role` opened over `installed` as openServedDb opens one, its login's served layer built for
 * `body` alone and released when it ends.
 */
export const withServedDb = <A, E, R>(
	installed: Installed,
	role: AnyLoginRole,
	payload: Json,
	body: (db: ServedDb) => Effect.Effect<A, E, R>
): Effect.Effect<A, E | ServedRefusal | OpenError, R | Scope.Scope> =>
	Effect.gen(function* () {
		const fixture = yield* servedFixture(installed, role.login)
		return yield* Effect.gen(function* () {
			const { ctx, sessions } = yield* openServed(
				servedRoleOf(fixture.login, role),
				openingFor(fixture.login, role.role.name, tokenOf(payload))
			)
			const writer = yield* ownerWriter(installed, ctx, sessions.login)
			return yield* body({
				ctx,
				writer,
				...servedOn(snapshotValue(installed.snapshot, installed.installation), role, ctx)
			})
		}).pipe(withLayer(fixture.layer))
	})

/**
 * A program as a Db over an installation that installed no live source for it serves it: a live read answered
 * (workload answered), so no change wakes it, its served file holds no live source for it and the snapshot's live
 * source decodes none of its footprint; every other program, a ChangeSet, a clocked one, which is answered already, or
 * a value no workload admits, as it stands.
 */
const answeredRead = (program: unknown): unknown =>
	isAnswerableRead(program) ? answeredMember(program) : program

/** `programs` with each read answered (answeredRead), under their names. */
export const answeredPrograms = (
	programs: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> => Rec.map(programs, answeredRead)

/**
 * `load` and `serve` over `ctx`, a Db of `role` a test opened through its login's served layer, whose file was compiled
 * under `snapshot`, the JSON value of a snapshot.json: each call compiles its programs, each read answered
 * (answeredPrograms), into one served file of the login under that snapshot (adapter/public/compile.ts compileServed,
 * whose file's live is none where none is live), the role's workload holding exactly them, loads it, and gives each
 * member loaded, or its once on `ctx`, by name.
 */
const servedOn = (snapshot: unknown, role: AnyLoginRole, ctx: ServedDbContext): ServedOn => {
	const login = role.login
	const loadWithTables: ServedDb["loadWithTables"] = (programs) =>
		Effect.gen(function* () {
			const compiled = yield* Effect.suspend(() =>
				compileServed(login, snapshot, [workload(role.role, answeredPrograms(programs))])
			)
			const loaded = yield* Effect.fromResult(
				loadServed(compiled.file, login.name, { kind: "stems" })
			)
			return {
				members: new Map(
					Arr.map(
						roleMembers(loaded.roles, role.role.name),
						(m): readonly [string, LoadedMember] => [m.name, m]
					)
				),
				tables: loaded.tables
			}
		})
	const load: ServedDb["load"] = (programs) =>
		Effect.map(loadWithTables(programs), (loaded) => loaded.members)
	const serve: ServedDb["serve"] = (programs) =>
		Effect.map(
			load(programs),
			(loaded) =>
				new Map(
					Arr.map([...loaded], ([name, m]): readonly [string, OnceCalls] => [
						name,
						memberCalls(ctx, m)
					])
				)
		)
	return { load, loadWithTables, serve }
}

/**
 * A change member's one application on `ctx` for a caller's input, its outcome and failure as the write runtime meets
 * them (adapter/db/handles.ts changeApplication), for a suite of that runtime; a member that is no change is a defect of
 * the test.
 */
export const applicationOf =
	(ctx: ServedDbContext, loaded: LoadedMember) =>
	(input: unknown): Effect.Effect<WrittenOutcome, ApplyError, CallDeadline> =>
		loaded.kind === "change"
			? changeApplication(ctx, variantOf(ctx, loaded.variants))(input)
			: Effect.sync(() => defect(`a write of the ${loaded.kind} member ${loaded.name}`))

/** The member under `name` of those `load` or `serve` gave: a name it did not give is a defect of the test. */
export const member = <M>(served: ReadonlyMap<string, M>, name: string): M =>
	defined(served.get(name), `the served member ${name}`)
