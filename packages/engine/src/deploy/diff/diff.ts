import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { dependencyOrder } from "@bjornpagen/grizzle-text/base/graph"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { nominal } from "#compiler/core/brand.ts"
import {
	canonicalEquals,
	canonicalTextOf,
	catchRefusal,
	Refusal
} from "#compiler/core/canonical.ts"
import type { DraftRefusal } from "#compiler/core/causes.ts"
import { CompileError, unsupportedMigration } from "#compiler/core/errors.ts"
import {
	admittedIdentifier,
	type Identity,
	identifierOf,
	identity,
	type TemporaryKind
} from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import { once } from "#compiler/core/lazy.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import {
	type Comparator,
	compareNumbers,
	compareStrings,
	flip,
	mapInput,
	thenBy
} from "#compiler/core/order.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { type Aside, asideStatements } from "#compiler/deploy/diff/aside.ts"
import {
	type BackfilledTable,
	backfillOf,
	placeStart,
	type Carry,
	changedOver,
	type DrawnColumns,
	drawnColumns,
	fillReadsOf,
	replacedClosed
} from "#compiler/deploy/diff/backfill.ts"
import {
	type AbandonedSchema,
	type Action,
	actionOf,
	alterationPass,
	alterTablePasses,
	alterationStatement,
	type ColumnConversion,
	type Draft,
	draftedStatements,
	isTableSlot,
	type KeptView,
	type MigrationPlan,
	type RetypeReason,
	type SetAside,
	type Slot,
	slotFile,
	type Step,
	type Swap,
	slots,
	type TableSlot,
	type WrittenTable
} from "#compiler/deploy/diff/plan.ts"
import {
	cutGrants,
	type GrantObject,
	grantObjectKeys,
	type HeldPrivilege,
	heldOf,
	objectKey
} from "#compiler/deploy/diff/privileges.ts"
import {
	type AnyObject,
	type BuiltOver,
	builtOver,
	constraintColumns,
	type Installed,
	installed,
	keyOrCheckDefinition,
	type ManifestObject,
	objectTable,
	type Parts,
	partsAt,
	partsByTable,
	refuseObject
} from "#compiler/deploy/snapshot/objects.ts"
import {
	type ConstantSignature,
	type DeclaredHeader,
	type FunctionHeader,
	type RecordedManifest,
	type RecordedObject,
	type RecordedStatement,
	createdAfter,
	recordedComments,
	recordedEdges,
	samePrinted,
	sameRecord
} from "#compiler/deploy/snapshot/recorded.ts"
import {
	type InstallationState,
	levelsRoot,
	type SnapshotContent,
	type SnapshotLaw,
	type SnapshotTheory,
	type SnapshotWriting,
	type WritingClass,
	writingClass
} from "#compiler/deploy/snapshot/types.ts"
import type { LawChecks, MigrationCheck, RuleCheck } from "#compiler/deploy/snapshot/violation.ts"
import {
	keptRosters,
	type PreviousRoster,
	type RosterCodec,
	type RosterFate
} from "#compiler/ir/codes.ts"
import {
	type Clock,
	clocksOf,
	type Head,
	headNameOf,
	headsOf,
	type PlaceHead
} from "#compiler/ir/instant.ts"
import {
	type InstallationManifest,
	type PhysicalKind,
	roleDefaultStatement
} from "#compiler/ir/products.ts"
import { migrationGenerations } from "#compiler/laws/model/generation.ts"
import { rosterConstants } from "#compiler/physical/ddl/constants.ts"
import { captureSwap, guardBracket } from "#compiler/physical/ddl/immutable.ts"
import { foundingFill, foundingTableOf, sealLaws } from "#compiler/physical/ddl/seal.ts"
import { headFill, headSources } from "#compiler/physical/ddl/stamps.ts"
import { type InlineSubcommand, notInline, wholeTable } from "#compiler/physical/ddl/whole.ts"
import { fillStatement } from "#compiler/physical/derived/objects.ts"
import { targetKey, touchedTargets } from "#compiler/physical/install/comments.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { createdIdents } from "#compiler/physical/obligations/created.ts"
import {
	namedIdent,
	nameKeysOf,
	parseIdent,
	qualifiedIdent,
	queryNameKeys,
	relationKeyOf,
	statementNames
} from "#compiler/physical/obligations/graph.ts"
import { rostersOf, type SealedUnit } from "#compiler/schema/own.ts"
import {
	addedColumn,
	type AlterRole,
	type AlterTable,
	type AlterTableAction,
	type ColumnCompression,
	type ColumnDef,
	compressionAlone,
	constraintValidation,
	type CreateDomain,
	type CreateIndex,
	type CreatePublication,
	type CreateStoredTable,
	type CreateTable,
	type Expr,
	type ForeignKey,
	type FunctionName,
	type Grant,
	heldDefinition,
	type CreateConstraintTrigger,
	type CreateImmutableGuardTrigger,
	type CreateTransitionTrigger,
	type GrantColumns,
	type Grantee,
	type GrantRole,
	type ObjectName,
	type Revoke,
	type RoleAttributes,
	type SqlStatement,
	storageKeyName,
	storageKeyOf,
	type StoredGeneration,
	type TableConstraint,
	transactionInstant,
	nameKey,
	type NameKey,
	type StoredColumnKey,
	storedColumnKey,
	type ManifestStatement
} from "#compiler/sql/ast.ts"

import { dropLiveSlot } from "#compiler/physical/ddl/live.ts"
import {
	cast,
	columnKey,
	domainPredicate,
	functionNameOf,
	objectName,
	tableCol,
	types
} from "#compiler/sql/build.ts"
import { anchorFor, type TableGeneration } from "#compiler/sql/generation.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import {
	type AstHooks,
	generationColumns,
	identityHooks,
	ownColumnHooks,
	transformExpr,
	transformSelect,
	transformStatement
} from "#compiler/sql/transform.ts"

interface DiffInput {
	readonly previous: InstallationState
	readonly target: SnapshotContent
	/** The compiled target, for the violation queries of the laws a migration discharges. */
	readonly installation: Installation
	/** The target's checks (snapshot/violation.ts lawChecks), the ones its snapshot records the identities of. */
	readonly checks: LawChecks
	/** The renames the migration declares (declared.ts), which `previous` stands after, drafted once the holders are set
	 * aside. */
	readonly renames: ReadonlyArray<SqlStatement>
	/** The holders `previous` already has set aside, whose renames the plan drafts first. */
	readonly asides: ReadonlyArray<Aside>
	/** The schemas the migrations directory holds that the configuration no longer lists, when `previous` is the empty
	 * snapshot: the schema's creation then leaves their rows behind (`Loss`). */
	readonly abandoned: ReadonlyArray<AbandonedSchema>
	/** Each roster the previous snapshot records, with what the draft makes of it (snapshot/build.ts rosterFates): which
	 * of the previous installation's domains are a roster's, and which roster of the target each continues as. */
	readonly rosters: ReadonlyArray<PreviousRoster>
	/**
	 * The tables the data steps a reviewer writes in Structure are declared to write, with their columns
	 * (declared.ts declaredWrites, Declarations `writes`): Structure then holds a data step, every guard lifted around it
	 * (`unguard`), and each foreign key the target keeps over a key it references whose columns they write is held
	 * apart from them (takenByReplacement, Replacement `written`).
	 */
	readonly written: ReadonlyArray<WrittenTable>
}

/** How a marker names a holder's kind. */
const holdingText: { readonly [K in Aside["kind"]]: string } = {
	table: "relation",
	domain: "domain"
}

/** Why a marker says a holder is set aside: the kind of object taking its name, or where its identity may move. */
const asideWhy = (a: Aside): string => {
	switch (a.cause.kind) {
		case "taken":
			return `the removed ${holdingText[a.kind]} ${printObjectName(a.name)} holds the name the ${holdingText[a.cause.taker.kind]} ${printObjectName(a.name)} takes`
		case "declared":
			return `the migration declares the ${holdingText[a.kind]} ${printObjectName(a.name)} renamed`
	}
}

/** What a set-aside holder owns that goes aside with it: a relation's indexes; a type, none. */
const ownedAside = (a: Aside): string =>
	a.kind === "table" && a.owned.length > 0
		? ", with each index it owns, whose names a relation of its old name would take, renamed aside too"
		: ""

/** What a migration does to a column of a table it keeps (ColumnFates): kept, as it is or re-expressed by Structure's
 * SET EXPRESSION (`reexpressed`); revalued, kept with its values changed in place, a field or law column the backfill
 * draws again (FieldChange redrawn) or a generated column that reads one (generatedOver), which PostgreSQL computes
 * again on each row the backfill writes, a law column re-expressed as well (`reexpressed`); converted in place, a field
 * whose type changes; redefined, a law column whose definition changes, a field rewritten (rewrittenOver), or one the
 * target no longer holds whose generation reads a column the migration replaces or revalues (generatedOver), dropped
 * before Structure's alteration and added again where the target holds it; or dropped, at the end of the migration, a
 * field or law column the target no longer holds.
 *
 * A revalued column keeps what is built over it wherever no state the backfill passes through can break it, and the
 * rest is taken away before the backfill and built again after it, as over a replaced column (takenByReplacement):
 * - PostgreSQL maintains an index and a generated column on each row the backfill writes: kept.
 * - It checks a CHECK on each row it writes, and the backfill writes each row of a table once, with every value it
 *   draws on that table: a CHECK the target keeps as it is reads the row as the backfill leaves it. Kept, but taken
 *   where the target defines it otherwise, since the previous definition would judge the drawn values.
 * - It checks a key that is not deferrable at each row it writes, against the rows not yet written: two rows whose
 *   values the backfill moves into each other's place break it on the way to a state that holds it. Kept only where
 *   the target keeps it as it is and its columns hold a stable key of its table, one the target keeps over columns the
 *   migration keeps as they are, which no two rows share before, during or after the backfill, so no row it writes meets
 *   another holding its key.
 * - It checks a foreign key at the end of each statement that writes a row it reads, on either side: where it reads
 *   revalued columns of two tables, the backfill's UPDATE of the first runs its checks against the second's stale
 *   values. Kept only where the target keeps it as it is, every revalued column it reads is on one table, which one
 *   UPDATE writes whole before its checks run against the table as the backfill leaves it, and the key it references
 *   is kept.
 * - A rule trigger its update fires is taken: its judge reads tables the backfill has yet to write. */
type ColumnFate =
	| { readonly kind: "kept"; readonly reexpressed: boolean }
	| { readonly kind: "revalued"; readonly reexpressed: boolean }
	| { readonly kind: "converted" }
	| { readonly kind: "redefined" }
	| { readonly kind: "dropped" }

/**
 * Whether Structure's alteration of its table re-expresses a column of `fate` in place, by SET EXPRESSION (ColumnFate
 * `reexpressed`): a field re-expressed (FieldChange reexpressed) or a law column whose STORED generation alone changes
 * (lawColumnInPlace) that no replacement takes. PostgreSQL computes it again on every row in that statement and
 * rebuilds every constraint and index over it there, checking each CHECK, key and foreign key over the rows as the
 * statement leaves them, before the backfill draws the columns it revalues (Differ.takenByReplacement).
 */
const reexpresses = (fate: ColumnFate): boolean => {
	switch (fate.kind) {
		case "kept":
		case "revalued":
			return fate.reexpressed
		case "converted":
		case "redefined":
		case "dropped":
			return false
	}
}

/** The fate of each column of a table, fields and law columns, by name. */
type ColumnFates = ReadonlyMap<string, ColumnFate>

/** What a migration drops: an object of every kind but those no step drops (the ledger, the rule judge, extensions and
 * the database's defaults outlive it, the judge since its arm's trigger names it and PostgreSQL refuses to drop a
 * function a trigger runs; a validation installs nothing; privileges and memberships are revoked, never dropped), and a
 * column. A schema it drops is a level's, after everything in it; the installed schema's removal is refused (remove). */
type Dropped =
	| Exclude<
			PhysicalKind,
			"extension" | "validation" | "privileges" | "ledger" | "membership" | "ruleJudge"
	  >
	| "column"

/** The one order in which a migration drops what it drops, by kind, each step that drops several sorting them by it
 * (dropWorlds, dropReplaced, publish.removed): the roles' policies before their views and the world functions they
 * call; the foreign keys before the keys they reference; the keys and CHECKs before the indexes, a row security
 * switched off beside them; then the roles and their schemas, the stored tables before what they read, the functions,
 * the law columns and columns, the tables over the domains they use; then the domains, the declared functions' row
 * types and the constants at one rank, which RESTRICT refuses to drop while anything still reads one; the function
 * owner after them, which DROP ROLE refuses while it owns a function, and a level's schema after everything in it.
 * Within a rank, each step keeps its own order: publish.removed the reverse install order, so a stored table goes
 * before the lower one it reads, a table before one it references, and, the domains, row types and constants sharing
 * a rank, each before what it reads whichever way that points: a row function (physical/ddl/row-functions.ts),
 * whose parameters are its table's column types, before the domains and row types it takes; a domain before the
 * constant its CHECK reads; a constant before the one its body reads. */
const dropOrder: { readonly [K in Dropped]: number } = {
	policy: 0,
	view: 1,
	worldFunction: 2,
	foreignKey: 3,
	primaryKey: 4,
	unique: 4,
	check: 4,
	index: 5,
	uniqueIndex: 5,
	rowSecurity: 5,
	replicaIdentity: 5,
	tableStorage: 5,
	role: 6,
	decoder: 6,
	publication: 6,
	viewSchema: 6,
	storedTable: 9,
	lawTrigger: 3,
	immutableTrigger: 3,
	refusalFunction: 11,
	borrowFunction: 11,
	clockNow: 11,
	lockProtocol: 11,
	clockMoved: 11,
	head: 14,
	sessions: 14,
	headStamp: 11,
	snapshotGuard: 11,
	sessionFunction: 11,
	lawFunction: 11,
	immutableGuard: 11,
	declaredFunction: 11,
	lawColumn: 12,
	column: 13,
	table: 14,
	secret: 14,
	founding: 14,
	judgeMarker: 14,
	domain: 15,
	rowType: 15,
	constant: 15,
	functionOwner: 16,
	schema: 17
}

/** SET CONSTRAINTS ALL IMMEDIATE, before Structure's first data step (holdsDataSteps): an UPDATE of rows the
 * migration's own transaction wrote (a table rewritten by a generated column's ADD COLUMN or a conversion, or updated
 * by an earlier UPDATE) queues the check of every deferrable foreign key over them until the commit, since
 * PostgreSQL fires a referencing row's check whatever its keys when its own transaction wrote the row (REL_19_0
 * src/backend/utils/adt/ri_triggers.c RI_FKey_fk_upd_check_required at 1524, slot_is_current_xact_tuple at
 * 1596-1597), and refuses to alter a table with a check pending (src/backend/commands/tablecmds.c CheckTableNotInUse at
 * 4462, AfterTriggerPendingOnRel at 4476, 55006 at 4478), as a fill's DROP COLUMN, the backfill's DROP DEFAULT and
 * every constraint added after them do. Under it each check runs at the end of its UPDATE. It holds for the rest of the
 * Structure transaction, which every data step, the reviewer's, a fill's and the backfill's, runs after: Structure's
 * statements before it, its drops and its tables' alterations, write no row. */
const checkedAtOnce: SqlStatement = { kind: "setConstraintsImmediate", constraints: "all" }

/**
 * Whether the previous installation held the law of `check` on every row this migration leaves it, as the previous
 * snapshot records it (`was`), under the target's names (deploy/diff/declared.ts restatedLaws): by the rule judge under
 * the same check identity, the law's own (violation.ts MigrationCheck), or by its native objects at every write where
 * the law's statement is its meaning (RuleCheck `meaning`), and the migration writes again no column the check reads
 * (`rewritten`, Differ.rewritten), since the proof was of the values it replaces and no write the judge saw wrote the
 * new ones. A law it did not state, or checked once by its migration, it did not hold.
 */
const heldBefore = (
	laws: Readonly<Record<string, SnapshotLaw>>,
	check: RuleCheck,
	rewritten: ReadonlySet<StoredColumnKey>
): boolean => {
	const was = laws[check.law]
	if (was === undefined || [...check.reads].some((column) => rewritten.has(column))) {
		return false
	}
	switch (was.kind) {
		case "trigger":
			return was.digest === check.digest
		case "native":
			return check.meaning === "stated"
		case "migration":
			return false
	}
}

/** A drop drafted with its kind's place in the drop order. */
interface Drop {
	readonly rank: number
	readonly draft: Action
}

const byDropOrder = mapInput(compareNumbers, (d: { readonly rank: number }) => d.rank)

const tableIdent = (name: ObjectName): string => qualifiedIdent("table", name.schema, name.name)

/**
 * The slot a table's storage object is set in by a migration: structure.settle, once its columns settle, after every
 * ADD COLUMN and fill of the migration. PostgreSQL makes a TOAST table with a table's first varlena column and drops a
 * toast.* parameter set on a table that has none, so a SET before the ADD COLUMN that makes it would leave the new TOAST
 * table at its defaults.
 */
const storageSlot = "structure.settle"

/**
 * What a table's changed storage object (physical/ddl/fill.ts) resets before its new SET: the parameters the object it
 * replaces, `was`, set that the new one, `now`, drops, so a table whose fill became a freeze age, or whose row lost its
 * last varlena, holds no parameter its object no longer states; none where it keeps every one, each set again. The
 * table is the new object's, whatever this migration renamed it from.
 */
const storageDropped = (
	was: Installed<RecordedObject>,
	now: Extract<Installed, { readonly kind: "tableStorage" }>
): ReadonlyArray<SqlStatement> => {
	if (was.kind !== "tableStorage") {
		return defect(`the object before ${now.object.ident}, of its identity, is a table's storage`)
	}
	const kept = new Set(now.parameters.map((p) => storageKeyName(storageKeyOf(p))))
	const dropped = was.parameters.map(storageKeyOf).filter((k) => !kept.has(storageKeyName(k)))
	return isNonEmpty(dropped)
		? [
				alterationStatement(now.table, [
					{ kind: "storage", change: { kind: "reset", keys: dropped } }
				])
			]
		: []
}

/** A stamped field a migration may add to stored rows: a clock, or a place (ir/instant.ts). */
type StampedField = Clock | PlaceHead

/**
 * The target's stamped fields a migration gives one value on every stored row of a table it adds them to, by their
 * table's key and their column, as the classifier read them (ir/instant.ts): each clock, which every stored row takes
 * the migration's instant of, and each unordered place (PlaceOrder `unordered`), which every stored row takes 0 of; a
 * place ordered by a field is its backfill's (backfill.ts placeDerivation).
 */
const stampedFieldsOf = (
	installation: Installation
): ReadonlyMap<NameKey, ReadonlyMap<string, StampedField>> => {
	const out = new Map<NameKey, Map<string, StampedField>>()
	const put = (stamped: StampedField): void => {
		const table = installation.names.relation(stamped.relation)
		const key = nameKey(objectName(table.schema, table.name))
		const of = out.getOrInsertComputed(key, () => new Map<string, StampedField>())
		of.set(stamped.field.column, stamped)
	}
	const instants = installation.laws.theory.instants
	for (const clock of clocksOf(instants)) {
		put(clock)
	}
	for (const place of instants.places.values()) {
		if (place.order.kind === "unordered") {
			put(place)
		}
	}
	return out
}

/** Where the target's stored relation `relation` is declared, which a refusal of one of its fields names. */
const relationLoc = (installation: Installation, relation: string): SourceLoc =>
	defined(installation.laws.theory.relations[relation], `the theory holds the relation ${relation}`)
		.loc

/** A constraint's ADD, after the DROP of the one it replaces under its name. */
const replacing = (
	replace: boolean,
	name: string,
	add: AlterTableAction
): NonEmptyReadonlyArray<AlterTableAction> =>
	replace ? [{ kind: "dropConstraint", name }, add] : [add]

/** A primary key or candidate key a B-tree index implements, one with no range; none for any other constraint. */
const btreeKeyOf = (
	c: TableConstraint
): Extract<TableConstraint, { readonly kind: "primaryKey" | "unique" }> | undefined =>
	(c.kind === "primaryKey" || c.kind === "unique") && !c.columns.some((k) => k.withoutOverlaps)
		? c
		: undefined

/** A table both installations hold, read once before anything is drafted: the target's object, the previous table's
 * position in the install order (publish.removed drops objects of one kind in reverse order), the previous and the
 * target declaration, and the fate of each column of the previous table, its fields' and its law columns'
 * (ColumnFates). */
interface KeptTable {
	readonly object: ManifestObject
	readonly order: number
	readonly old: CreateTable
	readonly create: CreateTable
	readonly fates: ColumnFates
	/** The change of each field both declarations hold, by name (fieldChangesOf). */
	readonly changes: ReadonlyMap<string, FieldChange>
}

/** The fate of the column `column` of a table both install, the one every part of the previous table is built over
 * has: a column its table lacks is a malformed snapshot. */
const columnFate = (kept: KeptTable, column: string): ColumnFate =>
	kept.fates.get(column) ??
	refuseObject(kept.object.ident, `a table whose columns include ${column}`)

/** A kept table as its visit drafts it, planned before anything is drafted: its fields paired by name. */
interface KeptPlan {
	readonly table: KeptTable
	/** The previous declaration's fields the migration drops, each list in drop order, every field before the fields
	 * its generation reads (dependencyOrder), otherwise in column order: `first`, before Structure's alteration
	 * converts or adds any column, each one dropped and added again or removed over a column the migration replaces
	 * (ColumnFate redefined); `last`, at the end of the migration, every other field the target no longer holds (ColumnFate
	 * dropped). */
	readonly drops: {
		readonly first: ReadonlyArray<ColumnDef>
		readonly last: ReadonlyArray<ColumnDef>
	}
	/** The target's fields in its order, each new or with the previous field of its name. */
	readonly fields: ReadonlyArray<
		| { readonly kind: "added"; readonly column: ColumnDef }
		| { readonly kind: "held"; readonly column: ColumnDef; readonly was: ColumnDef }
	>
}

/** A removal drafted for publish.removed, ordered by the drop order (dropOrder), then reverse install order, then as
 * drafted: the columns of one table in its column order. */
interface Removal {
	readonly rank: number
	readonly order: number
	readonly draft: Draft
}

/** A stored table the previous manifest installs that a migration drops at the start of Structure, by table key:
 * one whose definition changes, or that reads a relation this migration recreates or a table whose column it converts.
 * One the target keeps is created again; one it no longer has cannot outlive what it reads. */
interface ViewDrop {
	readonly key: NameKey
	readonly view: Installed<RecordedObject> & { readonly kind: "storedTable" }
	/** Created again when the target keeps it, dropped for good when it does not. */
	readonly fate: "recreated" | "dropped"
}

/** What takes an object of the previous installation away in Structure, before the target's objects are visited: the
 * drop of the roles' views, world functions and policies (dropWorlds); the drop of a stored table, which takes the
 * indexes on it along (dropViews); or the replacement of a column it is built over
 * (takenByReplacement), before which its own `drop` takes it away (dropReplaced). */
type Taken =
	| { readonly kind: "world" }
	| { readonly kind: "view" }
	| ({ readonly kind: "replaced" } & Replaced)

/** What a migration does to an object of the previous installation, decided once when the Differ is built, so no rule
 * acts on an object an earlier step already took away: taken away in Structure (Taken); kept, the target holding it,
 * its visit drafting any change; or removed, the target no longer holding it: dropped in place (remove), or, a primary
 * key the target replaces under a new name on the table it keeps (`swapped`), in the ALTER TABLE that adds the target's
 * (ownConstraint), or, a foreign key referencing a key the target swaps (`unbound`), just before that key, by the
 * target key's visit, whose arrival lists it (Arrival `unbinding`). */
type Fate =
	| Taken
	| { readonly kind: "kept" }
	| { readonly kind: "removed" }
	| { readonly kind: "swapped" }
	| { readonly kind: "unbound" }

/** An object of the previous installation with its position in the install order and its fate. */
interface Previous {
	readonly object: RecordedObject
	readonly order: number
	readonly fate: Fate
}

/** What an object of the target is to this migration, read off the previous object it follows: new, created by its
 * visit, when the previous installation lacks it or a view's or the roles' drop took it away; following `before`, which
 * stands until its visit drafts the change: the previous object of its identity, or, for a primary key on a table both
 * install, the removed one it swaps in for (Fate `swapped`); or created again by its visit once a replacement took the
 * previous one away (`replaced`). A key that follows one it redefines on a table that may hold rows lists `unbinding`
 * the removed foreign keys over the key it swaps, in install order, which its visit drops just before it swaps in
 * (Differ unbind); every other arrival that follows lists none. */
type Arrival =
	| { readonly kind: "new" }
	| {
			readonly kind: "follows"
			readonly before: RecordedObject
			readonly unbinding: ReadonlyArray<UnboundKey>
	  }
	| { readonly kind: "replaced"; readonly how: Replacement }

/** The previous installation's record of an object of the target, where it follows one (Arrival `follows`), or "anew"
 * where the migration creates it, new or replaced. */
type Prior = RecordedObject | "anew"

/** A removed foreign key over a key the target swaps (Fate `unbound`). */
type UnboundKey = Installed<RecordedObject> & { readonly kind: "foreignKey" }

const arrivedNew: Arrival = { kind: "new" }

/** What the target's object of an identity whose previous object `taken` took away is: new after a view's or the roles'
 * drop, which create it as they create a new one; created again after its replacement. */
const arrivalAfter = (taken: Taken): Arrival => {
	switch (taken.kind) {
		case "world":
		case "view":
			return arrivedNew
		case "replaced":
			return { kind: "replaced", how: taken.how }
	}
}

/** An object of the target with what it is to this migration. */
interface Target {
	readonly object: ManifestObject
	readonly arrival: Arrival
}

/** The run order of the steps: by slot, then (the sort being stable) as drafted. */
const stepOrder: Comparator<Step> = mapInput(compareNumbers, (s: Step) => slots.indexOf(s.slot))

/** The statement kinds that take a name away, each of which names what it takes, never what it needs: what it drops
 * stands already or, under IF EXISTS before a rerun's concurrent build, may not; what it renames stands already (a
 * declared rename's or an aside's table, which setup.drop renames before every other step, or an index's swap, built
 * before it), and the name it takes is free for a later step to create again, as the target's new table under a
 * renamed table's old name is, which the rename that frees the name never waits for. */
const takers: ReadonlySet<SqlStatement["kind"]> = new Set([
	"drop",
	"dropIndex",
	"dropFunction",
	"dropTrigger",
	"dropPolicy",
	"dropPublication",
	"rename"
])

/** What a draft names, as PostgreSQL resolves it when the step runs (graph.ts statementNames, queryNameKeys): its
 * statements' names but a removal's or a rename's (takers), a law's violation query's, a fill's table and its schema; a
 * roster's zones, each read as a time zone, name none. */
const namedBy = (d: Draft): ReadonlyArray<string> => {
	switch (d.kind) {
		case "statement":
		case "alteration":
		case "loss":
		case "confirm":
			return draftedStatements(d).flatMap((s) => (takers.has(s.kind) ? [] : statementNames(s)))
		case "violation":
			return queryNameKeys(d.query)
		case "reviewerRecheck":
			switch (d.part.kind) {
				case "refill":
					return statementNames(d.part.refill.statement)
				case "checks":
					return d.part.checks.flatMap((c) => queryNameKeys(c.query))
			}
		case "fill":
			return [
				...nameKeysOf(qualifiedIdent("table", d.table.schema, d.table.name)),
				...nameKeysOf(namedIdent("schema", d.table.schema))
			]
		case "zones":
			return []
	}
}

/** What a draft creates, by each name it stands under (graph.ts nameKeysOf): each object its statements create
 * (physical/obligations/created.ts createdIdents). */
const createdBy = (d: Draft): ReadonlyArray<string> =>
	draftedStatements(d).flatMap((s) => createdIdents(s).flatMap(nameKeysOf))

/** A name as one key, its schema's and its own: what PostgreSQL holds one relation, or one type, of in a schema. */
const indexKey = (name: ObjectName): string => `${name.schema}.${name.name}`

/**
 * A name the previous installation holds that a drafted CREATE may collide with (`uncollidedIndexes`): an index's, on
 * its table, or a row type's, a hash index's row (physical/indexes/engine.ts hashedRow).
 */
type HeldName =
	| { readonly kind: "index"; readonly name: ObjectName; readonly table: ObjectName }
	| { readonly kind: "type"; readonly name: ObjectName }

/**
 * The previous installation's indexes and row types `held` checked against `steps`, in run order: no CREATE INDEX
 * names an index, and no CREATE TYPE a row type, that stands where it runs. One stands from the start until a step
 * drops it, by DROP INDEX or DROP TYPE, by the DROP TABLE of an index's table or the DROP SCHEMA of its schema, or
 * renames an index away; one a step creates or renames to stands from that step. A drafted CREATE of a standing name
 * is an internal compiler error here, where the migration would fail at it with 42P07 or 42710 (Differ `index`: a
 * rebuilt stored table's index, built under a temporary name and swapped in once publish drops the standing one; a hash
 * index's row type follows its previous one by its name, kept or grown in place, never created again while it stands).
 */
const uncollidedIndexes = (steps: ReadonlyArray<Step>, held: ReadonlyArray<HeldName>): void => {
	const standing = new Set(held.map((h) => indexKey(h.name)))
	const onTable = (table: ObjectName): ReadonlyArray<string> =>
		held.flatMap((h) =>
			h.kind === "index" && nameKey(h.table) === nameKey(table) ? [indexKey(h.name)] : []
		)
	const inSchema = (schema: string): ReadonlyArray<string> =>
		held.flatMap((h) => (h.name.schema === schema ? [indexKey(h.name)] : []))
	/** `name` created by `step`: a defect where it stands, else standing from here. */
	const created = (name: ObjectName, what: string, step: Step): void => {
		const key = indexKey(name)
		if (standing.has(key)) {
			defect(
				`a drafted CREATE ${what} of ${key} in ${step.slot}, which one standing where it runs holds`
			)
		}
		standing.add(key)
	}
	for (const step of steps) {
		for (const s of draftedStatements(step.draft)) {
			if (s.kind === "createIndex") {
				created(objectName(s.table.schema, s.name), "INDEX", step)
			} else if (s.kind === "createRowType") {
				created(s.name, "TYPE", step)
			} else if (s.kind === "dropIndex") {
				standing.delete(indexKey(s.name))
			} else if (s.kind === "drop" && s.object === "TABLE") {
				for (const key of onTable(s.name)) {
					standing.delete(key)
				}
			} else if (s.kind === "drop" && s.object === "TYPE") {
				standing.delete(indexKey(s.name))
			} else if (s.kind === "drop" && s.object === "SCHEMA") {
				for (const key of inSchema(s.name)) {
					standing.delete(key)
				}
			} else if (s.kind === "rename" && s.object === "INDEX") {
				standing.delete(indexKey(s.name))
				standing.add(indexKey(objectName(s.name.schema, s.to)))
			}
		}
	}
}

/**
 * `steps`, in run order (stepOrder), each after every step that creates what it names (namedBy, createdBy): a law's
 * check over closed relations alone, drafted first in Setup, runs once the constants its query calls stand, and the
 * schema they lie in, which a fresh installation's Setup creates after it. A name the previous installation holds
 * (`held`, graph.ts nameKeysOf), as the renames setup.drop runs first leave it (DiffInput `previous`), stands from the
 * start; a step that names any other waits for the first step that creates it, if one does. The steps keep their
 * order but where one waits, in Kahn's order with the first ready step taking each place: a plan whose every step names
 * only what stands before it keeps its order, and a step that waits runs just after the last step it waits for. A wait
 * on a step of a later slot, which no place in its own slot meets, is an internal compiler error, and so is a cycle of
 * waits.
 */
