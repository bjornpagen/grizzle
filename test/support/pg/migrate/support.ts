import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Gen } from "@bjornpagen/testing/gen"
import {
	Array as Arr,
	Cause,
	Effect,
	Exit,
	Formatter,
	Option,
	Order,
	pipe,
	Record as Rec,
	Redacted,
	Result,
	type Scope,
	String as Str
} from "effect"
import { applyOnSession, planOnSession, type SchemaApplyReport } from "#adapter/migrate/apply.ts"
import {
	type ApplyReason,
	DriftUnchecked,
	type MigrateError,
	type MigrateReason,
	type StatementFailure,
	stopped
} from "#adapter/migrate/errors.ts"
import {
	type CommittedTarget,
	committedInput,
	type FolderTexts,
	folderSource as parsedSource,
	type MigrationTarget
} from "#adapter/migrate/input.ts"
import {
	type MigrationConnection,
	type MigrationSession,
	openMigrationSession
} from "#adapter/migrate/session.ts"
import { oneShotStatement, sentAnswer } from "#adapter/wire/batch.ts"
import { identifierOf, type InstallationKey, type Part } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { Declarations } from "#compiler/deploy/diff/plan.ts"
import type { MigrationFolder } from "#compiler/deploy/render/folder.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { succeeded } from "#test/support/assert.ts"
import { checkInstalled, installedScope } from "#test/support/catalog/installed.ts"
import {
	type Catalog,
	type CatalogGrant,
	type CatalogMembership,
	type CatalogWorld,
	readCatalog,
	readCatalogWith
} from "#test/support/catalog/read.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { describedLogin, describedPlan } from "#test/support/generate-draft.ts"
import { isBookkeepingObject } from "#test/support/kernel/naming.ts"
import {
	draftCodes,
	fromEmpty,
	fromSnapshot,
	generate,
	type Previous,
	draftedAt
} from "#test/support/migrate/kit.ts"
import { type Decisions, review, takeEvery } from "#test/support/migrate/review.ts"
import { typedLiteralDesc } from "#test/support/oracle/gen/domain.ts"
import type { ValueFacts } from "#test/support/oracle/gen/facts.ts"
import type { FactSet } from "#test/support/oracle/install/load.ts"
import type { RealInstallPlan } from "#test/support/oracle/install/real.ts"
import { PropertyFailed } from "#test/support/oracle/runner.ts"
import {
	clusterConnection,
	migratingConnection,
	loginSignIn,
	type PgConnection,
	type SqlError
} from "#test/support/pg.ts"
import {
	aliasRenames,
	bothRenames,
	chosenRenames,
	codedFacts,
	declarationsAlong,
	noRenames,
	planOf,
	type Renames,
	rowsSql,
	type TracedVersion,
	typedValue,
	type GenVersion,
	versionLogins
} from "#test/support/pg/migrate-gen/support.ts"
import { testSql } from "#test/support/sql.ts"
import type { Credentials, RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate, type SubstrateShape } from "#test/support/substrate/substrate.ts"

import { regex } from "arkregex"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import { fieldText } from "#test/support/server-fields.ts"
import { paramText } from "#test/support/wire.ts"
/** The migration identity's connection to the substrate's database.
 *
 * Driving the real apply runner from the migrate tests.
 *
 * A test drafts its folders with `generateMigration` (through), has each reviewed by the one
 * reviewer as a Reviewer decides it, and applies them as `grizzle migrate` would: the
 * migration identity, the database owner, connects over verify-full TLS through the adapter's own connection path, and
 * the runner checks, runs, records and admits. A migrated catalog compares with a fresh install's through
 * `sameCatalog`: PostgreSQL's catalog of both as the test kernel reads it, never grizzle's own
 * snapshot. */
export const migrationConnection = (
	substrate: SubstrateShape,
	credentials: Credentials
): MigrationConnection =>
	migratingConnection(
		clusterConnection(
			substrate.cluster,
			substrate.database,
			credentials.password.pipe(Redacted.value, Redacted.make)
		),
		credentials.role,
		loginSignIn(substrate.cluster)
	)

/** A migration session as `credentials` in the substrate's database, verify-full against the substrate's cluster. */
export const openMigrator = (
	substrate: SubstrateShape,
	credentials: Credentials
): Effect.Effect<MigrationSession, MigrateError, Scope.Scope> =>
	openMigrationSession(migrationConnection(substrate, credentials))

