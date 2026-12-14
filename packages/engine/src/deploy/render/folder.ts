import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { isAsciiDigit, isAsciiDigits } from "@bjornpagen/grizzle-text/text"
import { nominal } from "#compiler/core/brand.ts"
import { catchRefusal, everyProperty, unwrap } from "#compiler/core/canonical.ts"
import {
	type CompileError,
	malformedArtifact,
	type Named,
	resourceBound,
	unsupportedMigration
} from "#compiler/core/errors.ts"
import { sealAt } from "#compiler/core/fingerprint.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import type { Formatted } from "#compiler/core/formatted.ts"
import type { DeclaredName } from "#compiler/core/identity.ts"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import { int4Max } from "#compiler/core/integers.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareNumbers, mapInput } from "#compiler/core/order.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { Declarations, DeclaredWrite, Rename } from "#compiler/deploy/diff/plan.ts"
import { fileNameMaxBytes, folderSeparator } from "#compiler/deploy/ledger/layout.ts"
import {
	fitsFileName,
	type FolderOrdinal,
	splitFolderName
} from "#compiler/deploy/ledger/ordinal.ts"
import {
	holdsPlaceholder,
	isWords,
	recordsDigest,
	reviewerRecheckMarker,
	type StatementDigest,
	type StatementToken,
	statementDigest,
	statementTokens,
	writtenAs
} from "#compiler/deploy/render/markers.ts"
import { writeJsonText } from "#compiler/deploy/snapshot/read.ts"
import { decodeFormatted } from "#compiler/ir/format-codec.ts"
import type { FolderConstraintLaws } from "#compiler/ir/products.ts"

export const metaFileName = "meta.json"

declare const migrationNameBrand: unique symbol

/**
 * A migration folder's name after its ordinal: lowercase ASCII letters and digits in words joined by `_` or `-`, one
 * byte each; the folder's whole name holds it within one file name (folderName). Minted only here: by parseMigrationName, from the name `--name` gives, and by
 * changeMigrationName, initMigrationName and updateMigrationName, for a name derived from the change
 * (render/naming.ts derivedMigrationName).
 */
export type MigrationName = string & { readonly [migrationNameBrand]: true }

const migrationName = nominal<string, MigrationName>()

/** How a drafted folder is named: by the name `--name` gives, or by one derived from the change. */
export type FolderNaming =
	| { readonly kind: "named"; readonly name: MigrationName }
	| { readonly kind: "derived" }

/** One step of a drafted file, every statement in its place, each statement by `S`:
 * - `statement`: a drafted statement, the reviewer's to keep, edit or fill, by its text as the file spells it from its
 *   first token: one that holds a placeholder, which a written statement fills by any value (markers.ts writtenAs), as
 *   generate records it;
 * - `digest`: any other drafted statement by the digest of its tokens (markers.ts statementDigest), which a written
 *   statement's tokens give, under the encoding its folder was drafted under, exactly when it is written as drafted
 *   (markers.ts recordsDigest);
 * - `confirm`: statements kept whole or removed whole, by their texts.
 *
 * Every reader of a statement's text keeps it: a confirmed one, which a review decides by keeping, and one a reviewer
 * fills. Every other is recorded by its digest alone (provedRecord). meta.json
 * records each statement by its text (MetaStep); its readers read each text once (ReadStep). */
type Step<S> =
	| { readonly kind: "statement"; readonly statement: S }
	| { readonly kind: "digest"; readonly digest: StatementDigest }
	| { readonly kind: "confirm"; readonly statements: NonEmptyReadonlyArray<S> }

/** What a recorded loss loses, by printed name: the rows of the abandoned schemas a schema's first migration leaves
 * behind, each with its directory. */
interface MetaLosses {
	readonly schema: string
	readonly abandoned: NonEmptyReadonlyArray<{
		readonly schema: string
		readonly directory: string
	}>
}

/**
 * A step as meta.json records it (Step), each statement by its text; or `loss`, a statement that loses stored data no
 * declaration names, with what it loses. meta.json's shape is fixed (core/format-version.ts recordShapes `meta`), so it
 * keeps the loss a folder of an earlier draft records; this grizzle drafts none (DraftedStep), and reads one as the
 * statement it records by its text (decisionRecord), written in or left out as the file says.
 */
export type MetaStep =
	| Step<string>
	| { readonly kind: "loss"; readonly loses: MetaLosses; readonly statement: string }

/** One step of a drafted file as generate drafts it, every statement by its text as the file spells it from its first
 * token, a `statement` holding a placeholder or none: what generate proves its decision record over (provedRecord),
 * before meta.json records it (MetaStep). */
export type DraftedStep = Exclude<MetaStep, { readonly kind: "digest" | "loss" }>

/**
 * A drafted file's steps, in draft order; its lock demand: the most objects one transaction of it holds locked as
 * drafted, the runner's ledger fence and rows among them, counted from its drafted statements (deploy/locks/demand.ts
 * fileLockSets), which `grizzle migrate` holds the server's lock table to before it runs anything, of a file its
 * record holds as written (RecordedStanding `asWritten`); and the plan advice its transaction runs under, its data
 * steps' (render/advise.ts), the text `grizzle migrate` sets as the transaction's first statement (RecordedStanding),
 * empty for a file of none. Its steps are meta.json's (MetaStep), or generate's every text (DraftedStep).
 */
interface FileRecord<S> {
	readonly name: string
	readonly steps: ReadonlyArray<S>
	readonly locks: number
	readonly advice: string
}

/** A drafted file as meta.json records it (MetaStep). */
export type MetaFile = FileRecord<MetaStep>

/** A drafted file as generate drafts it, every statement by its text (DraftedStep). */
export type DraftedFile = FileRecord<DraftedStep>

