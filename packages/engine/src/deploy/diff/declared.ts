import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { isCanonicalName } from "#compiler/analysis/derived/canonical.ts"
import { carriedOn, spelledAxis } from "#compiler/analysis/theory/families.ts"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import { canonicalEquals, Refusal } from "#compiler/core/canonical.ts"
import { catchRefusal } from "#compiler/core/canonical.ts"
import {
	type Misdeclaration,
	misdeclared,
	type Named,
	namedSpelling,
	undeclaredDrop
} from "#compiler/core/errors.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import {
	conversionOf,
	type DeclaredName,
	declaredAlike,
	type HeldName,
	identifierOf,
	identity,
	type Identity,
	parseDeclaredName,
	type TemporaryCensus
} from "#compiler/core/identity.ts"
import type { ColumnIdent, Identifier, LawId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type Aside,
	asideName,
	roleAsideName,
	asideStatements,
	type AsidePart,
	partRenames,
	relationAside,
	ownsIndex,
	setAside,
	withNames
} from "#compiler/deploy/diff/aside.ts"
import type { Declarations, WrittenTable } from "#compiler/deploy/diff/plan.ts"
import { drawnWriting, fieldWriting } from "#compiler/deploy/snapshot/build.ts"
import {
	type AnyObject,
	installed,
	objectTable,
	type PartOf,
	partsAt,
	partsByTable
} from "#compiler/deploy/snapshot/objects.ts"
import {
	type RecordedObject,
	type RecordedStatement,
	recordedDdl,
	renamedUnnamed,
	transformRecorded,
	type WholeStatement
} from "#compiler/deploy/snapshot/recorded.ts"
import {
	type DeclaredRelation,
	type InstallationState,
	levelSchemaOf,
	type SnapshotContent,
	type SnapshotLaw,
	type SnapshotRelation,
	type SnapshotWriting,
	writingClass
} from "#compiler/deploy/snapshot/types.ts"
import type { LawChecks, MigrationCheck } from "#compiler/deploy/snapshot/violation.ts"
import {
	type HandleRenames,
	type PreviousRoster,
	rosterCodec,
	type RosterRenames
} from "#compiler/ir/codes.ts"
import type { SideDesc } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { Family } from "#compiler/ir/family.ts"
import type { LawField } from "#compiler/ir/law.ts"
import { type CarriedFiller, type FillSpelling, fillersOf } from "#compiler/laws/model/fillers.ts"
import type { LawColumnPlan } from "#compiler/laws/model/plan.ts"
import {
	type PreviousNames,
	restatedBy,
	restatedLaw,
	restatedLawColumn,
	type RestatingSpelling
} from "#compiler/laws/model/restate.ts"
import { rosterConstants } from "#compiler/physical/ddl/constants.ts"
import { rowFunctionIdentity } from "#compiler/physical/ddl/row-functions.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import type { DescribedLaw } from "#compiler/physical/install/plan.ts"
import {
	innerIdent,
	namedIdent,
	parseIdent,
	qualifiedIdent
} from "#compiler/physical/obligations/graph.ts"
import { matchAre } from "#compiler/scalar/regex/admit.ts"
import {
	type ManifestAlterTableAction,
	type ManifestStatement,
	type ColumnDef,
	type Expr,
	type ForeignKeyColumn,
	type Grantee,
	heldDefinition,
	type InlineConstraint,
	type KeyColumn,
	type ObjectName,
	type SqlStatement,
	type TableConstraint,
	nameKey,
	type NameKey
} from "#compiler/sql/ast.ts"
import {
	type AstHooks,
	identityHooks,
	ownColumnHooks,
	Transform,
	transformExpr,
	transformStatement
} from "#compiler/sql/transform.ts"

/** A roster a schema declares, by its name, with its live handles: an ir/scalar.ts Roster, or a drafted codec's. */
export interface LiveRoster {
	readonly closed: HeldName
	readonly handles: ReadonlyArray<string>
}

/**
 * The handle renames `declared` declares, each checked once, against what the draft of schema `schema` starts from and
 * the rosters it declares: the one check of a handle rename, which the codes a draft drafts (ir/codes.ts draftCodebook)
 * and the renames a migration carries out (applyDeclarations) both read, so no code is drafted under a rename the draft
 * refuses. Each renames a live handle of a roster the previous installation records (`renameUnheld`) to a handle the
 * schema's roster its new side names declares (`renameUndeclared`), that roster the one the old side's continues as
 * (rosterFates `fates`, `renameAcross`), each rename checked so in turn; then no handle is renamed twice
 * (`renamedTwice`) or two onto one (`renamedOnto`). By the schema's roster, each old handle to its new one.
 */
export const handleRenames = (
	previous: InstallationState,
	fates: ReadonlyArray<PreviousRoster>,
	declared: Declarations,
	rosters: ReadonlyArray<LiveRoster>,
	schema: string
): Result.Result<RosterRenames, CompileError> =>
	catchRefusal(() => {
		const label = `grizzle generate of schema ${schema}`
		const checked = declared.renames.flatMap((r) => {
			if (r.kind !== "handle") {
				return []
			}
			const { from, to } = r
			const refuse = (m: Misdeclaration): never => {
				throw new Refusal(misdeclared(SourceLoc(label, [namedSpelling(from)]), m))
			}
			const was = heldIn(previous.theory.relations, from.roster)
			if (
				was?.kind !== "closed" ||
				!was.codes.some((c) => c.kind === "live" && c.handle === from.handle)
			) {
				return refuse({ kind: "renameUnheld", from, to })
			}
			const now = rosters.find((roster) => roster.closed === to.roster)
			if (now === undefined || !now.handles.includes(to.handle)) {
				return refuse({ kind: "renameUndeclared", from, to })
			}
			const fate = fates.find((f) => f.codec.roster === from.roster)?.fate
			if (fate?.kind !== "continued" || fate.as !== now.closed) {
				return refuse({ kind: "renameAcross", from, to })
			}
			return [{ roster: now.closed, from, to }]
		})
		const renames = new Map<HeldName, Map<string, string>>()
		for (const { roster, from, to } of checked) {
			const refuse = (n: Named, m: Misdeclaration): never => {
				throw new Refusal(misdeclared(SourceLoc(label, [namedSpelling(n)]), m))
			}
			const handles = renames.getOrInsertComputed(roster, () => new Map<string, string>())
			if (handles.has(from.handle)) {
				return refuse(from, { kind: "renamedTwice", from })
			}
			if ([...handles.values()].includes(to.handle)) {
				return refuse(to, { kind: "renamedOnto", to })
			}
			handles.set(from.handle, to.handle)
		}
		return new Map(
			[...renames].map(([roster, handles]): readonly [HeldName, HandleRenames] => [roster, handles])
		)
	})

/**
 * The level renames `declarations` declares, each checked once against the record the crossing starts from, `previous`,
 * and the target, `target`: by the previous level's name, the target level's. A rename's old level is one the record
 * holds (`renameUnheld`), its new one one the target declares (`renameUndeclared`), and a name the record holds of a
 * level no rename moves is one no rename moves another onto (`renamedOnto`); each level is named as the naming door
 * reads names (declaredAlike). The crossing renames each level's schema and its schema of whole views in place
 * (deploy/diff/renamed.ts), never dropping and creating them; a level neither renamed nor held alike by the target is
 * the crossing's to refuse.
 */
export const levelRenames = (
	previous: Pick<InstallationState, "levels">,
	target: Pick<SnapshotContent, "levels" | "key">,
	declarations: Declarations
): Result.Result<ReadonlyMap<string, string>, CompileError> =>
	catchRefusal(() => {
		const label = `grizzle generate of installation ${target.key}`
		const refuse = (n: Named, m: Misdeclaration): never => {
			throw new Refusal(misdeclared(SourceLoc(label, [namedSpelling(n)]), m))
		}
		const levelIn = (
			levels: ReadonlyArray<{ readonly name: string }>,
			name: DeclaredName
		): string | undefined => levels.find((l) => declaredAlike(declared(l.name), name))?.name
		const renamed = new Map<string, string>()
		for (const r of declarations.renames) {
			if (r.kind !== "level") {
				continue
			}
			const { from, to } = r
			const was = levelIn(previous.levels, from.level)
			const now = levelIn(target.levels, to.level)
			if (was === undefined) {
				return refuse(from, { kind: "renameUnheld", from, to })
			}
			if (now === undefined) {
				return refuse(from, { kind: "renameUndeclared", from, to })
			}
			if ([...renamed.values()].includes(now)) {
				return refuse(to, { kind: "renamedOnto", to })
			}
			renamed.set(was, now)
		}
		for (const r of declarations.renames) {
			if (r.kind !== "level") {
				continue
			}
			const kept = levelIn(previous.levels, r.to.level)
			if (kept !== undefined && !renamed.has(kept)) {
				return refuse(r.to, { kind: "renamedOnto", to: r.to })
			}
		}
		return renamed
	})

/**
 * The objects of the record `previous` the drops `declarations` declares end, by their graph identities
 * (physical/obligations/graph.ts): a dropped relation's table or roster's domain, in its level's schema, with its whole
 * view; a dropped login's role and each theory role whose membership is in it, with each one's privileges; a dropped
 * level's schema and its schemas of whole views, with every relation it declares and their whole views; a declared
 * retired table (`--drop !<schema>.<table>`, retiredHeld) itself. What a crossing
 * may drop beside what a migration builds again (deploy/diff/renamed.ts refuseRecreation): every other drop of a held
 * schema, table, view or role is one no declaration names.
 */
export const declaredDropIdents = (
	previous: InstallationState,
	declarations: Declarations
): ReadonlySet<string> => {
	const relationIdents = (r: DeclaredRelation): ReadonlyArray<string> => {
		const schema = levelSchemaOf(previous, r)
		return r.kind === "relation"
			? [qualifiedIdent("table", schema, r.ident)]
			: [qualifiedIdent("domain", schema, r.ident)]
	}
	/** Each whole view of the record, by its relation's table name, as `view:<schema>.<name>`. */
	const wholeViews = (names: ReadonlySet<string>): ReadonlyArray<string> =>
		previous.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return o.kind === "view" && g.kind === "view" && names.has(g.name) ? [o.ident] : []
		})
	const out = new Set<string>()
	for (const d of declarations.drops) {
		switch (d.kind) {
			case "relation": {
				const r = heldAlike(previous.theory.relations, d.relation)
				if (r !== undefined) {
					for (const id of [...relationIdents(r), ...wholeViews(new Set([r.ident]))]) {
						out.add(id)
					}
				}
				break
			}
			case "login": {
				const held = loginIn(previous.logins, d.login)
				if (held === undefined) {
					break
				}
				const roles = new Set<string>([
					held.role,
					...previous.manifest.objects.flatMap((o) => {
						const v = o.kind === "membership" ? installed(o) : undefined
						return v?.kind === "membership" && v.grant.to === held.role ? [v.grant.role] : []
					})
				])
				for (const role of roles) {
					out.add(namedIdent("role", role))
					out.add(namedIdent("privileges", role))
					out.add(namedIdent("membership", role))
				}
				break
			}
			case "level": {
				const at = previous.levels.findIndex((l) => declaredAlike(declared(l.name), d.level))
				const level = previous.levels[at]
				if (level === undefined) {
					break
				}
				out.add(namedIdent("schema", level.schema))
				const relations = Object.values(previous.theory.relations).flatMap((r) =>
					r.kind !== "derived" && r.level === at ? [r] : []
				)
				for (const r of relations) {
					for (const id of relationIdents(r)) {
						out.add(id)
					}
				}
				const views = wholeViews(new Set(relations.map((r) => r.ident)))
				for (const id of views) {
					out.add(id)
					const g = parseIdent(id)
					if ("schema" in g) {
						out.add(namedIdent("schema", g.schema))
					}
				}
				break
			}
			case "retired": {
				const ident = qualifiedIdent("table", d.schema, d.table)
				if (retiredHeld(previous).has(ident)) {
					out.add(ident)
				}
				break
			}
			case "field":
			case "handle":
				break
		}
	}
	return out
}

/**
 * The tables of `record` a `--drop !<schema>.<table>` may name (core/errors.ts Named `retired`), by their graph
 * identities: each table grizzle made, neither a stored relation's (whose drop its relation's declaration names) nor a
 * stored derived relation's (drawn again).
 */
