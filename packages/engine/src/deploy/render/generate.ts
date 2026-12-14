import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	lastNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { catchRefusal, everyProperty, Refusal, unwrap } from "#compiler/core/canonical.ts"
import {
	type CompileError,
	crossingRecreates,
	malformedArtifact,
	unsupportedMigration
} from "#compiler/core/errors.ts"
import { ownedDigest } from "#compiler/core/fingerprint.ts"
import {
	identifierOf,
	identity,
	type InstallationKey,
	roleNameForm,
	TemporaryCensus
} from "#compiler/core/identity.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import {
	type LawId,
	type SchemaFingerprint,
	SchemaFingerprint as toSchemaFingerprint
} from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { tableMaxColumns } from "#compiler/core/page.ts"
import { type Phases, phased } from "#compiler/core/phase.ts"
import { recordedSources } from "#compiler/deploy/admission/manifest.ts"
import { asidesOf, setAside } from "#compiler/deploy/diff/aside.ts"
import { applyDeclarations, declaredWrites, handleRenames } from "#compiler/deploy/diff/declared.ts"
import { diff } from "#compiler/deploy/diff/diff.ts"
import {
	actionOf,
	type Declarations,
	draftedStatements,
	type MigrationPlan,
	noDeclarations,
	type Swap
} from "#compiler/deploy/diff/plan.ts"
import { crossingEnd, type Relocated, relocated } from "#compiler/deploy/diff/relocate.ts"
import {
	type InPlaceRenames,
	refuseRecreation,
	type RenamedInPlace,
	renamedInPlace
} from "#compiler/deploy/diff/renamed.ts"
import { runnerRows } from "#compiler/deploy/ledger/ledger.ts"
import { type FolderOrdinal, ordinalAfter } from "#compiler/deploy/ledger/ordinal.ts"
import { fileLockSets, migrationCatalog, StandingIndexes } from "#compiler/deploy/locks/demand.ts"
import { planFiles } from "#compiler/deploy/phases/files.ts"
import {
	type AdvisedFile,
	advisedFiles,
	boundSteps,
	indexesBeforeReaders,
	stepReading
} from "#compiler/deploy/render/advise.ts"
import {
	crossingMigrationName,
	type CustomMeta,
	type DecisionRecord,
	type DraftedFolder,
	type DraftedMeta,
	type FolderLaws,
	type FolderNaming,
	folderName,
	metaDeclarationsOf,
	type MigrationFolder,
	type MigrationName,
	provedRecord,
	writeMeta
} from "#compiler/deploy/render/folder.ts"
import { derivedMigrationName } from "#compiler/deploy/render/naming.ts"
import { assertSourcesAsRecorded } from "#compiler/deploy/render/sources.ts"
import { recordFile, renderFile, spellFile } from "#compiler/deploy/render/sql.ts"
import {
	derivedOf,
	reportOf,
	discontinuedRoster,
	finishSnapshot,
	rosterFates,
	targetState,
	withAttnums
} from "#compiler/deploy/snapshot/build.ts"
import { installedState } from "#compiler/deploy/snapshot/read.ts"
import {
	type DeploySnapshot,
	type InstallationState,
	type PriorSnapshot,
	type SnapshotContent,
	type SnapshotFile
} from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import type { ConstraintEntry } from "#compiler/ir/products.ts"
import { displaysOf } from "#compiler/physical/install/comments.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { assertFolderCreatesHeld } from "#compiler/physical/obligations/created.ts"
import { parseIdent, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import type { SqlStatement } from "#compiler/sql/ast.ts"
import { printStatement } from "#compiler/sql/print.ts"

/** What a schema's draft is drafted from: `grizzle check`'s plan, and `grizzle generate`'s before it names the folder. */
export interface DraftInput {
	/** The snapshot the draft starts from: the committed one, or the empty one (`emptySnapshot`) before the schema's
	 * first migration. */
	readonly previous: PriorSnapshot
	/** The current schema's installation, compiled with every extension it needs (derived relations, the workload's
	 * access paths and statistics), as a fresh install would be: its logins' programs' access, their access requests and
	 * its live plan, which the snapshot records, are its own (deploy/snapshot/build.ts targetState). */
	readonly installation: Installation
	/** The renames and drops this migration declares (`--rename`, `--drop`). */
	readonly declared: Declarations
}

/** A draft and how `grizzle generate` names its folder: by `--name` or after its change, and its ordinal. */
interface GenerateInput extends DraftInput {
	readonly naming: FolderNaming
	/** The successor of the committed chain's last folder's (ledger/ordinal.ts ordinalAfter). */
	readonly ordinal: FolderOrdinal
}

/** What a draft changes: nothing, so the folder holds no file and the snapshot is the previous one; or the schema or
 * workload. */
type DraftChange = "none" | "schema"

/** A draft whose folder is `F`: what it changes, its folder, the folder's decision record, what the new snapshot's
 * files hold (SnapshotFile), the snapshot and the installation's derived runtime facts snapshot.json records beside it,
 * and the plan the folder's files render. The snapshot's files are written from them where they are written
 * (deploy/snapshot/build.ts writeSnapshot), and snapshot.json alone where it is read (writeRuntimeSnapshot). */
interface DraftOf<F> extends SnapshotFile {
	readonly change: DraftChange
	/** The crossing's folder, the one before `folder`, where the draft relocates a former layout (PlannedCrossing). */
	readonly crossing: DraftedCrossing<F>
	readonly folder: F
	/** The folder's decisions, as `grizzle check` reads them from its meta.json, of the one reading that proves them
	 * (provedRecord). */
	readonly record: DecisionRecord
	readonly plan: MigrationPlan
	/** The plan's files, each as it writes its drafts and with the advice its transaction runs under, which meta.json
	 * records (render/advise.ts AdvisedFile): the plans the advice is printed of, every data step's bound. */
	readonly files: ReadonlyArray<AdvisedFile>
}

/** A draft's crossing rendered, its folder `F` unnamed or named: none, or its folder and the folder's decision record. */
type DraftedCrossing<F> =
	| { readonly kind: "none" }
	| { readonly kind: "crossing"; readonly folder: F; readonly record: DecisionRecord }

/** A draft before its folder is named: the folder's meta.json and files, as a test renders the plan (draftOf). */
export type MigrationDraft = DraftOf<Omit<DraftedFolder, "name">>

/** A draft whose folder is named `<ordinal>_<name>`, as `grizzle generate` writes it. */
export type GenerateResult = DraftOf<DraftedFolder>

/** One table's constraint names to their laws (FolderConstraintLaws), each also under every name `swaps` builds it
 * under on `table`. */
const builtUnder = (
	table: string,
	named: Readonly<Record<string, ConstraintEntry>>,
	swaps: ReadonlyArray<Swap>
): Readonly<Record<string, NonEmptyReadonlyArray<LawId>>> =>
	Object.fromEntries(
		Object.entries(named).flatMap(
			([name, { laws }]): ReadonlyArray<readonly [string, NonEmptyReadonlyArray<LawId>]> => [
				[name, laws],
				...swaps
					.filter((s) => s.table.name === table && s.of === name)
					.map((s) => [s.name, laws] as const)
			]
		)
	)

/**
 * The laws a refusal of a folder that installs `snapshot` over `previous` names (FolderLaws): every constraint that
 * stands while the folder runs, the target's, each table's also under every name the folder's `swaps` build it under,
 * and the previous installation's on every owner the target holds none of, which a statement of the folder can break
 * before the folder drops it, a stored table its form's change renames among them; and the level schemas of both.
 */
const folderLaws = (
	snapshot: InstallationState,
	previous: InstallationState,
	swaps: ReadonlyArray<Swap>
): FolderLaws => {
	const target = snapshot.constraintToLaw
	const before = previous.constraintToLaw
	return {
		schemas: [...new Set([...snapshot.levels, ...previous.levels].map((l) => l.schema))],
		constraintToLaw: {
			tables: Object.fromEntries(
				[
					...Object.entries(target.tables).map(
						([table, named]) => [table, builtUnder(table, named, swaps)] as const
					),
					...Object.entries(before.tables).flatMap(([table, named]) =>
						Object.hasOwn(target.tables, table)
							? []
							: [[table, builtUnder(table, named, [])] as const]
					)
				].toSorted(([a], [b]) => compareStrings(a, b))
			),
			domains: Object.fromEntries(
				[
					...Object.entries(target.domains),
					...Object.entries(before.domains).filter(
						([domain]) => !Object.hasOwn(target.domains, domain)
					)
				].toSorted(([a], [b]) => compareStrings(a, b))
			)
		}
	}
}

/** A draft as a pure function: the plan (planMigration), then its folder rendered, unnamed (draftOf).
 *
 * draftMigration drafts the next folder of a declared schema from its previous committed snapshot (the empty snapshot
 * before the first migration), the current schema's compiled installation and its logins' workloads: it builds the
 * target snapshot state with the ledger's objects, diffs the two, groups the plan into files and renders them, with
 * meta.json's decision record. It returns the folder's contents and the new snapshot. It reads no file and no clock. The
 * installation is compiled under the codes drafted from `previous`'s (ir/codes.ts draftCodebook over snapshot/build.ts
 * codebookOf): codes that give a code `previous` recorded another meaning are a defect of the caller, never drafted.
 *
 * A schema whose target equals its previous snapshot drafts nothing: the change is none, the snapshot is the previous
 * one and the folder holds no file, so the CLI can report that there is nothing to generate. */
export const draftMigration = (
	input: DraftInput,
	phases: Phases
): Result.Result<MigrationDraft, CompileError> =>
	Result.flatMap(planMigration(input), (planned) => draftOf(planned, phases))

/** A draft's crossing (crossingOf): none, or its folder and the record it leaves (`target`), under its own fingerprint. */
export type PlannedCrossing =
	| { readonly kind: "none" }
	| {
			readonly kind: "crossing"
			readonly folder: PlannedFolder
			readonly target: InstallationState
	  }

/** A folder before it is rendered: its plan, its files, and what its rendering reads beside them (FolderInput). */
interface PlannedFolder {
	readonly plan: MigrationPlan
	/** The plan's files, each as it writes its drafts and with the advice its transaction runs under (render/advise.ts). */
	readonly files: ReadonlyArray<AdvisedFile>
	readonly rendering: FolderInput
}

/**
 * The fingerprint of the record a crossing leaves: the digest, in the domain `crossing-snapshot`, of the snapshot it
 * starts from and the text of each of its statements, so a crossing is a function of both and no other snapshot's.
 */
const crossingFingerprint = (
	source: SchemaFingerprint,
	statements: ReadonlyArray<SqlStatement>
): SchemaFingerprint =>
	toSchemaFingerprint(
		ownedDigest(
			"crossing-snapshot",
			{ source, statements: statements.map(printStatement) },
			everyProperty
		)
	)

/** What a crossing runs, in order, and the record it leaves (crossedOf). */
export interface Crossed {
	readonly previous: InstallationState
	readonly statements: ReadonlyArray<SqlStatement>
}

/**
 * The crossing of a record its relocation carries (diff/relocate.ts Relocated) and renames in place (diff/renamed.ts
 * RenamedInPlace), in the one order every statement of it is read under: the relocation's carrying first (its locks,
 * the internals schema it creates, each object moved and renamed into it, the old-colour guard), every name of which is
 * the record's; then the renames, each level's schema, each schema of whole views, then each role; then the
 * relocation's restating (the founded tables, the restated functions and guards, the grants), which name the target's
 * schemas and roles, so each runs once the name it reads stands. Between them, where the record crosses at all (it
 * relocates or renames), a move of every role the crossing keeps under its name onto itself (RoleCrossing `stays`),
 * which carries it to the connection's role space where the crossing moves the installation to another, and sends
 * nothing where it does not; and last, the crossing's end (diff/relocate.ts crossingEnd), the end of every other session of the
 * installation's logins, which sets the count the receipt reads, so every crossing ends with it. A record of this
 * grizzle's layout and names crosses nothing: no statement, no role moved, no session ended. The record it leaves is
 * the renames'.
 */
export const crossedOf = (
	relocation: Relocated,
	renamed: RenamedInPlace,
	stays: ReadonlyArray<string>,
	internals: string
): Crossed => {
	const crosses = [...relocation.carried, ...renamed.statements, ...relocation.restated].length > 0
	return {
		previous: renamed.previous,
		statements: crosses
			? [
					...relocation.carried,
					...renamed.statements,
					...stays.map((role): SqlStatement => ({ kind: "rename", object: "ROLE", name: role, to: role })),
					...relocation.restated,
					crossingEnd(internals)
				]
			: []
	}
}

/**
 * The crossing a draft opens with where its record relocates (diff/relocate.ts) or renames in place (diff/renamed.ts):
 * a folder of its own, the relocation, its grants and then the renames in one setup file, every statement of it
 * transactional, so `grizzle migrate` applies it in one transaction (adapter/migrate/apply.ts ledgerPlaces) by
 * construction, whatever the rest of the diff holds; and the record it leaves, which the next folder, the rest of the
 * diff, starts from. None where the record neither relocates nor renames anything.
 */
const crossingOf = (
	original: InstallationState,
	crossed: Crossed,
	installation: Installation,
	target: SnapshotContent
): PlannedCrossing => {
	if (!isNonEmpty(crossed.statements)) {
		return { kind: "none" }
	}
	const plan: MigrationPlan = {
		steps: crossed.statements.map((statement) => ({
			slot: "setup.drop",
			draft: actionOf(statement)
		})),
		swaps: []
	}
	const reading = stepReading(installation, [])
	const standing = new StandingIndexes(original)
	return {
		kind: "crossing",
		folder: {
			plan,
			files: advisedFiles(planFiles(plan), reading, standing, boundSteps(plan, reading, standing)),
			rendering: {
				previous: original,
				schema: installation.names.schema,
				objects: target.manifest.objects,
				declared: noDeclarations
			}
		},
		target: {
			...crossed.previous,
			fingerprint: crossingFingerprint(original.fingerprint, crossed.statements)
		}
	}
}

/** The names the record `record` holds for objects of the graph identity kind `kind`, a schema's or a role's. */
const heldNames = (record: InstallationState, kind: "schema" | "role"): ReadonlySet<string> =>
	new Set(
		record.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === kind ? [g.name] : []
		})
	)

