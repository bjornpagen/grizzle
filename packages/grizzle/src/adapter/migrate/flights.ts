import { chunksOf } from "@bjornpagen/grizzle-text/chunks"
import { Array as Arr, Effect, Option, Order, type Scope } from "effect"
import { lockedStep, lockHeld } from "#adapter/migrate/apply-lock.ts"
import {
	FlightsDrifted,
	FlightsFailed,
	GenerationBlocked,
	GenerationsUnread,
	type MigrateError,
	RetireRefused,
	type RetireReason,
	stopped
} from "#adapter/migrate/errors.ts"
import {
	type CommittedFlights,
	type CommittedTarget,
	filledTarget,
	installationStatements
} from "#adapter/migrate/input.ts"
import { tableExists } from "#adapter/migrate/ledger.ts"
import {
	apartRow,
	apartRows,
	decidingFailure,
	type MigrationConnection,
	type MigrationSession,
	type MigrationStage,
	openMigrationSession
} from "#adapter/migrate/session.ts"
import {
	type ApartAnswer,
	type BatchStatement,
	type MigrationText,
	oneShotStatement,
	sentAnswer
} from "#adapter/wire/batch.ts"
import type { CatalogQuery } from "#adapter/wire/statement.ts"
import {
	admittedIdentifier,
	C,
	defect,
	emitCatalog,
	emitCatalogCommands,
	hashedRoleInSpace,
	identifierOf,
	identity,
	activeManifest,
	countParam,
	type FlightsManifest,
	type GenerationStatements,
	generationStatements,
	levelsRoot,
	printStatement,
	revokeOf,
	tableDigests,
	tableKey,
	textArrayParam,
	textParam,
	wellFormed,
	type WriterGrant,
	writerGrantKey,
	writerStanding
} from "#compiler/plan/migrate.ts"
import type { DeploySnapshot } from "#compiler/plan/serve.ts"

/**
 * The installation's flights in its database (physical/ddl/flights.ts): each generation `grizzle migrate` installed, in
 * its schema `gf_<G>`, recorded in the installation's active generations (deploy/ledger/ledger.ts generationsTable),
 * until `grizzle retire` drops it.
 *
 * - Before any folder runs, migrate reads the active generations (readGenerations) and refuses a migration that changes
 *   a table an active generation other than the target's reads or writes (blockedBy): a build that still calls that
 *   generation would run statements compiled for another table. Such a change goes in two deploys: roll every build
 *   onto the new generation, retire the old one, then migrate.
 * - Once every folder applied, migrate installs the target's generation (installFlights) in one transaction, unless the
 *   installation holds it already, which takes no lock at all: the fence, the active generations' table, ACCESS
 *   EXCLUSIVE, so no flight runs beside it (each takes it ACCESS SHARE, NOWAIT, first); every statement of
 *   flights.sql, its schema, its input types, the writer's grants and its functions; then its row. Nothing is dropped:
 *   a build still on an older generation keeps calling it.
 * - The drift check of the flights (checkFlights), after the install: every function the writer owns, in any schema,
 *   is one of an active generation's, of the body its manifest records, a definer; and every one of them stands.
 * - `grizzle retire --keep <G...>` (retireGenerations) drops every generation of the installation's schemas but those
 *   kept, under the fence, revokes from the writer every grant no kept generation holds, and deletes their rows, in
 *   one transaction per schema, then checks the flights.
 */

/** An active generation, as its row records it: its id, its ordinal and its manifest (FlightsManifest). */
export interface ActiveGeneration {
	readonly generation: string
	readonly ordinal: number
	readonly manifest: FlightsManifest
}

/** The rows of `schema`'s active generations (GenerationStatements `rows`): each id and its manifest's text. */
const generationRows = (
	schema: string
): CatalogQuery<{
	readonly generation: string
	readonly ordinal: number
	readonly manifest: string
}> => ({
	sql: statementsOf(schema).rows.text,
	what: "a generation, its ordinal and its manifest",
	row: ([generation, ordinal, manifest]) =>
		generation === undefined || ordinal === undefined || manifest === undefined
			? undefined
			: Option.match(ordinalOf(ordinal), {
					onNone: () => undefined,
					onSome: (n) => ({ generation, ordinal: n, manifest })
				})
})

/**
 * An ordinal as its integer column's text holds it, a positive integer in decimal, none for any other text: every
 * install records 1 + the greatest active ordinal.
 */
const ordinalOf = (text: string): Option.Option<number> => {
	const n = Number(text)
	return Number.isSafeInteger(n) && n > 0 && String(n) === text ? Option.some(n) : Option.none()
}