/** The rows of one statement the test reads on the migration session, in a step of its own; the server's refusal fails. */
export const statementRows = (
	session: MigrationSession,
	sql: string,
	params: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<ReadonlyArray<string>>, StatementFailure> =>
	Effect.flatMap(
		session.apart([oneShotStatement(testSql(sql), Arr.map(params, paramText))]),
		(answers) =>
			sentAnswer(answers, 0).pipe(
				Result.map((outcome) => outcome.rows),
				Effect.fromResult
			)
	)

/** What a reviewer decides for a drafted folder (`Decisions`), and an edit of each reviewed file's text
 * afterwards, the file given by its name and text: a data step, or a review a test means to be wrong. `unedited`
 * edits nothing. */
export interface Reviewer {
	readonly decisions: (g: GenerateResult) => Decisions
	readonly edit: (file: { readonly name: string; readonly text: string }) => string
}

const unedited: Reviewer["edit"] = (file) => file.text

/** Every loss written, every placeholder given `value`, an SQL literal each of the folder's placeholders accepts. */
export const keeping = (value: string): Decisions => ({
	decide: takeEvery,
	value: () => value
})

/** Every loss written, '0' for every placeholder: an untyped literal every numeric and text type accepts. */
export const kept: Reviewer = { decisions: () => keeping("'0'"), edit: unedited }

/** A drafted folder reviewed, its texts as the command line reads them. */
export const reviewedSource = (g: GenerateResult, reviewer: Reviewer): FolderTexts => {
	const reviewed = review(g, reviewer.decisions(g))
	return {
		name: g.folder.name,
		metaText: g.folder.metaText,
		files: Arr.map(reviewed.files, (f) => ({
			name: f.name,
			text: chunked(reviewer.edit({ name: f.name, text: joined(f.text) }))
		}))
	}
}

/** A folder as written, a custom migration or a draft applied with its markers: its texts. */
export const writtenTexts = (folder: MigrationFolder): FolderTexts => ({
	name: folder.name,
	metaText: folder.metaText,
	files: folder.files
})

/**
 * A migrations directory as a test holds it: the snapshot it knows and every folder's texts, which a test edits as a
 * person edits the files.
 */
export interface TextTarget {
	readonly snapshot: DeploySnapshot
	readonly folders: ReadonlyArray<FolderTexts>
}

/** A directory's texts as `grizzle migrate` reads them, each folder parsed once (input.ts folderSource). */
export const parsedTarget = (t: TextTarget): MigrationTarget => ({
	snapshot: t.snapshot,
	folders: Arr.map(t.folders, parsedSource)
})

/** A directory's texts as `grizzle migrate` applies them, parsed once, offline (input.ts committedInput): a fault of
 * them fails the test, whose setup commits only what the parse proves. */
export const committedOf = (t: TextTarget): CommittedTarget =>
	succeeded(committedInput(parsedTarget(t)), "the committed files parse")

/** A further admission of the applied catalog, such as the installed-catalog checker, run on the migration session
 * after the runner's own drift check: each problem it finds the snapshot does not account for, in words. */
type FurtherAdmission = (
	session: MigrationSession,
	snapshot: DeploySnapshot
) => Effect.Effect<ReadonlyArray<string>, StatementFailure>

/** No further admission: the runner's own alone. */
export const noFurther: Option.Option<FurtherAdmission> = Option.none()

/** One schema's verdict on the session before anything runs, as `grizzle plan` states it (planOnSession). */
export const planned = (session: MigrationSession, t: TextTarget) =>
	Effect.gen(function* () {
		const target = yield* Effect.fromResult(committedInput(parsedTarget(t)))
		const [verdict] = yield* planOnSession(session, [target])
		return defined(verdict, "the plan states its one schema").verdict
	})

/** Applies one schema's folders on the session, then the further admission, any problem of which fails the test: no
 * drift fact of the runner's spells a problem only a test's admission finds. */
export const apply = (
	session: MigrationSession,
	t: TextTarget,
	further: Option.Option<FurtherAdmission>
): Effect.Effect<SchemaApplyReport, MigrateError<ApplyReason>> =>
	Effect.gen(function* () {
		const target = yield* Effect.fromResult(committedInput(parsedTarget(t)))
		const [report] = yield* applyOnSession(session, [target], noLockWait)
		assert.ok(report !== undefined, "the apply reports its one schema")
		const key = t.snapshot.key
		const problems = Option.isNone(further)
			? []
			: yield* Effect.mapError(further.value(session, t.snapshot), (failure) =>
					stopped(new DriftUnchecked({ key, failure }))
				)
		assert.deepEqual(
			problems,
			[],
			`the further admission admits the catalog of installation ${key}`
		)
		return report
	})

/** The installed-catalog checker over the catalog the apply reached, against the
 * scope of `installation` at the target snapshot: every apply a suite makes leaves the posture every installation
 * holds. The checker reads on the harness's connection `harness`, never on the migration session: the apply has
 * committed, so any session sees the catalog it reached, and the oracle's SQL never runs under the session settings
 * the subject runs under, nor through grizzle's wire. A harness that cannot read fails the test. */
export const checkedAdmission = (
	installation: Installation,
	harness: PgConnection
): Option.Option<FurtherAdmission> =>
	Option.some((_session: MigrationSession, snapshot: DeploySnapshot) =>
		Effect.gen(function* () {
			const installed = yield* Effect.orDie(
				readCatalogWith((sql, params) => harness.queryValues(sql, params), snapshot.key, [
					snapshot.levels[0].schema,
					...Arr.filter(
						Arr.map(snapshot.levels, (l) => l.schema),
						(s) => s !== snapshot.levels[0].schema
					)
				])
			)
			assert.ok(
				installed.kind === "present",
				`the applied schema ${snapshot.levels[0].schema} is absent`
			)
			return Arr.map(
				checkInstalled(installed.catalog, installedScope(installation, snapshot)),
				(problem) => `installed-catalog checker: ${Formatter.format(problem)}`
			)
		})
	)

/** The MigrateError an apply fails with; a success or a defect fails the test. */
export const refusal = <A, R extends MigrateReason>(
	effect: Effect.Effect<A, MigrateError<R>>
): Effect.Effect<MigrateError<R>> =>
	effect.pipe(
		Effect.exit,
		Effect.map((exit) => {
			if (Exit.isSuccess(exit)) {
				assert.fail("expected the apply to fail with MigrateError, but it succeeded")
			}
			const error = Cause.findError(exit.cause)
			if (Result.isFailure(error)) {
				assert.fail(`expected a MigrateError failure, got ${Cause.pretty(exit.cause)}`)
			}
			return error.success
		})
	)

/**
 * The laws a migration's refusal names: migrate's reading of the refused constraint through its folder's laws, every
 * law it serves (a StatementFailed's or a FileCommitRefused's `laws`, apply.ts brokenLaws), or, for a violation check,
 * which raises integrity_constraint_violation under the law's identity itself and which brokenLaws leaves unnamed, that
 * identity, as the backfill's check of a key its derivations rely on does (deploy/diff/backfill.ts keyChecks) before any
 * of them runs; none for any other failure.
 */
export const migrationRefusedLaws = (failure: MigrateError): ReadonlyArray<string> => {
	const reason = failure.reason
	if (reason._tag === "FileCommitRefused") {
		return reason.laws
	}
	if (reason._tag !== "StatementFailed") {
		return []
	}
	return Arr.isReadonlyArrayNonEmpty(reason.laws)
		? reason.laws
		: reason.failure._tag === "ServerError" &&
			  reason.failure.sqlstate === sqlstates.integrityConstraintViolation
			? Option.toArray(Option.fromUndefinedOr(fieldText(reason.failure.constraint)))
			: []
}

/** The folder a migration's refusal names, none for any other failure. */
export const refusedIn = (failure: MigrateError): Option.Option<string> => {
	const reason = failure.reason
	return reason._tag === "StatementFailed" || reason._tag === "FileCommitRefused"
		? Option.some(reason.folder)
		: Option.none()
}

/** The definitions readCatalog does not record, with the schema name replaced by `S`: every function's
 * pg_get_functiondef, every non-internal trigger's pg_get_triggerdef (its events and UPDATE OF columns) and every
 * materialized view's pg_get_viewdef, by kind and name, in the installation's levels and its internals schema; the migrations ledger's guard trigger, which only a migrated
 * installation holds, left out. */
const definitions = (
	s: RawSession,
	installation: Installation,
	abstract: (text: string) => string
) => {
	const schema = installation.names.schema
	return Effect.map(
		s.values(
			`SELECT d.kind, d.name, d.def, d.relation FROM (
	SELECT 'function' AS kind, p.proname::text AS name, pg_catalog.pg_get_functiondef(p.oid) AS def, '' AS relation
	FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
	WHERE n.nspname = ANY($1::text[])
	UNION ALL
	SELECT 'trigger', c.relname::text || '.' || t.tgname::text, pg_catalog.pg_get_triggerdef(t.oid), c.relname::text
	FROM pg_catalog.pg_trigger AS t JOIN pg_catalog.pg_class AS c ON c.oid = t.tgrelid
	JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
	WHERE n.nspname = ANY($1::text[]) AND NOT t.tgisinternal
	UNION ALL
	SELECT 'view', c.relname::text, pg_catalog.pg_get_viewdef(c.oid), c.relname::text
	FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
	WHERE n.nspname = ANY($1::text[]) AND c.relkind = 'm'
) AS d ORDER BY d.kind COLLATE "C", d.name COLLATE "C"`,
			[[...Arr.map(installation.names.levels, identifierOf), schema]]
		),
		(rows) =>
			Arr.sort(
				Arr.map(
					Arr.filter(
						rows,
						([kind, , , relation]) =>
							kind !== "trigger" || !isBookkeepingObject(schema, String(relation))
					),
					([kind, name, def]) => Arr.map([kind, name, def], (v) => abstract(String(v)))
				),
				byKindAndName
			)
	)
}

/** Definitions by their kind, then by their name: a definition's first two texts. */
const byKindAndName: Order.Order<ReadonlyArray<string>> = Order.combine(
	Order.mapInput(Order.String, (d: ReadonlyArray<string>) => d[0] ?? ""),
	Order.mapInput(Order.String, (d: ReadonlyArray<string>) => d[1] ?? "")
)

/**
 * Every name an installation minted under one of its levels' schema identities whose spelling depends on it, as the
 * text that names it under any schemas. A hashed name (a filter function's or a key probe's, whose stem and digest both
 * carry the installation) names one object of the whole installation (core/identity.ts censusOf), so it maps through
 * the identity it was minted from, to that identity's parts with each level they carry as the level's placeholder,
 * read off the naming door's identities, never off its spelling: a level is carried as its identity, which a hashed
 * object of the level nests (a filter function's, a key probe's), or as its schema's installed identifier, which the
 * installation's roles in the cluster are minted from (the live source's, the function owner's: core/identity.ts
 * installationRoleOf). A readable name is its own label: it spells its identity, and one spelling
 * may name several objects, so the identifier of the level's schema it starts with is the one placeholder, the level's
 * by its depth, as is each level's display, which its hashed objects' comments hold. A login's or a role's PostgreSQL
 * role is `<key>__<name>` (core/identity.ts roleStemText), so its key-led lead, `<key>__`, is the key's placeholder:
 * each side's roles map through that side's own key, the rest of the name kept as it is. A role's view is named by its relation's declared name alone, the same under any
 * schema, so it is no such name.
 */
export const installationAbstraction = (installation: Installation): ((text: string) => string) => {
	const markLead = "\u0000"
	const placeholder = (depth: number): string => `${markLead}${depth === 0 ? "" : String(depth)}`
	const levels = Arr.map(installation.names.levels, (at, depth) => ({
		at,
		mark: placeholder(depth)
	}))
	const byIdentity = new Map<string, string>(
		Arr.map(levels, ({ at, mark }) => [at.canonical, mark])
	)
	/** The installation's key, a plain part of the identities minted from it alone (its internals schema, its function
	 * owner, its live source), by its own placeholder, so two installations under two keys read alike. */
	const key = installation.names.key
	const keyMark = `${markLead}key`
	const byIdentifier = new Map<string, string>([
		...Arr.map(levels, ({ at, mark }) => [at.identifier, mark] as const),
		[key, keyMark]
	])
	/** `part` with each level it carries as the level's placeholder and every other part as itself, a text by its length
	 * and its characters as an identity's canonical encoding spells one, so two parts read alike exactly when they are
	 * equal but for their levels. */
	const abstracted = (part: Part): string => {
		if (typeof part === "string") {
			return byIdentifier.get(part) ?? `${part.length}:${part}`
		}
		if ("canonical" in part) {
			return (
				byIdentity.get(part.canonical) ??
				`${part.kind}(${Arr.join(Arr.map(part.parts, abstracted), ",")})`
			)
		}
		return `[${Arr.join(Arr.map(part, abstracted), ",")}]`
	}
	const hashed = new Map<string, string>()
	for (const i of installation.identities) {
		const label = abstracted(i)
		if (i.form === "hashed" && Str.includes(markLead)(label)) {
			hashed.set(i.identifier, label)
		}
	}
	/** The internals schema as a key lock's text leads with it, its length in characters and its name
	 * (write/borrow/lock.ts), which two installations under names of different lengths spell apart in every key lock's
	 * text. */
	const internals = installation.names.schema
	const root = Arr.headNonEmpty(levels).mark
	/** The key as an installation-local lock text spells it (write/borrow/lock.ts): its length in characters and the key
	 * together, one token, so two installations under keys of different lengths read alike there and nowhere else. */
	const spelledKey = `${key.length}:${key}`
	const spelledMark = `${keyMark}:spelled`
	const entries: ReadonlyArray<readonly [string, string]> = [
		[`${internals.length}:${internals}`, `${root}:internals`],
		[spelledKey, spelledMark],
		[internals, `${keyMark}:internals`],
		[`${key}__`, `${keyMark}__`],
		...hashed,
		...Arr.map(levels, ({ at, mark }) => [at.identifier, mark] as const),
		...Arr.map(levels, ({ at, mark }) => [at.display, mark] as const)
	]
	/** Longest first: a hashed name spells its level's identifier in its stem, and a level's spells the root's. */
	const names = Arr.sort(
		entries,
		Order.flip(Order.mapInput(Order.Number, (entry: readonly [string, string]) => entry[0].length))
	)
	return (text) => Arr.reduce(names, text, (t, [from, to]) => Str.replaceAll(from, to)(t))
}

/**
 * How one list of the catalog compares between two installations, each list its objects hold listed too (Lists): by its
 * keys, `by`, read once its names are abstracted (installationAbstraction), a set (`set`); or by none, which keeps the
 * order readCatalog reads it in, the sort being stable, where that order means something (`sequence`): the levels root
 * first, a view's and a key's columns by their positions, a function's settings and a view's options as their
 * statements state them. readCatalog orders every set by its objects' installed names, and an installation-scoped
 * hashed name's stem and digest differ from one installation to the next, so the order of the installed names is no
 * order between two installations (core/identity.ts compareIdentities): a role's world lists its views' instances, each
 * hashed (core/identity.ts roleViewInstance), in one order under one schema and in another under the next.
 */
interface Listing<A> {
	readonly by: ReadonlyArray<(item: A) => string>
	readonly lists: Lists<A>
}

/**
 * The listing (Listing) of each list an object of the catalog holds: of every field of `A` whose value is a list, so a
 * list readCatalog reads anew compares only once its order is stated. A name holds none.
 */
type Lists<A> = A extends string
	? Readonly<Record<string, never>>
	: {
			readonly [
				Field in keyof A as A[Field] extends ReadonlyArray<unknown> ? Field : never
			]: A[Field] extends ReadonlyArray<infer Item> ? Listing<Item> : never
		}

/** A set, by `by` (Listing). */
const set = <A>(
	by: Arr.NonEmptyReadonlyArray<(item: A) => string>,
	lists: Lists<A>
): Listing<A> => ({ by, lists })

/** A sequence, by no key (Listing). */
const sequence = <A>(lists: Lists<A>): Listing<A> => ({ by: [], lists })

/** Names, a set of them: a schema's functions and types, a rule's or a body's calls, a role's settings and roles. */
const names: Listing<string> = set([(name) => name], {})

/**
 * An ACL's grants, a set by grantee and privilege: an ACL lists its grantees in the order they were granted, which a
 * migration that revokes and grants a role's privileges again changes, and readCatalog orders a grant list by
 * privilege alone.
 */
const grantList: Listing<CatalogGrant> = set([(g) => g.grantee, (g) => g.privilege], {})

/** One side of a role's memberships, a set by the other role. */
const memberships: Listing<CatalogMembership> = set([(m) => m.role], {})

/** The schemas of views (CatalogWorld), the roles' worlds or the levels' schemas of whole views, each by name. */
const views: Listing<CatalogWorld> = set([(w) => w.name], {
	grants: grantList,
	relations: set([(r) => r.name], {
		options: sequence({}),
		grants: grantList,
		columns: sequence({}),
		calls: names
	}),
	functions: names,
	types: names
})

/**
 * How each list of the catalog compares (Listing): a table's columns by name, since a column a migration adds comes
 * after the others, where a fresh install declares it in its place, and grizzle states no column order (`keys` columns
 * by name too); the functions by name, then by arguments, which tell overloads of one name apart; the triggers by table
 * and name, then by definition, since PostgreSQL's internal foreign-key triggers on one table share a name once their
 * OIDs are left out, and differ by the table their foreign key is on; the default ACLs by role, schema (none first) and
 * object type.
 */
const catalogLists: Lists<Catalog> = {
	levels: sequence({}),
	schemaGrants: grantList,
	internalsGrants: grantList,
	tables: set([(t) => t.name], {
		columns: set([(c) => c.name], {}),
		constraints: set([(k) => k.name], { columns: sequence({}), referencedColumns: sequence({}) }),
		grants: grantList,
		columnGrants: set([(g) => g.column, (g) => g.grantee, (g) => g.privilege], {})
	}),
	indexes: set([(x) => x.name], { columns: sequence({}) }),
	domains: set([(d) => d.name], {
		constraints: set([(k) => k.name], { calls: names }),
		grants: grantList
	}),
	sequences: set([(s) => s.name], { grants: grantList }),
	functions: set([(f) => f.name, (f) => f.args], {
		config: sequence({}),
		grants: grantList,
		calls: names
	}),
	triggers: set([(t) => t.table, (t) => t.name, (t) => t.definition], { columns: names }),
	statistics: set([(s) => s.name], { columns: names, kinds: names }),
	policies: set([(p) => p.table, (p) => p.name], { roles: names }),
	roles: set([(r) => r.name], {
		config: names,
		databaseConfig: names,
		memberOf: memberships,
		members: memberships,
		inherits: names
	}),
	worlds: views,
	wholes: views,
	foreignGrants: set([(g) => g.schema, (g) => g.grantee, (g) => g.privilege], {}),
	defaultAcls: set(
		[(d) => d.role, (d) => Option.getOrElse(d.schema, () => ""), (d) => d.objectType],
		{ grants: grantList }
	),
	otherTypes: names,
	publishedTables: set([(p) => p.publication, (p) => p.schema, (p) => p.table], {})
}

/** `items` as `listing` states (Listing), by its keys read under `text`, every list each holds listed in turn. */
const listed = <A>(
	items: ReadonlyArray<A>,
	listing: Listing<A>,
	text: (value: string) => string
): ReadonlyArray<A> =>
	Arr.sort(
		Arr.map(items, (item) => holding(item, listing.lists, text)),
		Order.combineAll(
			Arr.map(listing.by, (key) => Order.mapInput(Order.String, (item: A) => text(key(item))))
		)
	)

/** `item` with each list it holds listed as `lists` states (Lists), each key read under `text`. */
const holding = <A>(item: A, lists: Lists<A>, text: (value: string) => string): A =>
	Arr.reduce(
		Rec.toEntries(trusted<Readonly<Record<string, Listing<unknown>>>>(lists)),
		item,
		(held, [field, listing]) => {
			const fields = trusted<Readonly<Record<string, unknown>>>(held)
			return trusted<A>({
				...fields,
				[field]: listed(trusted<ReadonlyArray<unknown>>(fields[field]), listing, text)
			})
		}
	)

/** A catalog with its installation abstracted (installationAbstraction), so two installations under different names
 * compare, without the migrations ledger, its file name domain and its guard trigger, which only a migrated
 * installation holds (kernel/naming.ts isBookkeepingObject), and without the ledger the live source's publication
 * publishes beside the relations (deploy/ledger/ledger.ts ledgerPublished), which a fresh install leaves aside like
 * the ledger itself, with each of its lists as catalogLists states. Every other name is compared as it is, since no
 * name has a history. */
const comparable = (
	catalog: Catalog,
	schema: string,
	abstract: (text: string) => string
): { readonly [Part in keyof Catalog]: unknown } => {
	/** Every name and text of the catalog with the schema's name replaced, and PostgreSQL's internal foreign-key triggers
	 * without the OID it names them by. */
	const text = (value: string): string =>
		pipe(
			abstract(value),
			Str.replace(regex("RI_ConstraintTrigger_([ac])_[0-9]+", "g"), "RI_ConstraintTrigger_$1")
		)
	const normal = (value: unknown): unknown => {
		if (typeof value === "string") {
			return text(value)
		}
		if (Arr.isArray(value)) {
			return Arr.map(value, normal)
		}
		if (typeof value !== "object" || value === null) {
			return value
		}
		return Rec.fromEntries(Arr.map(Rec.toEntries(value), ([k, v]) => [text(k), normal(v)]))
	}
	const aside: Catalog = {
		...catalog,
		tables: Arr.filter(catalog.tables, (t) => !isBookkeepingObject(schema, t.name)),
		indexes: Arr.filter(catalog.indexes, (x) => !isBookkeepingObject(schema, x.name)),
		domains: Arr.filter(catalog.domains, (d) => !isBookkeepingObject(schema, d.name)),
		triggers: Arr.filter(catalog.triggers, (t) => !isBookkeepingObject(schema, t.table)),
		publishedTables: Arr.filter(
			catalog.publishedTables,
			(p) => !isBookkeepingObject(schema, p.table)
		)
	}
	return trusted(normal(holding(aside, catalogLists, text)))
}

/** The catalog of every level's schema an installation reached: its absence is a defect of the test. */
const presentCatalog = (installation: Installation) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const installed = yield* readCatalog(
			substrate.admin,
			installation.names.key,
			mapNonEmpty(installation.names.levels, identifierOf)
		)
		if (installed.kind === "absent") {
			return yield* Effect.die(new Error(`the schema ${installed.schema} is absent`))
		}
		return installed.catalog
	})

