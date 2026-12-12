import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { regex } from "arkregex"
import { Array as Arr, Order, Record as Rec, String as Str } from "effect"
import type { WorkloadForm } from "#adapter/db/workload.ts"
import type { LayerRole } from "#adapter/served/login.ts"
import type { DecoderForm } from "#compiler/core/decoder.ts"
import { type DeclaredName, identifierOf, type HeldName } from "#compiler/core/identity.ts"
import type {
	ColumnIdent,
	EntryName,
	RelationIdent,
	StoredRelationName
} from "#compiler/core/ids.ts"
import { isList, isRecord } from "#compiler/core/record.ts"
import type { CallerParamDecl, ClockParamDecl, ParamDecl } from "#compiler/ir/products.ts"
import { baseOf, type ScalarType, textOf } from "#compiler/ir/scalar.ts"
import type { ConstraintLaw } from "#compiler/laws/model/model.ts"
import type { DescribedLaw } from "#compiler/physical/install/plan.ts"
import {
	type ServableVariants,
	type ServableWrite,
	variantsEntries
} from "#compiler/plan/change.ts"
import type { InstalledSource } from "#compiler/plan/common.ts"
import { variantChanges } from "#compiler/plan/runtime.ts"
import type { SchemaArtifacts } from "#compiler/program/schema.ts"
import type { ServedStatement } from "#compiler/runtime/write/flight.ts"
import { usesLaws } from "#compiler/runtime/write/laws.ts"
import type { CutText } from "#compiler/runtime/write/parted.ts"
import type { ServedMember, ServedRoleForm } from "#compiler/served/forms.ts"

/**
 * What a login's code can reach, computed from its compiled program and its installation and never through the
 * compiler's own cut (program/schema.ts raisableOf, program/served.ts servedRosters): the oracle of a served file's reach
 * (test/unit/served/reach.test.ts) and of its classifier's cut (test/unit/served/refusals.test.ts).
 *
 * A role meets a roster where a value of it crosses the wire: a column its decoders read as a closed id or a set, a
 * parameter or a context claim its codecs encode, a window's anchor key value, and every column of a relation its writes
 * write, whose stored codes a refusal's key decodes and whose domains PostgreSQL may report.
 *
 * A role that writes can raise, of its installation, exactly: each table constraint and rule trigger on a written
 * relation's table; each foreign key into a written relation, which a delete or a key's update there meets; each
 * domain's CHECK a cast value meets, whole, and every other domain's on the columns it types in the written tables,
 * those columns alone, since a statement coerces to a domain only the columns it writes and the values it casts; each
 * law of the theory reading a written relation, which a write statement's refusal raises; each generated column of a
 * written table, whose NOT NULL its generation expression breaks; and the domains of the rosters its written columns
 * and its cast values hold; and a fact outside each query entry it writes through into a written relation, which the
 * entry's precheck refuses. A cast value is every parameter of every member of the role, a read's, an instant read's,
 * a key's and a paged read's as a ChangeSet's, a scalar's of its type and a relation's of each column of its heading,
 * which its statement casts at the boundary, so a code outside a closed roster is refused there; every parameter a
 * member binds to the database's clock, whose reading its statement casts to its type; and, where the role
 * writes, every claim of a context it reads, which each of its write statements casts to its type. A cast value meets
 * each declared domain of its type's domain chain, outermost first, and its pattern's text domain. A role that writes
 * nothing raises what its cast values meet alone: those domains' CHECKs and their rosters' domains. A write whose guard
 * reads a row held under a lock again raises a moved lookup at that row's relation (guardedBy), one the role reads and
 * need not write.
 */

/** The roster a type's values are codes of: a closed id's or a set's, none for any other carrier. */
export const typeRosters = (descriptor: ScalarType): ReadonlyArray<HeldName> => {
	const type = baseOf(descriptor)
	switch (type.carrier) {
		case "code":
		case "bits":
			return [type.roster.closed]
		case "int2":
		case "int4":
		case "int8":
		case "numeric":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "sha256":
		case "range4":
		case "range8":
		case "rangeDate":
		case "vector":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
			return []
		case "variant":
			return [
				type.variant.roster.closed,
				...Arr.flatMap(type.variant.arms, (arm) =>
					Arr.flatMap(arm.fields, (f) => typeRosters(f.type))
				)
			]
	}
}

/** The rosters a heading's columns hold. */
const headingRosters = (
	heading: ReadonlyArray<{ readonly type: ScalarType }>
): ReadonlyArray<string> => Arr.flatMap(heading, (column) => typeRosters(column.type))