/**
 * The laws a refusal of a folder's statements names, as `grizzle generate` records them in its meta.json once, where it
 * drafts the folder, since `grizzle migrate` compiles nothing and holds only the last folder's snapshot: the PostgreSQL
 * schema of every level the folder's target installs, which a refused constraint's reported owner must lie in, and the
 * law of every constraint the folder builds, under its owner, by each name it builds it under: the target snapshot's
 * constraint-to-law map, each entry under its own name and under every name the diff builds an index under before it
 * swaps it in for the entry's constraint (diff/plan.ts Swap; generate.ts folderLaws). A custom migration builds nothing,
 * so its laws are its snapshot's.
 */
export interface FolderLaws {
	readonly schemas: ReadonlyArray<string>
	readonly constraintToLaw: FolderConstraintLaws
}

interface MetaFields {
	/** The declared schema name and its PostgreSQL schema. */
	readonly schemaName: string
	readonly schema: string
	readonly laws: FolderLaws
}

/** The snapshot a drafted folder starts from, `source`, and the one it reaches, `target`. */
interface DraftedPath {
	readonly source: SchemaFingerprint
	readonly target: SchemaFingerprint
}

declare const recordedFilesBrand: unique symbol

/** A drafted folder's files as meta.json records them (MetaFile), their decision record proved readable: minted only
 * where generate proves it (provedRecord), and trusted where a sealed meta.json is read (decodeMeta), its seal carrying
 * the proof. */
export type RecordedFiles = ReadonlyArray<MetaFile> & { readonly [recordedFilesBrand]: true }

const recordedFiles = nominal<ReadonlyArray<MetaFile>, RecordedFiles>()

/**
 * A name meta.json records a declaration speaking of: a relation, a field of one, a roster's handle or a login, the
 * names a draft's `--rename` and `--drop` spoke of when meta.json's shape was fixed (core/format-version.ts
 * recordShapes `meta`). Its own type, never the declarations' Named, so a name a declaration comes to speak of (a level)
 * moves no recorded shape: what meta.json does not record, the folder's own files and the snapshot state.
 */
type MetaNamed =
	| { readonly kind: "relation"; readonly relation: DeclaredName }
	| { readonly kind: "field"; readonly relation: DeclaredName; readonly field: DeclaredName }
	| { readonly kind: "handle"; readonly roster: DeclaredName; readonly handle: string }
	| { readonly kind: "login"; readonly login: DeclaredName }

/** A rename meta.json records: two MetaNamed of one kind. */
type MetaRename = {
	readonly [K in MetaNamed["kind"]]: {
		readonly kind: K
		readonly from: Extract<MetaNamed, { readonly kind: K }>
		readonly to: Extract<MetaNamed, { readonly kind: K }>
	}
}[MetaNamed["kind"]]

/** A draft's declarations as meta.json records them (metaDeclarationsOf): its renames and drops of MetaNamed, and its
 * writes. */
export interface MetaDeclarations {
	readonly renames: ReadonlyArray<MetaRename>
	readonly drops: ReadonlyArray<MetaNamed>
	readonly writes: ReadonlyArray<DeclaredWrite>
}

/**
 * A declaration's name as meta.json records it (MetaNamed): a relation, a field, a roster's handle or a login as
 * itself; a level or a retired crossing object, nothing, since the crossing folder's own statements carry a level's
 * rename and a retired object's drop. Exhaustive over Named,
 * so a name a declaration comes to speak of is decided here, at compile time, never dropped from meta.json unseen.
 */
const metaNamedOf = (n: Named): ReadonlyArray<MetaNamed> => {
	switch (n.kind) {
		case "relation":
		case "field":
		case "handle":
		case "login":
			return [n]
		case "level":
		case "retired":
			return []
	}
}

/** A declaration's rename as meta.json records it (MetaRename), by the kind of what it renames as metaNamedOf
 * decides it. */
const metaRenameOf = (rename: Rename): ReadonlyArray<MetaRename> => {
	switch (rename.kind) {
		case "relation":
		case "field":
		case "handle":
		case "login":
			return [rename]
		case "level":
		case "retired":
			return []
	}
}

/**
 * A draft's declarations as meta.json records them: every rename and drop as metaNamedOf and metaRenameOf decide it,
 * and its writes. A level's rename is recorded nowhere in meta.json: the folder's own statements carry it, and every
 * new fact is derived from the snapshot and the folder's files.
 */
export const metaDeclarationsOf = (declared: Declarations): MetaDeclarations => ({
	renames: declared.renames.flatMap(metaRenameOf),
	drops: declared.drops.flatMap(metaNamedOf),
	writes: declared.writes
})

/** What a folder the generator drafted was drafted under, as `--rename`, `--drop` and `--writes` declared them,
 * `declared`: `{ renames, drops, writes }`, each list empty where its flag was not given (MetaDeclarations). */
interface DraftedFields extends MetaFields, DraftedPath {
	readonly kind: "drafted"
	readonly declared: MetaDeclarations
}

/** The meta of a folder the generator drafted: what it was drafted under (DraftedFields), and its decision record,
 * every drafted statement of every file in its place in the draft, so each statement's owner is its position, each a
 * decision's or one holding a placeholder by its text and every other by its digest (MetaStep), as generate proved and
 * recorded it (RecordedFiles). */
export interface DraftedMeta extends DraftedFields {
	readonly files: RecordedFiles
}

/** The meta of a custom migration, for hand-written data steps: the one snapshot it starts from and reaches. */
export interface CustomMeta extends MetaFields {
	readonly kind: "custom"
	readonly snapshot: SchemaFingerprint
}

/** The snapshot a folder's migration starts from: a drafted folder's source, a custom one's snapshot. */
export const metaSource = (meta: MigrationMeta | ReadMeta): SchemaFingerprint => {
	switch (meta.kind) {
		case "drafted":
			return meta.source
		case "custom":
			return meta.snapshot
	}
}

/** The snapshot a folder's migration reaches: a drafted folder's target, a custom one's snapshot. */
export const metaTarget = (meta: MigrationMeta | ReadMeta): SchemaFingerprint => {
	switch (meta.kind) {
		case "drafted":
			return meta.target
		case "custom":
			return meta.snapshot
	}
}

export type MigrationMeta = DraftedMeta | CustomMeta

