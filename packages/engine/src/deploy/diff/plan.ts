import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { Named } from "#compiler/core/errors.ts"
import type { DeclaredName } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { DeployPhase } from "#compiler/ir/products.ts"
import type {
	AlterTable,
	AlterTableAction,
	ColumnDef,
	CreateStoredTable,
	ObjectName,
	OperandSelect,
	SqlStatement,
	TableConstraint
} from "#compiler/sql/ast.ts"
import type { GenerationAnchor } from "#compiler/sql/generation.ts"

/** A declared rename, `--rename <from>=<to>`: its two sides of one kind, `kind`, `from` named as the previous snapshot
 * names it and `to` as the target does. */
export type Rename = {
	readonly [K in Named["kind"]]: {
		readonly kind: K
		readonly from: Extract<Named, { readonly kind: K }>
		readonly to: Extract<Named, { readonly kind: K }>
	}
}[Named["kind"]]

/** The rename of `from` to `to`: none where the two name names of other kinds, which no rename joins. */
export const renameOf = (from: Named, to: Named): Rename | undefined => {
	switch (from.kind) {
		case "relation":
			return to.kind === "relation" ? { kind: "relation", from, to } : undefined
		case "field":
			return to.kind === "field" ? { kind: "field", from, to } : undefined
		case "handle":
			return to.kind === "handle" ? { kind: "handle", from, to } : undefined
		case "login":
			return to.kind === "login" ? { kind: "login", from, to } : undefined
	}
}

/**
 * What a draft is told beside the schema: each rename and each drop its migration makes, in declaration order. Every
 * drop of stored state is declared, by one or the other, so nothing guesses whether a drop and an addition are one
 * rename: a handle renamed keeps its code, a relation and a login renamed keep their identities, and an undeclared drop
 * is refused, naming it.
 *
 * What is stored state, and so declared when it goes:
 * - a stored relation's rows, a field's values and a roster's live handle, whose code its stored values hold;
 * - a login: its PostgreSQL role holds what its operator gave it and no migration can give again, its password and
 *   whatever was granted to it outside grizzle. A login renamed is that role renamed in place (`ALTER ROLE ... RENAME
 *   TO`), so its OID, password, memberships and grants survive; a login that goes undeclared while another comes is
 *   refused, never read as one renamed.
 *
 * A name a declared rename takes from a name the previous snapshot holds is that name's end: the previous holder is
 * dropped, as declared, even where the target declares something of the same name. The rest holds no state of its
 * own: a derived relation, which its definition recomputes, a generated, drawn or accumulated field, which grizzle
 * draws again, and a role, whose PostgreSQL role, schema, views, policies and grants grizzle creates and grants whole.
 * A role is named by its own declared name, never by its login's, so a login's rename leaves its roles as they stand,
 * and their memberships in the login, which PostgreSQL holds by OID, follow the rename.
 */
export interface Declarations {
	readonly renames: ReadonlyArray<Rename>
	readonly drops: ReadonlyArray<Named>
	/**
	 * What the data steps a reviewer writes in the draft's Structure rewrite in place (`--writes`), each relation once by
	 * the name the target declares it by: the draft holds each foreign key whose referenced columns they write apart
	 * from the steps, dropped before them and added again after them in Structure's one transaction, so PostgreSQL's
	 * check of a referenced row's update, its planned RI query, runs for none of their rows, and the one validation of
	 * the foreign key's addition reads every row once (diff.ts takenByReplacement, Replacement `written`). A step that
	 * writes a referenced column it does not declare meets the foreign key as it stands, which holds it, at that query's
	 * cost.
	 */
	readonly writes: ReadonlyArray<DeclaredWrite>
}

/** A relation's fields a data step rewrites in place, as `--writes <Relation>(<field>, ...)` declares them. */
export interface DeclaredWrite {
	readonly relation: DeclaredName
	readonly fields: NonEmptyReadonlyArray<DeclaredName>
}

/** A table a data step is declared to write, and the columns of it it writes (declared.ts declaredWrites), as the
 * target installs them. */
export interface WrittenTable {
	readonly table: ObjectName
	readonly columns: ReadonlySet<string>
}

/** No rename, no drop and no write declared: a draft that declares nothing. */
export const noDeclarations: Declarations = Object.freeze({ renames: [], drops: [], writes: [] })