/**
 * `renames`, each onto a name `held` holds for no other object, or for one a rename of `renames` frees first: a rename
 * onto a name another object keeps, or a cycle of renames, which no order of `ALTER ... RENAME TO` carries out, is
 * refused (renamedOntoHeld), naming its first link.
 */
const freedRenames = (
	renames: ReadonlyMap<string, string>,
	held: ReadonlySet<string>,
	object: "schema" | "role"
): ReadonlyMap<string, string> => {
	const refuse = (from: string, to: string): never => {
		throw new Refusal(
			unsupportedMigration(SourceLoc(`${object} ${from}`, []), {
				kind: "renamedOntoHeld",
				object,
				from,
				to
			})
		)
	}
	for (const [from, to] of renames) {
		if (held.has(to) && !renames.has(to)) {
			refuse(from, to)
		}
	}
	const left = new Map(renames)
	while (left.size > 0) {
		const free = [...left].filter(([, to]) => !left.has(to))
		const [stuck] = [...left]
		if (free.length === 0 && stuck !== undefined) {
			refuse(stuck[0], stuck[1])
		}
		for (const [from] of free) {
			left.delete(from)
		}
	}
	return renames
}

/** The pairs of `pairs` whose two names differ: a rename in place; an identity pair is none. */
const moved = (pairs: ReadonlyArray<readonly [string, string]>): ReadonlyMap<string, string> =>
	new Map(pairs.filter(([from, to]) => from !== to))

