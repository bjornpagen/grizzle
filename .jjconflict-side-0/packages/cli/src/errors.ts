/**
 * The command line's one error, `CliError`, whose `reason` is the case; `diagnosticOf` renders each reason's lines and
 * the exit status it ends the process with.
 */

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import { Array as Arr, Data } from "effect"
import type { ConfigFault } from "#cli/config.ts"
import { faultText } from "#cli/config.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { jsonString } from "@bjornpagen/grizzle-engine/protocol"
import { Array as Arr, Data, String as Str } from "effect"
import type { ConfigFault } from "#cli/config.ts"
import { faultText, schemaImports } from "#cli/config.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The arguments are no command (GZ0903). */
export class ArgumentsMalformed extends Data.TaggedError("ArgumentsMalformed")<{
	readonly detail: string
}> {}

/** The configuration file is missing or does not load (GZ0901). */
export class ConfigUnloaded extends Data.TaggedError("ConfigUnloaded")<{
	readonly file: string
	readonly detail: string
}> {}

/** The configuration's default export is malformed (GZ0902). */
export class ConfigMalformed extends Data.TaggedError("ConfigMalformed")<{
	readonly file: string
	readonly fault: ConfigFault
}> {}

/** The author's mistakes, each a diagnostic line at its span: the schema modules' or the engine's refusals. */
export class Refused extends Data.TaggedError("Refused")<{
	readonly diagnostics: Arr.NonEmptyReadonlyArray<string>
}> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A schema module imported what a schema module may not (GZ0010): `module`, from the project root, imported `specifier`. */
export interface ImportRefusal {
	readonly module: string
	readonly specifier: string
}

/** Schema modules imported outside their confinement (GZ0010), each import refused. */
export class ImportsRefused extends Data.TaggedError("ImportsRefused")<{
	readonly imports: Arr.NonEmptyReadonlyArray<ImportRefusal>
}> {}

/** A schema module threw while it ran (GZ0904); `detail` is what it threw. */
export class ModuleFailed extends Data.TaggedError("ModuleFailed")<{
	readonly file: string
	readonly detail: string
}> {}

/** An installation's root is no plain path segment, or two installations declare it (GZ0905). */
export class RootMalformed extends Data.TaggedError("RootMalformed")<{
	readonly file: string
	readonly root: string
}> {}

/** A schema module lies outside the project root, or in migrations/, node_modules/ or a hidden directory (GZ0905). */
export class ModuleOutside extends Data.TaggedError("ModuleOutside")<{
	readonly file: string
	readonly module: string
}> {}

/** The schema modules declare no installation (GZ0905). */
export class NoInstallation extends Data.TaggedError("NoInstallation")<{
	readonly file: string
}> {}

/** An installation's committed folder holds no snapshot.json (GZ0906). */
export class SnapshotMissing extends Data.TaggedError("SnapshotMissing")<{
	readonly folder: string
}> {}

/** An installation's committed snapshot is no canonical JSON text (GZ0906). */
export class SnapshotMalformed extends Data.TaggedError("SnapshotMalformed")<{
	readonly snapshot: string
	readonly detail: string
}> {}

/** migrate new: the folder a draft would write exists (GZ0907). */
export class FolderExists extends Data.TaggedError("FolderExists")<{
	readonly folder: string
}> {}

/** A committed folder's name begins with a digit but is no `<ordinal>_<name>` of a canonical ordinal (GZ0923). */
export class FolderMisnamed extends Data.TaggedError("FolderMisnamed")<{
	readonly folder: string
}> {}

/** Two committed folders of an installation carry one ordinal (GZ0923). */
export class OrdinalRepeated extends Data.TaggedError("OrdinalRepeated")<{
	readonly folders: readonly [string, string]
}> {}

/** The record of generated files is malformed, or names a path generate may not own (GZ0908). */
export class ManifestMalformed extends Data.TaggedError("ManifestMalformed")<{
	readonly file: string
}> {}

/** generate answers a file on disk the record of generated files does not name (GZ0909). */
export class NotOwned extends Data.TaggedError("NotOwned")<{
	readonly path: string
}> {}