/**
 * An installation's catalog as two installations of one schema are compared (sameCatalog): every part of it the ledger
 * aside, ordered and with its names replaced under its own installation abstraction (comparable), and its definitions
 * (definitions). It holds no name of its installation's own, so it is the same image under any allocated name: a fresh
 * install's, read once, stands for every fresh install of the same installation (install-migrate.ts freshCatalog).
 */
export interface CatalogImage {
	readonly parts: { readonly [Part in keyof Catalog]: unknown }
	readonly definitions: ReadonlyArray<ReadonlyArray<string>>
}

/** `installation`'s catalog image (CatalogImage), its definitions read on the session `s`. */
const imageOn = (
	s: RawSession,
	installation: Installation
): Effect.Effect<CatalogImage, SqlError, Substrate> =>
	Effect.gen(function* () {
		const abstract = installationAbstraction(installation)
		const catalog = yield* presentCatalog(installation)
		return {
			parts: comparable(catalog, installation.names.schema, abstract),
			definitions: yield* definitions(s, installation, abstract)
		}
	})

/** `installation`'s catalog image (CatalogImage), its definitions read on an owner session of its own. */
export const catalogImage = (
	installation: Installation
): Effect.Effect<CatalogImage, SqlError, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const s = yield* substrate.session({
			...ownerSession(),
			label: `definitions of ${installation.names.schema}`
		})
		return yield* imageOn(s, installation)
	}).pipe(Effect.scoped)