/**
 * The names a crossing renames in place (diff/renamed.ts InPlaceRenames), from the record `record` the relocation leaves
 * to the target `target` of the installation of key `key`, each paired by a name both state, never by a position or the
 * directory the record stands in:
 * - a level's schema by its level: the record's level with the target's of the same declared name, or of the name a
 *   declared level rename gives it (`declared`, `--rename %Old=%New`);
 * - a level's schema of whole views by its level's schema (core/identity.ts identity.wholeSchema), where the record holds
 *   one;
 * - a login's role by its login's name (InstallationState `logins`), but a login a declaration renames, whose role its
 *   rename carries (diff/declared.ts loginRenamed);
 * - a theory role by its declared name, which its role leads with its installation's lead: `<key>__` in the target
 *   (core/identity.ts roleOf), and in a record of a grizzle before keys the installed level's schema, its last, and
 *   `__`, the lead that grizzle gave it.
 * - every other role the record names under its installed lead, a login or a theory role the target retires, by the
 *   key's lead before the same stem, so its declared drop after the crossing names it as the key does.
 * A name the record holds that no pair reaches stays, for the diff after the crossing, whose drops are declared or
 * refused (diff/renamed.ts refuseRecreation); every rename onto a name the record keeps for another object is refused
 * (freedRenames).
 */