/** Where a drafted statement goes. Slots are ordered, and each names the file its steps go to (`slotFile`), which
 * consecutive slots naming one file share; `planFiles` numbers the files in slot order. Every file ends in its comments
 * slot (SlotsFile `comments`: setup.comments, structure.comments, indexes.comments, indexes.concurrent.comments,
 * validate.comments, publish.comments, revalidate.comments), the COMMENT of each object of the target whose last
 * creation or rename in the migration is a statement of the file (physical/install/comments.ts, diff.ts comments): in the
 * transaction that made the object, which holds it locked already, so a comment locks nothing past pg_description, where
 * a comment in a later transaction locked its object again; publish.comments holds too each comment the target changes
 * on an object the migration neither creates nor renames:
 *
 * - setup.drop, setup: the holders set aside (`asidesOf`), then the checks of the laws over closed relations alone,
 *   then extensions, new constants and new domains;
 * - structure.drop, structure, structure.backfill, structure.stored, structure.constraints, structure.worlds: the
 *   roles' views, world functions and policies the migration changes or removes, then recreated stored tables
 *   dropped top-down and what is built over a column converted in place dropped before its conversion, then new
 *   tables, each table's one
 *   alteration (its new columns, conversions by cast, set-aside columns, identities and law columns, and a new table's
 *   own constraints); then, when Structure holds a data step, every immutability guard of a table the previous
 *   installation guards dropped (physical/ddl/immutable.ts guardBracket, diff.ts unguard: DROP TRIGGER, which takes
 *   ACCESS EXCLUSIVE on each such table until the migration commits, where DISABLE TRIGGER took SHARE ROW EXCLUSIVE)
 *   and SET CONSTRAINTS ALL IMMEDIATE, after which every data
 *   step runs (diff.ts checkedAtOnce): the reviewer's UPDATE a placeholder column invites, written right after it, then
 *   each table's fill of its set-aside fields (Action fill), once every placeholder column of every table holds its
 *   value; then, once every table's fill has run, so every fill reads every old column it joins on, each table's
 *   set-aside fields settled (structure.settle: the old columns dropped, the set-aside ones renamed, their NOT NULL
 *   set); then new or recreated stored tables WITH NO DATA with their unique indexes, which
 *   read the fields as the fills leave them; then the backfill of the families new to stored rows (backfill.ts) and the
 *   DROP DEFAULT of each column it drew; then each of those stored relations filled (structure.stored), bottom-up in install
 *   order, once every row it reads is written, so no committed state holds a view the target declares unpopulated;
 *   then each head this migration creates or changes (structure.heads; physical/ddl/stamps.ts), a changed one dropped
 *   first, its table created and filled from its relation as every data step leaves it, and its stamp function; then
 *   each sealed unit's founding table it creates or changes (structure.foundings; physical/ddl/seal.ts), a changed one
 *   dropped first, created and filled from its members as every data step leaves them;
 *   then, when Structure holds a data step, the re-check it owes the judge (structure.recheck,
 *   physical/ddl/recheck.ts, diff.ts recheck): after a step a reviewer writes, each stored table over a closed
 *   relation made its definition's rows by one MERGE and each rule over a closed relation checked over every row;
 *   after the steps grizzle drafts alone, only the rules and stored tables that read a column they write; so a data
 *   step that deletes or rewrites a closed relation's rows against a rule is refused in its own transaction, naming
 *   the law;
 *   then each table's one alteration adding the
 *   constraints of tables that may hold rows, NOT VALID, after every value they read is drawn, and each dropped guard
 *   created again as the previous installation created it; and last the roles' changed
 *   views, world functions and policies created again with their grants, each whose role stands before the migration:
 *   in the one transaction that dropped them, so no committed state lacks one an existing role relies on;
 * - indexes: ordinary CREATE INDEX on relations this migration creates, which hold no row but a new stored table's,
 *   which only its fill writes and the build blocks no read of;
 * - indexes.concurrent: CREATE INDEX CONCURRENTLY on relations that may hold rows, each after dropping an invalid
 *   index a failed build left;
 * - validate, validate.retrigger: VALIDATE CONSTRAINT of the constraints Structure added NOT VALID, the rule judge's
 *   functions and triggers, and the checks of the laws it holds over every row, in one transaction that takes no lock
 *   that blocks a read, so the app reads every table while the checks read every row: a changed law trigger, which
 *   PostgreSQL drops under ACCESS EXCLUSIVE, is replaced last (validate.retrigger), its table locked SHARE ROW
 *   EXCLUSIVE where its trigger is created, so no write runs past the checks under the old one; the unique indexes
 *   Indexes built enforce their keys from then, so a check reads a table plainly under its key's proof before the
 *   key's constraint is attached;
 * - publish.attach, publish.references, publish, publish.drop, publish.roles, publish.worlds, publish.grants,
 *   publish.defaults, publish.removed, publish.validate: key constraints attached to their concurrently built indexes,
 *   with the keys they replace dropped and the foreign keys over those keys dropped before them, and the changed
 *   indexes swapped in; the foreign keys that reference those keys added NOT VALID; then the installation's validation statements (the refined constants' casts to their domains), the
 *   removed laws' native objects and constraints, the logins and roles, the roles' schemas, the views, world
 *   functions and policies of the roles this migration creates, and row security, the grants and memberships, the
 *   login defaults and PUBLIC revokes, every object the target no longer has, dropped in place: its indexes, roles and schemas of views,
 *   views, functions, stored tags, columns, tables and types, in that order; then each domain's VALIDATE
 *   CONSTRAINT, once every column the target no longer has is gone: PostgreSQL validates a domain over every column it
 *   types, and the rows of a column the migration drops do not outlive it (a removed handle's code in a dropped
 *   relation, which no data step converts), while the CHECK, added NOT VALID in Structure, has held every write since:
 *   every statement after Structure that takes ACCESS EXCLUSIVE is here but a changed law trigger's, in one short
 *   transaction that reads no rows but its constants';
 * - revalidate: VALIDATE CONSTRAINT of the foreign keys publish.references added NOT VALID, in a transaction of its own
 *   that blocks no read, each enforced on every write since its addition. */