const namedOrder = (steps: ReadonlyArray<Step>, held: ReadonlySet<string>): ReadonlyArray<Step> => {
	const creators = new Map<string, number>()
	steps.forEach((step, at) => {
		for (const name of createdBy(step.draft)) {
			if (!creators.has(name)) {
				creators.set(name, at)
			}
		}
	})
	/** Each step's count of the steps it waits for that are not yet placed, and the steps that wait for it. */
	const waits = steps.map(() => 0)
	const readers = steps.map((): Array<number> => [])
	steps.forEach((step, at) => {
		const on = new Set<number>()
		for (const name of namedBy(step.draft)) {
			const creator = creators.get(name)
			if (creator === undefined || creator === at || held.has(name)) {
				continue
			}
			const by = defined(steps[creator], "the step that creates a name")
			if (creator > at && by.slot !== step.slot) {
				defect(
					`a step of ${step.slot} names what a step of the later ${by.slot} creates first, so no place in its slot runs it after`
				)
			}
			on.add(creator)
		}
		for (const creator of on) {
			defined(readers[creator], "the steps that wait for a step").push(at)
		}
		waits[at] = on.size
	})
	const order: Array<Step> = []
	/** The steps the scan passed while they waited and that wait for none since, in their order. */
	const ready: Array<number> = []
	let next = 0
	while (order.length < steps.length) {
		while (ready.length === 0 && next < steps.length && waits[next] !== 0) {
			next += 1
		}
		const at = ready.shift() ?? next
		if (at === next) {
			next += 1
		}
		order.push(steps[at] ?? defect("the steps' waits close a cycle"))
		for (const reader of defined(readers[at], "the steps that wait for a step")) {
			const left = defined(waits[reader], "a step's waits") - 1
			waits[reader] = left
			if (left === 0 && reader < next) {
				const after = ready.findIndex((r) => r > reader)
				ready.splice(after === -1 ? ready.length : after, 0, reader)
			}
		}
	}
	return order
}

/** A step of structure.stored (Differ `stored`): the one write of a stored table's rows the pass makes, its fill where
 * the migration creates the table, else the refill its data steps owe, drafted or the reviewer's (Differ.recheck). */
interface StoredStep {
	readonly draft: Action
	readonly table: ObjectName
}

/**
 * structure.stored's steps in run order: each after the step that writes the rows of each table its definition reads
 * (namedBy, by the name its rows are read by, graph.ts relationKeyOf, never its row type's), directly or through a kept stored table's definition (`kept`, Differ.keptViews), which no step of the pass writes the
 * rows of but the judge keeps at the end of each statement that writes a table it reads, so every fill and refill reads
 * each table as the whole pass leaves it. Each table is written by one step (Differ `stored`, by table key), and a step
 * reads the tables its own definition reads, so the steps wait for one another as the stored relations' definitions
 * read one another, which is no cycle: each step placed once, every writer it waits for first, the rest in the order
 * drafted, one order by construction. A cycle among them is an internal compiler error.
 */
const storedOrder = (
	steps: ReadonlyMap<NameKey, StoredStep>,
	kept: ReadonlyArray<KeptView>
): ReadonlyArray<Action> => {
	const writers = new Map(
		[...steps.values()].map((step) => [relationKeyOf(step.table), step] as const)
	)
	/** What each kept stored table's definition reads, by the name its rows are read by. */
	const through = new Map(
		kept.map((k) => [relationKeyOf(k.create.name), queryNameKeys(k.create.query)] as const)
	)
	/** The names `step` reads, directly or through the kept stored tables it reads, each once. */
	const readsOf = (step: StoredStep): ReadonlySet<string> => {
		const seen = new Set<string>()
		const visit = (name: string): void => {
			if (seen.has(name)) {
				return
			}
			seen.add(name)
			for (const next of through.get(name) ?? []) {
				visit(next)
			}
		}
		for (const name of namedBy(step.draft)) {
			visit(name)
		}
		return seen
	}
	const placed = new Set<StoredStep>()
	const placing = new Set<StoredStep>()
	const order: Array<Action> = []
	const place = (step: StoredStep): void => {
		if (placed.has(step)) {
			return
		}
		if (placing.has(step)) {
			defect("structure.stored's fills wait for one another in a cycle")
		}
		placing.add(step)
		for (const name of readsOf(step)) {
			const writer = writers.get(name)
			if (writer !== undefined && writer !== step) {
				place(writer)
			}
		}
		placed.add(step)
		order.push(step.draft)
	}
	for (const step of steps.values()) {
		place(step)
	}
	return order
}

/** A table's one alteration in a slot that alters each table once (TableSlot), as the visits draft it: its first
 * subcommand, which places it, and the rest in the order the visits draft them. */
interface TableAlteration {
	readonly table: ObjectName
	readonly first: AlterTableAction
	readonly rest: Array<AlterTableAction>
}

/** Where the plan's steps stand while the visits draft them: a step drafted whole, or the place of a table's one
 * alteration in its slot, which later visits may still add subcommands to (Differ.alter). */
type Drafting =
	| { readonly kind: "step"; readonly step: Step }
	| { readonly kind: "created"; readonly table: CreatedTable }
	| { readonly kind: "alteration"; readonly slot: TableSlot; readonly alteration: TableAlteration }

/**
 * A table this migration creates, as the visits draft it: its CREATE TABLE, and the subcommands of its Structure
 * alteration a CREATE TABLE states itself (`inline`), in the order the visits draft them, the install order: its law
 * columns, each a column, and its own keys and CHECKs, each a constraint, so PostgreSQL creates the table whole
 * (physical/ddl/whole.ts wholeTable), as the installation's script creates it (wholeTables); 5.7 s of a fresh install's
 * Structure of 7.7 s were those subcommands as one ALTER TABLE after it.
 */
interface CreatedTable {
	readonly create: CreateTable
	readonly inline: Array<InlineSubcommand>
}

/** The key of the column `column` of the table `table` (Differ addedColumns). */
const addedColumnKey = (table: ObjectName, column: string): string =>
	`${nameKey(table)}\u0000${column}`

/** A table's fill of its set-aside fields (SetAside) in structure.fill, as the visits draft it: its first field, which
 * places it among the fills, and the rest in the order the visits set them aside; and the table's one Structure
 * alteration, which adds each set-aside column (Differ setAside). */
interface TableFill {
	readonly table: ObjectName
	readonly first: SetAside
	readonly rest: Array<SetAside>
	readonly structure: TableAlteration
}

/** Each set-aside field of a table by its name, with its set-aside column's. */
type AsideColumns = ReadonlyMap<string, string>

/** The fields a fill sets aside, by name, each with its set-aside column. */
const asideColumnsOf = (fill: TableFill): AsideColumns =>
	new Map([fill.first, ...fill.rest].map((f) => [f.column.name, f.aside] as const))

/** An expression with each column it reads that `aside` sets aside read as its set-aside column. */
const throughAside = (e: Expr, aside: AsideColumns): Expr =>
	transformExpr(
		e,
		ownColumnHooks((column) => aside.get(column) ?? column)
	)

/**
 * A subcommand of a table's Structure alteration, its generated column over a set-aside field generated over the
 * set-aside column instead, which the fill renames into the field's name, so the expression reads the field once the
 * migration ends, PostgreSQL holding its reads by attribute number: a partial projection, NULL wherever it selects
 * nothing, as it is; any other added with no NOT NULL (addColumnUnchecked), since the set-aside column is NULL until the
 * fill, which sets its NOT NULL once the fill has drawn it (`checked`).
 */
const asideSubcommand = (
	a: AlterTableAction,
	aside: AsideColumns
): { readonly alteration: AlterTableAction; readonly checked: ReadonlyArray<string> } => {
	if (
		a.kind !== "addColumn" ||
		a.column.generated.kind === "plain" ||
		!generationColumns(a.column.generated).some((c) => aside.has(c))
	) {
		return { alteration: a, checked: [] }
	}
	const g = a.column.generated
	switch (g.kind) {
		case "partial":
			return {
				alteration: {
					...a,
					column: {
						...a.column,
						generated: {
							...g,
							when: throughAside(g.when, aside),
							expr: throughAside(g.expr, aside)
						}
					}
				},
				checked: []
			}
		case "stored":
			return {
				alteration: {
					kind: "addColumnUnchecked",
					column: { ...a.column, generated: { ...g, expr: throughAside(g.expr, aside) } }
				},
				checked: [a.column.name]
			}
	}
}
/** An alteration's subcommands in PostgreSQL's pass order, the order of drafting within a pass (alterationPass). */
const byPass = mapInput(compareNumbers, (a: AlterTableAction) =>
	alterTablePasses.indexOf(alterationPass(a))
)

/** A table's Structure alteration beside its fill, as its one ALTER TABLE runs (filledAlteration). */
interface FilledAlteration {
	readonly fill: TableFill
	/** The alteration's subcommands, each read through the fill's set-aside columns (asideSubcommand). */
	readonly subcommands: NonEmptyReadonlyArray<AlterTableAction>
	/** The generated columns among them added with no NOT NULL, which the fill's settling sets (asideSubcommand). */
	readonly checked: ReadonlyArray<string>
}

/** The Structure alteration of a fill's table read through the fill's set-aside columns, each subcommand once, for the
 * alteration's draft and the fill's settling both. */
const filledAlteration = (fill: TableFill): FilledAlteration => {
	const aside = asideColumnsOf(fill)
	const read = mapNonEmpty([fill.structure.first, ...fill.structure.rest], (a) =>
		asideSubcommand(a, aside)
	)
	return {
		fill,
		subcommands: mapNonEmpty(read, (r) => r.alteration),
		checked: read.flatMap((r) => r.checked)
	}
}

/** The draft of a table's alteration, its subcommands in pass order, each added column after the columns its
 * generation reads (inPassOrder): the one ALTER TABLE PostgreSQL runs as written. */
const alterationDraft = (
	table: ObjectName,
	subcommands: NonEmptyReadonlyArray<AlterTableAction>
): Action => ({
	kind: "alteration",
	table,
	actions: inPassOrder(subcommands)
})

/** An alteration's subcommands as its one ALTER TABLE runs them (alterationDraft): in pass order, each added column
 * after the columns its generation reads (dependencyOrder), since an ALTER TABLE adds its columns one by one, each
 * generation read as its column is added. Each subcommand's added column and the columns its generation reads are read
 * once, before dependencyOrder compares every pair. */
const inPassOrder = (
	subcommands: NonEmptyReadonlyArray<AlterTableAction>
): NonEmptyReadonlyArray<AlterTableAction> => {
	const read = mapNonEmpty(subcommands, (alteration) => {
		const column = addedColumn(alteration)
		return {
			alteration,
			adds: column?.name,
			reads: new Set(column === undefined ? [] : generationColumns(column.generated))
		}
	})
	return sortNonEmpty(
		mapNonEmpty(
			dependencyOrder(
				read,
				(reader, other) => other.adds !== undefined && reader.reads.has(other.adds)
			),
			(x) => x.alteration
		),
		byPass
	)
}

/**
 * The steps of a table's fill: the fill itself, its UPDATE at the reviewer's values (Action fill), in structure.fill;
 * then its settling, in structure.settle, after every table's fill, so a fill that joins another table's old column,
 * a field set aside or declared dropped, reads it still standing under its name: the fields' old columns dropped; each
 * set-aside column renamed into its field's name; then one ALTER TABLE setting the NOT NULL of each field and of each
 * generated column over one (FilledAlteration `checked`).
 */
const fillSteps = (
	{ fill, checked }: FilledAlteration,
	generation: TableGeneration
): ReadonlyArray<Step> => {
	const t = fill.table
	const fields = mapNonEmpty([fill.first, ...fill.rest], (f) => f)
	const settled = (s: SqlStatement): Step => ({ slot: "structure.settle", draft: actionOf(s) })
	return [
		{
			slot: "structure.fill",
			draft: {
				kind: "fill",
				table: t,
				fields,
				/** Each generated column over a set-aside field reads its set-aside column, which the fill sets
				 * (asideSubcommand). */
				anchor:
					anchorFor(
						generation,
						fields.map((f) => f.column.name)
					) ?? "unanchored"
			}
		},
		settled(
			alterationStatement(
				t,
				mapNonEmpty(fields, (f) => ({ kind: "dropColumn", column: f.column.name }))
			)
		),
		...fields.map((f) =>
			settled({ kind: "renameColumn", table: t, from: f.aside, to: f.column.name })
		),
		settled(
			alterationStatement(t, [
				...mapNonEmpty(fields, (f): AlterTableAction => ({
					kind: "setNotNull",
					column: f.column.name
				})),
				...checked.map((column): AlterTableAction => ({ kind: "setNotNull", column }))
			])
		)
	]
}

/** A draft's alteration of one table, which a slot that alters each table once merges into the table's one: an
 * alteration's subcommands, every ALTER TABLE the plan drafts (plan.ts actionOf); any other draft is none. */
const alteredBy = (
	d: Draft
):
	| { readonly table: ObjectName; readonly actions: NonEmptyReadonlyArray<AlterTableAction> }
	| undefined => {
	switch (d.kind) {
		case "alteration":
			return { table: d.table, actions: d.actions }
		case "statement":
		case "fill":
		case "violation":
		case "reviewerRecheck":
		case "zones":
		case "loss":
		case "confirm":
			return undefined
	}
}

/** The steps one drafting stands for: a step itself, a table's CREATE TABLE, or a table's alteration as drafted until
 * now, a Structure alteration beside a fill read through the fill's set-aside columns (`filled`, by table key). */
const stepsOf = (
	d: Drafting,
	filled: ReadonlyMap<NameKey, FilledAlteration>
): ReadonlyArray<Step> => {
	switch (d.kind) {
		case "step":
			return [d.step]
		case "created":
			return [{ slot: "structure", draft: actionOf(wholeTable(d.table.create, d.table.inline)) }]
		case "alteration": {
			const beside = d.slot === "structure" ? filled.get(nameKey(d.alteration.table)) : undefined
			return [
				{
					slot: d.slot,
					draft: alterationDraft(
						d.alteration.table,
						beside === undefined ? [d.alteration.first, ...d.alteration.rest] : beside.subcommands
					)
				}
			]
		}
	}
}

class Differ {
	readonly input: DiffInput
	readonly schema: string
	/** The installation's internals schema, `grizzle_<root>`, which holds every object of its own (core/identity.ts
	 * identity.internals): its rosters' constants among them. */
	readonly internals: string
	/** The PostgreSQL schemas of the installation's levels, the previous's and the target's, the root's among them. */
	readonly levelSchemas: ReadonlySet<string>
	/** The plan's steps as the visits draft them, each table's alteration in a slot that alters each table once at the
	 * place of its first subcommand (drafted). */
	readonly drafting: Array<Drafting> = []
	/** Each table this migration creates, by table key (nameKey): its CREATE TABLE and what it states itself. */
	readonly created = new Map<NameKey, CreatedTable>()
	/** Each table's one alteration in each slot that alters each table once, by table key (nameKey). */
	readonly alterations: { readonly [S in TableSlot]: Map<NameKey, TableAlteration> } = {
		structure: new Map(),
		"structure.constraints": new Map()
	}
	/** The keys structure.constraints adds again after their conversion (ownConstraint): a foreign key onto one is its
	 * own statement after the key's (foreignKey). */
	readonly constrainedKeys = new Set<KeyAfter>()
	/** Each table's fill of its set-aside fields, by table key, in the order the visits set their first fields aside
	 * (setAside), the order drafted() places them in. */
	readonly fills = new Map<NameKey, TableFill>()
	/** structure.stored's steps as drafted (StoredStep), by the key of the table each writes, one each: each stored
	 * table's fill (`view`), then the refill Structure's data steps owe each other stored table over a closed relation,
	 * drafted or the reviewer's (`recheck`), which storedOrder places in run order. */
	readonly stored = new Map<NameKey, StoredStep>()
	/** Each target table's generation as a fill's UPDATE meets it (laws/model/generation.ts). */
	readonly generationOf: (table: ObjectName) => TableGeneration
	readonly prev: ReadonlyMap<string, RecordedObject>
	/** What each previous object is created after (snapshot/recorded.ts createdAfter), by its identity. */
	readonly prevAfter: ReadonlyMap<string, ReadonlyArray<string>>
	readonly next: ReadonlyMap<string, ManifestObject>
	/** The parts of every relation of the previous and of the target installation, by name key (partsByTable). */
	readonly prevParts: ReadonlyMap<NameKey, Parts>
	readonly nextParts: ReadonlyMap<NameKey, Parts>
	/** The domains of the previous and the target installation (domainsOf), which a column of each is read through to
	 * what it holds (representationOf). */
	readonly prevDomains: ReadonlyMap<NameKey, DomainReading>
	readonly nextDomains: ReadonlyMap<NameKey, DomainReading>
	/** Each table both installations hold, by identity, with the fate of each of its columns (KeptTable). */
	readonly keptTables: ReadonlyMap<string, KeptTable>
	/** The stored columns whose values this migration writes again (rewrittenColumns): a rule that reads one is checked
	 * again, and a stored table above its table is created again. */
	readonly rewritten: ReadonlySet<StoredColumnKey>
	/** The stored tables this migration drops at the start of Structure (viewDropsOf). */
	readonly viewDrops: ReadonlyArray<ViewDrop>
	/** What publish.removed drops, gathered while drafting and drafted in order once every removal is known
	 * (draftRemovals). */
	readonly removals: Array<Removal> = []
	/** Keys of relations that may hold rows that this migration attaches in Publish (publish.attach). */
	readonly attached = new Set<KeyAfter>()
	/** Every index this migration builds under a temporary name, as swapName mints it. */
	readonly swaps: Array<Swap> = []
	/** The keys of tables both snapshots install whose index this migration drops in Publish beside a key the target
	 * declares over the same columns, by identity (replacedKeysOf): each goes before the foreign keys over those columns
	 * are added (replacedKey, unbind). */
	readonly replaced: ReadonlyMap<string, ReplacedKey>
	/** Each table both installations hold as its visit drafts it, by identity (KeptPlan). */
	readonly keptPlans: ReadonlyMap<string, KeptPlan>
	/** Recreated stored tables, by table key: none is kept (keptViews). */
	readonly recreatedViews: ReadonlySet<NameKey>
	/** What each installed stored table reads, by table key: the previous snapshot's edges, and a crossed stored
	 * table's recorded reads (installedReads). */
	readonly reads: ReadonlyMap<NameKey, ReadonlySet<NameKey>>
	/** The names of the roles' views and world functions this migration drops at the start of Structure, by name key,
	 * whose privileges went with them. */
	readonly worldGone: ReadonlySet<NameKey>
	/** Domains whose values this migration judges again, by name key: one whose constraint it replaces, one over such a
	 * domain, whose values PostgreSQL judges by the base's constraint as it validates it, and one whose CHECK casts to
	 * such a domain, whose constraint it replaces so its values are judged again (domainObject). A validation statement
	 * that casts to one runs again in Publish (validations). */
	readonly rejudged = new Set<NameKey>()
	/** The declared functions this migration drops and creates again under another signature, by name key: their
	 * privileges went with their drop. */
	readonly recreatedFunctions = new Set<NameKey>()
	/** Each head's stamp function, by its identity, its head's change dropped (`head`), which its visit creates again. */
	readonly headsDropped = new Set<string>()
	/** Each trigger this migration moves onto a new version of its function (repoint), drafted together in
	 * validate.retrigger once every object is visited (repoints). */
	readonly repointed: Array<Repoint> = []
	/** Each table this migration creates, new or dropped and created again, by its name, with the slot its creation is
	 * drafted in: the slot its TRUNCATE guard is created in, right after it (truncateGuard). */
	readonly tablesCreated = new Map<NameKey, Slot>()
	/** Every object of the previous installation, in its install order, with its fate. */
	readonly previous: ReadonlyArray<Previous>
	/** Every object of the target, in its install order, with what it is to this migration. */
	readonly targets: ReadonlyArray<Target>
	/** What each object of the target that follows a previous one or replaces a taken one is, by identity (arrivalOf). */
	readonly arrivals: ReadonlyMap<string, Arrival>
	/** The columns the target's families draw, each with the placeholder default it is added under to a table that may
	 * hold rows (backfill.ts drawnColumns). */
	readonly drawn: DrawnColumns
	/** The target's stamped fields a migration gives one value on every stored row, by their table's key and their
	 * column (stampedFieldsOf): a clock or an unordered place this migration adds to a table that may hold rows
	 * (stampedColumn). */
	readonly stamped: ReadonlyMap<NameKey, ReadonlyMap<string, StampedField>>
	/** The target's heads by their tables' keys (physical/ddl/stamps.ts), which a head's fill reads its relations by. */
	readonly heads: ReadonlyMap<NameKey, Head>
	/** The target's sealed units by their founding tables' keys (physical/ddl/seal.ts), which a founding table's fill
	 * reads its members by. */
	readonly foundings: ReadonlyMap<NameKey, SealedUnit>
	/** The drawn columns this migration adds to tables that may hold rows under their placeholders, by table key, in the
	 * order it adds them, which the backfill draws and then drops the default of. */
	readonly backfilled = new Map<
		NameKey,
		{ readonly table: ObjectName; readonly added: ReadonlyArray<string> }
	>()
	/** The columns this migration adds to tables that may hold rows that a containment carries from another table's
	 * stored rows (carryOf), which the backfill draws and then sets NOT NULL. */
	readonly carried: Array<Carry> = []
	/** The privileges Structure grants again right after the world object it creates again (regrantWorld), by key
	 * (privileges.ts HeldPrivilege), which Publish's grants leave out. */
	readonly regranted = new Set<string>()

	constructor(input: DiffInput) {
		this.input = input
		this.schema = levelsRoot(input.target.levels).schema
		this.internals = input.installation.names.schema
		this.drawn = drawnColumns(input.installation)
		this.stamped = stampedFieldsOf(input.installation)
		this.heads = new Map(
			headsOf(input.installation.laws.theory.instants).map(
				(h) => [nameKey(input.installation.names.head(headNameOf(h))), h] as const
			)
		)
		this.foundings = new Map(
			sealLaws(input.installation.owned).map(
				(s) => [nameKey(foundingTableOf(input.installation.names, s.unit.name)), s.unit] as const
			)
		)
		this.generationOf = migrationGenerations(input.installation.laws, (r) =>
			input.installation.names.relation(r)
		)
		const previousObjects = input.previous.manifest.objects
		const targetObjects = input.target.manifest.objects
		this.prev = new Map(previousObjects.map((o) => [o.ident, o]))
		this.prevAfter = createdAfter(input.previous.manifest)
		this.next = new Map(targetObjects.map((o) => [o.ident, o]))
		this.prevParts = partsByTable(this.prev.values(), this.prev)
		this.nextParts = partsByTable(this.next.values(), this.next)
		this.prevDomains = domainsOf(
			{ objects: previousObjects, edges: recordedEdges(input.previous.manifest, this.prevAfter) },
			rosterConstantsOf(this.internals, input.rosters)
		)
		this.nextDomains = domainsOf(
			input.target.manifest,
			rosterConstantsOf(this.internals, keptRosters(input.installation.names.codes))
		)
		this.levelSchemas = new Set([
			...input.target.levels.map((l) => l.schema),
			...input.previous.levels.map((l) => l.schema)
		])
		this.reads = installedReads(input.previous, input.target, this.prevAfter, this.levelSchemas)
		this.keptTables = this.keptTablesOf()
		this.rewritten = rewrittenColumns(this.keptTables)
		const replacedBy = this.takenByReplacement()
		this.viewDrops = this.viewDropsOf()
		this.recreatedViews = new Set(
			this.viewDrops.flatMap((d) => (d.fate === "recreated" ? [d.key] : []))
		)
		/** What this migration takes away and builds again beneath the roles' objects without changing its DDL: each
		 * stored table it drops (recreated or not), each object it drops before replacing a column it is built
		 * over, and each table a column of which it converts in place. */
		const tableKeys = new Map(
			[...previousObjects, ...targetObjects].flatMap((o) => {
				const v = installed(o)
				return v.kind === "table" ? [[nameKey(v.create.table), o.ident] as const] : []
			})
		)
		const convertedTables = this.convertedTables()
		const beneath = new Set([
			...this.viewDrops.map((d) => d.view.object.ident),
			...replacedBy.keys(),
			...convertedTables.flatMap((key) => {
				const ident = tableKeys.get(key)
				return ident === undefined ? [] : [ident]
			})
		])
		const worlds = worldChangesOf(input.previous.manifest, input.target.manifest, beneath)
		const viewKeys = new Set(this.viewDrops.map((d) => d.key))
		/** What takes a previous object away in Structure, if anything does. */
		const takenOf = (o: RecordedObject): Taken | undefined => {
			if (worlds.drops.has(o.ident)) {
				return { kind: "world" }
			}
			const on = objectTable(o)
			if (on !== undefined && viewKeys.has(nameKey(on))) {
				return { kind: "view" }
			}
			const replaced = replacedBy.get(o.ident)
			return replaced === undefined ? undefined : { kind: "replaced", ...replaced }
		}
		const taken = new Map(
			previousObjects.flatMap((o): ReadonlyArray<readonly [string, Taken]> => {
				const t = takenOf(o)
				return t === undefined ? [] : [[o.ident, t]]
			})
		)
		const arrivals = new Map<string, Arrival>()
		for (const o of previousObjects) {
			if (this.next.has(o.ident)) {
				const t = taken.get(o.ident)
				arrivals.set(
					o.ident,
					t === undefined ? { kind: "follows", before: o, unbinding: [] } : arrivalAfter(t)
				)
			}
		}
		this.arrivals = arrivals
		/** Whether a previous object is removed by the target and taken away by no step of Structure. */
		const removed = (o: RecordedObject): boolean => !this.next.has(o.ident) && !taken.has(o.ident)
		/** The removed primary key of each table both install that a primary key the target defines anew follows, which
		 * the target's swaps in for. A key the target defines alike but for its name was renamed to the target's before
		 * the diff (declared.ts pairedParts), so it stands kept. */
		const swapped = new Set<string>()
		for (const o of targetObjects) {
			const v = installed(o)
			if (v.kind !== "primaryKey" || !this.mayHoldRows(v.table)) {
				continue
			}
			const arrival = this.arrivalOf(o)
			if (arrival.kind !== "new" && !(arrival.kind === "replaced" && arrival.how === "redefined")) {
				continue
			}
			const prior = previousObjects.find((p) => {
				const w = installed(p)
				return (
					w.kind === "primaryKey" &&
					nameKey(w.table) === nameKey(v.table) &&
					removed(p) &&
					!swapped.has(p.ident)
				)
			})
			if (prior !== undefined) {
				swapped.add(prior.ident)
				arrivals.set(o.ident, { kind: "follows", before: prior, unbinding: [] })
			}
		}
		/** The removed foreign keys that reference a key the target swaps on a table that may hold rows, each on the
		 * arrival of the target's key that swaps it, the first in its install order (Arrival `unbinding`): PostgreSQL
		 * refuses to drop a key a foreign key depends on (2BP01). */
		const unbound = new Set<string>()
		for (const o of targetObjects) {
			const v = installed(o)
			const arrival = this.arrivalOf(o)
			if (
				(v.kind !== "primaryKey" && v.kind !== "unique") ||
				arrival.kind !== "follows" ||
				!this.mayHoldRows(v.table)
			) {
				continue
			}
			const old = this.redefinedConstraint(arrival.before, keyOrCheckDefinition(v, this.next))
			if (old === undefined) {
				continue
			}
			const key = keyBefore(v.table, constraintColumns(old))
			const unbinding = previousObjects.flatMap((p): ReadonlyArray<UnboundKey> => {
				const w = installed(p)
				return w.kind === "foreignKey" &&
					removed(p) &&
					!unbound.has(p.ident) &&
					referencedBefore(w.constraint) === key
					? [w]
					: []
			})
			for (const w of unbinding) {
				unbound.add(w.object.ident)
			}
			arrivals.set(o.ident, { ...arrival, unbinding })
		}
		this.previous = previousObjects.map((object, order): Previous => {
			const fate: Fate =
				taken.get(object.ident) ??
				(this.next.has(object.ident)
					? { kind: "kept" }
					: swapped.has(object.ident)
						? { kind: "swapped" }
						: unbound.has(object.ident)
							? { kind: "unbound" }
							: { kind: "removed" })
			return { object, order, fate }
		})
		this.targets = targetObjects.map((object) => ({ object, arrival: this.arrivalOf(object) }))
		this.worldGone = new Set(
			this.previous.flatMap(({ object, fate }) => {
				if (fate.kind !== "world") {
					return []
				}
				const v = installed(object)
				return v.kind === "view" || v.kind === "worldFunction" ? [nameKey(v.create.name)] : []
			})
		)
		this.replaced = this.replacedKeysOf()
		this.keptPlans = new Map(
			[...this.keptTables].map(([ident, kept]) => [ident, this.planKept(kept)] as const)
		)
	}