const inPlaceRenames = (
	prior: PriorSnapshot,
	target: SnapshotContent,
	key: InstallationKey,
	declared: Declarations
): RoleCrossing => {
	switch (prior.kind) {
		case "empty":
			return noRenames
		case "installed":
			return installedRenames(prior, target, key, declared)
	}
}

/**
 * What a crossing does to the record's names (inPlaceRenames): the names it renames (diff/renamed.ts InPlaceRenames),
 * and every role of the record it keeps under its name (`stays`), each stated as a move of the role onto itself, its
 * `from` filled under the role space the database holds the record's roles in and its `to` under the connection's, so a
 * crossing that also moves the installation to another role space moves every role, and one that does not sends none
 * of them (adapter/migrate/input.ts filledTarget, a Same move).
 */
interface RoleCrossing {
	readonly renames: InPlaceRenames
	/** The roles of the logins a declaration renames, each to its renamed login's target role: the crossing moves
	 * them where it crosses at all (a record before keys, whose roles move to the key's names and space); a record
	 * that crosses nothing leaves them to the declaration (diff/declared.ts loginRenamed). */
	readonly declaredLogins: ReadonlyMap<string, string>
	readonly stays: ReadonlyArray<string>
}

/** The renames of a crossing from an empty snapshot: none, since it installs nothing to rename or keep. */
const noRenames: RoleCrossing = {
	renames: { schemas: new Map(), wholeViews: new Map(), roles: new Map() },
	declaredLogins: new Map(),
	stays: []
}

/** The renames of a crossing from an installed record (inPlaceRenames), whose levels are never none. */
const installedRenames = (
	record: DeploySnapshot,
	target: SnapshotContent,
	key: InstallationKey,
	declared: Declarations
): RoleCrossing => {
	const levelRenamed = new Map<string, string>(
		declared.renames.flatMap((r) => (r.kind === "level" ? [[r.from.level, r.to.level] as const] : []))
	)
	const targetLevels = new Map(target.levels.map((l) => [l.name, l] as const))
	const levelPairs = record.levels.flatMap((l) => {
		const now = targetLevels.get(levelRenamed.get(l.name) ?? l.name)
		return now === undefined ? [] : [[l, now] as const]
	})
	const schemas = heldNames(record, "schema")
	const targetSchemas = new Set(
		target.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === "schema" ? [g.name] : []
		})
	)
	/** A level's schema of whole views the record holds, renamed to the target's only where the target holds one: a
	 * schema of whole views the target lays none of is no object of the target's, so it stays as the record names it
	 * and the diff after the crossing drops it with its views, never kept under a name the target does not give. */
	const wholes = levelPairs.flatMap(([was, now]): ReadonlyArray<readonly [string, string]> => {
		const from = identifierOf(identity.wholeSchema(was.schema))
		const to = identifierOf(identity.wholeSchema(now.schema))
		return schemas.has(from) && targetSchemas.has(to) ? [[from, to]] : []
	})
	const loginRenamed = new Map<string, string>(
		declared.renames.flatMap((r) => (r.kind === "login" ? [[r.from.login, r.to.login] as const] : []))
	)
	const renamedInto = new Set(loginRenamed.values())
	const loginPairs = Object.entries(record.logins).flatMap(
		([login, role]): ReadonlyArray<readonly [string, string]> => {
			const now = target.logins[login]
			return now === undefined || loginRenamed.has(login) || renamedInto.has(login) ? [] : [[role, now]]
		}
	)
	const declaredLoginPairs = Object.entries(record.logins).flatMap(
		([login, role]): ReadonlyArray<readonly [string, string]> => {
			const to = loginRenamed.get(login)
			const now = to === undefined ? undefined : target.logins[to]
			return now === undefined ? [] : [[role, now]]
		}
	)
	const roles = heldNames(record, "role")
	const loginRoles = new Set<string>(Object.values(record.logins))
	const recordLead = `${lastNonEmpty(record.levels).schema}__`
	const keyLead = `${key}__`
	const targetLogins = new Set<string>(Object.values(target.logins))
	const theoryPairs = target.manifest.objects.flatMap(
		(o): ReadonlyArray<readonly [string, string]> => {
			const g = parseIdent(o.ident)
			if (g.kind !== "role" || targetLogins.has(g.name) || !g.name.startsWith(keyLead)) {
				return []
			}
			const from = `${recordLead}${g.name.slice(keyLead.length)}`
			return roles.has(from) && !loginRoles.has(from) ? [[from, g.name]] : []
		}
	)
	const hashedOf = (names: Iterable<string>, form: "liveSource" | "functionOwner"): ReadonlyArray<string> =>
		[...names].filter((name) => roleNameForm(name, { kind: "keyed" }) === form)
	const targetRoles = new Set(
		target.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === "role" ? [g.name] : []
		})
	)
	const hashedPairs = (["liveSource", "functionOwner"] as const).flatMap(
		(form): ReadonlyArray<readonly [string, string]> => {
			const [was, ...wasMore] = hashedOf(roles, form)
			const [now, ...nowMore] = hashedOf(targetRoles, form)
			return was !== undefined && now !== undefined && wasMore.length === 0 && nowMore.length === 0
				? [[was, now]]
				: []
		}
	)
	const kept = new Set([...loginPairs, ...theoryPairs, ...hashedPairs, ...declaredLoginPairs].map(([from]) => from))
	/** Every other role the record names under its lead, a login or a theory role the target retires among them,
	 * moves to the name the key gives the same stem, so no folder after the crossing names a role by a former
	 * spelling: its declared drop reads it as the key's. */
	const retiredPairs = [...roles].flatMap((from): ReadonlyArray<readonly [string, string]> =>
		recordLead !== keyLead && !kept.has(from) && from.startsWith(recordLead)
			? [[from, `${keyLead}${from.slice(recordLead.length)}`]]
			: []
	)
	const rolePairs = [...loginPairs, ...theoryPairs, ...hashedPairs, ...retiredPairs]
	const paired = new Set([...rolePairs, ...declaredLoginPairs].map(([from]) => from))
	return {
		renames: {
			schemas: freedRenames(
				moved(levelPairs.map(([was, now]) => [was.schema, now.schema] as const)),
				schemas,
				"schema"
			),
			wholeViews: freedRenames(moved(wholes), schemas, "schema"),
			roles: freedRenames(moved(rolePairs), roles, "role")
		},
		declaredLogins: moved(declaredLoginPairs),
		stays: [
			...rolePairs.filter(([from, to]) => from === to).map(([from]) => from),
			...[...roles].filter((role) => !paired.has(role))
		].toSorted(compareStrings)
	}
}