/** The rosters a parameter's codec encodes: a scalar's type's, a relation parameter's columns'. */
const paramRosters = (param: ParamDecl): ReadonlyArray<string> => {
	switch (param.kind) {
		case "relation":
			return headingRosters(param.heading)
		case "pattern":
			return []
		case "scalar":
		case "clock":
			return typeRosters(param.type)
	}
}

/** The rosters a decoder's columns read, a closed id's and a set's, through its attachments and unions. */
const decoderRosters = (form: DecoderForm): ReadonlyArray<string> => {
	switch (form.kind) {
		case "record":
			return Arr.flatMap(form.fields, ([, field]) => {
				switch (field.kind) {
					case "column":
						return field.column.kind === "code" || field.column.kind === "bits"
							? [field.column.roster]
							: []
					case "attachment":
						return decoderRosters(field.child)
				}
			})
		case "merge":
		case "oneOf":
			return [...decoderRosters(form.first), ...decoderRosters(form.second)]
		case "refused":
			return []
	}
}

/** The relations a role's ChangeSets write, every variant's (runtime/write/flight.ts ServedWrite written). */
export const writtenBy = (role: ServedRoleForm): ReadonlySet<StoredRelationName> =>
	new Set(
		Arr.flatMap(role.members, (member) =>
			member.kind === "change"
				? Arr.flatMap(variantChanges(member.variants), (change) =>
						Arr.map(change.program.written, (w) => w.relation)
					)
				: []
		)
	)

/** A moved lookup's DETAIL as a statement's text holds it, a literal (write/borrow/statement.ts buildGuard): its
 * relation's declared name, an identifier, which the DETAIL's JSON holds as it is. */
const movedLookup = regex('a\\["LookupMoved","([A-Za-z_][A-Za-z0-9_]*)",\\[\\],\\[\\]\\]', "g")

/** A cut text's own texts, its head and the text after each placeholder, none of which crosses a placeholder. */
const cutTexts = (cut: CutText): ReadonlyArray<string> => [
	cut.head,
	...Arr.map(cut.holes, (h) => h.after)
]

/** The texts a statement sends: its whole text, or each unit's CTEs' and arms'. */
export const statementTexts = (statement: ServedStatement): ReadonlyArray<string> =>
	statement.kind === "whole"
		? [statement.form.text.sql]
		: Arr.flatMap(statement.form.units, (unit) => [
				...cutTexts(unit.ctes),
				...Arr.flatMap(unit.kind === "always" ? unit.arms : [unit.arm], cutTexts)
			])

/**
 * The relations a served role's writes refuse a moved lookup at (core/errors.ts TransientReason `LookupMoved`): each
 * relation a moved lookup's DETAIL names, `a["LookupMoved","<relation>",[],[]]`, in the text of any statement of any
 * variant of its ChangeSets, read off the statements a call sends and never through the plan's borrows
 * (write/borrow/plan.ts guardedRelations).
 */
export const guardedBy = (role: ServedRoleForm): ReadonlySet<string> =>
	new Set(
		Arr.flatMap(role.members, (member) =>
			member.kind === "change"
				? Arr.flatMap(variantChanges(member.variants), (change) =>
						Arr.flatMap(change.program.statements, (statement) =>
							Arr.flatMap(statementTexts(statement), (text) =>
								Arr.map(Arr.fromIterable(Str.matchAll(movedLookup)(text)), (match) =>
									defined(match[1], "a moved lookup's relation")
								)
							)
						)
					)
				: []
		)
	)

/** The rosters one member's decoders and codecs meet: its rows', its parameters', its window anchor's. */
const memberRosters = (member: ServedMember): ReadonlyArray<string> => {
	switch (member.kind) {
		case "read":
		case "key":
			return [
				...decoderRosters(member.read.decoder),
				...Arr.flatMap(member.read.params, paramRosters)
			]
		case "paged":
			return [
				...decoderRosters(member.read.decoder),
				...Arr.flatMap(member.read.params, paramRosters),
				...Arr.flatMap(member.page.comparators, (c) => typeRosters(c.type))
			]
		case "change":
			return Arr.flatMap(variantChanges(member.variants), (change) => [
				...decoderRosters(change.decoder),
				...Arr.flatMap(change.program.params, paramRosters)
			])
	}
}

/** The relations of an installation by their declared names, each with its fields. */
const relationsOf = (artifacts: Pick<SchemaArtifacts, "checked">, names: ReadonlySet<string>) =>
	Arr.filter([...artifacts.checked.relations.values()], (r) => names.has(r.name))

/**
 * The rosters a served role meets (see the header): its members' decoders and codecs, its contexts' claims, and every
 * column of the relations its writes write, read off its installation.
 */