	/** Each table both installations hold, by identity (KeptTable): the fate of each field of the previous table is its
	 * field change's (fieldChangesOf), converted, redefined where it is rewritten, kept otherwise, dropped where the
	 * target holds it no longer; of each law column, kept, redefined where its value changes, or dropped. A column a
	 * family draws whose fill reads a column whose values the migration changes, through any chain of the target's fill
	 * reads (backfill.ts fillReadsOf, changedOver), or whose fill reads a closed relation whose constants the target
	 * replaces (replacedClosed), is drawn again too: a copy of a column drawn again, a fold over one, a fold whose
	 * selection reads a closed relation whose rows changed, over every table, so no drawn value is left stale by what it
	 * was drawn from. */
	keptTablesOf(): ReadonlyMap<string, KeptTable> {
		const previousObjects = this.input.previous.manifest.objects
		const previousTables = new Map(
			previousObjects.flatMap((o, order) => {
				const v = installed(o)
				return v.kind === "table" ? [[o.ident, { old: v.create, order }] as const] : []
			})
		)
		const previousWritings = writingsByTable(this.input.previous.theory)
		const targetWritings = writingsByTable(this.input.target.theory)
		const lawColumnsByTable = new Map<
			string,
			Array<{
				readonly object: RecordedObject
				readonly column: Installed<RecordedObject> & { readonly kind: "lawColumn" }
			}>
		>()
		for (const p of previousObjects) {
			const w = installed(p)
			if (w.kind !== "lawColumn") {
				continue
			}
			const key = nameKey(w.table)
			lawColumnsByTable.getOrInsertComputed(key, () => []).push({ object: p, column: w })
		}
		const tables = this.input.target.manifest.objects.flatMap((o) => {
			const v = installed(o)
			const at = previousTables.get(o.ident)
			if (v.kind !== "table" || at === undefined) {
				return []
			}
			const create = v.create
			const key = nameKey(create.table)
			const shared = sharedFields(at.old.columns, create.columns)
			const writtenBefore = previousWritings.get(create.table.name) ?? noWritings
			const writtenAfter = targetWritings.get(create.table.name) ?? noWritings
			keyGenerationsKept(o.ident, create.columns, writtenBefore, writtenAfter)
			const own = redrawn(
				fieldChangesOf(shared, (b, c) => this.retyped(b, c)),
				writtenBefore,
				writtenAfter
			)
			const lawColumns = (lawColumnsByTable.get(key) ?? []).map(({ object: p, column: w }) => {
				const now = this.next.get(p.ident)
				const target = now === undefined ? undefined : installed(now)
				/** What the migration does to the column: keeps it, re-expresses it in place (Differ.lawColumn), which
				 * computes it again on every row, rebuilding what is built over it (ColumnFate reexpressed), and gives it
				 * other values to every fill that reads it, drops it, or drops it and adds it again. */
				const change =
					now === undefined
						? "dropped"
						: sameRecord(p, now)
							? "kept"
							: target?.kind === "lawColumn"
								? inPlaceChange(lawColumnInPlace(p, now, target.definition))
								: "redefined"
				const fate: ColumnFate =
					change === "kept" || change === "reexpressed"
						? { kind: "kept", reexpressed: change === "reexpressed" }
						: { kind: change }
				const reads = builtOver(w, (c) => keyOrCheckDefinition(c, this.prev))?.columns ?? []
				return { column: w.column, reads, fate, change }
			})
			return [{ o, at, create, key, shared, own, lawColumns }]
		})
		const changed = changedOver(fillReadsOf(this.input.installation), [
			...tables.flatMap(({ key, own, lawColumns }) => [
				...[...own].flatMap(([column, change]) =>
					change.kind === "rewritten" || change.kind === "reexpressed" || change.kind === "redrawn"
						? [storedColumnKey(key, column)]
						: []
				),
				...lawColumns.flatMap((c) =>
					c.change === "redefined" || c.change === "reexpressed"
						? [storedColumnKey(key, c.column)]
						: []
				)
			]),
			...replacedClosed(previousObjects, this.input.installation.closed)
		])
		/** Whether the migration draws a column of the table `key` again: one the target's families draw whose values
		 * change. */
		const drawnAgain = (key: NameKey, column: string): boolean =>
			this.drawn.get(key)?.has(column) === true && changed.has(storedColumnKey(key, column))
		return new Map(
			tables.map(
				({
					o,
					at,
					create,
					key,
					shared,
					own: recordedChanges,
					lawColumns: recorded
				}): readonly [string, KeptTable] => {
					const { order } = at
					const old = at.old
					const own = new Map(
						[...recordedChanges].map(([column, change]): readonly [string, FieldChange] => [
							column,
							drawnAgain(key, column) ? drawnAnew(change) : change
						])
					)
					const changes = rewrittenOver(
						shared,
						own,
						shared.some(
							({ was, column }) =>
								changeOf(own, column.name).kind === "converted" &&
								this.conversion(was, { ...column, generated: { kind: "plain" } }).kind !==
									"placeholderRetype"
						)
					)
					const fields = old.columns.flatMap((b): ReadonlyArray<readonly [string, ColumnFate]> => {
						const change = changes.get(b.name)
						if (change === undefined) {
							return []
						}
						return [
							[
								b.name,
								change.kind === "converted"
									? { kind: "converted" }
									: change.kind === "rewritten"
										? { kind: "redefined" }
										: change.kind === "redrawn"
											? { kind: "revalued", reexpressed: false }
											: { kind: "kept", reexpressed: change.kind === "reexpressed" }
							]
						]
					})
					const removed = old.columns.flatMap((b) =>
						changes.has(b.name)
							? []
							: [
									{
										column: b.name,
										reads: generationColumns(b.generated),
										fate: { kind: "dropped" } as const
									}
								]
					)
					const lawColumns = recorded.map((c): (typeof recorded)[number] =>
						c.fate.kind === "kept" && drawnAgain(key, c.column)
							? { ...c, fate: { kind: "revalued", reexpressed: c.fate.reexpressed } }
							: c
					)
					const fieldFates = new Map(fields)
					const generatedFields = old.columns.flatMap((b) => {
						const fate = fieldFates.get(b.name)
						const reads = generationColumns(b.generated)
						return fate === undefined || !isNonEmpty(reads) ? [] : [{ column: b.name, reads, fate }]
					})
					/** A re-expressed column whose generation reads a column the migration replaces is dropped and added
					 * again (generatedOver), and is no re-expression. */
					const fates = generatedOver(fieldFates, [...generatedFields, ...removed, ...lawColumns])
					return [
						o.ident,
						{
							object: o,
							order,
							old,
							create,
							fates,
							changes
						}
					]
				}
			)
		)
	}

	/** The tables a column of which this migration writes again (Differ.rewritten), by table key: a stored table
	 * above one would keep the rows of the values it replaces, and PostgreSQL refuses a conversion or a drop under it. */
	rewrittenTables(): ReadonlySet<NameKey> {
		return new Set(
			[...this.keptTables.values()].flatMap((k) => {
				const table = nameKey(k.create.table)
				return [...k.fates.keys()].some((column) =>
					this.rewritten.has(storedColumnKey(table, column))
				)
					? [table]
					: []
			})
		)
	}

	/** The tables of which this migration converts a field's column in place or drops and adds one again, by table key:
	 * PostgreSQL refuses either under a view that reads the column. */
	convertedTables(): ReadonlyArray<NameKey> {
		return [...this.keptTables.values()].flatMap((k) =>
			[...k.changes.values()].some((c) => c.kind === "converted" || c.kind === "rewritten")
				? [nameKey(k.create.table)]
				: []
		)
	}

	/** What an object of the target is to this migration (Arrival): new when it follows no previous object. */
	arrivalOf(o: ManifestObject): Arrival {
		return this.arrivals.get(o.ident) ?? arrivedNew
	}

	/** A drafted step in its slot: in a slot that alters each table once, an alteration of a table merges into the
	 * table's one alteration there (alter); every other step stands where it is drafted. */
	push(slot: Slot, draft: Draft): void {
		if (isTableSlot(slot)) {
			const altered = alteredBy(draft)
			if (altered !== undefined) {
				this.alter(slot, altered.table, altered.actions)
				return
			}
		}
		this.drafting.push({ kind: "step", step: { slot, draft } })
	}

	/** `actions` added to the one alteration of `table` in `slot`, which stands at the place of the table's first
	 * subcommand there. A later subcommand moves up to it: what it reads is drafted before the table's first (its domains
	 * and constants in Setup or before every table, its table's columns in the alteration itself, which PostgreSQL adds
	 * pass by pass), and nothing between the two reads it but what reads the table, which may read it sooner. */
	alter(
		slot: TableSlot,
		table: ObjectName,
		actions: NonEmptyReadonlyArray<AlterTableAction>
	): void {
		const created = slot === "structure" ? this.created.get(nameKey(table)) : undefined
		const altering = created === undefined ? actions : notInline(actions, created.inline)
		if (isNonEmpty(altering)) {
			this.altered(slot, table, altering)
		}
	}

	/** The one alteration of `table` in `slot`, `actions` added to it: the one it holds, or a new one, which stands at
	 * the place of `actions`. */
	altered(
		slot: TableSlot,
		table: ObjectName,
		actions: NonEmptyReadonlyArray<AlterTableAction>
	): TableAlteration {
		const key = nameKey(table)
		const held = this.alterations[slot].get(key)
		if (held !== undefined) {
			appendAll(held.rest, actions)
			return held
		}
		const [first, ...rest] = actions
		const alteration: TableAlteration = { table, first, rest }
		this.alterations[slot].set(key, alteration)
		this.drafting.push({ kind: "alteration", slot, alteration })
		return alteration
	}

	/** A statement that keeps its own place in its slot, after the alteration of its table there: a foreign key onto a
	 * key its slot adds again, which its table's alteration may stand before (constrainedKeys). */
	apart(slot: Slot, s: SqlStatement): void {
		this.drafting.push({ kind: "step", step: { slot, draft: actionOf(s) } })
	}

	/** The steps drafted so far, each table's alteration at its place with every subcommand drafted until now, then each
	 * table's fill in the order the visits set their first fields aside, each fill's table's Structure alteration read
	 * through its set-aside columns once (filledAlteration). Only fills draft into structure.fill and structure.settle,
	 * so the run order (stepOrder) places them as it would at their own places. */
	drafted(): ReadonlyArray<Step> {
		const filled = new Map(
			[...this.fills].map(([key, fill]) => [key, filledAlteration(fill)] as const)
		)
		return [
			...this.drafting.flatMap((d) => stepsOf(d, filled)),
			...[...filled.values()].flatMap((f) => fillSteps(f, this.generationOf(f.fill.table)))
		]
	}

	/** A field of `t` set aside (SetAside): its set-aside column added in the table's one Structure alteration, with no
	 * NOT NULL and no default, so it changes the catalog alone, and the field joined to the table's fill in
	 * structure.fill, which stands at the place of the table's first. */
	setAside(t: ObjectName, field: SetAside): void {
		const structure = this.altered("structure", t, [
			{
				kind: "addColumnUnchecked",
				column: {
					name: field.aside,
					type: field.column.type,
					collation: field.column.collation,
					compression: field.column.compression,
					generated: { kind: "plain" }
				}
			}
		])
		const key = nameKey(t)
		const held = this.fills.get(key)
		if (held !== undefined) {
			held.rest.push(field)
			return
		}
		this.fills.set(key, { table: t, first: field, rest: [], structure })
	}

	sql(slot: Slot, statements: ReadonlyArray<SqlStatement>): void {
		for (const s of statements) {
			this.push(slot, actionOf(s))
		}
	}

	/** A drop of what the target no longer has, drafted in publish.removed at its place in the drop order (dropOrder) and
	 * its position `order` in the previous install order. */
	removal(rank: number, order: number, draft: Draft): void {
		this.removals.push({ rank, order, draft })
	}

	/** The identifier of a temporary this migration mints, as the bound Naming gives it (core/naming.ts): never a name
	 * the ledger holds, live or retired, nor another temporary's, so no statement under it creates, renames or drops an
	 * object that stands. */
	temporary<K extends TemporaryKind>(t: Identity<K>): string {
		return identifierOf(t)
	}

	/** The temporary name an index, or a key's index, is built under on `table` before it is swapped in for `name`: the
	 * naming door's (identity.swap), never a name of a live object, so the build's DROP INDEX ... IF EXISTS can never
	 * drop one; recorded as the plan's Swap, which the folder's laws read a refusal of the build by. */
	swapName(table: ObjectName, name: string): string {
		const swap = this.temporary(identity.swap(name))
		this.swaps.push({ table, name: swap, of: name })
		return swap
	}

	/** Whether the target's table `name` is a stored derived relation's, which structure.views creates (`view`), so an
	 * object over it in Structure is created after it there. */
	storedNext(name: ObjectName): boolean {
		return this.next.get(tableIdent(name))?.kind === "storedTable"
	}

	/** Whether the target's relation `name` holds rows before this migration runs: it follows the previous one, which
	 * stands; a new relation, and a stored table dropped and created again, hold none. */
	mayHoldRows(name: ObjectName): boolean {
		const relation = this.next.get(tableIdent(name))
		return relation !== undefined && this.arrivalOf(relation).kind === "follows"
	}

	/** The previous object a target object follows (Arrival), which stands until its visit: none when it is new or
	 * created again, so the target's is drafted as new. */
	beforeOf(o: ManifestObject): RecordedObject | undefined {
		const arrival = this.arrivalOf(o)
		return arrival.kind === "follows" ? arrival.before : undefined
	}

	/** The definition of a table object; another kind has none. */
	createTableOf(o: AnyObject): CreateTable | undefined {
		const v = installed(o)
		return v.kind === "table" ? v.create : undefined
	}

	/** The definition of a constraint object of `objects`' manifest: a foreign key's own, or a key's or CHECK's
	 * (keyOrCheckDefinition). Every caller passes a constraint object, so another kind refuses. */
	constraintOf(o: AnyObject, objects: ReadonlyMap<string, AnyObject>): TableConstraint {
		const v = installed(o)
		if (v.kind === "foreignKey") {
			return v.constraint
		}
		if (v.kind !== "primaryKey" && v.kind !== "unique" && v.kind !== "check") {
			return refuseObject(o.ident, "a table constraint")
		}
		return keyOrCheckDefinition(v, objects)
	}

	/** The previous definition of the constraint `before` where the target's, `now`, defines it otherwise; none where the
	 * target holds it as it is. The one reading of a constraint kept, by its two definitions, each read through its own
	 * installation (constraintOf), never by its two records: an inline constraint's record holds no statement, its
	 * definition its table's CREATE TABLE's, so two records of one inline CHECK are one whatever each defines. Read by
	 * its records, a CHECK the target defines otherwise over a column the backfill draws again was kept through the
	 * backfill (takenByReplacement), its previous definition judging the drawn values, and the backfill refused rows the
	 * target's admits (S7's n_1_sentinel, 23514). */
	redefinedConstraint(before: RecordedObject, now: TableConstraint): TableConstraint | undefined {
		const old = this.constraintOf(before, this.prev)
		return canonicalEquals(old, now) ? undefined : old
	}

	run(): MigrationPlan {
		for (const a of this.input.asides) {
			this.push("setup.drop", {
				kind: "confirm",
				note: `${asideWhy(a)}, so the draft renames it aside to ${quoteIdent(a.to)}${ownedAside(a)}; a declared rename takes it from there, or the end of this migration drops it, as declared`,
				instruction: `Keep the renames below and delete this line; they are one decision, kept or removed together`,
				keep: asideStatements(a)
			})
		}
		this.sql("setup.drop", this.input.renames)
		const { checks } = this.input
		this.migrationChecks(checks.migrations)
		this.zoneChecks()
		this.dropWorlds()
		this.dropViews()
		this.dropReplaced()
		this.markAttached()
		for (const t of this.targets) {
			this.visit(t)
		}
		const backfilled = this.backfill()
		const written = this.dataSteps(backfilled.tables)
		const rechecked = new Set<LawId>()
		if (isNonEmpty(written)) {
			this.push("structure.immediate", actionOf(checkedAtOnce))
			this.unguard()
			for (const law of this.recheck(checks.rules, this.stepWrites(backfilled.columns))) {
				rechecked.add(law)
			}
		}
		for (const d of storedOrder(this.stored, this.keptViews())) {
			this.push("structure.stored", d)
		}
		this.ruleChecks(checks.rules, rechecked, written)
		this.validations()
		this.repoints()
		for (const p of this.previous.toReversed()) {
			if (p.fate.kind === "removed") {
				this.remove(p.object, p.order)
			}
		}
		this.grants()
		this.defaults()
		this.draftRemovals()
		this.comments()
		return { steps: this.orderedSteps(), swaps: this.swaps }
	}

	/** The plan's steps in run order (stepOrder), each after every step that creates what it names, every name the
	 * previous installation holds standing from the start (namedOrder). */
	orderedSteps(): ReadonlyArray<Step> {
		const ordered = namedOrder(
			this.drafted().toSorted(stepOrder),
			new Set([...this.prev.keys()].flatMap(nameKeysOf))
		)
		uncollidedIndexes(
			ordered,
			[...this.prev.values()].flatMap((o): ReadonlyArray<HeldName> => {
				const v = installed(o)
				if (v.kind === "index" || v.kind === "uniqueIndex") {
					return [
						{
							kind: "index",
							name: objectName(v.create.table.schema, v.create.name),
							table: v.create.table
						}
					]
				}
				return v.kind === "rowType" ? [{ kind: "type", name: v.create.name }] : []
			})
		)
		return ordered
	}

	/** The checks of the laws that read closed relations alone (violation.ts MigrationCheck), first in Setup, each run
	 * once the constants and the schema its query names stand (namedOrder), so they run in the transaction of the
	 * folder's first change and a violation leaves the catalog and the ledger as they were:
	 * each law's violation query over the rows the target states, raising with the law's identity when it returns a
	 * row. A law is checked exactly when the previous snapshot does not record its check as it is, so a law that is new,
	 * or whose rows changed, is checked once, and a regenerate checks nothing. */
	migrationChecks(checks: ReadonlyArray<MigrationCheck>): void {
		for (const c of checks) {
			const was = this.input.previous.theory.laws[c.law]
			if (was?.kind === "migration" && was.digest === c.digest) {
				continue
			}
			this.push("setup", { kind: "violation", law: c.law, query: c.query })
		}
	}

	/**
	 * The check of each zone roster (closed.zones) whose names constant this migration creates, first in Setup beside the
	 * laws over closed relations alone: its handles each read as a time zone by the server, whose tzdata a production
	 * server holds its own of, so a handle that names none refuses the migration before anything changes, and no
	 * Time.wall over the roster raises. A roster whose names constant the previous installation holds was checked when
	 * it was installed, so a regenerate checks nothing, and a roster's handles changed are a new constant, checked once.
	 */
	zoneChecks(): void {
		const { installation } = this.input
		for (const roster of rostersOf(installation.owned)) {
			const codec = installation.names.codes.rosters.get(roster.closed)
			if (roster.order !== "zones" || codec === undefined || !isNonEmpty(roster.handles)) {
				continue
			}
			const names = qualifiedIdent(
				"function",
				this.internals,
				identifierOf(rosterConstants(codec).names)
			)
			if (!this.prev.has(names)) {
				this.push("setup", { kind: "zones", roster: roster.closed, zones: roster.handles })
			}
		}
	}

	/** The checks of the laws the rule judge holds (violation.ts lawChecks), in Validate, once every row the migration
	 * writes is written and before the rules' triggers are created: each law's violation query over every row, raising
	 * with the law's identity when it returns a row. A law is checked exactly when the previous installation did not hold
	 * it on every row (`heldBefore`) and Structure's re-check did not check it after the last row it writes (`rechecked`,
	 * structure.recheck), so a rule that is new, or whose definition changed, is checked once, a regenerate checks
	 * nothing, and neither does a containment its natives held, now the rule judge's. Nor is a check that provably finds
	 * no row: one whose every row starts at a row of a table this migration creates, which no data step writes (RuleCheck
	 * `check`, physical/ddl/rules.ts EveryRowStarts), which holds no row in Validate, so a first migration checks no rule
	 * over its new tables, and never compiles the check. */
	ruleChecks(
		checks: ReadonlyArray<RuleCheck>,
		rechecked: ReadonlySet<LawId>,
		written: ReadonlyArray<ObjectName>
	): void {
		const stepped = new Set(written.map(nameKey))
		/** Whether `table` holds no row where Validate runs: a table this migration creates, which the previous
		 * installation held no object of the name of, and no data step writes. */
		const created = (table: ObjectName): boolean =>
			this.next.get(tableIdent(table))?.kind === "table" &&
			!this.prev.has(tableIdent(table)) &&
			!stepped.has(nameKey(table))
		for (const c of checks) {
			if (
				!rechecked.has(c.law) &&
				!heldBefore(this.input.previous.theory.laws, c, this.rewritten) &&
				!(c.check.starts.kind === "tables" && c.check.starts.tables.every(created))
			) {
				this.push("validate", { kind: "violation", law: c.law, query: c.check.query() })
			}
		}
	}

	/** The stored tables this migration drops first, decided once from the two snapshots: each one whose meaning
	 * changes (physical/derived/meaning.ts definitionMeanings), never its SQL alone, so a change of how grizzle lowers a
	 * definition keeps the table its earlier lowering installed, and a change of a field it reads, dropped or renamed, is
	 * a change of its meaning; each one whose primary key changes, a key its definition newly proves narrower, so its
	 * key is the target's; each one whose typed columns change; each one created after a relation, function or type the
	 * target no longer holds (its record's `after`, the compile's edges), which its definition read, so its rows are of
	 * what is gone, a stored table it read renamed with its new definition among them; each one a crossed record holds
	 * (snapshot/recorded.ts CrossedStoredTable), whose columns an earlier format let PostgreSQL type from its query, so
	 * it is created again of its declared types and refilled;
	 * and every installed view above one of them or above a table whose column this migration converts or rewrites in
	 * place, which PostgreSQL refuses under a view that reads it. So a view the migration keeps reads, under the names it
	 * was installed with, only what the target holds as it was (keptViews). PostgreSQL refuses to drop a relation a
	 * view reads, so they go top-down (dropViews): one the target keeps is created again of its typed columns and
	 * refilled, and one it no longer has cannot outlive what it reads and is dropped with them. */
	viewDropsOf(): ReadonlyArray<ViewDrop> {
		const was = viewMeanings(this.input.previous)
		const now = viewMeanings(this.input.target)
		const seeds = new Set<string>()
		for (const o of this.input.target.manifest.objects) {
			const v = installed(o)
			const before = this.prev.get(o.ident)
			if (v.kind !== "storedTable" || before === undefined) {
				continue
			}
			const ran = installed(before)
			if (
				ran.kind !== "storedTable" ||
				was.get(ran.create.name.name) !== now.get(v.create.name.name) ||
				!canonicalEquals(ran.primaryKey, v.primaryKey) ||
				ran.create.kind === "crossedStoredTable" ||
				!canonicalEquals(ran.create.columns, compiledStored(v).columns) ||
				this.afterOf(before.ident).some(
					(ident) => readable.has(parseIdent(ident).kind) && !this.next.has(ident)
				)
			) {
				seeds.add(relationKey(v))
			}
		}
		const dropping = new Set([
			...seeds,
			...this.viewsAbove(new Set([...seeds, ...this.rewrittenTables()]))
		])
		return this.input.previous.manifest.objects.flatMap((o): ReadonlyArray<ViewDrop> => {
			const v = installed(o)
			if (v.kind !== "storedTable") {
				return []
			}
			const key = relationKey(v)
			return dropping.has(key)
				? [
						{
							key,
							view: v,
							fate: this.next.has(o.ident) ? ("recreated" as const) : ("dropped" as const)
						}
					]
				: []
		})
	}

	/** The stored tables this migration keeps: every stored table of the target the previous installation holds and no
	 * view drop takes away (viewDropsOf), by the target's definition, whose meaning is the installed one's, and whose
	 * typed columns are what the installation holds of it. */
	keptViews(): ReadonlyArray<KeptView> {
		return this.input.target.manifest.objects.flatMap((o) => {
			const v = installed(o)
			const before = this.prev.get(o.ident)
			if (
				v.kind !== "storedTable" ||
				before === undefined ||
				this.recreatedViews.has(relationKey(v))
			) {
				return []
			}
			return v.create.kind === "createStoredTable" ? [{ ident: o.ident, create: v.create }] : []
		})
	}

	/** Drafts the drops of the roles' views, world functions and policies (worldChangesOf), each policy before the
	 * function it calls, in reverse install order.
	 *
	 * One the target no longer holds is removed here; one it holds is created again when it is visited. */
	dropWorlds(): void {
		const drops: Array<Drop> = []
		for (const { object: o, fate } of this.previous.toReversed()) {
			if (fate.kind !== "world") {
				continue
			}
			const v = installed(o)
			if (v.kind === "policy") {
				drops.push({
					rank: dropOrder.policy,
					draft: actionOf({ kind: "dropPolicy", name: v.create.name, table: v.create.table })
				})
			} else if (v.kind === "view") {
				drops.push({
					rank: dropOrder.view,
					draft: actionOf({ kind: "drop", object: "VIEW", name: v.create.name, ifExists: false })
				})
			} else if (v.kind === "worldFunction") {
				drops.push({
					rank: dropOrder.worldFunction,
					draft: actionOf({
						kind: "dropFunction",
						name: functionNameOf(v.create),
						ifExists: false
					})
				})
			}
		}
		for (const d of drops.toSorted(byDropOrder)) {
			this.push("structure.drop", d.draft)
		}
	}

	/** Drafts the view drops (viewDropsOf), top-down; the indexes on each go with it (Taken view), and the target's are created again with a view it keeps. */
	dropViews(): void {
		const order = this.topDown(new Set(this.viewDrops.map((d) => d.key)))
		for (const d of this.viewDrops.toSorted(
			mapInput(compareNumbers, (x: ViewDrop) => order.indexOf(x.key))
		)) {
			this.sql("structure.drop", [dropObject(d.view)])
		}
	}

	/** The previous objects built over a column this migration replaces (ColumnFate converted or redefined), by identity,
	 * each with how and its own drop (Replaced): what is built over the column (objects.ts builtOver: a constraint, an
	 * index, a law column computed from it or a rule trigger fired by its update), and each foreign
	 * key referencing a key over one, which dropReplaced drops before the column is converted or dropped. Over a column
	 * the backfill revalues in place, what a state the backfill passes through could break (ColumnFate revalued), and
	 * over a column Structure re-expresses, what its SET EXPRESSION could break (ColumnFate reexpressed), each dropped
	 * before Structure and built again after it as over a column dropped and added again. */
	takenByReplacement(): ReadonlyMap<string, Replaced> {
		const out = new Map<string, Replaced>()
		/** What this migration does to a column of `table`: only a table both hold has a column it replaces or
		 * revalues. */
		const fateAt = (table: ObjectName, column: string): ColumnFate["kind"] => {
			const kept = this.keptTables.get(tableIdent(table))
			return kept === undefined ? "kept" : columnFate(kept, column).kind
		}
		/** How each of `columns` of `table` is replaced, of those this migration converts or drops and adds again. */
		const replacedAt = (
			table: ObjectName,
			columns: ReadonlyArray<string>
		): ReadonlyArray<Replacement> =>
			columns.flatMap((c): ReadonlyArray<Replacement> => {
				const fate = fateAt(table, c)
				return fate === "converted" || fate === "redefined" ? [fate] : []
			})
		/** Whether the backfill revalues one of `columns` of `table` in place. */
		const revaluedAt = (table: ObjectName, columns: ReadonlyArray<string>): boolean =>
			columns.some((c) => fateAt(table, c) === "revalued")
		/** Whether a declared data step writes one of `columns` of `table` (DiffInput `written`). The backfill's own
		 * writes, the columns it revalues (`revaluedAt`), are no declared step's: what a revaluation takes is judged by
		 * the one rule for it (revaluationTakes, takesForeignKey), which keeps a foreign key the target holds as it is
		 * only where every revalued column it reads lies on one table, which one UPDATE writes whole, and the key it
		 * references stands. */
		const writtenAt = (table: ObjectName, columns: ReadonlyArray<string>): boolean =>
			this.input.written.some(
				(w) => nameKey(w.table) === nameKey(table) && columns.some((c) => w.columns.has(c))
			)
		/** Whether the target holds the previous constraint `o` as it is: a constraint of its identity it does not define
		 * otherwise (redefinedConstraint). */
		const keptAsIs = (o: RecordedObject): boolean => {
			const now = this.next.get(o.ident)
			return (
				now !== undefined &&
				this.redefinedConstraint(o, this.constraintOf(now, this.next)) === undefined
			)
		}
		/** Each table's keys, by table key, each with its columns; and its stable ones, those the target keeps as they are
		 * over columns this migration keeps as they are, whose values, and so whose uniqueness, stand through the
		 * backfill. */
		const keys = new Map<
			string,
			Array<{ readonly object: RecordedObject; readonly columns: ReadonlyArray<string> }>
		>()
		const stable = new Map<string, Array<ReadonlyArray<string>>>()
		for (const o of this.prev.values()) {
			const v = installed(o)
			if (v.kind !== "primaryKey" && v.kind !== "unique") {
				continue
			}
			const key = nameKey(v.table)
			const columns = constraintColumns(keyOrCheckDefinition(v, this.prev))
			keys.getOrInsertComputed(key, () => []).push({ object: o, columns })
			if (keptAsIs(o) && columns.every((c) => fateAt(v.table, c) === "kept")) {
				stable.getOrInsertComputed(key, () => []).push(columns)
			}
		}
		/** Whether a revaluation takes the key `o` of `table` over `columns`: unless the target keeps it as it is and its
		 * columns hold a stable key of its table, which no two rows share, so no row the backfill writes meets a row
		 * holding its key, whatever the order it writes them in. */
		const takesKey = (
			o: RecordedObject,
			table: ObjectName,
			columns: ReadonlyArray<string>
		): boolean =>
			!keptAsIs(o) ||
			!(stable.get(nameKey(table)) ?? []).some((k) => k.every((c) => columns.includes(c)))
		/** The key of the table the foreign key `fk` references over exactly the columns it references. */
		const referencedKey = (fk: ForeignKey) => {
			const referenced = fk.referencedColumns.map((k) => k.column)
			return (keys.get(nameKey(fk.references)) ?? []).find(
				(k) =>
					k.columns.length === referenced.length && referenced.every((c) => k.columns.includes(c))
			)
		}
		/** Whether a revaluation takes the foreign key `o`: unless the target keeps it as it is, every revalued column
		 * it reads is on one table, which the backfill's one UPDATE of it writes whole before PostgreSQL checks the
		 * foreign key at the end of that statement, and the key it references is kept. */
		const takesForeignKey = (o: RecordedObject, fk: ForeignKey, table: ObjectName): boolean => {
			const from = revaluedAt(table, constraintColumns(fk))
			const onto = revaluedAt(
				fk.references,
				fk.referencedColumns.map((k) => k.column)
			)
			if (!keptAsIs(o) || (from && onto && nameKey(table) !== nameKey(fk.references))) {
				return true
			}
			if (!onto) {
				return false
			}
			const key = referencedKey(fk)
			return key === undefined || takesKey(key.object, fk.references, key.columns)
		}
		/** Whether a revaluation of a column `over` is built over takes `o` away (ColumnFate revalued). */
		const revaluationTakes = (o: RecordedObject, over: BuiltOver<RecordedObject>): boolean => {
			const v = over.part
			switch (v.kind) {
				case "index":
				case "lawColumn":
					return false
				case "uniqueIndex":
				case "lawTrigger":
					return true
				case "check":
					return !keptAsIs(o)
				case "primaryKey":
				case "unique":
					return takesKey(o, over.table, over.columns)
				case "foreignKey":
					return takesForeignKey(o, v.constraint, v.table)
			}
		}
		/** Whether Structure's alteration of `table` re-expresses one of `columns` in place (ColumnFate reexpressed). */
		const reexpressedAt = (table: ObjectName, columns: ReadonlyArray<string>): boolean => {
			const kept = this.keptTables.get(tableIdent(table))
			return (
				kept !== undefined &&
				columns.some((c) => {
					const fate = kept.fates.get(c)
					return fate !== undefined && reexpresses(fate)
				})
			)
		}
		/** Whether a re-expression of a column `over` is built over takes `o` away, `o` reading `sides`: its own table's
		 * columns and a foreign key's referenced ones. SET EXPRESSION rebuilds every constraint and index over the column
		 * in its statement and checks each CHECK, key and unique index over the rows as it leaves them, before the
		 * backfill draws the columns it revalues. One stands only where the target holds it as it is and the backfill
		 * revalues no column it reads, each then holding its final value; otherwise its previous definition, or a stale
		 * column beside the re-expressed one, judges the new values, and PostgreSQL refuses rows the target admits. A
		 * foreign key, validated there against the key it references, goes too with that key where the re-expression
		 * takes it, the target defining it otherwise. An index and a rule trigger, which a rewrite does not fire, stand;
		 * no law column reads a generated column. */
		const reexpressionTakes = (
			o: RecordedObject,
			over: BuiltOver<RecordedObject>,
			sides: ReadonlyArray<readonly [ObjectName, ReadonlyArray<string>]>
		): boolean => {
			const revalued = sides.some(([table, columns]) => revaluedAt(table, columns))
			const v = over.part
			switch (v.kind) {
				case "index":
				case "lawColumn":
				case "lawTrigger":
					return false
				case "uniqueIndex": {
					const now = this.next.get(o.ident)
					return now === undefined || !sameRecord(o, now) || revalued
				}
				case "check":
				case "primaryKey":
				case "unique":
					return !keptAsIs(o) || revalued
				case "foreignKey": {
					const key = referencedKey(v.constraint)
					return (
						!keptAsIs(o) ||
						revalued ||
						key === undefined ||
						(reexpressedAt(v.constraint.references, key.columns) && !keptAsIs(key.object))
					)
				}
			}
		}
		for (const o of this.prev.values()) {
			const over = builtOver(installed(o), (c) => keyOrCheckDefinition(c, this.prev))
			if (over === undefined) {
				continue
			}
			const v = over.part
			const referenced: ReadonlyArray<readonly [ObjectName, ReadonlyArray<string>]> =
				v.kind === "foreignKey"
					? [[v.constraint.references, v.constraint.referencedColumns.map((k) => k.column)]]
					: []
			const sides = [[over.table, over.columns] as const, ...referenced]
			const how = strongestReplacement([
				...referenced.flatMap(([table, columns]) =>
					v.kind === "foreignKey" && keptAsIs(o) && writtenAt(table, columns)
						? (["written"] as const)
						: []
				),
				...sides.flatMap(([table, columns]) => replacedAt(table, columns)),
				...((sides.some(([table, columns]) => revaluedAt(table, columns)) &&
					revaluationTakes(o, over)) ||
				(sides.some(([table, columns]) => reexpressedAt(table, columns)) &&
					reexpressionTakes(o, over, sides))
					? (["redefined"] as const)
					: [])
			])
			if (how !== undefined) {
				out.set(o.ident, { how, drops: replacementDrops(v) })
			}
		}
		return out
	}