export const slots = [
	"setup.drop",
	"setup",
	"setup.comments",
	"structure.drop",
	"structure",
	"structure.immediate",
	"structure.fill",
	"structure.settle",
	"structure.views",
	"structure.backfill",
	"structure.stored",
	"structure.heads",
	"structure.foundings",
	"structure.recheck",
	"structure.constraints",
	"structure.worlds",
	"structure.comments",
	"indexes",
	"indexes.comments",
	"indexes.concurrent",
	"indexes.concurrent.comments",
	"validate",
	"validate.retrigger",
	"validate.comments",
	"publish.attach",
	"publish.references",
	"publish",
	"publish.drop",
	"publish.roles",
	"publish.worlds",
	"publish.grants",
	"publish.defaults",
	"publish.removed",
	"publish.validate",
	"publish.comments",
	"revalidate",
	"revalidate.comments"
] as const
export type Slot = (typeof slots)[number]

/** The slots that alter each table once (Action alteration): every subcommand a slot drafts on one table is one ALTER
 * TABLE, at the place of the table's first, so PostgreSQL rewrites a table at most once for the whole Structure file,
 * however many columns a migration adds to it, converts or generates. Structure's drops and backfill alter no table
 * that way: a drop never rewrites, and the drops' order among tables is the foreign keys' (dropOrder); the backfill's
 * DROP DEFAULT is already one statement per table. */
export type TableSlot = Extract<Slot, "structure" | "structure.constraints">

export const isTableSlot = (slot: Slot): slot is TableSlot =>
	slot === "structure" || slot === "structure.constraints"

/** The slot that ends a file: the COMMENT of each object its statements create or rename, after every one of them. */
export type CommentSlot = Extract<Slot, `${string}.comments`>

/** A file of a phase holding its slots' steps, in one transaction or none, and the slot of its comments. */
export interface SlotsFile {
	readonly kind: "slots"
	readonly phase: DeployPhase
	readonly transaction: boolean
	readonly comments: CommentSlot
}

const slotsFile = (phase: DeployPhase, transaction: boolean, comments: CommentSlot): SlotsFile => ({
	kind: "slots",
	phase,
	transaction,
	comments
})
const setupFile = slotsFile("setup", true, "setup.comments")
const structureFile = slotsFile("structure", true, "structure.comments")
const indexesFile = slotsFile("indexes", true, "indexes.comments")
const concurrentIndexesFile = slotsFile("indexes", false, "indexes.concurrent.comments")
const validateFile = slotsFile("validate", true, "validate.comments")
const publishFile = slotsFile("publish", true, "publish.comments")
const revalidateFile = slotsFile("validate", true, "revalidate.comments")