/**
 * A crossing keeps every view it carries that the target lays too: the folder after a crossing drops no view the record
 * the crossing leaves, `crossed`, holds and the target `target` holds under the same name, so a view the crossing
 * renamed in place with its schema keeps its OID and grants; a view the target lays none of is retired, dropped as the
 * diff drops any object the target lacks; a drop of a kept one,
 * which a draft makes where the view's statement differs from the target's (a body that names a renamed object by an
 * alias the rename left), is refused as the view's recreation (CrossingRecreates), and the change it would carry is a
 * migration of its own after the crossing.
 */
const keptViews = (
	crossed: InstallationState,
	target: SnapshotContent,
	plan: MigrationPlan,
	key: InstallationKey
): Result.Result<void, CompileError> => {
	const held = new Set(crossed.manifest.objects.map((o) => o.ident))
	const laid = new Set(target.manifest.objects.map((o) => o.ident))
	for (const step of plan.steps) {
		for (const s of draftedStatements(step.draft)) {
			if (s.kind === "drop" && s.object === "VIEW") {
				const name = `${s.name.schema}.${s.name.name}`
				const ident = qualifiedIdent("view", s.name.schema, s.name.name)
				if (held.has(ident) && laid.has(ident)) {
					return Result.err(
						crossingRecreates(
							SourceLoc(`grizzle generate of installation ${key}`, []),
							"view",
							name,
							"recreated"
						)
					)
				}
			}
		}
	}
	return Result.ok(undefined)
}

/**
 * The plan of the next folder of a declared schema from its previous committed snapshot (PlannedDraft): the target
 * snapshot state built with the ledger's objects, the two diffed, and the new snapshot, before the folder is rendered.
 */