/** A statement by its text: as the file spells it from its first token, and its tokens, read once (statementTokens). */
export interface Spelled {
	readonly text: string
	readonly tokens: ReadonlyArray<StatementToken>
}

const spell = (text: string): Spelled => ({ text, tokens: statementTokens(text) })

/** A step of the record, read (Step): each statement recorded by its text read once (Spelled), a digest as recorded. */
type ReadStep = Step<Spelled>

/** The step `s` with each statement of it `f`'s, a digest as it is. */
const mapStep = <A, B>(s: Step<A>, f: (statement: A) => B): Step<B> => {
	switch (s.kind) {
		case "statement":
			return { kind: "statement", statement: f(s.statement) }
		case "digest":
			return s
		case "confirm":
			return { kind: "confirm", statements: mapNonEmpty(s.statements, (x) => f(x)) }
	}
}

interface RecordBody {
	readonly files: ReadonlyArray<FileRecord<ReadStep>>
}

declare const decisionRecordBrand: unique symbol

/** A drafted folder's decisions, as generate proves them (provedRecord) and as its meta.json's record reads
 * (decisionRecord), which the seal carries the proof of since: every statement whose presence decides something, a
 * confirmed statement, is written unlike every other recorded statement, so a review's text
 * tells each decision apart. */
export type DecisionRecord = RecordBody & { readonly [decisionRecordBrand]: true }

const proved = nominal<RecordBody, DecisionRecord>()

/** Where a drafted statement stands in its file: a statement, the reviewer's to keep, edit or fill; or a confirmed one,
 * which decides something by its presence. */
type SiteRole = "statement" | "confirm"

/** Each role as a refusal names a statement of it. */
const roleText: { readonly [R in SiteRole]: string } = {
	statement: "a statement",
	confirm: "a confirmed statement"
}

/** A drafted statement read once (Spelled): one holding a placeholder, a template a written statement fills by any
 * value (writtenAs), or one holding none, concrete, with its tokens' digest (statementDigest), refused where it has
 * none, which a written statement's tokens give exactly when it is written as drafted. */
type DraftedStatement =
	| { readonly shape: "template"; readonly spelled: Spelled }
	| { readonly shape: "concrete"; readonly spelled: Spelled; readonly digest: StatementDigest }

/** A drafted statement whose presence decides something: a concrete one (DraftedStatement), as every decision the diff
 * drafts is, a confirmed group its aside renames (deploy/diff/diff.ts). */
type Decision = Extract<DraftedStatement, { readonly shape: "concrete" }>

/** A drafted statement's text read once (DraftedStatement): its tokens, and its digest where it holds no placeholder. */
const draftedStatement = (text: string): DraftedStatement => {
	const spelled = spell(text)
	return holdsPlaceholder(spelled.tokens)
		? { shape: "template", spelled }
		: { shape: "concrete", spelled, digest: unwrap(statementDigest(spelled.tokens)) }
}

/** A decision's statement read once (Decision): one holding a placeholder is the generator's defect, since a review
 * decides by writing the statement in, and a placeholder filled would let another statement read as it. */
const decidingStatement = (text: string): Decision => {
	const statement = draftedStatement(text)
	if (statement.shape === "template") {
		return defect(
			`a decision's statement, a confirmed one, holds no placeholder: ${text} holds one`
		)
	}
	return statement
}

/** A drafted step read once: each statement classified (DraftedStatement), a decision's as one (Decision). */
type ClassifiedStep =
	| { readonly kind: "statement"; readonly statement: DraftedStatement }
	| { readonly kind: "confirm"; readonly statements: NonEmptyReadonlyArray<Decision> }

/** A drafted step read once (ClassifiedStep). */
const classifiedStep = (s: DraftedStep): ClassifiedStep => {
	switch (s.kind) {
		case "statement":
			return { kind: "statement", statement: draftedStatement(s.statement) }
		case "confirm":
			return { kind: "confirm", statements: mapNonEmpty(s.statements, decidingStatement) }
	}
}

/** A drafted file read once, each step classified (ClassifiedStep). */
const classifiedFile = (f: DraftedFile): FileRecord<ClassifiedStep> => ({
	name: f.name,
	steps: f.steps.map(classifiedStep),
	locks: f.locks,
	advice: f.advice
})

/** A drafted statement where it stands: its file, its role (SiteRole), and the statement, a decision's a Decision. */
type Site =
	| { readonly file: string; readonly role: "statement"; readonly statement: DraftedStatement }
	| { readonly file: string; readonly role: "confirm"; readonly statement: Decision }

/** A site whose statement decides something. */
type DecidingSite = Extract<Site, { readonly role: "confirm" }>

/** A drafted step's statements where they stand in the file `file` (Site). */
const stepSites = (file: string, s: ClassifiedStep): ReadonlyArray<Site> => {
	switch (s.kind) {
		case "statement":
			return [{ file, role: "statement", statement: s.statement }]
		case "confirm":
			return s.statements.map((statement): Site => ({ file, role: "confirm", statement }))
	}
}

/** Every drafted statement of a file where it stands (Site). */
const fileSites = (f: FileRecord<ClassifiedStep>): ReadonlyArray<Site> =>
	f.steps.flatMap((s) => stepSites(f.name, s))

/** Whether a review that writes the decision `d` in may have written `other` in its place: `other` holding no
 * placeholder by its digest, the decision's exactly when their tokens are one; one holding a placeholder where the
 * decision fills it (writtenAs). A decision holds none, so no statement fills it but its own tokens. */
const spelledAlike = (d: Decision, other: DraftedStatement): boolean =>
	other.shape === "concrete"
		? other.digest === d.digest
		: writtenAs(other.spelled.tokens, d.spelled.tokens)

/** Why a record is unreadable: a statement deciding something, `decided`, and another, `other`, that a review cannot
 * tell apart from it. */
interface Indistinct {
	readonly decided: DecidingSite
	readonly other: Site
}

/** A decision record that does not read, as the draft's refusal: two decisions spelled alike, which a review cannot
 * tell apart. */