/** A generated file's path passes through a symbolic link (GZ0914). */
export class Symlinked extends Data.TaggedError("Symlinked")<{
	readonly path: string
}> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** What `grizzle check` found out of date. */
export type Staleness = "missing" | "differs" | "extra"

const stalenessCodes: Readonly<
	Record<Staleness, { readonly code: string; readonly text: string }>
> = {
	missing: { code: "GZ0910", text: "is generated but not on disk" },
	differs: { code: "GZ0911", text: "differs from what generate writes" },
	extra: { code: "GZ0912", text: "is generated by nothing the schema modules declare" }
}

/** Committed generated files that are not what `grizzle generate` writes (GZ0910, GZ0911, GZ0912). */
export class Stale extends Data.TaggedError("Stale")<{
	readonly files: Arr.NonEmptyReadonlyArray<{
		readonly path: string
		readonly staleness: Staleness
	}>
}> {}

/** The drafts of these installations would break an object a running binding still uses (GZ0913). */
export class Breaking extends Data.TaggedError("Breaking")<{
	readonly roots: Arr.NonEmptyReadonlyArray<string>
}> {}

/** The engine faulted (GZ0920): none for this target, a crash, an internal compiler error, or a malformed answer. */
export class EngineFault extends Data.TaggedError("EngineFault")<{ readonly detail: string }> {}

/** A file the command line reads or writes failed at the file system. */
export class FileFault extends Data.TaggedError("FileFault")<{
	readonly path: string
	readonly detail: string
}> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** An installation's generated admin module, admin/<root>.ts, is missing or no admin module of it (GZ0915). */
export class AdminUnloaded extends Data.TaggedError("AdminUnloaded")<{
	readonly at: string
	readonly detail: string
}> {}

/** Another session held an installation's history lock past the lock-wait budget (GZ0916). */
export class Busy extends Data.TaggedError("Busy")<{
	readonly root: string
	readonly refusals: number
}> {}

/** An installation's applied history is no prefix of its committed folders (GZ0917). */
export class Diverged extends Data.TaggedError("Diverged")<{
	readonly at: string
	readonly detail: string
}> {}

/** A later folder met bindings leased under members no contract it accepts holds: those deployments drain first (GZ0918). */
export class Leased extends Data.TaggedError("Leased")<{
	readonly at: string
	readonly deployments: Arr.NonEmptyReadonlyArray<string>
}> {}

/**
 * A folder retiring contracts met a call past its call gate: the retirement barrier (the accepted contracts and the
 * leases ACCESS EXCLUSIVE NOWAIT) was refused, so the migration's transaction ends with the history as it was; migrate
 * again once the call ends (GZ0931).
 */
export class RetirementBusy extends Data.TaggedError("RetirementBusy")<{
	readonly at: string
	readonly contracts: Arr.NonEmptyReadonlyArray<string>
}> {}

/** migrate new: a `--step` module is missing, does not load, or its default export is no call of a write program (GZ0932). */
export class StepUnloaded extends Data.TaggedError("StepUnloaded")<{
	readonly file: string
	readonly detail: string
}> {}

/** migrate new: the program's own encoder refused a `--step` module's input at `path`, nothing drafted (GZ0933). */
export class StepRefused extends Data.TaggedError("StepRefused")<{
	readonly file: string
	readonly path: ReadonlyArray<string>
	readonly fault: string
}> {}

/** The installer may not grant CONNECT on the database, which a first folder's logins need (GZ0919). */
export class ConnectNotGrantable extends Data.TaggedError("ConnectNotGrantable")<{
	readonly at: string
}> {}

/**
 * The migrating role owns schemas, or objects in schemas, outside the installation (itself or through a role it is a
 * member of): one owner would bridge two installations by ownership, so the folder is refused before any statement
 * (GZ0924).
 */
export class OwnerBridges extends Data.TaggedError("OwnerBridges")<{
	readonly at: string
	readonly foreign: Arr.NonEmptyReadonlyArray<string>
}> {}

/**
 * The installation's types live in superuser-only extensions its database's extensions schema does not hold: only a
 * superuser creates one, so the folder is refused before its transaction, naming each and the schema it must sit in
 * (GZ0925).
 */