export const roleRosters = (
	role: ServedRoleForm,
	artifacts: Pick<SchemaArtifacts, "checked">
): ReadonlySet<string> =>
	new Set([
		...Arr.flatMap(role.members, memberRosters),
		...Arr.flatMap(role.contexts, (c) => headingRosters(c.fields)),
		...Arr.flatMap(relationsOf(artifacts, writtenBy(role)), (r) =>
			Arr.flatMap(r.fields, (f) => typeRosters(f.type))
		)
	])

/**
 * The rosters a served file's JSON value names a Roster of (served/json.ts `~roster:`), each a type a form holds:
 * every one is rebuilt at load from the file's codes for it.
 */
export const heldRosters = (json: unknown): ReadonlySet<string> => {
	const out = new Set<string>()
	const pending: Array<unknown> = [json]
	for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
		if (typeof next === "string") {
			const [tag, roster] = Str.split(":")(next)
			if (tag === "~roster" && roster !== undefined) {
				out.add(roster)
			}
		} else if (isList(next)) {
			appendAll(pending, next)
		} else if (isRecord(next)) {
			appendAll(pending, Rec.values(next))
		}
	}
	return out
}

/** What a role's writes can raise of its installation (see the header): the cut a served role's classifier holds. */
export interface Raised {
	readonly relations: ReadonlySet<StoredRelationName>
	readonly constraints: ReadonlyArray<ConstraintLaw>
	readonly theoryLaws: ReadonlyArray<DescribedLaw>
	readonly rosters: ReadonlySet<HeldName>
	readonly generated: ReadonlyArray<{ readonly table: RelationIdent; readonly column: ColumnIdent }>
	/** Each query entry the role writes through into a written relation, by its target. */
	readonly entries: ReadonlyMap<StoredRelationName, EntryName>
}

/** The parameters a served member's calls supply: its read's, or each of its ChangeSet's variants'. */
const memberParams = (member: ServedMember): ReadonlyArray<CallerParamDecl> => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.read.params
		case "change":
			return Arr.flatMap(variantChanges(member.variants), (change) => change.program.params)
	}
}

/** A compiled ChangeSet's writes, one per variant, the forms its served variants were printed from. */
const compiledWrites = (
	variants: ServableVariants<InstalledSource>
): ReadonlyArray<ServableWrite> => Arr.map(variantsEntries(variants), (entry) => entry.compiled)

/**
 * The parameters a compiled member binds to the database's clock (ClockParamDecl): a read's, some where it is clocked,
 * and each of a ChangeSet's writes'. No served form carries them, since the runtime binds and casts nothing for them: each statement
 * prints its reading cast to the parameter's type, so the oracle reads them where the statement was printed from.
 */
const memberClocked = (member: WorkloadForm): ReadonlyArray<ClockParamDecl> => {
	switch (member.kind) {
		case "read":
		case "key":
		case "paged":
			return member.read.form.compiled.template.clocked
		case "change":
			return Arr.flatMap(compiledWrites(member.variants), (write) => write.clocked)
	}
}

/**
 * The parameters a role's statements declare: every parameter of its served members, and every parameter its compiled
 * members bind to the database's clock.
 */
export const declaredBy = (role: ServedRoleForm, compiled: LayerRole): ReadonlyArray<ParamDecl> => [
	...Arr.flatMap(role.members, (member): ReadonlyArray<CallerParamDecl> => memberParams(member)),
	...Arr.flatMap(compiled.workload, (member): ReadonlyArray<ClockParamDecl> =>
		memberClocked(member)
	)
]

/**
 * The types of the values a role's statements cast (see the header): every parameter it declares (declaredBy), a
 * scalar's or a clock reading's type and a relation's heading's, and, where it writes, its contexts' claims.
 */
export const castBy = (role: ServedRoleForm, compiled: LayerRole): ReadonlyArray<ScalarType> => [
	...(Arr.some(role.members, (member) => member.kind === "change")
		? Arr.flatMap(role.contexts, (c) => Arr.map(c.fields, (f) => f.type))
		: []),
	...Arr.flatMap(declaredBy(role, compiled), (param): ReadonlyArray<ScalarType> => {
		switch (param.kind) {
			case "relation":
				return Arr.map(param.heading, (column) => column.type)
			case "pattern":
				return []
			case "scalar":
			case "clock":
				return [param.type]
		}
	})
]

/** The domains of a type's chain, outermost first: its own, then its base's, down to a type of no domain. */
const domainsOf = (type: ScalarType): ReadonlyArray<DeclaredName> => {
	const { domain } = type
	return domain === undefined ? [] : [domain.name, ...domainsOf(domain.base)]
}