const recordRefusal = ({ decided, other }: Indistinct): CompileError =>
	unsupportedMigration(SourceLoc("grizzle generate", []), {
		kind: "decisionsAlike",
		decided: { role: roleText[decided.role], file: decided.file },
		other: { role: roleText[other.role], file: other.file },
		spelled: decided.statement.spelled.text
	})

/** Every statement whose presence decides something is spelled unlike every other drafted statement (spelledAlike);
 * the first deciding one, in draft order, and the first other statement that is not. */
const indistinct = (sites: ReadonlyArray<Site>): Indistinct | undefined => {
	for (const d of sites) {
		if (d.role === "statement") {
			continue
		}
		const other = sites.find((s) => s !== d && spelledAlike(d.statement, s.statement))
		if (other !== undefined) {
			return { decided: d, other }
		}
	}
	return undefined
}

/** A drafted step as the record holds it (ReadStep): a statement holding a placeholder, and every decision's, by its
 * text read once; any other statement by its tokens' digest. */
const recordedStep = (s: ClassifiedStep): ReadStep => {
	switch (s.kind) {
		case "statement":
			return s.statement.shape === "template"
				? { kind: "statement", statement: s.statement.spelled }
				: { kind: "digest", digest: s.statement.digest }
		case "confirm":
			return { kind: "confirm", statements: mapNonEmpty(s.statements, (x) => x.spelled) }
	}
}

/** A draft's record, proved (provedRecord): its files as meta.json records them, and its decisions as its readers
 * read them, of the one reading of every drafted statement. */
export interface ProvedRecord {
	readonly files: RecordedFiles
	readonly record: DecisionRecord
}

/** The one constructor of meta.json's record, which `grizzle generate` drafts it through: every drafted statement read
 * once (classifiedFile), its tokens and, holding no placeholder, its digest, a decision's holding none (Decision); the
 * record's proof (DecisionRecord) checked over every statement, a draft whose record breaks it refused, naming the first
 * pair of statements a review cannot tell apart (indistinct); then, of that one reading, the record (recordedStep), each
 * statement that is no decision's and holds no placeholder by its digest, and the files as meta.json records them
 * (RecordedFiles), each statement the record holds by its text. The seal of the meta that holds them carries the proof
 * to every reader (writeMeta, readMeta), which reads the record without proving it again (decisionRecord). */
export const provedRecord = (
	files: ReadonlyArray<DraftedFile>
): Result.Result<ProvedRecord, CompileError> =>
	Result.flatMap(
		catchRefusal(() => files.map(classifiedFile)),
		(classified) => {
			const fault = indistinct(classified.flatMap(fileSites))
			if (fault !== undefined) {
				return Result.err(recordRefusal(fault))
			}
			const read = classified.map((f): FileRecord<ReadStep> => ({
				name: f.name,
				steps: f.steps.map(recordedStep),
				locks: f.locks,
				advice: f.advice
			}))
			return Result.ok({
				files: recordedFiles(
					read.map((f): MetaFile => ({
						name: f.name,
						steps: f.steps.map((s) => mapStep(s, (x) => x.text)),
						locks: f.locks,
						advice: f.advice
					}))
				),
				record: proved({ files: read })
			})
		}
	)

/** The decision record of a meta.json's files, which `grizzle check` and `grizzle migrate` read it through (readMeta):
 * each statement recorded by its text read once, each digest as recorded. Its proof (DecisionRecord) is no check of
 * this reading: generate proved it over every drafted statement's text where it recorded the files (RecordedFiles), and
 * the meta's seal carries it, since a meta.json is read only once its seal holds (decodeMeta). */
const decisionRecord = (files: RecordedFiles): DecisionRecord =>
	proved({
		files: files.map((f) => ({
			name: f.name,
			steps: f.steps.map((s): ReadStep =>
				s.kind === "loss" ? { kind: "statement", statement: spell(s.statement) } : mapStep(s, spell)
			),
			locks: f.locks,
			advice: f.advice
		}))
	})

/** A recorded statement as a written one is held to: by its text read once (Spelled), or by its tokens' digest. */
type RecordedStatement =
	| { readonly kind: "spelled"; readonly spelled: Spelled }
	| { readonly kind: "digest"; readonly digest: StatementDigest }

/** Every statement a recorded step holds, in its place. */
const stepStatements = (s: ReadStep): ReadonlyArray<RecordedStatement> => {
	switch (s.kind) {
		case "statement":
			return [{ kind: "spelled", spelled: s.statement }]
		case "digest":
			return [s]
		case "confirm":
			return s.statements.map((x) => ({ kind: "spelled", spelled: x }))
	}
}

/** Whether a written statement, by its tokens, is the recorded one: written as its text (writtenAs: a placeholder
 * filled by any value), or, recorded by its digest, of tokens whose digest it is under an encoding meta.json records
 * digests under (markers.ts recordsDigest), which for a statement holding no placeholder is writtenAs exactly. */
const writtenAsRecorded = (
	recorded: RecordedStatement,
	written: ReadonlyArray<StatementToken>
): boolean => {
	switch (recorded.kind) {
		case "spelled":
			return writtenAs(recorded.spelled.tokens, written)
		case "digest":
			return recordsDigest(recorded.digest, written)
	}
}

/**
 * How a file runs: as one transaction (`transaction`), or each statement alone (`apart`), as the file's first line says
 * (render/markers.ts isNoTransaction).
 */
export type FileMode = "transaction" | "apart"

/**
 * Who wrote a statement of a drafted file, as its record stands in it, and so what the runner runs it under
 * (adapter/migrate/apply.ts fileSteps):
 * - `drafted`: the record's own, under the advice the record states of it;
 * - `slot`: a reviewer's, written at the draft's own data-step slot, after the draft's SET CONSTRAINTS ALL IMMEDIATE
 *   (`dataStepSlot`) and before its reviewer re-check, or anywhere after it where the installation holds no rule or
 *   stored relation over a closed relation and the draft drafts no re-check, inside the bracket the draft itself lifts
 *   the guards and swaps the captures in (deploy/diff/diff.ts unguard), which its re-check re-checks after the draft's
 *   own fills;
 * - `reviewer`: any other reviewer's, a data step the draft brackets nowhere, which the runner brackets itself, as it
 *   brackets each statement of a file no record stands in.
 */