	/**
	 * Takes each table of `publication`, a publication the migration keeps, out of it around each statement of Structure
	 * that PostgreSQL refuses under its membership, and adds it back with its column list at once after: a conversion
	 * of a column its list holds in place (tablecmds.c RememberAllDependentForRebuilding, PublicationRelRelationId,
	 * 0A000) or the drop of one (2BP01). A column converted in place or dropped and added again (ColumnFate converted or
	 * redefined) changes in the table's one alteration in `structure`, so the table leaves in structure.drop and rejoins
	 * in structure.rejoin, before any data step; a column set aside (Differ setAside) is dropped in structure.settle,
	 * after the fills, so the table leaves in structure.leave and rejoins in structure.rejoin.settled. No statement
	 * between a leave and its rejoin writes a row, which a decoder would otherwise never see (pgoutput reads the
	 * membership at each change's command in the writing transaction), and both are in Structure's one transaction, so no
	 * committed state lacks the membership and the replication slot a live decoder resumes from stands. A table
	 * published whole holds no column list, and a table renamed or keyed anew changes the publication's record, which is
	 * dropped and created again.
	 */
	rejoinPublished(publication: CreatePublication): void {
		for (const published of publication.tables) {
			const kept = this.keptTables.get(tableIdent(published.table))
			if (published.columns.kind === "whole" || kept === undefined) {
				continue
			}
			const fill = this.fills.get(nameKey(published.table))
			const aside = fill === undefined ? new Map<string, string>() : asideColumnsOf(fill)
			const listed = published.columns.columns
			const brackets: ReadonlyArray<readonly [Slot, Slot]> = [
				...(listed.some((c) => aside.has(c))
					? [["structure.leave", "structure.rejoin.settled"] as const]
					: []),
				...(listed.some((c) => {
					const fate = columnFate(kept, c).kind
					return !aside.has(c) && (fate === "converted" || fate === "redefined")
				})
					? [["structure.drop", "structure.rejoin"] as const]
					: [])
			]
			for (const [leave, rejoin] of brackets) {
				this.sql(leave, [
					{
						kind: "alterPublication",
						name: publication.name,
						action: { kind: "dropTable", table: published.table }
					}
				])
				this.sql(rejoin, [
					{
						kind: "alterPublication",
						name: publication.name,
						action: { kind: "addTable", table: published }
					}
				])
			}
		}
	}

	/** Drafts the drop of everything a replacement of a column takes away (Taken replaced), each by its own statement, in
	 * structure.drop, before the column is converted in place or dropped and added again: the foreign keys and the rule
	 * triggers first, then the keys and CHECKs, the indexes and the generated law columns
	 * (dropOrder). Nothing a replacement takes is left to the replacement itself, which converts or drops only the column;
	 * the target's are built again as on any relation that may hold rows. */
	dropReplaced(): void {
		const drops = this.previous
			.flatMap(({ fate }) => (fate.kind === "replaced" ? fate.drops : []))
			.toSorted(byDropOrder)
		for (const d of drops) {
			this.push("structure.drop", d.draft)
		}
	}

	/** The installed views that read one of `relations` (table keys), directly or through another view. */
	viewsAbove(relations: ReadonlySet<string>): ReadonlySet<string> {
		const out = new Set<string>()
		for (let grew = true; grew;) {
			const reached = [...this.reads].filter(
				([view, reads]) => !out.has(view) && [...reads].some((r) => relations.has(r) || out.has(r))
			)
			for (const [view] of reached) {
				out.add(view)
			}
			grew = reached.length > 0
		}
		return out
	}

	/** `views` in drop order: every view before the views it reads, and otherwise in the order given (dependencyOrder). */
	topDown(views: ReadonlySet<NameKey>): ReadonlyArray<NameKey> {
		const keys = [...views]
		return isNonEmpty(keys)
			? dependencyOrder(keys, (key, reader) => this.reads.get(reader)?.has(key) === true)
			: keys
	}

	/** Keys of relations that may hold rows that this migration attaches.
	 *
	 * A key a conversion took away is added again in Structure, right after it (ownConstraint). */
	markAttached(): void {
		for (const { object: o, arrival } of this.targets) {
			const v = installed(o)
			if ((v.kind !== "primaryKey" && v.kind !== "unique") || !this.mayHoldRows(v.table)) {
				continue
			}
			if (arrival.kind === "replaced" && arrival.how === "converted") {
				continue
			}
			const t = v.table
			const c = keyOrCheckDefinition(v, this.next)
			if (arrival.kind !== "follows" || this.redefinedConstraint(arrival.before, c) !== undefined) {
				this.attached.add(keyAfter(t, constraintColumns(c)))
			}
		}
	}

	/** Drafts what one object of the target needs, by what it is to this migration (Arrival).
	 *
	 * The refusal function, the borrow function and the snapshot guard, created in Setup and replaced there in place when
	 * their definition changes: a function's name and signature are its identity, so CREATE OR REPLACE keeps its grants.
	 *
	 * The views, world functions and policies: created again when this migration dropped them at the start of
	 * Structure, since it changes them or what they read (worldChangesOf), in install order: at the end of Structure, in the transaction that dropped them, with
	 * their grants, when the schema or role they stand in stands before this migration (worldWithin); in Publish, after
	 * the roles and the schemas of views, when it creates it.
	 *
	 * A schema of views and a table's row security are created once and never change.
	 *
	 * A role's membership in its login, granted once both roles stand; a role moved to another login leaves the old.
	 *
	 * A sealed unit's founding table (physical/ddl/seal.ts), created in structure.foundings, after every data step, and
	 * filled from its members' rows (foundingFillOf), each key they hold founded by the migration's transaction, which
	 * has ended before any later write reads it; dropped and created again, filled anew, when its definition changes.
	 * Its seal guards are law functions, and its seal triggers law triggers, replaced in Validate as a rule's are.
	 *
	 * grants() handles them by role.
	 *
	 * validations() handles them once every domain is visited. */
	visit({ object: o, arrival }: Target): void {
		const before: Prior = arrival.kind === "follows" ? arrival.before : "anew"
		const v = installed(o)
		switch (v.kind) {
			case "schema":
				this.schemaObject(o, before)
				return
			case "clockNow":
			case "lockProtocol":
				if (before === "anew") {
					this.sql("setup", o.ddl)
				} else if (!sameRecord(before, o)) {
					this.sql("setup", replacedInPlace(o.ddl))
				}
				return
			case "refusalFunction":
			case "borrowFunction":
			case "clockMoved":
			case "snapshotGuard":
			case "sessionFunction":
				if (before === "anew") {
					this.sql("setup", o.ddl)
				} else if (!sameRecord(before, o)) {
					this.internalFunction("setup", before, v.create, o.ddl)
				}
				return
			case "ledger":
			case "extension":
				if (before === "anew") {
					this.sql("setup", o.ddl)
				} else if (!sameRecord(before, o)) {
					refuseUnsupported({
						loc: SourceLoc(`object ${o.ident}`, []),
						migration: { kind: "installedSchema" }
					})
				}
				return
			case "constant":
				this.constantObject(v, before)
				return
			case "domain":
				this.domainObject(v, before)
				return
			case "table":
				this.tableObject(v)
				return
			case "lawColumn":
				this.lawColumn(v, before)
				return
			case "primaryKey":
			case "unique":
			case "check":
				this.ownConstraint(v, arrival)
				return
			case "foreignKey":
				this.foreignKey(v, before, arrival)
				return
			case "storedTable":
				this.view(v, before)
				return
			case "uniqueIndex":
			case "index":
				this.index(v, before)
				return
			case "head":
				if (before === "anew") {
					this.tablesCreated.set(nameKey(v.create.table), "structure.heads")
					this.sql("structure.heads", [...o.ddl, ...this.headFillOf(v.create.table)])
				} else if (
					this.moved(before, o, "structure.heads") ||
					this.headJoined(before, o, v.create.table)
				) {
					this.tablesCreated.set(nameKey(v.create.table), "structure.heads")
					this.head(before, v.create.table, o.ddl)
				}
				return
			case "headStamp":
				this.headStamp(o, v.stamp, before)
				return
			case "sessions":
				if (before === "anew") {
					this.sql("structure", o.ddl)
				} else if (this.moved(before, o, "structure")) {
					this.sql("structure", [
						{ kind: "drop", object: "TABLE", name: v.create.table, ifExists: false },
						...o.ddl
					])
				}
				return
			case "founding":
				if (before === "anew") {
					this.tablesCreated.set(nameKey(v.create.table), "structure.foundings")
					this.sql("structure.foundings", [...o.ddl, ...this.foundingFillOf(v.create.table)])
				} else if (this.moved(before, o, "structure.foundings")) {
					this.tablesCreated.set(nameKey(v.create.table), "structure.foundings")
					this.sql("structure.foundings", [
						{ kind: "drop", object: "TABLE", name: v.create.table, ifExists: false },
						...o.ddl,
						...this.foundingFillOf(v.create.table)
					])
				}
				return
			case "judgeMarker":
				if (before === "anew") {
					this.tablesCreated.set(nameKey(v.create.table), "validate")
					this.sql("validate", o.ddl)
				} else if (this.moved(before, o, "validate")) {
					this.tablesCreated.set(nameKey(v.create.table), "validate")
					this.sql("validate", [
						{ kind: "drop", object: "TABLE", name: v.create.table, ifExists: false },
						...o.ddl
					])
				}
				return
			case "functionOwner":
				if (before === "anew") {
					this.sql("setup", o.ddl)
				} else if (!sameRecord(before, o)) {
					this.sql(
						"setup",
						o.ddl.filter((s) => s.kind === "grant")
					)
				}
				return
			case "rowType":
				if (before === "anew") {
					this.sql("setup", o.ddl)
				} else if (!sameRecord(before, o)) {
					this.rowTypeGrown(v, before)
				}
				return
			case "declaredFunction":
				if (before === "anew") {
					this.sql("setup", o.ddl)
				} else if (!sameRecord(before, o)) {
					this.declaredFunction(before, v.create, o.ddl)
				}
				return
			case "role":
				if (before === "anew") {
					this.roleObject(v)
				} else if (!sameRecord(before, o)) {
					this.roleKept(v, before)
				}
				return
			case "view":
			case "worldFunction":
			case "policy":
				if (before !== "anew") {
					return
				}
				if (this.worldWithin(v)) {
					this.sql("structure.worlds", o.ddl)
					this.regrantWorld(v)
				} else {
					this.sql("publish.worlds", o.ddl)
				}
				return
			case "viewSchema":
			case "rowSecurity":
				if (before === "anew") {
					this.sql("publish.worlds", o.ddl)
				}
				return
			case "membership":
				if (before === "anew") {
					this.sql("publish.grants", o.ddl)
				} else if (!sameRecord(before, o)) {
					const was = installed(before)
					this.sql("publish.grants", [
						...(was.kind === "membership" ? [revokeRoleOf(was.grant)] : []),
						...o.ddl
					])
				}
				return
			case "ruleJudge":
			case "lawFunction":
				if (before === "anew") {
					this.sql("validate", o.ddl)
				} else if (!sameRecord(before, o)) {
					this.internalFunction("validate", before, v.create, o.ddl)
				}
				return
			case "immutableGuard": {
				/** The TRUNCATE guard's function stands in Setup, before every table it guards; a closed relation's row guard's
				 * in Validate. */
				const slot = o.phase === "setup" ? "setup" : "validate"
				if (before === "anew") {
					this.sql(slot, o.ddl)
				} else if (!sameRecord(before, o)) {
					this.sql(
						slot,
						o.ddl.filter((s) => s.kind !== "revoke")
					)
				}
				return
			}
			case "immutableTrigger": {
				const created = this.tablesCreated.get(nameKey(v.create.table))
				if (v.create.on === "truncate" && created !== undefined) {
					this.sql(created, o.ddl)
					return
				}
				this.trigger(o, v.create, before)
				return
			}
			case "lawTrigger":
				this.trigger(o, v.create, before)
				return
			case "secret":
				if (before === "anew") {
					this.sql("structure", o.ddl)
				} else {
					this.compressed(before, o, "structure")
				}
				return
			case "replicaIdentity":
				if (before === "anew") {
					this.sql(this.storedNext(v.table) ? "structure.views" : "structure", o.ddl)
				}
				return
			case "tableStorage":
				if (before === "anew") {
					this.sql(this.storedNext(v.table) ? "structure.views" : storageSlot, o.ddl)
				} else if (!sameRecord(before, o)) {
					this.sql(this.storedNext(v.table) ? "structure.views" : storageSlot, [
						...storageDropped(installed(before), v),
						...o.ddl
					])
				}
				return
			case "publication":
				if (before !== "anew" && !sameRecord(before, o)) {
					this.sql("structure.drop", [{ kind: "dropPublication", name: v.create.name }])
				}
				if (before === "anew" || !sameRecord(before, o)) {
					this.sql("publish", o.ddl)
					return
				}
				this.rejoinPublished(v.create)
				return
			case "decoder":
				if (before === "anew") {
					this.sql("publish.roles", o.ddl)
				}
				return
			case "privileges":
				return
			case "validation":
				return
		}
	}

	/** Whether a world object can be created again in Structure: a view whose schema of views the previous installation
	 * holds, a policy whose role it holds, and every world function, which names no role (its EXECUTE grant goes to a
	 * role this migration creates in Publish). */
	worldWithin(v: Installed & { readonly kind: "view" | "worldFunction" | "policy" }): boolean {
		switch (v.kind) {
			case "view":
				return this.prev.has(namedIdent("schema", v.create.name.schema))
			case "policy":
				return this.prev.has(namedIdent("role", v.create.role))
			case "worldFunction":
				return true
		}
	}