/** The catalog read of whether `schema`'s active generations' table exists, which its first migration creates. */
const generationsExist = (schema: string): BatchStatement =>
	oneShotStatement(tableExists.sql, [
		textParam(schema),
		textParam(identifierOf(identity.generations()))
	])

/** The statements of `schema`'s active generations, which compile for every schema grizzle names. */
const statementsOf = (schema: string): GenerationStatements => {
	const statements = generationStatements(schema)
	return statements.ok
		? statements.value
		: defect(`the active generations' statements of ${schema} compile`)
}

/**
 * `schema`'s active generations, read in two steps apart (as the ledger is): whether their table exists, which the
 * schema's first migration creates, then, only where it does, its rows, each manifest decoded as flights/manifest.json
 * is. A step the server does not answer, or a manifest no longer of this grizzle's format, is GenerationsUnread.
 */
export const readGenerations = Effect.fn("readGenerations")(function* (
	session: MigrationSession,
	schema: string
): Effect.fn.Return<ReadonlyArray<ActiveGeneration>, MigrateError<GenerationsUnread>> {
	const present = yield* Effect.mapError(session.apart([generationsExist(schema)]), (failure) =>
		stopped(new GenerationsUnread({ schema, failure }))
	)
	return yield* generationsFrom(session, schema, sentAnswer(present, 0))
})

/** `schema`'s active generations (readGenerations), from the answer of the read of whether their table exists. */
const generationsFrom = Effect.fn("generationsFrom")(function* (
	session: MigrationSession,
	schema: string,
	present: ApartAnswer
): Effect.fn.Return<ReadonlyArray<ActiveGeneration>, MigrateError<GenerationsUnread>> {
	const unread = (failure: GenerationsUnread["failure"]) =>
		stopped(new GenerationsUnread({ schema, failure }))
	const exists = yield* apartRow(tableExists, present).pipe(
		Effect.fromResult,
		Effect.mapError(unread)
	)
	if (!exists) {
		return []
	}
	const query = generationRows(schema)
	const answers = yield* Effect.mapError(session.apart([oneShotStatement(query.sql, [])]), unread)
	const rows = yield* apartRows(query, sentAnswer(answers, 0)).pipe(
		Effect.fromResult,
		Effect.mapError(unread)
	)
	return yield* Effect.forEach(rows, (row) => {
		const decoded = activeManifest(chunksOf(wellFormed(row.manifest)), row.generation)
		return decoded.ok
			? Effect.succeed({
					generation: row.generation,
					ordinal: row.ordinal,
					manifest: decoded.value
				})
			: Effect.fail(unread(decoded.error))
	})
})

/**
 * The first active generation of `active` older than the newest, of the greatest ordinal, and other than `target`'s,
 * whose flights read or write a table the migration to `snapshot` changes, as its refusal; none where none does. What
 * the migration changes is each table whose definition's digest in `snapshot` (tableDigests) is not the one the newest
 * generation records, a table it adds or drops among them, made for the snapshot the database stands at, every migrate installing the generation of its
 * target. A build of an older generation still running is a rollout not yet drained; the newest is the deployment's
 * own, which a migration moves past as every migration did before flights.
 */
export const blockedBy = (
	schema: string,
	snapshot: DeploySnapshot,
	target: CommittedFlights<unknown>,
	active: ReadonlyArray<ActiveGeneration>
): Option.Option<GenerationBlocked> => {
	const [first, ...rest] = active
	if (first === undefined) {
		return Option.none()
	}
	const newest = Arr.reduce(rest, first, (most, g) => (g.ordinal > most.ordinal ? g : most))
	const standing = new Map(
		Arr.map(newest.manifest.tables, (t) => [tableKey(t.table), t.digest] as const)
	)
	const targeted = new Map(
		Arr.map(tableDigests(snapshot.manifest.objects), (t) => [tableKey(t.table), t.digest] as const)
	)
	const changed = new Set(
		Arr.filter(
			Arr.dedupe([...standing.keys(), ...targeted.keys()]),
			(key) => standing.get(key) !== targeted.get(key)
		)
	)
	return Arr.findFirst(active, (g) =>
		g === newest || (target.kind === "generation" && g.generation === target.manifest.generation)
			? Option.none()
			: Option.map(
					Arr.findFirst(g.manifest.touches, (t) => changed.has(tableKey(t))),
					(t) =>
						new GenerationBlocked({
							schema,
							generation: g.generation,
							table: `${t.schema}.${t.name}`
						})
				)
	)
}