export type StatementOrigin = "drafted" | "slot" | "reviewer"

/**
 * How a file's statements stand against its folder's meta, read in one walk of them: each written statement, in its
 * order, is the record's next statement of the file where it is written as it (writtenAsRecorded, a placeholder filled
 * by any value), and a reviewer's otherwise; a confirmed group, a decision, is the record's where its statements are
 * written, and decided against, none of them the file's, where it is left out whole, which the record's proof tells
 * apart (DecisionRecord): a group is kept exactly when its first statement is written. Each states how the file runs
 * (`mode`, FileMode), as its first line says, and the plan advice the file's transaction opens under (MetaFile
 * `advice`), the text `grizzle migrate` sets as its first statement, the setting's own empty value where it runs under
 * none:
 *
 * - `asWritten`: the record holds the file exactly as written, every statement the record's, one for one, and every
 *   confirmed group kept, so the record's advice is over each, and its lock demand, counted of its drafted statements
 *   (MetaFile `locks`), is the file's;
 * - `advised`: every statement the record holds of the file still stands in it, in its order, but a confirmed group
 *   the reviewer left out whole, and every other statement of the file is a reviewer's, between them (`origins`, by
 *   index, StatementOrigin), which runs under no advice, as a custom migration's statements do, since grizzle binds
 *   none of it: the record's advice is over each of its own, and no count read the file's statements;
 * - `unrecorded`: no record of the file stands in it: a custom migration's, which records no statement, a file its
 *   folder's record does not name, or one whose recorded statements no longer all stand in order, one deleted,
 *   rewritten or moved. Every statement of it is a reviewer's; it runs under no advice and states no lock demand.
 *
 * Of a file as written, the record's every statement, its reviewer re-check runs only where a reviewer's statement
 * stands beside it: `asWritten` skips it (`rechecks`, by index), and `advised` runs it.
 *
 * Both state the statements that stand past the draft's data-step slot (`checkpointed`, by index), drafted or a
 * reviewer's: every statement after its SET CONSTRAINTS ALL IMMEDIATE, which stands to the file's end, its reviewer
 * re-checks' refills and the fills after them among them. The runner sends a SET
 * CONSTRAINTS ALL IMMEDIATE of its own after each (apply.ts fileSteps), a checkpoint at which the rule judge runs over
 * every row the statement wrote and keeps every stored relation over them, so the next statement reads each stored
 * relation current: under the slot's standing SET CONSTRAINTS ALL IMMEDIATE the judge, fired inside a statement's
 * first capture, defers itself (physical/ddl/rules.ts judgeRun).
 */
export type RecordedStanding =
	| {
			readonly kind: "asWritten"
			readonly mode: FileMode
			readonly advice: string
			readonly locks: number
			readonly rechecks: ReadonlyArray<number>
			readonly checkpointed: ReadonlyArray<number>
	  }
	| {
			readonly kind: "advised"
			readonly mode: FileMode
			readonly advice: string
			readonly origins: ReadonlyArray<StatementOrigin>
			readonly checkpointed: ReadonlyArray<number>
	  }
	| { readonly kind: "unrecorded"; readonly mode: FileMode; readonly advice: "" }

/**
 * Who wrote the statement at `index` of a file as it stands (StatementOrigin): every statement of a file its record
 * holds as written is the draft's, and every statement of one no record stands in a person's.
 */
export const statementOrigin = (standing: RecordedStanding, index: number): StatementOrigin => {
	switch (standing.kind) {
		case "asWritten":
			return "drafted"
		case "advised":
			return defined(standing.origins[index], "the origin of a statement of the file")
		case "unrecorded":
			return "reviewer"
	}
}

/**
 * Whether every statement of a file is its draft's (StatementOrigin `drafted`), so a rerun of it from its first
 * statement, after a stop within it that left some of its statements committed, is safe: a draft runs outside a
 * transaction only its concurrent index builds (draftedMode; deploy/diff/diff.ts buildConcurrently), each after the
 * DROP INDEX IF EXISTS of its index. A person's statement states no such fact, so a file holding one, a custom
 * migration's every file among them, is never rerun from its first statement (deploy/ledger/decide.ts resumed).
 */
export const draftedWhole = (standing: RecordedStanding): boolean => {
	switch (standing.kind) {
		case "asWritten":
			return true
		case "advised":
			return standing.origins.every((o) => o === "drafted")
		case "unrecorded":
			return false
	}
}

/**
 * Why a drafted file cannot run as it is written, refused before its folder runs (adapter/migrate/errors.ts InputFault):
 * - `slotRewritten`: it holds the place of a data step (`dataStepSlot`) and its recorded statements no longer all
 *   stand: its reviewer re-check (isReviewerRecheck) holds what no reading of a statement a reviewer wrote decides,
 *   after every data step and before the guards stand again, so a reviewer writes their own statements beside every
 *   drafted one, never in place of one;
 * - `modeChanged`: its record stands in it, and its first line says it runs in another mode than its draft does
 *   (`drafted`, draftedMode): the draft's statements were drafted for its own mode, a transaction's guard bracket
 *   and deferred laws in one transaction, a concurrent build in none, and its record's lock demand counted so.
 */
export type StandingFault =
	| { readonly kind: "slotRewritten" }
	| { readonly kind: "modeChanged"; readonly drafted: FileMode }

/** The statement that opens the place of a drafted Structure file's data steps (deploy/diff/diff.ts checkedAtOnce),
 * after which a reviewer writes their own, by its tokens' digest, as its record holds it. */
const dataStepSlot: StatementDigest = unwrap(
	statementDigest(statementTokens("SET CONSTRAINTS ALL IMMEDIATE"))
)

/** Whether a statement of a file, as split (markers.ts splitStatements, which keeps a statement's leading comments), is
 * the reviewer re-check: a line of its leading comments opens with the marker (markers.ts reviewerRecheckMarker). */