	/** The grants of a world object created again in Structure: its drop took them, so each grant of the target's
	 * privileges naming it is granted again right after it, to each grantee the previous installation holds (a role
	 * this migration creates is granted in Publish, as every grant is replaced there). */
	/**
	 * The target's GRANTs, each under the key of every object it names (privileges.ts objectKey), in the target's order,
	 * made at regrantWorld's first read: each world object's grants are a lookup, where each read every GRANT of the
	 * target, the work of k world objects k times the target's grants (metis's suite installation, its draft's diff).
	 */
	readonly #grantsNaming = once((): ReadonlyMap<string, ReadonlyArray<Grant>> => {
		const naming = new Map<string, Array<Grant>>()
		for (const o of this.input.target.manifest.objects) {
			if (installed(o).kind !== "privileges") {
				continue
			}
			for (const g of o.ddl) {
				if (g.kind !== "grant") {
					continue
				}
				for (const key of new Set(grantObjectKeys(g))) {
					naming.getOrInsertComputed(key, () => []).push(g)
				}
			}
		}
		return naming
	})

	regrantWorld(v: Installed & { readonly kind: "view" | "worldFunction" | "policy" }): void {
		if (v.kind === "policy") {
			return
		}
		const [world] = grantObjectsOf(v)
		if (world === undefined) {
			return
		}
		const key = objectKey(world)
		const grants = this.#grantsNaming().get(key) ?? []
		const again = (h: HeldPrivilege): boolean =>
			h.objectKey === key &&
			h.grantee.kind === "role" &&
			this.prev.has(namedIdent("role", h.grantee.name))
		for (const g of grants) {
			for (const h of heldOf(g)) {
				if (again(h)) {
					this.regranted.add(h.key)
				}
			}
		}
		this.sql("structure.worlds", cutGrants(grants, again))
	}

	/**
	 * A head whose table changes, or whose scope a clock joins over stored rows (physical/ddl/stamps.ts, headJoined):
	 * dropped, the stamp functions created after it first, which return its table's rows, then its table, and created
	 * again and filled from its relations in structure.heads, after every data step, so its keys' heads start above every
	 * row the migration leaves stored, as a new head's do; each stamp function it dropped is created again by its own
	 * object's visit after it (headStamp), its grants with it.
	 */
	/** Whether the record of an object that makes and fills its own table moved from `before` to `o` past its columns'
	 * compression: where that alone moved (compressionMoves), its SET COMPRESSIONs are drafted in `slot` and the object
	 * reads as kept. */
	moved(before: RecordedObject, o: ManifestObject, slot: Slot): boolean {
		return !sameRecord(before, o) && !this.compressed(before, o, slot)
	}

	/** Whether an object's record moved from `before` to `o` in its columns' compression alone (compressionMoves): its
	 * SET COMPRESSIONs drafted in `slot` where it did. */
	compressed(before: RecordedObject, o: ManifestObject, slot: Slot): boolean {
		const moves = compressionMoves(before, o)
		if (moves === undefined) {
			return false
		}
		this.sql(slot, moves)
		return true
	}

	/** What the previous object `ident` is created after (prevAfter). */
	afterOf(ident: string): ReadonlyArray<string> {
		return defined(this.prevAfter.get(ident), "a previous object's dependencies")
	}

	head(before: RecordedObject, table: ObjectName, ddl: ManifestObject["ddl"]): void {
		const previous = installed(before)
		if (previous.kind !== "head") {
			defect(`the head ${before.ident} was recorded as a head`)
		}
		const stamps = this.input.previous.manifest.objects.flatMap((o) => {
			const v = this.afterOf(o.ident).includes(before.ident) ? installed(o) : undefined
			return v?.kind === "headStamp" ? [{ ident: o.ident, stamp: v.stamp }] : []
		})
		for (const s of stamps) {
			this.headsDropped.add(s.ident)
		}
		this.sql("structure.heads", [
			...stamps.map((s): SqlStatement => ({
				kind: "dropFunction",
				name: functionNameOf(s.stamp),
				ifExists: false
			})),
			{ kind: "drop", object: "TABLE", name: previous.create.table, ifExists: false },
			...ddl,
			...this.headFillOf(table)
		])
	}

	/** A trigger of a table that may hold rows, a rule's or a guard's: created in Validate where it is new; moved onto
	 * its function's new version where that alone changes (repoint); and where anything else of it changes, dropped and
	 * created again under its table's SHARE ROW EXCLUSIVE, taken first in Validate. */
	trigger(o: ManifestObject, create: RepointedTrigger, before: Prior): void {
		if (before === "anew") {
			this.sql("validate", o.ddl)
		} else if (!sameRecord(before, o)) {
			const was = installed(before)
			const wasCreate =
				was.kind === "lawTrigger" || was.kind === "immutableTrigger" ? was.create : create
			if (
				wasCreate.kind === create.kind &&
				!canonicalEquals(wasCreate.function, create.function) &&
				canonicalEquals({ ...wasCreate, function: create.function }, create)
			) {
				this.repointed.push(repointOf(create))
				return
			}
			this.sql("validate", [
				{
					kind: "lockTable",
					tables: [create.table],
					mode: "SHARE ROW EXCLUSIVE",
					wait: "wait"
				}
			])
			this.sql("validate.retrigger", [
				{ kind: "dropTrigger", name: create.name, table: create.table, ifExists: false },
				...o.ddl
			])
		}
	}

	/**
	 * Every trigger this migration moves onto its function's new version (repointed), in validate.retrigger, the end of
	 * Validate's transaction, after every function it creates: first each trigger PostgreSQL replaces, by CREATE OR
	 * REPLACE TRIGGER under its table's SHARE ROW EXCLUSIVE, which no read waits on; then each constraint trigger of a
	 * client table, by DROP TRIGGER and CREATE CONSTRAINT TRIGGER (PostgreSQL 19 replaces none), whose DROP takes its
	 * table's ACCESS EXCLUSIVE, so its readers wait from there to the commit; last those of the internals schema, the
	 * judge's marker, which a writer locks after the tables it writes, so the folder takes its locks in a writer's
	 * order. One transaction holds them all to its commit, so every writer runs wholly before the folder or wholly after
	 * it (deploy/ledger/compat.ts `repoint`, test/pg/isolation/repoint.test.ts).
	 */
	repoints(): void {
		const rank = (r: Repoint): number =>
			r.kind === "replaced" ? 0 : r.table.schema === this.input.installation.names.schema ? 2 : 1
		for (const r of this.repointed.toSorted((a, b) => rank(a) - rank(b))) {
			this.sql("validate.retrigger", r.statements)
		}
	}

	/**
	 * A head's stamp function (physical/ddl/stamps.ts), after its head's table in structure.heads: created where it is new
	 * or its head's change dropped it (`head`), dropped and created again where its definition changes, its grants
	 * granted again (recreatedFunctions); left as it stands otherwise.
	 */
	headStamp(o: ManifestObject, stamp: FunctionHeader, before: Prior): void {
		if (before === "anew") {
			this.sql("structure.heads", o.ddl)
			return
		}
		const dropped = this.headsDropped.has(before.ident)
		if (dropped || !sameRecord(before, o)) {
			const previous = installed(before)
			if (previous.kind !== "headStamp") {
				defect(`the stamp ${before.ident} was recorded as a head's stamp`)
			}
			this.recreatedFunctions.add(nameKey(stamp.name))
			this.sql("structure.heads", [
				...(dropped
					? []
					: [
							{
								kind: "dropFunction",
								name: functionNameOf(previous.stamp),
								ifExists: false
							} satisfies SqlStatement
						]),
				...o.ddl
			])
		}
	}

	/**
	 * The fill of the founding table the target names `table` (physical/ddl/seal.ts foundingFill), one statement for each
	 * member of its unit whose table may hold rows: a new member's holds none, so a new unit's founding table starts
	 * empty, as a fresh installation's.
	 */
	foundingFillOf(table: ObjectName): ReadonlyArray<SqlStatement> {
		const unit = defined(
			this.foundings.get(nameKey(table)),
			`the sealed unit of the table ${table.name}`
		)
		const { names, checked } = this.input.installation
		return unit.members.flatMap((m) =>
			this.mayHoldRows(names.relation(m.relation)) ? [foundingFill(names, checked, unit, m)] : []
		)
	}

	/** The head whose table the target names `table`. */
	headOf(table: ObjectName): Head {
		return defined(this.heads.get(nameKey(table)), `the head of the table ${table.name}`)
	}

	/**
	 * The fill of the head whose table the target names `table`, created by this migration, from every relation it counts
	 * on whose table may hold rows (physical/ddl/stamps.ts headSources, headFill): a new relation's holds none, so its
	 * head starts empty, as a fresh installation's; none where none may, and none of a place's head, which holds no
	 * value, its stamp inserting the row it locks.
	 */
	headFillOf(table: ObjectName): ReadonlyArray<SqlStatement> {
		const head = this.headOf(table)
		if (head.kind === "place") {
			return []
		}
		const { names } = this.input.installation
		const [first, ...rest] = headSources(this.input.installation.laws.theory.instants, head).filter(
			(s) => this.mayHoldRows(names.relation(s.relation))
		)
		return first === undefined ? [] : [headFill(names, head, [first, ...rest])]
	}

	/**
	 * Whether a clock joins the scope of the head the target names `table` over stored rows, so this migration makes the
	 * head again and fills it from every relation it counts on (`head`, headFillOf), its table and stamp function
	 * unchanged but for the rows it must stand above: a clock whose table may hold rows and which the head counts on now
	 * and did not before, by the manifests' edges into the head, `before` the previous installation's record of it and
	 * `now` the target's: a relation re-keyed into the scope's unit, a clock added to a relation of it, a reference made a
	 * clock. A place's head meets no other relation's rows.
	 */
	headJoined(before: RecordedObject, now: ManifestObject, table: ObjectName): boolean {
		const head = this.headOf(table)
		if (head.kind === "place") {
			return false
		}
		const was = new Set(this.afterOf(before.ident))
		const is = new Set(
			this.input.target.manifest.edges.flatMap((e) => (e.to === now.ident ? [e.from] : []))
		)
		const { names } = this.input.installation
		return headSources(this.input.installation.laws.theory.instants, head).some((s) => {
			const relation = names.relation(s.relation)
			const ident = tableIdent(relation)
			return this.mayHoldRows(relation) && is.has(ident) && !was.has(ident)
		})
	}

	/**
	 * An internal function whose definition changed. A versioned one (core/naming.ts Naming version) is a new function
	 * under its next version's name, created by plain CREATE FUNCTION, which no statement compiled at an earlier snapshot
	 * names (deploy/ledger/compat.ts `functionCreated`); the version it supersedes stands, still called by earlier
	 * snapshots' statements, until the first breaking folder drops it (supersededDrops), and the triggers that ran it
	 * move to the new one (trigger, repoint). One of a fixed name, the lock protocol or the clock, is replaced in place
	 * by CREATE OR REPLACE where its parameter types and return type stand (ReplaceFunction, a breaking folder by
	 * construction); where its parameter types changed, CREATE FUNCTION creates the new overload beside the old one
	 * while Publish drops the old signature; where only its return type changed, DROP FUNCTION precedes it in the same
	 * slot (PostgreSQL 42P13).
	 */
	internalFunction(
		slot: "setup" | "validate",
		before: RecordedObject,
		create: FunctionHeader,
		ddl: ManifestObject["ddl"]
	): void {
		const previous = installed(before)
		if (
			previous.kind !== "refusalFunction" &&
			previous.kind !== "borrowFunction" &&
			previous.kind !== "clockMoved" &&
			previous.kind !== "snapshotGuard" &&
			previous.kind !== "sessionFunction" &&
			previous.kind !== "ruleJudge" &&
			previous.kind !== "lawFunction" &&
			previous.kind !== "immutableGuard"
		) {
			this.sql(slot, ddl)
			return
		}
		const prevName = functionNameOf(previous.create)
		if (prevName.name !== create.name.name) {
			this.sql(slot, ddl)
			return
		}
		const sameArgs = canonicalEquals(prevName, functionNameOf(create))
		if (!sameArgs) {
			this.recreatedFunctions.add(nameKey(create.name))
			const order = this.input.previous.manifest.objects.indexOf(before)
			this.removal(
				dropOrder.lawFunction,
				order,
				actionOf({ kind: "dropFunction", name: prevName, ifExists: false })
			)
			this.sql(slot, ddl)
			return
		}
		const sameReturns = canonicalEquals(previous.create.returns, create.returns)
		if (!sameReturns) {
			this.recreatedFunctions.add(nameKey(create.name))
		}
		this.sql(slot, [
			...(sameReturns ? [] : [{ kind: "dropFunction", name: prevName, ifExists: false } as const]),
			...(sameReturns ? replacedInPlace(ddl) : ddl)
		])
	}

	/**
	 * A declared function whose definition changes: replaced in place by CREATE OR REPLACE where its arguments' types and
	 * its result stand, which keeps its owner and its grants, as a body's change alone does; dropped first where either
	 * changed, since CREATE OR REPLACE would make a second function of the name or refuse a changed result (42P13), and
	 * handed over again by its own statements, its grants granted again (recreatedFunctions).
	 */
	declaredFunction(
		before: RecordedObject,
		create: DeclaredHeader,
		ddl: ManifestObject["ddl"]
	): void {
		const previous = installed(before)
		const recreated =
			previous.kind === "declaredFunction" &&
			(!canonicalEquals(functionNameOf(previous.create), functionNameOf(create)) ||
				!canonicalEquals(previous.create.returns, create.returns))
		if (recreated) {
			this.recreatedFunctions.add(nameKey(create.name))
		}
		this.sql("setup", [
			...(recreated
				? [
						{
							kind: "dropFunction",
							name: functionNameOf(previous.create),
							ifExists: false
						} as const,
						...ddl
					]
				: replacedInPlace(ddl))
		])
	}

	/** A login's or a theory role's CREATE ROLE, in Publish. grizzle never sets a password, so a login dropped and created
	 * again under another name has none until its operator sets one. */
	roleObject(v: Installed & { readonly kind: "role" }): void {
		this.sql("publish.roles", v.object.ddl)
	}

	/** A login's or a theory role's CREATE ROLE both installations hold under one name, made otherwise: a login whose
	 * declaration changed its connection limit has it set (ALTER ROLE ... CONNECTION LIMIT) in Publish beside the
	 * roles, the one thing a login's record holds that a migration changes in place; a login and a theory role
	 * exchanging one name is refused (loginRoleExchange). */
	roleKept(v: Installed & { readonly kind: "role" }, before: RecordedObject): void {
		const was = installed(before)
		const now = v.create.attributes
		if (was.kind === "role" && was.create.attributes.kind === "login" && now.kind === "login") {
			this.sql("publish.roles", [
				{
					kind: "alterRole",
					name: v.create.name,
					action: { kind: "connectionLimit", connections: now.connections }
				}
			])
			return
		}
		refuseUnsupported({
			loc: SourceLoc(`object ${v.object.ident}`, []),
			migration: { kind: "loginRoleExchange" }
		})
	}

	/** The installed schema: created by the first migration, under the loss of the abandoned schemas' rows when the
	 * migrations directory holds any, and never changed. */
	schemaObject(o: ManifestObject, before: Prior): void {
		if (before !== "anew") {
			if (!sameRecord(before, o)) {
				refuseUnsupported({
					loc: SourceLoc(`object ${o.ident}`, []),
					migration: { kind: "installedSchema" }
				})
			}
			return
		}
		const [create, ...rest] = o.ddl
		const abandoned = this.input.abandoned
		if (
			create === undefined ||
			!isNonEmpty(abandoned) ||
			o.ident !== namedIdent("schema", this.schema)
		) {
			this.sql("setup", o.ddl)
			return
		}
		this.push("setup", {
			kind: "loss",
			schema: this.schema,
			abandoned,
			statement: create
		})
		this.sql("setup", rest)
	}

	/** A constant the target installs. Its name is its content's digest, so one the previous installation holds under
	 * its name holds its content: it stands, and a changed content is a new constant, created in Setup before anything
	 * reads it, the previous one dropped once nothing reads it (publish.removed). A function is never replaced in place,
	 * because a domain's planned check keeps the constant it folded. A constant of one name whose statement is another's,
	 * its hex literal or its comment's count and digest, is a snapshot whose name does not digest its content: every
	 * constant has one statement, so equal content prints alike. A crossed constant (snapshot/recorded.ts
	 * CrossedConstant), whose record held no body, is held to the target's signature, all its record states. */
	constantObject(v: Installed & { readonly kind: "constant" }, before: Prior): void {
		if (before === "anew") {
			this.sql("setup", v.object.ddl)
			return
		}
		const was = installed(before)
		const held =
			before.ddl[0]?.kind === "crossedConstant"
				? was.kind === "constant" && canonicalEquals(was.create, v.create)
				: was.kind === "constant" && sameRecord(before, v.object)
		if (!held) {
			refuseObject(before.ident, "a constant whose name digests what it installs")
		}
	}

	/** A row type both installations hold under one name, defined otherwise: a variant's composite (physical/ddl/variants.ts),
	 * since a declared function's heading's is named by its definition. It grows in place by the attributes the target
	 * appends after every one it held, `ALTER TYPE … ADD ATTRIBUTE`, which rewrites no stored value, each reading the new
	 * attribute NULL: an arm appended to the variant's roster takes the next code, and an arm the variant's subset of its
	 * roster takes in of a handle past every arm's code comes after them, so its fields come last (ir/codes.ts
	 * variantLayout), as does a field appended to the arm of the greatest code, which the variant's domain's CHECK,
	 * replaced and validated, then refuses wherever a stored value of that arm lacks it. An arm of no field taken in or
	 * left out holds no attribute, so the composite stands and the CHECK alone changes. Any other change, an attribute
	 * removed, retyped or put before one the composite holds (an arm with fields left out of the subset, or taken in below
	 * an arm's code), rewrites every stored value: a custom migration (variantRearranged). */
	rowTypeGrown(v: Installed & { readonly kind: "rowType" }, before: RecordedObject): void {
		const was = installed(before)
		if (was.kind !== "rowType") {
			refuseObject(before.ident, "a CREATE TYPE ... AS")
		}
		const held = was.create.attributes
		const target = v.create.attributes
		if (
			target.length < held.length ||
			held.some((attribute, i) => !canonicalEquals(attribute, target[i]))
		) {
			refuseUnsupported({
				loc: SourceLoc(`type ${printObjectName(v.create.name)}`, []),
				migration: { kind: "variantRearranged" }
			})
		}
		this.sql(
			"setup",
			target
				.slice(held.length)
				.map((add): SqlStatement => ({ kind: "alterRowType", name: v.create.name, add }))
		)
	}

	domainObject(v: Installed & { readonly kind: "domain" }, before: Prior): void {
		const { object: o } = v
		const create = v.create
		if (before === "anew") {
			this.sql("setup", o.ddl)
			return
		}
		const was = installed(before)
		if (was.kind !== "domain") {
			refuseObject(before.ident, "a CREATE DOMAIN")
		}
		if (
			!canonicalEquals(
				{ b: was.create.base, c: was.create.collation },
				{ b: create.base, c: create.collation }
			)
		) {
			refuseUnsupported({
				loc: SourceLoc(`domain ${printObjectName(create.name)}`, []),
				migration: { kind: "domainBase" }
			})
		}
		/** The domain's one constraint replaced in place under its name: dropped, then added NOT VALID, so a domain never
		 * holds two constraints, and validated against the stored values once Structure has converted what it must and
		 * every column the target no longer has is dropped (publish.validate), since PostgreSQL validates a domain over
		 * every column it types. A constraint that casts to a domain this migration judges again is replaced as it
		 * stands, so its stored values are judged again by that domain's constraint (a variant's, physical/ddl/variants.ts);
		 * a domain over one is judged again with it, by PostgreSQL's validation of its base. Each domain is visited after
		 * every domain it names (physical/obligations/graph.ts namedEdges), so `rejudged` holds each it reads. */
		const [a] = was.constraints
		const [b] = v.constraints
		if (
			a !== undefined &&
			b !== undefined &&
			canonicalEquals(a, b) &&
			![
				...qualifiedNames((hooks) => transformExpr(domainPredicate(b), hooks), this.levelSchemas)
			].some((k) => this.rejudged.has(k))
		) {
			if (create.base.kind === "named" && this.rejudged.has(nameKey(create.base))) {
				this.rejudged.add(nameKey(create.name))
			}
			return
		}
		if (a === undefined && b === undefined) {
			return
		}
		this.rejudged.add(nameKey(create.name))
		if (a !== undefined) {
			this.sql("structure", [
				{
					kind: "alterDomain",
					name: create.name,
					action: { kind: "dropConstraint", name: a.name }
				}
			])
		}
		if (b !== undefined) {
			this.sql("structure", [
				{
					kind: "alterDomain",
					name: create.name,
					action: { kind: "addConstraint", constraint: b, notValid: true }
				}
			])
			this.sql("publish.validate", [
				{
					kind: "alterDomain",
					name: create.name,
					action: { kind: "validateConstraint", name: b.name }
				}
			])
		}
	}

	/** A kept table as its visit drafts it (KeptPlan): its fields paired by name, a field the target lacks removed, one
	 * the previous declaration lacks added. A declared rename renamed every field and relation before the diff, so a
	 * field of one name is one field. */
	planKept(kept: KeptTable): KeptPlan {
		const old = kept.old.columns
		/** The fields of fate `fate`, in drop order. */
		const dropped = (fate: "redefined" | "dropped"): ReadonlyArray<ColumnDef> => {
			const columns = old.filter((c) => columnFate(kept, c.name).kind === fate)
			return isNonEmpty(columns)
				? dependencyOrder(columns, (read, reader) =>
						generationColumns(reader.generated).includes(read.name)
					)
				: columns
		}
		return {
			table: kept,
			drops: { first: dropped("redefined"), last: dropped("dropped") },
			fields: kept.create.columns.map((c) => {
				const was = old.find((x) => x.name === c.name)
				return was === undefined
					? ({ kind: "added", column: c } as const)
					: ({ kind: "held", column: c, was } as const)
			})
		}
	}

	/** An installation's validation statements, such as the refined constants' casts to their domains: queries that
	 * install nothing, so their statements run whenever what they validate may have changed. That is when the object is
	 * new or its statements changed, such as a closed fact's payload, or when a domain they cast to takes a new
	 * constraint in this migration, a pattern or predicate change that validates the closed facts as well as the
	 * existing rows. They run in Publish, once every constraint is in place, so each constant is judged by the target's
	 * constraints, and one the target refuses fails the Publish transaction with 23514 naming its constraint. They are
	 * drafted once every domain is visited, whatever the manifest's order, so every replaced constraint is known. */
	validations(): void {
		for (const o of this.input.target.manifest.objects) {
			if (o.kind !== "validation") {
				continue
			}
			const before = this.prev.get(o.ident)
			const changed = before === undefined || !sameRecord(before, o)
			const recast = [
				...qualifiedNames((hooks) => {
					for (const ddl of o.ddl) {
						transformStatement(ddl, hooks)
					}
				}, this.levelSchemas)
			].some((k) => this.rejudged.has(k))
			if (changed || recast) {
				this.sql("publish", o.ddl)
			}
		}
	}

	/** A table: one the previous installation lacks created; one both hold changed field by field (keptTable). */
	tableObject(v: Installed & { readonly kind: "table" }): void {
		const plan = this.keptPlans.get(v.object.ident)
		if (plan === undefined) {
			const created: CreatedTable = { create: v.create, inline: [] }
			this.created.set(nameKey(v.create.table), created)
			this.tablesCreated.set(nameKey(v.create.table), "structure")
			this.drafting.push({ kind: "created", table: created })
			return
		}
		this.keptTable(plan)
	}

	/** A table both installations hold, as planned (KeptPlan). Each field dropped and added again, or removed over a
	 * column the migration replaces, is dropped in structure.drop, before anything is converted or added; each other
	 * removed column, which the migration declares dropped, is dropped at the end of the migration, once nothing reads
	 * it any longer. */
	keptTable({ table: kept, drops, fields }: KeptPlan): void {
		const t = kept.create.table
		const drop = (c: ColumnDef): Action =>
			actionOf(alterationStatement(t, [{ kind: "dropColumn", column: c.name }]))
		for (const c of drops.first) {
			this.push("structure.drop", drop(c))
		}
		for (const c of drops.last) {
			this.removal(dropOrder.column, kept.order, drop(c))
		}
		for (const f of fields) {
			if (f.kind === "added") {
				this.alter("structure", t, [this.addedField(t, f.column)])
				continue
			}
			this.changeField(t, f.was, f.column, changeOf(kept.changes, f.column.name))
		}
	}

	/** What a field both tables hold drafts for its change from `b` to `c` (fieldChangesOf): a rewritten field dropped before
	 * anything is converted, in structure.drop, since PostgreSQL refuses to convert a column a generated column reads,
	 * and added again once the conversions ran (rewriteField); a converted one, its steps in place (changeInPlace), its
	 * conversion stating its compression (sql/ast.ts AlterTableAction alterColumnType); every other its compression
	 * stated where it moved (compressionStated), then a kept one nothing more, nor a redrawn one, whose values the
	 * backfill draws again in place (backfill), and a re-expressed one its steps in place. */
	changeField(t: ObjectName, b: ColumnDef, c: ColumnDef, change: FieldChange): void {
		if (change.kind === "rewritten") {
			this.rewriteField(t, c)
			return
		}
		if (change.kind !== "converted") {
			const stated = compressionStated(b, c)
			if (isNonEmpty(stated)) {
				this.alter("structure", t, stated)
			}
		}
		if (change.kind === "kept" || change.kind === "redrawn") {
			return
		}
		this.changeInPlace(t, b, c, change)
	}

	/** A field of `t` dropped and added again, its writing changed between its caller and a generation, or a generated
	 * field's type changed or a field it reads converted (rewrittenOver): its drop, in structure.drop, before anything is
	 * converted, the values its caller wrote going as the schema now declares, which its table's visit drafts with the
	 * table's other drops there (keptTable); then its addition in Structure, a generated field by its expression and one
	 * its caller writes by the reviewer's placeholder. Every object built over the column is dropped before it
	 * (dropReplaced) and built again as the target declares it (ColumnFate redefined). */
	rewriteField(t: ObjectName, c: ColumnDef): void {
		this.alter("structure", t, [this.addedField(t, c)])
	}

	/** The addition of a field to a table that may hold rows: a column its family draws or a place, under its
	 * placeholder default, which the backfill overwrites (drawnColumn); a column a containment carries from rows its
	 * previous containment named, with no NOT NULL until the backfill draws it (carryOf); a generated field by its
	 * expression, which computes every row; any other by the reviewer's value for every row, at its placeholder. */
	addedField(t: ObjectName, c: ColumnDef): AlterTableAction {
		const drawn = this.drawnColumn(t, c)
		if (drawn !== undefined) {
			return drawn
		}
		const carry = this.carryOf(t, c)
		if (carry !== undefined) {
			this.carried.push(carry)
			return { kind: "addColumnUnchecked", column: c }
		}
		const stamped = this.stampedColumn(t, c)
		if (stamped !== undefined) {
			return stamped
		}
		return c.generated.kind === "plain"
			? { kind: "addColumnPlaceholder", column: c }
			: { kind: "addColumn", column: c }
	}

	/**
	 * The ADD COLUMN of a stamped field this migration adds to `t`, a table that may hold rows (stampedFieldsOf), under the
	 * DEFAULT of the one value every stored row takes at once, which the backfill's DROP DEFAULT then gives up
	 * (backfill.ts dropDefaults), so the column is the database's alone from its first row: a clock's, the migration's
	 * instant, the transaction's reading of the database's clock in its unit; an unordered place's, 0, the place of a
	 * group's first row. One value on every stored row keeps them apart at the new primary key exactly when that key holds
	 * the old one beside the column: else the column is refused, a clock's InstantRefused and a place's PlaceRefused
	 * `addedOverRows`, naming both keys. A clock's scope's head is made again and filled from its rows where the migration
	 * would keep it (headJoined), so every later stamp is above them. None for any other column, or one of a table that
	 * holds no row.
	 */
	stampedColumn(t: ObjectName, c: ColumnDef): AlterTableAction | undefined {
		const head = this.stamped.get(nameKey(t))?.get(c.name)
		const kept = this.keptTables.get(tableIdent(t))
		if (head === undefined || kept === undefined || !this.mayHoldRows(t)) {
			return undefined
		}
		const key = mapNonEmpty(kept.create.primaryKey.columns, (k) => k.column)
		const held = mapNonEmpty(kept.old.primaryKey.columns, (k) => k.column)
		if (!held.every((column) => column !== c.name && key.includes(column))) {
			const at = relationLoc(this.input.installation, head.relation)
			const rule = { kind: "addedOverRows", key, held } as const
			throw new Refusal(
				head.kind === "clock"
					? CompileError.make({
							_tag: "InstantRefused",
							at,
							relation: head.relation,
							field: head.field.name,
							rule
						})
					: CompileError.make({
							_tag: "PlaceRefused",
							at,
							relation: head.relation,
							field: head.field.name,
							rule
						})
			)
		}
		const tableKey = nameKey(t)
		this.backfilled.set(tableKey, {
			table: t,
			added: [...(this.backfilled.get(tableKey)?.added ?? []), c.name]
		})
		return {
			kind: "addColumnDefault",
			column: c,
			default:
				head.kind === "clock"
					? {
							kind: "clock",
							of: { kind: "stamp" },
							instant: transactionInstant,
							unit: "micros",
							type: types.bigint
						}
					: placeStart(this.input.installation, head)
		}
	}

	/**
	 * The carry of `c`, a column this migration adds to `t`, a table that may hold rows (Carry): a foreign key of the
	 * target from `t` holds `c` paired with a column of a table `s` that may hold rows, and a foreign key of the previous
	 * installation from `t` into `s` holds every other pair of the target's and not `c`, over columns its tables keep
	 * standing through the backfill, none generated. Every stored row of `t` then names one row of `s` by the previous
	 * key, the one it was contained in, and takes that row's value, so the target's containment holds of it at the row it
	 * named before; none where no such pair of keys is, and `c` is the reviewer's.
	 */
	carryOf(t: ObjectName, c: ColumnDef): Carry | undefined {
		const kept = this.keptPlans.get(tableIdent(t))
		if (c.generated.kind !== "plain" || kept === undefined || !this.mayHoldRows(t)) {
			return undefined
		}
		const key = nameKey(t)
		const pairsOf = (fk: ForeignKey): ReadonlyArray<readonly [string, string]> =>
			fk.columns.map(
				(k, i) => [k.column, defined(fk.referencedColumns[i], "a paired column").column] as const
			)
		/**
		 * Whether `columns` of `table` stand through the backfill, each a field of its stored rows, none generated, holding
		 * the previous installation's values: none dropped before Structure's alteration, and none set aside, whose old
		 * column structure.settle drops before the backfill runs, its set-aside column holding the reviewer's values
		 * renamed into its name (SetAside), so a carry met there would meet the reviewer's values at the previous key's
		 * place and draw nothing: a key retyped by the reviewer's value under a reference whose column the target
		 * replaces left that column NULL and refused its NOT NULL (paths' intentPaths, a retyped key under a field
		 * renamed and retyped).
		 */
		const standing = (table: ObjectName, columns: ReadonlyArray<string>): boolean => {
			const plan = this.keptPlans.get(tableIdent(table))
			return (
				plan !== undefined &&
				columns.every(
					(name) =>
						plan.table.old.columns.some((o) => o.name === name && o.generated.kind === "plain") &&
						!plan.drops.first.some((d) => d.name === name) &&
						!plan.fields.some(
							(f) =>
								f.kind === "held" &&
								f.column.name === name &&
								plan.table.changes.get(name)?.kind === "converted" &&
								this.conversion(f.was, { ...f.column, generated: { kind: "plain" } }).kind ===
									"placeholderRetype"
						)
				)
			)
		}
		for (const o of this.next.values()) {
			const v = installed(o)
			if (v.kind !== "foreignKey" || nameKey(v.table) !== key) {
				continue
			}
			const target = pairsOf(v.constraint)
			const at = target.find(([from]) => from === c.name)
			const source = v.constraint.references
			if (at === undefined || !this.mayHoldRows(source)) {
				continue
			}
			const others = target.filter(([from]) => from !== c.name)
			for (const p of this.prev.values()) {
				const w = installed(p)
				if (
					w.kind !== "foreignKey" ||
					nameKey(w.table) !== key ||
					nameKey(w.constraint.references) !== nameKey(source)
				) {
					continue
				}
				const before = pairsOf(w.constraint)
				const met =
					!before.some(([from]) => from === c.name) &&
					others.every(([from, to]) => before.some(([f, r]) => f === from && r === to)) &&
					standing(
						t,
						before.map(([from]) => from)
					) &&
					standing(
						source,
						before.map(([, to]) => to)
					)
				const [first, ...rest] = before
				if (!met || first === undefined) {
					continue
				}
				const keyed: NonEmptyReadonlyArray<readonly [string, string]> = [first, ...rest]
				return {
					table: t,
					column: c.name,
					base: baseOf(c.type, this.nextDomains),
					source,
					value: at[1],
					targetKey: mapNonEmpty(keyed, ([from]) => from),
					sourceKey: mapNonEmpty(keyed, ([, to]) => to)
				}
			}
		}
		return undefined
	}

	/** The ADD COLUMN of a column of `t` its family draws, when `t` may hold rows: under the placeholder default the value
	 * an empty family holds, recorded for the backfill (backfill.ts), which draws it over the stored rows and then drops
	 * the default. A column no family draws, or one added to a table that holds no row, takes none. */
	drawnColumn(t: ObjectName, c: ColumnDef): AlterTableAction | undefined {
		const key = nameKey(t)
		const drawn = this.drawn.get(key)?.get(c.name)
		if (drawn === undefined || c.generated.kind !== "plain" || !this.mayHoldRows(t)) {
			return undefined
		}
		this.backfilled.set(key, {
			table: t,
			added: [...(this.backfilled.get(key)?.added ?? []), c.name]
		})
		return { kind: "addColumnDefault", column: c, default: drawn.placeholder }
	}

	/** The backfill of the families new to stored rows and of the columns drawn again (backfill.ts), once every column it
	 * draws is added: its UPDATEs, then each added column's DROP DEFAULT, before any constraint that reads them
	 * (structure.constraints). It draws, on each table both install, every column of it a family draws that this
	 * migration revalues in place (ColumnFate revalued) beside those it adds. The tables its UPDATEs write. */
	backfill(): {
		readonly tables: ReadonlyArray<ObjectName>
		readonly columns: ReadonlyArray<StoredColumnKey>
	} {
		const drawn = new Map<NameKey, BackfilledTable>(
			[...this.backfilled].map(
				([key, { table, added }]) => [key, { table, added, redrawn: [] }] as const
			)
		)
		for (const k of this.keptTables.values()) {
			const table = k.create.table
			const key = nameKey(table)
			const of = this.drawn.get(key)
			const redrawn = [...k.fates].flatMap(([column, fate]) =>
				fate.kind === "revalued" && of?.has(column) === true ? [column] : []
			)
			if (redrawn.length > 0) {
				drawn.set(key, { table, added: drawn.get(key)?.added ?? [], redrawn })
			}
		}
		const { checks, updates, dropDefaults, notNulls } = backfillOf({
			installation: this.input.installation,
			previous: this.input.previous.theory,
			mayHoldRows: (t) => this.mayHoldRows(t),
			drawn,
			carried: this.carried
		})
		for (const c of checks) {
			this.push("structure.backfill", { kind: "violation", law: c.law, query: c.query })
		}
		this.sql("structure.backfill", [...updates, ...dropDefaults, ...notNulls])
		const tables = updates.flatMap((u) => (u.kind === "update" ? [u.table] : []))
		const updated = new Set(tables.map(nameKey))
		return {
			tables,
			columns: [
				...[...drawn].flatMap(([key, d]) =>
					updated.has(key) ? [...d.added, ...d.redrawn].map((c) => storedColumnKey(key, c)) : []
				),
				...this.carried.flatMap((c) =>
					updated.has(nameKey(c.table)) ? [storedColumnKey(nameKey(c.table), c.column)] : []
				)
			]
		}
	}

	/**
	 * The stored columns the data steps grizzle drafts write (`recheck`): each table's fill its set-aside fields' (Action
	 * fill), each column a placeholder's ADD COLUMN gives the reviewer's value (sql/ast.ts addColumnPlaceholder), and the
	 * backfill's the columns it draws and carries (`backfilled`). A step a reviewer writes, an UPDATE a placeholder invites
	 * or one declared (DiffInput `written`), writes what no reading of the draft decides: the reviewer re-check holds it
	 * (`recheck`), which `grizzle migrate` runs where the reviewer's statement stands.
	 */
	stepWrites(backfilled: ReadonlyArray<StoredColumnKey>): ReadonlySet<StoredColumnKey> {
		return new Set([
			...backfilled,
			...[...this.fills.values()].flatMap((f) =>
				[f.first, ...f.rest].map((x) => storedColumnKey(nameKey(f.table), x.column.name))
			),
			...[...this.alterations.structure.values()].flatMap((a) =>
				[a.first, ...a.rest].flatMap((x) =>
					x.kind === "addColumnPlaceholder"
						? [storedColumnKey(nameKey(a.table), x.column.name)]
						: []
				)
			)
		])
	}

	/** The tables Structure's data steps write rows of: each a reviewer's UPDATE a placeholder column invites, each a
	 * reviewer's step is declared to write (DiffInput `written`), a fill or the backfill's (`backfilled`) writes, each
	 * once, none where Structure holds no data step. Each runs after SET
	 * CONSTRAINTS ALL IMMEDIATE (checkedAtOnce, structure.immediate), before which Structure runs no UPDATE: its drops
	 * and its tables' alterations, which write no row. */
	dataSteps(backfilled: ReadonlyArray<ObjectName>): ReadonlyArray<ObjectName> {
		const tables = new Map<NameKey, ObjectName>()
		for (const t of [
			...backfilled,
			...this.input.written.map((w) => w.table),
			...[...this.fills.values()].map((f) => f.table),
			...[...this.alterations.structure.values()].flatMap((a) =>
				[a.first, ...a.rest].some((x) => x.kind === "addColumnPlaceholder") ? [a.table] : []
			)
		]) {
			tables.set(nameKey(t), t)
		}
		return [...tables.values()]
	}

	/**
	 * The re-check Structure's data steps owe the judge (physical/ddl/recheck.ts), where it holds one, after every data
	 * step and before the guards stand again (`unguard`): its refills among structure.stored's fills (`stored`,
	 * storedOrder), one write of each stored table, so each kept stored table over a closed relation is refilled once,
	 * by the drafted steps or the reviewer re-check, and one the migration creates only filled, each after every fill
	 * and refill of a table it reads and before every fill that reads one it refills, a new stored table's upkeep
	 * standing only from Validate; its laws' checks in structure.recheck, after every stored table is filled and every
	 * head and founding table made, by their identities (`ruleChecks` checks none of them again).
	 * The bracket lets a data step delete or rewrite a closed relation's rows, which the judge compiles as no served
	 * write does, so the re-check runs exactly where a step can break a law the judge so reads:
	 *
	 * - the steps grizzle drafts, whose writes are columns it knows (`stepWrites`): each rule whose check reads one of
	 *   them (RuleCheck `reads`), and each stored table whose definition reads one (Refill `reads`) that this migration
	 *   does not create or create again, whose refill reads the rows the steps and the fills and refills it waits for
	 *   leave; none where they meet no law's reads;
	 * - a step a reviewer writes at the data steps' place (`structure.immediate`), whose writes no reading of the draft
	 *   decides: the reviewer re-check after them (Action `reviewerRecheck`), its parts (RecheckPart) each kept stored
	 *   table over a closed relation the drafted steps do not refill made its definition's rows by one MERGE, a step
	 *   among structure.stored's, and each rule over a closed relation checked over every row, in structure.recheck: the
	 *   re-check a custom migration's file runs after its statements (adapter/migrate/apply.ts guardBracket) but the
	 *   stored tables the migration creates, whose fills read the rows the steps leave, which `grizzle migrate` runs
	 *   exactly where a reviewer's statement stands in the file (render/folder.ts RecordedStanding `advised`) and skips
	 *   where the file is as drafted.
	 *
	 * Each check raises under its law, so a step that breaks one is refused in Structure's own transaction, before it
	 * commits. The runner sends a checkpoint, SET CONSTRAINTS ALL IMMEDIATE, after each statement from the data steps'
	 * place on (render/folder.ts RecordedStanding `checkpointed`, adapter/migrate/apply.ts fileSteps), so the judge has
	 * kept every other stored table after each statement, and keeps each refilled one's standing readers after its
	 * MERGE. Nothing where the target holds no rule and no stored relation over a closed relation.
	 */
	recheck(
		checks: ReadonlyArray<RuleCheck>,
		writes: ReadonlySet<StoredColumnKey>
	): ReadonlyArray<LawId> {
		const r = this.input.installation.recheck
		if (r === "none") {
			return []
		}
		const meets = (reads: Iterable<StoredColumnKey>): boolean =>
			[...reads].some((c) => writes.has(c))
		const reads = new Map(checks.map((c) => [c.law, c.reads] as const))
		const laws = r.checks.filter((c) => meets(reads.get(c.law) ?? []))
		for (const f of r.refills) {
			const table = nameKey(f.statement.table)
			if (!this.stored.has(table)) {
				this.stored.set(table, {
					draft: meets(f.reads)
						? actionOf(f.statement)
						: { kind: "reviewerRecheck", part: { kind: "refill", refill: f } },
					table: f.statement.table
				})
			}
		}
		if (isNonEmpty(r.checks)) {
			this.push("structure.recheck", {
				kind: "reviewerRecheck",
				part: { kind: "checks", checks: r.checks }
			})
		}
		for (const c of laws) {
			this.push("structure.recheck", { kind: "violation", law: c.law, query: c.query })
		}
		return laws.map((c) => c.law)
	}

	/**
	 * The bracket of Structure's data steps (physical/ddl/immutable.ts guardBracket), where it holds one: its scope every
	 * table the previous installation guards the rows of that the target keeps, its row guards lifted (GuardLift `dataStep`),
	 * never a TRUNCATE guard, so a data step removes rows by DELETE, at the end of Structure, before SET
	 * CONSTRAINTS ALL IMMEDIATE and the first data step, and created again in structure.constraints, after the last, in
	 * Structure's one transaction, so what Validate drafts of the guard reads the trigger standing, as it would with no
	 * bracket. Every such table, never only those the draft's own steps write: a reviewer's data step written at that
	 * place (README, Migrations) writes what it writes, a guarded table's rows a removed code holds among them, which the
	 * guard would refuse as a change of a fixed field; no other transaction sees a table without its guard, nor any
	 * committed state holds one so. A table the previous installation does not guard takes its guard in Validate, after
	 * every data step.
	 *
	 * Beside it, the capture swap (physical/ddl/immutable.ts captureSwap) of every holder of a stored relation's unit the
	 * previous installation captures that the target keeps, in the same two places: its trigger dropped, which holds the
	 * table ACCESS EXCLUSIVE until Structure commits, and created over its twin, which logs no lock id, so the judge's
	 * borrow takes no lock per unit key the steps write, and created again over its own function after the last step.
	 * Every holder, never only those the steps write: a reviewer's step writes what it writes, and a stored relation's
	 * upkeep reads its unit's every holder, a sibling the steps do not write among them, which no other transaction may
	 * write while the judge borrows nothing of the unit. A table the previous installation does not capture holds no
	 * capture in Structure, and takes it in Validate.
	 */
	unguard(): void {
		const kept = new Set(
			[...this.next.values()].flatMap((o) => {
				const v = installed(o)
				return v.kind === "table" ? [nameKey(v.create.table)] : []
			})
		)
		const guarded = new Map(
			[...this.prev.values()].flatMap((o) => {
				const v = installed(o)
				return v.kind === "immutableTrigger" &&
					v.create.on === "rows" &&
					kept.has(nameKey(v.create.table))
					? [[nameKey(v.create.table), v.create.table] as const]
					: []
			})
		)
		const tables = [...guarded.values()]
		if (isNonEmpty(tables)) {
			const bracket = guardBracket({ kind: "tables", tables }, "dataStep")
			this.sql("structure", [bracket.unguard])
			this.sql("structure.constraints", [bracket.reguard])
		}
		/** The holders of a stored relation's unit the previous installation captures that the target keeps, each
		 * whose capture names a twin (sql/ast.ts TriggerTwin): every holder, whichever the steps write. */
		const holders = new Map(
			[...this.prev.values()].flatMap((o) => {
				const v = installed(o)
				return v.kind === "lawTrigger" &&
					v.create.kind === "createTransitionTrigger" &&
					v.create.twin.kind === "twin" &&
					kept.has(nameKey(v.create.table))
					? [[nameKey(v.create.table), v.create.table] as const]
					: []
			})
		)
		const held = [...holders.values()]
		if (isNonEmpty(held)) {
			const swap = captureSwap({ kind: "tables", tables: held })
			this.sql("structure", [swap])
			this.sql("structure.constraints", [swap])
		}
	}

	/** The steps of a field's change in place from `b` to `c` (inPlace), its conversion by its cast or its placeholder
	 * (conversion). */
	changeInPlace(t: ObjectName, b: ColumnDef, c: ColumnDef, change: FieldChange): void {
		const planned = inPlace(
			t,
			b,
			c,
			change,
			(column) => this.conversion(b, column),
			(column) => this.addedField(t, column)
		)
		if (planned.kind === "setAside") {
			this.setAside(t, {
				column: c,
				aside: this.temporary(identity.aside(`${t.name}.${c.name}`)),
				reason: planned.reason
			})
			return
		}
		for (const step of planned.steps) {
			this.push("structure", step)
		}
	}

	/** Whether a column's type changes from `was`, read through the previous installation's domains, to `column`, read
	 * through the target's: as spelled, or by the roster its values are handles of (rosterOf), so a set whose domain
	 * keeps its name over a roster that does not continue its own, under a name a rename takes, is converted. */
	retyped(was: ColumnDef, column: ColumnDef): boolean {
		return (
			typeChanged(was, column) ||
			!sameRoster(rosterOf(was.type, this.prevDomains), rosterOf(column.type, this.nextDomains))
		)
	}

	/** Whether the previous column `was` and the target's `column` hold the same values (representationOf), each type
	 * read through its own installation's domains: a cast from one to the other keeps every value. */
	keepsValues(was: ColumnDef, column: ColumnDef): boolean {
		return (
			representationOf(was.type, was.collation, this.prevDomains) ===
			representationOf(column.type, column.collation, this.nextDomains)
		)
	}

	/** The bit length a set grows to, when the column `was` before and `column` after are sets over one roster, the
	 * previous one's roster continuing as the target's (setOf), bit(n) before and bit(n′) after, n′ > n: its codes carry
	 * on and only append, so a set's bit for code c stays at position c, and the roster's new codes are absent from every
	 * stored set. Undefined for any other conversion. */
	grownSet(was: ColumnDef, column: ColumnDef): number | undefined {
		const before = setOf(was.type, this.prevDomains)
		const after = setOf(column.type, this.nextDomains)
		return before !== undefined &&
			after !== undefined &&
			continuesAs(before.roster, after.roster) &&
			after.length > before.length
			? after.length
			: undefined
	}

	/** The conversion in place of the column `column` of `t`, of the previous column `was`, to `column`'s type: by its
	 * cast when the two hold the same values (keepsValues), so only the laws of their domains change and the new ones
	 * judge the stored values as the cast runs; a set over a roster that grew, by its cast to the wider bit(n′), which
	 * pads every stored set with zeros on the right, the new codes absent, before the new domain judges it (grownSet);
	 * otherwise by the expression the reviewer writes at its placeholder, a closed id or a set moved to a roster its own
	 * does not continue as among them, whose codes would otherwise be read as another roster's handles. */
	conversion(was: ColumnDef, column: ColumnDef): ColumnConversion {
		const grown = this.grownSet(was, column)
		if (grown !== undefined) {
			return {
				kind: "alterColumnType",
				column: column.name,
				type: column.type,
				collation: column.collation,
				compression: column.compression,
				using: { kind: "expr", expr: cast(tableCol(column.name), types.bit(grown)) }
			}
		}
		if (!this.keepsValues(was, column)) {
			return {
				kind: "placeholderRetype",
				reason:
					rosterOf(was.type, this.prevDomains) === "rosterless" &&
					rosterOf(column.type, this.nextDomains) === "rosterless"
						? "values"
						: "roster"
			}
		}
		return {
			kind: "alterColumnType",
			column: column.name,
			type: column.type,
			collation: column.collation,
			compression: column.compression,
			using: { kind: "expr", expr: cast(tableCol(column.name), column.type) }
		}
	}

	/** A column a law adds: added with its table's other objects, kept while its definition is the previous one's,
	 * re-expressed or its compression stated in place where nothing else of it changes (lawColumnInPlace), in its table's one ALTER
	 * TABLE of Structure, and dropped and added again when anything else of it changes. */
	lawColumn(v: Installed & { readonly kind: "lawColumn" }, before: Prior): void {
		const { object: o, table: t, column } = v
		if (before !== "anew") {
			if (sameRecord(before, o)) {
				return
			}
			const inPlace = lawColumnInPlace(before, o, v.definition)
			if (inPlace !== undefined) {
				this.alter("structure", t, inPlace)
				return
			}
			this.sql("structure", [alterationStatement(t, [{ kind: "dropColumn", column }])])
		}
		const drawn = this.drawnColumn(t, v.definition)
		if (drawn === undefined) {
			this.sql("structure", o.ddl)
		} else {
			this.alter("structure", t, [drawn])
		}
	}

	/** A primary key, candidate key or CHECK of a table, by what it is to this migration (Arrival).
	 *
	 * A key over a column converted in place, which dropReplaced dropped before the conversion, is added again in the
	 * same Structure transaction after it, under the conversion's lock, so the key holds at every commit: built
	 * concurrently, it would hold no row written between Structure and Validate, a law that held before and after
	 * broken in between. A CHECK added NOT VALID holds every new row already. Both go in structure.constraints, after
	 * the backfill has drawn every value they read (backfill.ts).
	 *
	 * A table holds one primary key: one the target names and defines anew on a table it keeps (an aliased relation's
	 * moved key) follows the removed one (Fate swapped), which it replaces in the same ALTER TABLE, the old dropped before
	 * the new is added.
	 *
	 * A key's index is built under the key's own name wherever no index of the previous installation holds that name,
	 * a new key's and a renamed key's alike, and under a temporary (swapName) only where the key it replaces holds it:
	 * so a data step of Structure that reads through the target's key finds that key's build by its name and the
	 * drafter moves it before the step (render/advise.ts indexesBeforeReaders), where a build under a temporary left the
	 * key's name standing only from Publish's attach, after every data step that reads through it. */
	ownConstraint(
		v: Installed & { readonly kind: "primaryKey" | "unique" | "check" },
		arrival: Arrival
	): void {
		const { object: o, table: t } = v
		const c = keyOrCheckDefinition(v, this.next)
		if (!this.mayHoldRows(t)) {
			if (v.placement.kind === "own") {
				this.sql(this.storedNext(t) ? "structure.views" : "structure", o.ddl)
			}
			return
		}
		if (arrival.kind === "replaced" && arrival.how === "converted" && c.kind !== "check") {
			this.constrainedKeys.add(keyAfter(t, constraintColumns(c)))
			this.sql("structure.constraints", [
				alterationStatement(t, [{ kind: "addConstraint", constraint: c, notValid: false }])
			])
			return
		}
		const follows = arrival.kind === "follows" ? arrival : undefined
		const was = follows?.before
		const old = was === undefined ? undefined : this.redefinedConstraint(was, c)
		if (was !== undefined && old === undefined) {
			return
		}
		const replace = old !== undefined
		const replacingOld = (add: AlterTableAction): NonEmptyReadonlyArray<AlterTableAction> =>
			old === undefined ? [add] : [{ kind: "dropConstraint", name: old.name }, add]
		if (c.kind === "check") {
			this.sql("structure.constraints", [
				alterationStatement(
					t,
					replacing(replace, c.name, {
						kind: "addConstraint",
						constraint: c,
						notValid: true
					})
				)
			])
			this.sql("validate", [
				alterationStatement(t, [
					{ kind: "validateConstraint", name: c.name, validation: constraintValidation(c) }
				])
			])
			return
		}
		const key = btreeKeyOf(c)
		if (key === undefined) {
			if (follows !== undefined) {
				this.unbind(follows)
			}
			this.sql("publish.attach", [
				alterationStatement(
					t,
					replacingOld({
						kind: "addConstraint",
						constraint: c,
						notValid: false
					})
				)
			])
			return
		}
		const index = old?.name === c.name ? this.swapName(t, c.name) : c.name
		this.buildConcurrently({
			kind: "createIndex",
			name: index,
			table: t,
			unique: true,
			method: "btree",
			keys: mapNonEmpty(key.columns, (k) => columnKey(k.column)),
			concurrently: false,
			include: [],
			where: []
		})
		if (follows !== undefined) {
			this.unbind(follows)
		}
		this.sql("publish.attach", [
			alterationStatement(
				t,
				replacingOld({
					kind: "addConstraintUsingIndex",
					name: c.name,
					constraint: c.kind === "primaryKey" ? "PRIMARY KEY" : "UNIQUE",
					index
				})
			)
		])
	}

	/** The foreign keys that reference the key a target's key swaps in for, the previous one it follows, dropped just
	 * before the key is swapped in the same Publish file, since PostgreSQL refuses to drop a key a foreign key depends
	 * on (2BP01): each removed one its arrival lists (`unbinding`, Fate unbound), since a removed law cannot be enforced
	 * natively once its key is gone, so it is dropped here rather than in publish.drop; and each one the target keeps
	 * unchanged (rebind). A foreign key the target changes is foreignKey()'s. */
	unbind(follows: Extract<Arrival, { readonly kind: "follows" }>): void {
		for (const v of follows.unbinding) {
			this.sql("publish.attach", [
				alterationStatement(v.table, [{ kind: "dropConstraint", name: v.name }])
			])
		}
		this.rebind(follows.before.ident)
	}

	/** The keys of tables both snapshots install whose index this migration drops in Publish while the table holds
	 * rows, by identity: each removed key, and each the target replaces under its name (ownConstraint), that stands over
	 * the columns of a key the target declares there (keyImage), such as a candidate key that becomes the primary key, or
	 * a primary key moved to other fields while a candidate key takes its old ones. A key a conversion takes away (Taken
	 * replaced) is dropped before the conversion, and is none of them. */
	replacedKeysOf(): ReadonlyMap<string, ReplacedKey> {
		const out = new Map<string, ReplacedKey>()
		for (const { object: o, fate } of this.previous) {
			if (fate.kind === "replaced") {
				continue
			}
			const v = installed(o)
			const kept =
				v.kind === "primaryKey" || v.kind === "unique"
					? this.keptTables.get(tableIdent(v.table))
					: undefined
			if ((v.kind !== "primaryKey" && v.kind !== "unique") || kept === undefined) {
				continue
			}
			const t = v.table
			const c = keyOrCheckDefinition(v, this.prev)
			const now = this.next.get(o.ident)
			const target = now === undefined ? undefined : this.constraintOf(now, this.next)
			if (target !== undefined && this.redefinedConstraint(o, target) === undefined) {
				continue
			}
			const targetKeys = new Set(
				[...partsAt(this.nextParts, t).constraint.values()].flatMap((k) =>
					k.constraint.kind === "primaryKey" || k.constraint.kind === "unique"
						? [keyAfter(t, constraintColumns(k.constraint))]
						: []
				)
			)
			const image = this.keyImage(kept, c)
			const beside = new Set(image !== undefined && targetKeys.has(image) ? [image] : [])
			if (beside.size > 0) {
				out.set(o.ident, { before: keyBefore(t, constraintColumns(c)), beside })
			}
		}
		return out
	}

	/** The key over the columns of the previous key `key` of the kept table `kept`, in the target's names: the same
	 * columns, each a field or law column the target holds there (a declared rename renamed every one before the diff);
	 * none when the target holds one of them no longer. */
	keyImage(kept: KeptTable, key: TableConstraint): KeyAfter | undefined {
		const t = kept.create.table
		const tags = partsAt(this.nextParts, t).column
		const columns = constraintColumns(key)
		return columns.every((c) => kept.create.columns.some((x) => x.name === c) || tags.has(c))
			? keyAfter(t, columns)
			: undefined
	}

	/** Whether a key the target declares, over the columns `key` names, may stand beside a key it replaces (replaced). */
	replaces(key: KeyAfter): boolean {
		return [...this.replaced.values()].some((r) => r.beside.has(key))
	}

	/** Whether a foreign key of the previous snapshot references a key the target's replaces (replaced). */
	referencesReplaced(fk: ForeignKey): boolean {
		const key = referencedBefore(fk)
		return [...this.replaced.values()].some((r) => r.before === key)
	}

	/** A removed key of a table both snapshots install that a key the target declares on it may replace (replaced). A
	 * foreign key referencing those columns depends on whichever unique index PostgreSQL found first when it was
	 * created, the old key's included, and then refuses the old key's drop (2BP01). The two keys enforce one uniqueness,
	 * so the old one is dropped in Publish, after the target's is attached and before the foreign keys over those
	 * columns are added (foreignKey): each removed foreign key that references it is dropped before it (remove), and each
	 * one the target keeps unchanged as well (rebind). */
	replacedKey(o: RecordedObject, name: string, t: ObjectName): boolean {
		if (!this.replaced.has(o.ident)) {
			return false
		}
		this.rebind(o.ident)
		this.sql("publish.attach", [alterationStatement(t, [{ kind: "dropConstraint", name }])])
		return true
	}

	/** The foreign keys the target keeps unchanged over a key it declares beside the key `ident`, which this migration
	 * drops in Publish (replaced): each may depend on the dropped key's index, which PostgreSQL then refuses to drop
	 * (2BP01), so it is dropped before it and added again after the target's keys are attached, NOT VALID and validated,
	 * so every reference depends on the target's key.
	 *
	 * A foreign key foreignKey() drafts again already follows the target's key. */
	rebind(ident: string): void {
		const replaced = this.replaced.get(ident)
		if (replaced === undefined) {
			return
		}
		for (const x of this.input.target.manifest.objects) {
			const before = this.beforeOf(x)
			const v = installed(x)
			if (
				v.kind !== "foreignKey" ||
				before === undefined ||
				!replaced.beside.has(referencedAfter(v.constraint))
			) {
				continue
			}
			const { table: source, constraint: fk } = v
			if (this.redefinedConstraint(before, fk) !== undefined) {
				continue
			}
			this.sql("publish.attach", [
				alterationStatement(source, [{ kind: "dropConstraint", name: fk.name }])
			])
			this.sql("publish.references", [
				alterationStatement(source, [{ kind: "addConstraint", constraint: fk, notValid: true }])
			])
			this.sql("revalidate", [
				alterationStatement(source, [
					{ kind: "validateConstraint", name: fk.name, validation: constraintValidation(fk) }
				])
			])
		}
	}

	buildConcurrently(index: CreateIndex): void {
		const name = objectName(index.table.schema, index.name)
		this.sql("indexes.concurrent", [
			{ kind: "dropIndex", name, concurrently: true, ifExists: true },
			{ ...index, concurrently: true }
		])
	}

	/** A table that holds no row takes it validated at once, as `addTables` installs it, and so does one held apart from
	 * a declared data step (Replacement `written`), validated over every row in Structure's own transaction, after the
	 * steps, which its drop held both tables for. In structure.constraints it joins its table's one alteration there,
	 * but onto a key that slot adds again (constrainedKeys), whose table's alteration its own may stand before: then it
	 * is its own statement, after the key's, where it is drafted. */
	foreignKey(
		v: Installed & { readonly kind: "foreignKey" },
		before: Prior,
		arrival: Arrival
	): void {
		const { table: t, constraint: c } = v
		if (before !== "anew") {
			const old = this.redefinedConstraint(before, c)
			if (old === undefined) {
				return
			}
			if (this.deferralAlone(old, c)) {
				this.sql("publish.attach", [
					alterationStatement(t, [
						{ kind: "alterConstraintDeferral", name: c.name, deferrable: c.deferrable }
					])
				])
				return
			}
			this.sql("structure", [alterationStatement(t, [{ kind: "dropConstraint", name: c.name }])])
		}
		const add = (notValid: boolean): SqlStatement =>
			alterationStatement(t, [{ kind: "addConstraint", constraint: c, notValid }])
		const constrained = (s: SqlStatement): void => {
			if (this.constrainedKeys.has(referencedAfter(c))) {
				this.apart("structure.constraints", s)
			} else {
				this.sql("structure.constraints", [s])
			}
		}
		const afterKey = this.attached.has(referencedAfter(c)) || this.replaces(referencedAfter(c))
		if (
			(!this.mayHoldRows(t) || (arrival.kind === "replaced" && arrival.how === "written")) &&
			!afterKey
		) {
			constrained(add(false))
			return
		}
		if (afterKey) {
			this.sql("publish.references", [add(true)])
			this.sql("revalidate", [
				alterationStatement(t, [
					{ kind: "validateConstraint", name: c.name, validation: constraintValidation(c) }
				])
			])
			return
		}
		constrained(add(true))
		this.sql("validate", [
			alterationStatement(t, [
				{ kind: "validateConstraint", name: c.name, validation: constraintValidation(c) }
			])
		])
	}

	/**
	 * Whether a foreign key the target keeps changes its deferral alone, over a key no part of this migration attaches or
	 * replaces: ALTER CONSTRAINT then changes it in place, in Publish (publish.attach), a catalog update that reads no row
	 * and keeps every reference it holds, where a drop, a NOT VALID addition and a VALIDATE would read every row again.
	 * A key attached or replaced here takes the foreign key with it (foreignKey, rebind).
	 */
	deferralAlone(old: TableConstraint, c: ForeignKey): boolean {
		return (
			old.kind === "foreignKey" &&
			old.deferrable !== c.deferrable &&
			canonicalEquals({ ...old, deferrable: c.deferrable }, c) &&
			!this.attached.has(referencedAfter(c)) &&
			!this.replaces(referencedAfter(c)) &&
			!this.referencesReplaced(old)
		)
	}

	/** A stored table, created WITH NO DATA when it follows no previous view (Arrival): new, or dropped at the start
	 * of Structure (viewDropsOf). One that stands means what the target's definition means, since one whose meaning
	 * changed is dropped. It is created in structure.views, after every table's fill, so it reads each set-aside field
	 * under its name, as the fill leaves it, never the column the fill drops, and filled in structure.stored, after
	 * the backfill writes the last row it reads and after every fill and refill of a table it reads (`stored`,
	 * storedOrder), so the migration that creates a view leaves it its definition's rows. */
	view(v: Installed & { readonly kind: "storedTable" }, before: Prior): void {
		if (before !== "anew") {
			this.compressed(before, v.object, "structure.views")
			return
		}
		const create = compiledStored(v)
		this.tablesCreated.set(nameKey(create.name), "structure.views")
		this.sql("structure.views", v.object.ddl)
		this.stored.set(nameKey(create.name), {
			draft: actionOf(fillStatement(create)),
			table: create.name
		})
	}

	/**
	 * An index of the target: none where the previous one stands as it is; else built, on a relation that may hold rows
	 * concurrently in its own file (`buildConcurrently`), on one that holds none in its phase's slot. Where a previous
	 * index of its name stands (Arrival `follows`), on its table or on the stored table the target rebuilds it on, which
	 * stands until publish drops it, the index is built under a temporary name (`swapName`), never a name a live object
	 * holds, and swapped in at publish.attach: the previous one dropped, the new one renamed to its name. So no drafted
	 * CREATE INDEX names an index that stands where it runs: a rebuilt LiveFacet's indexes, drafted under the names its
	 * standing table's indexes hold, failed the migration with 42P07 (qti-pie REBUILD-NAMES).
	 */
	index(v: Installed & { readonly kind: "index" | "uniqueIndex" }, before: Prior): void {
		const { object: o, create } = v
		const t = create.table
		if (before !== "anew" && sameRecord(before, o)) {
			return
		}
		const name = before === "anew" ? create.name : this.swapName(t, create.name)
		if (this.mayHoldRows(t)) {
			this.buildConcurrently({ ...create, name })
		} else {
			this.sql(
				o.phase === "structure"
					? this.storedNext(t)
						? "structure.views"
						: "structure"
					: "indexes",
				o.ddl.map((s) => (s.kind === "createIndex" && s.name === create.name ? { ...s, name } : s))
			)
		}
		if (before === "anew") {
			return
		}
		const prior = installed(before)
		if (prior.kind !== "index" && prior.kind !== "uniqueIndex") {
			defect(`the previous object ${before.ident}, an index as the target's of its name is`)
		}
		this.sql("publish.attach", [
			{
				kind: "dropIndex",
				name: objectName(prior.create.table.schema, create.name),
				concurrently: false,
				ifExists: false
			},
			{ kind: "rename", object: "INDEX", name: objectName(t.schema, name), to: create.name }
		])
	}

	/** An object the target no longer has and no step takes away first (Fate removed), dropped in place by a statement
	 * of its own, whatever else the migration drops: in publish.removed (draftRemovals) at its kind's rank, once nothing
	 * of the target reads it, so it goes before what it depends on (dropOrder), a rule trigger before its function and
	 * its table; a constraint in publish.drop, before.
	 *
	 * Extensions outlive the schema, which another schema may share them with;
	 * grants are replaced per role in grants().
	 *
	 * Dropped at the start of Structure (dropWorlds).
	 *
	 * Both roles still stand when grants are replaced; a role dropped at the end takes it along anyway.
	 *
	 * A role, a decoder login or the function owner goes after the end of every session that holds a temporary object of
	 * it (sql/ast.ts EndHolders): any a session under it made in its temporary schema, which stands until its session
	 * ends, and which PostgreSQL's DROP ROLE refuses (2BP01). grizzle makes none: no statement it installs or serves is
	 * DDL (sql/ast.ts Dml, PlStatement).
	 *
	 * A validation installs nothing, so nothing is dropped.
	 *
	 * A stored relation's drop loses its rows, which the migration declares (`--drop`).
	 *
	 * A removed reference is dropped with every other removed reference, so no drop of a key it references waits on it:
	 * in Publish, before the key, when the key it references is a removed one the target's replaces (replacedKey);
	 * otherwise in publish.drop, which drafts every foreign key before the keys, in the reverse install order. */
	remove(o: RecordedObject, order: number): void {
		const v = installed(o)
		const drop = (kind: Dropped, d: Action): void => {
			this.removal(dropOrder[kind], order, d)
		}
		/** A role's drop: a login's grants on the database revoked (sql/ast.ts RevokeLoginGrants), the end of every session
		 * that holds a temporary object of it, then its DROP ROLE, which PostgreSQL refuses (2BP01) while either stands
		 * (sql/ast.ts EndHolders). */
		const dropRole = (kind: Dropped, name: string, attributes: RoleAttributes): void => {
			if (attributes.kind === "login") {
				drop(kind, actionOf({ kind: "revokeLoginGrants", role: name }))
			}
			drop(kind, actionOf({ kind: "endHolders", roles: [name] }))
			drop(kind, actionOf({ kind: "drop", object: "ROLE", name, ifExists: false }))
		}
		switch (v.kind) {
			case "schema":
				if (
					o.ident === namedIdent("schema", this.schema) ||
					o.ident === namedIdent("schema", this.internals)
				) {
					refuseUnsupported({
						loc: SourceLoc(`object ${o.ident}`, []),
						migration: { kind: "removing", object: "schema" }
					})
				}
				drop(
					v.kind,
					actionOf({ kind: "drop", object: "SCHEMA", name: schemaOf(o), ifExists: false })
				)
				return
			case "ledger":
				refuseUnsupported({
					loc: SourceLoc(`object ${o.ident}`, []),
					migration: { kind: "removing", object: "ledger" }
				})
			case "ruleJudge":
				refuseUnsupported({
					loc: SourceLoc(`object ${o.ident}`, []),
					migration: { kind: "removing", object: "judge" }
				})
			case "extension":
			case "privileges":
				return
			case "view":
			case "worldFunction":
			case "policy":
				return
			case "viewSchema":
				drop(
					v.kind,
					actionOf({ kind: "drop", object: "SCHEMA", name: v.create.name, ifExists: false })
				)
				return
			case "rowSecurity":
				drop(v.kind, actionOf(alterationStatement(v.table, [{ kind: "disableRowSecurity" }])))
				return
			case "membership":
				this.sql("publish.grants", [revokeRoleOf(v.grant)])
				return
			case "validation":
				return
			case "domain":
			case "storedTable":
				drop(v.kind, actionOf(dropObject(v)))
				return
			case "constant":
				drop(
					v.kind,
					actionOf({ kind: "dropFunction", name: constantName(v.create), ifExists: false })
				)
				return
			case "table":
				drop(v.kind, actionOf(dropObject(v)))
				return
			case "head":
			case "sessions":
				drop(
					v.kind,
					actionOf({ kind: "drop", object: "TABLE", name: v.create.table, ifExists: false })
				)
				return
			case "headStamp":
				drop(
					v.kind,
					actionOf({ kind: "dropFunction", name: functionNameOf(v.stamp), ifExists: false })
				)
				return
			case "founding":
			case "judgeMarker":
				drop(
					v.kind,
					actionOf({ kind: "drop", object: "TABLE", name: v.create.table, ifExists: false })
				)
				return
			case "refusalFunction":
			case "borrowFunction":
			case "clockNow":
			case "lockProtocol":
			case "clockMoved":
			case "snapshotGuard":
			case "sessionFunction":
			case "lawFunction":
			case "immutableGuard":
				drop(
					v.kind,
					actionOf({ kind: "dropFunction", name: functionNameOf(v.create), ifExists: false })
				)
				return
			case "declaredFunction":
				drop(
					v.kind,
					actionOf({
						kind: "dropFunction",
						name: functionNameOf(v.create),
						ifExists: false
					})
				)
				return
			case "rowType":
				drop(
					v.kind,
					actionOf({ kind: "drop", object: "TYPE", name: v.create.name, ifExists: false })
				)
				return
			case "functionOwner":
				for (const g of o.ddl) {
					if (g.kind === "grant") {
						this.removal(
							dropOrder.role,
							order,
							actionOf({ kind: "revoke", privileges: g.privileges, on: g.on, from: g.to })
						)
					}
				}
				dropRole(v.kind, v.create.name, v.create.attributes)
				return
			case "immutableTrigger":
			case "lawTrigger":
				drop(
					v.kind,
					actionOf({
						kind: "dropTrigger",
						name: v.create.name,
						table: v.create.table,
						ifExists: false
					})
				)
				return
			case "lawColumn":
				drop(
					v.kind,
					actionOf(alterationStatement(v.table, [{ kind: "dropColumn", column: v.column }]))
				)
				return
			case "primaryKey":
			case "unique":
			case "check":
			case "foreignKey": {
				if (v.kind === "foreignKey" && this.referencesReplaced(v.constraint)) {
					this.sql("publish.attach", [
						alterationStatement(v.table, [{ kind: "dropConstraint", name: v.name }])
					])
					return
				}
				if (this.replacedKey(o, v.name, v.table)) {
					return
				}
				this.sql("publish.drop", [
					alterationStatement(v.table, [{ kind: "dropConstraint", name: v.name }])
				])
				return
			}
			case "uniqueIndex":
			case "index": {
				const s = v.create
				const name = objectName(s.table.schema, s.name)
				if (
					v.kind === "index" &&
					this.mayHoldRows(s.table) &&
					s.keys.every((k) => k.key.kind === "column") &&
					s.where.length === 0
				) {
					this.sql("publish.removed.concurrent", [
						{ kind: "dropIndex", name, concurrently: true, ifExists: true }
					])
					return
				}
				drop(v.kind, actionOf({ kind: "dropIndex", name, concurrently: false, ifExists: false }))
				return
			}
			case "role":
			case "decoder":
				dropRole(v.kind, v.create.name, v.create.attributes)
				return
			case "secret":
				drop(
					v.kind,
					actionOf({ kind: "drop", object: "TABLE", name: v.create.table, ifExists: false })
				)
				return
			case "replicaIdentity":
				drop(
					v.kind,
					actionOf(alterationStatement(v.table, [{ kind: "replicaIdentity", identity: "default" }]))
				)
				return
			case "tableStorage":
				drop(
					v.kind,
					actionOf(
						alterationStatement(v.table, [
							{
								kind: "storage",
								change: { kind: "reset", keys: mapNonEmpty(v.parameters, storageKeyOf) }
							}
						])
					)
				)
				return
			case "publication":
				this.sql("structure.drop", [
					{ kind: "dropPublication", name: v.create.name },
					dropLiveSlot(admittedIdentifier<"liveSource">(v.create.name))
				])
				return
		}
	}

	/** Drafts the removals in publish.removed: in the drop order (dropOrder), then reverse install order, then (the sort
	 * being stable) as drafted. */
	draftRemovals(): void {
		const ordered = this.removals.toSorted(
			thenBy(
				mapInput(compareNumbers, (r: Removal) => r.rank),
				mapInput(flip(compareNumbers), (r: Removal) => r.order)
			)
		)
		for (const r of ordered) {
			this.push("publish.removed", r.draft)
		}
	}

	/**
	 * The privileges this migration changes, one privilege of one grantee on one object at a time (privileges.ts): every
	 * privilege a previous `privileges` object states and no target one does is revoked, and every privilege a target
	 * one states and no previous one does is granted; a privilege both state is neither, so an object a migration leaves
	 * alone keeps its grants, whatever changes beside it. An object this migration creates again (a stored table, a
	 * role's view or world function) lost its privileges with its drop, so it is granted again
	 * every privilege the target states on it, but those Structure granted again right after it (regrantWorld); and an
	 * object it drops takes its privileges with it, so it revokes none on it, but from a grantee it drops too, which
	 * PostgreSQL drops only once it holds nothing (publish.removed drops roles before tables and functions). A column grant
	 * is one unit of its grantee, privilege and table, its columns its value: one that changes is revoked by the table's
	 * revoke of its privilege, which PostgreSQL applies to every column whatever a rename called it since, and granted
	 * again, beside the table-level grant of that privilege where the target states one. Every revoke comes before every
	 * grant, and the grants run in the target's statements' order, a column grant beside its table's grants, so each
	 * object's grants run in the order a fresh installation runs them.
	 */
	grants(): void {
		const stated = (
			objects: ReadonlyArray<AnyObject>
		): ReadonlyArray<SqlStatement | RecordedStatement> =>
			objects.flatMap((o): ReadonlyArray<SqlStatement | RecordedStatement> =>
				installed(o).kind === "privileges" ? o.ddl : []
			)
		const before = stated(this.input.previous.manifest.objects)
		const after = stated(this.input.target.manifest.objects)
		const grantsOf = (ddl: ReadonlyArray<SqlStatement | RecordedStatement>): ReadonlyArray<Grant> =>
			ddl.flatMap((g) => (g.kind === "grant" ? [g] : []))
		const columnsOf = (
			ddl: ReadonlyArray<SqlStatement | RecordedStatement>
		): ReadonlyMap<string, GrantColumns> =>
			new Map(
				ddl.flatMap((g) =>
					g.kind === "grantColumns"
						? [[`${g.to}\u0000${g.privilege}\u0000${nameKey(g.table)}`, g] as const]
						: []
				)
			)
		const heldIn = (grants: ReadonlyArray<Grant>): ReadonlySet<string> =>
			new Set(grants.flatMap((g) => heldOf(g).map((h) => h.key)))
		const wasHeld = heldIn(grantsOf(before))
		const isHeld = heldIn(grantsOf(after))
		const reset = this.resetObjects()
		const dropped = this.droppedObjects()
		const roles = new Set(
			this.input.target.manifest.objects.flatMap((o) => {
				const v = installed(o)
				return v.kind === "role" || v.kind === "decoder" ? [v.create.name] : []
			})
		)
		const kept = (g: Grantee): boolean => g.kind === "PUBLIC" || roles.has(g.name)
		const columnsBefore = columnsOf(before)
		const columnsAfter = columnsOf(after)
		const recreated = this.addedColumns()
		/** The part of a column grant the migration grants again whatever its value: all of it on a table Structure takes
		 * its privileges from, else each column of it Structure adds, a field set aside and filled again among them, which
		 * PostgreSQL adds holding no privilege (pg_attribute.attacl) whatever its name held before; the rest it holds. */
		const regranted = (c: GrantColumns): ReadonlyArray<GrantColumns> => {
			if (reset.has(objectKey({ kind: "TABLE", name: c.table }))) {
				return [c]
			}
			const added = c.columns.filter((column) => recreated.has(addedColumnKey(c.table, column)))
			return isNonEmpty(added) ? [{ ...c, columns: added }] : []
		}
		const changedColumns = new Set(
			[...new Set([...columnsBefore.keys(), ...columnsAfter.keys()])].filter((key) => {
				const was = columnsBefore.get(key)
				const now = columnsAfter.get(key)
				return was === undefined || now === undefined || !canonicalEquals(was.columns, now.columns)
			})
		)
		/** The table-level privilege a changed column grant's revoke takes away beside it, which the target holds. */
		const columnRevoked = new Set(
			[...changedColumns].flatMap((key) => {
				const was = columnsBefore.get(key)
				return was === undefined
					? []
					: heldOf({
							kind: "grant",
							privileges: [was.privilege],
							on: { kind: "TABLE", names: [was.table] },
							to: [{ kind: "role", name: was.to }]
						}).map((h) => h.key)
			})
		)
		const revoked = (h: HeldPrivilege): boolean =>
			!isHeld.has(h.key) &&
			!reset.has(h.objectKey) &&
			!(dropped.has(h.objectKey) && kept(h.grantee))
		const granted = (h: HeldPrivilege): boolean =>
			!this.regranted.has(h.key) &&
			(!wasHeld.has(h.key) || reset.has(h.objectKey) || columnRevoked.has(h.key))
		for (const g of cutGrants(grantsOf(before), revoked)) {
			this.sql("publish.grants", [revokeOf(g)])
		}
		for (const key of changedColumns) {
			const was = columnsBefore.get(key)
			const table = was === undefined ? undefined : ({ kind: "TABLE", name: was.table } as const)
			if (
				was !== undefined &&
				table !== undefined &&
				!reset.has(objectKey(table)) &&
				!(dropped.has(objectKey(table)) && roles.has(was.to))
			) {
				this.sql("publish.grants", [
					{
						kind: "revoke",
						privileges: [was.privilege],
						on: { kind: "TABLE", names: [was.table] },
						from: [{ kind: "role", name: was.to }]
					}
				])
			}
		}
		for (const g of after) {
			if (g.kind === "grant") {
				this.sql("publish.grants", cutGrants([g], granted))
			} else if (g.kind === "grantColumns") {
				const key = `${g.to}\u0000${g.privilege}\u0000${nameKey(g.table)}`
				this.sql("publish.grants", changedColumns.has(key) ? [g] : regranted(g))
			}
		}
	}

	/** Each column Structure adds to a table it keeps (`addedColumnKey`): every column an alteration adds, a set-aside
	 * field's column, which its fill writes and which takes the field's name, among them. */
	addedColumns(): ReadonlySet<string> {
		return new Set([
			...[...this.fills.values()].flatMap((f) =>
				[f.first, ...f.rest].map((x) => addedColumnKey(f.table, x.column.name))
			),
			...[...this.alterations.structure.values()].flatMap((a) =>
				[a.first, ...a.rest].flatMap((x) => {
					const column = addedColumn(x)
					return column === undefined ? [] : [addedColumnKey(a.table, column.name)]
				})
			)
		])
	}

	/** The keys of the objects whose privileges Structure takes away before Publish grants (privileges.ts objectKey): each
	 * role's view and world function it drops at its start, and each declared function it drops and creates again for a
	 * changed signature or result (recreatedFunctions). Publish revokes nothing on one, and grants again every privilege
	 * the target states on one it holds. A stored table it drops is none of them: no role holds a privilege on one. */
	resetObjects(): ReadonlySet<string> {
		const reset = (x: GrantObject): boolean => {
			switch (x.kind) {
				case "TABLE":
					return this.worldGone.has(nameKey(x.name))
				case "FUNCTION": {
					const key = nameKey(x.name)
					return this.worldGone.has(key) || this.recreatedFunctions.has(key)
				}
				case "DOMAIN":
				case "TYPE":
				case "SCHEMA":
					return false
			}
		}
		return new Set(
			[...this.input.previous.manifest.objects, ...this.input.target.manifest.objects].flatMap(
				(o) => grantObjectsOf(installed(o)).flatMap((x) => (reset(x) ? [objectKey(x)] : []))
			)
		)
	}

	/** The keys of the objects of the previous installation this migration drops in Publish, which take their privileges
	 * with them: each object the target no longer holds. */
	droppedObjects(): ReadonlySet<string> {
		const held = new Set(
			this.input.target.manifest.objects.flatMap((o) => grantObjectsOf(installed(o)).map(objectKey))
		)
		return new Set(
			this.input.previous.manifest.objects.flatMap((o) =>
				grantObjectsOf(installed(o)).flatMap((x) => {
					const key = objectKey(x)
					return held.has(key) ? [] : [key]
				})
			)
		)
	}

	/** The COMMENT steps (physical/install/comments.ts): the comment of every object of the target this migration creates
	 * or renames, in the comments slot of the file of its last creation or rename (SlotsFile `comments`), whose
	 * transaction holds the object locked already; and in publish.comments the comment of every other object whose
	 * comment the previous snapshot does not hold as the target does. */
	comments(): void {
		const touchedIn = new Map<string, Slot>()
		for (const step of this.drafted().toSorted(stepOrder)) {
			for (const key of touchedTargets(draftedStatements(step.draft))) {
				touchedIn.set(key, step.slot)
			}
		}
		const before = new Map(
			recordedComments(this.input.previous.manifest).map((c) => [targetKey(c.on), c.text] as const)
		)
		for (const c of this.input.target.manifest.comments) {
			const key = targetKey(c.on)
			const slot = touchedIn.get(key)
			if (slot !== undefined) {
				this.sql(slotFile(slot).comments, [c])
			} else if (before.get(key) !== c.text) {
				this.sql("publish.comments", [c])
			}
		}
	}

	/** Login defaults the target adds or changes, a RESET of each one a kept login no longer carries, and the PUBLIC
	 * revokes whenever they change. A group's setup readies the session for its defaults (ir/products.ts RoleDefaults):
	 * it runs, once, before the first of them the migration stores or resets. */
	defaults(): void {
		const previousDefaults = this.input.previous.manifest.roleDefaults
		const targetDefaults = this.input.target.manifest.roleDefaults
		const ran = new Set<string>()
		const run = (setup: ReadonlyArray<SqlStatement>, s: AlterRole) => {
			for (const p of setup) {
				const text = canonicalTextOf(p)
				if (!ran.has(text)) {
					ran.add(text)
					this.sql("publish.defaults", [p])
				}
			}
			this.sql("publish.defaults", [s])
		}
		/** The parameters each kept role still sets. */
		const kept = new Map<string, Set<string>>()
		for (const d of targetDefaults.flatMap((g) => g.defaults)) {
			kept.getOrInsertComputed(d.role, () => new Set<string>()).add(d.setting.parameter)
		}
		for (const { setup, defaults } of previousDefaults) {
			for (const d of defaults) {
				if (kept.get(d.role)?.has(d.setting.parameter) === false) {
					run(setup, {
						kind: "alterRole",
						name: d.role,
						action: { kind: "reset", parameter: d.setting.parameter }
					})
				}
			}
		}
		const was = new Set(
			previousDefaults.flatMap((g) =>
				g.defaults.map((d) => canonicalTextOf(roleDefaultStatement(d)))
			)
		)
		for (const { setup, defaults } of targetDefaults) {
			for (const s of defaults.map(roleDefaultStatement)) {
				if (!was.has(canonicalTextOf(s))) {
					run(setup, s)
				}
			}
		}
		const previousRevokes = this.input.previous.manifest.publicRevokes
		/** The PUBLIC revokes the previous installation ran, each privilege by its key, and its default privileges. */
		const wasRevoked = new Set(
			previousRevokes.flatMap((r) =>
				r.kind === "revoke" ? heldOf(grantOf(r)).map((h) => h.key) : []
			)
		)
		const wasDefault = new Set(
			previousRevokes.flatMap((r) =>
				r.kind === "alterDefaultPrivileges" ? [canonicalTextOf(r)] : []
			)
		)
		/** A privilege PUBLIC loses again: one no previous revoke took. */
		const again = (h: HeldPrivilege): boolean => !wasRevoked.has(h.key)
		for (const r of this.input.target.manifest.publicRevokes) {
			if (r.kind === "revoke") {
				this.sql("publish.defaults", cutGrants([grantOf(r)], again).map(revokeOf))
			} else if (r.kind !== "alterDefaultPrivileges" || !wasDefault.has(canonicalTextOf(r))) {
				this.sql("publish.defaults", [r])
			}
		}
	}
}