export const planMigration = (input: DraftInput): Result.Result<PlannedDraft, CompileError> =>
	catchRefusal(() => {
		const { installation } = input
		/** The installation's checks, written once: their digests the snapshot records, their queries the diff drafts. */
		const checks = lawChecks(installation)
		const state = unwrap(targetState({ installation, checks }))
		const installedKey = installation.names.key
		if (input.previous.key !== installedKey) {
			throw new Refusal(
				malformedArtifact(
					"snapshot",
					["key"],
					`a previous snapshot of installation ${installedKey}; it is of installation ${input.previous.key}`
				)
			)
		}
		/** What the database holds as the draft starts, read once (snapshot/read.ts installedState), as it stands once
		 * the objects it holds where the target places them in another schema moved there (diff/relocate.ts). */
		const original = installedState(input.previous)
		/** The record's schemas and roles the crossing renames in place to the target's names (diff/renamed.ts), paired
		 * once, on the record as the database holds it: the relocation grants the internals schema to each role under
		 * the name it ends with, and the renames run after it, in the same crossing. */
		const roleCrossing = inPlaceRenames(input.previous, state, installedKey, input.declared)
		/** Whether the record crosses at all: it relocates, or the key renames a schema or role of it. A record that
		 * crosses nothing leaves a declared login rename to the declarations, as any draft does. */
		const crosses =
			roleCrossing.renames.schemas.size + roleCrossing.renames.wholeViews.size + roleCrossing.renames.roles.size >
				0 ||
			(({ carried, restated }) => carried.length + restated.length > 0)(
				relocated(original, state, installation.names.schema, roleCrossing.renames)
			)
		const inPlace: RoleCrossing = crosses
			? {
					...roleCrossing,
					renames: {
						...roleCrossing.renames,
						roles: new Map([...roleCrossing.renames.roles, ...roleCrossing.declaredLogins])
					}
				}
			: noRenames
		const relocation = relocated(original, state, installation.names.schema, inPlace.renames)
		/** The record the renames leave, its logins named as the declared login renames name them where the record
		 * crosses: the crossing consumes each declared login rename once (its role moved by `declaredLogins`), so the
		 * diff after it meets each login under its target name, never a login gone that no declaration names. */
		const renamedRoles = renamedInPlace(relocation.previous, inPlace.renames)
		const loginTo = new Map<string, string>(
			crosses
				? input.declared.renames.flatMap((r) => (r.kind === "login" ? [[r.from.login, r.to.login] as const] : []))
				: []
		)
		const renamed: RenamedInPlace = {
			...renamedRoles,
			previous: {
				...renamedRoles.previous,
				logins: Object.fromEntries(
					Object.entries(renamedRoles.previous.logins).map(([login, role]) => [loginTo.get(login) ?? login, role])
				)
			}
		}
		const crossing = crossingOf(
			original,
			crossedOf(relocation, renamed, inPlace.stays, installation.names.schema),
			installation,
			state
		)
		/** What the diff starts from: the record the crossing leaves, where the draft relocates, else the original. */
		const previous = crossing.kind === "crossing" ? crossing.target : original
		/** What the diff after the crossing is declared: every declaration but the level and login renames a crossing
		 * carries, since the record it leaves holds each under its new name already, so no rename runs twice. */
		const declared: Declarations =
			crossing.kind === "crossing"
				? {
						...input.declared,
						renames: input.declared.renames.filter((r) => r.kind !== "level" && r.kind !== "login")
					}
				: input.declared
		const rosters = rosterFates(previous, declared, [
			...installation.names.codes.rosters.keys()
		])
		const discontinued = discontinuedRoster(rosters, installation.names.codes)
		if (discontinued !== undefined) {
			defect(
				`the installation's codes of roster ${discontinued} continue the previous snapshot's: compile it under the codes drafted from them`
			)
		}
		/** Every hashed name that stands while the migration runs, the previous installation's and the target's, against
		 * which each temporary it mints is censused. */
		const temporaries = new TemporaryCensus(
			[...Object.entries(previous.manifest.displays), ...displaysOf(state.manifest.comments)].map(
				([identifier, display]) => ({ identifier, display })
			)
		)
		/** The declared renames carried out first, every drop checked declared; then the holders whose names the target
		 * gives objects of another kind set aside. */
		/** The declared handle renames, checked as the codes were drafted under them (declared.ts handleRenames). */
		const renames = unwrap(
			handleRenames(
				previous,
				rosters,
				declared,
				[...installation.names.codes.rosters.values()].map((codec) => ({
					closed: codec.roster,
					handles: codec.names
				})),
				state.key
			)
		)
		const applied = applyDeclarations(
			previous,
			state,
			installation,
			declared,
			renames,
			rosters,
			temporaries,
			checks
		)
		const asides = asidesOf(applied.previous, state.manifest.objects, temporaries)
		const diffed = unwrap(
			diff({
				previous: setAside(applied.previous, asides),
				target: state,
				installation,
				checks,
				renames: applied.statements,
				asides,
				temporaries,
				rosters,
				written: declaredWrites(state, installation, declared)
			})
		)
		/** Each draft of the diff's plan bound once (render/advise.ts boundSteps), which both the index rule and the
		 * files' advice read. */
		const bound = boundSteps(
			diffed,
			stepReading(installation, diffed.swaps),
			new StandingIndexes(previous)
		)
		/** The diff's plan, each index a data step reads through created before it (render/advise.ts
		 * indexesBeforeReaders): the plan every file and the snapshot are drafted from. */
		const plan = indexesBeforeReaders(diffed, bound)
		/** A crossing keeps every view it carries and drops no schema, table or role it holds but where a declaration
		 * ends it (diff/renamed.ts refuseRecreation); a draft that crosses nothing rebuilds what its diff rebuilds. */
		if (crossing.kind === "crossing") {
			unwrap(keptViews(crossing.target, state, plan, installedKey))
			unwrap(
				refuseRecreation(
					SourceLoc(`grizzle generate of installation ${installedKey}`, []),
					crossedOf(relocation, renamed, inPlace.stays, installation.names.schema).statements,
					plan.steps.flatMap((step) => draftedStatements(step.draft)),
					original,
					previous,
					declared
				)
			)
		}
		/** The target's content, its attribute numbers continuing the previous snapshot's, fingerprinted: the new
		 * snapshot where its fingerprint is another than the previous one's, the previous snapshot itself, as the
		 * schemas compile it, where it is the same, since the fingerprint digests the whole content. */
		const content = unwrap(withAttnums(state, applied.previous, plan, tableMaxColumns))
		const snapshot = unwrap(finishSnapshot(content))
		const change: DraftChange =
			plan.steps.length > 0 || snapshot.fingerprint !== previous.fingerprint ? "schema" : "none"
		const planned: PlannedDraft = {
			change,
			crossing,
			snapshot,
			derived: derivedOf(installation),
			report: reportOf(installation),
			plan,
			files:
				change === "schema"
					? advisedFiles(
							planFiles(plan),
							stepReading(installation, plan.swaps),
							new StandingIndexes(previous),
							bound
						)
					: [],
			rendering: {
				previous: crossing.kind === "crossing" ? crossing.target : original,
				schema: installation.names.schema,
				objects: state.manifest.objects,
				declared: input.declared
			}
		}
		return planned
	})