export const isReviewerRecheck = (statement: string): boolean => {
	for (const line of statement.split("\n")) {
		const trimmed = line.trimStart()
		if (trimmed.startsWith(reviewerRecheckMarker)) {
			return true
		}
		if (!trimmed.startsWith("--")) {
			return false
		}
	}
	return false
}

/** The tokens' first `n` words, ASCII upper-cased, or fewer where a token that is no word comes first. */
const leadingWords = (tokens: ReadonlyArray<StatementToken>, n: number): ReadonlyArray<string> => {
	const words: Array<string> = []
	for (const t of tokens.slice(0, n)) {
		if (t.kind !== "word") {
			break
		}
		words.push(t.upper)
	}
	return words
}

/**
 * The mode a draft gave a file, by the drafted statements written in it (`drafted`, each its tokens): `apart` exactly
 * when one of them builds or drops an index concurrently, which PostgreSQL runs in no transaction block (indexcmds.c,
 * PreventInTransactionBlock), and which a draft writes in its concurrent build's file alone (deploy/diff/plan.ts
 * slotRoster, `indexes.concurrent`), every statement of that file's body one of them; `transaction` otherwise.
 */
const draftedMode = (drafted: ReadonlyArray<ReadonlyArray<StatementToken>>): FileMode =>
	drafted.some((tokens) => {
		const [verb, second, third, fourth] = leadingWords(tokens, 4)
		return (
			(verb === "CREATE" &&
				(second === "INDEX"
					? third
					: second === "UNIQUE" && third === "INDEX"
						? fourth
						: undefined) === "CONCURRENTLY") ||
			(verb === "DROP" && second === "INDEX" && third === "CONCURRENTLY")
		)
	})
		? "apart"
		: "transaction"

/**
 * How the file `name`, whose statements are `written` as the drafted files' own splitter reads them (markers.ts
 * splitStatements) and which runs in `mode` as its first line says, stands against its folder's meta (RecordedStanding),
 * or why it cannot run as written (StandingFault): what `grizzle migrate` reads of a file it split once where it read
 * its text (adapter/migrate/input.ts SourceFile).
 */
export const recordedStanding = (
	meta: ReadMeta,
	name: string,
	written: ReadonlyArray<string>,
	mode: FileMode
): Result.Result<RecordedStanding, StandingFault> => {
	const unrecorded = Result.ok({ kind: "unrecorded", mode, advice: "" } as const)
	if (meta.kind === "custom") {
		return unrecorded
	}
	const recorded = meta.record.files.find((f) => f.name === name)
	if (recorded === undefined) {
		return unrecorded
	}
	const read = written.map((text) => ({ text, tokens: statementTokens(text) }))
	/** Whether the file keeps a recorded step: a confirmed group where its first statement is written, every other
	 * step always. */
	const kept = (s: ReadStep): boolean =>
		s.kind !== "confirm" || read.some((r) => writtenAs(s.statements[0].tokens, r.tokens))
	const keeps = recorded.steps.map(kept)
	const drafted = recorded.steps.flatMap((s, i) => (keeps[i] === true ? stepStatements(s) : []))
	let next = 0
	/** Whether the walk stands at the draft's data-step slot: past its SET CONSTRAINTS ALL IMMEDIATE, before the first
	 * statement of its reviewer re-check, if it drafts one. */
	let atSlot = false
	/** Whether the walk stands past the slot's SET CONSTRAINTS ALL IMMEDIATE, which holds to the file's end. */
	let pastSlot = false
	/** The statements read past the slot (RecordedStanding `checkpointed`). */
	const checkpointed: Array<number> = []
	const origins = read.map((r, at): StatementOrigin => {
		if (pastSlot) {
			checkpointed.push(at)
		}
		const d = drafted[next]
		if (d !== undefined && writtenAsRecorded(d, r.tokens)) {
			next++
			const opens = d.kind === "digest" && d.digest === dataStepSlot
			pastSlot ||= opens
			atSlot = opens || (atSlot && !isReviewerRecheck(r.text))
			return "drafted"
		}
		return atSlot ? "slot" : "reviewer"
	})
	if (next !== drafted.length) {
		return drafted.some((d) => d.kind === "digest" && d.digest === dataStepSlot)
			? Result.err({ kind: "slotRewritten" })
			: unrecorded
	}
	const draftMode = draftedMode(
		read.flatMap((r, i) => (origins[i] === "drafted" ? [r.tokens] : []))
	)
	if (draftMode !== mode) {
		return Result.err({ kind: "modeChanged", drafted: draftMode })
	}
	return Result.ok(
		next === written.length && keeps.every((k) => k)
			? {
					kind: "asWritten",
					mode,
					advice: recorded.advice,
					locks: recorded.locks,
					rechecks: written.flatMap((w, i) => (isReviewerRecheck(w) ? [i] : [])),
					checkpointed
				}
			: { kind: "advised", mode, advice: recorded.advice, origins, checkpointed }
	)
}

/** A drafted folder's meta as readMeta reads it: what it was drafted under (DraftedFields), and its decision record
 * read (DecisionRecord). */
export interface ReadDraftedMeta extends DraftedFields {
	readonly record: DecisionRecord
}

/** A committed folder's meta.json as readMeta reads it. */
export type ReadMeta = ReadDraftedMeta | CustomMeta

/** A drafted file of a migration folder: its name, `NN-<phase>.sql`, and its text as its chunks (grizzle-text TextChunks),
 * never joined, which generate writes a chunk at a time and reads its markers from (render/markers.ts findMarkers). */
interface MigrationFile {
	readonly name: string
	readonly text: TextChunks
}