/** The file each slot's steps go to. A slot exists only with its file, and its phase is its file's. */
export const slotFile: { readonly [S in Slot]: SlotsFile } = {
	"setup.drop": setupFile,
	setup: setupFile,
	"setup.comments": setupFile,
	"structure.drop": structureFile,
	structure: structureFile,
	"structure.immediate": structureFile,
	"structure.fill": structureFile,
	"structure.settle": structureFile,
	"structure.views": structureFile,
	"structure.backfill": structureFile,
	"structure.stored": structureFile,
	"structure.heads": structureFile,
	"structure.foundings": structureFile,
	"structure.recheck": structureFile,
	"structure.constraints": structureFile,
	"structure.worlds": structureFile,
	"structure.comments": structureFile,
	indexes: indexesFile,
	"indexes.comments": indexesFile,
	"indexes.concurrent": concurrentIndexesFile,
	"indexes.concurrent.comments": concurrentIndexesFile,
	validate: validateFile,
	"validate.retrigger": validateFile,
	"validate.comments": validateFile,
	"publish.attach": publishFile,
	"publish.references": publishFile,
	publish: publishFile,
	"publish.drop": publishFile,
	"publish.roles": publishFile,
	"publish.worlds": publishFile,
	"publish.grants": publishFile,
	"publish.defaults": publishFile,
	"publish.removed": publishFile,
	"publish.validate": publishFile,
	"publish.comments": publishFile,
	revalidate: revalidateFile,
	"revalidate.comments": revalidateFile
}

/** Whether `slot` is a comments slot: the one its file names (SlotsFile `comments`). */
export const isCommentSlot = (slot: Slot): slot is CommentSlot => slotFile[slot].comments === slot

/** Why no cast converts a column in place: `values`, the new type's values are other values; or `roster`, a value of one
 * side is a code, which names a handle only under its own roster and the conversion leaves that roster, so a cast would
 * read it as another handle or a bare number. */
export type RetypeReason = "values" | "roster"

/**
 * A field converted at the reviewer's value, set aside: a field whose type changes to one that holds other values, for
 * its `reason` (RetypeReason). No ALTER COLUMN ... TYPE ... USING converts it in place, since a USING expression reads
 * the row alone, its subqueries refused (PostgreSQL 19, src/backend/parser/parse_utilcmd.c 3678 transforms it as
 * EXPR_KIND_ALTER_COL_TRANSFORM, which transformSubLink refuses at src/backend/parser/parse_expr.c 1850-1851, "cannot
 * use subquery in transform expression"), and a re-pointed reference's value lies in its target's row, which a
 * placeholder column of the same migration may only now be filling. So its table's one alteration adds the column
 * `aside`, of `column`'s type with no NOT NULL and no default (catalog only), its table's fill (Action fill) sets it
 * once every placeholder column holds its value, then drops the field's column, renames `aside` into the field's name
 * and sets its NOT NULL. `column` is the field as the target declares it.
 */
export interface SetAside {
	readonly column: ColumnDef
	readonly aside: string
	readonly reason: RetypeReason
}

/**
 * The passes one ALTER TABLE runs its subcommands in, in order, each pass's subcommands in the order the statement lists
 * them (PostgreSQL 19, src/backend/commands/tablecmds.c: AlterTablePass at 153-169, run in order by
 * ATRewriteCatalogs at 5359-5410, a CommandCounterIncrement after each subcommand at 5752, so each sees the ones before
 * it): the drops, the type conversions, the added columns, the re-expressed generations, the re-added indexes and
 * constraints of the converted columns, the constraints as first examined, the columns' attributes, the keys, the
 * indexes, then the other constraints, identities and defaults, and the rest.
 */
export const alterTablePasses = [
	"drop",
	"alterType",
	"addColumn",
	"setExpression",
	"oldIndex",
	"oldConstraint",
	"addConstraint",
	"columnAttributes",
	"addIndexConstraint",
	"addIndex",
	"addOtherConstraint",
	"misc"
] as const
export type AlterTablePass = (typeof alterTablePasses)[number]

/** The pass an added constraint runs in, by its kind, as ATParseTransformCmd moves it on (tablecmds.c 5821-5854): a
 * key's or an exclusion's to the keys, a CHECK's or a foreign key's to the other constraints. */