/** The stage of every statement of a flights transaction. */
const flightsStage: MigrationStage = { kind: "flights" }

/** A flights transaction's failure, the server's refusal of a statement as its own: FlightsFailed. */
const flightsFailed =
	(schema: string) =>
	(failure: Parameters<typeof decidingFailure>[0]): MigrateError<FlightsFailed> =>
		stopped(new FlightsFailed({ schema, failure: decidingFailure(failure) }))

/**
 * The target's generation installed (see the header), where it has one and `active` does not hold it: one transaction, under the
 * fence's ACCESS EXCLUSIVE, of flights.sql's statements and the generation's row. Its failure rolls it back whole.
 */
const installFlights = (
	session: MigrationSession,
	schema: string,
	flights: CommittedFlights<MigrationText>,
	active: ReadonlyArray<ActiveGeneration>
): Effect.Effect<void, MigrateError<FlightsFailed>> => {
	if (
		flights.kind === "none" ||
		Arr.some(active, (g) => g.generation === flights.manifest.generation)
	) {
		return Effect.void
	}
	const { manifest } = flights
	const statements = statementsOf(schema)
	return Effect.mapError(
		session.transaction(
			Arr.map(
				[
					oneShotStatement(statements.exclusive.text, []),
					...Arr.map(flights.statements, (sql) => oneShotStatement(sql, [])),
					oneShotStatement(
						statements.record.text,
						statements.record.bind({
							generation: textParam(manifest.generation),
							ordinal: countParam(
								1 + Arr.reduce(active, 0, (most, g) => Math.max(most, g.ordinal))
							),
							manifest: textParam(flights.manifestText)
						})
					)
				],
				(statement) => ({ stage: flightsStage, statement })
			)
		),
		flightsFailed(schema)
	)
}

/**
 * A function the writer owns, or one in an active generation's schema, as the catalog holds it: its schema, its name,
 * its identity arguments, its owner, whether it is a function and a definer, and its body's digest.
 */
interface OwnedFlight {
	readonly schema: string
	readonly fn: string
	readonly args: string
	readonly owner: string
	readonly routine: string
	readonly definer: string
	readonly body: string
}

/**
 * Every routine the role $1 owns, in any schema, and every routine of the schemas $2: its schema, its name, its identity
 * arguments, its owner, its kind, whether a definer, and its body's SHA-256, by schema, name and arguments.
 */
const ownedFlights: CatalogQuery<OwnedFlight> = (() => {
	const p = C.from("pg_proc", "p")
	const n = C.from("pg_namespace", "n")
	return {
		sql: emitCatalog(
			C.query(
				[
					C.asText(n.col("nspname")),
					C.asText(p.col("proname")),
					C.catalogCall("pg_get_function_identity_arguments", [p.col("oid")]),
					C.asText(C.catalogCall("pg_get_userbyid", [p.col("proowner")])),
					C.asText(p.col("prokind")),
					C.asText(p.col("prosecdef")),
					C.catalogCall("encode", [
						C.catalogCall("sha256", [
							C.catalogCall("convert_to", [p.col("prosrc"), C.text("UTF8")])
						]),
						C.text("hex")
					])
				],
				[C.inNamespace(p.item, n, p.col("pronamespace"))],
				[
					C.or([
						C.eq(
							C.asText(C.catalogCall("pg_get_userbyid", [p.col("proowner")])),
							C.param(1, "text")
						),
						C.any(C.asText(n.col("nspname")), C.arrayParam(2, "text"))
					])
				]
			)
		),
		what: "a routine of the writer's or of a generation's schema",
		row: ([schema, fn, args, owner, routine, definer, body]) =>
			schema === undefined ||
			fn === undefined ||
			args === undefined ||
			owner === undefined ||
			routine === undefined ||
			definer === undefined ||
			body === undefined
				? undefined
				: { schema, fn, args, owner, routine, definer, body }
	}
})()

/** The writer of the installation whose root level's schema is `snapshot`'s, as the cluster names it under `session`. */
const writerOf = (session: MigrationSession, snapshot: DeploySnapshot): string =>
	hashedRoleInSpace(
		session.installation.roles,
		identifierOf(identity.writer(admittedIdentifier<"schema">(levelsRoot(snapshot.levels).schema)))
	)

/**
 * The drift check of `schema`'s flights against its active generations `active` (see the header): each mismatch, a
 * function an active generation installs that the catalog does not hold once, a function, owned by the writer, a
 * definer, of its body; or a routine the writer owns, or in an active generation's schema, that none installs; each a
 * FlightsDrifted. A routine is its schema, name and identity arguments, so no overload of a flight's name passes as it.
 */