/**
 * Asserts that two catalog images are one (CatalogImage), part by part and then their definitions: `actual`, such as a
 * migrated schema's, against `expected`, such as a fresh install's of the same version.
 */
export const sameImage = (actual: CatalogImage, expected: CatalogImage, what: string): void => {
	for (const part of Rec.keys(expected.parts)) {
		assert.deepEqual(actual.parts[part], expected.parts[part], `${what}: catalog ${part}`)
	}
	assert.deepEqual(actual.definitions, expected.definitions, `${what}: definitions`)
}

/**
 * Asserts that two installations of one schema hold one catalog, its definitions included, the ledger aside: their
 * catalog images (CatalogImage), each under its own installation abstraction (installationAbstraction), `actual`, such
 * as a migrated schema, against `expected`, such as a fresh install of the same version.
 */
export const sameCatalog = (
	actual: Installation,
	expected: Installation,
	what: string
): Effect.Effect<void, SqlError, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const s = yield* substrate.session({ ...ownerSession(), label: `definitions ${what}` })
		const expectedImage = yield* imageOn(s, expected)
		const actualImage = yield* imageOn(s, actual)
		sameImage(actualImage, expectedImage, what)
	}).pipe(Effect.scoped)

/** The renames the carry model carries: every alias, and the path's renames when the draft declares them. */
export const carried = (from: TracedVersion, to: TracedVersion, choose: boolean): Renames => {
	const declared = choose ? chosenRenames(from, to) : noRenames
	return bothRenames(aliasRenames(from, to, declared), declared)
}

