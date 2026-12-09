import { inspect } from "node:util"
import { type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined, nonEmpty } from "@bjornpagen/testing/assert"
import type { Content } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, Path, Record as Rec, Redacted, Result, type Scope } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { applyOnSession, type SchemaApplyReport } from "#adapter/migrate/apply.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import { committedInput, type FolderTexts, folderSource } from "#adapter/migrate/input.ts"
import { migrationSession } from "#adapter/migrate/session.ts"
import { served as servedLogin } from "#adapter/served/served.ts"
import { roleNameOf } from "#adapter/served/served.ts"
import type { Installations } from "#adapter/types/config.ts"
import { resolveConfig } from "#cli/config.ts"
import { draftSchemaUnder, eachServedFile } from "#cli/generate.ts"
import { type CompiledSchema, compileSchema, loadedWith } from "#cli/installations.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import { type Identity, identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { Declarations, MigrationPlan } from "#compiler/deploy/diff/plan.ts"
import { type DraftedFolder, folderName } from "#compiler/deploy/render/folder.ts"
import type {
	ChangedDraft,
	GenerateResult,
	UnchangedDraft
} from "#compiler/deploy/render/generate.ts"
import { emptySnapshot } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot, PriorSnapshot } from "#compiler/deploy/snapshot/types.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { LoginDesc, RoleDesc } from "#compiler/ir/desc.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { InstallExtension } from "#compiler/physical/install/extension.ts"
import type { AnySchema } from "#compiler/public/schema.ts"
import type { AnyLogin, AnyRole } from "#compiler/types/schema/world.ts"
import { defineConfig } from "#index.ts"
import {
	type AmbientOwner,
	type AmbientSession,
	ambientOwner,
	templateAmbientOwner
} from "#test/support/ambient.ts"
import { succeeded } from "#test/support/assert.ts"
import { checkInstallation } from "#test/support/catalog/installed.ts"
import { chunked, joined, jsonOf } from "#test/support/chunked.ts"
import { type FixtureSchema, filledSql } from "#test/support/compile.ts"
import { paths, repoRoot } from "#test/support/files.ts"
import { asCompiler, installedPlan, keptHistory } from "#test/support/generate-draft.ts"
import { namesOf, parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	draftCodes,
	draftedAt,
	fromEmpty,
	fromSnapshot,
	generate,
	noDeclarations,
	parsedMigrationName,
	type Previous,
	asChange
} from "#test/support/migrate/kit.ts"
import {
	type Decisions,
	type Placeholder,
	review,
	takeEvery
} from "#test/support/migrate/review.ts"
import { type FactSet, factStatements, loadFacts } from "#test/support/oracle/install/load.ts"
import {
	type InstallCompile,
	planRealInstall,
	type RealInstallPlan
} from "#test/support/oracle/install/real.ts"
import { transaction } from "#test/support/oracle/install/transaction.ts"
import { clusterSignIns, loginPassword, type SqlError, wireSession } from "#test/support/pg.ts"
import { offlineOwner } from "#test/support/pg/cli/support.ts"
import { type CatalogImage, catalogImage, sameImage } from "#test/support/pg/migrate/support.ts"
import { schemaDescIn } from "#test/support/policy.ts"
import type { BudgetedCluster } from "#test/support/substrate/budget.ts"
import type { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import type { TemplateNames } from "#test/support/substrate/names.ts"
import { installationGroup, replaceRows } from "#test/support/substrate/replace.ts"
import type { Credentials, SubstrateWorld } from "#test/support/substrate/session.ts"
import {
	type TemplateBinding,
	installTemplate,
	Substrate,
	type SubstrateTemplate
} from "#test/support/substrate/substrate.ts"

import { silentPhases } from "#compiler/core/phase.ts"
import { templateNeedBudget } from "#test/support/budgets.ts"
/**
 * Installing a compiled schema into the test file's database through its migrations.
 *
 * A schema is installed the way a deployment installs it: `grizzle generate` drafts its first migration from the empty
 * snapshot, and `grizzle migrate` runs that folder as the migration identity, which owns the schema. In order:
 *
 * 1. The name. The substrate allocates a unique schema name, because login and world roles are cluster-wide and every
 *    pg and schedules file instantiates its fixtures afresh, and the schema is installed under the identity the naming
 *    door mints from it (Installed.schema is that identity's identifier). A test opens the installation through the
 *    schema rebuilt under the allocated name itself (Installed.declared) from the same relations, functions and
 *    statements (installed.ts rebuild): the installed schema but for its declared name, whose only physical consequence
 *    is the PostgreSQL schema.
 * 2. The installation. The schema compiles complete, as `grizzle generate` composes it (physical/complete.ts): the
 *    residual laws, the caller's extensions, the derived relations, and the refined constants' validation every
 *    installation carries. The oracle's view of the installation (oracle/install/real.ts) is what loads facts and names
 *    the lowerings' physical objects.
 * 3. The migration. generateMigration drafts the folder from the empty snapshot, and the real
 *    apply runner (packages/grizzle/src/adapter/migrate) runs it on a migration session of the installation's owner
 *    login over verify-full TLS (a test helper's connection, see applyFolders), which acts as the substrate's owner
 *    under the ambient session the caller gives (test/support/ambient.ts AmbientOwner): the ledger is absent, so the
 *    database is at the empty snapshot, the first Prepare file creates the schema and its ledger, every file records its
 *    row in its own transaction, and the drift check after it refuses any drift. A history of versions
 *    (installMigratedThrough) drafts each later version's folder from the snapshot the one before it reached, and the
 *    runner applies each in turn; a generated history (installGeneratedThrough) drafts each as `grizzle generate` does,
 *    with its logins' served files, and applies its later versions when the test says.
 * 4. The equality check. The migration must install the catalog the fresh-install compiler's script of the same
 *    installation installs, the ledger aside: the two paths must produce identical catalogs. A history's last version
 *    and a template's build are compared in full (expectFreshCatalog): the script runs under another allocated name and
 *    the two catalogs, function bodies, trigger events and view queries included, must be equal
 *    (test/support/pg/migrate/support.ts sameCatalog), PostgreSQL's catalog the judge, never the statements' text. A
 *    first version installed for a case alone (installGenerated) is the generated first migration test/pg/migrate's
 *    worked examples hold to the fresh install (fixtures.test.ts), so the case compares nothing.
 * 5. The snapshot. The generated snapshot, of the schema rebuilt under the allocated name, stands for the committed
 *    `migrations/<schema>/snapshot.json` the application knows: a layer is given its JSON value (snapshot-json.ts
 *    snapshotValue), as an application's import of the file, and a Db opened on it, of a schema value of that name or
 *    of a level below it, admits the database against it.
 * 6. Logins. An installation with logins is drafted as `grizzle generate` drafts it (generatedDraft), with the logins
 *    the caller gives over the schema built under the allocated name, its served workload's grants, certificates,
 *    carriers, calls and fences among it, and each login's served file: no other draft carries a login (draftVersion
 *    drafts none). Every login role gets a password through the substrate, so a test logs in as it over verify-full
 *    TLS exactly as a grizzle connection or a psql writer would, and takes on a role of it per transaction or session;
 *    the substrate's schema finalizer drops the schema and its roles.
 * 7. The posture. The installed-catalog checker (test/support/catalog checkInstallation) judges the catalog the
 *    migration reached against its installation: worlds, policies, filter and advance functions, grants, memberships
 *    and login defaults, so every suite's installation holds the posture whatever the suite tests. An installation in
 *    another database (installMigratedIn) is the first one's copy, judged with it.
 */
export interface Installed {
	/**
	 * The initialised cluster of the substrate it was migrated in, with its file's budget: the CA its logins'
	 * connections verify, and the permits each of them draws.
	 */
	readonly cluster: BudgetedCluster
	/** The substrate database the installation was migrated in. */
	readonly database: string
	/** The PostgreSQL schema the installation lives in: the identifier the naming door mints from `declared`. */
	readonly schema: string
	/**
	 * The name the installation's schema identity is minted from (the substrate's allocation): the declared name of the
	 * schema a test rebuilds to open it, or to compile a query against it, never its PostgreSQL schema.
	 */
	readonly declared: string
	readonly installation: Installation
	readonly plan: RealInstallPlan
	/** The physical names the lowerings emit: the installation's own (physical/ddl/names.ts InstallNames). */
	readonly names: PhysicalNames
	/**
	 * The migrations that installed it, in order, as they were applied, and the snapshot the last one reached: what a
	 * DbLayer of its logins is given.
	 */
	readonly folders: Arr.NonEmptyReadonlyArray<FolderTexts>
	readonly snapshot: DeploySnapshot
	/**
	 * The owner as the installation's own sessions log in, with the ambient session they start under: what every later
	 * migration or drift check of the installation logs in as.
	 */
	readonly ambientOwner: AmbientOwner
	/**
	 * The installed theory role of a role, `<schema>__<role>`; a role the installation does not hold is a defect of the
	 * test. Each lookup takes the value (or its Description), never a spelled name.
	 */
	readonly role: (role: AnyRole | RoleDesc) => string
	/** Login credentials of a login; a login the installation does not hold is a defect of the test. */
	readonly as: (login: AnyLogin | LoginDesc) => Credentials
	/**
	 * The credentials of the installation's decoder login (physical/ddl/live.ts), the role its served logins name
	 * (ServedLogin decoder, roleNameOf), issued through the substrate as each login's; an installation no served login
	 * of which reads, or one installed unserved (installMigrated), holds none, and asking for it is a defect of the test.
	 */
	readonly decoder: () => Credentials
	/** A role as a direct SQL writer takes it on: the credentials of the login that holds it, and its theory role. */
	readonly world: (role: AnyRole | RoleDesc) => SubstrateWorld
}

const installName = "install"

/**
 * How a version's installation is planned for a fresh install of it (expectFreshCatalog): under the identity the
 * naming door mints from another allocated name, owned by a role, the complete installation (oracle/install/real.ts)
 * with the codes its migration drafted.
 */
type VersionPlanner = (fresh: string) => Effect.Effect<RealInstallPlan, CompileError>

/**
 * The catalog image (test/support/pg/migrate/support.ts CatalogImage) of the fresh install a migrated catalog is held
 * to (expectFreshCatalog): one installed and read for it (freshCatalog), or one kept from such a read.
 */
export type FreshCatalog = Effect.Effect<
	CatalogImage,
	CompileError | SqlError | TransactionRolledBack,
	Substrate
>

/**
 * The catalog image of the fresh-install script of the installation `planned` plans, with the codes its migrations
 * drafted: the script runs under another allocated name, and its schema and roles are dropped as soon as the image is
 * read. The image holds no name of its own, so it is the same under any allocated name.
 */
export const freshCatalog = (planned: VersionPlanner): FreshCatalog =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const fresh = yield* substrate.schema({ create: false, label: "fresh" })
		const plan = yield* planned(fresh)
		return yield* freshImage(plan)
	}).pipe(Effect.scoped)