const checkFlights = Effect.fn("checkFlights")(function* (
	session: MigrationSession,
	schema: string,
	writer: string,
	active: ReadonlyArray<ActiveGeneration>
): Effect.fn.Return<void, MigrateError<GenerationsUnread | FlightsDrifted>> {
	const answers = yield* Effect.mapError(
		session.apart([
			oneShotStatement(ownedFlights.sql, [
				textParam(writer),
				textArrayParam(Arr.map(active, (g) => g.manifest.schema))
			])
		]),
		(failure) => stopped(new GenerationsUnread({ schema, failure }))
	)
	const owned = yield* apartRows(ownedFlights, sentAnswer(answers, 0)).pipe(
		Effect.fromResult,
		Effect.mapError((failure) => stopped(new GenerationsUnread({ schema, failure })))
	)
	const key = (s: string, fn: string): string => `${s.length}:${s}${fn}`
	const shown = (s: string, fn: string): string => `${s}.${fn}`
	const expected = new Map(
		Arr.flatMap(active, (g) =>
			Arr.map(g.manifest.functions, (f) => [key(g.manifest.schema, f.fn), f.body] as const)
		)
	)
	const held = new Map<string, Array<OwnedFlight>>()
	for (const o of owned) {
		held.getOrInsertComputed(key(o.schema, o.fn), () => []).push(o)
	}
	const mismatches = Arr.sort(
		[
			...Arr.flatMap(active, (g) =>
				Arr.flatMap(g.manifest.functions, (f) => {
					const name = shown(g.manifest.schema, f.fn)
					const routines = held.get(key(g.manifest.schema, f.fn)) ?? []
					const [o, ...more] = routines
					return o === undefined
						? [`missing ${name}`]
						: [
								...(more.length > 0
									? [
											`${name} is overloaded: ${Arr.join(
												Arr.map(routines, (r) => `(${r.args})`),
												", "
											)}`
										]
									: []),
								...(o.routine === "f" ? [] : [`${name} is no function`]),
								...(o.owner === writer ? [] : [`${name} is owned by ${o.owner}, not the writer`]),
								...(o.definer === "true" ? [] : [`${name} is no SECURITY DEFINER`]),
								...(o.body === f.body ? [] : [`${name} runs another body than its generation's`])
							]
				})
			),
			...Arr.flatMap(owned, (o) =>
				expected.has(key(o.schema, o.fn))
					? []
					: [
							`unexpected ${shown(o.schema, o.fn)}(${o.args}), a routine of the writer's or of an active generation's schema that no active generation installs`
						]
			)
		],
		Order.String
	)
	if (Arr.isReadonlyArrayNonEmpty(mismatches)) {
		return yield* stopped(new FlightsDrifted({ schema, mismatches }))
	}
})

/**
 * The installation of `target` after its folders applied: its generation installed (installFlights), then its flights
 * checked against its active generations, the target's among them (checkFlights).
 */
export const flightsAfter = Effect.fn("flightsAfter")(function* (
	session: MigrationSession,
	target: {
		readonly schema: string
		readonly snapshot: DeploySnapshot
		readonly flights: CommittedFlights<MigrationText>
	},
	active: ReadonlyArray<ActiveGeneration>
): Effect.fn.Return<void, MigrateError<FlightsFailed | GenerationsUnread | FlightsDrifted>> {
	yield* installFlights(session, target.schema, target.flights, active)
	const after = yield* readGenerations(session, target.schema)
	yield* checkFlights(session, target.schema, writerOf(session, target.snapshot), after)
})

/**
 * DROP SCHEMA of each of `schemas`, CASCADE, with every type and function a generation holds in it, as an uninstall
 * drops its schemas (sql/catalog.ts UninstallStatement `dropSchemas`): the migration identity owns each schema, so it
 * drops the writer's functions in it without acting as the writer.
 */
const dropSchemas = (schemas: Arr.NonEmptyReadonlyArray<string>): ReadonlyArray<BatchStatement> =>
	Arr.map(emitCatalogCommands({ kind: "dropSchemas", schemas }), (text) =>
		oneShotStatement(text, [])
	)

/** What a retire did to one schema: the generations it dropped and the ones it kept, each by id, in code point order. */
export interface RetireReport {
	readonly schema: string
	readonly dropped: ReadonlyArray<string>
	readonly kept: ReadonlyArray<string>
}