/** A change a draft does not make, decided before it is reached, thrown where it is: UnsupportedOperation at `loc`. */
interface Unsupported {
	readonly loc: SourceLoc
	readonly migration: DraftRefusal
}

/** A trigger the diff may move onto its function's new version (Diff trigger): a rule's or a guard's. */
type RepointedTrigger = CreateConstraintTrigger | CreateTransitionTrigger | CreateImmutableGuardTrigger

/**
 * A trigger moved onto its function's new version (deploy/ledger/compat.ts `repoint`): one PostgreSQL replaces, by
 * CREATE OR REPLACE TRIGGER (`replaced`); or a constraint trigger, which PostgreSQL 19 cannot replace (gram.y,
 * trigger.c CreateTriggerFiringOn), dropped and created again in one transaction (`recreated`), its table's ACCESS
 * EXCLUSIVE held from the DROP to the commit.
 */
type Repoint =
	| { readonly kind: "replaced"; readonly table: ObjectName; readonly statements: ReadonlyArray<SqlStatement> }
	| { readonly kind: "recreated"; readonly table: ObjectName; readonly statements: ReadonlyArray<SqlStatement> }

/** The repoint of `trigger` onto the function it now names (Repoint). */
const repointOf = (trigger: RepointedTrigger): Repoint => {
	switch (trigger.kind) {
		case "createTransitionTrigger":
		case "createImmutableGuardTrigger":
			return {
				kind: "replaced",
				table: trigger.table,
				statements: [{ kind: "repointTrigger", trigger }]
			}
		case "createConstraintTrigger":
			return {
				kind: "recreated",
				table: trigger.table,
				statements: [
					{ kind: "dropTrigger", name: trigger.name, table: trigger.table, ifExists: false },
					trigger
				]
			}
	}
}