export const retiredHeld = (record: InstallationState): ReadonlySet<string> => {
	const relations = new Set(
		Object.values(record.theory.relations).flatMap((r) =>
			r.kind === "relation" ? [qualifiedIdent("table", levelSchemaOf(record, r), r.ident)] : []
		)
	)
	return new Set(
		record.manifest.objects.flatMap((o) => {
			const g = parseIdent(o.ident)
			return g.kind === "table" && o.kind !== "storedTable" && !relations.has(o.ident)
				? [o.ident]
				: []
		})
	)
}

/**
 * A draft's declarations (`--rename`, `--drop`) applied to the previous snapshot: the statements that carry out its
 * renames, which run first, and the previous snapshot as it stands after them, which the diff compares with the target.
 * A renamed relation, field or login is then one identity under its target name, so the diff changes it in place and
 * never reads a drop and an addition as one.
 */
export interface Applied {
	readonly statements: ReadonlyArray<SqlStatement>
	readonly previous: InstallationState
}

/** The key a name is told apart by: its kind and its spelling, a login's name by its conversion, which names its role
 * (core/identity.ts declaredAlike). */
const keyOf = (n: Named): string =>
	n.kind === "login" ? `login ${conversionOf(n.login)}` : `${n.kind} ${namedSpelling(n)}`

const sameNamed = (a: Named, b: Named): boolean => keyOf(a) === keyOf(b)

/** A snapshot's record name as a declared name: grizzle wrote it, so one the rule refuses is a defect. */
const declared = (name: string): DeclaredName => {
	const parsed = parseDeclaredName(name)
	if (!parsed.ok) {
		defect(`the snapshot records ${JSON.stringify(name)} under a declared name`)
	}
	return parsed.value
}

/**
 * A snapshot's relation record name: a declared name, or none for an anonymous canonical relation's
 * (analysis/derived/canonical.ts canonicalName), which names its relation by its form alone, so no declaration renames
 * or drops it and no other name is alike it. grizzle wrote it, so one that is neither is a defect.
 */
const relationName = (name: string): DeclaredName | undefined =>
	isCanonicalName(name) ? undefined : declared(name)

const heldIn = (
	relations: Readonly<Record<string, SnapshotRelation>>,
	name: string
): DeclaredRelation | undefined => {
	const r = relations[name]
	return r === undefined || r.kind === "derived" ? undefined : r
}

/** Whether two names a snapshot records are alike (core/identity.ts declaredAlike): the naming door derives a relation's
 * table or roster domain, and a field's column, from its name's conversion, so two alike names are one installed
 * object, which a respelling keeps as it stands. */
const alike = (a: string, b: string): boolean => declaredAlike(declared(a), declared(b))

/** Names a snapshot records, grouped by their conversion (core/identity.ts declaredAlike), each group in the order the
 * names were given, an anonymous canonical relation's in none (`relationName`): every name is parsed and converted
 * once, as the groups are built, so the names alike a name are one lookup by its conversion. */
class AlikeNames {
	readonly #names: ReadonlySet<string>
	readonly #groups = new Map<string, Array<string>>()

	constructor(names: ReadonlyArray<string>) {
		this.#names = new Set(names)
		for (const name of names) {
			const spelled = relationName(name)
			if (spelled !== undefined) {
				this.#groups.getOrInsertComputed(conversionOf(spelled), () => []).push(name)
			}
		}
	}

	/** Whether `name` is one of these. */
	has(name: string): boolean {
		return this.#names.has(name)
	}

	/** The first of `own` and the names alike it among these, in their order, that `holds`. */
	first(own: string, holds: (name: string) => boolean): string | undefined {
		const alikeOwn = this.#groups.get(conversionOf(own)) ?? []
		return [own, ...alikeOwn.filter((n) => n !== own)].find(holds)
	}
}

/** The stored relation's or roster's record of `relations` under a name alike `name`, its own first: one relation,
 * whatever spelling of its conversion a version declares it under. */
const heldAlike = (
	relations: Readonly<Record<string, SnapshotRelation>>,
	name: string
): DeclaredRelation | undefined => {
	const found = new AlikeNames(Object.keys(relations)).first(
		name,
		(n) => heldIn(relations, n) !== undefined
	)
	return found === undefined ? undefined : heldIn(relations, found)
}

/** Whether a previous record and a target's are one installed holder: of one kind, a stored relation's table or a
 * roster's domain, in one level's schema (levelSchemaOf). A relation moved to another level is a new table there, and
 * the one it leaves ends: its drop is declared, never carried as a rename. */
const sameHolder = (
	previous: Pick<InstallationState, "levels">,
	was: DeclaredRelation,
	target: Pick<InstallationState, "levels">,
	now: DeclaredRelation
): boolean => was.kind === now.kind && levelSchemaOf(previous, was) === levelSchemaOf(target, now)

/** Whether grizzle draws a field's values again, so its drop loses nothing its caller wrote: a generated, drawn or
 * accumulated field. A caller's field holds the caller's values, and an instant the database's clock at each row's
 * write. */
const drawnAgain = (writing: SnapshotWriting): boolean => writingClass[writing.kind] !== "retained"

/** A login a snapshot records, under its record's name, by its PostgreSQL role. */
interface HeldLogin {
	readonly name: string
	readonly role: Identifier<"login">
}

/** The login of `logins` whose name is alike `name` (core/identity.ts declaredAlike): the naming door derives a login's
 * role from its name's conversion, so two alike names are one login. */
const loginIn = (
	logins: Readonly<Record<string, Identifier<"login">>>,
	name: DeclaredName
): HeldLogin | undefined => {
	for (const [held, role] of Object.entries(logins)) {
		if (declaredAlike(declared(held), name)) {
			return { name: held, role }
		}
	}
	return undefined
}

/**
 * The previous snapshot under the draft's declarations, and the statements that carry them out; or the refusal of a
 * declaration that names what the previous snapshot or the target does not hold as it says, of two renames of one name
 * or to one name, each Misdeclared, naming what it misses (core/errors.ts Misdeclaration), and of every drop no
 * declaration names (UndeclaredDrop), each stored state the previous snapshot holds
 * and the target, under the declared renames, no longer does (plan.ts Declarations): each stored relation and roster;
 * each field of a relation both hold, but a field grizzle draws again (a generated, drawn or accumulated one); each
 * roster handle whose code the target's codes hold as a hole; and each login. Data a migration loses is lost only where
 * it says so.
 *
 * A name a rename takes ends its previous holder: a relation whose table name a renamed relation takes, a field whose
 * column a renamed field takes, and a login whose role a renamed login takes, each not renamed itself, is dropped, and
 * its drop is declared, even where the target declares a name of its own alike; the target's holds the renamed one.
 *
 * A renamed relation or roster is first renamed aside with every name it owns (aside.ts relationAside), as is each
 * relation dropped whose name a rename takes, so any order of renames is free of the names it moves into, a swap or a
 * chain included; then each renamed one is renamed from its aside name to the target's. A roster's sets' bits domain
 * and its constants, named by its spelling, are renamed with it, and where an alike spelling only respells it too
 * (renamedSnapshot, pairedConstants). A renamed field is renamed in place, through its own aside name, on its relation
 * under the target's name, and PostgreSQL carries the rename into everything built over the column, so the previous
 * snapshot names it under its new name there too (withColumns). A law column, named by what it holds, its relations,
 * fields, handles and laws among them, is renamed in place the same way when a declaration only renames what it holds
 * (lawColumnRenames). Then each key, check and index of every table both installations hold is paired by definition
 * with the target's, its columns read under their new names, and renamed to the target's name for it (pairedParts),
 * whatever moved its name: a declaration, a handle a declaration renames that its law's identity spells, or an alias
 * that names its relation's keys anew; the diff builds again only what the target defines otherwise. A drawn or
 * accumulated field's record of what fills it reads as the target's when a declaration only renames its filler
 * (restatedWritings), and a law's record of its check as the target's check of it (`checks`) when a declaration only
 * renames what the check reads (restatedLaws). Law columns, fillers and checks are restated under the previous
 * snapshot's names (previousNames), so the migration keeps their values and draws and checks nothing again. A renamed
 * handle keeps its code: the codes were drafted under the rename (ir/codes.ts draftCodebook), so nothing more is
 * drafted for it. A renamed login's role is renamed in place the same way, through its aside name (loginRenamed).
 */