/** One drafted step: its snapshot, and its folder as the reviewer left it, none when the step changes nothing. */
interface Step {
	readonly generated: GenerateResult
	readonly files: ReadonlyArray<{ readonly name: string; readonly text: TextChunks }>
	/** The installation the step drafts, compiled as `grizzle generate` compiles it. */

	readonly installation: Installation
}

/**
 * The complete installation of a version under `schema`, drafted from `previous` under `declared`, with its worlds, its
 * logins' served workload certified: as `grizzle generate` installs it from the version's descriptions
 * (generate-draft.ts describedPlan), under the codes generate drafts from `previous` (draftCodes).
 */
const installationOf = (
	version: GenVersion,
	key: InstallationKey,
	previous: Previous,
	declared: Declarations
): Installation =>
	Effect.runSync(
		describedPlan(
			version.desc,
			Arr.map(versionLogins(version), describedLogin),
			key,
			succeeded(draftCodes(version.desc, previous, declared))
		)
	).installation

/**
 * The steps of `versions` into `schema`, each drafted from the snapshot before under the renames and drops it declares
 * (`--rename`, `--drop`: declarationsAlong), the path's renames declared when `choose` and every removal declared
 * a drop otherwise, and reviewed with every loss written. Nothing is guessed, so every review is expressible; a draft
 * refused is a failure of the property.
 */