/** Each grant of `grants`, once, by its key (writerGrantKey). */
const grantsByKey = (grants: ReadonlyArray<WriterGrant>): ReadonlyMap<string, WriterGrant> =>
	new Map(Arr.map(grants, (g) => [writerGrantKey(g), g] as const))

/**
 * `grizzle retire --keep <keep>` over `targets` (see the header): under each schema's apply lock, its active generations
 * read; refused, dropping nothing, where a kept id is no schema's active generation, or where a schema would keep none of
 * its own; then, for each schema with any to drop, one transaction under the fence: each dropped generation's schema
 * dropped whole, each writer's grant no kept generation of the schema holds revoked, each dropped row deleted; then the
 * schema's flights checked against the generations kept.
 */
export const retireGenerations = Effect.fn("retireGenerations")(function* (input: {
	readonly connection: MigrationConnection
	readonly targets: ReadonlyArray<CommittedTarget>
	readonly keep: Arr.NonEmptyReadonlyArray<string>
}): Effect.fn.Return<ReadonlyArray<RetireReport>, MigrateError<RetireReason>, Scope.Scope> {
	const session = yield* openMigrationSession(input.connection)
	const [first, ...rest] = input.targets
	if (first === undefined) {
		return []
	}
	const step = yield* lockedStep(session, Arr.dedupe(Arr.map(input.targets, (t) => t.schema)), [
		generationsExist(first.schema),
		...Arr.map(rest, (t) => generationsExist(t.schema))
	])
	for (const lock of step.locks) {
		yield* Effect.fromResult(lockHeld(lock))
	}
	const read = yield* Effect.forEach(input.targets, (target, i) =>
		Effect.map(generationsFrom(session, target.schema, sentAnswer(step.answers, i)), (active) => ({
			target,
			active
		}))
	)
	const keep = new Set(input.keep)
	const known = new Set(Arr.flatMap(read, (r) => Arr.map(r.active, (g) => g.generation)))
	const unknown = Arr.filter(input.keep, (g) => !known.has(g))
	if (Arr.isReadonlyArrayNonEmpty(unknown)) {
		return yield* stopped(new RetireRefused({ fault: { kind: "unknown", generations: unknown } }))
	}
	for (const r of read) {
		if (
			Arr.isReadonlyArrayNonEmpty(r.active) &&
			!Arr.some(r.active, (g) => keep.has(g.generation))
		) {
			return yield* stopped(new RetireRefused({ fault: { kind: "none", schema: r.target.schema } }))
		}
	}
	const reports: Array<RetireReport> = []
	for (const { target, active } of read) {
		const kept = Arr.filter(active, (g) => keep.has(g.generation))
		const dropped = Arr.filter(active, (g) => !keep.has(g.generation))
		reports.push({
			schema: target.schema,
			dropped: Arr.sort(
				Arr.map(dropped, (g) => g.generation),
				Order.String
			),
			kept: Arr.sort(
				Arr.map(kept, (g) => g.generation),
				Order.String
			)
		})
		if (!Arr.isReadonlyArrayNonEmpty(dropped)) {
			continue
		}
		const filled = yield* Effect.fromResult(filledTarget(target, session.installation))
		const writer = writerOf(session, filled.snapshot)
		const held = grantsByKey([
			...writerStanding(admittedIdentifier<"schema">(levelsRoot(filled.snapshot.levels).schema)),
			...Arr.flatMap(kept, (g) => g.manifest.grants)
		])
		const revoked = Arr.filter(
			[...grantsByKey(Arr.flatMap(dropped, (g) => g.manifest.grants)).values()],
			(g) => !held.has(writerGrantKey(g))
		)
		const writerStem = dropped[0].manifest.writer
		const revokes = yield* Effect.fromResult(
			installationStatements(
				target.schema,
				Arr.map(revoked, (g) => printStatement(revokeOf(g, writerStem))),
				session.installation
			)
		)
		const statements = statementsOf(target.schema)
		yield* Effect.mapError(
			session.transaction(
				Arr.map(
					[
						oneShotStatement(statements.exclusive.text, []),
						...dropSchemas(Arr.map(dropped, (g) => g.manifest.schema)),
						...Arr.map(revokes, (sql) => oneShotStatement(sql, [])),
						...Arr.map(dropped, (g) =>
							oneShotStatement(
								statements.retire.text,
								statements.retire.bind({ generation: textParam(g.generation) })
							)
						)
					],
					(statement) => ({ stage: flightsStage, statement })
				)
			),
			flightsFailed(target.schema)
		)
		yield* checkFlights(session, target.schema, writer, kept)
	}
	return reports
}, Effect.scoped)