const constraintPass: { readonly [K in TableConstraint["kind"]]: AlterTablePass } = {
	primaryKey: "addIndexConstraint",
	unique: "addIndexConstraint",
	exclude: "addIndexConstraint",
	check: "addOtherConstraint",
	foreignKey: "addOtherConstraint"
}

/** The pass a subcommand runs in (alterTablePasses): ATPrepCmd's (tablecmds.c 4991-5205), an added constraint's as
 * its constraint's (constraintPass). */
export const alterationPass = (a: AlterTableAction): AlterTablePass => {
	switch (a.kind) {
		case "dropColumn":
		case "dropConstraint":
		case "dropDefault":
			return "drop"
		case "alterColumnType":
			return "alterType"
		case "setNotNull":
			return "columnAttributes"
		case "addColumn":
		case "addColumnPlaceholder":
		case "addColumnDefault":
		case "addColumnUnchecked":
			return "addColumn"
		case "setExpression":
			return "setExpression"
		case "addConstraint":
			return constraintPass[a.constraint.kind]
		case "addConstraintUsingIndex":
			return "addIndexConstraint"
		case "validateConstraint":
		case "alterConstraintDeferral":
		case "enableRowSecurity":
		case "disableRowSecurity":
		case "replicaIdentity":
			return "misc"
	}
}

/** The one ALTER TABLE a table's alteration runs: its subcommands in its order. */
export const alterationStatement = (
	table: ObjectName,
	actions: NonEmptyReadonlyArray<AlterTableAction>
): AlterTable => ({ kind: "alterTable", table, actions })

/** The statements a table's alteration (Action `alteration`) runs, in order: its one ALTER TABLE
 * (alterationStatement), then, when it adds a column at a placeholder (sql/ast.ts addColumnPlaceholder), one ALTER
 * TABLE dropping each such column's DEFAULT in its order, after the reviewer's value. The one reading of what an
 * alteration runs: its draft's statements (draftedStatements), its file's (render/sql.ts) and its locks'
 * (deploy/locks/demand.ts). */
export const alterationStatements = (
	table: ObjectName,
	actions: NonEmptyReadonlyArray<AlterTableAction>
): NonEmptyReadonlyArray<AlterTable> => {
	const dropped = actions.flatMap((a) => (a.kind === "addColumnPlaceholder" ? [a.column.name] : []))
	const alteration = alterationStatement(table, actions)
	return isNonEmpty(dropped)
		? [
				alteration,
				alterationStatement(
					table,
					mapNonEmpty(dropped, (column) => ({ kind: "dropDefault", column }))
				)
			]
		: [alteration]
}

/** One drafted action:
 * - `statement`: one statement, audited and printed by `emit`;
 * - `alteration`: a table's one ALTER TABLE in a slot that alters each table once (TableSlot), its subcommands in
 *   PostgreSQL's pass order (alterationPass), so PostgreSQL rewrites the table at most once for all of them: in its one
 *   phase 3 (tablecmds.c ATRewriteTables at 5896, the rewrite at 5945-6069, fired once per table at 6022), which also
 *   checks every CHECK the statement adds (ATRewriteTable at 6252-6253); then one DROP DEFAULT of each placeholder column (sql/ast.ts addColumnPlaceholder),
 *   after the reviewer's optional UPDATE;
 * - `fill`: a table's fill of its set-aside fields (SetAside), in structure.fill, after every table's alteration: one
 *   UPDATE setting each set-aside column to the reviewer's value at its placeholder, under a marker each, the row aliased
 *   "t" and each old column still under its field's name, the last value free to be followed by the FROM and WHERE the
 *   values join; where no set-aside field feeds a stored generated column, the table's anchor assigned its own value
 *   comes first, so PostgreSQL builds the table's generation expressions once, not for every row (sql/generation.ts).
 *   Its settling, in structure.settle after every table's fill, is statements (diff.ts fillSteps): the
 *   fields' old columns dropped, each set-aside column renamed into its field's name, one ALTER TABLE setting each
 *   field's NOT NULL and the NOT NULL of every generated column over one;
 * - `violation`: the full violation query of a law the migration discharges once, which raises with the law's identity
 *   when it has a row;
 * - `zones`: a zone roster's handles (closed.zones), each read as a time zone by the server, so a handle its tzdata
 *   lacks refuses the migration before anything changes (render/sql.ts zoneCheck);
 */