export const applyDeclarations = (
	previous: InstallationState,
	target: SnapshotContent,
	installation: Installation,
	declarations: Declarations,
	renames: RosterRenames,
	fates: ReadonlyArray<PreviousRoster>,
	temporaries: TemporaryCensus,
	checks: LawChecks
): Applied => {
	const loc = SourceLoc(`grizzle generate of installation ${target.key}`, [])
	/** The refusal of a declaration naming `n`, for `m`. */
	const refuse = (n: Named, m: Misdeclaration): never => {
		throw new Refusal(misdeclared(SourceLoc(loc.label, [namedSpelling(n)]), m))
	}
	const before = previous.theory.relations
	const after = target.theory.relations
	/** The relation renames, previous name to target name, each checked to rename one stored relation or roster. */
	const renamed = new Map<string, string>()
	for (const r of declarations.renames) {
		if (r.kind !== "relation") {
			continue
		}
		const was = heldIn(before, r.from.relation)
		const now = heldIn(after, r.to.relation)
		if (was === undefined) {
			return refuse(r.from, { kind: "renameUnheld", from: r.from, to: r.to })
		}
		if (now === undefined) {
			return refuse(r.from, { kind: "renameUndeclared", from: r.from, to: r.to })
		}
		if (!sameHolder(previous, was, target, now)) {
			return refuse(r.from, { kind: "renameAcross", from: r.from, to: r.to })
		}
		renamed.set(r.from.relation, r.to.relation)
	}
	/** The target name of a previous relation: its declared rename's, or its own. */
	const targetName = (relation: string): string => renamed.get(relation) ?? relation
	/** The names the relation renames take, as the tables and domains they are installed under. */
	const takenIdents = new Set(
		[...renamed.values()].flatMap((to) => {
			const now = heldIn(after, to)
			return now === undefined ? [] : [now.ident]
		})
	)
	/** Whether a previous relation's name is taken by a rename of another. */
	const taken = (name: string, r: SnapshotRelation): boolean =>
		!renamed.has(name) && takenIdents.has(r.ident)
	/** The target's record of the stored relation or roster the previous relation `name` continues as: under its
	 * declared rename or a name alike its own, of its kind, in its level's schema (sameHolder), its name taken by no
	 * rename of another; none where it ends, so its drop is declared. */
	const continued = (name: string): DeclaredRelation | undefined => {
		const was = heldIn(before, name)
		const now = heldAlike(after, targetName(name))
		return was === undefined ||
			now === undefined ||
			!sameHolder(previous, was, target, now) ||
			taken(name, was)
			? undefined
			: now
	}
	/** The field renames, by the previous relation's name, previous field to target field. */
	const fields = new Map<string, Map<string, string>>()
	/** The columns the field renames take, by the previous relation's name. */
	const takenColumns = new Map<string, Set<string>>()
	for (const r of declarations.renames) {
		if (r.kind !== "field") {
			continue
		}
		const { from, to } = r
		const was = heldIn(before, from.relation)
		const now = heldIn(after, to.relation)
		const into = now?.kind === "relation" ? now.fields.find((f) => f.name === to.field) : undefined
		if (was?.kind !== "relation" || !was.fields.some((f) => f.name === from.field)) {
			return refuse(from, { kind: "renameUnheld", from, to })
		}
		if (into === undefined) {
			return refuse(from, { kind: "renameUndeclared", from, to })
		}
		if (!alike(targetName(from.relation), to.relation) || continued(from.relation) === undefined) {
			return refuse(from, { kind: "renameAcross", from, to })
		}
		const of = fields.getOrInsertComputed(from.relation, () => new Map<string, string>())
		of.set(from.field, to.field)
		const columns = takenColumns.getOrInsertComputed(from.relation, () => new Set<string>())
		columns.add(into.column)
	}
	/** Whether a previous field's column is taken by a rename of another field of its relation. */
	const fieldTaken = (
		relation: string,
		field: { readonly name: string; readonly column: string }
	) =>
		fields.get(relation)?.has(field.name) !== true &&
		takenColumns.get(relation)?.has(field.column) === true
	/** Whether a previous field, neither renamed nor taken, is one the target declares again on its relation, under its
	 * name, as a field grizzle draws or accumulates: a declared drop of it drops its stored values, and the target's is
	 * new to the migration, drawn anew over the stored rows. */
	const drawnAnew = (
		relation: string,
		field: { readonly name: string; readonly column: string }
	): boolean => {
		const now = continued(relation)
		const again =
			now?.kind === "relation" ? now.fields.find((x) => alike(x.name, field.name)) : undefined
		return (
			again !== undefined &&
			drawnBy(again.writing) &&
			fields.get(relation)?.has(field.name) !== true &&
			!fieldTaken(relation, field)
		)
	}
	/** The handle renames, by the target's roster, each target handle to its previous name, as handleRenames checked
	 * them. */
	const handles = new Map(
		[...renames].map(([roster, held]) => [
			roster,
			new Map([...held].map(([from, to]) => [to, from] as const))
		])
	)
	/** The handles the renames take away from each previous roster, the one each target roster continues. */
	const handlesAway = new Map(
		fates.flatMap(({ codec, fate }) => {
			const held = fate.kind === "continued" ? renames.get(fate.as) : undefined
			return held === undefined ? [] : [[codec.roster, new Set(held.keys())] as const]
		})
	)
	/** The login renames, by the previous login's record name, to the target's login. */
	const logins = new Map<string, HeldLogin>()
	for (const r of declarations.renames) {
		if (r.kind !== "login") {
			continue
		}
		const { from, to } = r
		const was = loginIn(previous.logins, from.login)
		const now = loginIn(target.logins, to.login)
		if (was === undefined) {
			return refuse(from, { kind: "renameUnheld", from, to })
		}
		if (now === undefined) {
			return refuse(from, { kind: "renameUndeclared", from, to })
		}
		logins.set(was.name, now)
	}
	/** The roles the login renames take. */
	const takenRoles = new Set([...logins.values()].map((l) => l.role))
	/** Whether a previous login's role is taken by a rename of another. */
	const loginTaken = (held: HeldLogin): boolean =>
		!logins.has(held.name) && takenRoles.has(held.role)
	/** The first side of a rename that names what an earlier one's side of that kind names. */
	const repeated = (side: "from" | "to"): Named | undefined => {
		const seen = new Set<string>()
		for (const r of declarations.renames) {
			const key = keyOf(r[side])
			if (seen.has(key)) {
				return r[side]
			}
			seen.add(key)
		}
		return undefined
	}
	const twice = repeated("from")
	if (twice !== undefined) {
		return refuse(twice, { kind: "renamedTwice", from: twice })
	}
	const merged = repeated("to")
	if (merged !== undefined) {
		return refuse(merged, { kind: "renamedOnto", to: merged })
	}
	const dropped = (n: Named): boolean => declarations.drops.some((d) => sameNamed(d, n))
	const undeclared = (d: Named): never => {
		throw new Refusal(undeclaredDrop(SourceLoc(loc.label, [namedSpelling(d)]), d))
	}
	for (const [name, was] of Object.entries(before)) {
		if (was.kind === "derived") {
			continue
		}
		const relation = declared(name)
		const now = continued(name)
		if (now === undefined) {
			if (!dropped({ kind: "relation", relation })) {
				undeclared({ kind: "relation", relation })
			}
			continue
		}
		if (was.kind === "relation" && now.kind === "relation") {
			for (const f of was.fields) {
				const field = declared(f.name)
				const to = fields.get(name)?.get(f.name) ?? f.name
				if (
					!drawnAgain(f.writing) &&
					(!now.fields.some((x) => alike(x.name, to)) || fieldTaken(name, f)) &&
					!dropped({ kind: "field", relation, field })
				) {
					undeclared({ kind: "field", relation, field })
				}
			}
		}
		if (was.kind === "closed" && now.kind === "closed") {
			for (const [code, slot] of was.codes.entries()) {
				if (
					slot.kind === "live" &&
					now.codes[code]?.kind !== "live" &&
					!dropped({ kind: "handle", roster: relation, handle: slot.handle })
				) {
					undeclared({ kind: "handle", roster: relation, handle: slot.handle })
				}
			}
		}
	}
	for (const [name, role] of Object.entries(previous.logins)) {
		const held: HeldLogin = { name, role }
		const named: Named = { kind: "login", login: declared(name) }
		const kept =
			logins.has(name) || (loginIn(target.logins, named.login) !== undefined && !loginTaken(held))
		if (!kept && !dropped(named)) {
			undeclared(named)
		}
	}
	/**
	 * What is wrong with a declared drop: the previous snapshot does not hold what it names (`dropUnheld`), a handle live;
	 * or the target, under the declared renames, still does, and no rename of another takes its name (`dropKept`). None
	 * for a drop that drops what it names.
	 */
	const misdropped = (d: Named): "dropUnheld" | "dropKept" | undefined => {
		switch (d.kind) {
			case "relation": {
				if (heldIn(before, d.relation) === undefined) {
					return "dropUnheld"
				}
				return continued(d.relation) === undefined ? undefined : "dropKept"
			}
			case "field": {
				const was = heldIn(before, d.relation)
				const now = continued(d.relation)
				const f = was?.kind === "relation" ? was.fields.find((x) => x.name === d.field) : undefined
				if (f === undefined) {
					return "dropUnheld"
				}
				return fields.get(d.relation)?.has(d.field) !== true &&
					(!(now?.kind === "relation" && now.fields.some((x) => alike(x.name, d.field))) ||
						fieldTaken(d.relation, f) ||
						drawnAnew(d.relation, f))
					? undefined
					: "dropKept"
			}
			case "handle": {
				const was = heldIn(before, d.roster)
				const now = continued(d.roster)
				const code =
					was?.kind === "closed"
						? was.codes.findIndex((c) => c.kind === "live" && c.handle === d.handle)
						: -1
				if (code < 0) {
					return "dropUnheld"
				}
				return now?.kind !== "closed" || now.codes[code]?.kind !== "live" ? undefined : "dropKept"
			}
			case "level": {
				const alikeLevel = (l: { readonly name: string }): boolean =>
					declaredAlike(declared(l.name), d.level)
				if (!previous.levels.some(alikeLevel)) {
					return "dropUnheld"
				}
				return target.levels.some(alikeLevel) ? "dropKept" : undefined
			}
			case "retired": {
				const ident = qualifiedIdent("table", d.schema, d.table)
				if (!retiredHeld(previous).has(ident)) {
					return "dropUnheld"
				}
				return target.manifest.objects.some((o) => o.ident === ident) ? "dropKept" : undefined
			}
			case "login": {
				const was = loginIn(previous.logins, d.login)
				if (was === undefined) {
					return "dropUnheld"
				}
				return !logins.has(was.name) &&
					(loginIn(target.logins, d.login) === undefined || loginTaken(was))
					? undefined
					: "dropKept"
			}
		}
	}
	for (const d of declarations.drops) {
		const fault = misdropped(d)
		if (fault !== undefined) {
			return refuse(d, { kind: fault, dropped: d })
		}
	}
	/** The fields each declared drop drops while the target declares them again, drawn anew (drawnAnew), by the
	 * previous relation's name. */
	const anew = new Map<string, Set<string>>()
	for (const d of declarations.drops) {
		if (d.kind !== "field") {
			continue
		}
		const was = heldIn(before, d.relation)
		const f = was?.kind === "relation" ? was.fields.find((x) => x.name === d.field) : undefined
		if (f !== undefined && drawnAnew(d.relation, f)) {
			anew.getOrInsertComputed(d.relation, () => new Set<string>()).add(d.field)
		}
	}
	/** Each previous stored relation and roster that ends here: none of the target continues it. */
	const ends = new Set(
		Object.keys(before).filter(
			(name) => heldIn(before, name) !== undefined && continued(name) === undefined
		)
	)
	const names = previousNames(previous, after, renamed, ends, fields, anew, handles, handlesAway)
	/** Each roster the target holds under another name than the previous snapshot does, by its previous name: a declared
	 * rename's, or an alike spelling's (previousNames), whose domain is the one the previous snapshot holds. */
	const rosters = new Map(
		Object.entries(after).flatMap(([to, now]) => {
			const from = now.kind === "closed" ? names.relation(to) : undefined
			return from !== undefined && from !== to && before[from]?.kind === "closed"
				? [[from, to] as const]
				: []
		})
	)
	const relations = renamedSnapshot(previous, target, renamed, rosters, fields, anew, temporaries)
	const law = lawColumnRenames(relations.previous, installation, names, temporaries)
	const constants = pairedConstants(
		law.previous,
		installation,
		[...rosters].flatMap(([from, to]) => {
			const was = before[from]
			return was?.kind === "closed"
				? [{ from: declared(from), to: declared(to), domain: was.ident }]
				: []
		})
	)
	const columns = { ...law, previous: constants.previous }
	const parts = pairedParts(columns.previous, target, temporaries)
	const writings = restatedWritings(parts.previous, target, installation, names)
	const roles = loginRenamed(
		restatedLaws(writings, installation, names, checks),
		target,
		logins,
		temporaries
	)
	return {
		statements: [
			...relations.statements,
			...columns.statements,
			...constants.statements,
			...parts.statements,
			...roles.statements
		],
		previous: roles.previous
	}
}

/**
 * How the previous snapshot names each relation, field and handle of the target under the checked declarations
 * (laws/model/restate.ts PreviousNames): a relation or roster renamed by its old name; else by its own name, or
 * the alike spelling the previous snapshot holds it under, unless a rename took that name away; and a relation the
 * snapshots record no record of, a closed relation, which no declaration renames, by its own. A field the same way on
 * its relation's previous record; and a handle by its declared rename's old name, or its own where the previous roster
 * holds it live and no rename took it away. Anything else is new to the migration.
 *
 * A draft asks for a name at every law, law column, filler and check that reads it, and a check's form for every
 * handle of every roster it holds (ir/meaning-form.ts), so each answer is a lookup: of the field renames each
 * relation's previous record takes by the field they give (fieldsFrom) and of the handles each previous roster keeps
 * (handlesKept), each indexed once here, never a scan of a relation's renames or of a roster's codes at each ask.
 */
const previousNames = (
	previous: InstallationState,
	after: Readonly<Record<string, SnapshotRelation>>,
	renamed: ReadonlyMap<string, string>,
	ends: ReadonlySet<string>,
	fields: ReadonlyMap<string, ReadonlyMap<string, string>>,
	anew: ReadonlyMap<string, ReadonlySet<string>>,
	handles: ReadonlyMap<string, ReadonlyMap<string, string>>,
	handlesAway: ReadonlyMap<string, ReadonlySet<string>>
): PreviousNames => {
	const before = previous.theory.relations
	const renamedFrom = new Map([...renamed].map(([from, to]) => [to, from] as const))
	const held = new AlikeNames(Object.keys(before))
	/** The fields of each stored relation the previous snapshot holds, by the relation's name. */
	const heldFields = new Map(
		Object.entries(before).flatMap(([p, r]) =>
			r.kind === "relation" ? [[p, new AlikeNames(r.fields.map((x) => x.name))] as const] : []
		)
	)
	/** Each previous relation's field renames by the target field each gives, to the field it renames. */
	const renamedFields = new Map(
		[...fields].map(([p, renames]) => [p, fieldsFrom(renames)] as const)
	)
	/** Each previous roster's live handles no rename took away, by the roster's name. */
	const kept = new Map(
		Object.entries(before).flatMap(([p, r]) =>
			r.kind === "closed"
				? [[p, handlesKept(r.codes, handlesAway.get(p) ?? noHandles)] as const]
				: []
		)
	)
	const relation = (t: string): string | undefined =>
		renamedFrom.get(t) ??
		(after[t] === undefined
			? t
			: held.first(t, (p) => before[p] !== undefined && !renamed.has(p) && !ends.has(p)))
	const field = (t: string, f: string): string | undefined => {
		const p = relation(t)
		const was = p === undefined ? undefined : before[p]
		if (p === undefined || was === undefined) {
			return after[t] === undefined ? f : undefined
		}
		const names = heldFields.get(p)
		if (names === undefined) {
			return f
		}
		const from = renamedFields.get(p)?.get(f)
		if (from !== undefined) {
			return from
		}
		const renames = fields.get(p)
		return names.first(
			f,
			(x) => names.has(x) && renames?.has(x) !== true && anew.get(p)?.has(x) !== true
		)
	}
	const handle = (roster: string, h: string): string | undefined => {
		const from = handles.get(roster)?.get(h)
		if (from !== undefined) {
			return from
		}
		const p = relation(roster)
		return p !== undefined && kept.get(p)?.has(h) === true ? h : undefined
	}
	return { relation, field, handle }
}