/**
 * What a draft's folder is rendered from beside its plan and its snapshot (renderFolder): the previous installation it is
 * drafted from, the installed schema, every object of the target installation, and the renames and drops it declares.
 */
interface FolderInput {
	readonly previous: InstallationState
	readonly schema: Installation["names"]["schema"]
	readonly objects: SnapshotContent["manifest"]["objects"]
	readonly declared: Declarations
}

/**
 * A draft before its folder is rendered (planMigration): what it changes, what the new snapshot's files hold
 * (SnapshotFile), the snapshot and the installation's derived runtime facts snapshot.json records beside it, the plan
 * its folder's files render, and what the rendering reads beside them (FolderInput). It holds no installation. The snapshot is all a login's served file reads
 * of the draft, and of the snapshot's facts the plan decides one alone, its fingerprint, over the content's attribute
 * numbers (snapshot/build.ts withAttnums); the rest is the installation's. So the
 * served files compile between the plan and the folder's rendering (renderMigration), neither the installation nor what
 * the rendering makes held beside what they compile over, and the rendering runs once they are written.
 */
export interface PlannedDraft extends SnapshotFile, PlannedFolder {
	readonly change: DraftChange
	/** The crossing's folder, drafted before this one where the record relocates (crossingOf). */
	readonly crossing: PlannedCrossing
}

/** A planned draft's folder, `F` unnamed or named, and the folder's decision record (renderFolder, renderMigration). */
interface RenderedFolder<F> {
	readonly folder: F
	readonly record: DecisionRecord
}

/**
 * The folder a planned draft renders, unnamed, and its decision record: its plan grouped into files and rendered, with
 * meta.json's decision record of every file built through the record's one constructor (provedRecord), which proves it
 * over every drafted statement's text before it records each statement that is no decision's and holds no placeholder
 * by its digest, and gives the draft's decisions of that one reading, and the meta sealed over it, so `grizzle check`
 * and `grizzle migrate` read it (render/folder.ts readMeta) without proving it again; every function the folder creates
 * is held to the snapshot's record of its source by the text the folder writes (render/sources.ts
 * assertSourcesAsRecorded), an internal compiler error where they differ. A draft that changes nothing renders a folder
 * of no file. The rendering is the `render` phase, reported to `phases` by the one function that renders a folder, so
 * every rendering is reported, whoever asks for it.
 */
const renderFolder = (
	planned: PlannedFolder,
	target: InstallationState,
	snapshot: DeploySnapshot,
	phases: Phases
): Result.Result<RenderedFolder<Omit<DraftedFolder, "name">>, CompileError> =>
	phased(phases, { name: "render", of: [] }, () => renderedFolder(planned, target, snapshot))

/**
 * A planned folder rendered, unnamed, and its decision record (renderFolder): from its rendering's previous record to
 * `target`, a crossing's the record it leaves (PlannedCrossing), the draft's last folder's its snapshot; every function
 * it creates held to the draft's snapshot, `snapshot`, which records the source of each a crossing restates too.
 */
const renderedFolder = (
	planned: PlannedFolder,
	target: InstallationState,
	snapshot: DeploySnapshot
): Result.Result<RenderedFolder<Omit<DraftedFolder, "name">>, CompileError> =>
	catchRefusal(() => {
		const { rendering } = planned
		const { previous, objects } = rendering
		const advised = planned.files
		const drafted = advised.map((a) => a.file)
		assertFolderCreatesHeld(
			drafted.flatMap((f) => f.drafts.flatMap(draftedStatements)),
			new Set(objects.map((o) => o.ident))
		)
		/** Each drafted file's statements, each printed and filed once for its text and for meta.json. */
		const spelled = new Map(advised.map((a) => [a.file, [unwrap(spellFile(a)), a.advice] as const]))
		const spelledOf = (f: (typeof drafted)[number]) =>
			defined(spelled.get(f), "a drafted file is spelled")
		const files = drafted.map((f) => ({ name: f.name, text: unwrap(renderFile(spelledOf(f)[0])) }))
		const draftedRecord = fileLockSets({
			schema: rendering.schema,
			catalog: migrationCatalog(previous),
			files: drafted,
			rows: runnerRows
		}).map((f) => {
			const [file, advice] = spelledOf(f.file)
			return unwrap(recordFile(file, f.locks.size, advice))
		})
		assertSourcesAsRecorded(draftedRecord, recordedSources(snapshot))
		const { files: recorded, record } = unwrap(provedRecord(draftedRecord))
		const [root] = snapshot.levels
		const meta: DraftedMeta = {
			kind: "drafted",
			schemaName: root.name,
			schema: snapshot.key,
			source: previous.fingerprint,
			target: target.fingerprint,
			laws: folderLaws(target, previous, planned.plan.swaps),
			declared: metaDeclarationsOf(rendering.declared),
			files: recorded
		}
		return {
			folder: { meta, metaText: unwrap(writeMeta(meta)), files },
			record
		}
	})