/**
 * The catalog image of `plan`'s fresh-install script, run under the name it was planned under, which its caller holds
 * (freshCatalog), and its decoder login given the replication right as `grizzle migrate` gives it once the script
 * committed (adapter/migrate/live.ts grantReplicationRight), the REPLICATION attribute, which no script states: the
 * catalog a fresh install reaches.
 */
export const freshImage = (
	plan: RealInstallPlan
): Effect.Effect<CatalogImage, SqlError | TransactionRolledBack, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		yield* transaction(substrate.admin, filledSql(plan.drafted, substrate.database))
		for (const o of plan.installation.manifest.objects) {
			for (const s of o.kind === "decoder" ? o.ddl : []) {
				if (s.kind === "createRole") {
					yield* substrate.superuser(`ALTER ROLE ${quoteIdent(s.name)} REPLICATION`)
				}
			}
		}
		return yield* catalogImage(plan.installation)
	})

/**
 * Asserts that the migrated schema holds the catalog the fresh-install script of the same installation, planned with
 * the codes its migrations drafted, produces (freshCatalog): the two catalogs, function bodies, trigger events and view
 * queries included, must be equal, the ledger aside, because the two paths must produce identical catalogs
 * (test/support/pg/migrate/support.ts sameImage). PostgreSQL's catalog is the judge of every installation, never the
 * statements' text.
 */
export const expectFreshCatalog = (
	migrated: Installation,
	planned: VersionPlanner
): Effect.Effect<void, CompileError | SqlError | TransactionRolledBack, Substrate> =>
	heldToFresh(migrated, freshCatalog(planned))

/** Asserts that the migrated schema's catalog image is `fresh`'s (expectFreshCatalog). */
const heldToFresh = (
	migrated: Installation,
	fresh: FreshCatalog
): Effect.Effect<void, CompileError | SqlError | TransactionRolledBack, Substrate> =>
	Effect.gen(function* () {
		const expected = yield* fresh
		const actual = yield* catalogImage(migrated)
		sameImage(
			actual,
			expected,
			`the migration of ${migrated.names.schema} against its fresh install`
		)
	})

/** A refused apply is a defect of the test's setup, reported with its message, which names its stage. */
const applied = <R>(
	effect: Effect.Effect<ReadonlyArray<SchemaApplyReport>, MigrateError, R>
): Effect.Effect<ReadonlyArray<SchemaApplyReport>, never, R> =>
	Effect.catch(effect, (e) =>
		Effect.die(new Error(`test install: ${e.message} (schema ${e.schema ?? "none"})`, { cause: e }))
	)

/**
 * Runs `folders` with the real apply runner as `owner`, the installation's owner login, on `database`, toward
 * `snapshot`.
 * The migration session is scoped to the apply alone: held for the caller's scope, every install of a suite would keep
 * an idle connection until the suite ends, and suites that install many schemas exhaust the cluster's connection slots.
 * Its session is a test helper's (test/support/pg.ts wireSession), which retries a connection attempt that timed out
 * in a loaded shared test process, not the command line's (openMigrationSession, which test/pg/migrate exercises):
 * installing a fixture is setup, and a suite's synchronous work in the same process must not fail it. The migration
 * session over it is the real one (migrationSession), so the apply sends exactly what `grizzle migrate apply` sends.
 * The runner's refusal is its MigrateError, for a suite that judges it; applyFolders refuses as a defect of the setup.
 */