export const drafted = (
	versions: ReadonlyArray<TracedVersion>,
	key: InstallationKey,
	choose: boolean
): Result.Result<ReadonlyArray<Step>, PropertyFailed> => {
	const steps: Array<Step> = []
	let previous: Previous = fromEmpty
	for (const [i, step] of versions.entries()) {
		const prior = versions[i - 1] ?? step
		const declared = declarationsAlong(prior, step, choose && i > 0)
		const installation = installationOf(step.version, key, previous, declared)
		const g = generate({
			previous,
			installation,
			name: `step_${i + 1}`,
			ordinal: draftedAt(i + 1),
			declared
		})
		if (!g.ok) {
			return Result.fail(
				new PropertyFailed({ report: `step ${i + 1} is refused: ${g.error.message}` })
			)
		}
		previous = fromSnapshot(g.value.snapshot)
		const after = planOf(step.version, key)
		const reviewed = review(g.value, {
			decide: takeEvery,
			value: typedValue({ plan: after, version: step.version })
		})
		steps.push({ generated: g.value, files: reviewed.files, installation })
	}
	return Result.succeed(steps)
}

/** The migrations directory as of step `i`: every folder up to it that changes something, as its reviewer left it. */
export const directory = (steps: ReadonlyArray<Step>, i: number): TextTarget => {
	const step = steps[i]
	if (step === undefined) {
		throw new Error(`no step ${i}`)
	}
	return {
		snapshot: step.generated.snapshot,
		folders: Arr.map(
			Arr.filter(steps.slice(0, i + 1), (s) => s.generated.change !== "none"),
			({ generated: { folder }, files }) => ({
				name: folder.name,
				metaText: folder.metaText,
				files
			})
		)
	}
}