/** The domains a value cast to `type` meets (see the header): its domain chain's, and its pattern's. */
const castDomains = (names: SchemaArtifacts["names"], type: ScalarType): ReadonlyArray<string> => {
	const text = textOf(type)
	const pattern =
		text === undefined || typeof text === "string" ? undefined : names.textDomain(text)
	return [
		...Arr.map(domainsOf(type), (domain) => names.domain(domain).name),
		...(pattern === undefined ? [] : [pattern.name])
	]
}

/** What writes of the relations `written`, casting values of the types `cast`, can raise of `artifacts` (Raised). */
export const raisedBy = (
	artifacts: Pick<
		SchemaArtifacts,
		"checked" | "names" | "laws" | "constraintLaws" | "theoryLaws" | "world"
	>,
	written: ReadonlySet<string>,
	cast: ReadonlyArray<ScalarType>
): Raised => {
	const met = new Set(Arr.flatMap(cast, (type) => castDomains(artifacts.names, type)))
	const relations = relationsOf(artifacts, written)
	const tables = new Set<string>(Arr.map(relations, (r) => artifacts.names.relation(r.name).name))
	const into = Arr.flatMap(artifacts.laws.natives, (n) =>
		n.namespace === "constraint" &&
		(n.object.kind === "ForeignKey" || n.object.kind === "PeriodForeignKey") &&
		written.has(n.object.target.name)
			? [{ owner: n.owner, name: identifierOf(n.named) }]
			: []
	)
	const meets = (owner: string, name: string): boolean =>
		tables.has(owner) || Arr.some(into, (fk) => fk.owner === owner && fk.name === name)
	const constraints = Arr.flatMap(artifacts.constraintLaws, (c): ReadonlyArray<ConstraintLaw> => {
		switch (c.kind) {
			case "check":
			case "unique":
			case "foreignKey":
			case "seal":
			case "trigger":
				return meets(c.owner, c.name) ? [c] : []
			case "domainConstraint": {
				if (met.has(c.owner)) {
					return [c]
				}
				const [first, ...rest] = Arr.filter(c.uses, (u) => tables.has(u.table))
				return first === undefined
					? []
					: [{ ...c, laws: usesLaws([first, ...rest]), uses: [first, ...rest] }]
			}
		}
	})
	const reading = new Set(
		Arr.flatMap(artifacts.laws.theory.laws, (l) => (l.reads.isDisjointFrom(written) ? [] : [l.id]))
	)
	return {
		relations: new Set(Arr.map(relations, (r) => r.name)),
		constraints,
		theoryLaws: Arr.filter(artifacts.theoryLaws, (l) => reading.has(l.law)),
		rosters: new Set([
			...Arr.flatMap(relations, (r) => Arr.flatMap(r.fields, (f) => typeRosters(f.type))),
			...Arr.flatMap(cast, typeRosters)
		]),
		generated: Arr.flatMap(relations, (r) =>
			Arr.flatMap(r.fields, (f) =>
				f.writing.kind === "generated"
					? [{ table: artifacts.names.relation(r.name).name, column: f.column }]
					: []
			)
		),
		entries: new Map(
			artifacts.world.kind === "role"
				? Arr.flatMap([...artifacts.world.checked.world.writes.values()], (e) =>
						e.kind === "rows" && written.has(e.writable.target.name)
							? [[e.writable.target.name, e.writable.entry] as const]
							: []
					)
				: []
		)
	}
}

/** An installed constraint as text, which two cuts compare by: its kind, owner and name, and its laws or uses. */
export const constraintText = (c: ConstraintLaw): string => {
	switch (c.kind) {
		case "check":
		case "unique":
		case "foreignKey":
		case "seal":
		case "trigger":
			return `${c.kind} ${c.owner} ${c.name}: ${Arr.join(
				Arr.map(c.laws, (l) => l.law),
				" "
			)}`
		case "domainConstraint":
			return `${c.kind} ${c.owner} ${c.name}: ${Arr.join(
				Arr.map(c.laws, (l) => l.law),
				" "
			)}; ${Arr.join(
				Arr.map(c.uses, (u) => `${u.table}.${u.column}=${u.law.law}`),
				" "
			)}`
	}
}

/** Two sets of texts as what the first lacks of the second and holds beyond it, each in code-unit order. */
export const partedTexts = (
	held: Iterable<string>,
	reach: Iterable<string>
): { readonly missing: ReadonlyArray<string>; readonly extra: ReadonlyArray<string> } => {
	const has = new Set(held)
	const reached = new Set(reach)
	return {
		missing: Arr.sort(
			Arr.filter([...reached], (t) => !has.has(t)),
			Order.String
		),
		extra: Arr.sort(
			Arr.filter([...has], (t) => !reached.has(t)),
			Order.String
		)
	}
}