/** `ddl` with each function it creates replaced in place instead (ReplaceFunction): the redefinition of a function
 * that stands under its name and signature. */
const replacedInPlace = (ddl: ReadonlyArray<SqlStatement>): ReadonlyArray<SqlStatement> =>
	ddl.map((s): SqlStatement => (s.kind === "createFunction" ? { kind: "replaceFunction", function: s } : s))

/** A function declaration, so that control flow knows a call never returns. */
function refuseUnsupported(u: Unsupported): never {
	throw new Refusal(unsupportedMigration(u.loc, u.migration))
}

/** A table's key (NameKey) with a set of its columns: each column after a NUL, in one order. */
const sortedColumns = (table: ObjectName, columns: ReadonlyArray<string>): string =>
	[nameKey(table), ...[...columns].toSorted(compareStrings)].join("\u0000")

/** The identity of a key of a table as a foreign key binds it: the table and the key's columns as a set, since
 * PostgreSQL matches a foreign key's referenced columns to a unique constraint whatever order either lists them in, and
 * a containment may name a key's fields in another order than the key declares them. A key is named in one snapshot's
 * coordinates, by the previous snapshot's names (KeyBefore) or by the target's (KeyAfter), each its own type, so no
 * key of the one is compared with a key of the other: a previous key reaches the target's names only through its image
 * (Differ.keyImage), the declared renames having renamed every column before the diff. */
declare const keyBeforeBrand: unique symbol
declare const keyAfterBrand: unique symbol
type KeyBefore = string & { readonly [keyBeforeBrand]: true }
type KeyAfter = string & { readonly [keyAfterBrand]: true }
const mintKeyBefore = nominal<string, KeyBefore>()
const mintKeyAfter = nominal<string, KeyAfter>()
const keyBefore = (table: ObjectName, columns: ReadonlyArray<string>): KeyBefore =>
	mintKeyBefore(sortedColumns(table, columns))

const keyAfter = (table: ObjectName, columns: ReadonlyArray<string>): KeyAfter =>
	mintKeyAfter(sortedColumns(table, columns))

const referencedColumns = (fk: ForeignKey): ReadonlyArray<string> =>
	fk.referencedColumns.map((k) => k.column)

/** The key a foreign key of the previous snapshot references, and the key one of the target references. */
const referencedBefore = (fk: ForeignKey): KeyBefore =>
	keyBefore(fk.references, referencedColumns(fk))
const referencedAfter = (fk: ForeignKey): KeyAfter => keyAfter(fk.references, referencedColumns(fk))

/** A key of a table both snapshots install whose index the migration drops in Publish beside a key the target declares
 * over the same columns (Differ.replaced): the key as the previous snapshot's foreign keys reference it, and the
 * target's keys it may stand beside, over their columns (keyImage). */
interface ReplacedKey {
	readonly before: KeyBefore
	readonly beside: ReadonlySet<KeyAfter>
}

const typeChanged = (a: ColumnDef, b: ColumnDef): boolean =>
	canonicalTextOf({ t: a.type, c: a.collation }) !== canonicalTextOf({ t: b.type, c: b.collation })

/**
 * A domain as a column's values are read through it: a law's, a pattern's or a domain's, which is its base type with
 * a CHECK, so it holds its base's values; or a roster's, its codes' domain or its sets', whose values are handles of the
 * roster its fate names (ir/codes.ts RosterFate), the codes it stores meaning them only under that roster's
 * codes.
 */
type DomainReading =
	| { readonly kind: "law"; readonly create: CreateDomain }
	| { readonly kind: "roster"; readonly roster: RosterFate; readonly create: CreateDomain }

/** The live-codes constant of each roster of an installation in `schema` (physical/ddl/constants.ts rosterConstants),
 * the one constant a roster's domains read, by its function's manifest identifier, with its roster's fate: named by the
 * roster's recorded name and codes, and, for a roster continued under another name, by that name too, the name a
 * declared rename gives a constant it keeps (deploy/diff/declared.ts pairedConstants). So a constant names its roster
 * whatever renames and asides the draft gives the roster's domains. A constant's name is its roster's name and its
 * content, so a roster continued under the name of a roster that ends or moves away, of the same live codes (a take, a
 * swap), restates a constant that roster holds as its own; the name stays that roster's, whose domains read it, since
 * a declared rename keeps a constant only under a name the previous installation does not hold (pairedConstants). */
const rosterConstantsOf = (
	schema: string,
	rosters: ReadonlyArray<PreviousRoster>
): ReadonlyMap<string, RosterFate> => {
	const named = (codec: RosterCodec, fate: RosterFate) => [
		[qualifiedIdent("function", schema, identifierOf(rosterConstants(codec).live)), fate] as const
	]
	return new Map([
		...rosters.flatMap(({ codec, fate }) =>
			fate.kind === "continued" && fate.as !== codec.roster
				? named({ ...codec, roster: fate.as }, fate)
				: []
		),
		...rosters.flatMap(({ codec, fate }) => named(codec, fate))
	])
}

/**
 * Each domain a manifest installs, by name key, as a column's values are read through it (DomainReading): a roster's,
 * the domain that reads a roster's live-codes constant of `constants`, its codes' domain and its sets'; a law's, every
 * other. Only a domain's reading of a constant names its roster: an edge from a constant to any other object (its
 * grants, each of every roster's constants to one privileges object) is no domain's.
 */
const domainsOf = (
	manifest: {
		readonly objects: ReadonlyArray<AnyObject>
		readonly edges: ReadonlyArray<{ readonly from: string; readonly to: string }>
	},
	constants: ReadonlyMap<string, RosterFate>
): ReadonlyMap<NameKey, DomainReading> => {
	const domains = manifest.objects.flatMap((o) => {
		const v = installed(o)
		return v.kind === "domain" ? [{ ident: o.ident, create: v.create }] : []
	})
	const domainIdents = new Set(domains.map((d) => d.ident))
	const readers = new Map(
		manifest.edges.flatMap((e) => {
			const roster = constants.get(e.from)
			return roster === undefined || !domainIdents.has(e.to) ? [] : [[e.to, roster] as const]
		})
	)
	return new Map(
		domains.map(({ ident, create }) => {
			const roster = readers.get(ident)
			const reading: DomainReading =
				roster === undefined ? { kind: "law", create } : { kind: "roster", roster, create }
			return [nameKey(create.name), reading] as const
		})
	)
}

/** The domain of `domains` a column's type names, if it names one. */
const domainOf = (
	type: TypeRef,
	domains: ReadonlyMap<NameKey, DomainReading>
): DomainReading | undefined =>
	type.kind === "named" ? domains.get(nameKey(objectName(type.schema, type.name))) : undefined

/** The type a column of `type` stores its values as, read through each domain of `domains` to the type it is over. */
const baseOf = (type: TypeRef, domains: ReadonlyMap<NameKey, DomainReading>): TypeRef => {
	const domain = domainOf(type, domains)
	return domain === undefined ? type : baseOf(domain.create.base, domains)
}

/** Whether a previous roster's fate continues it as the target's roster `to`'s: an ended roster continues as none. */
const continuesAs = (from: RosterFate, to: RosterFate): boolean =>
	from.kind === "continued" && to.kind === "continued" && from.as === to.as

/** The roster's domain a column of `type` is read through, past each law's domain of `domains`; none for a type that
 * holds no roster's values. */
const rosterDomainOf = (
	type: TypeRef,
	domains: ReadonlyMap<NameKey, DomainReading>
): Extract<DomainReading, { readonly kind: "roster" }> | undefined => {
	const domain = domainOf(type, domains)
	if (domain === undefined) {
		return undefined
	}
	switch (domain.kind) {
		case "law":
			return rosterDomainOf(domain.create.base, domains)
		case "roster":
			return domain
	}
}

/** The roster a column of `type` holds handles of (rosterDomainOf), or "rosterless" where it holds no roster's values. */
const rosterOf = (type: TypeRef, domains: ReadonlyMap<NameKey, DomainReading>): HeldRoster =>
	rosterDomainOf(type, domains)?.roster ?? "rosterless"

/** The roster a column holds handles of (rosterOf), or "rosterless". */
type HeldRoster = RosterFate | "rosterless"

/** Whether a previous column's roster and a target column's are one, or neither holds a roster's values. */
const sameRoster = (before: HeldRoster, after: HeldRoster): boolean =>
	before === "rosterless" || after === "rosterless" ? before === after : continuesAs(before, after)

/** What a column of `type` holds, as canonical text: the type read through each domain of `domains` to its base type,
 * under the collation that applies (the column's own, else its domain's), each roster's domain on the way with its
 * roster (DomainReading). A law's domain is its base type with a CHECK, so two types of one representation hold the
 * same values: a pattern's domain and another pattern's, a domain's and its base, two domains over one base. A
 * roster's domain holds the handles of its roster alone: two hold the same values only when the previous one's roster
 * continues as the target's (continuesAs), so a code is never cast to another roster's, nor to or from an integer. */
const representationOf = (
	type: TypeRef,
	collation: ColumnDef["collation"],
	domains: ReadonlyMap<NameKey, DomainReading>
): string => {
	const domain = domainOf(type, domains)
	if (domain === undefined) {
		return canonicalTextOf({ t: type, c: collation })
	}
	const base = representationOf(
		domain.create.base,
		collation === "default" ? domain.create.collation : collation,
		domains
	)
	switch (domain.kind) {
		case "law":
			return base
		case "roster":
			return canonicalTextOf({ roster: domain.roster, base })
	}
}

/** The roster and the n of a set's column type bit(n), its roster's domain's base (rosterDomainOf); undefined for any
 * other type. */
const setOf = (
	type: TypeRef,
	domains: ReadonlyMap<NameKey, DomainReading>
): { readonly roster: RosterFate; readonly length: number } | undefined => {
	const domain = rosterDomainOf(type, domains)
	const base = domain?.create.base
	return domain !== undefined && base?.kind === "builtin" && base.name === "bit"
		? { roster: domain.roster, length: base.length }
		: undefined
}

/** How a migration replaces the physical column of a table both snapshots install (ColumnFate): a field whose type
 * changes is converted in place; a law column whose definition changes, or a field rewritten, is redefined, dropped and
 * added again. Either first drops everything built over the column (dropReplaced). A foreign key over a key whose
 * columns a declared data step writes (DiffInput `written`) is held apart from the steps, `written`: dropped before
 * Structure, so PostgreSQL's check of each referenced row the steps update, the RI query it plans itself, runs for none
 * of them, and added again after them in Structure, validating every row once in the same transaction, whose DROP
 * holds both tables ACCESS EXCLUSIVE until it commits, so no other writer meets either without it. */
type Replacement = "converted" | "redefined" | "written"

/** What a replacement of a column does to an object built over it: `how` the column is replaced, and the object's own
 * drop, which dropReplaced drafts before the replacement. */
interface Replaced {
	readonly how: Replacement
	/** Its drops: one statement for each object the catalog holds. */
	readonly drops: ReadonlyArray<Drop>
}

/** The strongest of `hows`: a conversion in place takes more than a law column dropped and added again, which takes more
 * than a foreign key held apart from a data step. */
const strongestReplacement = (hows: ReadonlyArray<Replacement>): Replacement | undefined =>
	hows.includes("converted")
		? "converted"
		: hows.includes("redefined")
			? "redefined"
			: hows.includes("written")
				? "written"
				: undefined

/** What a migration does to a field of a table both snapshots install, read off its type, its writing and its draw
 * before and after:
 * - converted in place, its type changed;
 * - re-expressed, a generated field whose generation expression changes and whose type does not, by SET EXPRESSION,
 *   which recomputes every row and rebuilds what is built over the column, checking each constraint over it on the
 *   rows as it leaves them (ColumnFate reexpressed);
 * - redrawn, a field the target draws or accumulates whose values the migration draws again, its filler or what its
 *   fill reads changed (redrawn, keptTablesOf drawnAgain), and whose column is otherwise kept: the same column, its
 *   values drawn again in place by the backfill, which writes only the rows whose values change (backfill.ts passes),
 *   and what is built over it kept but what a revaluation takes (ColumnFate revalued);
 * - rewritten, dropped and added again: a field whose writing changes between its caller and a generation, a generated
 *   field whose type changes, which PostgreSQL converts by no expression of the reviewer's, or a generated field that
 *   reads a field its table converts in place, which PostgreSQL refuses to convert under it;
 * - otherwise kept. */
type FieldChange =
	| { readonly kind: "kept" }
	| { readonly kind: "converted" }
	| { readonly kind: "reexpressed"; readonly generation: StoredGeneration }
	| { readonly kind: "redrawn" }
	| { readonly kind: "rewritten" }

/**
 * The subcommands that take a kept column's compression from `was` to `now` (sql/ast.ts ColumnCompression): none where
 * it holds, SET COMPRESSION lz4 where a column of a compressible type holds default, as every column an installation
 * recorded before grizzle stated compression does (core/crossing.ts compressionsStated). A column of one type takes one
 * compression (ir/physical.ts scalarCompression), so a kept column stated lz4 is never default after.
 */
const compressionSteps: {
	readonly [W in ColumnCompression]: {
		readonly [N in ColumnCompression]: (column: string) => ReadonlyArray<AlterTableAction>
	}
} = {
	default: { default: () => [], lz4: (column) => [{ kind: "setCompression", column }] },
	lz4: {
		lz4: () => [],
		default: (column) =>
			defect(`kept column ${column} of one type holds lz4 before and default after`)
	}
}

/** The subcommands a kept column of a table takes in place for its compression (compressionSteps). */
const compressionStated = (was: ColumnDef, now: ColumnDef): ReadonlyArray<AlterTableAction> =>
	compressionSteps[was.compression][now.compression](now.name)

/** A column's place: its table's name key and its own name. */
const columnPlace = (table: ObjectName, column: string): string => `${nameKey(table)}.${column}`

/** Each column a statement creates, by its table and its definition: a CREATE TABLE's, an ALTER TABLE's added one. */
const columnsCreated = (
	s: RecordedStatement | ManifestObject["ddl"][number]
): ReadonlyArray<{ readonly table: ObjectName; readonly column: ColumnDef }> => {
	if (s.kind === "createTable") {
		return s.columns.map((column) => ({ table: s.table, column }))
	}
	return s.kind === "alterTable"
		? s.actions.flatMap((a) => {
				const column = addedColumn(a)
				return column === undefined ? [] : [{ table: s.table, column }]
			})
		: []
}

/** A recorded statement whose created columns take the compression `target` states at their place, every other column
 * and statement as recorded: a CREATE TABLE's and an ALTER TABLE ... ADD COLUMN's, the one addition a record holds
 * (sql/ast.ts ManifestAlterTableAction). */
const compressionRestated = (
	s: RecordedStatement,
	target: ReadonlyMap<string, ColumnCompression>
): RecordedStatement => {
	const restate = (table: ObjectName, c: ColumnDef): ColumnDef => ({
		...c,
		compression: target.get(columnPlace(table, c.name)) ?? c.compression
	})
	if (s.kind === "createTable") {
		return { ...s, columns: mapNonEmpty(s.columns, (c) => restate(s.table, c)) }
	}
	return s.kind === "alterTable"
		? {
				...s,
				actions: mapNonEmpty(s.actions, (a) =>
					a.kind === "addColumn" ? { ...a, column: restate(s.table, a.column) } : a
				)
			}
		: s
}

/** A column's compression as an object's statements state it, with its table and its name. */
interface StatedCompression {
	readonly table: ObjectName
	readonly column: string
	readonly compression: ColumnCompression
}

/** Each column's compression as an object's statements state it, by its place (columnPlace): a created column's own
 * (columnsCreated), and lz4 where a SET COMPRESSION states it. */
const statedCompressions = (
	ddl: ReadonlyArray<RecordedStatement | ManifestObject["ddl"][number]>
): ReadonlyMap<string, StatedCompression> => {
	const out = new Map<string, StatedCompression>()
	for (const s of ddl) {
		for (const { table, column } of columnsCreated(s)) {
			out.set(columnPlace(table, column.name), {
				table,
				column: column.name,
				compression: column.compression
			})
		}
		if (s.kind === "alterTable") {
			for (const a of s.actions) {
				if (a.kind === "setCompression") {
					out.set(columnPlace(s.table, a.column), {
						table: s.table,
						column: a.column,
						compression: "lz4"
					})
				}
			}
		}
	}
	return out
}

/**
 * The ALTER TABLEs that take an object's tables from its record `before` to `now` where their columns' compression alone
 * moved (compressionSteps), its record otherwise the same once its statements of compression alone are set aside
 * (compressionAlone): none where anything else of it moved, which the object's own change drafts. A column `before`
 * states no compression of, a table its statement creates with no column's (CREATE TABLE ... AS),
 * held default. A table an object makes and fills itself (a head's, a founding's, the sessions', a stored derived
 * relation's, the judge's) is so kept, its rows where they are, as a table's own columns are (Differ.changeField).
 */
const compressionMoves = (
	before: RecordedObject,
	now: ManifestObject
): NonEmptyReadonlyArray<AlterTable> | undefined => {
	const target = statedCompressions(now.ddl)
	const stated = new Map([...target].map(([place, t]) => [place, t.compression] as const))
	if (
		!sameRecord(
			{
				ddl: before.ddl
					.filter((s) => !compressionAlone(s))
					.map((s) => compressionRestated(s, stated))
			},
			{ ...now, ddl: now.ddl.filter((s) => !compressionAlone(s)) }
		)
	) {
		return undefined
	}
	const held = statedCompressions(before.ddl)
	const steps = new Map<
		string,
		{ readonly table: ObjectName; readonly actions: Array<AlterTableAction> }
	>()
	for (const [place, t] of target) {
		const was = held.get(place)?.compression ?? "default"
		const { actions } = steps.getOrInsertComputed(nameKey(t.table), () => ({
			table: t.table,
			actions: []
		}))
		for (const action of compressionSteps[was][t.compression](t.column)) {
			actions.push(action)
		}
	}
	const statements = [...steps.values()].flatMap(({ table, actions }) =>
		isNonEmpty(actions) ? [alterationStatement(table, actions)] : []
	)
	return isNonEmpty(statements) ? statements : undefined
}

/** A column's definition but its generation and its compression (heldDefinition): what a law column taken in place
 * keeps. */
const keptDefinition = (c: ColumnDef): ColumnDef => ({
	...heldDefinition(c),
	generated: { kind: "plain" }
})

/**
 * The subcommands that take a law column, recorded as `before`, to the target's object `now` of definition `definition`
 * in place: its compression alone stated where nothing else of its record moved (compressionMoves), which rewrites no
 * row and keeps everything built over it; else, where the two are the same column of the same type and collation
 * (keptDefinition), its STORED generation replaced by the target's where both are STORED alike, one expression for
 * another of the same meaning (its canonical text moved, so PostgreSQL's operand order did), or a generated field it
 * reads re-expressed, and its compression stated (compressionStated). SET EXPRESSION rewrites its table once with every
 * other column the table's one ALTER TABLE re-expresses, and rebuilds the indexes and constraints over it in that
 * statement (PostgreSQL's tablecmds.c, AT_SetExpression), checking each constraint over the rows as it leaves them,
 * where a drop and an addition would drop and build again everything over it: what the re-expression could break is
 * taken before it (Differ.takenByReplacement). None for any other change.
 */
const lawColumnInPlace = (
	before: RecordedObject,
	now: ManifestObject,
	definition: ColumnDef
): NonEmptyReadonlyArray<AlterTableAction> | undefined => {
	const alone = compressionMoves(before, now)
	if (alone !== undefined) {
		return flatMapNonEmpty(alone, (statement) => statement.actions)
	}
	const was = installed(before)
	if (
		was.kind !== "lawColumn" ||
		!canonicalEquals(keptDefinition(was.definition), keptDefinition(definition))
	) {
		return undefined
	}
	const old = was.definition.generated
	const next = definition.generated
	const generation: ReadonlyArray<AlterTableAction> | undefined =
		(old.kind === "stored" || old.kind === "partial") &&
		(next.kind === "stored" || next.kind === "partial") &&
		old.kind === next.kind
			? [{ kind: "setExpression", column: definition.name, generation: next }]
			: canonicalEquals(old, next)
				? []
				: undefined
	if (generation === undefined) {
		return undefined
	}
	const steps = [...generation, ...compressionStated(was.definition, definition)]
	return isNonEmpty(steps) ? steps : undefined
}

/** A law column's change by what takes it in place (lawColumnInPlace): re-expressed where a SET EXPRESSION computes it
 * again on every row, kept where its compression alone is stated, which rewrites no row and keeps everything built over
 * it, and redefined where nothing takes it in place. */
const inPlaceChange = (
	steps: NonEmptyReadonlyArray<AlterTableAction> | undefined
): "kept" | "reexpressed" | "redefined" =>
	steps === undefined
		? "redefined"
		: steps.some((a) => a.kind === "setExpression")
			? "reexpressed"
			: "kept"

/** A generated field's generation expression: its column's stored generation, none for a field its caller writes. */
const generationOf = (c: ColumnDef): Expr | undefined =>
	c.generated.kind === "stored" ? c.generated.expr : undefined

/** Whether a column's type changes between a previous column and a target one (Differ.retyped). */
type Retyped = (b: ColumnDef, c: ColumnDef) => boolean

/** The one reading of a field's change from its column before and after, alone (fieldChangesOf reads a table's), its type
 * changing as `retyped` reads it. */
const fieldChange = (b: ColumnDef, c: ColumnDef, retyped: Retyped): FieldChange => {
	const before = generationOf(b)
	const after = generationOf(c)
	if ((before === undefined) !== (after === undefined)) {
		return { kind: "rewritten" }
	}
	if (after !== undefined) {
		if (retyped(b, c)) {
			return { kind: "rewritten" }
		}
		return canonicalEquals(before, after)
			? { kind: "kept" }
			: { kind: "reexpressed", generation: { kind: "stored", expr: after } }
	}
	return retyped(b, c) ? { kind: "converted" } : { kind: "kept" }
}

/** The fields two declarations of one relation share, each before and after. */
type SharedField = { readonly was: ColumnDef; readonly column: ColumnDef }

/** The fields `create` shares with `old`, in `create`'s order. */
const sharedFields = (
	old: ReadonlyArray<ColumnDef>,
	create: ReadonlyArray<ColumnDef>
): ReadonlyArray<SharedField> =>
	create.flatMap((column) => {
		const was = old.find((x) => x.name === column.name)
		return was === undefined ? [] : [{ was, column }]
	})

/** Each shared field's own change, by name (fieldChange). */
const fieldChangesOf = (
	shared: ReadonlyArray<SharedField>,
	retyped: Retyped
): ReadonlyMap<string, FieldChange> =>
	new Map(
		shared.map(({ was, column }) => [column.name, fieldChange(was, column, retyped)] as const)
	)

/**
 * The shared fields' changes `own` (fieldChangesOf, redrawn) with each generated field rewritten where PostgreSQL could
 * not keep its column through the other fields' changes: where its target generation reads a field converted, in
 * place or set aside, which it then reads through the conversion (asideSubcommand); where its previous generation
 * reads a field converted or rewritten, which PostgreSQL converts or drops only once no generated column reads it
 * (0A000, 2BP01), before Structure's alteration could set another expression; and where it is re-expressed on a table
 * `convertsInPlace`, since PostgreSQL 19 fails one ALTER TABLE that both converts a NOT NULL column and sets an
 * expression (XX000, "cache lookup failed for constraint").
 */
const rewrittenOver = (
	shared: ReadonlyArray<SharedField>,
	own: ReadonlyMap<string, FieldChange>,
	convertsInPlace: boolean
): ReadonlyMap<string, FieldChange> => {
	const changed =
		(...kinds: ReadonlyArray<FieldChange["kind"]>) =>
		(column: string): boolean => {
			const change = own.get(column)
			return change !== undefined && kinds.includes(change.kind)
		}
	return new Map(
		shared.map(({ was, column }): readonly [string, FieldChange] => {
			const change = changeOf(own, column.name)
			const rewrite =
				change.kind !== "rewritten" &&
				(generationColumns(column.generated).some(changed("converted")) ||
					generationColumns(was.generated).some(changed("converted", "rewritten")) ||
					(change.kind === "reexpressed" && convertsInPlace))
			return [column.name, rewrite ? { kind: "rewritten" } : change]
		})
	)
}