/** A migration folder `migrations/<schema>/<ordinal>_<name>/` and its meta.json.
 *
 * Each declared schema has its own directory `migrations/<schema>/`, holding its snapshot.json and its folders.
 * A folder holds the drafted `NN-<phase>.sql` files and `meta.json`, which records
 * the snapshot fingerprints the folder starts from and reaches (metaSource, metaTarget): `grizzle migrate` refuses a
 * folder whose source is not the database's latest applied target before any statement runs, and records both in the
 * ledger.
 * The CLI supplies the ordinal, the successor of the chain's last folder's (1 for a schema's first: ordinalAfter), so a
 * draft is a function of its source and its committed chain, and folders take their chain order by their ordinals
 * (compareOrdinals). meta.json also records the folder's kind:
 * drafted, its source and its target, or a custom migration, its one snapshot, and the laws its statements' refusals
 * name (`laws`, FolderLaws), by which `grizzle migrate` names the law a refused constraint reports, each folder by its
 * own. A drafted folder records the renames,
 * drops and writes it was drafted under (`declared`, DraftedMeta) and its decision record in `files`: every drafted statement of every
 * file in draft order, each group of statements the reviewer confirms as one by its texts, as is each statement
 * holding a placeholder, and every other statement by its tokens' digest (MetaStep). So `grizzle migrate` reads how a
 * file stands as recorded (recordedStanding), comparing statements as
 * PostgreSQL's scanner reads them (`writtenAs`, recordsDigest). A custom migration drafts nothing, so it has no
 * record: grizzle does not read its hand-written statements. */
export interface MigrationFolder {
	readonly name: FolderName
	readonly meta: MigrationMeta
	/** meta.json's text, as its chunks (writeMeta). */
	readonly metaText: TextChunks
	readonly files: ReadonlyArray<MigrationFile>
}

export interface DraftedFolder extends MigrationFolder {
	readonly meta: DraftedMeta
}

/**
 * The migration name `name` is, parsed: lowercase ASCII letters and digits in words joined by `_` or `-`; none for a
 * name of no folder name's shape. Whether it fits a folder's name is its ordinal's question too (folderName).
 */
export const parseMigrationName = (name: string): MigrationName | undefined =>
	isWords(name) ? migrationName(name) : undefined

/** The name of a schema's first migration, from the empty snapshot. */
export const initMigrationName: MigrationName = migrationName("init")

/** The name of a crossing's folder (render/generate.ts), the relocation of a former layout and its grants alone. */
export const crossingMigrationName: MigrationName = migrationName("crossing")

/** The name of a migration whose change names no object. */
export const updateMigrationName: MigrationName = migrationName("update")

/** What a migration does to the object its name leads with. */
export type ChangeVerb = "add" | "drop" | "change"

/**
 * Lowercase words joined by single underscores: `text` lowercased, each run of characters other than ASCII letters and
 * digits one `_`, none at either end.
 */
const words = (text: string): string => {
	let out = ""
	for (const ch of text.toLowerCase()) {
		const keep = (ch >= "a" && ch <= "z") || isAsciiDigit(ch.charCodeAt(0))
		if (keep) {
			out += ch
		} else if (out.length > 0 && !out.endsWith("_")) {
			out += "_"
		}
	}
	return out.endsWith("_") ? out.slice(0, -1) : out
}

/** What the name of a migration that does more than its first change ends with. */
const andMore = "_and_more"

/** The bytes a migration name may take in a folder of the ordinal `ordinal`: one file name's, less the ordinal's ASCII
 * digits and the separator. */
const nameRoom = (ordinal: FolderOrdinal): number =>
	fileNameMaxBytes - ordinal.length - folderSeparator.length

/**
 * The name of a migration led by one change, in a folder of the ordinal `ordinal`: `verb`, then the words of `object`,
 * what it changes, cut to fit the room the ordinal leaves (nameRoom), never shorter than the verb, then `_and_more` when
 * `more` changes follow. The verb leads, so the words are never none, and the cut leaves no `_` at its end; an ordinal
 * that leaves no room for the verb is refused where the folder is named (folderName).
 */
export const changeMigrationName = (
	verb: ChangeVerb,
	object: string,
	more: boolean,
	ordinal: FolderOrdinal
): MigrationName => {
	const head = words(`${verb}_${object}`)
	const suffix = more ? andMore : ""
	const room = Math.max(nameRoom(ordinal) - suffix.length, verb.length)
	const cut = head.length <= room ? head : head.slice(0, room)
	return migrationName(`${cut.endsWith("_") ? cut.slice(0, -1) : cut}${suffix}`)
}

declare const folderNameBrand: unique symbol

/**
 * A migration folder's name, `<ordinal>_<name>`: an ordinal (FolderOrdinal), the separator, and a migration name
 * (MigrationName), at most one file name's bytes (fileNameMaxBytes). Minted only here, by folderName, of an ordinal and
 * a name, and parseFolderName, which reads both off a directory's name.
 */
export type FolderName = string & { readonly [folderNameBrand]: true }

const brandFolderName = nominal<string, FolderName>()

/** The folder name of a migration: its ordinal, then `_`, then its name; refused where it is longer than one file name,
 * a `--name` the ordinal leaves too little room. */
export const folderName = (
	ordinal: FolderOrdinal,
	name: MigrationName
): Result.Result<FolderName, CompileError> => {
	const folder = `${ordinal}${folderSeparator}${name}`
	return fitsFileName(folder)
		? Result.ok(brandFolderName(folder))
		: Result.err(
				resourceBound(SourceLoc("migration folder", []), {
					kind: "folderNameBytes",
					folder,
					limit: fileNameMaxBytes,
					needed: folder.length
				})
			)
}

/** A migration folder's name read once: the name, the ordinal it starts with, and the migration name after it. */
export interface ParsedFolderName {
	readonly name: FolderName
	readonly ordinal: FolderOrdinal
	readonly migration: MigrationName
}

/**
 * A directory's name read as a migration folder's, `<ordinal>_<name>`, its ordinal and the whole's bound by the
 * layout's one grammar (ledger/ordinal.ts splitFolderName) and its name by a migration name's (parseMigrationName); or none for a name of no folder: a
 * hand-made folder whose ordinal has a leading zero, or whose name is no migration's, is no folder, refused by name
 * where a chain is read (cli/committed.ts, adapter/migrate/input.ts) and where the ledger is (ledger.ts ledgerState).
 */