export const migrateFolders = (
	owner: AmbientOwner,
	database: string,
	snapshot: DeploySnapshot,
	folders: ReadonlyArray<FolderTexts>
): Effect.Effect<ReadonlyArray<SchemaApplyReport>, MigrateError, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const connection = yield* Effect.catch(
			wireSession(substrate.cluster, {
				database,
				username: owner.credentials.role,
				password: owner.credentials.password
			}),
			(e) =>
				Effect.die(
					new Error(
						`test install: no migration session on ${database}\n${inspect(e, { depth: 12 })}`,
						{
							cause: e
						}
					)
				)
		)
		const target = yield* Effect.fromResult(
			committedInput({ snapshot, folders: Arr.map(folders, folderSource) })
		)
		return yield* applyOnSession(
			migrationSession(
				connection,
				{ database, roles: { kind: "stems" } },
				clusterSignIns(substrate.cluster, database, owner.credentials)
			),
			[target]
		)
	}).pipe(Effect.scoped)

/** Runs `folders` as migrateFolders does, a refusal a defect of the test's setup (applied). */
const applyFolders = (
	owner: AmbientOwner,
	database: string,
	snapshot: DeploySnapshot,
	folders: ReadonlyArray<FolderTexts>
): Effect.Effect<void, never, Substrate> =>
	migrateFolders(owner, database, snapshot, folders).pipe(applied, Effect.asVoid)

/**
 * The decoder login the served files `files` name, each login's by its declared name, as an operator names the role
 * whose password LiveSource.layer takes: each served login's `decoder`, its PostgreSQL role under the installation's
 * role space, the stems' (roleNameOf), once; none where no served login reads, or no file was served.
 */
const decoderRoles = (files: ReadonlyMap<string, unknown>): ReadonlyArray<string> => [
	...new Set(
		Arr.flatMap([...files], ([name, json]) => {
			const { decoder } = Result.getOrThrow(
				servedLogin<AnyLogin, "transaction">(json, name, "transaction")
			)
			return decoder.kind === "none" ? [] : [roleNameOf(decoder, { kind: "stems" })]
		})
	)
]

/** Every login role of `plan`, and the decoder login its served files `files` name (decoderRoles). */
const loginRoles = (
	plan: RealInstallPlan,
	files: ReadonlyMap<string, unknown>
): ReadonlyArray<string> => [
	...Arr.map(Rec.values(plan.logins), (l) => l.role),
	...decoderRoles(files)
]

/**
 * The credentials of every login role of a template's installation `plan` and of the decoder login its served files
 * `files` name, as a case over a clone of the template logs in (substrate.ts installTemplate): each role's password the
 * member's owner password derives (pg.ts loginPassword), as the template's build gave it.
 */
const templateCredentials = (
	binding: TemplateBinding,
	roles: ReadonlyArray<string>
): ReadonlyMap<string, Credentials> =>
	new Map(Arr.map(roles, (role) => [role, templateLogin(binding, role)]))

/** The credentials of `role`, a login of a template's installation (templateCredentials). */
const templateLogin = (binding: TemplateBinding, role: string): Credentials => ({
	role,
	password: Redacted.make(loginPassword(binding.cluster, role))
})

/**
 * The credentials of every login role of `plan` and of the decoder login its served files `files` name (decoderRoles),
 * by PostgreSQL role: each one `kept` holds kept, as a later version of a history keeps every login it continues, whose
 * served layers log in with that password, and each other given a password in the scope through the substrate.
 */
export const loginCredentials = (
	plan: RealInstallPlan,
	files: ReadonlyMap<string, unknown>,
	kept: ReadonlyMap<string, Credentials>
): Effect.Effect<ReadonlyMap<string, Credentials>, SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const credentials = new Map(kept)
		for (const role of loginRoles(plan, files)) {
			credentials.set(role, credentials.get(role) ?? (yield* substrate.login(role)))
		}
		return credentials
	})

/** What an installation is made of, whichever way it was installed (installedOf, installedAt). */
interface InstalledParts {
	readonly plan: RealInstallPlan
	readonly declared: string
	readonly folders: Arr.NonEmptyReadonlyArray<FolderTexts>
	readonly snapshot: DeploySnapshot
	readonly ambientOwner: AmbientOwner
	readonly files: ReadonlyMap<string, unknown>
	readonly credentials: ReadonlyMap<string, Credentials>
}

/**
 * The installation of `plan` under the declared name `declared`, migrated by `folders` to `snapshot` in `binding`'s
 * database as `ambientOwner`, each login and the decoder its served files `files` name logging in with its
 * `credentials` (loginCredentials), so a test logs in as it over verify-full TLS, and the lookups of its roles and
 * logins by their values. The one representation of an installation a test migrated, whether by one first migration
 * (installMigrated), a history of versions (installMigratedThrough, test/support/installed.ts migrated), generate's
 * (installGeneratedThrough), or a template's, bound to a case's clone of it (migratedTemplate).
 */
const installedAt = (input: InstalledParts, binding: TemplateBinding): Installed => {
	const { plan, credentials } = input
	const credentialsOf = (role: string): Credentials =>
		defined(credentials.get(role), `the login role ${role} of ${plan.declared}`)
	const loginOf = (name: string) =>
		defined(plan.logins[name], `the login ${name} of ${plan.declared}`)
	const world = (role: AnyRole | RoleDesc): SubstrateWorld => {
		for (const login of Rec.values(plan.logins)) {
			const r = login.roles[role.name]
			if (r !== undefined) {
				return {
					login: credentialsOf(login.role),
					role: r.role,
					installation: plan.installation.names.schema
				}
			}
		}
		throw new Error(`no role ${role.name} in ${plan.declared}`)
	}
	return {
		cluster: binding.cluster,
		database: binding.database,
		schema: plan.schema,
		declared: input.declared,
		installation: plan.installation,
		plan,
		names: plan.installation.names,
		folders: input.folders,
		snapshot: input.snapshot,
		ambientOwner: input.ambientOwner,
		role: (role) => world(role).role,
		as: (login) => credentialsOf(loginOf(login.name).role),
		decoder: () =>
			credentialsOf(
				defined(
					decoderRoles(input.files)[0],
					`the decoder login of ${plan.declared}, which a served login that reads names`
				)
			),
		world
	}
}

/** The installation of `input` in the substrate's database (installedAt). */
export const installedOf = (input: InstalledParts): Effect.Effect<Installed, never, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		return installedAt(input, substrate)
	})

/**
 * What a migrated installation takes: the label of its allocated schema name, the installer extensions besides the
 * residual laws' and the derived relations' (oracle/install/real.ts RealPlanOptions), and the ambient session
 * (test/support/ambient.ts) its owner sessions start under, the migration's and the drift check's, its owner login's
 * alone: a suite that draws none states the cluster's own, ordinarySession. It carries no login: an installation with
 * logins is drafted as `grizzle generate` drafts it (installGenerated).
 */