/** Field renames, previous field to target field, by the target field each gives, to the previous field it renames. */
const fieldsFrom = (renames: ReadonlyMap<string, string>): ReadonlyMap<string, string> =>
	new Map([...renames].map(([from, to]) => [to, from] as const))

/** No handle: a roster no rename took a handle of. */
const noHandles: ReadonlySet<string> = new Set()

/** The live handles of a previous roster's codes that no rename took away (`away`, none where no rename took one). */
const handlesKept = (
	codes: Extract<SnapshotRelation, { readonly kind: "closed" }>["codes"],
	away: ReadonlySet<string>
): ReadonlySet<string> =>
	new Set(codes.flatMap((c) => (c.kind === "live" && !away.has(c.handle) ? [c.handle] : [])))

/** Whether a field is grizzle's to write, drawn or accumulated, by its filler (snapshot/types.ts SnapshotWriting). */
const drawnBy = (w: SnapshotWriting): boolean => writingClass[w.kind] === "filled"

/**
 * The place the target draws `field` of `relation` in as a sequence's own order: an ordered family's or a tree's index,
 * or a tree's start or end, its member's pre-order interval; none for any other field.
 */
const sequencePlaceOf = (
	installation: Installation,
	relation: string,
	field: string
): { readonly family: Family; readonly role: "index" | "start" | "end" } | undefined => {
	for (const f of installation.laws.theory.families) {
		if (f.member.name !== relation) {
			continue
		}
		if (f.shape.index.kind === "field" && f.shape.index.field.name === field) {
			return { family: f, role: "index" }
		}
		if (f.shape.kind === "tree" && f.shape.start.name === field) {
			return { family: f, role: "start" }
		}
		if (f.shape.kind === "tree" && f.shape.end.name === field) {
			return { family: f, role: "end" }
		}
	}
	return undefined
}

/**
 * Whether `was`, the previous snapshot's record of a field the target draws as the index of an ordered family or a
 * tree, or as a tree's start or end, records that place in a family over the same sequence: a law the previous snapshot
 * states of the target family's kind (its shape, "family" or "tree"), whose record of that place, drawn by what the
 * law is (its recorded `identity`, SnapshotLaw), is `was` and whose count record is the one the previous snapshot holds
 * on the target family's owner's table and count's column, as the declarations left them. The member's field is the field `was` is recorded on, so the family orders the same members
 * of the same owners: only its group, by which each member names its owner, may differ, and a tree's root and parent
 * among it. An index holds each member's place in its owner's sequence, which its caller wrote, and a tree's interval
 * its rows' pre-order under that order, so each is kept, never drawn again; the family's laws, validated after the
 * migration's data steps, prove the kept places a sequence of each owner under the new group, and the kept intervals
 * each new tree's pre-order (a tree's parent drawn anew is drawn from them, deploy/diff/backfill.ts parentDerivation).
 */
const sameSequence = (
	previous: InstallationState,
	installation: Installation,
	relation: string,
	field: string,
	was: SnapshotWriting
): boolean => {
	const place = sequencePlaceOf(installation, relation, field)
	if (place === undefined) {
		return false
	}
	const { family, role } = place
	const owner = Object.values(previous.theory.relations).find(
		(r) => r.kind === "relation" && r.ident === family.owner.ident
	)
	const counted =
		owner?.kind === "relation"
			? owner.fields.find((f) => f.column === family.count.column)
			: undefined
	const shape = family.shape.kind === "tree" ? "tree" : "family"
	return (
		counted !== undefined &&
		Object.values(previous.theory.laws).some(
			(stated) =>
				stated.shape === shape &&
				canonicalEquals(was, drawnWriting({ role: { kind: role }, laws: [stated.identity] })) &&
				canonicalEquals(
					counted.writing,
					drawnWriting({ role: { kind: "count" }, laws: [stated.identity] })
				)
		)
	)
}

/** A side of a law the previous snapshot records, as the riding rule reads it: its relation and its predicates. */
const ridingSide = (
	side: SideDesc
): { readonly relation: string; readonly predicates: SideDesc["selection"]["conjuncts"] } => ({
	relation: side.relation,
	predicates: side.selection.conjuncts
})

/**
 * What fills a field as the previous snapshot names it (FillSpelling): each law and literal as `spell` restates it
 * (laws/model/restate.ts PreviousSpelling), and a copy's carriers as the laws the previous snapshot records (`laws`, its
 * levels' described laws) that ride its family's axis, restated, and carry its pair, restated, read off their
 * descriptions by the riding rule (analysis/theory/families.ts carriedOn), in identifier order. A copy is its pair's: its
 * carriers' other pairs, a sibling copy added to or taken from one, leave what fills it as it was, so the migration
 * keeps its column and its values, and only what reads the whole pair set, the axis's foreign key and the UNIQUE it
 * references, is replaced. A pair no law the previous snapshot records carries is new to the migration: the spelling
 * is then incomplete, as it is for a name new to it.
 */
class PreviousFill implements FillSpelling {
	readonly #spell: RestatingSpelling
	readonly #laws: ReadonlyArray<DescribedLaw>
	#complete = true

	constructor(spell: RestatingSpelling, laws: ReadonlyArray<DescribedLaw>) {
		this.#spell = spell
		this.#laws = laws
	}

	/** Whether every name, selection and carried pair the spelling was asked for has a previous spelling. */
	get complete(): boolean {
		return this.#complete && this.#spell.complete
	}

	readonly law = (law: TheoryLaw): Identity<"law"> => this.#spell.law(law)

	readonly literal = (value: TypedLiteral, at: LawField): TypedLiteral =>
		this.#spell.literal(value, at)