/** A version's facts as the loader's records, with the coded pair's fixed rows when the path draws it. */
export const factSetOf = (v: GenVersion, facts: ValueFacts): FactSet => ({
	...factRowsOf(v, facts),
	...fixturesOf(v)
})

/** The coded pair's fixed rows, where the version holds the pair: the rows its installation is given once, where the
 * pair is first installed. */
export const fixturesOf = (v: GenVersion): FactSet =>
	v.extras.coded.kind === "present" ? codedFacts : {}

/** A version's facts as the loader's records, its fixtures (fixturesOf) aside: what one write adds. */
export const factRowsOf = (v: GenVersion, facts: ValueFacts): FactSet => {
	const out: Record<string, ReadonlyArray<Readonly<Record<string, unknown>>>> = {}
	for (const r of v.schema.relations) {
		out[r.name] = Arr.map(facts[r.name] ?? [], (row) =>
			Rec.fromEntries(
				Arr.map(r.columns, (c, k) => {
					const value = row[k]
					if (value === undefined) {
						throw new Error(`a fact of ${r.name} without its field ${c.name}`)
					}
					return [c.name, typedLiteralDesc(value, c.type)]
				})
			)
		)
	}
	return out
}

/** The rows of a version's relations, by relation, each a multiset in a canonical order (`rowsSql`), as PostgreSQL reads
 * them. */
export const storedRowsOf = (
	session: MigrationSession,
	plan: RealInstallPlan,
	v: GenVersion,
	schema: string
): Effect.Effect<
	Readonly<Record<string, ReadonlyArray<ReadonlyArray<string>>>>,
	StatementFailure
> =>
	Effect.gen(function* () {
		const out: Record<string, ReadonlyArray<ReadonlyArray<string>>> = {}
		for (const [key, sql] of rowsSql(plan, v, schema)) {
			const rows = yield* statementRows(session, sql, [])
			out[key] = Arr.sort(rows, Arr.makeOrder(Order.String))
		}
		return out
	})

/**
 * A required situation and the generator that constructs a case reaching it: what a search's generator draws in place
 * of its plain one when the case's turn aims at the situation (explore's `aimed`), the case it runs, prints and keeps.
 */
export type Aim<A, F extends string> = readonly [situation: F, reaching: Gen<A>]