interface MigratedOptions {
	readonly label: string
	readonly extensions: ReadonlyArray<InstallExtension>
	readonly ambient: AmbientSession
	/** How the installation is compiled: storing every derived relation that can be stored (compile.ts
	 * fixtureInstallation), or serving the programs a fixture whose subject is a stored table states
	 * (test/support/serving.ts servingInstallation). */
	readonly compile: InstallCompile
}

/** The schemas an installation creates, its own first, then each role's: the grizzle-first path's schemas. */
export const installedSchemas = (installation: Installation): Arr.NonEmptyReadonlyArray<string> => [
	installation.names.schema,
	...Arr.flatMap(installation.statements, (s) =>
		s.kind === "createSchema" && s.name !== installation.names.schema ? [s.name] : []
	)
]

/**
 * One version of a history without logins: its schema (a schema value, a SchemaDesc or an owned schema), and the
 * renames and drops its migration declares (`--rename`, `--drop`; noDeclarations for none), which its codes are drafted
 * under too. A version with logins is a GeneratedVersion, drafted as `grizzle generate` drafts it (generatedDraft).
 */
interface InstallVersion {
	readonly schema: FixtureSchema
	readonly declarations: Declarations
}

/**
 * How each drafted folder of a history is reviewed: with no placeholder, one of which is the test's defect; with the
 * placeholders' values; or with their values and the reviewer's data steps, each reviewed file of a version's folder
 * as `edit` writes it, given the version's index, as a person adds an UPDATE before a placeholder's DROP DEFAULT.
 */
export type Review =
	| { readonly kind: "noPlaceholders" }
	| { readonly kind: "values"; readonly value: Decisions["value"] }
	| {
			readonly kind: "reviewed"
			readonly value: Decisions["value"]
			readonly edit: (version: number, file: ReviewedText) => string
	  }

/** A review of folders that hold no placeholder (Review `noPlaceholders`). */
export const noPlaceholders: Review = { kind: "noPlaceholders" }

/** A reviewed file of a drafted folder: its name and its text. */
interface ReviewedText {
	readonly name: string
	readonly text: string
}

/**
 * How every version of a history is drafted: with the caller's extensions, by the compile of its installation,
 * fixtureInstallation, as `grizzle generate` composes it, or another compile of the same schema a suite installs beside
 * it, such as a lowering's trigger oracle (conservativeInstallation), and each folder reviewed as `review` says.
 */
interface DraftOptions {
	readonly extensions: ReadonlyArray<InstallExtension>
	readonly compile: InstallCompile
	readonly review: Review
}

/**
 * What a history's installation takes beside its versions and how they are drafted: its label, and the ambient session
 * (test/support/ambient.ts) its owner sessions start under.
 */
export interface HistoryOptions extends DraftOptions {
	readonly label: string
	readonly ambient: AmbientSession
}

/**
 * One version of a history, as its migration drafts it: its plan and its reviewed folder, the snapshot it reaches, and
 * its planner under another identity, for a fresh install of it (expectFreshCatalog).
 */
export interface DraftedVersion {
	readonly plan: RealInstallPlan
	/** The migration the version's draft drafts, its steps by slot, before the folder renders it. */
	readonly migration: MigrationPlan
	readonly planned: VersionPlanner
	readonly folder: FolderTexts
	readonly snapshot: DeploySnapshot
}

/** Where a version is drafted: its installation identity, the snapshot before it, and its folder's step. */
interface DraftAt {
	readonly installation: Identity<"schema">
	readonly previous: Previous
	readonly step: number
}

/** A drafted folder's placeholder under no value: a defect of the test, whose history states every value it drafts. */
const noPlaceholder = (placeholder: Placeholder): string => {
	throw new Error(
		`a history drafted a placeholder of ${placeholder.table.name}, and no review value`
	)
}

/** The placeholder values `review` gives a folder's review. */
const reviewValue = (review: Review): Decisions["value"] =>
	review.kind === "noPlaceholders" ? noPlaceholder : review.value

/** A reviewed file of version `version` as `review` writes it. */
const reviewedText = (
	review: Review,
	version: number,
	file: { readonly name: string; readonly text: TextChunks }
): TextChunks =>
	review.kind === "reviewed"
		? chunked(review.edit(version, { name: file.name, text: joined(file.text) }))
		: file.text

/**
 * `version` drafted `at` its step, from 0, of a history whose installation carries no login and serves no workload:
 * planned under the identity by `options.compile` with the caller's extensions, and the codes its declarations draft
 * from the snapshot before it (migrate/kit.ts draftCodes), its folder, drafted under the same declarations at its step's
 * instant, reviewed as a person reviews it with every loss written in (migrate/review.ts) as `options.review` says, and
 * the snapshot it reaches. A version with logins is drafted as `grizzle generate` drafts it (generatedDraft), its
 * served workload's grants and certificates among it.
 */
export const draftVersion = (
	version: InstallVersion,
	at: DraftAt,
	options: DraftOptions
): Effect.Effect<DraftedVersion, CompileError> =>
	Effect.gen(function* () {
		const desc = yield* fromEngine(schemaDescIn(version.schema))
		const codes = yield* fromEngine(draftCodes(desc, at.previous, version.declarations))
		const plannedUnder = (installation: Identity<"schema">) =>
			planRealInstall(desc, {
				installation,
				extensions: options.extensions,
				codes,
				compile: options.compile
			})
		const plan = yield* fromEngine(plannedUnder(at.installation))
		const g = yield* fromEngine(
			generate({
				installation: plan.installation,
				name: installName,
				ordinal: draftedAt(at.step),
				previous: at.previous,
				declared: version.declarations
			})
		)
		const drafted = asChange(g)
		const reviewed = review(drafted, { decide: takeEvery, value: reviewValue(options.review) })
		return {
			plan,
			migration: drafted.plan,
			planned: (fresh) => fromEngine(plannedUnder(identity.schema(parsedSchemaName(fresh)))),
			folder: {
				name: drafted.folder.name,
				metaText: drafted.folder.metaText,
				files: Arr.map(reviewed.files, (f) => ({
					name: f.name,
					text: reviewedText(options.review, at.step, f)
				}))
			},
			snapshot: g.snapshot
		}
	})

/**
 * Installs the last of `versions` under a unique schema name in the scope through a history, as the header describes:
 * the first version's migration from the empty snapshot, then each later version's from the snapshot the one before it
 * reached, each drafted under that name (draftVersion) and applied in turn by the real runner, every one of which must
 * apply, as an owner login of its own whose sessions start under the ambient session `options.ambient`
 * (test/support/ambient.ts ambientOwner), made before the first migration and dropped when the scope closes. A history
 * of one version is a first migration. The fresh install the history's catalog is compared with is the last version's,
 * planned with the same codes.
 *
 * Every installation holds the installed-catalog posture, whatever the suite tests.
 */
