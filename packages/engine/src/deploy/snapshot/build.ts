import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	headNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { unwrap } from "#compiler/core/canonical.ts"
import {
	canonicalEquals,
	catchRefusal,
	type EncodeOptions,
	encode,
	everyProperty,
	omitSourceLocs,
	toJson,
	withoutSourceLocs
} from "#compiler/core/canonical.ts"
import { type LiveReason, unitLocalityText } from "#compiler/core/causes.ts"
import type { BorrowLock, EqualedField, WrittenBy } from "#compiler/core/certificate.ts"
import {
	type CompileError,
	compileReasonText,
	uncheckedDeltaText,
	unsupportedMigration
} from "#compiler/core/errors.ts"
import { digest } from "#compiler/core/fingerprint.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { formatKey } from "#compiler/core/format.ts"
import { declaredAlike, identifierOf, identity, type HeldName } from "#compiler/core/identity.ts"
import type { Identifier, LawId, SchemaFingerprint } from "#compiler/core/ids.ts"
import {
	LoginName,
	RoleName,
	SchemaFingerprint as toSchemaFingerprint
} from "#compiler/core/ids.ts"
import type { LibraryFn } from "#compiler/core/library.ts"
import { chunkedTextOf, type Lines } from "#compiler/core/lines.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { LiveName, NameLedger, Namespace, Retired } from "#compiler/core/naming.ts"
import { type Comparator, compareStrings, mapInput } from "#compiler/core/order.ts"
import type { CodeSlot } from "#compiler/core/slots.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { Declarations, MigrationPlan } from "#compiler/deploy/diff/plan.ts"
import {
	bookkeepingTables,
	fileNameDomainObject,
	fileNameDomainRevoke,
	ledgerPrivilegesObject,
	ledgerPublished
} from "#compiler/deploy/ledger/ledger.ts"
import { installed, type ManifestObject } from "#compiler/deploy/snapshot/objects.ts"
import { jsonValue, nestedValue, snapshotSeal } from "#compiler/deploy/snapshot/read.ts"
import {
	type RecordedManifest,
	type RecordedObject,
	type RecordedStatement,
	recordedManifest
} from "#compiler/deploy/snapshot/recorded.ts"
import type {
	CommittedSnapshot,
	CompileFacts,
	DeploySnapshot,
	IndexedColumn,
	InstallationState,
	ManifestJson,
	SnapshotIndexKey,
	LawColumnHolds,
	SnapshotContent,
	LiveDerived,
	ProvedCover,
	ProvedRelation,
	SnapshotDerived,
	SnapshotFile,
	SnapshotReport,
	SnapshotFiles,
	SnapshotField,
	SnapshotJson,
	SnapshotIndex,
	SnapshotLaw,
	SnapshotLevel,
	SnapshotRelation,
	SnapshotTables,
	SnapshotTheory,
	SnapshotWriting
} from "#compiler/deploy/snapshot/types.ts"
import { type RecordedDigest, recordedDigest } from "#compiler/deploy/snapshot/types.ts"
import type { LawChecks } from "#compiler/deploy/snapshot/violation.ts"
import type { RosterCodes } from "#compiler/ir/cells.ts"
import { rosterCodebook } from "#compiler/ir/codes.ts"
import { type Codebook, codecOf, type History, type PreviousRoster } from "#compiler/ir/codes.ts"
import { levelUnder } from "#compiler/ir/desc.ts"
import { keyFieldNames, type LawField, type RelationInfo } from "#compiler/ir/law.ts"
import type {
	InstallationManifest,
	LoginDefault,
	PhysicalObject,
	PhysicalReason,
	ProgramAccess
} from "#compiler/ir/products.ts"
import { Roster, rosterOf, type ScalarType } from "#compiler/ir/scalar.ts"
import {
	type Filler,
	fillerLaws,
	type FillRole,
	type FillSpelling,
	fillersOf,
	lawDigest,
	ownFill
} from "#compiler/laws/model/fillers.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { LawColumnPlan } from "#compiler/laws/model/plan.ts"
import type { LivePlan, LiveSource } from "#compiler/live/notify.ts"
import type { ClosedNames, NamedClosed } from "#compiler/physical/ddl/constants.ts"
import { type TextDomainNames, textDomainNames } from "#compiler/physical/ddl/domains.ts"
import { definitionMeanings } from "#compiler/physical/derived/meaning.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { DescribedLaw } from "#compiler/physical/install/plan.ts"
import { namedEdges, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import {
	type IndexDemand,
	type PlannedBody,
	type PlannedGraph,
	type PlannedHolds,
	type PlannedLock,
	type PlannedReach,
	pinsOf,
	plannedGraph
} from "#compiler/physical/planned/graph.ts"
import {
	addedColumn,
	type AlterTableAction,
	nameKey,
	type NameKey,
	type ObjectName,
	type SqlStatement,
	tableConstraints,
	type TableConstraint
} from "#compiler/sql/ast.ts"
import type { Expr, ManifestStatement } from "#compiler/sql/ast.ts"
import type { ClosedPayload, ConstantFunctions } from "#compiler/sql/constants.ts"
import { printExpr, printObjectName } from "#compiler/sql/print.ts"
import type { IndexColumn, IndexRows, KeyTerm } from "#compiler/sql/requests.ts"

/** Entries in the code-unit order of their keys. */
const byKey: Comparator<readonly [string, unknown]> = mapInput(
	compareStrings,
	(entry: readonly [string, unknown]) => entry[0]
)

/**
 * The fingerprint of a snapshot's content (contentForm, which holds every member of the snapshot but its fingerprint):
 * the digest of every property but what no semantic identity holds (core/canonical.ts omitSourceLocs), a pattern
 * value's spelling, which presents it, among them, so a draft that only spells a pattern again in its language is the snapshot it
 * continues, whose described laws keep the spelling the installation holds. It is the content fingerprint a finished
 * snapshot records (finishSnapshot), digested over its content whole. A committed snapshot is trusted by its seal
 * (snapshotSeal), never by its fingerprint.
 */
const snapshotFingerprint = (value: unknown): Result.Result<SchemaFingerprint, CompileError> =>
	Result.map(digest("snapshot", value, withoutSourceLocs), toSchemaFingerprint)

/** What fills a drawn or accumulated field, as its record digests it: its role and its laws (fillers.ts fillerLaws). */
export interface FillerForm {
	readonly role: FillRole
	readonly laws: NonEmptyReadonlyArray<string>
}

/** What fills a field as `spell` spells its laws (FillerForm): a copy's by its family's law and its pair's carriers. */
const fillerForm = (filler: Filler, spell: FillSpelling): FillerForm => ({
	role: filler.role,
	laws: fillerLaws(filler, spell)
})

/** The record of a field drawn as `form` says (SnapshotWriting): a drawn field's, and a previous snapshot's record of a
 * family's index or count, read by the identity the snapshot records its law with (deploy/diff/declared.ts). */
export const drawnWriting = (form: FillerForm): SnapshotWriting => ({
	kind: "drawn",
	digest: recordedDigest("drawn", form, everyProperty)
})

/** How a field is written, as the snapshot records it (SnapshotWriting): a generated field by the digest of the
 * description it is written by (ir/law.ts FieldWriting), a drawn one by the digest of what draws it, an accumulated one
 * by the digest of its start value, typed as the theory types it, and of what fills it (`filler`, which only a drawn or
 * an accumulated field reads), each spelled by `spell`. */
const recordedWriting = (
	field: LawField,
	filler: () => Filler,
	spell: FillSpelling
): SnapshotWriting => {
	const w = field.writing
	switch (w.kind) {
		case "caller":
		case "instant":
		case "place":
			return { kind: w.kind }
		case "generated":
		case "keyGenerated":
			return { kind: w.kind, digest: recordedDigest("generation", w.desc, withoutSourceLocs) }
		case "drawn":
			return drawnWriting(fillerForm(filler(), spell))
		case "accumulated":
			return {
				kind: "accumulated",
				digest: recordedDigest(
					"accumulated",
					{ start: spell.literal(w.start, field), filler: fillerForm(filler(), spell) },
					everyProperty
				)
			}
	}
}

/** A stored relation's field's writing as `spell` spells what fills it (recordedWriting). */
export const fieldWriting = (
	fillers: ReadonlyMap<string, ReadonlyMap<string, Filler>>,
	relation: string,
	field: LawField,
	spell: FillSpelling
): SnapshotWriting =>
	recordedWriting(
		field,
		() =>
			fillers.get(relation)?.get(field.name) ??
			defect(`the theory names what fills the field ${field.name}`),
		spell
	)

/**
 * Every property of a value but its rosters and what no semantic identity holds (core/canonical.ts omitSourceLocs): a
 * source location, and what presents a value, an expression's form among them (ir/expr.ts Presented).
 */
const withoutRosters: EncodeOptions = {
	omit: (key, value, holder) => value instanceof Roster || omitSourceLocs(key, value, holder)
}

/**
 * A field's type as the snapshot records it: every property of the type but its rosters, beside the name of the roster
 * it is over. A roster's handles are its codes, which the roster's own record holds, so a column keeps its recorded type
 * when its roster grows; and the type's is the only roster a type holds, since its domain's predicate resolves no
 * other (scalar/domain.ts).
 */
const recordedType = (type: ScalarType): RecordedDigest =>
	recordedDigest("scalar-type", { type, roster: rosterOf(type)?.closed }, withoutRosters)

const theoryOf = (installation: Installation, checks: LawChecks): SnapshotTheory => {
	const owned = installation.owned
	const theory = installation.laws.theory
	const fillers = fillersOf(theory)
	/** A stored relation's field as the snapshot records it. */
	const fieldOf = (relation: string, f: LawField): SnapshotField => ({
		name: f.name,
		column: f.column,
		typeDigest: recordedType(f.type),
		writing: fieldWriting(fillers, relation, f, ownFill)
	})
	/** The columns each table of the installation is created with: its CREATE TABLE's and its law columns', by name. */
	const created = new Map<string, number>()
	for (const o of installation.manifest.objects) {
		const v = installed(o)
		const table =
			v.kind === "table" ? v.create.table.name : v.kind === "lawColumn" ? v.table.name : undefined
		if (table !== undefined) {
			created.set(
				table,
				(created.get(table) ?? 0) + (v.kind === "table" ? v.create.columns.length : 1)
			)
		}
	}
	/** A stored relation's record, from its handle. */
	const stored = (t: RelationInfo): SnapshotRelation => ({
		kind: "relation",
		ident: t.ident,
		mutable: t.mutable,
		level: t.level,
		fields: t.fields.map((f) => fieldOf(t.name, f)),
		primaryKey: keyFieldNames(t.primary),
		attnums: defined(created.get(t.ident), "every stored relation is installed as a table")
	})
	/**
	 * A stored derived relation's or a roster's record, from its ownership; a stored relation's is its theory
	 * handle's. A live derived relation installs nothing and holds no row, so the snapshot records none.
	 */
	const meanings = definitionMeanings(installation)
	const ownedRecord = (
		o: (typeof owned.relations)[string]
	): ReadonlyArray<readonly [string, SnapshotRelation]> => {
		switch (o.kind) {
			case "derived":
				return []
			case "closed":
				return [
					[
						o.name,
						{
							kind: "closed",
							ident: o.ident,
							level: o.level,
							codes: codecOf(installation.names.codes, o.roster).codes
						}
					]
				]
			case "relation":
			case "closedRelation":
				return []
		}
	}
	/** Each stored canonical relation (analysis/derived/canonical.ts), once, by its name, its table its form's. */
	const storedRecords = [...installation.checked.canonical.values()].flatMap(
		(c): ReadonlyArray<readonly [string, SnapshotRelation]> =>
			c.holding.kind !== "stored"
				? []
				: [
						[
							c.subject.name,
							{
								kind: "derived",
								ident: identifierOf(c.subject.table),
								meaning: defined(
									meanings.get(c.subject.name),
									"every stored derived relation's meaning"
								)
							}
						]
					]
	)
	const entries: ReadonlyArray<readonly [string, SnapshotRelation]> = [
		...Object.values(owned.relations).flatMap(ownedRecord),
		...storedRecords,
		...Object.values(theory.relations).flatMap(
			(t): ReadonlyArray<readonly [string, SnapshotRelation]> =>
				t.kind === "relation" ? [[t.name, stored(t)]] : []
		)
	]
	const relations: Record<string, SnapshotRelation> = {}
	for (const [name, relation] of entries.toSorted(byKey)) {
		relations[name] = relation
	}
	const laws: Record<string, SnapshotLaw> = {}
	const migrations = new Map(checks.migrations.map((c) => [c.law, c.digest] as const))
	const rules = new Map(checks.rules.map((c) => [c.law, c.digest] as const))
	for (const law of theory.laws.toSorted(
		mapInput(compareStrings, (l: { readonly id: string }) => l.id)
	)) {
		const checked = migrations.get(law.id)
		const ruled = rules.get(law.id)
		const stated = { shape: law.shape, identity: lawDigest(law.named) }
		laws[law.id] =
			checked !== undefined
				? { kind: "migration", ...stated, digest: checked }
				: ruled !== undefined
					? { kind: "trigger", ...stated, digest: ruled }
					: { kind: "native", ...stated }
	}
	const spellings = Object.fromEntries(
		[...installation.names.spellings.table].toSorted(([a], [b]) => compareStrings(a, b))
	)
	return { relations, laws, spellings, locks: installation.borrows.order.classes }
}

/**
 * The codebook a snapshot records: each roster's codes, by its declared name (ir/codes.ts rosterCodebook), the closed
 * relation's key in the snapshot's theory, which only a declared name ever is. The empty snapshot holds none.
 */
export const codebookOf = (snapshot: Pick<InstallationState, "theory">): Codebook =>
	rosterCodebook(
		Object.entries(snapshot.theory.relations).flatMap(([name, r]) =>
			r.kind === "closed" ? [[trusted<HeldName>(name), r.codes] as const] : []
		)
	)

/**
 * The history a snapshot records beside its rosters' codes (ir/codes.ts History): its spellings, which a draft from it
 * installs their languages by, and its lock classes, which a draft from it numbers the lock kinds it borrows again by.
 */
export const historyOf = (snapshot: Pick<InstallationState, "theory">): History => ({
	spellings: new Map(Object.entries(snapshot.theory.spellings)),
	locks: snapshot.theory.locks
})

/** The columns a migration adds to each table, by its name: each column a subcommand of its plan's alterations and ALTER
 * TABLEs adds (sql/ast.ts addedColumn), whatever value it adds it under, and each column of a CREATE TABLE. A
 * field set aside (deploy/diff/plan.ts SetAside) takes one more: its set-aside column's ADD COLUMN (addColumnUnchecked)
 * holds a new attribute number, renamed into the field's name, while its old column's stays spent once dropped. */
const addedColumns = (plan: MigrationPlan): ReadonlyMap<string, number> => {
	const out = new Map<string, number>()
	const add = (table: string, n: number): void => {
		out.set(table, (out.get(table) ?? 0) + n)
	}
	const adds = (actions: ReadonlyArray<AlterTableAction>): number =>
		actions.filter((a) => addedColumn(a) !== undefined).length
	for (const { draft: d } of plan.steps) {
		if (d.kind === "alteration") {
			add(d.table.name, adds(d.actions))
			continue
		}
		const statements = d.kind === "statement" ? [d.statement] : d.kind === "confirm" ? d.keep : []
		for (const s of statements) {
			if (s.kind === "createTable") {
				add(s.table.name, s.columns.length)
			} else if (s.kind === "alterTable") {
				add(s.table.name, adds(s.actions))
			}
		}
	}
	return out
}

/**
 * The target state with each table's attribute numbers as the migration leaves them: a table the previous snapshot
 * holds keeps every number it used and takes one per column the plan adds; a new one, one per column it is created
 * with. A table past `limit` counting its dropped columns is refused: PostgreSQL never reuses an attribute number, so
 * only recreating the table frees them. A draft's limit is PostgreSQL's (tableMaxColumns).
 */
export const withAttnums = <S extends Pick<SnapshotContent, "theory" | "levels">>(
	state: S,
	previous: InstallationState,
	plan: MigrationPlan,
	limit: number
): Result.Result<S, CompileError> => {
	const added = addedColumns(plan)
	const relations: Record<string, SnapshotRelation> = {}
	for (const [name, r] of Object.entries(state.theory.relations)) {
		if (r.kind !== "relation") {
			relations[name] = r
			continue
		}
		const was = previous.theory.relations[name]
		const attnums =
			was?.kind === "relation" && was.ident === r.ident
				? was.attnums + (added.get(r.ident) ?? 0)
				: r.attnums
		if (attnums > limit) {
			return Result.err(
				unsupportedMigration(
					SourceLoc(`grizzle generate of schema ${headNonEmpty(state.levels).name}`, [name]),
					{ kind: "attributes", table: name, limit, attnums }
				)
			)
		}
		relations[name] = { ...r, attnums }
	}
	return Result.ok({ ...state, theory: { ...state.theory, relations } })
}

/**
 * What a draft under `declared` makes of each roster `previous` records, against the names of the rosters the schema
 * declares, as declared.ts applyDeclarations reads the declarations: a roster a declared rename names continues as the
 * rename's new name; one whose name a rename of another takes ends; any other continues as the schema's roster of an
 * alike name (core/identity.ts declaredAlike), which is one installed domain, and ends where the schema declares none.
 * The one reading of which roster a roster of the schema continues, and so of its codes (ir/codes.ts PreviousRoster):
 * the codes a draft drafts (draftCodebook) and the conversions of a column between rosters (deploy/diff/diff.ts
 * DomainReading) both follow it, and each roster of the schema continues one previous roster at most.
 */
export const rosterFates = (
	previous: InstallationState,
	declared: Declarations,
	rosters: ReadonlyArray<HeldName>
): ReadonlyArray<PreviousRoster> => {
	const renamed = new Map<HeldName, HeldName>(
		declared.renames.flatMap((r) =>
			r.kind === "relation" ? [[r.from.relation, r.to.relation] as const] : []
		)
	)
	const taken = [...renamed.values()]
	return [...codebookOf(previous).rosters.values()].map((codec): PreviousRoster => {
		const to = renamed.get(codec.roster)
		if (to !== undefined) {
			return { codec, fate: { kind: "continued", as: to } }
		}
		const alike = rosters.find((r) => declaredAlike(r, codec.roster))
		return {
			codec,
			fate:
				alike === undefined || taken.some((t) => declaredAlike(t, codec.roster))
					? { kind: "ended" }
					: { kind: "continued", as: alike }
		}
	})
}

/**
 * Whether one slot continues another: a hole stays a hole, and a live code stays live, by the same handle or by the one
 * a declared rename names it, or becomes a hole. A code never takes another meaning, so no stored code is read as
 * another handle.
 */
const continuesSlot = (before: CodeSlot, after: CodeSlot): boolean =>
	before.kind === "live" || after.kind === "hole"

/** Whether `after` continues `before`: every code `before` minted kept in place (continuesSlot), and new codes after. */
const continuesCodes = (before: RosterCodes, after: RosterCodes): boolean =>
	after.length >= before.length &&
	before.every((slot, code) => {
		const now = after[code]
		return now !== undefined && continuesSlot(slot, now)
	})

/**
 * The first previous roster whose codes the roster it continues as (rosterFates) records in `next` otherwise than as
 * their continuation, or undefined when every one continues: what a draft checks the compiled installation's codebook
 * by, since a codebook drafted from another snapshot would give stored codes other meanings.
 */
export const discontinuedRoster = (
	previous: ReadonlyArray<PreviousRoster>,
	next: Codebook
): string | undefined =>
	previous.find(({ codec, fate }) => {
		if (fate.kind === "ended") {
			return false
		}
		const after = next.rosters.get(fate.as)
		return after !== undefined && !continuesCodes(codec.codes, after.codes)
	})?.codec.roster

/** The roles of the installation's logins, in login name order, which Db.open's admission reads the ledger as. */
const installationLogins = (installation: Installation): ReadonlyArray<string> =>
	installation.worlds.map((l) => l.role)

interface TargetInput {
	readonly installation: Installation
	/** The installation's checks (snapshot/violation.ts lawChecks), whose digests the snapshot records. */
	readonly checks: LawChecks
}

/**
 * The installation's levels as the snapshot records them (SnapshotLevel), root first: each level's name, schema,
 * fingerprint and bases, by name, and the laws its theory states that the theory of no level before it does, each described as an
 * outcome names it. A lower level's theory is the one its schema states owned alone, the levels below it included; the
 * top's is the installation's own. A law is what it is, whatever else the schema states (analysis/theory/theory.ts
 * lawStatement), so a level's schema states exactly the installation's laws stated by what that schema holds: a
 * statement of it, the primary key of a relation of it, a domain a relation of it uses. Each law is so first stated
 * at the lowest level of what states it: what declares it (ir/law.ts LawSource), its primary key's relation's, its
 * domain's (OwnedDeclaredDomain level) or its statement's (Owned statements, StatedStatement level), and every statement merged into it, read
 * off the installation's theory, so no lower level's schema is owned, checked or given a theory again.
 */
const levelsOf = (installation: Installation): NonEmptyReadonlyArray<SnapshotLevel> => {
	const owned = installation.owned
	const theory = installation.laws.theory
	/** The level of each law no statement declares: a primary key's, its relation's; a domain's, its own. */
	const undeclared = new Map<string, number>([
		...theory.primaryKeys.map((p) => [p.law.id, p.relation.level] as const),
		...theory.laws.flatMap((law) =>
			law.detail.kind === "domain" ? [[law.id, law.detail.owned.level] as const] : []
		)
	])
	const statementLevel = (statement: number): number =>
		defined(owned.statements[statement], "a law's statement is a statement of its schema").level
	/** The level of what declares `law` (ir/law.ts LawSource): its relation, its domain or its statement. */
	const declaredAt = (law: (typeof theory.laws)[number]): number => {
		switch (law.source.kind) {
			case "relation":
			case "domain":
				return defined(undeclared.get(law.id), "a primary key's and a domain's law have a level")
			case "key":
			case "check":
			case "contained":
			case "family":
			case "tree":
			case "fold":
			case "series":
				return statementLevel(law.source.statement)
		}
	}
	const stated = Map.groupBy(theory.laws, (law) =>
		law.statements.reduce((low, s) => Math.min(low, statementLevel(s)), declaredAt(law))
	)
	return mapNonEmpty(owned.levels, (level, i): SnapshotLevel => ({
		name: level.name,
		schema: identifierOf(defined(installation.names.levels[i], "a level's schema")),
		fingerprint: level.fingerprint,
		bases: [...level.below]
			.filter((b) => ![...level.below].some((o) => levelUnder(owned.levels, b, o)))
			.toSorted((a, b) => a - b)
			.map((b) => defined(owned.levels[b], "a base of a level").name),
		laws: (stated.get(i) ?? [])
			.map((law): DescribedLaw => ({
				law: law.id,
				described: defined(
					installation.described.get(law.id),
					"the installation describes its laws"
				)
			}))
			.toSorted((a, b) => compareStrings(a.law, b.law))
	}))
}

/** An installed table as snapshotTablesOf gathers it: its relation and its indexes. */
interface GatheredTable {
	readonly relation: string
	readonly indexes: Map<string, SnapshotIndex>
}

/** The record of `entries` in code-unit order of their keys, each value mapped by `value`. */
const keyOrdered = <A, B>(
	entries: Iterable<readonly [string, A]>,
	value: (a: A) => B
): Readonly<Record<string, B>> =>
	Object.fromEntries(
		[...entries]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.map(([k, a]) => [k, value(a)] as const)
	)

/** A two-level map's value at `outer`, then `inner`. */
const valueAt = <K, V>(
	map: ReadonlyMap<K, ReadonlyMap<string, V>>,
	outer: K,
	inner: string
): V | undefined => map.get(outer)?.get(inner)

/** `value` set at `outer`, then `inner`, of a two-level map. */
const setAt = <K, V>(map: Map<K, Map<string, V>>, outer: K, inner: string, value: V): void => {
	const within = map.getOrInsertComputed(outer, () => new Map<string, V>())
	within.set(inner, value)
}

/** What a law column the law model planned holds (LawColumnHolds), by the field whose values it holds. */
const holdsOf = (plan: LawColumnPlan): LawColumnHolds => {
	switch (plan.kind) {
		case "term":
			return { kind: "term", field: plan.term.column.name }
		case "constant":
			return { kind: "constant", target: plan.target.name, field: plan.field.name }
		case "drawn":
			return { kind: "drawn", field: plan.field.name }
		case "indexPred":
			return { kind: "predecessor", field: plan.field.name }
	}
}

/**
 * The table and name of the index an installed object makes PostgreSQL hold for a key (objects.ts installed): a created
 * index's by its CREATE INDEX, a primary key's, a unique key's and an exclusion constraint's by its constraint, as its
 * table declares it or its own ALTER TABLE adds it, a stored derived relation's key by its table's; none for any other
 * object.
 */
const keyIndexOf = (
	v: ReturnType<typeof installed>
): { readonly table: ObjectName; readonly name: string } | undefined => {
	switch (v.kind) {
		case "index":
		case "uniqueIndex":
			return { table: v.create.table, name: v.create.name }
		case "primaryKey":
		case "unique":
			return { table: v.table, name: v.name }
		case "storedTable":
			return { table: v.create.name, name: v.primaryKey.name }
		case "table":
		case "constant":
		case "domain":
		case "immutableTrigger":
		case "lawTrigger":
		case "refusalFunction":
		case "borrowFunction":
		case "clockNow":
		case "lockProtocol":
		case "clockMoved":
		case "head":
		case "headStamp":
		case "founding":
		case "judgeMarker":
		case "snapshotGuard":
		case "ruleJudge":
		case "lawFunction":
		case "immutableGuard":
		case "worldFunction":
		case "sessions":
		case "sessionFunction":
		case "role":
		case "membership":
		case "privileges":
		case "viewSchema":
		case "view":
		case "policy":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
		case "secret":
		case "publication":
		case "decoder":
		case "functionOwner":
		case "rowType":
		case "declaredFunction":
		case "lawColumn":
		case "check":
		case "foreignKey":
		case "ledger":
		case "schema":
		case "extension":
		case "validation":
			return undefined
	}
}

/**
 * Every table the installation installs, as a plan names it (SnapshotTables): each stored relation's table, an
 * authored or a derived one's, under its declared name, by the installation's names (physical/ddl/names.ts InstallNames
 * relation), and on each, every index of the installation's one index set (Installation `indexSet`, the index engine's,
 * which coverage resolves every read against), by its name: its keys as the set holds them, each column a field of the
 * relation by its declared name, or a law column by what the law model planned it to hold and the laws its manifest
 * object records, a suffix key of one or a computed key by its printed expression and the columns it reads; ordered,
 * each key with its direction, where its method is a B-tree's; and the reasons the manifest records of the object that
 * creates it (keyIndexOf). So the snapshot states the index set once, where it stated it twice, its tables rebuilt apart
 * from the DDL beside it. An index the set holds on another table, a column neither resolves, an index no object
 * creates, or an index the DDL creates on a relation's table that the set does not hold (indexesCreatedBy), is a defect
 * of the installation's compile.
 */
const snapshotTablesOf = (installation: Installation): SnapshotTables => {
	const schemas = new Map<string, Map<string, GatheredTable>>()
	/** Each stored relation: every ordinary relation and every stored derived relation. */
	const relations = [
		...Object.values(installation.laws.theory.relations).flatMap((t) =>
			t.kind === "relation" ? [t.name] : []
		),
		...installation.checked.derived.map((a) => a.name)
	]
	/** Each stored relation's table by its relation: the tables the index set's indexes are placed on. */
	const relationTables = new Map(
		relations.map((relation) => [relation, installation.names.relation(relation)] as const)
	)
	for (const [relation, table] of relationTables) {
		setAt(schemas, table.schema, table.name, { relation, indexes: new Map() })
	}
	const holds = new Map<string, Map<string, LawColumnHolds>>()
	for (const n of installation.laws.natives) {
		if (n.namespace === "column") {
			setAt(holds, n.object.relation.name, n.object.column, holdsOf(n.plan))
		}
	}
	const lawColumns = new Map<NameKey, Map<string, ReadonlyArray<LawId>>>()
	/** The reasons of each index an object creates, by its table and its name (keyIndexOf). */
	const reasons = new Map<NameKey, Map<string, ReadonlyArray<PhysicalReason>>>()
	for (const o of installation.manifest.objects) {
		const v = installed(o)
		if (v.kind === "lawColumn") {
			setAt(
				lawColumns,
				nameKey(v.table),
				v.column,
				o.reasons.flatMap((r) => (r.kind === "law" ? [r.law] : []))
			)
		}
		const key = keyIndexOf(v)
		if (key !== undefined) {
			setAt(reasons, nameKey(key.table), key.name, o.reasons)
		}
	}
	/** The index set's indexes on relations' tables: an index of grizzle's own tables (the sessions table's key) is no
	 * relation's, and no plan names it by a relation (SnapshotTables). */
	const placed = installation.indexSet.indexes.flatMap((i) => {
		const table = relationTables.get(i.relation)
		return table === undefined ? [] : [{ index: i, table }]
	})
	for (const { index: i, table } of placed) {
		const name = i.ref.name.name
		const on = valueAt(schemas, table.schema, table.name)
		if (on === undefined) {
			defect(`the index ${name} is on a relation's table, not ${table.name}`)
		}
		const recorded = valueAt(reasons, nameKey(table), name)
		if (recorded === undefined) {
			defect(
				`the index ${name} on ${on.relation}'s table, which no object of the installation creates`
			)
		}
		const columnOf = (column: IndexColumn): IndexedColumn => {
			switch (column.kind) {
				case "field":
					return { kind: "field", field: column.field }
				case "law": {
					const held = valueAt(holds, on.relation, column.column)
					const laws = valueAt(lawColumns, nameKey(table), column.column)
					if (held === undefined || laws === undefined) {
						defect(`the column ${column.column} of index ${name}: a law column of ${on.relation}`)
					}
					return { kind: "law", holds: held, laws }
				}
			}
		}
		const keyOf = (k: KeyTerm): SnapshotIndexKey => {
			switch (k.kind) {
				case "field":
				case "law":
					return columnOf(k)
				case "suffix":
					return { kind: k.kind, of: columnOf(k.of) }
				case "computed":
					return { kind: k.kind, text: printExpr(k.expr), reads: mapNonEmpty(k.reads, columnOf) }
			}
		}
		const [first, ...more] = i.keys
		if (first === undefined) {
			defect(`the index ${name} of no key, which no installation creates`)
		}
		const keys = [first, ...more] as const
		on.indexes.set(
			name,
			i.method === "btree"
				? {
						kind: "ordered",
						keys: mapNonEmpty(keys, (k) => ({ ...keyOf(k.column), direction: k.dir })),
						reasons: recorded
					}
				: { kind: "unordered", keys: mapNonEmpty(keys, (k) => keyOf(k.column)), reasons: recorded }
		)
	}

	for (const o of installation.manifest.objects) {
		for (const { table, name } of o.ddl.flatMap(indexesCreatedBy)) {
			const on = valueAt(schemas, table.schema, table.name)
			if (on !== undefined && !on.indexes.has(name)) {
				defect(
					`the index ${name} on ${on.relation}'s table, which the installation creates and its index set does not hold`
				)
			}
		}
	}
	return keyOrdered(schemas, (tables) =>
		keyOrdered(tables, (t) => ({ relation: t.relation, indexes: keyOrdered(t.indexes, (i) => i) }))
	)
}

/** Whether PostgreSQL holds an index for `constraint`: a primary key's, a unique key's or an exclusion constraint's. */
const indexed = (constraint: TableConstraint): boolean =>
	constraint.kind === "primaryKey" || constraint.kind === "unique" || constraint.kind === "exclude"

/**
 * The table and name of every index `statement` makes PostgreSQL hold: a CREATE INDEX's, and each primary key's,
 * unique key's and exclusion constraint's a CREATE TABLE declares or an ALTER TABLE adds. snapshotTablesOf holds the
 * tables it names to them, read from the statements themselves, whatever object holds them, so an object kind it
 * gathers no index of can never leave an index of a relation's table unnamed, which an explain of a plan scanning it
 * would refuse (adapter explain/plan.ts).
 */
const indexesCreatedBy = (
	statement: SqlStatement
): ReadonlyArray<{ readonly table: ObjectName; readonly name: string }> => {
	if (statement.kind === "createIndex") {
		return [{ table: statement.table, name: statement.name }]
	}
	if (statement.kind === "createTable") {
		return tableConstraints(statement).flatMap((c) =>
			indexed(c) ? [{ table: statement.table, name: c.name }] : []
		)
	}
	if (statement.kind === "alterTable") {
		return statement.actions.flatMap((a) =>
			a.kind === "addConstraint" && indexed(a.constraint)
				? [{ table: statement.table, name: a.constraint.name }]
				: []
		)
	}
	return []
}

/** The installation's derived runtime facts, which snapshot.json records beside the snapshot's content (SnapshotDerived):
 * each closed relation's constants as readers address them, the installation's plan's, the foreign key graph's
 * cycles, its law model's, which planned them from every law, every table it installs with its
 * indexes (snapshotTablesOf), its live source, the types its plan casts its served parameters to
 * (InstallPlan.installedParams), its indexes as coverage reads them (Installation `indexSet`), and its lock order and
 * what its roles may write (Installation `borrows`). */
export const derivedOf = (installation: Installation): SnapshotDerived => ({
	...derivedFacts(
		installation.closed,
		installation.laws,
		textDomainNames(installation.textPlans),
		installation.library
	),
	tables: snapshotTablesOf(installation),
	live: liveSourceOf(installation),
	params: installation.installedParams,
	planned: plannedGraph(
		installation.statements,
		installation.judge,
		installation.relationLocks,
		new Map(
			installation.routines.map((r) => [
				printObjectName(r.fn),
				pinsOf(r.plan, installation.settings.planAdvice)
			])
		)
	),
	indexSet: installation.indexSet,
	borrows: installation.borrows,
	roles: installation.worlds.flatMap((w) =>
		w.roles.map((r) => ({ login: LoginName(w.name), role: RoleName(r.name) }))
	)
})

/** The installation's report, which manifest.json records (SnapshotReport): each derived relation it keeps live with
 * why (liveDerivedOf), and each rule over a query whose probes spare a relation's added rows with its proofs
 * (provedOf). */
export const reportOf = (installation: Installation): SnapshotReport => ({
	liveDerived: liveDerivedOf(installation),
	proved: provedOf(installation)
})

/**
 * Each rule over a query whose probes spare a relation's added rows at some occurrence, by its law's identifier in code
 * point order, with each such relation in the order its law reads them and its covers (types.ts ProvedRelation), each
 * containment by its field pairs alone, so the record is the same wherever the schema was compiled.
 */
const provedOf = (
	installation: Installation
): Readonly<Record<string, NonEmptyReadonlyArray<ProvedRelation>>> =>
	Object.fromEntries(
		installation.laws.rules
			.toSorted((a, b) => compareStrings(a.law.id, b.law.id))
			.flatMap((rule) => {
				const [first, ...rest] = rule.covered.map((c): ProvedRelation => ({
					relation: c.relation,
					covers: mapNonEmpty(c.covers, (cover): ProvedCover => {
						if (cover.kind === "clock") {
							return { kind: "clock", fields: cover.fields, clocks: cover.clocks }
						}
						const pairs = mapNonEmpty(cover.containment.pairs, (p) => ({ from: p.from, to: p.to }))
						return cover.kind === "read"
							? { kind: "read", sibling: cover.sibling, pairs }
							: { kind: cover.kind, sibling: cover.sibling, pairs, key: cover.key }
					}),
					sides: c.sides
				}))
				return first === undefined ? [] : [[rule.law.id, [first, ...rest]] as const]
			})
	)

/** Why a derived relation is live, as manifest.json's report records it (types.ts LiveDerived): the condition of unit-locality
 * its definition lacks, the unit its upkeep would re-derive whole with why its delta form is no checked one, the refusal
 * of its table as its reason's text alone, the relation it copies, or that laws alone read it. */
const liveDerivedOfReason = (why: LiveReason): LiveDerived => {
	switch (why.kind) {
		case "notUnitLocal":
			return {
				kind: "notUnitLocal",
				condition: why.lacks.condition,
				detail: unitLocalityText(why.lacks)
			}
		case "unboundedUpkeep":
			return {
				kind: "unboundedUpkeep",
				unit: why.unit,
				fields: why.fields,
				delta: { reason: why.delta.reason, detail: uncheckedDeltaText(why.delta) }
			}
		case "recursion":
			return { kind: "recursion", unit: why.unit, fields: why.fields }
		case "unrepresentable":
			return { kind: "unrepresentable", detail: compileReasonText(why.refusal) }
		case "copy":
			return { kind: "copy", relation: why.relation }
		case "unserved":
			return { kind: "unserved" }
	}
}

/**
 * Each derived relation the installation keeps live, by name in code point order, with why (types.ts LiveDerived): the
 * condition of unit-locality its definition lacks, or the refusal of its table, stated as its reason's text alone, no
 * location in it, so the record is the same wherever the schema was compiled.
 */
const liveDerivedOf = (installation: Installation): Readonly<Record<string, LiveDerived>> =>
	Object.fromEntries(
		[...installation.checked.holdings()]
			.toSorted(([a], [b]) => compareStrings(a, b))
			.flatMap(([name, holding]): ReadonlyArray<readonly [string, LiveDerived]> =>
				holding.kind === "stored" || installation.checked.owned.relations[name]?.kind !== "derived"
					? []
					: [[name, liveDerivedOfReason(holding.why)]]
			)
	)

/**
 * The installation's live source in installed terms (live/notify.ts LiveSource): none where it serves no read;
 * otherwise each footprint table, an authored or a stored derived relation's, by its table's identifier, with the
 * identifiers of the columns of the fields it routes by, in code point order.
 */
const liveSourceOf = (installation: Installation): LiveSource => {
	const { live, names } = installation
	return live.kind === "none"
		? { kind: "none" }
		: {
				kind: "source",
				tables: Object.fromEntries(
					live.tables.map(
						(t) =>
							[
								names.relation(t.relation).name,
								t.routes.map((field) => names.column(t.relation, field)).toSorted(compareStrings)
							] as const
					)
				)
			}
}

/**
 * The compile facts of an installation whose closed relations' constants are named as `closed` names them, under its
 * law model `model`, its text domains `textDomains` and its library functions `library`: what a level's artifacts
 * compile under besides its codes, from a
 * snapshot (adapter/served/login.ts artifactsUnder) or, before the snapshot is written, from what the installation's
 * plan records (program/schema.ts plannedArtifacts): the installation's whole set of text domains and library functions
 * (derivedOf), its served programs' among them, so both name every refinement alike, and the canonical forms it
 * stores (CheckedSchema `storedForms`), in code point order, so both store each relation alike.
 */
export const derivedFacts = (
	closed: ClosedNames,
	model: LawModel,
	textDomains: TextDomainNames,
	library: ReadonlyArray<LibraryFn>
): CompileFacts => ({
	closed,
	fkCycles: model.fkCycles,
	references: model.references,
	textDomains,
	library,
	storedForms: [...model.checked.storedForms]
		.toSorted(([a], [b]) => compareStrings(a, b))
		.map(([form, reason]) => ({ form, reason }))
})

/** The target snapshot's content, built from the compiled installation of the current schema and workload, with the
 * bookkeeping objects added to its manifest (deploy/ledger/ledger.ts fileNameDomainObject, bookkeepingTables): each in
 * Setup, after the digest domain the tables' digest columns name, the ledger's file name domain first, which their
 * names are typed by, then the tables, the migrations ledger's folders first, then its files and its head, then the
 * drift check's proofs; PUBLIC's privileges on the file name domain revoked among the installation's PUBLIC revokes
 * (fileNameDomainRevoke); every login's SELECT on the ledger's folders and its head in Publish, and the ledger's folders and files
 * among the tables of the live source's publication (ledgerPublished), where the installation holds one. */
export const targetState = (input: TargetInput): Result.Result<SnapshotContent, CompileError> =>
	catchRefusal(() => {
		const { installation } = input
		const served = installation.served
		const schema = installation.names.schema
		const objects: Array<ManifestObject> = []
		/** Each bookkeeping table follows the installation's digest domain, which its digest columns name, so the first
		 * Setup file creates it after the domain (deploy/ledger/ledger.ts ColumnKind `digest`), and the ledger's file name
		 * domain, which its names' columns name (ColumnKind `name`), leads them. */
		const tables = mapNonEmpty(bookkeepingTables, (b) => b.object(schema))
		const bookkeeping = [fileNameDomainObject(schema), ...tables]
		const digestDomain = qualifiedIdent("domain", schema, identifierOf(identity.digestDomain()))
		const [ledger] = tables
		/** The objects this adds to the installation's or rewrites, whose named edges it adds (`edges`). */
		const added: Array<ManifestObject> = []
		for (const o of installation.manifest.objects) {
			const read = installed(o)
			if (read.kind === "publication") {
				const published = ledgerPublished(schema, read)
				objects.push(published)
				added.push(published)
			} else {
				objects.push(o)
			}
			if (o.ident === digestDomain) {
				for (const b of bookkeeping) {
					objects.push(b)
					added.push(b)
				}
			}
		}
		if (!objects.includes(ledger)) {
			defect(
				"an installation's manifest creates its digest domain, which the bookkeeping tables follow"
			)
		}
		const privileges = ledgerPrivilegesObject(schema, installationLogins(installation))
		if (privileges !== undefined) {
			objects.push(privileges)
			added.push(privileges)
		}
		/** The installation's edges, in its order (by the identities its objects' names were minted from), with every
		 * object its statements name (physical/obligations/graph.ts namedEdges); then each bookkeeping table's after the
		 * digest domain; then each object this adds or rewrites (the bookkeeping objects, the ledger's privileges, the
		 * publication) names, each edge once: the file name domain before the tables whose names it types, the ledger's
		 * privileges after the ledger. */
		const stated = [
			...installation.manifest.edges,
			...tables.map((b) => ({ from: digestDomain, to: b.ident })),
			...installation.manifest.objects.flatMap((o) =>
				o.kind === "publication" ? [{ from: ledger.ident, to: o.ident }] : []
			)
		]
		const edgeKey = (e: { readonly from: string; readonly to: string }): string =>
			`${e.from}\u0000${e.to}`
		const held = new Set(stated.map(edgeKey))
		const edges = [...stated]
		for (const e of namedEdges(objects, added)) {
			if (!held.has(edgeKey(e))) {
				held.add(edgeKey(e))
				edges.push(e)
			}
		}
		return {
			levels: levelsOf(installation),
			theory: theoryOf(installation, input.checks),
			manifest: {
				...installation.manifest,
				objects,
				edges,
				publicRevokes: [...installation.manifest.publicRevokes, fileNameDomainRevoke(schema)]
			},
			constraintToLaw: {
				tables: sortedOwners(installation.constraintToLaw.tables),
				domains: sortedOwners(installation.constraintToLaw.domains)
			},
			logins: sortedRecord(
				Object.fromEntries(installation.worlds.map((l) => [l.name, l.role] as const))
			),
			workload: served.access,
			live: installation.live,
			planAdvice: installation.settings.planAdvice,
			names: installation.naming.ledger()
		}
	})

const sortedRecord = <V>(record: Readonly<Record<string, V>>): Readonly<Record<string, V>> =>
	Object.fromEntries(Object.entries(record).toSorted(byKey))

/** One kind of owner's constraint laws, its owners and each owner's constraint names in key order. */
const sortedOwners = <V>(
	owners: Readonly<Record<string, Readonly<Record<string, V>>>>
): Readonly<Record<string, Readonly<Record<string, V>>>> =>
	sortedRecord(
		Object.fromEntries(
			Object.entries(owners).map(([owner, named]) => [owner, sortedRecord(named)] as const)
		)
	)

/** The form of a snapshot, before the canonical tags: what its fingerprint digests (contentForm), what its seal
 * digests (recordForm) and what its files write. Each record of the documented form holds exactly its documented
 * fields, and each installed statement is the statement itself, every clause stated, or its record. A key whose value is
 * absent is left out, as an undefined clause of a statement and the type's default operator class of an access path's
 * key are. The shell reads exactly the record back as the committed snapshot, once its seal holds
 * (boundary/snapshot.ts). */
type SnapshotForm = RecordOf<never>

/** A unit of snapshot.json laid out compact, on one line of its own, as its one canonical value: an installed
 * statement, the unit the diff compares and a review reads, so a changed statement is one changed line, and a login's
 * default alike; a level's law as an outcome names it; or an entry of the installation's planned queries, a reach, a
 * function or a relation, so the file's lines grow with its entries, never with the queries, triggers and names each
 * holds. */
class CompactLine {
	readonly value: SqlStatement | RecordedStatement | DescribedLaw | SnapshotForm
	constructor(value: SqlStatement | RecordedStatement | DescribedLaw | SnapshotForm) {
		this.value = value
	}
}

/** A value of the snapshot's form whose compact units, its installed statements and its levels' laws, are `S`: the units
 * themselves, which the fingerprint digests, or their CompactLines, which snapshot.json is written from. */
/** How the installation's calls write a relation (WrittenBy) as the snapshot records it, every field equality a plain
 * record. */
const writtenByForm = (by: WrittenBy): FormOf<never> => {
	if (by.kind === "direct") {
		return { kind: by.kind, roles: by.roles }
	}
	const fields = (fs: ReadonlyArray<EqualedField>): FormOf<never> =>
		fs.map((f) => ({ field: f.field, value: f.value }))
	return {
		kind: by.kind,
		inserts: by.inserts,
		updates: by.updates,
		deletes: by.deletes.map((d): FormOf<never> =>
			d.kind === "rows"
				? { kind: d.kind }
				: {
						kind: d.kind,
						fields: fields(d.fields),
						with: d.with.map((o) => ({ relation: o.relation, fields: fields(o.fields) }))
					}
		),
		grouped: by.grouped.map((g) => ({ relation: g.relation, fields: g.fields, columns: g.columns }))
	}
}

type FormOf<S> =
	| string
	| number
	| boolean
	| bigint
	| S
	| ReadonlyArray<FormOf<S>>
	| { readonly [key: string]: FormOf<S> }

/** A record of the snapshot's form whose installed statements are `S`. */
type RecordOf<S> = { readonly [key: string]: FormOf<S> }

/**
 * A record of the snapshot's form that writes each member of its source `T`, and no other, whose compact units are `S`:
 * mapped over `T`'s keys, so a member `T` gains is a type error until its form writes it, an optional member stays
 * optional, and a member `T` lacks is an excess property; a brand, a symbol key, is no member. Every projection of a
 * record of the snapshot's types is one (derivedForm, reportForm, contentForm, recordForm, runtimeForm, laidOutForm and the forms of
 * their members), so neither file and neither digest drops a member silently (ir/meaning-form.ts `nothing` holds a
 * meaning's forms alike).
 */
type FormRecord<T, S> = { readonly [K in keyof T as K extends string ? K : never]: FormOf<S> }
/** How a form holds its compact units: an installed statement, whole or recorded, a level's law, the form of a
 * login's default, and the form of an entry of the planned queries. */
interface Units<S> {
	readonly statement: (s: SqlStatement | RecordedStatement) => S
	readonly law: (l: DescribedLaw) => S
	readonly roleDefault: (d: LoginDefault) => FormOf<S>
	readonly planned: (entry: SnapshotForm) => FormOf<S>
}

/** A login's default as the snapshot records it: its role and its setting, a plain record. */
const roleDefaultForm = (d: LoginDefault): SnapshotForm => ({
	role: d.role,
	setting: { ...d.setting }
})

/** Each unit as itself. */
const asValues: Units<SqlStatement | RecordedStatement | DescribedLaw> = {
	statement: (s) => s,
	law: (l) => l,
	roleDefault: roleDefaultForm,
	planned: (entry) => entry
}

/** Each unit as its line of snapshot.json. */
const asLines: Units<CompactLine> = {
	statement: (s) => new CompactLine(s),
	law: (l) => new CompactLine(l),
	roleDefault: (d) => new CompactLine(roleDefaultForm(d)),
	planned: (entry) => new CompactLine(entry)
}

/** A field's writing as snapshot.json writes it: its kind, and its digest where it has one. */
const writingForm = (w: SnapshotWriting): FormOf<never> => {
	switch (w.kind) {
		case "caller":
		case "instant":
		case "place":
			return { kind: w.kind }
		case "generated":
		case "keyGenerated":
		case "drawn":
		case "accumulated":
			return { kind: w.kind, digest: w.digest }
	}
}

const fieldForm = (f: SnapshotField): FormRecord<SnapshotField, never> => ({
	name: f.name,
	column: f.column,
	typeDigest: f.typeDigest,
	writing: writingForm(f.writing)
})

/** A roster's codes as the snapshot writes them: `[{"kind":"live","handle":"a"},{"kind":"hole"},…]`. */
const codesForm = (codes: RosterCodes): FormOf<never> =>
	codes.map((slot): SnapshotForm =>
		slot.kind === "live" ? { kind: slot.kind, handle: slot.handle } : { kind: slot.kind }
	)

/** A roster's record without its codes, which snapshot.json holds (rostersForm): its kind, domain and level. */
const rosterHead = (r: Extract<SnapshotRelation, { readonly kind: "closed" }>): SnapshotForm => ({
	kind: r.kind,
	ident: r.ident,
	level: r.level
})

/** A relation's record (SnapshotRelation), each arm's members alone. */
const relationForm = (r: SnapshotRelation): SnapshotForm => {
	switch (r.kind) {
		case "derived":
			return { kind: r.kind, ident: r.ident, meaning: r.meaning }
		case "relation":
			return {
				kind: r.kind,
				ident: r.ident,
				mutable: r.mutable,
				level: r.level,
				fields: r.fields.map(fieldForm),
				primaryKey: r.primaryKey,
				attnums: r.attnums
			}
		case "closed":
			return { ...rosterHead(r), codes: codesForm(r.codes) }
	}
}

const lawForm = (l: SnapshotLaw): SnapshotForm => {
	switch (l.kind) {
		case "native":
			return { kind: l.kind, shape: l.shape, identity: l.identity }
		case "migration":
		case "trigger":
			return { kind: l.kind, shape: l.shape, identity: l.identity, digest: l.digest }
	}
}

const valuesForm = <V>(
	record: Readonly<Record<string, V>>,
	form: (v: V) => SnapshotForm
): SnapshotForm =>
	Object.fromEntries(Object.entries(record).map(([key, value]) => [key, form(value)] as const))

/** A relation's record as manifest.json writes it: a roster's without its codes, which snapshot.json holds
 * (rostersForm), any other's whole. */
const laidOutRelationForm = (r: SnapshotRelation): SnapshotForm =>
	r.kind === "closed" ? rosterHead(r) : relationForm(r)

/** The theory's form, each relation's record written by `relation`. */
const theoryForm = (
	t: SnapshotTheory,
	relation: (r: SnapshotRelation) => SnapshotForm
): FormRecord<SnapshotTheory, never> => ({
	relations: valuesForm(t.relations, relation),
	laws: valuesForm(t.laws, lawForm),
	spellings: t.spellings,
	locks: codesForm(t.locks)
})

/** Each roster's codes, by its declared name, as snapshot.json writes them. */
const rostersForm = (t: SnapshotTheory): SnapshotForm =>
	Object.fromEntries(
		Object.entries(t.relations).flatMap(([name, r]) =>
			r.kind === "closed" ? [[name, codesForm(r.codes)] as const] : []
		)
	)

const reasonForm = (r: PhysicalReason): SnapshotForm => {
	switch (r.kind) {
		case "law":
			return { kind: r.kind, law: r.law }
		case "access":
			return { kind: r.kind }
		case "enforcement":
			return { kind: r.kind, of: r.of }
		case "proof":
			return { kind: r.kind, premises: r.premises }
	}
}

/** An object of the compile's manifest as the fingerprint digests it: every statement whole, with its reasons, its
 * state and its phase. */
const objectForm = <S>(
	o: PhysicalObject<ManifestStatement>,
	units: Units<S>
): FormRecord<PhysicalObject<ManifestStatement>, S> => ({
	kind: o.kind,
	ident: o.ident,
	ddl: o.ddl.map(units.statement),
	reasons: o.reasons.map(reasonForm),
	state: o.state,
	phase: o.phase
})

/** An object as its record holds it and manifest.json writes it: its kind, its identity, its recorded statements and
 * what it is created after that they do not name (RecordedObject `unnamed`). */
const recordedObjectForm = <S>(
	o: RecordedObject,
	units: Units<S>
): FormRecord<RecordedObject, S> => ({
	kind: o.kind,
	ident: o.ident,
	ddl: o.ddl.map(units.statement),
	unnamed: o.unnamed
})

/** The members a manifest holds besides its objects, its dependencies and its comments: the logins' defaults and the
 * PUBLIC revokes, the compile's and the record's alike. */
const manifestRest = <S>(
	m: Pick<RecordedManifest, "roleDefaults" | "publicRevokes">,
	units: Units<S>
): FormRecord<Pick<RecordedManifest, "roleDefaults" | "publicRevokes">, S> => ({
	roleDefaults: m.roleDefaults.map((g) => ({
		setup: g.setup.map(units.statement),
		defaults: g.defaults.map(units.roleDefault)
	})),
	publicRevokes: m.publicRevokes.map(units.statement)
})

/** The compile's manifest as the fingerprint digests it, its edges in the compile's order. */
const manifestForm = <S>(
	m: InstallationManifest<ManifestStatement>,
	units: Units<S>
): FormRecord<InstallationManifest<ManifestStatement>, S> => ({
	objects: m.objects.map((o) => objectForm(o, units)),
	edges: m.edges.map((e) => ({ from: e.from, to: e.to })),
	...manifestRest(m, units),
	comments: m.comments.map(units.statement)
})

/** A manifest as its record holds it and manifest.json writes it: each object in install order with what it is created
 * after (recordedObjectForm), the rest (manifestRest), and each hashed identifier's display. */
const recordedManifestForm = <S>(
	m: RecordedManifest,
	units: Units<S>
): FormRecord<RecordedManifest, S> => ({
	objects: m.objects.map((o) => recordedObjectForm(o, units)),
	...manifestRest(m, units),
	displays: m.displays
})

/** An index's rows' JSON form (sql/requests.ts IndexRows): every row, or a partial index's predicate's text. */
const rowsForm = (rows: IndexRows<string>): SnapshotForm => {
	switch (rows.kind) {
		case "every":
			return { kind: "every" }
		case "partial":
			return { kind: "partial", predicate: rows.predicate }
	}
}

/** The JSON form of a program's access: its paths, in their canonical order, a partial index's predicate where one
 * asks it. */
const accessForm = (a: ProgramAccess): FormRecord<ProgramAccess, never> => ({
	paths: a.paths.map((p): SnapshotForm => ({
		relation: p.relation,
		derived: p.derived,
		method: p.method,
		keys: {
			equality: p.keys.equality.map((k): SnapshotForm => ({ field: k.field, dir: k.dir })),
			ordered: p.keys.ordered.map((k): SnapshotForm => ({ field: k.field, dir: k.dir }))
		},
		use: p.use,
		rows: rowsForm(p.rows)
	}))
})

/** The JSON form of a constant's functions (sql/constants.ts ConstantFunctions): its cells', and its payloads' or none. */
const functionsForm = (f: ConstantFunctions<Identifier<"closedConstant">>): SnapshotForm => ({
	cells: f.cells,
	payloads:
		f.payloads.kind === "codes" ? { kind: "codes", function: f.payloads.function } : { kind: "one" }
})

/** The JSON form of a closed payload coordinate (sql/constants.ts ClosedPayload), its members in their fixed order. */
const payloadForm = (p: ClosedPayload<Identifier<"closedConstant">>): SnapshotForm => {
	switch (p.kind) {
		case "roster":
			return { kind: p.kind, field: p.field, radix: p.radix }
		case "dictionary":
			return { kind: p.kind, field: p.field, radix: p.radix, dictionary: p.dictionary }
		case "pattern":
			return { kind: p.kind, field: p.field, radix: p.radix, dictionary: p.dictionary, are: p.are }
	}
}

/** The JSON form of a closed relation's constants as readers address them (NamedClosed), each payload field by its
 * kind (sql/constants.ts ClosedPayload) with exactly the functions that kind reads. */
const closedForm = (c: NamedClosed): FormRecord<NamedClosed, never> => ({
	constant: functionsForm(c.constant),
	key:
		c.key.kind === "product"
			? {
					kind: c.key.kind,
					coordinates: c.key.coordinates.map((k): SnapshotForm => ({
						field: k.field,
						radix: k.radix
					}))
				}
			: {
					kind: c.key.kind,
					owner: c.key.owner.map((k): SnapshotForm => ({ field: k.field, radix: k.radix })),
					block: c.key.block.map((b): SnapshotForm =>
						b.kind === "codes"
							? { kind: b.kind, field: b.field, radix: b.radix }
							: { kind: b.kind, field: b.field, count: b.count }
					),
					bases: functionsForm(c.key.bases),
					counts: c.key.counts.map(functionsForm),
					cells: c.key.cells
				},
	rows: { starts: c.rows.starts, bits: c.rows.bits, width: c.rows.width },
	payload: c.payload.map(payloadForm),
	functions: c.functions
})

/** The JSON form of a column an index key reads (IndexedColumn), its members in their fixed order. */
const indexedForm = (c: IndexedColumn): IndexedColumn =>
	c.kind === "field"
		? { kind: c.kind, field: c.field }
		: { kind: c.kind, holds: c.holds, laws: c.laws }

/** The JSON form of an index's key (SnapshotIndexKey): a column's (indexedForm), a suffix key's or a computed key's. */
const indexKeyForm = (k: SnapshotIndexKey): SnapshotForm => {
	switch (k.kind) {
		case "field":
		case "law":
			return indexedForm(k)
		case "suffix":
			return { kind: k.kind, of: indexedForm(k.of) }
		case "computed":
			return { kind: k.kind, text: k.text, reads: k.reads.map(indexedForm) }
	}
}

/**
 * The JSON form of a computed key's expression (sql/requests.ts ComputedKey), the SQL AST as the binder built it: each
 * member in the order it was built in, a member of no value (`undefined`) left out, as JSON leaves it, so the revived
 * expression reads every member alike.
 */
const exprForm = (value: Expr): FormOf<never> => valueForm(value, "an expression")

/**
 * The JSON form of a plain value (an expression, a literal, a type), every member in its order, each member that holds
 * undefined left out, as the canonical form leaves it out: a defect at anything no JSON value holds.
 */
const valueForm = (value: unknown, what: string): FormOf<never> => {
	const form = (v: unknown): FormOf<never> | undefined => {
		if (v === undefined) {
			return undefined
		}
		if (
			typeof v === "string" ||
			typeof v === "number" ||
			typeof v === "boolean" ||
			typeof v === "bigint"
		) {
			return v
		}
		if (Array.isArray(v)) {
			return v.map((x: unknown) => form(x) ?? defect(`an array member of ${what}`))
		}
		if (typeof v === "object" && v !== null) {
			return Object.fromEntries(
				Object.entries(v).flatMap(([k, x]) => {
					const f = form(x)
					return f === undefined ? [] : [[k, f] as const]
				})
			)
		}
		return defect(`a member of ${what}, a JSON value`)
	}
	return form(value) ?? defect(`${what}, a value`)
}

/** The installation's borrow facts as the installation records them (program/isolation/borrows.ts BorrowFacts). */
type BorrowFacts = Installation["borrows"]["facts"]
/** One relation's recorded borrow facts (program/isolation/borrows.ts RecordedRelation). */
type RecordedRelation = BorrowFacts["relations"][number]
/** A recorded law its triggers discharge (program/isolation/borrows.ts RecordedTriggerLaw). */
type RecordedTriggerLaw = RecordedRelation["facts"]["triggerLaws"][number]
/** A recorded witness's occurrence (program/isolation/borrows.ts RecordedOccurrence). */
type RecordedOccurrence = RecordedTriggerLaw["witnesses"][number]["rows"][number]
/** A recorded stored relation (program/isolation/borrows.ts StoredFacts). */
type StoredFacts = BorrowFacts["stored"][number]
/** A relation's recorded place in its unit (analysis/isolation/borrows.ts UnitPlace). */
type UnitPlace = BorrowFacts["units"][number]["place"]
/** A recorded generated law column (analysis/isolation/facts.ts GeneratedLawColumn). */
type GeneratedLawColumn = RecordedRelation["facts"]["generated"][number]
/** A recorded family group (analysis/isolation/facts.ts FamilyGroup). */
type FamilyGroup = RecordedRelation["facts"]["families"][number]
/** A recorded reference (analysis/isolation/facts.ts Reference). */
type Reference = RecordedRelation["facts"]["references"][number]

/**
 * The JSON form of the installation's borrow facts (program/isolation/borrows.ts BorrowFacts), each member written:
 * what a served compile from the snapshot alone proves every login's ChangeSets over.
 */
const borrowFactsForm = (f: BorrowFacts): FormRecord<BorrowFacts, never> => ({
	relations: f.relations.map((r) => ({ name: r.name, facts: relationFactsForm(r.facts) })),
	units: f.units.map((u) => ({ relation: u.relation, place: unitPlaceForm(u.place) })),
	stored: f.stored.map((s): FormRecord<StoredFacts, never> => ({
		relation: s.relation,
		withdrawing: s.withdrawing.map((w) => ({ relation: w.relation, side: w.side })),
		lineage: s.lineage.map((l) => ({
			holder: l.holder,
			fields: l.fields.map((x) => ({ field: x.field, holds: x.holds }))
		}))
	})),
	sealed: f.sealed,
	series: f.series
})

/** The JSON form of a unit place (analysis/isolation/borrows.ts UnitPlace). */
const unitPlaceForm = (p: UnitPlace): FormRecord<UnitPlace, never> => ({
	unit: p.unit,
	fields: p.fields.map((x) => ({ key: x.key, field: x.field }))
})

/** The JSON form of a witness's occurrence as the borrow facts record it (RecordedOccurrence). */
const occurrenceForm = (o: RecordedOccurrence): FormRecord<RecordedOccurrence, never> => ({
	relation: o.relation,
	fields: o.fields.map((x) => ({ field: x.field, class: x.class })),
	reads: o.reads
})

/** The JSON form of one relation's borrow facts (RecordedRelation `facts`), each member written. */
const relationFactsForm = (
	r: RecordedRelation["facts"]
): FormRecord<RecordedRelation["facts"], never> => ({
	triggerLaws: r.triggerLaws.map((t): FormRecord<RecordedTriggerLaw, never> => ({
		law: t.law,
		witnesses: t.witnesses.map((w) => ({
			rows: w.rows.map(occurrenceForm),
			present: w.present.map(occurrenceForm),
			absent: w.absent.map(occurrenceForm)
		})),
		held: t.held.kind === "unit" ? { kind: t.held.kind, unit: t.held.unit } : { kind: t.held.kind }
	})),
	keys: r.keys,
	primary: r.primary,
	exclusions: r.exclusions,
	generated: r.generated.map((g): FormRecord<GeneratedLawColumn, never> => ({
		column: g.column,
		field: g.field,
		reads: g.reads,
		pins: g.pins.map((p) => ({
			field: p.field,
			constant: {
				kind: p.constant.kind,
				spelled: p.constant.spelled,
				value: valueForm(p.constant.value, "a pinned field's literal"),
				type: valueForm(p.constant.type, "a pinned field's type")
			}
		})),
		pinned: g.pinned
	})),
	countedGroups: r.countedGroups,
	families: r.families.map((f): FormRecord<FamilyGroup, never> => ({
		owner: f.owner,
		group: f.group.map((g) => ({ field: g.field, owner: g.owner })),
		kept: f.kept
	})),
	references: r.references.map((x): FormRecord<Reference, never> => ({
		relation: x.relation,
		pairs: x.pairs.map((p) => ({ from: p.from, to: p.to })),
		checked: x.checked
	})),
	containments: r.containments.map((c) => ({
		from: c.from,
		to: c.to,
		pairs: c.pairs.map((p) => ({ from: p.from, to: p.to }))
	})),
	inserts:
		r.inserts.kind === "race"
			? { kind: r.inserts.kind, key: r.inserts.key }
			: { kind: r.inserts.kind },
	upkept: r.upkept
})

/** The JSON form of an index key's column (physical/indexes/coverage.ts KeyTerm), its members in their fixed order. */
const keyTermForm = (c: KeyTerm): SnapshotForm => {
	switch (c.kind) {
		case "computed":
			return { kind: c.kind, expr: exprForm(c.expr), text: c.text, reads: c.reads.map(keyTermForm) }
		case "suffix":
			return { kind: c.kind, of: keyTermForm(c.of) }
		case "field":
			return { kind: c.kind, field: c.field }
		case "law":
			return { kind: c.kind, column: c.column }
	}
}

/** The JSON form of a planned reach (physical/planned/graph.ts PlannedReach), its members in their fixed order. */
const reachForm = (r: PlannedReach): FormRecord<PlannedReach, never> => ({
	queries: r.queries,
	raises: r.raises,
	calls: r.calls,
	reads: r.reads,
	types: r.types,
	writes: r.writes.map((w) => ({
		relation: w.relation,
		event:
			w.event.kind === "update"
				? { kind: w.event.kind, columns: w.event.columns }
				: { kind: w.event.kind }
	})),
	locks: r.locks.map(lockForm),
	guarded: r.guarded.map((g) => ({ when: holdsForm(g.when), reach: g.reach }))
})

/** The JSON form of the indexes a lock keeps (physical/planned/graph.ts IndexDemand), its members in their fixed order. */
const demandForm = (d: IndexDemand): SnapshotForm => {
	switch (d.kind) {
		case "none":
		case "all":
			return { kind: d.kind }
		case "some":
			return { kind: d.kind, indexes: d.indexes }
	}
}

/** The JSON form of what a lock keeps of its relation (physical/planned/graph.ts PlannedLock), its members in their
 * fixed order. */
const lockForm = (l: PlannedLock): FormRecord<PlannedLock, never> => ({
	relation: l.relation,
	cold: demandForm(l.cold),
	warm: demandForm(l.warm)
})

/** The JSON form of a test of the judge's deltas (physical/planned/graph.ts PlannedHolds), its members in their fixed
 * order. */
const holdsForm = (h: PlannedHolds): SnapshotForm => {
	switch (h.kind) {
		case "rows":
			return { kind: h.kind, table: h.table, side: h.side }
		case "firing":
			return { kind: h.kind, atLeast: h.atLeast }
		case "standing":
			return { kind: h.kind, table: h.table, side: h.side }
		case "written":
			return { kind: h.kind, table: h.table }
		case "and":
		case "or":
			return { kind: h.kind, of: h.of.map(holdsForm) }
		case "not":
			return { kind: h.kind, of: holdsForm(h.of) }
	}
}

/**
 * The JSON form of the installation's planned queries (physical/planned/graph.ts PlannedGraph): each reach of its table,
 * each function and each relation one compact unit of `units`, a line of its own in snapshot.json (CompactLine), every
 * function, relation, trigger and domain naming its reach by its key.
 */
/** A planned body's form, each arm its own fields (PlannedBody). */
const bodyForm = (b: PlannedBody): PlannedBody => {
	switch (b.kind) {
		case "plpgsql":
			return { kind: b.kind, expressions: b.expressions }
		case "planned":
			return { kind: b.kind, plans: b.plans }
	}
}

const plannedForm = <S>(g: PlannedGraph, units: Units<S>): FormRecord<PlannedGraph, S> => ({
	reaches: Object.fromEntries(
		Object.entries(g.reaches).map(([key, r]) => [key, units.planned(reachForm(r))])
	),
	functions: Object.fromEntries(
		Object.entries(g.functions).map(([name, f]) => [
			name,
			units.planned(
				f.kind === "declared"
					? { kind: f.kind }
					: { kind: f.kind, reach: f.reach, body: bodyForm(f.body) }
			)
		])
	),
	relations: Object.fromEntries(
		Object.entries(g.relations).map(([name, r]) => [
			name,
			units.planned({
				read: r.read,
				row: r.row,
				triggers: r.triggers.map((t) => ({
					event: t.event,
					columns: t.columns,
					fires: t.fires,
					capture: t.capture,
					reach: t.reach,
					locks: t.locks.map(lockForm),
					probes: t.probes,
					unit: t.unit,
					body: bodyForm(t.body)
				})),
				indexes: r.indexes,
				toast: r.toast
			})
		])
	),
	domains: g.domains
})

/**
 * The JSON form of the installation's derived runtime facts (SnapshotDerived): each member's form by its owner, the
 * planned queries' entries each a unit of `units`.
 */
const derivedForm = <S>(d: SnapshotDerived, units: Units<S>): FormRecord<SnapshotDerived, S> => ({
	live: d.live,
	params: {
		patternDomains: d.params.patternDomains,
		domains: d.params.domains.map((c) => ({
			name: c.name,
			digest: c.digest,
			checked: c.checked
		}))
	},
	closed: Object.fromEntries([...d.closed].map(([name, c]) => [name, closedForm(c)] as const)),
	fkCycles: d.fkCycles,
	references: d.references.map((r) => ({ law: r.law, part: r.part })),
	textDomains: Object.fromEntries([...d.textDomains].toSorted(([a], [b]) => compareStrings(a, b))),
	library: d.library,
	storedForms: d.storedForms.map((f) => ({
		form: f.form,
		reason:
			f.reason.kind === "served"
				? { kind: f.reason.kind }
				: { kind: f.reason.kind, need: f.reason.need }
	})),
	planned: plannedForm(d.planned, units),
	indexSet: {
		indexes: d.indexSet.indexes.map((i) => ({
			relation: i.relation,
			method: i.method,
			keys: i.keys.map((k) => ({
				column: keyTermForm(k.column),
				dir: k.dir,
				opclass:
					k.opclass.kind === "default"
						? { kind: k.opclass.kind }
						: { kind: k.opclass.kind, schema: k.opclass.schema }
			})),
			unique: i.unique,
			rows:
				i.rows.kind === "every"
					? { kind: "every" }
					: { kind: "partial", predicate: i.rows.predicate },
			skipsNull: i.skipsNull.map(keyTermForm),
			standing: { kind: i.standing.kind },
			ref: {
				name: { schema: i.ref.name.schema, name: i.ref.name.name },
				method: i.ref.method,
				stores: i.ref.stores,
				returns: i.ref.returns
			}
		})),
		relations: Object.fromEntries(
			Object.entries(d.indexSet.relations).map(([relation, t]) => [
				relation,
				{
					holds: t.holds,
					datums: Object.fromEntries(
						Object.entries(t.datums).map(([column, x]) => [
							column,
							{ bytes: x.bytes, align: x.align, family: x.family }
						])
					),
					types: Object.fromEntries(
						Object.entries(t.types).map(([type, x]) => [
							type,
							{ bytes: x.bytes, align: x.align, family: x.family }
						])
					),
					endpoints: Object.fromEntries(
						Object.entries(t.endpoints).map(([column, x]) => [
							column,
							{ bytes: x.bytes, align: x.align, family: x.family }
						])
					),
					stored: t.stored
				}
			])
		)
	},
	borrows: {
		order: {
			ranked: d.borrows.order.ranked.map((l): BorrowLock => ({ ...l })),
			classes: codesForm(d.borrows.order.classes),
			escalable: d.borrows.order.escalable.map((l): BorrowLock => ({ ...l }))
		},
		writes: d.borrows.writes.map((w) => ({
			relation: w.relation,
			privileges: [...w.privileges],
			by: writtenByForm(w.by)
		})),
		facts: borrowFactsForm(d.borrows.facts)
	},
	roles: d.roles.map((r) => ({ login: r.login, role: r.role })),
	tables: Object.fromEntries(
		Object.entries(d.tables).map(([schema, tables]) => [
			schema,
			Object.fromEntries(
				Object.entries(tables).map(([name, t]) => [
					name,
					{
						relation: t.relation,
						indexes: Object.fromEntries(
							Object.entries(t.indexes).map(([n, i]) => [
								n,
								i.kind === "ordered"
									? {
											kind: i.kind,
											keys: i.keys.map((k) => ({ ...indexKeyForm(k), direction: k.direction })),
											reasons: i.reasons
										}
									: { kind: i.kind, keys: i.keys.map(indexKeyForm), reasons: i.reasons }
							])
						)
					}
				])
			)
		])
	)
})

/** The JSON form of the installation's report (SnapshotReport), which manifest.json records. */
const reportForm = (r: SnapshotReport): FormRecord<SnapshotReport, never> => ({
	liveDerived: r.liveDerived,
	proved: Object.fromEntries(
		Object.entries(r.proved).map(([law, relations]) => [
			law,
			relations.map((p) => ({
				relation: p.relation,
				covers: p.covers.map((c): SnapshotForm => {
					if (c.kind === "clock") {
						return { kind: c.kind, fields: c.fields, clocks: c.clocks }
					}
					const pairs = c.pairs.map((x) => ({ from: x.from, to: x.to }))
					return c.kind === "read"
						? { kind: c.kind, sibling: c.sibling, pairs }
						: { kind: c.kind, sibling: c.sibling, pairs, key: c.key }
				}),
				sides: p.sides
			}))
		])
	)
})

const levelsForm = <S>(levels: ReadonlyArray<SnapshotLevel>, units: Units<S>): FormOf<S> =>
	levels.map((l): FormRecord<SnapshotLevel, S> => ({
		name: l.name,
		schema: l.schema,
		fingerprint: l.fingerprint,
		bases: l.bases,
		laws: l.laws.map(units.law)
	}))

/** The members of a snapshot snapshot.json holds (runtimeForm); manifest.json holds every other (migrationForm). */
type RuntimeMember =
	| "kind"
	| "fingerprint"
	| "levels"
	| "constraintToLaw"
	| "live"
	| "planAdvice"
	| "names"

/** The members manifest.json holds besides the manifest (RuntimeMember). */
type Member = Exclude<keyof SnapshotContent, RuntimeMember | "manifest">
/** The members manifest.json holds besides the manifest, the theory's relations written by `relation`. */
const membersForm = (
	c: Pick<SnapshotContent, Member>,
	relation: (r: SnapshotRelation) => SnapshotForm
): FormRecord<Pick<ManifestJson, Member>, never> => ({
	theory: theoryForm(c.theory, relation),
	logins: c.logins,
	workload: valuesForm(c.workload, (programs) => valuesForm(programs, accessForm))
})

/** The members of a committed snapshot manifest.json holds, each relation's record written by `relation`, as the record
 * holds it (relationForm) or as manifest.json lays it out (laidOutRelationForm, a roster without its codes, which
 * snapshot.json holds): every member but the ones snapshot.json holds (runtimeForm). */
const migrationForm = <S>(
	s: DeploySnapshot,
	units: Units<S>,
	relation: (r: SnapshotRelation) => SnapshotForm
): FormRecord<Pick<ManifestJson, Member | "manifest">, S> => ({
	...membersForm(s, relation),
	manifest: recordedManifestForm(s.manifest, units)
})

/** The JSON form of a snapshot's content: every field of the snapshot but its fingerprint, its manifest the compile's
 * with every statement whole, the one value the fingerprint digests. */
const contentForm = <S>(
	c: SnapshotContent,
	units: Units<S>
): FormRecord<Omit<SnapshotContent, "kind">, S> => ({
	...membersForm(c, relationForm),
	manifest: manifestForm(c.manifest, units),
	levels: levelsForm(c.levels, units),
	constraintToLaw: c.constraintToLaw,
	live: liveForm(c.live),
	planAdvice: c.planAdvice,
	names: namesForm(c.names)
})

/** The JSON form of a committed snapshot whole, both its files' members joined, its fingerprint included and its
 * derived facts and report left out: the record `grizzle check` holds to the compile's (recordHolds). */
const recordForm = <S>(
	s: DeploySnapshot,
	units: Units<S>
): FormRecord<Omit<DeploySnapshot, "kind">, S> => ({
	...migrationForm(s, units, relationForm),
	levels: levelsForm(s.levels, units),
	constraintToLaw: s.constraintToLaw,
	live: liveForm(s.live),
	planAdvice: s.planAdvice,
	names: namesForm(s.names),
	fingerprint: s.fingerprint
})

/**
 * manifest.json's form, of a committed snapshot's files (SnapshotFile), its seal aside: every member of the record
 * snapshot.json does not hold, as it lays them out (migrationForm, laidOutRelationForm), and the installation's report
 * (reportForm).
 */
const laidOutForm = <S>(
	file: SnapshotFile,
	units: Units<S>
): FormRecord<Omit<ManifestJson, "seal">, S> => ({
	...migrationForm(file.snapshot, units, laidOutRelationForm),
	report: reportForm(file.report)
})

/** The JSON form of a namespace (core/naming.ts Namespace): its members as they are. */
const namespaceForm = (ns: Namespace): SnapshotForm => ({ ...ns })

/** The JSON form of a live name of the ledger. */
const liveNameForm = (live: LiveName): SnapshotForm =>
	live.kind === "named"
		? { kind: live.kind, name: live.name, namespace: namespaceForm(live.namespace) }
		: {
				kind: live.kind,
				name: live.name,
				namespace: namespaceForm(live.namespace),
				base: live.base,
				version: live.version,
				definition: live.definition
			}

/** The JSON form of a retired name of the ledger. */
const retiredForm = (r: Retired): SnapshotForm =>
	r.kind === "gone"
		? { kind: r.kind, name: r.name, namespace: namespaceForm(r.namespace) }
		: {
				kind: r.kind,
				name: r.name,
				namespace: namespaceForm(r.namespace),
				signature: r.signature,
				state: r.state
			}

/** The JSON form of the name ledger (SnapshotMembers `names`): its encoding, each live identity's name by its key, and
 * every retired name in the order it was retired. */
const namesForm = (n: NameLedger): SnapshotForm => ({
	encoding: n.encoding,
	live: Object.fromEntries(Object.entries(n.live).map(([k, v]) => [k, liveNameForm(v)] as const)),
	retired: n.retired.map(retiredForm)
})

/**
 * The JSON form of a live plan: its kind, and for one that reads, each footprint table's relation and the fields it
 * routes by.
 */
const liveForm = (plan: LivePlan): SnapshotForm =>
	plan.kind === "none"
		? { kind: plan.kind }
		: {
				kind: plan.kind,
				tables: plan.tables.map((t): SnapshotForm => ({ relation: t.relation, routes: t.routes }))
			}

/** snapshot.json's form, of a committed snapshot's files (SnapshotFile): the members DbLayer.make reads (ServedSnapshot),
 * the snapshot's fingerprint, every level, the constraint-to-law map, the live plan (`live`), each roster's codes
 * (`rosters`), which manifest.json's theory records without, and the installation's derived runtime facts (`derived`),
 * which the content and its fingerprint hold none of. */
const runtimeForm = <S>(
	{ snapshot: s, derived }: Pick<SnapshotFile, "snapshot" | "derived">,
	units: Units<S>
): FormRecord<SnapshotJson, S> => ({
	[formatKey]: formatOf.snapshot,
	fingerprint: s.fingerprint,
	levels: levelsForm(s.levels, units),
	constraintToLaw: s.constraintToLaw,
	live: liveForm(s.live),
	planAdvice: s.planAdvice,
	names: namesForm(s.names),
	rosters: rostersForm(s.theory),
	derived: derivedForm(derived, units)
})

/**
 * The finished snapshot: the target state, fingerprinted over its whole content, its manifest recorded
 * (snapshot/recorded.ts recordedManifest).
 */
export const finishSnapshot = (
	state: SnapshotContent
): Result.Result<DeploySnapshot, CompileError> =>
	Result.map(snapshotFingerprint(contentForm(state, asValues)), (fingerprint) => ({
		...state,
		kind: "installed",
		fingerprint,
		manifest: recordedManifest(state.manifest)
	}))

/**
 * snapshot.json's text of a form value, `head` before its first line and `tail` after its last: an installed statement
 * on one line, its compact canonical JSON, written in one pass (canonical.ts encode, the text writeCanonicalJson writes
 * of its JSON form); a scalar as its canonical JSON; a list or a record one item or member per
 * line, a record's keys in code point order.
 */
const formValue = (out: Lines, head: string, value: FormOf<CompactLine>, tail: string): void => {
	if (value instanceof CompactLine) {
		const compact = unwrap(encode(value.value, everyProperty))
		return out.line(`${head}${compact}${tail}`)
	}
	if (typeof value !== "object") {
		return jsonValue(out, head, unwrap(toJson(value, everyProperty)), tail)
	}
	return nestedValue(out, head, value, tail, formValue)
}

/** A snapshot file's text of its form: written with object keys in code point order and indented by tabs for review,
 * each installed statement compact on a line of its own (formValue), ending in a newline, as its chunks (core/lines.ts
 * chunkedTextOf), never joined, so no length bounds it. */
const fileText = (form: RecordOf<CompactLine>): TextChunks =>
	chunkedTextOf("\t", (out) => {
		formValue(out, "", form, "")
		out.line("")
	})

/** The texts of a snapshot's two files in `migrations/<schema>/`, of what they hold (SnapshotFile): snapshot.json, what
 * an application imports (runtimeForm), and manifest.json, every other member of the snapshot as it lays them out
 * (laidOutForm: migrationForm, laidOutRelationForm, and the installation's report), each member in one of them, as
 * SnapshotLayout states them, and the seal of both files as they lie (snapshotSeal). Together they are the committed
 * snapshot's canonical JSON form laid out for review, so a changed statement or dependency is one changed line and the
 * same snapshot is the same bytes on every machine. The fingerprint digests the content's canonical text
 * (contentForm), which no layout changes, and read.ts openSnapshot puts the two files back together. */
export const writeSnapshot = (file: SnapshotFile): Result.Result<SnapshotFiles, CompileError> =>
	catchRefusal(() => ({
		snapshot: fileText(runtimeForm(file, asLines)),
		manifest: fileText({
			...laidOutForm(file, asLines),
			seal: unwrap(snapshotSeal(runtimeForm(file, asValues), laidOutForm(file, asValues)))
		})
	}))

/**
 * snapshot.json's text alone (writeSnapshot's `snapshot`): what a reader that compiles under the snapshot as an
 * application imports it reads, without manifest.json's, which only a writer of the files needs.
 */
export const writeRuntimeSnapshot = (
	file: Pick<SnapshotFile, "snapshot" | "derived">
): Result.Result<TextChunks, CompileError> =>
	catchRefusal(() => fileText(runtimeForm(file, asLines)))

/**
 * Whether the derived runtime facts snapshot.json records and the report manifest.json records, as read
 * (JoinedSnapshot `derived`, `report`), are `computed`'s, the ones the compile derives (derivedOf, reportOf): their
 * canonical texts are equal (derivedForm, reportForm). A member missing, or another compile's facts, are not; `grizzle
 * check` refuses them and `grizzle generate` writes both files again, with no migration, since neither is part of the
 * fingerprinted content.
 */
export const derivedHolds = (
	recorded: Pick<CommittedSnapshot, "derived" | "report">,
	computed: Pick<SnapshotFile, "derived" | "report">
): boolean =>
	canonicalEquals(recorded.derived, derivedForm(computed.derived, asValues)) &&
	canonicalEquals(recorded.report, reportForm(computed.report))

/**
 * Whether a committed snapshot, as its files record it, is `computed`, the record of the snapshot the compile reaches
 * (finishSnapshot): their canonical texts are equal (recordForm), their seals' value. A committed record is trusted by
 * its seal alone, which no fingerprint binds to the content any more, since the record holds a body by its digest; so
 * where the fingerprints are one, `grizzle check` holds the record to the compile's and refuses any other, and `grizzle
 * generate` writes manifest.json again, with no migration.
 */
export const recordHolds = (committed: DeploySnapshot, computed: DeploySnapshot): boolean =>
	canonicalEquals(recordForm(committed, asValues), recordForm(computed, asValues))