export const parseFolderName = (name: string): ParsedFolderName | undefined => {
	const split = splitFolderName(name)
	const migration = split === undefined ? undefined : parseMigrationName(split.rest)
	return split !== undefined && migration !== undefined
		? { name: brandFolderName(name), ordinal: split.ordinal, migration }
		: undefined
}

/**
 * A drafted SQL file's ordinal: `NN-<phase>.sql`, or any `NN-<words>.sql` a reviewer adds, NN at least two digits naming
 * an integer from 1 to int4Max, the ledger's integer column the ordinal is recorded in (deploy/ledger/ledger.ts
 * filesTable), leading zeros naming the same ordinal. A double reads digits naming at most int4Max exactly, and
 * any naming more as more than int4Max (Infinity past a double's range), so the bound reads off the double they read
 * as.
 */
const fileOrdinal = (name: string): number | undefined => {
	if (!name.endsWith(".sql")) {
		return undefined
	}
	const stem = name.slice(0, -".sql".length)
	const dash = stem.indexOf("-")
	if (dash < 2) {
		return undefined
	}
	const digits = stem.slice(0, dash)
	if (!isAsciiDigits(digits, 0, digits.length) || !isWords(stem.slice(dash + 1))) {
		return undefined
	}
	const n = Number(digits)
	return n >= 1 && n <= int4Max ? n : undefined
}

/**
 * The seal of a meta.json: the digest of every property of its meta, in the domain `meta-` and its format, the meta's
 * shape among it (core/format-version.ts formatOf), over the value JSON gave: so a seal holds only over a meta written
 * under this grizzle's shape, and one relabelled with this format is refused as a hand edit is. It is total over any
 * value, so a read meta.json is checked by it before anything reads its meta (decodeMeta).
 */
const metaSeal = (meta: unknown): Result.Result<string, CompileError> =>
	sealAt("meta", formatOf, meta, everyProperty)

/** The text of meta.json: `{ format, meta, seal }`, its format (core/format-version.ts formatOf) and the meta sealed under it
 * (metaSeal), so a meta.json of another format is refused before its seal is read, and one edited or corrupted outside
 * grizzle before its meta is. */
export const writeMeta = (meta: MigrationMeta): Result.Result<TextChunks, CompileError> =>
	Result.flatMap(metaSeal(meta), (seal) =>
		writeJsonText({ [formatKey]: formatOf.meta, meta, seal })
	)

/** The refusal of a meta.json grizzle did not write as it stands. */
const unsealed = (): CompileError =>
	malformedArtifact(
		"meta",
		[],
		"a migration's meta.json whose recorded seal is its meta's: this one was edited by hand"
	)

/** The meta a revived meta.json of this grizzle's format holds, `{ format, meta, seal }`: trusted once the recorded seal
 * is its own (metaSeal), which is total over any value, its files as generate proved them (RecordedFiles), and refused
 * before its meta is read otherwise. */
const sealedMeta = (file: Formatted<"meta">): Result.Result<MigrationMeta, CompileError> => {
	const meta = file["meta"]
	const computed = metaSeal(meta)
	return computed.ok && computed.value === file["seal"]
		? Result.ok(trusted<MigrationMeta>(meta))
		: Result.err(unsealed())
}

/** A folder's meta.json as writeMeta writes it: its JSON parsed, refused at its format where it records another than
 * this grizzle's, or none, before any tag of it is revived (ir/format-codec.ts decodeFormatted), then its meta trusted
 * once its seal holds (sealedMeta). A meta.json of another format, or edited or corrupted outside grizzle, is refused
 * before anything reads its meta. */
export const decodeMeta = (text: TextChunks): Result.Result<MigrationMeta, CompileError> =>
	Result.flatMap(decodeFormatted("meta", text), sealedMeta)

/** A sealed meta (decodeMeta) as its readers read it: what its form alone does not say. A custom migration's one
 * snapshot is its own field; a drafted folder's files read as its decision record (decisionRecord), proved where
 * generate recorded it (provedRecord) and carried by the seal, so no proof of it runs here. */
const readOf = (meta: MigrationMeta): ReadMeta => {
	switch (meta.kind) {
		case "custom":
			return meta
		case "drafted":
			return {
				kind: "drafted",
				schemaName: meta.schemaName,
				schema: meta.schema,
				source: meta.source,
				target: meta.target,
				laws: meta.laws,
				declared: meta.declared,
				record: decisionRecord(meta.files)
			}
	}
}

/** Reads a folder's meta.json, the one door every reader of it reads through (`grizzle check`, `grizzle migrate`,
 * generate's committed tree, the lock report): its meta trusted once its seal holds (decodeMeta), then read
 * (readOf). */
export const readMeta = (text: TextChunks): Result.Result<ReadMeta, CompileError> =>
	Result.map(decodeMeta(text), readOf)

/** The files of a folder in apply order, each with its ordinal; two files with one ordinal, or a file that is not
 * `NN-*.sql` (fileOrdinal), is refused. */
export const orderFolderFiles = <F extends { readonly name: string }>(
	files: ReadonlyArray<F>
): Result.Result<ReadonlyArray<{ readonly file: F; readonly ordinal: number }>, CompileError> => {
	const out: Array<{ readonly file: F; readonly ordinal: number }> = []
	const seen = new Set<number>()
	for (const file of files) {
		if (file.name === metaFileName) {
			continue
		}
		const ordinal = fileOrdinal(file.name)
		if (ordinal === undefined) {
			return Result.err(
				malformedArtifact(
					"folder",
					[],
					`files named NN-<phase>.sql beside meta.json; ${file.name} is not one`
				)
			)
		}
		if (seen.has(ordinal)) {
			return Result.err(malformedArtifact("folder", [], `one file per ordinal; ${ordinal} has two`))
		}
		seen.add(ordinal)
		out.push({ file, ordinal })
	}
	return Result.ok(
		out.toSorted(mapInput(compareNumbers, (f: { readonly ordinal: number }) => f.ordinal))
	)
}