export class ExtensionsAbsent extends Data.TaggedError("ExtensionsAbsent")<{
	readonly at: string
	readonly missing: Arr.NonEmptyReadonlyArray<Readonly<{ extension: string; schema: string }>>
}> {}

/**
 * What an installer lacks of the standing the configuration's `installer` needs, each typed: the bootstrap superuser
 * is no superuser; a managed administrator may not create roles, may not create in the database, or holds no ADMIN
 * OPTION on a standing role of the installation.
 */
export type InstallerShortfall =
	| { readonly tag: "NotSuperuser" }
	| { readonly tag: "NoCreateRole" }
	| { readonly tag: "NoCreateOnDatabase" }
	| { readonly tag: "NoAdminOption"; readonly role: string }

/** migrate: the role running it lacks what its configured installer needs, refused before any folder (GZ0927). */
export class InstallerLacks extends Data.TaggedError("InstallerLacks")<{
	readonly at: string
	readonly installer: "bootstrapSuperuser" | "managedAdministrator"
	readonly lacks: Arr.NonEmptyReadonlyArray<InstallerShortfall>
}> {}

/** A stored large object: its id and its owner. */
export interface StoredLargeObject {
	readonly id: string
	readonly owner: string
}

/**
 * migrate: the database stores large objects, which no grizzle program writes (a psql login that set its read-only
 * default back, or another role): refused before any folder, each named with its owner and the statement that removes
 * it, which the operator runs; grizzle removes none (GZ0928).
 */
export class LargeObjectsStored extends Data.TaggedError("LargeObjectsStored")<{
	readonly at: string
	readonly objects: Arr.NonEmptyReadonlyArray<StoredLargeObject>
}> {}

/**
 * migrate: the installation is planned under plan advice On, but the server does not load pg_plan_advice for its
 * database, so its definer functions' SET clauses name a setting nothing defines: refused before any folder, printing
 * the statement the operator runs (a superuser's, or a holder of SET on the parameter's), then a new session (GZ0929).
 */
export class AdvicePreloadMissing extends Data.TaggedError("AdvicePreloadMissing")<{
	readonly at: string
	readonly database: string
}> {}

/**
 * migrate: a first install would hold more lock-table entries in its one transaction (`demand`, the sum of its fresh
 * installations' migrationLocks) than the server's whole lock table holds (`capacity`, PostgreSQL 19's NLOCKENTS): no
 * server state could run it, so it is refused before BEGIN (GZ0930).
 */
export class LockTableShort extends Data.TaggedError("LockTableShort")<{
	readonly demand: number
	readonly capacity: number
}> {}

/**
 * migrate cross: the v1 source does not read (its snapshot.json missing or no v1 snapshot), the database holds no table
 * the v1 snapshot names for a relation, or the Next installation is not installed yet (GZ0926).
 */
export class CrossSourceUnfit extends Data.TaggedError("CrossSourceUnfit")<{
	readonly at: string
	readonly detail: string
}> {}