/** A planned draft whole: its folder `rendered` beside its plan and its snapshot. */
const drafted = <F>(planned: PlannedDraft, rendered: RenderedDraft<F>): DraftOf<F> => ({
	change: planned.change,
	crossing: rendered.crossing,
	folder: rendered.folder,
	record: rendered.record,
	snapshot: planned.snapshot,
	report: planned.report,
	derived: planned.derived,
	plan: planned.plan,
	files: planned.files
})

/** A planned draft whole, its folder rendered unnamed (renderFolder, its phase reported to `phases`): draftMigration's
 * rendering, and a test's of the plan the CLI makes (cli/generate.ts draftSchema). */
export const draftOf = (
	planned: PlannedDraft,
	phases: Phases
): Result.Result<MigrationDraft, CompileError> =>
	Result.map(
		renderDraft<Omit<DraftedFolder, "name">>(
			planned,
			phases,
			(f) => f,
			(f) => f
		),
		(rendered) => drafted(planned, rendered)
	)

/** A planned draft's folders rendered (renderFolder): its crossing's where it has one (PlannedCrossing), then its own,
 * so a crossing's folder and the draft's are rendered by one function. */
interface RenderedDraft<F> {
	readonly crossing: DraftedCrossing<F>
	readonly folder: F
	readonly record: DecisionRecord
}

/** A planned draft's folders rendered (RenderedDraft): its crossing's folder named by `crossingName`, its own by `name`,
 * a name refused as the folder's rendering is (catchRefusal). */
const renderDraft = <F>(
	planned: PlannedDraft,
	phases: Phases,
	crossingName: (folder: Omit<DraftedFolder, "name">) => F,
	name: (folder: Omit<DraftedFolder, "name">) => F
): Result.Result<RenderedDraft<F>, CompileError> =>
	catchRefusal(() => {
		const crossed = (
			c: Extract<PlannedCrossing, { readonly kind: "crossing" }>
		): DraftedCrossing<F> => {
			const rendered = unwrap(renderFolder(c.folder, c.target, planned.snapshot, phases))
			return { kind: "crossing", folder: crossingName(rendered.folder), record: rendered.record }
		}
		const crossing: DraftedCrossing<F> =
			planned.crossing.kind === "none" ? { kind: "none" } : crossed(planned.crossing)
		const rendered = unwrap(renderFolder(planned, planned.snapshot, planned.snapshot, phases))
		return { crossing, folder: name(rendered.folder), record: rendered.record }
	})

/** The name a draft's folder of the ordinal `ordinal` is named by: the name `--name` gives, or the one derived from its
 * change, cut to the room the ordinal leaves. */
const draftName = (
	naming: FolderNaming,
	previous: InstallationState,
	snapshot: DeploySnapshot,
	ordinal: FolderOrdinal
): MigrationName => {
	switch (naming.kind) {
		case "named":
			return naming.name
		case "derived":
			return derivedMigrationName(previous, snapshot, ordinal)
	}
}

/**
 * A planned draft's folders rendered (renderFolder), each with its decision record: its crossing's, where it has one,
 * named `<ordinal>_crossing`, then its own, named `<ordinal>_<name>` by `naming` at the ordinal after it, or at
 * `ordinal` where it has none: what `grizzle generate` writes once the served files the plan's snapshot compiles are
 * written; refused where a name does not fit one file name (folder.ts folderName). The caller supplies the ordinal,
 * the committed chain's next (ledger/ordinal.ts ordinalAfter), so the folders are a function of the input alone.
 */
export const renderMigration = (
	planned: PlannedDraft,
	naming: FolderNaming,
	ordinal: FolderOrdinal,
	phases: Phases
): Result.Result<RenderedDraft<DraftedFolder>, CompileError> => {
	/** The draft's own folder's ordinal: the one after its crossing's, which takes `ordinal`, where it has one. */
	const own = planned.crossing.kind === "none" ? ordinal : ordinalAfter([ordinal])
	return renderDraft(
		planned,
		phases,
		(folder) => ({ name: unwrap(folderName(ordinal, crossingMigrationName)), ...folder }),
		(folder) => ({
			name: unwrap(
				folderName(own, draftName(naming, planned.rendering.previous, planned.snapshot, own))
			),
			...folder
		})
	)
}

/** `grizzle generate` as a pure function: the plan (planMigration), its folders rendered and named (renderMigration).
 * It returns the folders, its crossing's first where it has one, and the new snapshot; the CLI writes them. */
export const generateMigration = (
	input: GenerateInput,
	phases: Phases
): Result.Result<GenerateResult, CompileError> =>
	Result.flatMap(planMigration(input), (planned) =>
		Result.map(renderMigration(planned, input.naming, input.ordinal, phases), (rendered) =>
			drafted(planned, rendered)
		)
	)

/** `grizzle generate --custom` as a pure function: an empty migration for hand-written data steps, whose source and
 * target are both the current snapshot. */
export const customMigration = (input: {
	readonly snapshot: DeploySnapshot
	readonly name: MigrationName
	readonly ordinal: FolderOrdinal
}): Result.Result<MigrationFolder, CompileError> =>
	catchRefusal(() => {
		const name = unwrap(folderName(input.ordinal, input.name))
		const [root] = input.snapshot.levels
		const state = installedState(input.snapshot)
		const meta: CustomMeta = {
			kind: "custom",
			schemaName: root.name,
			schema: input.snapshot.key,
			snapshot: input.snapshot.fingerprint,
			laws: folderLaws(state, state, [])
		}
		return { name, meta, metaText: unwrap(writeMeta(meta)), files: [] }
	})