	readonly carriers = (copy: CarriedFiller): NonEmptyReadonlyArray<LawId> => {
		const axis = spelledAxis(copy.family, copy.role.axis, this.#spell)
		const from = this.#spell.field(copy.source, copy.from.name)
		const to = this.#spell.field(copy.target, copy.to.name)
		const carriers =
			axis === undefined
				? []
				: this.#laws
						.flatMap(({ law, described }) => {
							if (described.kind !== "contained") {
								return []
							}
							const pairs = described.from.terms.flatMap((t, j) => {
								const target = described.to.terms[j]
								return target === undefined ? [] : [{ from: t, to: target }]
							})
							const carried = carriedOn(
								axis,
								ridingSide(described.from),
								ridingSide(described.to),
								pairs
							)
							return carried?.some((p) => p.from.field === from && p.to.field === to) === true
								? [law]
								: []
						})
						.toSorted(compareStrings)
		if (!isNonEmpty(carriers)) {
			this.#complete = false
			return mapNonEmpty(copy.carriers, (law) => law.id)
		}
		return carriers
	}
}

/**
 * The previous snapshot with each drawn or accumulated field whose filler a declaration only renames recorded as the
 * target records it, and each index whose family orders the same sequence (sameSequence) too. A field's record digests
 * what fills it (snapshot/types.ts SnapshotWriting), its laws among them, and a renamed relation, field or handle
 * renames them, so the target's record of a field whose filler is the previous one's is another digest. Its filler
 * restated under the previous snapshot's names (snapshot/build.ts fieldWriting under laws/model/restate.ts
 * PreviousSpelling) is exactly the previous record then, and the field keeps its column and its values; any other
 * record stands, and the diff draws the field again (diff.ts redrawn). A field is matched by its table and its column,
 * as the diff reads the records.
 */
const restatedWritings = (
	previous: InstallationState,
	target: SnapshotContent,
	installation: Installation,
	names: PreviousNames
): InstallationState => {
	const fillers = fillersOf(installation.laws.theory)
	const laws = previous.levels.flatMap((l) => l.laws)
	const targets = new Map(
		Object.entries(target.theory.relations).flatMap(([name, r]) =>
			r.kind === "relation" ? [[r.ident, { name, r }] as const] : []
		)
	)
	const relations = Object.fromEntries(
		Object.entries(previous.theory.relations).map(
			([name, r]): readonly [string, SnapshotRelation] => {
				const now = r.kind === "relation" ? targets.get(r.ident) : undefined
				const theory = now === undefined ? undefined : installation.laws.theory.relations[now.name]
				if (r.kind !== "relation" || now === undefined || theory === undefined) {
					return [name, r]
				}
				const fields = r.fields.map((f) => {
					const into = now.r.fields.find((x) => x.column === f.column)
					const field =
						into === undefined ? undefined : theory.fields.find((x) => x.name === into.name)
					if (into === undefined || field === undefined || !drawnBy(into.writing)) {
						return f
					}
					const restated = restatedBy(names, installation.laws, (spell) => {
						const fill = new PreviousFill(spell, laws)
						const writing = fieldWriting(fillers, now.name, field, fill)
						return fill.complete ? writing : undefined
					})
					return (restated !== undefined && canonicalEquals(restated, f.writing)) ||
						sameSequence(previous, installation, now.name, field.name, f.writing)
						? { ...f, writing: into.writing }
						: f
				})
				return [name, { ...r, fields }]
			}
		)
	)
	return { ...previous, theory: { ...previous.theory, relations } }
}

/**
 * The previous snapshot with the record of each law the target states under the target's identifier: a law whose
 * statement, restated under the previous snapshot's names (laws/model/restate.ts restatedLaw), is one the previous
 * snapshot states is that very law, though a declaration renamed what it reads, so the diff reads the previous
 * installation's record of it, by which it held the law (diff.ts heldBefore, migrationChecks), and checks it again only
 * where its check's identity moved, where it stands with no record (recordedCheck). A record no target law restates to
 * stands under its own identifier but where a target law holds that identifier, whose record it is not.
 */
const restatedLaws = (
	previous: InstallationState,
	installation: Installation,
	names: PreviousNames,
	checks: LawChecks
): InstallationState => {
	const recorded = previous.theory.laws
	const theory = installation.laws.theory
	const checked = new Map<string, Pick<MigrationCheck, "digest" | "digestUnder">>(
		[...checks.migrations, ...checks.rules].map((c) => [c.law, c])
	)
	const restated = theory.laws.flatMap((law) => {
		const was = restatedLaw(law, names, installation.laws)
		const record = was === undefined ? undefined : recorded[identifierOf(was)]
		return was === undefined || record === undefined
			? []
			: [
					{
						was: identifierOf(was),
						records: recordedCheck(law.id, record, checked, names)
					}
				]
	})
	const taken = new Set<string>([...restated.map((r) => r.was), ...theory.laws.map((l) => l.id)])
	const laws = Object.fromEntries([
		...Object.entries(recorded).filter(([id]) => !taken.has(id)),
		...restated.flatMap((r) => r.records)
	])
	return { ...previous, theory: { ...previous.theory, laws } }
}

/**
 * The record of the target's law `law` that its previous record reads as, read against the target's check of it in
 * `checks`: a native record, or one of a law the target checks none of, as recorded; a check's record whose digest is the target's
 * check's digest under the previous snapshot's names (violation.ts MigrationCheck digestUnder), the check the previous
 * installation ran, under the target's digest of it, since a declaration only renamed what it reads; and none for any
 * other check's record, of a check the target's is not, which the diff runs again. Its digest names the previous
 * installation's reads, which the target's own digest does not compare with: a field new to the target under the name
 * a rename gave away digests under the target's names as the field the record's check read under that name did.
 */
const recordedCheck = (
	law: LawId,
	record: SnapshotLaw,
	checks: ReadonlyMap<string, Pick<MigrationCheck, "digest" | "digestUnder">>,
	names: PreviousNames
): ReadonlyArray<readonly [LawId, SnapshotLaw]> => {
	const check = checks.get(law)
	return record.kind === "native" || check === undefined
		? [[law, record]]
		: check.digestUnder(names) === record.digest
			? [[law, { ...record, digest: check.digest }]]
			: []
}

/** Each table's law columns in `objects`, a manifest's, by name, with their definitions. */
const lawColumnDefinitions = (
	objects: ReadonlyArray<AnyObject>
): ReadonlyMap<NameKey, ReadonlyMap<string, ColumnDef>> => {
	const out = new Map<NameKey, Map<string, ColumnDef>>()
	for (const o of objects) {
		const v = installed(o)
		if (v.kind === "lawColumn") {
			const key = nameKey(v.table)
			out.getOrInsertComputed(key, () => new Map<string, ColumnDef>()).set(v.column, v.definition)
		}
	}
	return out
}

/**
 * The constants the previous snapshot holds that the target holds under another name, each found by what it is: a
 * renamed roster's names and live-codes constants restated under the roster's previous name (physical/ddl/constants.ts
 * rosterConstants), and a row function restated under the previous snapshot's names, each type of a renamed roster
 * named as before and each constant it calls by the name it was found as (physical/ddl/row-functions.ts
 * rowFunctionIdentity). A roster is renamed by a declaration or by an alike spelling, which names its domain alike but
 * its constants, hashed over its spelling, anew. A renamed roster's domain is named as the target installation names it
 * and was named as the previous snapshot records it (`domain`), by its naming, readable or hashed, which no rename
 * changes the reading of. A constant is named by its content, so a restated name the previous snapshot holds is the
 * same content, which the declarations only renamed; any other is another function, which the diff creates beside the
 * previous one and re-points what calls it at, as before.
 *
 * The migration renames each one found, `ALTER FUNCTION … RENAME TO`, which keeps its OID, so every CHECK that calls it
 * and every domain whose CHECK reads it stands, neither added again nor validated; and writes a row function's text
 * again in place, CREATE OR REPLACE under the same signature, wherever its restatement rewrote it (Transform keeps a
 * node none of whose children changed): where its text names a renamed type or calls a constant the migration renames,
 * a renamed roster's or another row function's, since PostgreSQL carries no rename into a function's source. Only a constant found by its content takes this path. The previous
 * snapshot then holds each under the target's name, its object the target's, every call of it in its statements and
 * every edge naming it renamed.
 */
const pairedConstants = (
	previous: InstallationState,
	installation: Installation,
	rosters: ReadonlyArray<{
		readonly from: DeclaredName
		readonly to: DeclaredName
		readonly domain: string
	}>
): { readonly statements: ReadonlyArray<SqlStatement>; readonly previous: InstallationState } => {
	if (!isNonEmpty(rosters)) {
		return { statements: [], previous }
	}
	const held = new Map(
		previous.manifest.objects.flatMap((o) => {
			const v = installed(o)
			return v.kind === "constant" ? [[v.create.name.name, o] as const] : []
		})
	)
	const targets = installation.manifest.objects.flatMap((o) =>
		o.ddl.flatMap((st) =>
			st.kind === "createConstant" && !held.has(st.name.name) ? [{ object: o, create: st }] : []
		)
	)
	/** Each renamed roster's types, its domain's and its sets', by the target's name key, under their previous names. */
	const types = new Map<NameKey, string>(
		rosters.flatMap(({ from, to, domain: was }): ReadonlyArray<readonly [NameKey, string]> => {
			const codec = installation.names.codes.rosters.get(to)
			if (codec === undefined) {
				return []
			}
			const domain = installation.names.rosterDomain(to)
			const bits = installation.names.bitsDomain(to)
			return [
				[nameKey({ schema: domain.schema, name: domain.name }), was] as const,
				[
					nameKey({
						schema: bits.schema,
						name: identifierOf(identity.bitsDomain(to, codec.width))
					}),
					identifierOf(identity.bitsDomain(from, codec.width))
				] as const
			]
		})
	)
	/** Each constant found, by the target's identifier: the previous identifier it was found as. */
	const found = new Map<string, string>()
	for (const { from, to } of rosters) {
		const codec = installation.names.codes.rosters.get(to)
		if (codec === undefined) {
			continue
		}
		const now = rosterConstants(codec)
		const was = rosterConstants({ ...codec, roster: from })
		for (const [n, w] of [
			[now.names, was.names],
			[now.live, was.live]
		] as const) {
			const target = identifierOf(n)
			const prior = identifierOf(w)
			if (
				target !== prior &&
				held.has(prior) &&
				targets.some((t) => t.create.name.name === target)
			) {
				found.set(target, prior)
			}
		}
	}
	/** Whether a held constant is already the previous one of a target constant found. */
	const renamedFrom = (name: string): boolean => [...found.values()].includes(name)
	const languages = new Map(
		[...installation.names.spellings.table].map(([language, spelling]) => [
			matchAre(spelling),
			language
		])
	)
	const scope = {
		installed: installation.names.installed,
		languageOf: (are: string) => languages.get(are)
	}
	const restate = new Transform({
		...identityHooks,
		typeRef: (t) => {
			const was = t.kind === "named" ? types.get(nameKey(t)) : undefined
			return was === undefined || t.kind !== "named" ? t : { ...t, name: was }
		},
		functionRef: (fn) => {
			const was = found.get(fn.name)
			return was === undefined ? fn : { ...fn, name: was }
		}
	})
	/** The row functions the previous snapshot holds that the target does not, by name: each a candidate for a target row
	 * function the declarations only renamed. */
	const heldRows = [...held].flatMap(([name, o]) => {
		const v = installed(o)
		return v.kind === "constant" &&
			v.create.language === "plpgsql" &&
			!targets.some((t) => t.create.name.name === name)
			? [name]
			: []
	})
	const replaced: Array<SqlStatement> = []
	for (const { create } of targets) {
		if (create.language !== "plpgsql" || found.has(create.name.name)) {
			continue
		}
		const restatement = restate.createConstant(create)
		const restated = identifierOf(
			rowFunctionIdentity(scope, {
				params: restatement.params,
				returns: restatement.returns,
				body: restatement.body
			})
		)
		const prior = heldRows.find((h) => h === restated && !renamedFrom(h))
		if (prior !== undefined) {
			found.set(create.name.name, prior)
			if (restatement !== create) {
				replaced.push({ kind: "replaceConstant", constant: create })
			}
		}
	}
	if (found.size === 0) {
		return { statements: [], previous }
	}
	const statements: Array<SqlStatement> = [
		...targets.flatMap(({ create }): ReadonlyArray<SqlStatement> => {
			const prior = found.get(create.name.name)
			return prior === undefined
				? []
				: [
						{
							kind: "rename",
							object: "FUNCTION",
							name: { schema: create.name.schema, name: prior },
							args: create.params.map((p) => p.type),
							to: create.name.name
						}
					]
		}),
		...replaced
	]
	const renamedTo = new Map([...found].map(([target, prior]) => [prior, target] as const))
	const objectOf = new Map(
		targets.flatMap(({ object, create }) =>
			found.has(create.name.name)
				? [
						[
							create.name.name,
							{ kind: object.kind, ident: object.ident, ddl: recordedDdl(object) }
						] as const
					]
				: []
		)
	)
	const identOf = new Map(
		[...renamedTo].flatMap(([prior, target]) => {
			const was = held.get(prior)
			const now = objectOf.get(target)
			return was === undefined || now === undefined ? [] : [[was.ident, now.ident] as const]
		})
	)
	/** Every name of a function renamed, a call of it, a grant of EXECUTE on it, a revoke from PUBLIC and a comment on
	 * it alike, as PostgreSQL holds each of them by the function's OID. */
	const calls: AstHooks = {
		...identityHooks,
		functionRef: (fn) => {
			const to = renamedTo.get(fn.name)
			return to === undefined ? fn : { ...fn, name: to }
		},
		objectName: (name, namespace) => {
			const to = namespace === "function" ? renamedTo.get(name.name) : undefined
			return to === undefined ? name : { ...name, name: to }
		}
	}
	return {
		statements,
		previous: {
			...previous,
			manifest: {
				...previous.manifest,
				objects: previous.manifest.objects.map((o): RecordedObject => {
					const v = installed(o)
					const to = v.kind === "constant" ? renamedTo.get(v.create.name.name) : undefined
					const now = to === undefined ? undefined : objectOf.get(to)
					const unnamed = renamedUnnamed(o, (ident) => identOf.get(ident) ?? ident)
					return now === undefined
						? { ...o, ddl: transformRecorded(o.ddl, calls), unnamed }
						: { ...now, unnamed }
				}),
				roleDefaults: previous.manifest.roleDefaults.map((g) => ({
					...g,
					setup: g.setup.map((st) => transformStatement(st, calls))
				})),
				publicRevokes: previous.manifest.publicRevokes.map((st) => transformStatement(st, calls)),
				displays: renamedDisplays(previous.manifest.displays, renamedTo)
			}
		}
	}
}

/**
 * A record's displays (snapshot/recorded.ts RecordedManifest `displays`) with each identifier `renamed` renames under its
 * new name, as PostgreSQL keeps an object's COMMENT across its rename, by its OID.
 */
const renamedDisplays = (
	displays: Readonly<Record<string, string>>,
	renamed: ReadonlyMap<string, string>
): Readonly<Record<string, string>> =>
	Object.fromEntries(
		Object.entries(displays)
			.map(([identifier, display]) => [renamed.get(identifier) ?? identifier, display] as const)
			.toSorted(([a], [b]) => compareStrings(a, b))
	)

/** A law column the installation plans on a table: its name and its plan. */
interface PlannedLawColumn {
	readonly column: string
	readonly plan: LawColumnPlan
}

/** A law column of a target table, and its previous name (restatedLawColumn), or "new" where it is new. */
interface TargetLawColumn {
	readonly column: string
	readonly was: { readonly kind: "found"; readonly column: string } | { readonly kind: "new" }
}

/**
 * The law columns the previous snapshot holds carried to the target's under the declarations, and the previous snapshot
 * as it stands after.
 *
 * A law column is named by what it holds (core/identity.ts LawColumnStatement), its relations, fields, handles and laws
 * among them, so a declaration that renames any of them, or a canonical text that states them otherwise, renames the
 * column, and a declaration that permutes them (a swap of two alike families' fields) gives a column the name another
 * column held. So every target column is found by what it is, never by its name alone, and holds exactly the values of
 * the previous column it is found as (heldAs), each previous column found once: a column grizzle draws, the column its
 * statement, restated under the previous snapshot's names (laws/model/restate.ts restatedLawColumn), names; a column
 * PostgreSQL generates, the previous generated column of its table whose definition is its own once each column it
 * reads is named by the target column it was found as, its own name's first, whatever either is named. A table's columns PostgreSQL does not generate are found
 * before those it does, and a generation reads no generated column (PostgreSQL refuses one that does, 42P17), so every
 * law column a generation reads is found before it: a generated column over a law column a declaration renames, as a
 * family's predecessor reads its index, is found. The migration renames that column to the target's name, with ALTER
 * TABLE ... RENAME COLUMN, so it neither drops nor draws it again and rewrites no row. A previous column that holds a
 * target column's name but is not that column under the declarations (its name is reused for something else) is first
 * renamed aside, and the diff drops it there. Every column goes through its aside name (identity.aside), so a swap or a
 * chain of renames meets no name another holds. The previous snapshot then names each column as the database holds it
 * once the renames ran, in its object's identity and statements, wherever a definition names it (withColumns), and in
 * every edge.
 */
const lawColumnRenames = (
	previous: InstallationState,
	installation: Installation,
	names: PreviousNames,
	temporaries: TemporaryCensus
): { readonly statements: ReadonlyArray<SqlStatement>; readonly previous: InstallationState } => {
	const laws = new Map(installation.laws.theory.laws.map((l) => [l.id, l] as const))
	const held = lawColumnDefinitions(previous.manifest.objects)
	const targetDefinitions = lawColumnDefinitions(installation.manifest.objects)
	const targets = new Map<
		NameKey,
		{
			readonly table: ObjectName
			readonly natives: Array<PlannedLawColumn>
		}
	>()
	for (const n of installation.laws.natives) {
		if (n.namespace !== "column") {
			continue
		}
		const table: ObjectName = {
			schema: identifierOf(installation.names.levelOf(n.object.relation.name)),
			name: n.owner
		}
		const key = nameKey(table)
		const of = targets.getOrInsertComputed(key, () => ({ table, natives: [] }))
		of.natives.push({ column: n.object.column, plan: n.plan })
	}
	const columnsOf = new Map(
		[...targets].map(([key, { table, natives }]) => {
			const holds = held.get(key) ?? new Map<string, ColumnDef>()
			const definitions = targetDefinitions.get(key) ?? new Map<string, ColumnDef>()
			/** Each held column paired so far, by the target column it is: what a held generation reads it as. */
			const into = new Map<string, string>()
			const readThrough = (d: ColumnDef): ColumnDef =>
				new Transform(ownColumnHooks((c) => into.get(c) ?? c)).columnDef(d)
			const heldAs = ({ column, plan }: PlannedLawColumn): string | undefined => {
				const definition = definitions.get(column)
				if (definition === undefined) {
					defect(`the installation adds the law column ${column} it plans`)
				}
				if (definition.generated.kind === "plain") {
					const was = restatedLawColumn(plan, laws, names, installation.laws)
					return was !== undefined && holds.has(was) && !into.has(was) ? was : undefined
				}
				const generates = (c: string, d: ColumnDef): boolean =>
					!into.has(c) &&
					d.generated.kind !== "plain" &&
					canonicalEquals(
						{ ...heldDefinition(readThrough(d)), name: "" },
						{ ...heldDefinition(definition), name: "" }
					)
				const own = holds.get(column)
				return own !== undefined && generates(column, own)
					? column
					: [...holds].find(([c, d]) => generates(c, d))?.[0]
			}
			const generates = (n: PlannedLawColumn): boolean =>
				definitions.get(n.column)?.generated.kind !== "plain"
			const was = new Map<string, string | undefined>()
			for (const native of [
				...natives.filter((n) => !generates(n)),
				...natives.filter(generates)
			]) {
				const found = heldAs(native)
				was.set(native.column, found)
				if (found !== undefined) {
					into.set(found, native.column)
				}
			}
			return [
				key,
				{
					table,
					columns: natives.map((n): TargetLawColumn => {
						const found = was.get(n.column)
						return {
							column: n.column,
							was: found === undefined ? { kind: "new" } : { kind: "found", column: found }
						}
					})
				}
			] as const
		})
	)
	const statements: Array<SqlStatement> = []
	const tableColumns = new Map<NameKey, ReadonlyMap<string, string>>()
	for (const [key, { table, columns }] of columnsOf) {
		const holds = held.get(key) ?? new Map<string, ColumnDef>()
		const moves = columns.flatMap(({ column, was }) =>
			was.kind === "found" && was.column !== column && holds.has(was.column)
				? [{ from: was.column, to: column, aside: asideName(temporaries, was.column) }]
				: []
		)
		const standing = new Set([
			...columns.flatMap(({ column, was }) =>
				was.kind === "found" && was.column === column ? [column] : []
			),
			...moves.map((m) => m.from)
		])
		const taken = new Set(columns.map((c) => c.column))
		const holders = [...holds.keys()].flatMap((h) =>
			taken.has(h) && !standing.has(h) ? [{ column: h, aside: asideName(temporaries, h) }] : []
		)
		if (moves.length === 0 && holders.length === 0) {
			continue
		}
		for (const h of holders) {
			statements.push({ kind: "renameColumn", table, from: h.column, to: h.aside })
		}
		for (const m of moves) {
			statements.push({ kind: "renameColumn", table, from: m.from, to: m.aside })
		}
		for (const m of moves) {
			statements.push({ kind: "renameColumn", table, from: m.aside, to: m.to })
		}
		tableColumns.set(
			key,
			new Map([
				...moves.map((m) => [m.from, m.to] as const),
				...holders.map((h) => [h.column, h.aside] as const)
			])
		)
	}
	if (tableColumns.size === 0) {
		return { statements, previous }
	}
	const renamedOn = (table: ObjectName): ReadonlyMap<string, string> | undefined =>
		tableColumns.get(nameKey(table))
	const ident = (id: string): string => {
		const parsed = parseIdent(id)
		if (parsed.kind !== "column") {
			return id
		}
		const to = tableColumns
			.get(nameKey({ schema: parsed.schema, name: parsed.relation }))
			?.get(parsed.name)
		return to === undefined ? id : innerIdent("column", parsed.schema, parsed.relation, to)
	}
	return {
		statements,
		previous: {
			...previous,
			manifest: {
				...previous.manifest,
				objects: previous.manifest.objects.map((o): RecordedObject => ({
					...o,
					ident: ident(o.ident),
					ddl: o.ddl.map((statement) => withColumns(statement, renamedOn)),
					unnamed: renamedUnnamed(o, ident)
				}))
			}
		}
	}
}

/** The object of a relation record in a manifest: its table's or its roster domain's, in its level's schema. */
const holderOf = (
	snapshot: Pick<InstallationState, "levels"> & {
		readonly manifest: { readonly objects: ReadonlyArray<AnyObject> }
	},
	r: DeclaredRelation
): ObjectName => {
	const name: ObjectName = { schema: levelSchemaOf(snapshot, r), name: r.ident }
	const found = snapshot.manifest.objects.some((o) => {
		const v = installed(o)
		return (
			(v.kind === "table" && nameKey(v.create.table) === nameKey(name)) ||
			(v.kind === "domain" && nameKey(v.create.name) === nameKey(name))
		)
	})
	if (!found) {
		defect(`the manifest installs ${r.ident}, a relation its theory records`)
	}
	return name
}

/** The previous snapshot under the checked renames, and their statements; `rosters` each roster the target holds under
 * another name, by its previous name (applyDeclarations). */
const renamedSnapshot = (
	previous: InstallationState,
	target: SnapshotContent,
	renamed: ReadonlyMap<string, string>,
	rosters: ReadonlyMap<string, string>,
	fields: ReadonlyMap<string, ReadonlyMap<string, string>>,
	anew: ReadonlyMap<string, ReadonlySet<string>>,
	temporaries: TemporaryCensus
): Applied => {
	const before = previous.theory.relations
	const after = target.theory.relations
	/** Each renamed relation, and each dropped one whose name a rename takes, renamed aside whole. */
	const takenNames = new Set([...renamed.values()].map((to) => heldIn(after, to)?.ident))
	const movers = Object.entries(before).flatMap(
		([name, r]): ReadonlyArray<readonly [string, DeclaredRelation]> => {
			const held = heldIn(before, name)
			return held !== undefined &&
				(renamed.has(name) || (takenNames.has(r.ident) && !renamed.has(name)))
				? [[name, held]]
				: []
		}
	)
	const moving = movers.map(([name, r]) => {
		const holder = holderOf(previous, r)
		const first: Aside =
			r.kind === "relation"
				? relationAside(previous, "table", holder, { kind: "declared" }, temporaries)
				: {
						kind: "domain",
						name: holder,
						cause: { kind: "declared" },
						to: asideName(temporaries, holder.name)
					}
		return { name, r, first }
	})
	/** Each bits domain the previous installation holds of a roster the target holds under another name, where the
	 * target's is of its width and no other domain holds its name: renamed with its roster, a declared rename's or an
	 * alike spelling's, through its aside name, so no column typed by it is converted. */
	const domainsHeld = new Map(
		previous.manifest.objects.flatMap((o) => {
			const v = installed(o)
			return v.kind === "domain" ? [[v.create.name.name, v.create.name] as const] : []
		})
	)
	const bitsMoving = Object.entries(before).flatMap(
		([name, r]): ReadonlyArray<{ readonly first: Aside; readonly to: string }> => {
			const to = rosters.get(name)
			const now = to === undefined ? undefined : heldIn(after, to)
			if (r.kind !== "closed" || to === undefined || now?.kind !== "closed") {
				return []
			}
			const width = rosterCodec(declared(name), r.codes).width
			const was = identifierOf(identity.bitsDomain(declared(name), width))
			const becomes = identifierOf(identity.bitsDomain(declared(to), width))
			const holder = domainsHeld.get(was)
			return holder === undefined ||
				was === becomes ||
				domainsHeld.has(becomes) ||
				rosterCodec(declared(to), now.codes).width !== width
				? []
				: [
						{
							first: {
								kind: "domain",
								name: holder,
								cause: { kind: "declared" },
								to: asideName(temporaries, holder.name)
							},
							to: becomes
						}
					]
		}
	)
	const firstAsides = [...moving.map((m) => m.first), ...bitsMoving.map((m) => m.first)]
	const aside = setAside(previous, firstAsides)
	/** Each renamed relation from its aside name to the target's, its parts left aside for pairedParts. */
	const secondAsides = moving.flatMap(({ name, r, first }): ReadonlyArray<Aside> => {
		const to = renamed.get(name)
		if (to === undefined) {
			return []
		}
		const now = heldIn(after, to)
		if (now === undefined) {
			defect(`the target holds ${to}, which applyDeclarations checked each rename to name`)
		}
		const from: ObjectName = { schema: first.name.schema, name: first.to }
		if (r.kind === "closed" || first.kind === "domain") {
			return [{ kind: "domain", name: from, cause: { kind: "declared" }, to: now.ident }]
		}
		return [{ kind: "table", name: from, cause: { kind: "declared" }, to: now.ident, owned: [] }]
	})
	const bitsSecond = bitsMoving.map(({ first, to }): Aside => ({
		kind: "domain",
		name: { schema: first.name.schema, name: first.to },
		cause: { kind: "declared" },
		to
	}))
	const moved = setAside(aside, [...secondAsides, ...bitsSecond])
	const columns = columnRenames(moved, after, renamed, fields, anew, temporaries)
	/** Each relation's record under its target name: a renamed one's under the target's, with its identifier; one whose
	 * name a rename takes none, since it ends here; any other's under its own. */
	const recordOf = (name: string, r: SnapshotRelation): SnapshotRelation =>
		columns.previous.theory.relations[name] ?? r
	const theory = {
		...columns.previous.theory,
		relations: Object.fromEntries([
			...Object.entries(before).flatMap(
				([name, r]): ReadonlyArray<readonly [string, SnapshotRelation]> =>
					renamed.has(name) || takenNames.has(r.ident) ? [] : [[name, recordOf(name, r)]]
			),
			...Object.entries(before).flatMap(
				([name, r]): ReadonlyArray<readonly [string, SnapshotRelation]> => {
					const to = renamed.get(name)
					const now = to === undefined ? undefined : heldIn(after, to)
					return to === undefined || now === undefined
						? []
						: [[to, { ...recordOf(name, r), ident: now.ident }]]
				}
			)
		])
	}
	return {
		statements: [
			...firstAsides.flatMap((a) => asideStatements(a)),
			...secondAsides.flatMap((a) => asideStatements(a)),
			...bitsSecond.flatMap((a) => asideStatements(a)),
			...columns.statements
		],
		previous: { ...columns.previous, theory }
	}
}

/** A part of a relation a draft pairs by definition, by its kind as aside.ts AsidePart names it, and the name it takes. */
interface Paired {
	readonly kind: AsidePart["kind"]
	readonly name: string
	readonly to: string
}

/** The parts of `was` paired with those of `now` of the same definition (`canonicalEquals`), each with the name `now` gives it:
 * one of its own name first, so a part both name alike stays as it is, then any other, each taken once. */
const pairBy = <P extends { readonly name: string }>(
	kind: (p: P) => AsidePart["kind"],
	was: ReadonlyMap<string, P>,
	now: ReadonlyMap<string, P>,
	matches: (a: P, b: P) => boolean
): ReadonlyArray<Paired> => {
	const pool = new Map(now)
	const pairs: Array<Paired> = []
	const unpaired: Array<P> = []
	for (const p of was.values()) {
		const own = pool.get(p.name)
		if (own !== undefined && matches(p, own)) {
			pool.delete(p.name)
			pairs.push({ kind: kind(p), name: p.name, to: p.name })
		} else {
			unpaired.push(p)
		}
	}
	for (const p of unpaired) {
		const found = [...pool.values()].find((t) => matches(p, t))
		if (found !== undefined) {
			pool.delete(found.name)
			pairs.push({ kind: kind(p), name: p.name, to: found.name })
		}
	}
	return pairs
}

/** The names a part holds, each in the namespace PostgreSQL holds it in: a key its constraint's name in its relation's
 * own namespace and its index's in pg_class; another constraint its name in its relation's namespace alone; an index
 * its own in pg_class. */
const heldNames = (kind: AsidePart["kind"], name: string): ReadonlyArray<string> => {
	switch (kind) {
		case "key":
			return [`constraint ${name}`, `relation ${name}`]
		case "constraint":
			return [`constraint ${name}`]
		case "index":
			return [`relation ${name}`]
	}
}

/**
 * The parts of every table the previous installation holds carried to the names the target gives them, and the previous
 * snapshot as it stands after: each constraint, a key's renaming its index, and each other index, paired with the
 * target's part of the same definition on the same table once every declared rename of the relations, the fields and
 * the law columns has run, so each definition reads its columns and the relations it references under their new names
 * (pairBy). A paired part the target names otherwise is renamed, whatever moved its name, so the migration neither
 * builds nor validates again a part whose definition it leaves. A previous part holding a name a paired part takes,
 * itself paired with none, is renamed aside first, and the diff drops it there; a renamed part whose name another
 * renamed part takes, a swap or a chain of names, goes through its aside name, so none meets a name another holds, and
 * every other goes straight to its name, one RENAME a part. A part paired with none is the diff's to drop and build.
 * The previous snapshot then names each part as the database holds it (aside.ts withNames).
 */
const pairedParts = (
	previous: InstallationState,
	target: SnapshotContent,
	temporaries: TemporaryCensus
): { readonly statements: ReadonlyArray<SqlStatement>; readonly previous: InstallationState } => {
	const wasIdent = new Map(previous.manifest.objects.map((o) => [o.ident, o]))
	const nowIdent = new Map(target.manifest.objects.map((o) => [o.ident, o]))
	const constraintKind = (c: PartOf<"constraint">): AsidePart["kind"] =>
		ownsIndex[c.constraint.kind] ? "key" : "constraint"
	const outward: Array<{ readonly table: ObjectName; readonly owned: ReadonlyArray<AsidePart> }> =
		[]
	const back: Array<{ readonly table: ObjectName; readonly owned: ReadonlyArray<AsidePart> }> = []
	const relations = new Map<NameKey, string>()
	const keys = new Map<NameKey, ReadonlyMap<string, string>>()
	const wasParts = partsByTable(previous.manifest.objects, wasIdent)
	const nowParts = partsByTable(target.manifest.objects, nowIdent)
	/** Every table the previous installation holds, by its name key. */
	const tables = new Map(
		previous.manifest.objects.flatMap((o): ReadonlyArray<readonly [NameKey, ObjectName]> => {
			const table = objectTable(o)
			return table === undefined ? [] : [[nameKey(table), table]]
		})
	)
	for (const table of tables.values()) {
		const was = partsAt(wasParts, table)
		const now = partsAt(nowParts, table)
		const pairs = [
			...pairBy(constraintKind, was.constraint, now.constraint, (a, b) =>
				canonicalEquals({ ...a.constraint, name: "" }, { ...b.constraint, name: "" })
			),
			...pairBy(
				() => "index",
				was.index,
				now.index,
				(a, b) => canonicalEquals({ ...a.create, name: "" }, { ...b.create, name: "" })
			)
		]
		const moves = pairs.filter((p) => p.name !== p.to)
		const paired = new Set(pairs.flatMap((p) => heldNames(p.kind, p.name)))
		const taken = new Set(moves.flatMap((m) => heldNames(m.kind, m.to)))
		const standing: ReadonlyArray<Paired> = [
			...[...was.constraint.values()].map((c) => ({
				kind: constraintKind(c),
				name: c.name,
				to: c.name
			})),
			...[...was.index.keys()].map((name) => ({ kind: "index" as const, name, to: name }))
		]
		const holders = standing.filter((h) => {
			const names = heldNames(h.kind, h.name)
			return names.some((n) => taken.has(n)) && !names.some((n) => paired.has(n))
		})
		if (moves.length === 0 && holders.length === 0) {
			continue
		}
		const vacate = (p: Paired): AsidePart => ({
			kind: p.kind,
			name: p.name,
			to: asideName(temporaries, p.name)
		})
		/** Whether another renamed part takes a name `m` holds, so `m` leaves it first. */
		const vacates = (m: Paired): boolean => heldNames(m.kind, m.name).some((n) => taken.has(n))
		const direct = moves.filter((m) => !vacates(m))
		const through = moves.filter(vacates).map((m) => ({ first: vacate(m), to: m.to }))
		const vacated = holders.map(vacate)
		outward.push({ table, owned: [...vacated, ...through.map((m) => m.first)] })
		back.push({
			table,
			owned: [
				...direct,
				...through.map(({ first, to }) => ({ kind: first.kind, name: first.to, to }))
			]
		})
		const final: ReadonlyArray<AsidePart> = [...moves, ...vacated]
		for (const p of final) {
			if (p.kind !== "constraint") {
				relations.set(nameKey({ ...table, name: p.name }), p.to)
			}
		}
		keys.set(
			nameKey(table),
			new Map(
				final.flatMap((p) =>
					p.kind === "key" || p.kind === "constraint" ? [[p.name, p.to] as const] : []
				)
			)
		)
	}
	if (outward.length === 0) {
		return { statements: [], previous }
	}
	return {
		statements: [
			...outward.flatMap((a) => partRenames(a.table, a.owned)),
			...back.flatMap((a) => partRenames(a.table, a.owned))
		],
		previous: withNames(previous, { relations, types: new Map(), keys })
	}
}

/** The declared field renames carried out on each relation under its target name, through each column's aside name so
 * no order of them meets a name another holds, and the previous snapshot with each renamed column under its target
 * name, as the database holds it once the renames ran: in its relation's record, its primary key's field names among
 * them, and wherever the snapshot's definitions name it as PostgreSQL carries a column's rename (withColumns), its
 * table's definition among them. */
const columnRenames = (
	previous: InstallationState,
	after: Readonly<Record<string, SnapshotRelation>>,
	renamed: ReadonlyMap<string, string>,
	fields: ReadonlyMap<string, ReadonlyMap<string, string>>,
	anew: ReadonlyMap<string, ReadonlySet<string>>,
	temporaries: TemporaryCensus
): { readonly statements: ReadonlyArray<SqlStatement>; readonly previous: InstallationState } => {
	const statements: Array<SqlStatement> = []
	/** Each table's renamed columns, by its name key, and each renamed fields' relation's record after the renames. */
	const tableColumns = new Map<NameKey, ReadonlyMap<string, string>>()
	const records = new Map<string, SnapshotRelation>()
	for (const relation of new Set([...fields.keys(), ...anew.keys()])) {
		const renames = fields.get(relation) ?? new Map<string, string>()
		const dropped = anew.get(relation) ?? new Set<string>()
		const was = heldIn(previous.theory.relations, relation)
		const now = heldAlike(after, renamed.get(relation) ?? relation)
		if (was?.kind !== "relation" || now?.kind !== "relation") {
			continue
		}
		/** Its table in its level's schema, under the name a rename of its relation gave it. */
		const table: ObjectName = { schema: levelSchemaOf(previous, was), name: now.ident }
		const columnOf = (
			r: DeclaredRelation & { readonly kind: "relation" },
			field: string
		): ColumnIdent => {
			const f = r.fields.find((x) => x.name === field)
			if (f === undefined) {
				defect(`the relation's record holds the field ${field} a rename names`)
			}
			return f.column
		}
		const moves = [...renames].map(([from, to]) => {
			const column = columnOf(was, from)
			return { from, to, column, aside: asideName(temporaries, column), into: columnOf(now, to) }
		})
		/** A field the migration drops whose column name a renamed field takes, or one the target declares again drawn
		 * anew, set aside first, then dropped under its aside name; its record ends here. */
		const taken = new Set<string>(moves.map((m) => m.into))
		const holders = was.fields.flatMap((f) =>
			renames.has(f.name) || !(taken.has(f.column) || dropped.has(f.name))
				? []
				: [{ field: f.name, column: f.column, aside: asideName(temporaries, f.column) }]
		)
		const ending = new Set(holders.map((h) => h.field))
		for (const h of holders) {
			statements.push({ kind: "renameColumn", table, from: h.column, to: h.aside })
		}
		for (const m of moves) {
			statements.push({ kind: "renameColumn", table, from: m.column, to: m.aside })
		}
		for (const m of moves) {
			statements.push({ kind: "renameColumn", table, from: m.aside, to: m.into })
		}
		const into = new Map<string, string>([
			...moves.map((m) => [m.column, m.into] as const),
			...holders.map((h) => [h.column, h.aside] as const)
		])
		const fieldInto = new Map(moves.map((m) => [m.from, m] as const))
		tableColumns.set(nameKey(table), into)
		records.set(relation, {
			...was,
			fields: was.fields.flatMap((f) => {
				if (ending.has(f.name)) {
					return []
				}
				const m = fieldInto.get(f.name)
				return [m === undefined ? f : { ...f, name: m.to, column: m.into }]
			}),
			primaryKey: was.primaryKey.map((name) => renames.get(name) ?? name)
		})
	}
	const renamedOn = (table: ObjectName): ReadonlyMap<string, string> | undefined =>
		tableColumns.get(nameKey(table))
	const snapshot: InstallationState = {
		...previous,
		manifest: {
			...previous.manifest,
			objects:
				tableColumns.size === 0
					? previous.manifest.objects
					: previous.manifest.objects.map((o): RecordedObject => ({
							...o,
							ddl: o.ddl.map((statement) => withColumns(statement, renamedOn))
						}))
		},
		theory: {
			...previous.theory,
			relations: Object.fromEntries(
				Object.entries(previous.theory.relations).map(
					([name, r]) => [name, records.get(name) ?? r] as const
				)
			)
		}
	}
	return { statements, previous: snapshot }
}

/** The renames of a table's columns, previous name to target name (withColumns), or "unrenamed". */
type Renames = ReadonlyMap<string, string> | "unrenamed"

/**
 * `s` with each column of a table `renamed` maps under its new name, wherever PostgreSQL's RENAME COLUMN carries the
 * rename, which it does by the column's attribute number into everything built over it: a table's columns and what its
 * CREATE TABLE declares over them (its keys, its CHECKs, a generated column's expression), a constraint or a column an
 * ALTER TABLE adds to it, a foreign key's columns on it and its referenced columns there, an index's keys, INCLUDE
 * columns and predicate, and a column privilege's grant. A column an
 * expression names without a relation is its table's, as every expression over one table's row names it. A
 * statement of any other kind names no column of a table it is built over; the roles' views, policies and functions,
 * and the stored tables, which read columns through a relation of their FROM, the diff builds again whenever
 * they read a column a migration changes.
 */
const withColumns = (
	s: RecordedStatement,
	renamed: (table: ObjectName) => ReadonlyMap<string, string> | undefined
): RecordedStatement => {
	/** The renames of `table`'s columns, or "unrenamed" where no declaration renames one. */
	const renamesOf = (table: ObjectName): Renames => renamed(table) ?? "unrenamed"
	const nameIn =
		(into: Renames) =>
		(column: string): string =>
			into === "unrenamed" ? column : (into.get(column) ?? column)
	const exprIn = (into: Renames, e: Expr): Expr =>
		into === "unrenamed" ? e : transformExpr(e, ownColumnHooks(nameIn(into)))
	const keyIn =
		(into: Renames) =>
		(k: KeyColumn): KeyColumn => ({ ...k, column: nameIn(into)(k.column) })
	const referenceIn =
		(into: Renames) =>
		(k: ForeignKeyColumn): ForeignKeyColumn => ({ ...k, column: nameIn(into)(k.column) })
	const columnIn = (into: Renames, c: ColumnDef): ColumnDef =>
		into === "unrenamed"
			? c
			: { ...new Transform(ownColumnHooks(nameIn(into))).columnDef(c), name: nameIn(into)(c.name) }
	const inlineIn = (into: Renames, c: InlineConstraint): InlineConstraint => {
		switch (c.kind) {
			case "unique":
				return { ...c, columns: mapNonEmpty(c.columns, keyIn(into)) }
			case "exclude":
				return {
					...c,
					elements: mapNonEmpty(c.elements, (e) => ({ ...e, column: nameIn(into)(e.column) }))
				}
			case "check":
				return { ...c, predicate: exprIn(into, c.predicate) }
		}
	}
	const constraintIn = (table: ObjectName, c: TableConstraint): TableConstraint => {
		const into = renamesOf(table)
		switch (c.kind) {
			case "primaryKey":
				return { ...c, columns: mapNonEmpty(c.columns, keyIn(into)) }
			case "foreignKey":
				return {
					...c,
					columns: mapNonEmpty(c.columns, referenceIn(into)),
					referencedColumns: mapNonEmpty(c.referencedColumns, referenceIn(renamesOf(c.references)))
				}
			case "unique":
			case "exclude":
			case "check":
				return inlineIn(into, c)
		}
	}
	const actionIn = (table: ObjectName, a: ManifestAlterTableAction): ManifestAlterTableAction => {
		const into = renamesOf(table)
		switch (a.kind) {
			case "addConstraint":
				return { ...a, constraint: constraintIn(table, a.constraint) }
			case "addColumn":
				return { ...a, column: columnIn(into, a.column) }
			case "setNotNull":
			case "setCompression":
				return { ...a, column: nameIn(into)(a.column) }
			case "enableRowSecurity":
			case "replicaIdentity":
			case "storage":
				return a
		}
	}
	switch (s.kind) {
		case "createTable": {
			const into = renamesOf(s.table)
			return into === "unrenamed"
				? s
				: {
						...s,
						columns: mapNonEmpty(s.columns, (c) => columnIn(into, c)),
						primaryKey: {
							...s.primaryKey,
							columns: mapNonEmpty(s.primaryKey.columns, keyIn(into))
						},
						secondary: s.secondary.map((c) => inlineIn(into, c))
					}
		}
		case "alterTable":
			return { ...s, actions: mapNonEmpty(s.actions, (a) => actionIn(s.table, a)) }
		case "createIndex": {
			const into = renamesOf(s.table)
			return into === "unrenamed"
				? s
				: {
						...s,
						keys: mapNonEmpty(s.keys, (k) => ({
							...k,
							key:
								k.key.kind === "column"
									? { kind: "column", column: nameIn(into)(k.key.column) }
									: { kind: "expr", expr: exprIn(into, k.key.expr) }
						})),
						include: s.include.map(nameIn(into)),
						where: s.where.map((w) => exprIn(into, w))
					}
		}
		case "grantColumns": {
			const into = renamesOf(s.table)
			return into === "unrenamed" ? s : { ...s, columns: mapNonEmpty(s.columns, nameIn(into)) }
		}
		case "createPublication":
			return {
				...s,
				tables: s.tables.map((p) => {
					const into = renamesOf(p.table)
					return into === "unrenamed" || p.columns.kind === "whole"
						? p
						: {
								...p,
								columns: { kind: "listed", columns: mapNonEmpty(p.columns.columns, nameIn(into)) }
							}
				})
			}
		case "createSecret":
		case "select":
		case "createSchema":
		case "createRole":
		case "alterRole":
		case "grantRole":
		case "grant":
		case "revoke":
		case "alterDefaultPrivileges":
		case "createPolicy":
		case "comment":
		case "createDomain":
		case "storedTableShape":
		case "crossedStoredTable":
		case "createView":
		case "createFunction":
		case "recordedFunction":
		case "recordedDeclaredFunction":
		case "recordedConstant":
		case "crossedConstant":
		case "recordedPack":
		case "createConstant":
		case "handOverFunction":
		case "createRowType":
		case "revokeLoginGrants":
		case "adoptRole":
		case "createImmutableGuardTrigger":
		case "createTransitionTrigger":
		case "createJudgeMarker":
		case "createExtension":
			return s
		case "createConstraintTrigger": {
			const into = renamesOf(s.table)
			return {
				...s,
				events: mapNonEmpty(s.events, (e) =>
					e.kind === "update" ? { ...e, columns: mapNonEmpty(e.columns, nameIn(into)) } : e
				)
			}
		}
	}
}

/** `s` with every role name it holds that `roles` maps renamed: a role's own statements, the grants to it and of it,
 * a policy's role and a comment on a role. A statement of any other kind names no role. */
const withRoles = (s: WholeStatement, roles: ReadonlyMap<string, string>): WholeStatement => {
	const role = (name: string): string => roles.get(name) ?? name
	const grantee = (g: Grantee): Grantee =>
		g.kind === "role" ? { kind: "role", name: role(g.name) } : g
	switch (s.kind) {
		case "createRole":
		case "alterRole":
			return { ...s, name: role(s.name) }
		case "grantRole":
			return { ...s, role: role(s.role), to: role(s.to) }
		case "grant":
			return { ...s, to: mapNonEmpty(s.to, grantee) }
		case "revoke":
			return { ...s, from: mapNonEmpty(s.from, grantee) }
		case "grantColumns":
			return { ...s, to: role(s.to) }
		case "alterDefaultPrivileges":
			return { ...s, from: mapNonEmpty(s.from, grantee) }
		case "createPolicy":
			return { ...s, role: role(s.role) }
		case "handOverFunction":
			return { ...s, owner: role(s.owner) }
		case "adoptRole":
		case "revokeLoginGrants":
			return { ...s, role: role(s.role) }
		case "comment":
			return s.on.kind === "ROLE" ? { ...s, on: { kind: "ROLE", name: role(s.on.name) } } : s
		case "select":
		case "createSchema":
		case "createTable":
		case "alterTable":
		case "createDomain":
		case "createIndex":
		case "createView":
		case "createFunction":
		case "createRowType":
		case "createPublication":
		case "createSecret":
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
		case "createJudgeMarker":
		case "createTransitionTrigger":
		case "createExtension":
		case "createConstant":
			return s
	}
}

/**
 * The declared login renames carried out, and the previous snapshot under them.
 *
 * Each renamed login's role, and each role of the previous snapshot whose name a renamed login's role takes (a login
 * dropped, as declared, or a role the target no longer holds), is first renamed aside (identity.roleAside), so any order of
 * renames, a swap or a chain included, is free of the names it moves into; then each renamed login's role is renamed
 * from its aside name to the target's. ALTER ROLE ... RENAME TO keeps the role's OID, and PostgreSQL holds a role's
 * password, its memberships, the privileges granted to it and its comment by OID, so all of them stay with it. The
 * cluster's password encryption is SCRAM, whose verifier does not depend on the role's name, as MD5's did.
 *
 * The previous snapshot then names each renamed login's role under the target's name, and each set-aside role under its
 * aside name: in every object's identity and statements, every edge, the role defaults, the PUBLIC revokes and the
 * comments. Its logins and its workload record each renamed login under the target's name, and no longer record a
 * login whose role a rename takes. So the diff reads a renamed login as one that stands, and a set-aside role as one
 * the target no longer holds, which it drops at the end of the migration under its aside name.
 */
const loginRenamed = (
	previous: InstallationState,
	target: SnapshotContent,
	logins: ReadonlyMap<string, HeldLogin>,
	temporaries: TemporaryCensus
): { readonly statements: ReadonlyArray<SqlStatement>; readonly previous: InstallationState } => {
	if (logins.size === 0) {
		return { statements: [], previous }
	}
	const moves = [...logins].map(([name, to]) => {
		const was = previous.logins[name]
		if (was === undefined || target.logins[to.name] === undefined) {
			defect(`the renamed login ${name} is recorded by both snapshots`)
		}
		return { from: name, to: to.name, role: was, into: to.role }
	})
	const renamedRoles = new Set<string>(moves.map((m) => m.role))
	const takenRoles = new Set<string>(moves.map((m) => m.into))
	const holders = previous.manifest.objects.flatMap((o) => {
		if (o.kind !== "role") {
			return []
		}
		const v = installed(o)
		return v.kind === "role" && takenRoles.has(v.create.name) && !renamedRoles.has(v.create.name)
			? [v.create.name]
			: []
	})
	const asides = new Map(
		[...moves.map((m) => m.role), ...holders].map(
			(role) => [role, roleAsideName(temporaries, role)] as const
		)
	)
	const asideOf = (role: string): string => {
		const to = asides.get(role)
		if (to === undefined) {
			defect(`the role ${role} is set aside`)
		}
		return to
	}
	const statements: ReadonlyArray<SqlStatement> = [
		...[...asides].map(([role, to]): SqlStatement => ({
			kind: "rename",
			object: "ROLE",
			name: role,
			to
		})),
		...moves.map((m): SqlStatement => ({
			kind: "rename",
			object: "ROLE",
			name: asideOf(m.role),
			to: m.into
		}))
	]
	const roles = new Map<string, string>([
		...holders.map((h) => [h, asideOf(h)] as const),
		...moves.map((m) => [m.role, m.into] as const)
	])
	const loginTo = new Map(moves.map((m) => [m.from, m] as const))
	/** A record by login name, each renamed login's under the target's name, one whose role a rename takes left out. */
	const byLogin = <V>(
		record: Readonly<Record<string, V>>,
		moved: (v: V, into: Identifier<"login">) => V
	): Readonly<Record<string, V>> =>
		Object.fromEntries(
			Object.entries(record).flatMap(([name, v]): ReadonlyArray<readonly [string, V]> => {
				const m = loginTo.get(name)
				if (m !== undefined) {
					return [[m.to, moved(v, m.into)]]
				}
				const held = previous.logins[name]
				return held !== undefined && takenRoles.has(held) ? [] : [[name, v]]
			})
		)
	return {
		statements,
		previous: {
			...previous,
			manifest: manifestUnderRoles(previous.manifest, roles),
			logins: byLogin(previous.logins, (_, role) => role),
			workload: byLogin(previous.workload, (programs) => programs)
		}
	}
}

/**
 * `manifest` with each role `roles` maps named under its new name: in every object's identity and statements, every
 * edge, the role defaults, the PUBLIC revokes and the comments.
 */
export const manifestUnderRoles = (
	manifest: InstallationState["manifest"],
	roles: ReadonlyMap<string, string>
): InstallationState["manifest"] => {
	const ident = (id: string): string => {
		const parsed = parseIdent(id)
		if (parsed.kind !== "role" && parsed.kind !== "privileges" && parsed.kind !== "membership") {
			return id
		}
		const to = roles.get(parsed.name)
		return to === undefined ? id : namedIdent(parsed.kind, to)
	}
	/** A statement with its roles renamed: neither a function nor a constant names a role. */
	const renamed = (s: ManifestStatement): ManifestStatement =>
		s.kind === "createFunction" ||
		s.kind === "createDeclaredFunction" ||
		s.kind === "createConstant" ||
		s.kind === "packConstant" ||
		s.kind === "createStoredTable"
			? s
			: withRoles(s, roles)
	const renamedIn = (list: ReadonlyArray<ManifestStatement>): ReadonlyArray<ManifestStatement> =>
		list.map(renamed)
	return {
		...manifest,
		objects: manifest.objects.map((o): RecordedObject => ({
			...o,
			ident: ident(o.ident),
			ddl: o.ddl.map((s) =>
				s.kind === "recordedFunction" ||
				s.kind === "recordedDeclaredFunction" ||
				s.kind === "recordedConstant" ||
				s.kind === "recordedPack" ||
				s.kind === "storedTableShape" ||
				s.kind === "crossedStoredTable" ||
				s.kind === "crossedConstant"
					? s
					: withRoles(s, roles)
			),
			unnamed: renamedUnnamed(o, ident)
		})),
		roleDefaults: manifest.roleDefaults.map((g) => ({
			setup: renamedIn(g.setup),
			defaults: mapNonEmpty(g.defaults, (d) => ({ ...d, role: roles.get(d.role) ?? d.role }))
		})),
		publicRevokes: renamedIn(manifest.publicRevokes),
		displays: renamedDisplays(manifest.displays, roles)
	}
}

/**
 * The tables the data steps a draft's Structure holds are declared to write in place (Declarations `writes`), each with
 * the columns of it they write, as the target installs them: what the diff holds the foreign keys over them apart from
 * the steps by (diff.ts takenByReplacement, Replacement `written`), and the tables Structure's data steps write
 * (diff.ts dataSteps). Each relation and field is named as the target declares it, alike as the naming door reads
 * names (declaredAlike); a relation the target does not declare as an ordinary one, or a field it does not declare on
 * it, is refused (Misdeclaration `writesUndeclared`), naming it.
 */
export const declaredWrites = (
	target: SnapshotContent,
	installation: Installation,
	declarations: Declarations
): ReadonlyArray<WrittenTable> => {
	const loc = SourceLoc(`grizzle generate of installation ${target.key}`, [])
	const refuse = (written: Named): never => {
		throw new Refusal(
			misdeclared(SourceLoc(loc.label, [namedSpelling(written)]), {
				kind: "writesUndeclared",
				written
			})
		)
	}
	const relations = target.theory.relations
	const names = new AlikeNames(Object.keys(relations))
	return declarations.writes.map((w): WrittenTable => {
		const name = names.first(w.relation, (n) => relations[n]?.kind === "relation")
		const relation = name === undefined ? undefined : relations[name]
		if (name === undefined || relation?.kind !== "relation") {
			return refuse({ kind: "relation", relation: w.relation })
		}
		return {
			table: installation.names.relation(name),
			columns: new Set(
				w.fields.map((f) => {
					const field = relation.fields.find((x) => declaredAlike(declared(x.name), f))
					return field === undefined
						? refuse({ kind: "field", relation: w.relation, field: f })
						: field.column
				})
			)
		}
	})
}