/** The database refused a statement, or the connection failed (GZ0922). */
export class DatabaseFault extends Data.TaggedError("DatabaseFault")<{ readonly detail: string }> {}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export type CliReason =
	| ArgumentsMalformed
	| ConfigUnloaded
	| ConfigMalformed
	| Refused
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| ImportsRefused
	| ModuleFailed
	| RootMalformed
	| ModuleOutside
	| NoInstallation
	| SnapshotMissing
	| SnapshotMalformed
	| FolderExists
	| FolderMisnamed
	| OrdinalRepeated
	| ManifestMalformed
	| NotOwned
	| Symlinked
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| Stale
	| Breaking
	| EngineFault
	| FileFault
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	| AdminUnloaded
	| Busy
	| Diverged
	| Leased
	| RetirementBusy
	| StepUnloaded
	| StepRefused
	| ConnectNotGrantable
	| OwnerBridges
	| ExtensionsAbsent
	| InstallerLacks
	| LargeObjectsStored
	| AdvicePreloadMissing
	| LockTableShort
	| CrossSourceUnfit
	| DatabaseFault
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** What a reason prints, one line each, and the exit status it ends the process with. */
export interface Diagnostic {
	readonly lines: ReadonlyArray<string>
	readonly status: 1 | 2 | 70
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** What an installer lacks, as a diagnostic says it. */
const shortfallText = (l: InstallerShortfall): string => {
	switch (l.tag) {
		case "NotSuperuser":
			return 'is no superuser: connect as the bootstrap superuser, or state installer: "managedAdministrator"'
		case "NoCreateRole":
			return "may not create roles (CREATEROLE)"
		case "NoCreateOnDatabase":
			return "may not create in this database (CREATE on it)"
		case "NoAdminOption":
			return `holds no ADMIN OPTION on the installation's role ${l.role}, which it acts for`
	}
}

const importLine = (i: ImportRefusal): string =>
	`${i.module} GZ0010 a schema module imports only ${Arr.join(schemaImports, ", ")} and the schema modules the configuration lists, not ${jsonString(i.specifier)}: add the module it names to modules`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
const stalenessLine = (f: { readonly path: string; readonly staleness: Staleness }): string =>
	`${f.path} ${stalenessCodes[f.staleness].code} ${stalenessCodes[f.staleness].text}; run grizzle generate`

/**
 * A reason's diagnostic lines and exit status: the command line's codes. GZ0901 the configuration file is missing or
 * does not load (2); GZ0902 its default export is malformed, named by setting (2); GZ0903 malformed arguments (2);
 * GZ0904 a schema module failed to run (1); GZ0905 a schema module lies outside the project root or in migrations/,
 * node_modules/ or a hidden directory, or an installation's root is no plain path segment (1); GZ0906 a committed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * migrations/<key>/ holds no snapshot, or one that is no canonical JSON text (1); GZ0907 migrate new: the folder a draft
 * would write exists (1); GZ0908 grizzle.generated.json is malformed, or names a path generate may not own (1); GZ0909 generate answers a
 * file on disk that grizzle.generated.json does not name (1); GZ0914 a generated file's path passes through a symbolic
 * link (1); GZ0910, GZ0911, GZ0912 check: a file
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * migrations/<key>/<n>_<name>/ holds no snapshot, or one that is no canonical JSON text (1); GZ0907 migrate new: the folder a draft
 * would write exists (1); GZ0908 grizzle.generated.json is malformed, or names a path generate may not own (1); GZ0909 generate answers a
 * file on disk that grizzle.generated.json does not name (1); GZ0914 a generated file's path passes through a symbolic
 * link (1); GZ0915 migrate: an installation's admin/<root>.ts is missing or no admin module of it (1); GZ0916 migrate:
 * another session held the history lock past --lock-wait (1); GZ0917 migrate: the applied history is no prefix of the
 * committed folders (1); GZ0918 migrate: a later folder met bindings leased under members no contract it accepts holds, whose deployments drain first (1); GZ0919
 * migrate: the installer may not grant CONNECT on the database a first folder's logins connect to (1); GZ0922 migrate: the database refused a statement or the connection failed (70); GZ0910,
 * GZ0911, GZ0912 check: a file
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * the engine answers is not on disk, one on disk differs, a recorded generated file the engine no longer answers (1); GZ0913 plan: an installation's drafts would break objects a running
 * binding uses (1); GZ0920 the
 * engine faulted: none for this target, a digest that does not hold, a crash, an unreadable request, an internal
 * compiler error, an answer not of the protocol (70); GZ0921 a file read or write failed (70). Engine and schema
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * refusals print at their TypeScript lines with their own codes (1).
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * refusals print at their TypeScript lines with their own codes (1); GZ0010 a schema module imported outside its
 * confinement (1); GZ0923 a committed migration folder is misnamed, or shares its ordinal with another (1); GZ0924
 * migrate: the migrating role owns schemas or objects outside the installation, naming them (1); GZ0925 migrate: a
 * superuser-only extension the installation's types need is absent, naming it and its schema (1); GZ0926 migrate cross: the v1
 * source does not read, the database holds no table it names, or the Next installation is not installed yet (1);
 * GZ0927 migrate: the role running it lacks what its configured installer needs, naming each lack (1); GZ0928 migrate:
 * the database stores large objects, each named with its owner and the lo_unlink the operator runs; none removed (1);
 * GZ0929 migrate: planned under plan advice On, the database's sessions load no pg_plan_advice, naming the ALTER
 * DATABASE the operator runs (1); GZ0930 migrate: a first install's lock demand passes the server's whole lock table (1);
 * GZ0931 migrate: a call holds the call gate while a folder retires contracts, nothing applied (1); GZ0932 migrate new: a
 * --step module is missing, does not load, or exports no call of a write program (2); GZ0933 migrate new: the program's
 * encoder refused a --step module's input, nothing drafted (1).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 */
export const diagnosticOf = (reason: CliReason): Diagnostic => {
	switch (reason._tag) {
		case "ArgumentsMalformed":
			return { lines: [`grizzle GZ0903 ${reason.detail}`], status: 2 }
		case "ConfigUnloaded":
			return {
				lines: [`${reason.file} GZ0901 the configuration does not load: ${reason.detail}`],
				status: 2
			}
		case "ConfigMalformed":
			return { lines: [`${reason.file} GZ0902 ${faultText(reason.fault)}`], status: 2 }
		case "Refused":
			return { lines: reason.diagnostics, status: 1 }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "ImportsRefused":
			return { lines: Arr.map(reason.imports, importLine), status: 1 }
		case "ModuleFailed":
			return {
				lines: [`${reason.file} GZ0904 a schema module failed to run: ${reason.detail}`],
				status: 1
			}
		case "RootMalformed":
			return {
				lines: [
					`${reason.file} GZ0905 the installation ${reason.root} is no plain path segment (no separator, not hidden, not node_modules), or is declared twice`
				],
				status: 1
			}
		case "ModuleOutside":
			return {
				lines: [
					`${reason.file} GZ0905 the schema module ${reason.module} lies outside the project root, or in migrations/, node_modules/ or a hidden directory`
				],
				status: 1
			}
		case "NoInstallation":
			return {
				lines: [`${reason.file} GZ0905 the schema modules declare no installation`],
				status: 1
			}
		case "SnapshotMissing":
			return {
				lines: [`${reason.folder} GZ0906 the installation's folder holds no snapshot.json`],
				status: 1
			}
		case "SnapshotMalformed":
			return {
				lines: [
					`${reason.snapshot} GZ0906 the snapshot is no canonical JSON text: ${reason.detail}`
				],
				status: 1
			}
		case "FolderExists":
			return {
				lines: [`${reason.folder} GZ0907 the folder exists: a draft never rewrites a folder`],
				status: 1
			}
		case "FolderMisnamed":
			return {
				lines: [
					`${reason.folder} GZ0923 a migration folder is named <ordinal>_<name>: an ordinal of no leading zero, at least 1, and the name migrate new took`
				],
				status: 1
			}
		case "OrdinalRepeated":
			return {
				lines: [
					`${reason.folders[1]} GZ0923 the folder's ordinal is ${reason.folders[0]}'s too: each folder of an installation has its own`
				],
				status: 1
			}
		case "ManifestMalformed":
			return {
				lines: [
					`${reason.file} GZ0908 the record of generated files is malformed; restore it from version control`
				],
				status: 1
			}
		case "NotOwned":
			return {
				lines: [
					`${reason.path} GZ0909 generate answers a file it does not own; move or delete the file on disk`
				],
				status: 1
			}
		case "Symlinked":
			return {
				lines: [
					`${reason.path} GZ0914 a generated file's path passes through a symbolic link; replace the link with a directory`
				],
				status: 1
			}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "Stale":
			return { lines: Arr.map(reason.files, stalenessLine), status: 1 }
		case "Breaking":
			return {
				lines: Arr.map(
					reason.roots,
					(root) => `${root} GZ0913 the drafts would break objects a running binding uses`
				),
				status: 1
			}
		case "EngineFault":
			return { lines: [`grizzle-compile GZ0920 ${reason.detail}`], status: 70 }
		case "FileFault":
			return { lines: [`${reason.path} GZ0921 ${reason.detail}`], status: 70 }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "AdminUnloaded":
			return { lines: [`${reason.at} GZ0915 ${reason.detail}`], status: 1 }
		case "Busy":
			return {
				lines: [
					`${reason.root} GZ0916 another session held the migration history's lock past --lock-wait (${reason.refusals} refusals)`
				],
				status: 1
			}
		case "Diverged":
			return { lines: [`${reason.at} GZ0917 ${reason.detail}`], status: 1 }
		case "Leased":
			return {
				lines: [
					`${reason.at} GZ0918 ${Arr.join(reason.deployments, ", ")} still lease bindings no contract the folder accepts holds: each drains first`
				],
				status: 1
			}
		case "RetirementBusy":
			return {
				lines: [
					`${reason.at} GZ0931 a call holds the call gate while this folder retires ${Arr.join(reason.contracts, ", ")}: nothing was applied; migrate again once the call ends`
				],
				status: 1
			}
		case "StepUnloaded":
			return {
				lines: [`${reason.file} GZ0932 ${reason.detail}`],
				status: 2
			}
		case "StepRefused":
			return {
				lines: [
					`${reason.file} GZ0933 the program's encoder refuses the step's input at ${jsonString(Arr.join(reason.path, "."))}: ${reason.fault}; nothing was drafted`
				],
				status: 1
			}
		case "ConnectNotGrantable":
			return {
				lines: [
					`${reason.at} GZ0919 the installer may not grant CONNECT on this database (CONNECT WITH GRANT OPTION), which the installation's logins connect by`
				],
				status: 1
			}
		case "OwnerBridges":
			return {
				lines: [
					`${reason.at} GZ0924 the migrating role owns ${Arr.join(reason.foreign, ", ")} outside this installation, so one owner would bridge two installations: migrate each installation as a role that owns only it`
				],
				status: 1
			}
		case "ExtensionsAbsent":
			return {
				lines: Arr.map(
					reason.missing,
					(m) =>
						`${reason.at} GZ0925 the extension ${m.extension} is not installed in ${m.schema}, and only a superuser may create it: as a superuser, run CREATE EXTENSION ${m.extension} SCHEMA ${m.schema} in this database, then migrate again`
				),
				status: 1
			}
		case "InstallerLacks":
			return {
				lines: Arr.map(
					reason.lacks,
					(l) => `${reason.at} GZ0927 the ${reason.installer} installer ${shortfallText(l)}`
				),
				status: 1
			}
		case "LargeObjectsStored":
			return {
				lines: Arr.map(
					reason.objects,
					(o) =>
						`${reason.at} GZ0928 large object ${o.id} of ${o.owner} is stored, a write no grizzle program makes; grizzle removes none: to remove it, run SELECT lo_unlink(${o.id}) as its owner or a role acting for it, then migrate again`
				),
				status: 1
			}
		case "AdvicePreloadMissing":
			return {
				lines: [
					`${reason.at} GZ0929 the installation plans under planAdvice "on", but this database's sessions do not load pg_plan_advice: as a superuser, run ALTER DATABASE "${Str.replaceAll('"', '""')(reason.database)}" SET session_preload_libraries = 'pg_plan_advice', then migrate again (or state planAdvice: "off")`
				],
				status: 1
			}
		case "LockTableShort":
			return {
				lines: [
					`grizzle GZ0930 the first install holds ${reason.demand} lock-table entries in its one transaction, more than the server's whole lock table holds (${reason.capacity}: max_locks_per_transaction x (max_connections + autovacuum_worker_slots + max_worker_processes + max_wal_senders + 2 + max_prepared_transactions)): raise max_locks_per_transaction and restart the server, then migrate again`
				],
				status: 1
			}
		case "CrossSourceUnfit":
			return { lines: [`${reason.at} GZ0926 ${reason.detail}`], status: 1 }
		case "DatabaseFault":
			return { lines: [`grizzle GZ0922 ${reason.detail}`], status: 70 }
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
}

export class CliError extends Data.TaggedError("CliError")<{ readonly reason: CliReason }> {
	override get message(): string {
		return Arr.join(diagnosticOf(this.reason).lines, "\n")
	}
}

/** Fails with `reason`. */
export const cliError = (reason: CliReason): CliError => new CliError({ reason })