export type Action =
	| { readonly kind: "statement"; readonly statement: SqlStatement }
	| {
			readonly kind: "alteration"
			readonly table: ObjectName
			readonly actions: NonEmptyReadonlyArray<AlterTableAction>
	  }
	| {
			readonly kind: "fill"
			readonly table: ObjectName
			readonly fields: NonEmptyReadonlyArray<SetAside>
			readonly anchor: GenerationAnchor | undefined
	  }
	| { readonly kind: "violation"; readonly law: LawId; readonly query: OperandSelect }
	| {
			readonly kind: "zones"
			readonly roster: string
			readonly zones: NonEmptyReadonlyArray<string>
	  }

/** A column's conversion to a new type: in place by its cast, when the new type holds the old one's values (its domains
 * read through, the two are one base type under one collation, so the cast keeps every value and only the laws its
 * domains carry change, which judge the stored values as it runs); otherwise by the value the reviewer writes, set
 * aside (`placeholderRetype`, SetAside). */
export type ColumnConversion =
	| Extract<AlterTableAction, { readonly kind: "alterColumnType" }>
	| { readonly kind: "placeholderRetype"; readonly reason: RetypeReason }

/** A schema the migrations directory holds that the configuration no longer lists: its PostgreSQL schema and its
 * directory, as the command line names it. */
export interface AbandonedSchema {
	readonly schema: string
	readonly directory: string
}

/** A statement that loses stored data, which only the reviewer may decide: drafted commented under its marker, so it
 * runs only once the reviewer writes it in. Until then, the loss is unresolved, and `grizzle check` and `grizzle
 * migrate` refuse the folder (`lossDecisions`). The one loss no declaration names: when a schema's first migration
 * starts it empty (`schema`, `statement` its CREATE SCHEMA) while the migrations directory holds schemas the
 * configuration no longer lists (`abandoned`; a schema renamed in code is a new PostgreSQL schema), their rows, left
 * where they are and never migrated again. Every other drop is declared. */
export interface LossDecision {
	readonly kind: "loss"
	readonly schema: string
	readonly abandoned: NonEmptyReadonlyArray<AbandonedSchema>
	readonly statement: SqlStatement
}

/** Drafted statements the reviewer confirms under one marker, with no other way drafted: one decision, so the files
 * keep them all, as drafted, or none of them. */
export interface Confirm {
	readonly kind: "confirm"
	readonly note: string
	readonly instruction: string
	readonly keep: NonEmptyReadonlyArray<SqlStatement>
}

/** One drafted step's content: an action, a loss decision, or a confirmed group. */
export type Draft = Action | LossDecision | Confirm

/** A drafted step in its slot. */
export interface Step {
	readonly slot: Slot
	readonly draft: Draft
}

/**
 * An index a migration builds under a temporary name (diff.ts swapName) before it swaps it in for the target's object
 * `of` on the table `table` of the schema `schema`: a refusal of its build, such as a key's over stored rows that
 * repeat it, reports `name` as its constraint, which the folder's laws read as the law of `of` (render/generate.ts
 * folderLaws). Until the swap, `of` names the previous installation's index of that name, of the previous definition,
 * so no data step reads through it (render/advise.ts stepReads).
 */
export interface Swap {
	readonly schema: string
	readonly table: string
	readonly name: string
	readonly of: string
}

/** A migration plan: what the diff of two snapshots drafts, slot by slot, before the phases group it into files; every
 * index it builds under a temporary name, in the order the diff mints their names; and the views it keeps. */
export interface MigrationPlan {
	readonly steps: ReadonlyArray<Step>
	readonly swaps: ReadonlyArray<Swap>
	readonly keptViews: ReadonlyArray<KeptView>
}

/** A stored table a migration keeps, by its object's identity, with the definition it was installed with
 * (diff.ts keptViews). */
export interface KeptView {
	readonly ident: string
	readonly create: CreateStoredTable
}

/** The statements a drafted step runs, a loss's among them, which runs once its reviewer writes it in, and an
 * alteration's (alterationStatements); none for a fill, a law's violation report or a roster's zones, which create
 * nothing. */
export const draftedStatements = (draft: Draft): ReadonlyArray<SqlStatement> => {
	switch (draft.kind) {
		case "statement":
		case "loss":
			return [draft.statement]
		case "confirm":
			return draft.keep
		case "alteration":
			return alterationStatements(draft.table, draft.actions)
		case "fill":
		case "violation":
		case "zones":
			return []
	}
}