/** How each field of every stored relation `theory` records is written, by column, under the table it is installed as. */
const writingsByTable = (
	theory: SnapshotTheory
): ReadonlyMap<string, ReadonlyMap<string, SnapshotWriting>> => {
	const out = new Map<string, ReadonlyMap<string, SnapshotWriting>>()
	for (const r of Object.values(theory.relations)) {
		if (r.kind === "relation" && !out.has(r.ident)) {
			out.set(r.ident, new Map(r.fields.map((f) => [f.column, f.writing] as const)))
		}
	}
	return out
}

/** The writings of a table no stored relation of it is installed as: none. */
const noWritings: ReadonlyMap<string, SnapshotWriting> = new Map()

/** The class of the writing `writings` records of `column` (writingClass): a key generation (ir/law.ts FieldWriting
 * keyGenerated) or a field grizzle draws or accumulates among them; "unrecorded" where they record none of it. */
const classAt = (
	writings: ReadonlyMap<string, SnapshotWriting>,
	column: string
): WritingClass | "unrecorded" => {
	const w = writings.get(column)
	return w === undefined ? "unrecorded" : writingClass[w.kind]
}

/**
 * A table that stands keeps each key generation it holds as it was, refused (UnsupportedOperation) otherwise: a key
 * generation added to it, one gone from it, or its generation changed. A key generation is a column of its primary key
 * that grizzle writes as its generation's value over each row, so any change of it is a change of the key every stored
 * row is known by, its values computed again, which this migration drafts for a table created afresh alone.
 */
const keyGenerationsKept = (
	table: string,
	columns: ReadonlyArray<ColumnDef>,
	before: ReadonlyMap<string, SnapshotWriting>,
	after: ReadonlyMap<string, SnapshotWriting>
): void => {
	const named = new Set([...before.keys(), ...after.keys(), ...columns.map((c) => c.name)])
	for (const column of [...named].toSorted(compareStrings)) {
		const was = before.get(column)
		const now = after.get(column)
		if (
			(classAt(before, column) === "keyGenerated" || classAt(after, column) === "keyGenerated") &&
			!canonicalEquals(was, now)
		) {
			refuseUnsupported({
				loc: SourceLoc(`object ${table}`, ["columns", column]),
				migration: { kind: "keyGeneration", column }
			})
		}
	}
}

/**
 * The field changes of a table with each field the target draws or accumulates otherwise than the previous snapshot
 * records it drawn anew (drawnAnew): a field its caller wrote, or one drawn or accumulated by another filler
 * (SnapshotWriting), its family, fold, copy or start changed, so its stale values give way to the drawn ones. A field
 * whose filler a declaration only renames, and an ordered family's or a tree's index whose family only changes its
 * group, reads as its previous record (deploy/diff/declared.ts) and is kept. A drawn or accumulated field the target
 * leaves to its caller keeps its column and its values, which are lawful, as the caller's data; its family's law columns
 * and natives go with the family.
 */
const redrawn = (
	changes: ReadonlyMap<string, FieldChange>,
	before: ReadonlyMap<string, SnapshotWriting>,
	after: ReadonlyMap<string, SnapshotWriting>
): ReadonlyMap<string, FieldChange> =>
	new Map(
		[...changes].map(([column, change]): readonly [string, FieldChange] =>
			classAt(after, column) === "filled" && !canonicalEquals(before.get(column), after.get(column))
				? [column, drawnAnew(change)]
				: [column, change]
		)
	)

/** A field the backfill draws again, from its own change: redrawn in place where its column is otherwise kept, since a
 * column of its type holds the drawn values as it holds the stale ones; dropped and added again (rewritten) where its
 * column is converted or rewritten besides. */
const drawnAnew = (change: FieldChange): FieldChange => {
	switch (change.kind) {
		case "kept":
		case "redrawn":
			return { kind: "redrawn" }
		case "converted":
		case "reexpressed":
		case "rewritten":
			return { kind: "rewritten" }
	}
}

/**
 * A kept table's column fates: those of the fields the target holds, read off their changes (rewrittenOver), and those
 * of the columns whose fate what they read decides, the generated fields, the fields the target no longer holds and the
 * law columns: each its own (kept, revalued, redefined or dropped), but one whose generation reads a column the
 * migration replaces (converted in place, or dropped and added again), through any chain of generated columns, is
 * redefined: PostgreSQL drops or converts a column only once every generated column that reads it is gone (2BP01,
 * 0A000), so the migration drops it before the column it reads, with everything built over it (dropReplaced,
 * keptTable), and adds it again where the target holds it. One the target holds whose generation reads a column the
 * backfill draws again in place is revalued, since PostgreSQL computes it again on each row the backfill writes; and one
 * the target no longer holds is redefined, dropped before the backfill with what is built over it, so nothing over it
 * reads the values the backfill would give it.
 */
const generatedOver = (
	fields: ReadonlyMap<string, ColumnFate>,
	generated: ReadonlyArray<{
		readonly column: string
		readonly reads: ReadonlyArray<string>
		readonly fate: ColumnFate
	}>
): ColumnFates => {
	const fates = new Map<string, ColumnFate>([
		...fields,
		...generated.map((c) => [c.column, c.fate] as const)
	])
	const kindOf = (column: string): ColumnFate["kind"] | undefined => fates.get(column)?.kind
	const replaced = (column: string): boolean => {
		const fate = kindOf(column)
		return fate === "converted" || fate === "redefined"
	}
	const revalued = (column: string): boolean => kindOf(column) === "revalued"
	/** The fate a generated column moves to from what it reads, none where it stays: revalued, a law column re-expressed
	 * still. */
	const moved = (c: (typeof generated)[number]): ColumnFate | undefined => {
		const now = fates.get(c.column)
		if (replaced(c.column)) {
			return undefined
		}
		if (c.reads.some(replaced)) {
			return { kind: "redefined" }
		}
		if (now?.kind !== "revalued" && c.reads.some(revalued)) {
			return now?.kind === "dropped"
				? { kind: "redefined" }
				: { kind: "revalued", reexpressed: now !== undefined && reexpresses(now) }
		}
		return undefined
	}
	for (let grew = true; grew;) {
		const reached = generated.flatMap((c) => {
			const fate = moved(c)
			return fate === undefined ? [] : [{ column: c.column, fate }]
		})
		for (const c of reached) {
			fates.set(c.column, c.fate)
		}
		grew = reached.length > 0
	}
	return fates
}

/** Whether a column's fate gives it other values: converted, dropped and added again, or computed again from a column
 * the backfill draws again (a field drawn again itself among them, keptTablesOf). */
const revalues = (fate: ColumnFate): boolean => {
	switch (fate.kind) {
		case "converted":
		case "redefined":
		case "revalued":
			return true
		case "kept":
		case "dropped":
			return false
	}
}

/**
 * The stored columns whose values a migration writes again, of the tables both installations hold (`kept`): each column
 * whose fate gives it other values (revalues), and each field re-expressed in place, whose column is kept but whose
 * every row SET EXPRESSION computes again. The one reading of "this migration rewrites that column": a rule over a
 * query that reads one is checked again (heldBefore), and a stored table above its table is created again
 * (Differ.viewDropsOf), since a proof of the old values, and rows computed from them, no longer stand.
 */
const rewrittenColumns = (kept: ReadonlyMap<string, KeptTable>): ReadonlySet<StoredColumnKey> =>
	new Set(
		[...kept.values()].flatMap((k) => {
			const table = nameKey(k.create.table)
			return [...k.fates].flatMap(([column, fate]) =>
				revalues(fate) || k.changes.get(column)?.kind === "reexpressed"
					? [storedColumnKey(table, column)]
					: []
			)
		})
	)

/** A field's change in a table's changes (fieldChangesOf): every field both declarations hold has one. */
const changeOf = (changes: ReadonlyMap<string, FieldChange>, column: string): FieldChange => {
	const change = changes.get(column)
	if (change === undefined) {
		defect(`the field ${column} both declarations hold has a change`)
	}
	return change
}

/** The steps that change a field of `t` from `b` to `c` in place, by its change (fieldChange), `convert` converting the
 * column to its new type; a generated field re-expressed takes its new expression; a field rewritten is dropped and
 * added again by `add`; a field kept as it is takes none. The one reading for a field of a table both install but a
 * rewritten one, which changeField drops before the conversions. A conversion the reviewer's value makes is set aside
 * instead (InPlace setAside). Each alteration joins its table's one ALTER TABLE in Structure (Differ.alter), which
 * PostgreSQL runs pass by pass. */
const inPlace = (
	t: ObjectName,
	b: ColumnDef,
	c: ColumnDef,
	change: FieldChange,
	convert: (column: ColumnDef) => ColumnConversion,
	add: (column: ColumnDef) => AlterTableAction
): InPlace => {
	const altering = (a: AlterTableAction): Action => ({ kind: "alteration", table: t, actions: [a] })
	const steps = (list: ReadonlyArray<Action>): InPlace => ({ kind: "steps", steps: list })
	switch (change.kind) {
		case "kept":
			return steps([])
		case "converted": {
			const conversion = convert({ ...c, generated: { kind: "plain" } })
			if (conversion.kind === "placeholderRetype") {
				return { kind: "setAside", reason: conversion.reason }
			}
			return steps([altering(conversion)])
		}
		case "reexpressed":
			return steps([
				altering({ kind: "setExpression", column: c.name, generation: change.generation })
			])
		case "redrawn":
			return steps([])
		case "rewritten":
			return steps([altering({ kind: "dropColumn", column: b.name }), altering(add(c))])
	}
}

/** What a field's change in place drafts (inPlace): its steps, or, for a conversion the reviewer's value makes, its
 * setting aside (SetAside). */
type InPlace =
	| { readonly kind: "steps"; readonly steps: ReadonlyArray<Action> }
	| { readonly kind: "setAside"; readonly reason: RetypeReason }

/** The drop of a domain or a relation, which must find it. */
const dropObject = (
	v: Installed<AnyObject> & { readonly kind: "domain" | "table" | "storedTable" }
): SqlStatement => {
	const [object, name] =
		v.kind === "table"
			? (["TABLE", v.create.table] as const)
			: v.kind === "storedTable"
				? (["TABLE", v.create.name] as const)
				: (["DOMAIN", v.create.name] as const)
	return { kind: "drop", object, name, ifExists: false }
}

/** The PostgreSQL schema a schema object creates, its manifest identity's name. */
const schemaOf = (o: AnyObject): string => {
	const ident = parseIdent(o.ident)
	if (ident.kind !== "schema") {
		defect(`the schema object ${o.ident} is named as a schema`)
	}
	return ident.name
}

/** A constant's signature: its name and its parameters' types, none for a packed constant, which takes none. */
const constantName = (c: ConstantSignature): FunctionName => ({
	...c.name,
	args: c.params.map((p) => p.type)
})

/** The key of a table: the name its definition creates. */
const relationKey = (
	v: Installed<AnyObject> & { readonly kind: "table" | "storedTable" }
): NameKey => nameKey(v.kind === "table" ? v.create.table : v.create.name)

/** Each stored table's meaning a snapshot records, by the view's identifier (types.ts SnapshotRelation). */
const viewMeanings = (snapshot: InstallationState | SnapshotContent): ReadonlyMap<string, string> =>
	new Map(
		Object.values(snapshot.theory.relations).flatMap((r) =>
			r.kind === "derived" ? [[r.ident, r.meaning] as const] : []
		)
	)

/** The keys of every name qualified by one of the installation's level schemas `schemas` that a walk of the AST meets
 * (sql/transform.ts AstHooks): the relations, sequences and indexes it names, the types it casts to and the functions
 * it calls. */
const qualifiedNames = (
	walk: (hooks: AstHooks) => void,
	schemas: ReadonlySet<string>
): ReadonlySet<NameKey> => {
	const out = new Set<NameKey>()
	const add = (name: ObjectName): void => {
		if (schemas.has(name.schema)) {
			out.add(nameKey(name))
		}
	}
	walk({
		...identityHooks,
		objectName: (name) => {
			add(name)
			return name
		},
		typeRef: (type) => {
			if (type.kind === "named") {
				add(type)
			}
			return type
		},
		functionRef: (fn) => {
			add(fn)
			return fn
		}
	})
	return out
}

/** The kinds of object a stored table's definition reads: a relation, a function it calls, a type it casts to. */
const readable: ReadonlySet<string> = new Set(["table", "view", "function", "domain", "type"])

/** A target's stored table, the compile's, its definition beside its typed columns: never a record's shape or a crossed
 * record's, which only a previous installation holds. */
const compiledStored = (
	v: Installed<AnyObject> & { readonly kind: "storedTable" }
): CreateStoredTable =>
	v.create.kind === "createStoredTable"
		? v.create
		: defect("a target's stored table is the compile's, its definition beside its typed columns")

/** What each installed stored table reads, by table key: the previous snapshot's edges, and the relations its
 * definition names, a crossed record's own (snapshot/recorded.ts CrossedStoredTable), else the target's definition of
 * the table, whose meaning a kept table shares and which a table the target recreates or drops reads as well as any:
 * a record holds a stored table by its typed columns alone. A view's query names schema relations only as what it reads, and relations, types and
 * sequences share one namespace, so a qualified name in it is a relation it reads, a type it casts to, or neither; only
 * relation keys are ever looked up. */
const installedReads = (
	previous: InstallationState,
	target: SnapshotContent,
	after: ReadonlyMap<string, ReadonlyArray<string>>,
	schemas: ReadonlySet<string>
): ReadonlyMap<NameKey, ReadonlySet<NameKey>> => {
	/** Each stored table's definition the target holds, by its object's identity. */
	const definitions = new Map(
		target.manifest.objects.flatMap((o) => {
			const v = installed(o)
			return v.kind === "storedTable" ? [[o.ident, compiledStored(v).query] as const] : []
		})
	)
	const out = new Map<NameKey, Set<NameKey>>()
	const add = (view: NameKey, relation: NameKey): void => {
		if (view === relation) {
			return
		}
		const set = out.getOrInsertComputed(view, () => new Set<NameKey>())
		set.add(relation)
	}
	const storedTables = new Set(
		previous.manifest.objects.flatMap((o) => (o.kind === "storedTable" ? [o.ident] : []))
	)
	for (const e of recordedEdges(previous.manifest, after)) {
		const from = parseIdent(e.from)
		const to = parseIdent(e.to)
		if (storedTables.has(e.to) && to.kind === "table" && from.kind === "table") {
			add(nameKey(to), nameKey(from))
		}
	}
	for (const o of previous.manifest.objects) {
		const v = installed(o)
		if (v.kind !== "storedTable") {
			continue
		}
		const view = nameKey(v.create.name)
		out.getOrInsertComputed(view, () => new Set())
		const query = v.create.kind === "crossedStoredTable" ? v.create.query : definitions.get(o.ident)
		if (query !== undefined) {
			for (const name of qualifiedNames((hooks) => {
				transformSelect(query, hooks)
			}, schemas)) {
				add(view, name)
			}
		}
	}
	return out
}

/** The drops of an object built over a column (objects.ts builtOver), which a replacement of the column takes away, in
 * the drop order (dropOrder): the foreign keys and rule triggers first, then the keys and CHECKs, the indexes and the
 * law columns whose generation reads the column. */
const replacementDrops = (v: BuiltOver<AnyObject>["part"]): ReadonlyArray<Drop> => {
	switch (v.kind) {
		case "foreignKey":
		case "check":
		case "primaryKey":
		case "unique":
			return [
				{
					rank: dropOrder[v.kind],
					draft: actionOf(alterationStatement(v.table, [{ kind: "dropConstraint", name: v.name }]))
				}
			]
		case "index":
		case "uniqueIndex":
			return [
				{
					rank: dropOrder[v.kind],
					draft: actionOf({
						kind: "dropIndex",
						name: objectName(v.create.table.schema, v.create.name),
						concurrently: false,
						ifExists: false
					})
				}
			]
		case "lawTrigger":
			return [
				{
					rank: dropOrder.lawTrigger,
					draft: actionOf({
						kind: "dropTrigger",
						name: v.create.name,
						table: v.create.table,
						ifExists: false
					})
				}
			]
		case "lawColumn":
			return [
				{
					rank: dropOrder.lawColumn,
					draft: actionOf(alterationStatement(v.table, [{ kind: "dropColumn", column: v.column }]))
				}
			]
	}
}

const revokeOf = (g: Grant): Revoke => ({
	kind: "revoke",
	privileges: g.privileges,
	on: g.on,
	from: g.to
})

/** The grant a revoke takes back: its privileges, on its objects, to its grantees. */
const grantOf = (r: Revoke): Grant => ({
	kind: "grant",
	privileges: r.privileges,
	on: r.on,
	to: r.from
})

/**
 * The objects a GRANT may name that an installed object is (privileges.ts GrantObject): a table, the ledger, a role's
 * view and a stored table as a TABLE; a domain; a declared function's row type as a TYPE; every function,
 * constant and declared function by its name and argument types; a level's schema and a role's; none for any other.
 */
const grantObjectsOf = (v: Installed<AnyObject>): ReadonlyArray<GrantObject> => {
	switch (v.kind) {
		case "table":
		case "ledger":
		case "founding":
		case "judgeMarker":
			return [{ kind: "TABLE", name: v.create.table }]
		case "head":
		case "sessions":
			return [{ kind: "TABLE", name: v.create.table }]
		case "headStamp":
			return [{ kind: "FUNCTION", name: functionNameOf(v.stamp) }]
		case "view":
		case "storedTable":
			return [{ kind: "TABLE", name: v.create.name }]
		case "domain":
			return [{ kind: "DOMAIN", name: v.create.name }]
		case "rowType":
			return [{ kind: "TYPE", name: v.create.name }]
		case "declaredFunction":
			return [{ kind: "FUNCTION", name: functionNameOf(v.create) }]
		case "constant":
		case "refusalFunction":
		case "borrowFunction":
		case "clockNow":
		case "lockProtocol":
		case "clockMoved":
		case "snapshotGuard":
		case "sessionFunction":
		case "ruleJudge":
		case "lawFunction":
		case "immutableGuard":
		case "worldFunction":
			return [{ kind: "FUNCTION", name: functionNameOf(v.create) }]
		case "viewSchema":
			return [{ kind: "SCHEMA", name: v.create.name }]
		case "schema": {
			const ident = parseIdent(v.object.ident)
			return ident.kind === "schema" ? [{ kind: "SCHEMA", name: ident.name }] : []
		}
		case "index":
		case "uniqueIndex":
		case "immutableTrigger":
		case "lawTrigger":
		case "role":
		case "functionOwner":
		case "membership":
		case "privileges":
		case "policy":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
		case "secret":
		case "publication":
		case "decoder":
		case "lawColumn":
		case "primaryKey":
		case "unique":
		case "check":
		case "foreignKey":
		case "extension":
		case "validation":
			return []
	}
}

/** The revoke of a role's membership in its login. */
const revokeRoleOf = (g: GrantRole): SqlStatement => ({
	kind: "revokeRole",
	role: g.role,
	from: g.to
})

/** The roles' objects that hold no data and are created again whenever they change: views, world functions, policies. */
const worldKinds: ReadonlySet<PhysicalKind> = new Set(["view", "worldFunction", "policy"])

/**
 * Whether a role's object reads a previous object as it reads the target's: one whose statements print alike, what
 * PostgreSQL holds of it (recorded.ts samePrinted), so a world object whose compile states a proof of its rows where it
 * stated none is the same object, a stored table among them, recorded by its typed columns, which the migration
 * keeps while its meaning stands (Differ.keptViews) and takes away where it changes (Differ.viewDropsOf,
 * worldChangesOf's `beneath`), so a view over one is created again with its table alone; or a table
 * whose columns keep their names, types and collations, whose generations and constraints alone change. PostgreSQL
 * keeps every view, function and policy over a column a SET EXPRESSION re-expresses and a table whose CHECK is
 * replaced, and a column a migration converts or rebuilds takes the table beneath (worldChangesOf's `beneath`).
 */
const sameRead = (was: RecordedObject, now: ManifestObject): boolean => {
	if (samePrinted(was, now)) {
		return true
	}
	const [before] = was.ddl
	const [after] = now.ddl
	const columns = (
		s: Extract<RecordedStatement | SqlStatement, { readonly kind: "createTable" }>
	) => s.columns.map((c) => ({ name: c.name, type: c.type, collation: c.collation }))
	return (
		was.ddl.length === 1 &&
		now.ddl.length === 1 &&
		before?.kind === "createTable" &&
		after?.kind === "createTable" &&
		canonicalEquals(before.table, after.table) &&
		canonicalEquals(columns(before), columns(after))
	)
}

/** The roles' views, world functions and policies a migration drops at the start of Structure and creates again (in
 * Structure or in Publish, Differ.visit): each the target holds whose DDL changes, or that waits for an object the
 * migration changes (one whose DDL changes what they read, sameRead, one the previous manifest lacks, one the target lacks, or one `beneath`
 * names, which the migration takes away and builds again without changing its DDL: a
 * stored table it drops, an object it drops before replacing a column it is built over, a table it converts a
 * column of), read off the target's edges in install order, a world object waiting for every relation, type and
 * function its statements read (`readsOf`); and each the target no longer holds. PostgreSQL refuses to convert, drop or
 * rename what a view, a policy or a function body reads beneath it, so dropping them first leaves every structural
 * change free, and they hold nothing a drop could lose.
 *
 * A world object is identified by its own statement, as PostgreSQL holds it, and what it waits for, nothing else. What
 * its compile relies on of what it reads, a key it proves uniqueness by or a containment it proves existence by, is in
 * its statement where it changes what the statement says, a DISTINCT dropped or a join left out, and a proof that prints
 * nothing changes nothing PostgreSQL holds (sameRead); and PostgreSQL records no dependency of a view, policy or function on a foreign key
 * or a unique index, so a foreign key added, changed or dropped, or a stored table's key, takes nothing away
 * beneath it. A stored table whose keys change means something else and is created again (viewDropsOf), which
 * `beneath` names. */
const worldChangesOf = (
	previous: RecordedManifest,
	target: InstallationManifest<ManifestStatement>,
	beneath: ReadonlySet<string>
): { readonly drops: ReadonlySet<string>; readonly creates: ReadonlySet<string> } => {
	const before = new Map(previous.objects.map((o) => [o.ident, o]))
	const after = new Set(target.objects.map((o) => o.ident))
	const changed = new Set<string>(beneath)
	for (const o of target.objects) {
		const was = before.get(o.ident)
		if (was === undefined || !sameRead(was, o)) {
			changed.add(o.ident)
		}
	}
	for (const o of previous.objects) {
		if (!after.has(o.ident)) {
			changed.add(o.ident)
		}
	}
	const waitsFor = new Map<string, Array<string>>()
	for (const e of target.edges) {
		waitsFor.getOrInsertComputed(e.to, () => []).push(e.from)
	}
	const creates = new Set<string>()
	for (const o of target.objects) {
		if (!worldKinds.has(o.kind)) {
			continue
		}
		if (
			changed.has(o.ident) ||
			(waitsFor.get(o.ident) ?? []).some((from) => changed.has(from) || creates.has(from))
		) {
			creates.add(o.ident)
		}
	}
	const drops = new Set(
		previous.objects.flatMap((o) =>
			worldKinds.has(o.kind) && (!after.has(o.ident) || creates.has(o.ident)) ? [o.ident] : []
		)
	)
	return { drops, creates }
}

/** The pure diff: previous snapshot plus target snapshot state, producing a phased plan.
 *
 * The diff compares the two manifests object by object, by graph identity, and drafts each
 * object rule below into its slot. It never reads a catalog: the previous snapshot is what the
 * database holds. Objects are visited in the target's install order for what is created or changed and
 * in the previous snapshot's reverse order for what is removed, so every slot lists its statements in dependency order
 * and equal inputs draft byte-identical files. A migration is plain ordered SQL: what the target no longer has is
 * dropped in the same migration, and nothing outlives it.
 *
 * A relation "may hold rows" when the previous snapshot installed it; one this migration creates is empty, so its
 * constraints are declared valid and its indexes built by ordinary CREATE INDEX in a transaction. The
 * rules, with their slots:
 *
 * - Adding a field: ADD COLUMN ... NOT NULL DEFAULT with a marked placeholder, then DROP DEFAULT (structure).
 * - Removing a field: DROP COLUMN, at the end of Publish (publish.removed), after every statement that may still read
 *   it: the reviewer's data steps; a loss
 *   of its values, which the reviewer decides.
 * - Changing a field's type: the column is set aside (plan.ts SetAside), its new value the SQL the reviewer writes at a
 *   marked placeholder in its table's fill (structure.fill), or converted in place by its cast when the new type
 *   holds the old one's values (keepsValues: a pattern's domain for another pattern's, a domain added, removed or
 *   swapped for another over one base type), since a law's domain is its base type with a law: the cast keeps every
 *   value, and the new type's CHECK judges each as it runs, refusing a stored value with 23514. A roster's domain holds
 *   only its roster's handles, so a closed id or a set keeps its values only on the roster its own continues as
 *   (snapshot/build.ts rosterFates), and takes the placeholder when it moves to another or to or from an integer. What
 *   is built over the column, a constraint or an index, and the foreign keys referencing a key
 *   over it, is
 *   dropped first (structure.drop), since PostgreSQL would carry it across the conversion under its old definition or
 *   refuse the conversion under it, and is built again as the target declares it, as on a relation that may hold rows,
 *   but for a key, which is added again in the same Structure transaction right after the conversion, so it holds at
 *   every commit;
 *   the stored tables over the table are dropped and recreated.
 * - A generated field: its expression changed, SET EXPRESSION (structure), which recomputes every row; its writing
 *   changed between its caller and a generation, its type changed, or a field it reads converted in place, dropped
 *   (structure.drop, a loss the reviewer decides when its caller wrote it) and added again (structure).
 * - A roster's change: its codes are drafted before the compile (ir/codes.ts draftCodebook), from the codes of the one
 *   roster it continues (snapshot/build.ts rosterFates), so a handle keeps its
 *   code, a removed one leaves a hole, a new or re-added one takes the next code, and a declaration out of the codes'
 *   order is refused before anything is drafted. What changes is content-addressed constants, so a roster's change
 *   rides the rules for objects: its new names constant (and a set's `live`) is a new object, created in Setup; the
 *   roster's domain keeps its name and its CHECK is re-pointed at the new constant, dropped and added NOT VALID
 *   (structure), then validated (validate), which names every row still holding a removed handle's code, its fix a data
 *   step's; a set's domain over bit(n) is re-pointed the same way when the roster loses a handle, and when it grows a
 *   new domain over bit(n′) types the column, converted by its cast to bit(n′), which pads every stored set with zeros
 *   (structure); the views that read the old constant are dropped and created again (worldChangesOf); and the
 *   old constants and domains are dropped in Publish, RESTRICT, which fails naming any dependent the draft missed.
 * - A closed relation's rows: its constant is content-addressed, so a change is a new constant (Setup) and each table
 *   CHECK that reads it is re-pointed, NOT VALID (structure) then validated (validate), the old one dropped RESTRICT. A
 *   law that reads closed relations alone is discharged by the migration that states them: its violation query runs
 *   first in Setup, once the constants and the schema it names stand, raising with the law's identity when the rows
 *   break it (migrationChecks).
 * - Changing a domain predicate: the domain's one constraint replaced in place under its name, dropped and added NOT
 *   VALID (structure), then validated (validate). A text pattern's domain is named by its pattern, so changing a
 *   field's pattern changes its type to the new pattern's domain, which holds the old one's values: a conversion by
 *   its cast.
 * - Adding a key to a relation that may hold rows: its unique index built concurrently (indexes), which enforces it
 *   from then, then the constraint attached USING INDEX (publish), whose ACCESS EXCLUSIVE no long read runs under; a
 *   key with a range field is added directly in Publish, since PostgreSQL attaches only B-tree indexes. Changing a key
 *   builds the new index under a temporary name and swaps it in one statement.
 * - A key of a table both snapshots install that the migration removes or replaces under its name, over columns that
 *   are those of a key the target declares there: PostgreSQL binds a foreign key to the first unique index over its
 *   referenced columns and refuses that index's drop under it, so the key goes in Publish, once the target's keys are
 *   attached and before the foreign keys over those columns are added; the foreign keys that may be bound to it go
 *   before it and are added again after (replacedKey), NOT VALID, and validated in a transaction of their own
 *   (revalidate).
 * - Adding a row check or a containment to a relation that may hold rows: NOT VALID (structure), VALIDATE (validate);
 *   a containment that needs a key this migration attaches is added NOT VALID after it, in Publish, and validated in
 *   revalidate, enforced on every write from its addition.
 * - An installation's validation statements, the refined constants' casts to their domains: run in Publish when they
 *   are new or changed, as a pattern change changes the domain they cast to, or when a domain they cast to takes a new
 *   constraint, as a domain's predicate change does, so either validates the closed facts as well as the existing
 *   rows; removing them drops nothing.
 * - Adding a stored derived relation: its table WITH NO DATA, its primary key and its unique indexes (structure.views),
 *   filled by an INSERT of its definition's rows once every row it reads is written (structure.stored). Changing what a
 *   definition means, or its primary key, drops and recreates the table and every stored table above it that reads it,
 *   directly or through another, WITH NO DATA, with their indexes, and fills each bottom-up. A
 *   stored table the target no longer has that reads a recreated one cannot outlive it, so it is dropped first, here.
 * - Workload changes add indexes (indexes); an index no law or program
 *   justifies any longer is dropped.
 * - World changes: a login's or role's PostgreSQL role created, its grants replaced and its memberships granted or
 *   revoked, a removed one's revoked and its role dropped (publish). A whole view, a role's query views, world functions
 *   (filter functions and key probes) and policies hold no data, so each the migration changes, or that reads anything it changes or
 *   takes away and builds again (a table, a column converted in place, a stored table it
 *   drops, a relation whose keys or foreign keys it changes, a type, a function, another world object), is dropped at
 *   the start of Structure,
 *   before anything they read is converted or dropped; one the target no longer has is dropped there too
 *   (worldChangesOf). Each is created again
 *   at the end of Structure, in the same transaction, with its grants, when its role stands before the migration, so no
 *   committed state lacks a view or policy an existing role relies on; a role's the migration creates are created in
 *   Publish with the role. A
 *   schema of views is created in Publish and dropped at its end, and a table's row security enabled in Publish or
 *   disabled at its end. A login's rename is declared (`--rename @old=@new`) and carried out before the diff runs
 *   (declared.ts), its role renamed in place with its OID, password and grants, so the diff reads one login that
 *   stands; a login dropped, as declared, and another created are two roles, and the new one has no password until its
 *   operator sets one.
 * - Removing a law drops its native constraints in Publish.
 * - A rename is declared (`--rename`), and carried out before the diff runs (declared.ts): the previous snapshot is
 *   compared as it stands after it, so a renamed relation or field is changed in place like any other, a field whose
 *   type changes converted. Every drop of stored data, a relation with its rows, a field with its values or a roster's
 *   handle, is declared (`--drop`) and drafted as a statement; one no declaration names is refused. A schema's first
 *   migration beside schemas the configuration no longer lists starts the schema under the loss of their rows, a loss
 *   the reviewer decides (`LossDecision`): drafted commented, it runs only once the reviewer writes it in.
 * - A removed relation or domain whose name the target gives an object of the other kind is renamed aside first, in
 *   Setup, under a marker the reviewer confirms, and the diff starts from the previous snapshot as it is after that.
 *   PostgreSQL keeps a table's row type in the types' name space, so no order of statements could otherwise take the
 *   name while its holder stands, and a swap of names between the kinds has no order at all. */
export const diff = (input: DiffInput): Result.Result<MigrationPlan, CompileError> =>
	catchRefusal(() => new Differ(input).run())