const installMigratedThrough = (
	versions: Arr.NonEmptyReadonlyArray<InstallVersion>,
	options: HistoryOptions
): Effect.Effect<
	Installed,
	CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: options.label })
		const history = yield* draftedHistory(versions, options, name)
		return yield* appliedHistory(history, name, options, new Map())
	})

/**
 * Every version of `versions` drafted under the name `name` (draftVersion): the first from the empty snapshot, each
 * later one from the snapshot the one before it reached. Pure: what installMigratedThrough and migrated apply.
 */
export const draftedHistory = (
	versions: Arr.NonEmptyReadonlyArray<InstallVersion>,
	options: DraftOptions,
	name: string
): Effect.Effect<Arr.NonEmptyReadonlyArray<DraftedVersion>, CompileError> =>
	Effect.gen(function* () {
		const installation = identity.schema(parsedSchemaName(name))
		const drafts: Array<DraftedVersion> = []
		let previous: Previous = fromEmpty
		for (const [step, version] of versions.entries()) {
			const drafted = yield* draftVersion(version, { installation, previous, step }, options)
			drafts.push(drafted)
			previous = fromSnapshot(drafted.snapshot)
		}
		return nonEmpty(drafts, "a history has its first version")
	})

/**
 * A drafted history (draftedHistory) applied under `name` in the substrate's database, as installMigratedThrough
 * describes: its owner login under `options.ambient`, each version's migration in turn, the fresh install's catalog
 * compared with the last, every login and the decoder login the served files `files` name given its password
 * (loginCredentials), and the installed-catalog posture checked.
 */
export const appliedHistory = (
	history: Arr.NonEmptyReadonlyArray<DraftedVersion>,
	name: string,
	options: HistoryOptions,
	files: ReadonlyMap<string, unknown>
): Effect.Effect<
	Installed,
	CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const last = Arr.lastNonEmpty(history)
		const folders = Arr.map(history, (d) => d.folder)
		const owner = yield* ambientOwner(options.ambient, installedSchemas(last.plan.installation))
		for (const [step, draft] of history.entries()) {
			yield* applyFolders(owner, substrate.database, draft.snapshot, Arr.take(folders, step + 1))
		}
		yield* expectFreshCatalog(last.plan.installation, last.planned)
		const installed = yield* installedOf({
			plan: last.plan,
			declared: name,
			folders,
			snapshot: last.snapshot,
			ambientOwner: owner,
			files,
			credentials: yield* loginCredentials(last.plan, files, new Map())
		})
		yield* checkInstallation(installed)
		return installed
	})

/** A history's template's spec, as migratedTemplate takes it. */
interface HistorySpec {
	readonly declaredIn: ImportMeta
	readonly name: string
	readonly content: Content
	readonly versions: Arr.NonEmptyReadonlyArray<InstallVersion>
	readonly options: HistoryOptions
}

/**
 * What a history's template's build (historyTemplate's) writes once the history is applied, as the build's owner: what
 * every case over a clone of it starts from.
 */
type Seed<E> = (installed: Installed) => Effect.Effect<void, E, Substrate | Scope.Scope>

/**
 * A history's template (substrate.ts installTemplate): `versions` drafted under the template's names (draftedHistory)
 * by every worker, applied once per member by the build exactly as installMigratedThrough applies a history
 * (appliedHistory) and seeded by `seed`, and each case's Installed the last version's, in the case's clone,
 * every login logging in with the password its template derived.
 */
const historyTemplate = <E>(spec: HistorySpec, seed: Seed<E>): SubstrateTemplate<Installed> =>
	installTemplate({
		budget: templateNeedBudget,
		declaredIn: spec.declaredIn,
		name: spec.name,
		content: spec.content,
		plan: (names) =>
			Effect.map(draftedHistory(spec.versions, spec.options, names.schema), (history) => ({
				names,
				history
			})),
		install: ({ names, history }) =>
			Effect.flatMap(appliedHistory(history, names.schema, spec.options, new Map()), seed),
		bind: ({ names, history }, binding) =>
			templateInstalled(names, history, spec.options.ambient, new Map(), binding)
	})

/**
 * A history's template (historyTemplate) whose build seeds nothing. `content` is what tells this template from another
 * its module declares (the versions' and options' data): its module's import closure covers their code.
 */
export const migratedTemplate = (spec: HistorySpec): SubstrateTemplate<Installed> =>
	historyTemplate(spec, () => Effect.void)

/**
 * A template's installation of `history` (draftedHistory under the template's names), as a case over a clone of it sees
 * it in `binding`'s database: the last version's, migrated by every version's folder as the template's owner login,
 * whose sessions start under `ambient`, every login and the decoder login the served files `files` name logging in
 * with the password the template derived for it (templateCredentials), as appliedHistory gave it in the build.
 */
export const templateInstalled = (
	names: TemplateNames,
	history: Arr.NonEmptyReadonlyArray<DraftedVersion>,
	ambient: AmbientSession,
	files: ReadonlyMap<string, unknown>,
	binding: TemplateBinding
): Installed => {
	const last = Arr.lastNonEmpty(history)
	return templateInstalledOf(
		names,
		{ plan: last.plan, folders: Arr.map(history, (d) => d.folder), snapshot: last.snapshot },
		ambient,
		files,
		binding
	)
}

/**
 * A template's installation as a case over a clone of it sees it in `binding`'s database (templateInstalled), from
 * what its build applied: the last version's plan and snapshot, and every folder it ran.
 */
export const templateInstalledOf = (
	names: TemplateNames,
	applied: {
		readonly plan: RealInstallPlan
		readonly folders: Arr.NonEmptyReadonlyArray<FolderTexts>
		readonly snapshot: DeploySnapshot
	},
	ambient: AmbientSession,
	files: ReadonlyMap<string, unknown>,
	binding: TemplateBinding
): Installed =>
	installedAt(
		{
			plan: applied.plan,
			declared: names.schema,
			folders: applied.folders,
			snapshot: applied.snapshot,
			ambientOwner: templateAmbientOwner(ambient, templateLogin(binding, names.ownerLogin)),
			files,
			credentials: templateCredentials(binding, loginRoles(applied.plan, files))
		},
		binding
	)

/**
 * Installs `schema` through its first migration (installMigratedThrough), compiled as `options` says, with its
 * extensions and no login.
 */
export const installMigrated = (
	schema: FixtureSchema,
	options: MigratedOptions
): Effect.Effect<
	Installed,
	CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	installMigratedThrough([{ schema, declarations: noDeclarations }], {
		label: options.label,
		extensions: options.extensions,
		ambient: options.ambient,
		compile: options.compile,
		review: noPlaceholders
	})

/**
 * installMigrated's installation as a template (migratedTemplate): `schema` migrated through its first migration with
 * `options`' extensions, planned as `grizzle generate` composes it (`options.compile`), once per member, and each
 * case's Installed the schema in its clone. A case over it does none of the install installMigrated does per call.
 * `name` tells it from the other templates its declaring module states; that module's import closure covers the
 * schema, the extensions and the ambient session.
 */
export const installedTemplate = (spec: {
	readonly declaredIn: ImportMeta
	readonly name: string
	readonly schema: FixtureSchema
	readonly options: MigratedOptions
}): SubstrateTemplate<Installed> => migratedTemplate(installedSpec(spec))

/** installMigrated's one version and its options, as a history's template takes them (installedTemplate). */
const installedSpec = (spec: {
	readonly declaredIn: ImportMeta
	readonly name: string
	readonly schema: FixtureSchema
	readonly options: MigratedOptions
}): HistorySpec => ({
	declaredIn: spec.declaredIn,
	name: spec.name,
	content: { label: spec.options.label },
	versions: [{ schema: spec.schema, declarations: noDeclarations }],
	options: {
		label: spec.options.label,
		extensions: spec.options.extensions,
		ambient: spec.options.ambient,
		compile: spec.options.compile,
		review: noPlaceholders
	}
})

/**
 * installedTemplate's installation with what every case starts from written once per member, as the build's owner,
 * right after the install: `seed` (facts loaded) on the installation it made, where a
 * search did it once before its cases.
 */
export const seededTemplate = <E>(spec: {
	readonly declaredIn: ImportMeta
	readonly name: string
	readonly schema: FixtureSchema
	readonly options: MigratedOptions
	readonly seed: Seed<E>
}): SubstrateTemplate<Installed> => historyTemplate(installedSpec(spec), spec.seed)

/**
 * A schema installed as `grizzle generate` drafts it with its logins (installGenerated), at one version of its history:
 * the installation, which holds each role at the level its served workload certifies (program/isolation/certification.ts)
 * and keeps each table's guard by those levels, and each login's served file of that version, projected from the same
 * plan at the same levels (eachServedFile), by the login's declared name.
 */
export interface Generated {
	readonly installed: Installed
	readonly served: ReadonlyMap<string, unknown>
}

/**
 * A schema value built under the installation's allocated name and the logins `grizzle generate` serves over it: what
 * an installation with logins is drafted from (generatedDraft), the one draft that carries a login.
 */
export interface Version {
	readonly schema: AnySchema
	readonly logins: ReadonlyArray<AnyLogin>
}

/**
 * One version of a generated history: its schema and logins (Version), and the renames and drops its migration
 * declares (`--rename`, `--drop`; noDeclarations for none).
 */
export interface GeneratedVersion extends Version {
	readonly declarations: Declarations
}

/**
 * A generated history installed at its first version, and `migrate`, which migrates it through each later version in
 * turn and gives it at the last, serving the files generate wrote for that version: a test serves its first version,
 * runs `migrate` when its case says, a watch open across it, and serves the last.
 */
interface GeneratedHistory {
	readonly first: Generated
	readonly migrate: Effect.Effect<
		Generated,
		CompileError | SqlError | TransactionRolledBack,
		Substrate | Scope.Scope
	>
}

/** One version of a generated history as its migration drafts it: its plan and reviewed folder, the snapshot it
 * reaches, and each login's served file of it, by declared name. */
export interface GeneratedDrafting {
	readonly plan: RealInstallPlan
	/** The draft as generate wrote it, its folder named at its step, before any review: its change among it. */
	readonly generated: GenerateResult
	readonly served: ReadonlyMap<string, unknown>
}

/**
 * A version drafted and reviewed (generatedDraft): one that changes nothing, which generate writes no folder for; or
 * one that changes the schema, with its folder reviewed. folderOf reads a change's folder.
 */
export type GeneratedDraft =
	| (GeneratedDrafting & {
			readonly change: "none"
			readonly generated: UnchangedDraft
			readonly snapshot: DeploySnapshot
	  })
	| (GeneratedDrafting & {
			readonly change: "schema"
			readonly generated: ChangedDraft<DraftedFolder>
			readonly folder: FolderTexts
			readonly snapshot: DeploySnapshot
	  })

/** Where a generated installation's configuration stands, for its directories alone: nothing is read from it. */
const generatedConfig = `${repoRoot}app/grizzle.config.ts`

/** The snapshot a draft `at` its step continues: the one before it, or the empty snapshot of `compiled`'s schema. */
const previousSnapshot = (compiled: CompiledSchema, at: DraftAt): PriorSnapshot =>
	at.previous.kind === "snapshot"
		? at.previous.snapshot
		: emptySnapshot({ schemaName: compiled.declared, schema: identifierOf(at.installation) })

/**
 * A schema compiled as `grizzle generate` compiles its configuration (cli/config.ts CompiledSchema), drafted `at` its
 * step of a history and served, before any review, as generate drafts and serves it once its configuration is compiled:
 * drafted from the snapshot before it with its logins' served workload certified once (cli/generate.ts
 * draftSchemaUnder), its codes `codes`, holes included, continued as a history that holds them (generate-draft.ts
 * keptHistory), its folder named at its step's instant, its plan of `schema` the drafted installation, its logins'
 * worlds its own, under the identity `at` gives and those codes (generate-draft.ts installedPlan), and each login's
 * served file projected from the same plan (eachServedFile). Its command-line refusals are the compiler's (generate-draft.ts
 * asCompiler). A draft that drafts no change is the caller's to judge (its `generated.change`).
 */
const draftedCompiled = (
	compiled: CompiledSchema,
	schema: FixtureSchema,
	codes: Codebook,
	at: DraftAt,
	declarations: Declarations
): Effect.Effect<GeneratedDrafting, CompileError> =>
	Effect.gen(function* () {
		const { draft, entries } = yield* asCompiler(
			Effect.gen(function* () {
				const drafted = yield* draftSchemaUnder(
					compiled,
					previousSnapshot(compiled, at),
					keptHistory(codes),
					at.previous.kind === "empty" ? at.previous.abandoned : [],
					declarations,
					silentPhases
				)
				const served = yield* eachServedFile(
					compiled,
					drafted,
					drafted.served,
					silentPhases,
					Effect.succeed
				)
				return { draft: drafted, entries: served }
			})
		)
		const folderAt = succeeded(
			folderName(draftedAt(at.step), parsedMigrationName(installName)),
			"a version's folder name"
		)
		const generated: GenerateResult =
			draft.change === "none" ? draft : { ...draft, folder: { name: folderAt, ...draft.folder } }
		const plan = yield* installedPlan(schema, draft.installation, at.installation, codes)
		return {
			plan,
			generated,
			served: new Map(Arr.map(entries, (e) => [e.login, jsonOf(e.text)] as const))
		}
	})

/**
 * `version` as `grizzle generate` drafts and serves it `at` its step of a history, before any review: its configuration
 * resolved and compiled as the command line compiles it (cli/config.ts), its installations, held here, read as the
 * command line reads them once their import answers (cli/installations.ts loadedWith), so no step of the draft is
 * asynchronous and a sync caller runs it whole (worlds/model/session/compiled.ts compiledOf), then drafted and served as generate drafts and
 * serves a compiled schema (draftedCompiled), under the codes generate drafts from the snapshot before it
 * (migrate/kit.ts draftCodes). A version the compiler refuses fails with the compiler's refusal (generate-draft.ts
 * asCompiler); a history that reviews its folders itself reads this draft.
 */
export const generatedDrafting = (
	version: GeneratedVersion,
	at: DraftAt
): Effect.Effect<GeneratedDrafting, CompileError> =>
	Effect.gen(function* () {
		const desc = yield* fromEngine(schemaDescIn(version.schema))
		const codes = yield* fromEngine(draftCodes(desc, at.previous, version.declarations))
		const installations: Installations = { schemas: [version.schema], logins: version.logins }
		const compiled = yield* Effect.gen(function* () {
			const path = yield* Path.Path
			const resolved = yield* resolveConfig(
				defineConfig({
					installations: () => Promise.resolve(installations),
					migrations: "migrations",
					rolePrefixBytes: 0,
					planAdvice: "pinned",
					connection: Effect.succeed(offlineOwner)
				}),
				generatedConfig
			)
			const config = yield* Effect.fromResult(loadedWith(path, resolved, installations))
			const configured = defined(config.schemas[0], "the generated schema's configuration")
			return yield* Effect.fromResult(compileSchema(configured))
		}).pipe(Effect.provideService(Path.Path, paths), asCompiler)
		return yield* draftedCompiled(compiled, version.schema, codes, at, version.declarations)
	})

/**
 * `version` drafted `at` its step as `grizzle generate` drafts and serves it (generatedDrafting), its folder reviewed as
 * `reviewing` says with every loss written in, as installMigrated's is, and the snapshot it reaches.
 */
export const generatedDraft = (
	version: GeneratedVersion,
	at: DraftAt,
	reviewing: Review
): Effect.Effect<GeneratedDraft, CompileError> =>
	Effect.map(generatedDrafting(version, at), (drafted) => {
		const g = drafted.generated
		if (g.change === "none") {
			return { ...drafted, change: "none", generated: g, snapshot: g.snapshot }
		}
		const reviewed = review(g, { decide: takeEvery, value: reviewValue(reviewing) })
		return {
			...drafted,
			change: "schema",
			generated: g,
			folder: {
				name: g.folder.name,
				metaText: g.folder.metaText,
				files: Arr.map(reviewed.files, (f) => ({
					name: f.name,
					text: reviewedText(reviewing, at.step, f)
				}))
			},
			snapshot: g.snapshot
		}
	})

/** The folder a draft that changes the schema adds (GeneratedDraft `folders`): a draft of no change, which adds none, is
 * the test's own fault. */
export const folderOf = (draft: GeneratedDraft): FolderTexts => {
	if (draft.change === "none") {
		throw new Error("the folder of a draft that changes the schema; this one changes nothing")
	}
	return draft.folder
}

/**
 * Every version of `versions` as `grizzle generate` drafts and serves it under the name `name` (generatedDraft), each
 * folder reviewed as `reviewing` says: the first from the empty snapshot, each later one from the snapshot the one
 * before it reached.
 */
export const generatedHistory = (
	versions: Arr.NonEmptyReadonlyArray<(name: string) => GeneratedVersion>,
	name: string,
	reviewing: Review
): Effect.Effect<Arr.NonEmptyReadonlyArray<GeneratedDraft>, CompileError> =>
	Effect.gen(function* () {
		const installation = identity.schema(parsedSchemaName(name))
		const drafts: Array<GeneratedDraft> = []
		let previous: Previous = fromEmpty
		for (const [step, build] of versions.entries()) {
			const drafted = yield* generatedDraft(
				build(name),
				{ installation, previous, step },
				reviewing
			)
			assert.equal(
				drafted.generated.change,
				"schema",
				"each version of a generated history drafts a migration"
			)
			drafts.push(drafted)
			previous = fromSnapshot(drafted.snapshot)
		}
		return nonEmpty(drafts, "a generated history has its first version")
	})

/** A generated installation at one version, served at it (Generated), from its draft, as `owner`, with `credentials`. */
const generatedAt = (
	drafted: GeneratedDraft,
	input: {
		readonly declared: string
		readonly folders: Arr.NonEmptyReadonlyArray<FolderTexts>
		readonly ambientOwner: AmbientOwner
		readonly credentials: ReadonlyMap<string, Credentials>
	}
): Effect.Effect<Generated, never, Substrate> =>
	Effect.gen(function* () {
		const installed = yield* installedOf({
			plan: drafted.plan,
			snapshot: drafted.snapshot,
			files: drafted.served,
			...input
		})
		yield* checkInstallation(installed)
		return { installed, served: drafted.served }
	})

/**
 * Installs the history `versions` under a unique schema name `name` in the scope as `grizzle generate` drafts and
 * serves each version (generatedHistory), every version drafted before the first applies, and gives it at its first
 * version (GeneratedHistory): that version's migration, generate's first, which test/pg/migrate's worked examples hold
 * to the fresh install's catalog (fixtures.test.ts), applied by the real runner as installMigrated's is, as an owner login
 * of its own whose sessions start under `options.ambient`, the grizzle-first path listing the last version's schemas,
 * made before the first migration. `migrate` applies each later version's migration in turn by the same runner, as the
 * same owner, and holds the catalog the last reached to the fresh install of that version, drafted by the same history
 * under another allocated name so its codes are the same (expectFreshCatalog). Every login a later version continues
 * keeps its password, so a layer served at an earlier version still logs in, and only a login it adds gets one. Every
 * version a test is given holds the installed-catalog posture.
 */
export const installGeneratedThrough = (
	versions: Arr.NonEmptyReadonlyArray<(name: string) => GeneratedVersion>,
	options: { readonly label: string; readonly ambient: AmbientSession }
): Effect.Effect<GeneratedHistory, CompileError | SqlError, Substrate | Scope.Scope> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: options.label })
		const history = yield* generatedHistory(versions, name, noPlaceholders)
		const first = Arr.headNonEmpty(history)
		const last = Arr.lastNonEmpty(history)
		const folders = Arr.map(history, folderOf)
		/** Each version's migration as the runner applies it: the snapshot it reaches and every folder through it. */
		const applies = Arr.map(history, (draft, step) => ({
			snapshot: draft.snapshot,
			folders: Arr.take(folders, step + 1)
		}))
		const owner = yield* ambientOwner(options.ambient, installedSchemas(last.plan.installation))
		yield* applyFolders(owner, substrate.database, first.snapshot, [folderOf(first)])
		const credentials = yield* loginCredentials(first.plan, first.served, new Map())
		return {
			first: yield* generatedAt(first, {
				declared: name,
				folders: [folderOf(first)],
				ambientOwner: owner,
				credentials
			}),
			migrate: Effect.gen(function* () {
				for (const later of Arr.drop(applies, 1)) {
					yield* applyFolders(owner, substrate.database, later.snapshot, later.folders)
				}
				yield* expectFreshCatalog(last.plan.installation, (fresh) =>
					Effect.map(
						generatedHistory(versions, fresh, noPlaceholders),
						(h) => Arr.lastNonEmpty(h).plan
					)
				)
				return yield* generatedAt(last, {
					declared: name,
					folders,
					ambientOwner: owner,
					credentials: yield* loginCredentials(last.plan, last.served, credentials)
				})
			})
		}
	})

/**
 * Installs `build(name)` under a unique schema name `name` in the scope as `grizzle generate` drafts and serves it: a
 * generated history of one version (installGeneratedThrough), at that version.
 */
export const installGenerated = (
	build: (name: string) => Version,
	options: { readonly label: string; readonly ambient: AmbientSession }
): Effect.Effect<Generated, CompileError | SqlError, Substrate | Scope.Scope> =>
	Effect.map(
		installGeneratedThrough(
			[(name) => ({ ...build(name), declarations: noDeclarations })],
			options
		),
		(history) => history.first
	)

/** A generated installation's template's spec, as generatedTemplate takes it. */
export interface GeneratedSpec {
	readonly declaredIn: ImportMeta
	readonly name: string
	readonly content: Content
	readonly build: (name: string) => Version
	readonly ambient: AmbientSession
}

/**
 * A generated installation's template (substrate.ts installTemplate): `build`'s schema and logins drafted and served
 * under the template's names as `grizzle generate` drafts them (generatedHistory) by every worker, applied once per
 * member by the build (appliedGenerated), and each case's Generated the installation in the case's clone, every login
 * logging in with the password its template derived, with each login's served file. `content` is what tells this
 * template from another its module declares: its module's import closure covers the code.
 */
export const generatedTemplate = (spec: GeneratedSpec): SubstrateTemplate<Generated> =>
	generatedTemplateOf(spec, templateNeedBudget, () => Effect.void)

/**
 * A generated installation's template (generatedTemplate) whose build writes `seed` on the installation it made, as the
 * build's owner, right after its migration, as seededTemplate seeds a history's: a population too costly to load in
 * every case that reads it, loaded once per member, each case's clone holding it. `budget` is the CPU its open may
 * spend with the seed written (Template budget), the template's own, since a population worth seeding costs more than
 * any template's install alone (templateNeedBudget).
 */
export const seededGeneratedTemplate = <E>(
	spec: GeneratedSpec,
	seed: Seed<E>,
	budget: number
): SubstrateTemplate<Generated> => generatedTemplateOf(spec, budget, seed)

/**
 * A generated template (generatedTemplate), its open's budget `budget`, its build ending in `seed` over the installation
 * it made.
 */
const generatedTemplateOf = <E>(
	spec: GeneratedSpec,
	budget: number,
	seed: Seed<E>
): SubstrateTemplate<Generated> => {
	const versions: Arr.NonEmptyReadonlyArray<(name: string) => GeneratedVersion> = [
		(name) => ({ ...spec.build(name), declarations: noDeclarations })
	]
	return installTemplate({
		budget,
		declaredIn: spec.declaredIn,
		name: spec.name,
		content: spec.content,
		plan: (names) =>
			Effect.map(generatedHistory(versions, names.schema, noPlaceholders), (history) => ({
				names,
				history
			})),
		install: ({ names, history }) =>
			Effect.flatMap(
				appliedGenerated(
					history,
					names.schema,
					spec.ambient,
					freshCatalog((fresh) =>
						Effect.map(
							generatedHistory(versions, fresh, noPlaceholders),
							(again) => Arr.lastNonEmpty(again).plan
						)
					)
				),
				(generated) => seed(generated.installed)
			),
		bind: ({ names, history }, binding) => templateGenerated(names, history, spec.ambient, binding)
	})
}

/**
 * A generated history (generatedHistory), drafted under the declared name `declared`, applied in the substrate's
 * database as installGenerated applies it and migrates it on: its first version's migration, then each later version's
 * in turn, by the real runner as an owner
 * login of its own whose sessions start under `ambient`; the catalog the last reached held to the fresh install of it
 * `fresh` reads (expectFreshCatalog), one under another allocated name (freshCatalog) or one kept from such a read;
 * every login and the decoder login the last version's served files name given a password in the scope
 * (loginCredentials); and the installed-catalog posture checked, at the last version. A template's build installs its
 * draft so (generatedTemplate).
 */
export const appliedGenerated = (
	history: Arr.NonEmptyReadonlyArray<GeneratedDraft>,
	declared: string,
	ambient: AmbientSession,
	fresh: FreshCatalog
): Effect.Effect<
	Generated,
	CompileError | SqlError | TransactionRolledBack,
	Substrate | Scope.Scope
> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const last = Arr.lastNonEmpty(history)
		const folders = Arr.map(history, folderOf)
		const owner = yield* ambientOwner(ambient, installedSchemas(last.plan.installation))
		for (const [step, draft] of history.entries()) {
			yield* applyFolders(owner, substrate.database, draft.snapshot, Arr.take(folders, step + 1))
		}
		yield* heldToFresh(last.plan.installation, fresh)
		const credentials = yield* loginCredentials(last.plan, last.served, new Map())
		return yield* generatedAt(last, { declared, folders, ambientOwner: owner, credentials })
	})

/**
 * A template's generated installation of `history`, drafted under the template's names, as a case over a clone of it
 * sees it in `binding`'s database: its last version's, migrated by every version's folder as the template's owner
 * login, whose sessions start under `ambient`, every login and the decoder login the last version's served files name
 * logging in with the password the template derived for it (templateCredentials), as appliedGenerated gave it in the
 * build, with each login's served file of that version.
 */
export const templateGenerated = (
	names: TemplateNames,
	history: Arr.NonEmptyReadonlyArray<GeneratedDraft>,
	ambient: AmbientSession,
	binding: TemplateBinding
): Generated => {
	const last = Arr.lastNonEmpty(history)
	return {
		installed: installedAt(
			{
				plan: last.plan,
				declared: names.schema,
				folders: Arr.map(history, folderOf),
				snapshot: last.snapshot,
				ambientOwner: templateAmbientOwner(ambient, templateLogin(binding, names.ownerLogin)),
				files: last.served,
				credentials: templateCredentials(binding, loginRoles(last.plan, last.served))
			},
			binding
		),
		served: last.served
	}
}

/**
 * Stores `facts` (each relation's facts as field-to-host-value records) as typed literal INSERTs in one transaction, as
 * the owner.
 */
export const loadMigrated = (
	installed: Installed,
	facts: FactSet
): Effect.Effect<void, CompileError | SqlError | TransactionRolledBack, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		yield* loadFacts(substrate.admin, installed.plan, facts)
	})

/**
 * Replaces every stored relation's facts with its facts in `facts`, none where it names none, as the owner, in one
 * transaction after every stored relation's rows are deleted in a READ COMMITTED transaction of their own
 * (substrate/replace.ts replaceRows, installationGroup): the reset of a case that reads and writes. An installation of closed
 * relations alone stores nothing, and `facts` can name nothing of it.
 */
export const replaceMigrated = (
	installed: Installed,
	facts: FactSet
): Effect.Effect<void, CompileError | SqlError | TransactionRolledBack, Substrate> =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const statements = yield* fromEngine(factStatements(installed.plan, facts))
		yield* replaceRows(
			substrate.admin,
			installationGroup(namesOf(installed)),
			Arr.map(statements, (sql) => ({ sql, params: [] }))
		)
	})
