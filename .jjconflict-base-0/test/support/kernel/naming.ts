import { defined } from "@bjornpagen/testing/assert"
import { exact, ordered } from "@bjornpagen/testing/oracle"
import { Array as Arr, Formatter, Option, Record as Rec } from "effect"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import { sameContent } from "#compiler/core/canonical.ts"
import { movedClockSetting, postgresEpochMicros } from "#compiler/core/clock.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import {
	admittedIdentifier,
	type DeclaredName,
	identifierOf,
	type Identity,
	identity,
	type InstallationKey,
	nameFaultText,
	parseDeclaredName,
	parseSchemaName,
	type SchemaName
} from "#compiler/core/identity.ts"
import { once } from "#compiler/core/lazy.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { isPlainRecord } from "#compiler/core/record.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { claimsReaderRef } from "#compiler/physical/ddl/session.ts"
import { type Owned, type OwnedLogin, ownRole, rostersOf } from "#compiler/schema/own.ts"
import { eq, lit, types } from "#compiler/sql/build.ts"
import { definitionDigest } from "#compiler/sql/definition.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { parsedKey, testKey } from "#test/support/kernel/key.ts"
import type { NativeKind } from "#test/support/native/model.ts"

import { appendNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type {
	ColumnIdent,
	ConstraintName,
	DomainName,
	IndexName,
	LawId,
	RelationIdent
} from "#compiler/core/ids.ts"
import { bookkeepingTables, fileNameDomainDdl } from "#compiler/deploy/ledger/ledger.ts"
import {
	descText,
	type FieldDesc,
	type SchemaDesc as SrcSchemaDesc,
	type StatementDesc
} from "#compiler/ir/desc.ts"

import { type Codebook, codeOf, firstCodebook } from "#compiler/ir/codes.ts"
import { headNameOf, headsOf } from "#compiler/ir/instant.ts"
import { type NativeColumn, type TableNative, type NativeOf } from "#compiler/ir/law.ts"
import { installedSpellings } from "#compiler/ir/pattern.ts"
import { fieldColumnType, type PhysicalNames } from "#compiler/ir/physical.ts"
import {
	type ConstraintLaws,
	type ConstraintOwner,
	lawsOfConstraint
} from "#compiler/ir/products.ts"
import type { DomainInfo } from "#compiler/ir/scalar.ts"
import {
	type ConstraintLaw,
	compileLaws,
	constraintLawMap,
	domainCheck,
	type LawModel,
	type TableConstraintLaw
} from "#compiler/laws/model/model.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { rosterConstants } from "#compiler/physical/ddl/constants.ts"
import {
	declaredDomainDigest,
	paramDomainIdentity,
	type TextDomain,
	textDomainIdentity
} from "#compiler/physical/ddl/domains.ts"
import { libraryRef } from "#compiler/physical/ddl/library.ts"
import { directView, namedRole, roleReadNames, worldNames } from "#compiler/physical/ddl/names.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { parseSchemaInput } from "#compiler/program/input.ts"
import {
	type AnyRelation,
	type AnyRole,
	type AnyRoster,
	type AnySchema,
	relation,
	schema,
	type Statement
} from "#compiler/public/schema.ts"
import { namedLaw } from "#compiler/runtime/law-entry.ts"
import { naturalDescriptor } from "#compiler/scalar/natural.ts"
import { expansionDescOf, statementDescOf } from "#compiler/schema/statements.ts"
import { roleDescOf } from "#compiler/schema/world.ts"
import { type SqlStatement, tableConstraints } from "#compiler/sql/ast.ts"
import { printType } from "#compiler/sql/print.ts"
import { storedColumns } from "#compiler/sql/stored.ts"
import {
	installationTypes,
	installationSchemas,
	noInstallation,
	vectorTypes
} from "#compiler/sql/type-schemas.ts"
import type { IdentifiedLaw, Law, RecordedLaw } from "#compiler/types/changeset/changeset.ts"
import type { AnyDerived } from "#compiler/types/derived/derived.ts"
import type { RelationFieldsOf } from "#compiler/types/schema/relation.ts"
import type { MirrorsBase } from "#compiler/types/schema/statements.ts"
import { refusalRef } from "#compiler/write/refusal.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import type { AuthoredStatementDesc, SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { Id, idDesc } from "#test/support/ids.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { checking, ownedInput, ownInput } from "#test/support/policy.ts"

/**
 * What a test names production identifiers of: a public schema value or a desc fixture, as the schema boundary
 * (parseSchemaInput) accepts either.
 */
type NamingSubject = AnySchema | SchemaDesc
/** A relation by its declared name: a public relation or derived relation value, or an authored relation desc. */
type NamedRelation = { readonly name: string }

/** A name a test declares, parsed by the naming door's rule (core/identity.ts parseDeclaredName): one the rule refuses
 * is a defect of the test. */
export const parsedName = (name: string): DeclaredName => {
	const parsed = parseDeclaredName(name)
	if (!parsed.ok) {
		throw new Error(
			`the test declares ${Formatter.format(name)}, a name the naming door refuses: ${nameFaultText(parsed.error)}`
		)
	}
	return parsed.value
}

/**
 * A structural text domain's identity of its own for `label`, a test's domain that no other label names: the naming
 * door's over the digest of a definition no other label prints (sql/definition.ts definitionDigest), a text whose CHECK
 * compares it with the label, which no statement creates.
 */
export const labelledTextDomain = (label: string): Identity<"textDomain"> =>
	identity.textDomain(
		definitionDigest(noInstallation, {
			kind: "domain",
			domain: {
				base: types.text,
				collation: "default",
				check: eq({ kind: "domainValue" }, lit.text(label, types.text))
			}
		})
	)

/** A schema name a test declares or installs under, parsed by the naming door's rule for schemas (core/identity.ts
 * parseSchemaName): one the rule refuses is a defect of the test. */
export const parsedSchemaName = (name: string): SchemaName => {
	const parsed = parseSchemaName(name)
	if (!parsed.ok) {
		throw new Error(
			`the test names the schema ${Formatter.format(name)}, which the naming door refuses: ${nameFaultText(parsed.error)}`
		)
	}
	return parsed.value
}

/** The client schema of the level declared `level` in the installation of key `key`, `<key>_<level>`. */
export const keyedSchema = (key: InstallationKey, level: string): Identity<"schema"> =>
	identity.schema(key, parsedSchemaName(level))

/** The client schema of the level declared `level` in the test's installation (testKey). */
export const testSchema = (level: string): Identity<"schema"> => keyedSchema(testKey, level)

/**
 * The installation key a schema is installed under: the test's own (testKey), or a key of its own (a unique key of the
 * test's, install-migrate.ts Installed.key).
 */
export type InstalledAt =
	| { readonly kind: "testKey" }
	| { readonly kind: "keyed"; readonly key: InstallationKey }

/** Installed under the test's key. */
export const atTestKey: InstalledAt = { kind: "testKey" }

/** Installed under `key`, a key of the test's own. */
export const atKey = (key: string): InstalledAt => ({ kind: "keyed", key: parsedKey(key) })

/** The key an InstalledAt names. */
export const keyAt = (at: InstalledAt): InstallationKey =>
	at.kind === "testKey" ? testKey : at.key

/**
 * The schema the local cluster installs the vector extension in (pg.config.ts: CREATE EXTENSION vector SCHEMA
 * vector_ext).
 */
export const localVectorSchema = "vector_ext"

/**
 * The physical names of one declared schema without an installation, every object in the schema `at` names, with the
 * vector extension in `vectorSchema` and the installation's codes `codes` (a fresh one's: ir/codes.ts firstCodebook):
 * each name minted at the naming door (core/identity.ts), a relation's as a stored relation's table. A structural text
 * domain exists only where an installation types a column by it, so these names name none; and they name no closed
 * relation's constant or rows, no declared domain but natural's and the tests' Id's, and no column a lookup index
 * holds by its image, which only an installation holds, since a declared domain is named by its definition's digest
 * and an index is its installation's: natural's definition is the one every installation holds, a count's type, and
 * Id's the one every test relation keyed by a uuid declares (test/support/ids.ts), so their digests are known without
 * one. A declared function is named as a root level's, in `at`'s schema. They install no pattern, so each is spelled
 * as written (ir/pattern.ts installedSpellings).
 */
export const productionNames = (
	declaredSchema: string,
	at: InstalledAt,
	vectorSchema: string,
	codes: Codebook
): PhysicalNames => {
	const installation = keyedSchema(keyAt(at), declaredSchema)
	const schema = identifierOf(installation)
	const types = installationTypes(installation)
	const names: PhysicalNames = {
		relation: (relation) => ({ schema, name: identifierOf(identity.table(parsedName(relation))) }),
		column: (...[, field]) => identifierOf(identity.column(parsedName(field))),
		rosterDomain: (roster) => ({
			schema: types,
			name: identifierOf(identity.rosterDomain(parsedName(roster)))
		}),
		digestDomain: { schema: types, name: identifierOf(identity.digestDomain()) },
		variantRow: (variant) => ({ schema: types, name: identifierOf(identity.variantRow(variant)) }),
		variantDomain: (variant) => ({
			schema: types,
			name: identifierOf(identity.variantDomain(variant))
		}),
		bitsDomain: (roster) => {
			const codec = codes.rosters.get(roster)
			if (codec === undefined) {
				throw new Error(`the test's codebook holds no roster ${roster}, whose sets it names`)
			}
			return { schema: types, name: identifierOf(identity.bitsDomain(roster, codec.width)) }
		},
		rosterNames: (roster) => {
			const codec = codes.rosters.get(roster)
			if (codec === undefined) {
				throw new Error(`the test's codebook holds no roster ${roster}, whose names it reads`)
			}
			return {
				kind: "qualified",
				schema,
				name: identifierOf(rosterConstants(codec).names),
				volatility: "IMMUTABLE"
			}
		},
		domain: (domain) => {
			const info = knownDomains().get(domain)
			if (info === undefined) {
				throw new Error(
					`productionNames names no declared domain but natural's and Id's, so none of domain ${domain}: a declared domain is named by its definition's digest, which only an installation holds, so a test that names one reads installationOf(subject, at).names`
				)
			}
			return {
				schema: types,
				name: identifierOf(
					identity.domain(
						declaredDomainDigest(names, domain, { base: info.base, check: domainCheck(info) })
					)
				)
			}
		},
		textDomain: (regex) => ({ schema: types, name: identifierOf(textDomainIdentity(regex)) }),
		paramDomain: (place, regex) => ({
			schema: types,
			name: identifierOf(paramDomainIdentity(place, regex))
		}),
		selectionKeys: () => [],
		suffixed: storedColumns([]),
		declaredFunction: (name) => ({
			ref: {
				kind: "qualified",
				schema,
				name: identifierOf(identity.declaredFunction(parsedName(name))),
				volatility: "VOLATILE"
			},
			types
		}),
		vectorSchema: vectorTypes(vectorSchema),
		installed: installationSchemas([], { kind: "internals", schema, declared: new Set() }),
		codes,
		library: (fn) => libraryRef(schema, fn),
		closed: (relation) => {
			throw new Error(
				`productionNames names no installed constant, so none of closed relation ${relation}: a test that reads one names an installation (installationOf)`
			)
		},
		closedRelations: new Map(),
		closedIndex: new Map(),
		refusal: refusalRef(schema),
		claims: { kind: "verified", reader: claimsReaderRef(schema) },
		spellings: installedSpellings(codes.spellings, [])
	}
	return names
}

/**
 * A schema holding the domains productionNames knows: natural, which every schema holds, and the tests' Id, which its
 * one relation's key is: what types each as an installation's checked schema does, its predicate lowered into the table
 * its domain's CHECK is drawn from (analysis/schema.ts CheckedSchema fieldType). A descriptor read alone is typed for
 * its identity, its predicate left out, and named natural's domain as one of no CHECK, which no installation holds.
 */
const knownSchema = (): CheckedSchema =>
	checking(schema("Known", [relation("Known", { id: Id }, ["id"])], []))

/** The domain a domain descriptor describes, as `known`, the known schema, types it. */
const domainInfoOf = (known: CheckedSchema, desc: FieldDesc, name: string): DomainInfo => {
	const info = known.fieldType(desc, SourceLoc(name, [])).domain
	if (info === undefined) {
		throw new Error(`${name} is a domain`)
	}
	return info
}

/**
 * The domains whose definitions productionNames knows without an installation, by name: natural's, the one domain
 * every installation holds (schema/own.ts), and the tests' Id (test/support/ids.ts). Made where a test first reads
 * them, never as this module loads: a module that compiles a schema while it loads cannot load under an engine mutant
 * that breaks the compile, so every kill reaching the compile was unjudged where its cases would judge it.
 */
const knownDomains: () => ReadonlyMap<string, DomainInfo> = once(() => {
	const known = knownSchema()
	return new Map(
		Arr.map(
			[domainInfoOf(known, naturalDescriptor.desc, "natural"), domainInfoOf(known, idDesc, "Id")],
			(info) => [info.name, info]
		)
	)
})

/**
 * The kinds of constraint a test names by its fields: a primary key, a foreign key, a key (a unique constraint or
 * index, or a range key), and a finite check.
 */
type ConstraintKind = "pk" | "fk" | "key" | "check"

export interface LawNames {
	readonly model: LawModel
	/** The law a public statement declares (a statement rebuilt through the builders names the same law). */
	readonly lawOf: (statement: Statement) => LawId
	/** The law an authored statement desc declares. */
	readonly lawOfDesc: (statement: AuthoredStatementDesc) => LawId
	/**
	 * The two laws a mirrors value states, its two containments (schema/statements.ts ExpansionDesc): its left side's
	 * in its right (`forward`), and its right side's in its left (`reverse`).
	 */
	readonly mirrorsOf: (statement: MirrorsBase) => {
		readonly forward: LawId
		readonly reverse: LawId
	}
	/** The law a relation's primary key reports. */
	readonly primaryKeyLaw: (relation: NamedRelation) => LawId
	/**
	 * The constraint of `relation` of `kind` over `fields` (as a set): a primary key, a key or range key, a foreign key,
	 * or a finite check. A constraint over a law column is named among its columns by the column's minted identifier,
	 * which no test spells: a test names it by its law (`constraintOf`).
	 */
	readonly fieldConstraint: (
		relation: NamedRelation,
		kind: ConstraintKind,
		fields: ReadonlyArray<string>
	) => ConstraintName
	/**
	 * The one constraint or domain constraint of `kind` that reports `law`: one law can be reported by several (a
	 * selected side's foreign key and the generated unique key it references); a test names it here only where it is the
	 * one of its kind.
	 */
	readonly constraintOf: (law: LawId, kind: NativeKind) => ConstraintName
	/**
	 * Every constraint of `kind` that reports `law`, in the law model's order: a family's law is reported by several of
	 * one kind (its axes' foreign keys, its keys over the drawn index).
	 */
	readonly constraintsOf: (law: LawId, kind: NativeKind) => ReadonlyArray<ConstraintName>
	/**
	 * Every law a constraint serves, read under the table or domain it lives on, as PostgreSQL reports it: what a refusal
	 * of it names, each once, in code point order.
	 */
	readonly lawsOfConstraint: (
		owner: ConstraintOwner,
		constraint: ConstraintName
	) => Arr.NonEmptyReadonlyArray<LawId>
	/** A declared domain, its CHECK, and its law. */
	readonly domain: (domain: string) => DomainNames
}

type DomainNames =
	| {
			readonly kind: "checked"
			readonly domain: DomainName
			readonly constraint: ConstraintName
			readonly law: LawId
	  }
	| { readonly kind: "brand"; readonly domain: DomainName; readonly law: LawId }

/**
 * A declared domain's names under an installation (Names `domain`): its DomainNames, and `qualified`, the name a
 * statement spells it by in the schema that installation's own CREATE DOMAIN places it in (createdDomain). Only an
 * installation's names hold it, so no spelling of a domain is made from a schema the caller chose.
 */
type InstalledDomainNames = DomainNames & { readonly qualified: string }

/**
 * The text refinement domain that types a column, `qualified` as a statement spells it in the schema the installation
 * creates it in (createdDomain), and the CHECK constraint that holds the column's values to it.
 */
export interface ColumnTextDomain {
	readonly domain: DomainName
	readonly qualified: string
	readonly constraint: ConstraintName
}

/**
 * The domain `name` as a statement spells it, qualified by the schema the installation's own CREATE DOMAIN places it
 * in, read off its statements rather than restated by a rule of where domains stand, so a test's cast to a domain
 * names it wherever the installer puts it; a domain the installation does not create is the test's error.
 */
const createdDomain = (installation: Installation, name: DomainName): string => {
	const [created, ...more] = Arr.flatMap(installation.statements, (s) =>
		s.kind === "createDomain" && s.name.name === name ? [s.name] : []
	)
	if (created === undefined || more.length > 0) {
		throw new Error(
			`the test names the domain ${name}, which the installation creates ${more.length + (created === undefined ? 0 : 1)} times, not once`
		)
	}
	return `${quoteIdent(created.schema)}.${quoteIdent(created.name)}`
}

type RangeCheck =
	| { readonly kind: "shape" }
	| { readonly kind: "width" }
	| { readonly kind: "endpoint"; readonly domain: string }

export interface Names extends LawNames {
	/** A declared domain's names, `qualified` where this installation creates it (InstalledDomainNames). */
	readonly domain: (domain: string) => InstalledDomainNames
	readonly installation: Installation
	/** A law of the installation as an outcome names it (types/changeset Law). */
	readonly described: (law: LawId) => Law
	/** The LawId of a law an outcome names: its own, which the installation describes as that law (reportedLawId). */
	readonly reported: (refused: IdentifiedLaw) => LawId
	/** The PostgreSQL schema the installation lives in. */
	readonly schema: string
	/** A stored, closed or derived relation's table or view, schema-qualified and quoted. */
	readonly table: (relation: AnyRelation | AnyDerived) => string
	/**
	 * Every stored relation's table, as `table` names it, each stored derived relation's, and each head's table
	 * (physical/ddl/stamps.ts), whose rows its relation's stamps wrote: the tables a reset empties together
	 * (substrate/replace.ts installationGroup), where a stored derived relation's rows left behind would be read as its
	 * definition's over the rows the next case writes.
	 */
	readonly storedTables: ReadonlyArray<string>
	/**
	 * The stamp of the clock `field` of `relation` at the key `key`, the SQL terms of its scope's key fields in order,
	 * read at the instant `instant`, a SQL term of microseconds since the Unix epoch: the call of its scope's stamp
	 * function (physical/ddl/stamps.ts) after the clock is moved to `instant` for the transaction (physical/ddl/clock.ts),
	 * a FROM item of one row whose `__instant` column is the stamp (write/insert/stamp.ts stampOutput), which a direct writer reads in the transaction that
	 * then inserts rows at that instant, the one the clock's guard admits (physical/ddl/clocked.ts). The instant is
	 * `instant` where the key's head is below it and the session's login may move the clock, the owner's: a seed of
	 * history stamps each of a key's instants in its own transaction, in order; any other session's stamp reads the
	 * transaction's instant.
	 */
	readonly stampCall: (
		relation: AnyRelation,
		field: string,
		key: NonEmptyReadonlyArray<string>,
		instant: string
	) => string
	/** A field's column, quoted; a derived relation's view column by its head name. */
	readonly column: <R extends AnyRelation | AnyDerived>(
		relation: R,
		field: keyof RelationFieldsOf<R> & string
	) => string
	/**
	 * The code a closed id's column stores for a live handle of `roster`, under the installation's codes: the smallint a
	 * direct writer binds and a direct read returns, never the handle's text.
	 */
	readonly code: <R extends AnyRoster>(roster: R, handle: R["handles"][number]) => number
	/** The bare identifiers, for comparison with catalog facts and DETAIL keys. */
	readonly tableIdent: (relation: NamedRelation) => RelationIdent
	readonly columnIdent: (relation: NamedRelation, field: string) => ColumnIdent
	/**
	 * The text refinement domain that types a column: a stored field, a closed relation's payload, or a derived view
	 * column (R12's "undeclared" view column included).
	 */
	readonly textDomain: (relation: NamedRelation, field: string) => ColumnTextDomain
	/**
	 * A stored field's pattern law, by the naming door's rule (identity.patternLaw) over the text domain that types its
	 * column, never read back from the installation's constraint records, which a test holds to it.
	 */
	readonly patternLaw: (relation: NamedRelation, field: string) => LawId
	/** A range column's installed CHECK. */
	readonly rangeCheck: (relation: NamedRelation, field: string, check: RangeCheck) => ConstraintName
	/** A vector column's cosine-domain CHECK. */
	readonly normCheck: (relation: NamedRelation, field: string) => ConstraintName
	/** A text column's NFC CHECK. */
	readonly nfcCheck: (relation: NamedRelation, field: string) => ConstraintName
	/** A closed id column's subset CHECK, of the codes of the handles its subset holds. */
	readonly subsetCheck: (relation: NamedRelation, field: string) => ConstraintName
	/** The access index the index engine created over `keys` (field names, in key order). */
	readonly accessIndex: (relation: NamedRelation, keys: ReadonlyArray<string>) => IndexName
	/** A derived relation's inherited key's unique index. */
	readonly viewKeyIndex: (view: NamedRelation, fields: ReadonlyArray<string>) => ConstraintName
}

/** The one item of `items`, or the defect of the test, described by how many there are. */
const single = <A>(items: ReadonlyArray<A>, describe: (count: number) => string): A => {
	const [item, ...more] = items
	if (item === undefined || more.length > 0) {
		throw new Error(describe(items.length))
	}
	return item
}

const refused = (error: CompileError): Error =>
	new Error(`the test names a schema src refuses: ${error.message}`)

/** What a constraint lives on, as PostgreSQL reports it: a table constraint's table, or a domain constraint's domain. */
export const constraintOwner = (c: ConstraintLaw): ConstraintOwner =>
	c.kind !== "domainConstraint"
		? { kind: "table", name: c.owner }
		: { kind: "domain", name: c.owner }

/** A native object that installs a named constraint of one relation over a field set. */
interface NamedConstraint {
	readonly ident: ConstraintName
	readonly relation: string
	readonly kind: ConstraintKind
	readonly fields: ReadonlyArray<string>
	readonly object: NativeKind
}

/** A native object that installs a foreign key. */
type ForeignKeyObject = NativeOf<"ForeignKey" | "PeriodForeignKey">

/** A native column as a constraint's column list names it: a field by its name, a law column by its identifier. */
const indexedName = (c: NativeColumn): string => (c.kind === "field" ? c.field.name : c.column)

/**
 * A foreign key as its constraint states it: the relation it lives on and its columns, the target and its columns, each
 * column named as its index names it (indexedName), a PERIOD one's ranges last; and whether
 * PostgreSQL checks it at COMMIT, as a PERIOD one's always is.
 */
interface ForeignKeyColumns {
	readonly relation: string
	readonly columns: ReadonlyArray<string>
	readonly target: string
	readonly targetColumns: ReadonlyArray<string>
	readonly period: boolean
	readonly deferrable: boolean
}

export const foreignKeyColumns = (o: ForeignKeyObject): ForeignKeyColumns => {
	switch (o.kind) {
		case "ForeignKey":
			return {
				relation: o.relation.name,
				columns: Arr.map(o.pairs, (p) => indexedName(p.source)),
				target: o.target.name,
				targetColumns: Arr.map(o.pairs, (p) => indexedName(p.target)),
				period: false,
				deferrable: o.deferrable
			}
		case "PeriodForeignKey":
			return {
				relation: o.relation.name,
				columns: [...Arr.map(o.pairs, (p) => indexedName(p.source)), indexedName(o.range.source)],
				target: o.target.name,
				targetColumns: [
					...Arr.map(o.pairs, (p) => indexedName(p.target)),
					indexedName(o.range.target)
				],
				period: true,
				deferrable: true
			}
	}
}

/**
 * The named constraint a native object installs, if it installs one a ConstraintKind names. A range key's columns
 * already hold its range; a PERIOD foreign key names its ranges beside the columns; a native column is named as its index
 * names it, a field by its name and a law column by its identifier (indexedName).
 */
const constraintsOf = (
	object: TableNative,
	ident: ConstraintName
): ReadonlyArray<NamedConstraint> => {
	const named = (
		kind: ConstraintKind,
		relation: string,
		fields: ReadonlyArray<string>
	): ReadonlyArray<NamedConstraint> => [{ ident, relation, kind, fields, object: object.kind }]
	switch (object.kind) {
		case "PrimaryKey":
			return named(
				"pk",
				object.relation.name,
				Arr.map(object.columns, (f) => f.name)
			)
		case "WithoutOverlaps":
			return named(
				object.key.kind === "primary" ? "pk" : "key",
				object.relation.name,
				Arr.map(appendNonEmpty(object.key.scalars, object.key.range), indexedName)
			)
		case "Unique":
			return named("key", object.relation.name, Arr.map(object.columns, indexedName))
		case "ForeignKey":
		case "PeriodForeignKey": {
			const fk = foreignKeyColumns(object)
			return named("fk", fk.relation, fk.columns)
		}
		case "ClosedCheck":
			return named(
				"check",
				object.relation.name,
				Arr.map([...object.keyPairs, ...object.payloadPairs], (pair) => indexedName(pair.source))
			)
		case "TableCheck":
		case "LawColumn":
		case "ReverseIndex":
			return []
	}
}

/**
 * Every named constraint of a law model's natives over a relation's fields: those installed under a constraint name (a
 * law column names a column, a domain's CHECK no field set, and an unnamed native nothing).
 */
const namedConstraints = (model: LawModel): ReadonlyArray<NamedConstraint> =>
	Arr.flatMap(model.natives, (native) =>
		native.namespace === "constraint"
			? constraintsOf(native.object, identifierOf(native.named))
			: []
	)

const describeConstraint = (c: NamedConstraint): string =>
	`${c.object}(${Arr.join(c.fields, ", ")})`

/** The one named constraint of `relation` of `kind` whose fields are `fields` as a set, or the defect of the test. */
const theConstraint = (
	model: LawModel,
	relation: string,
	kind: ConstraintKind,
	fields: ReadonlyArray<string>
): NamedConstraint => {
	const ofRelation = Arr.filter(namedConstraints(model), (c) => c.relation === relation)
	const wanted = new Set(fields)
	const matches = Arr.filter(ofRelation, (c) => {
		const named = new Set(c.fields)
		return (
			c.kind === kind && named.size === wanted.size && Arr.every([...wanted], (f) => named.has(f))
		)
	})
	return single(
		matches,
		(count) =>
			`the test names the ${kind} (${Arr.join(fields, ", ")}) of ${relation}, which ${count} of its natives install: ${Arr.join(Arr.map(ofRelation, describeConstraint), "; ")}`
	)
}

/** A statement's canonical identity text, source locations excluded (ir/desc.ts descText). */
export const identityText = (desc: unknown): string => {
	const text = descText(desc)
	if (!text.ok) {
		throw new Error(`the test names a statement src cannot encode: ${text.error.message}`)
	}
	return text.value
}

/**
 * The laws of a law model holding a statement: the theory's laws whose statements hold an owned statement of the same
 * canonical identity (source locations excluded) as the statement's owned form.
 */
type Holding = (desc: unknown) => {
	readonly target: string
	readonly laws: ReadonlyArray<TheoryLaw>
}

/** A schema's levels with no statement, each relation kept at its level. */
/**
 * `level` and every level below it holding its context statements alone (`isContextStatement`): a mutable statement is
 * owned only over a relation under a unit (schema/own.ts ownUnits), a law over a transition only over a relation its
 * mutable opens, and a step law only over one its empty(name, exited(R)) keeps (own.ts #checkTransitions), which every
 * other statement owns beside as it owns nothing else.
 */
const unitsAlone = (level: SrcSchemaDesc): SrcSchemaDesc => ({
	...level,
	statements: Arr.filter(level.statements, isContextStatement),
	bases: level.bases[0] === undefined ? [] : [unitsAlone(level.bases[0])]
})

/**
 * Whether a statement description is one another statement is owned beside: a unit's, a mutable's, or an empty over an
 * exited(R), which keeps R; ownership owns each as it was stated.
 */
const isContextStatement = (desc: unknown): boolean => {
	if (!isPlainRecord(desc)) {
		return false
	}
	const law = desc["law"]
	const source = isPlainRecord(law) ? law["source"] : undefined
	return (
		desc["kind"] === "unit" ||
		desc["kind"] === "mutable" ||
		(desc["kind"] === "transition" &&
			isPlainRecord(law) &&
			law["kind"] === "empty" &&
			isPlainRecord(source) &&
			source["kind"] === "exited")
	)
}

/**
 * `desc` owned at the lowest level of `bare`, a description holding its units alone, that admits it beside them, every
 * level above it held as `bare` holds it: a level states a law only over its own relations and through the ones below
 * it as its level allows (schema/own.ts LevelRefused), so a statement of a lower level is owned at that level; and a
 * unit is stated at or below every relation under it, so a unit of a lower level may hold only relations of the levels
 * above, which ownership refuses at its level alone (a level whose relations a tree family keys, below tables keyed by
 * id). The top level's refusal when none admits it.
 */
const ownedAtItsLevel = (
	bare: SrcSchemaDesc,
	desc: unknown
): Result.Result<Owned, CompileError> => {
	/** `level` with `desc` stated `depth` levels below it, the value the schema boundary parses. */
	const statedAt = (level: SrcSchemaDesc, depth: number): unknown =>
		depth === 0
			? { ...level, statements: [desc, ...level.statements] }
			: { ...level, bases: [statedAt(defined(level.bases[0], "a level below"), depth - 1)] }
	const depthOf = (level: SrcSchemaDesc): number =>
		level.bases[0] === undefined ? 0 : 1 + depthOf(level.bases[0])
	const ownedAt = (depth: number): Result.Result<Owned, CompileError> =>
		Result.flatMap(parseSchemaInput(statedAt(bare, depth)), ownInput)
	const lowest = (depth: number): Result.Result<Owned, CompileError> => {
		const owned = ownedAt(depth)
		return owned.ok || depth === 0 ? owned : lowest(depth - 1)
	}
	return lowest(depthOf(bare))
}

/**
 * The identity text of the owned statement `desc` is: own itself owns it over `base`'s levels beside their units, at the
 * lowest level holding the statement, or refuses it there, such as a statement over a relation `base` does not declare;
 * of what that level owns, the statement is the one its units are not, or the unit `desc` itself is. The statement is the
 * caller's value: the schema boundary parses it before ownership reads it.
 */
export const ownedStatementText = (
	base: SrcSchemaDesc,
	desc: unknown
): Result.Result<string, CompileError> =>
	Result.map(ownedAtItsLevel(unitsAlone(base), desc), (owned) => {
		const statements = isContextStatement(desc)
			? Arr.filter(owned.statements, (s) => identityText(s.statement) === identityText(desc))
			: Arr.filter(owned.statements, (s) => !isContextStatement(s.statement))
		const [statement, ...more] = statements
		if (statement === undefined || more.length > 0) {
			throw new Error(
				`ownership owns the statement ${identityText(desc)} as ${statements.length} statements`
			)
		}
		return identityText(statement.statement)
	})

/**
 * Ownership canonicalizes each statement it owns (a check's conjunctions and disjunctions in operand order, an access
 * statement's scopes as sets), so a statement is matched in its owned form (ownedStatementText) over the model's own
 * levels. The owned statements' identity texts are computed once.
 */
const holdingOf = (model: LawModel): Holding => {
	const texts = Arr.map(model.owned.statements, (s) => identityText(s.statement))
	const ownedText = (desc: unknown): string => {
		const text = ownedStatementText(model.owned.desc, desc)
		if (!text.ok) {
			throw refused(text.error)
		}
		return text.value
	}
	return (desc) => {
		const target = ownedText(desc)
		const indices = Arr.flatMap(texts, (text, i) => (text === target ? [i] : []))
		return {
			target,
			laws: Arr.filter(model.theory.laws, (law) =>
				Arr.some(law.statements, (i) => indices.includes(i))
			)
		}
	}
}

const theLaw = (target: string, laws: ReadonlyArray<TheoryLaw>, what: string): LawId =>
	single(
		laws,
		(count) =>
			`the test names the ${what} of ${target}, which ${count} laws hold: ${Arr.join(
				Arr.map(laws, (l) => l.id),
				", "
			)}`
	).id

/** The one statement a law-naming value is; a mirrors value expands to two and names none. */
const descOf = (statement: Statement): StatementDesc => {
	const desc = statementDescOf(statement)
	if (desc === undefined) {
		throw new Error(
			"the test names a law by a value that is not one statement (a mirrors value expands to two): name one of its containments"
		)
	}
	return desc
}

/**
 * The law names of a law model, a constraint's law read from `constraintToLaw`: the model's own, or an installation's
 * (which adds its text domains' and range columns' CHECKs).
 */
const lawNamesOver = (
	model: LawModel,
	constraintToLaw: ConstraintLaws,
	domainNamed: (domain: DeclaredName) => Identity<"domain">
): LawNames => {
	const holding = holdingOf(model)
	/** What installs a table constraint the law model maps: the one native of its owner that names it. */
	const nativeKind = (c: TableConstraintLaw): NativeKind =>
		single(
			Arr.flatMap(model.natives, (n): ReadonlyArray<NativeKind> =>
				n.namespace === "constraint" && n.owner === c.owner && identifierOf(n.named) === c.name
					? [n.object.kind]
					: []
			),
			(count) => `the law model maps ${c.name} of ${c.owner}, which ${count} of its natives install`
		)
	const reporting: ReadonlyArray<{
		readonly name: ConstraintName
		readonly law: LawId
		readonly kind: NativeKind
	}> = Arr.flatMap(model.constraints, (c) => {
		if (c.kind === "trigger") {
			return []
		}
		const kind = nativeKind(c)
		return Arr.map(c.laws, (l) => ({ name: c.name, law: l.law, kind }))
	})
	const lawOfDesc = (desc: unknown): LawId => {
		const { target, laws } = holding(desc)
		return theLaw(target, laws, "law")
	}
	return {
		model,
		lawOf: (statement) => lawOfDesc(descOf(statement)),
		lawOfDesc,
		mirrorsOf: (statement) => {
			const expansion = expansionDescOf(statement)
			if (expansion === undefined) {
				throw new Error("the test names the laws of a value that is not mirrors(...)")
			}
			const [forward, reverse] = expansion.statements
			return { forward: lawOfDesc(forward), reverse: lawOfDesc(reverse) }
		},
		primaryKeyLaw: (relation) => {
			const pks = Arr.flatMap(model.natives, (n) => {
				if (n.namespace !== "constraint") {
					return []
				}
				const o = n.object
				if (o.kind === "PrimaryKey" || (o.kind === "WithoutOverlaps" && o.key.kind === "primary")) {
					return o.relation.name === relation.name ? [n] : []
				}
				return []
			})
			const pk = single(
				pks,
				(count) =>
					`the test names the primary key of ${relation.name}, which ${count} natives install`
			)
			const laws =
				lawsOfConstraint(
					constraintLawMap(model.constraints),
					{ kind: "table", name: pk.owner },
					identifierOf(pk.named)
				) ?? []
			const raised = Arr.findFirst(pk.object.lawIds, (l) => Arr.contains(laws, l))
			if (Option.isNone(raised)) {
				throw new Error(
					`the primary key ${identifierOf(pk.named)} of ${relation.name} reports no law it holds`
				)
			}
			return raised.value
		},
		fieldConstraint: (relation, kind, fields) =>
			theConstraint(model, relation.name, kind, fields).ident,
		constraintsOf: (law, kind) =>
			Arr.flatMap(reporting, (r) => (r.law === law && r.kind === kind ? [r.name] : [])),
		constraintOf: (law, kind) => {
			const ofLaw = Arr.filter(reporting, (r) => r.law === law)
			return single(
				Arr.filter(ofLaw, (r) => r.kind === kind),
				(count) =>
					`the test names the ${kind} constraint of ${law}, which ${count} of its reporting names are: ${Arr.join(
						Arr.map(ofLaw, (r) => `${r.kind} ${r.name}`),
						", "
					)}`
			).name
		},
		lawsOfConstraint: (owner, constraint) => {
			const laws = lawsOfConstraint(constraintToLaw, owner, constraint)
			if (laws === undefined) {
				throw new Error(
					`the test names the constraint ${constraint} of ${owner.kind} ${owner.name}, which reports no law`
				)
			}
			return laws
		},

		domain: (name) => {
			const owned = model.owned.domains[name]
			if (owned === undefined) {
				throw new Error(
					`the test names the domain ${name}, which ${model.owned.name} does not declare: ${Arr.join(Rec.keys(model.owned.domains), ", ")}`
				)
			}
			const native = model.domains.get(owned.name)
			if (native === undefined) {
				throw new Error(`the test names the domain ${name}, which no native installs`)
			}
			/** The domain its definition's digest names (physical/ddl/names.ts domainNamed), shared by domains of one
			 * definition, and its CHECK. */
			const named = domainNamed(owned.name)
			const domain: DomainName = identifierOf(named)
			switch (native.check.kind) {
				case "pattern":
				case "predicate":
				case "both":
					return {
						kind: "checked",
						domain,
						constraint: identifierOf(identity.domainCheck(named)),
						law: native.law
					}
				case "unchecked":
					return { kind: "brand", domain, law: native.law }
			}
		}
	}
}

/**
 * The law names of a subject: own and compileLaws. A declared domain is named by its definition, which only an
 * installation holds, so it is read off the subject's installation under its declared name (installationOf), compiled
 * only when a test names one.
 */
export const lawNamesOf = (subject: NamingSubject): LawNames => {
	const owned = ownedInput(subject)
	if (!owned.ok) {
		throw refused(owned.error)
	}
	const model = compileLaws(owned.value, { kind: "planned" })
	if (!model.ok) {
		throw refused(model.error)
	}
	let installed: Installation | undefined
	return lawNamesOver(model.value, constraintLawMap(model.value.constraints), (domain) => {
		installed ??= installationOf(subject, atTestKey)
		return installed.names.domainNamed(domain)
	})
}

/** The LawId of a law statement of a schema, as the installer derives it. */
export const statementLawId = (schema: AnySchema, law: Statement): LawId =>
	lawNamesOf(schema).lawOf(law)

/**
 * A subject's whole installation compiled without a database, under the schema `at` names: own and fixtureInstallation
 * over the complete install options (physical/complete.ts), as `grizzle generate` drafts it (cli/generate.ts), its codes
 * a fresh installation's and no login (installationWith takes a history's codes and the logins it installs). A door
 * that named a partial installation would name objects production installs beside it as absent, so an installation
 * that leaves a derived relation deferred is refused.
 */
export const installationOf = (subject: NamingSubject, at: InstalledAt): Installation =>
	installationWith(subject, at, firstCodebook(rostersOf(lawNamesOf(subject).model.owned)), [])

/**
 * A subject's whole installation compiled under `codes` with `logins`, as installationOf compiles it: the installation
 * a history whose rosters hold holes reaches, which a fresh installation's codes would number otherwise, holding what
 * its logins' roles install beside the base (each role's views, and the text and declared domains of the context
 * fields they read).
 */
export const installationWith = (
	subject: NamingSubject,
	at: InstalledAt,
	codes: Codebook,
	logins: ReadonlyArray<OwnedLogin>
): Installation => {
	const owned = lawNamesOf(subject).model.owned
	const installation = fixtureInstallation(
		owned,
		completeInstallOptions(owned, keyAt(at), logins, [], codes, "pinned")
	)
	if (!installation.ok) {
		throw refused(installation.error)
	}
	return installation.value
}

/** The range CHECK a RangeCheck names, as the naming door takes it. */
const suffixOf = (check: RangeCheck): Parameters<typeof identity.rangeCheck>[2] => {
	switch (check.kind) {
		case "shape":
			return { kind: "shape" }
		case "width":
			return { kind: "width" }
		case "endpoint":
			return { kind: "endpoint", domain: check.domain }
	}
}

/**
 * What the install script creates on a table: each constraint of its CREATE TABLE, each constraint an ALTER TABLE
 * adds, and each index created on it.
 */
const createdOn = (
	statements: ReadonlyArray<SqlStatement>,
	table: RelationIdent
): ReadonlyArray<string> =>
	Arr.flatMap(statements, (s): ReadonlyArray<string> => {
		if (s.kind === "createTable" && s.table.name === table) {
			return Arr.map(tableConstraints(s), (c) => c.name)
		}
		if (s.kind === "alterTable" && s.table.name === table) {
			return Arr.flatMap(s.actions, (a) => (a.kind === "addConstraint" ? [a.constraint.name] : []))
		}
		if (s.kind === "createIndex" && s.table.name === table) {
			return [s.name]
		}
		return []
	})

const sameList = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean =>
	Option.isNone(ordered(exact).diff(a, b))

/**
 * The LawId of a law an outcome names (types/changeset RefusedLaw), read by its own identity: the installation describes
 * exactly one law under it (physical/install Installation.described), and that law, with its entry, is the one the
 * outcome describes, canonically equal source locations aside (core/canonical.ts sameContent); anything else is a defect.
 */
export const reportedLawId = (
	described: ReadonlyMap<LawId, RecordedLaw>,
	refused: IdentifiedLaw
): LawId => {
	const [id, recorded] = single(
		Arr.filter([...described], ([id]) => id === refused.id),
		(count) =>
			`${count} of the installation's laws have the identity ${refused.id} of the reported ${refused.law.kind} law`
	)
	const law = namedLaw(recorded)
	if (!sameContent(law, refused.law)) {
		throw new Error(
			`the installation describes ${id} as ${Formatter.format(law)}, where the outcome describes it as ${Formatter.format(refused.law)}`
		)
	}
	return id
}

/** The one of the installation's text domains that types a column, by its installed table and column. */
const assignedDomain = (
	installation: Installation,
	table: RelationIdent,
	column: ColumnIdent,
	what: string
): TextDomain =>
	single(
		Arr.filter(installation.textDomains, (d) =>
			Arr.some(d.uses, (u) => u.table === table && u.column === column)
		),
		(count) =>
			`the test names the text domain of ${what}, which ${count} of the installation's domains type`
	)

/** The names of an installation under `schema`. */
const namesOver = (installation: Installation, schema: string): Names => {
	const laws = lawNamesOver(
		installation.laws,
		installation.constraintToLaw,
		installation.names.domainNamed
	)
	const names = installation.names
	const tableIdent = (relation: NamedRelation): RelationIdent => names.relation(relation.name).name
	const columnIdent = (relation: NamedRelation, field: string): ColumnIdent =>
		names.column(relation.name, field)
	/** A name the naming rule computes, once the install script is seen to create it on the relation's table. */
	const created = <N extends string>(relation: NamedRelation, name: N, what: string): N => {
		const made = createdOn(installation.statements, tableIdent(relation))
		if (!made.includes(name)) {
			throw new Error(
				`the test names the ${what} ${name} of ${relation.name}, which the installation does not create; it creates ${Arr.join(made, ", ")}`
			)
		}
		return name
	}
	/** A relation's table, refused for a derived relation the installation keeps live, which has none: a name for it
	 * would be a 42P01 at the statement that read it, far from the test that named it. */
	const table = (relation: NamedRelation): string => {
		if (
			installation.owned.relations[relation.name]?.kind === "derived" &&
			installation.checked.holding(relation.name)?.kind !== "stored"
		) {
			throw new Error(
				`the test names the table of ${relation.name}, which the installation keeps live, no table (analysis/derived/storage.ts): a relation no served program reaches is live, so install the fixture with a login whose program reads it to keep it stored`
			)
		}
		const q = names.relation(relation.name)
		return `${quoteIdent(q.schema)}.${quoteIdent(q.name)}`
	}
	const stamp = (
		relation: AnyRelation,
		field: string,
		key: NonEmptyReadonlyArray<string>,
		instant: string
	): string => {
		const role = Option.getOrUndefined(
			Arr.findFirst(
				[...installation.laws.theory.instants.roles],
				([name]) => name === relation.name
			)
		)?.[1].get(field)
		if (role?.kind !== "clock") {
			throw new Error(`the test stamps ${relation.name}.${field}, which is no clock`)
		}
		const head = role.stamp.clock.head
		const fn = names.stamp(headNameOf(head))
		const arrays = Arr.map(head.key, (f, i) => {
			const type = printType(fieldColumnType(names, f.type).type)
			return `ARRAY[${defined(key[i], `the stamped key's value of ${f.name}`)}]::${type}[]`
		})
		/** The instant set for the transaction first (physical/ddl/clock.ts movedClockSetting), in PostgreSQL's
		 * microseconds, which a session whose login may move the clock, the owner's, stamps at; the stamp's first array
		 * reads the setting's value, so the stamp is called after it is set. */
		const set = `pg_catalog.set_config('${movedClockSetting}', ((${instant})::bigint - ${postgresEpochMicros})::text, true)`
		const [first, ...rest] = arrays
		const after = `(CASE WHEN "c"."c" IS NOT NULL THEN ${defined(first, "a stamped key's first array")} END)`
		return `(SELECT "s".* FROM (SELECT ${set} AS "c") AS "c", LATERAL ${quoteIdent(fn.schema)}.${quoteIdent(fn.name)}(${Arr.join([after, ...rest], ", ")}) AS "s")`
	}
	return {
		...laws,
		domain: (domain) => {
			const named = laws.domain(domain)
			return { ...named, qualified: createdDomain(installation, named.domain) }
		},
		installation,
		stampCall: stamp,
		described: (law) => {
			const found = installation.described.get(law)
			if (found === undefined) {
				throw new Error(`the test names the law ${law}, which the installation does not describe`)
			}
			return namedLaw(found)
		},
		reported: (law) => reportedLawId(installation.described, law),
		schema,
		table,
		storedTables: [
			...Arr.flatMap(Rec.values(installation.owned.relations), (r) =>
				r.kind === "relation" || installation.checked.holding(r.name)?.kind === "stored"
					? [table(r)]
					: []
			),
			...Arr.map(headsOf(installation.laws.theory.instants), (h) => {
				const q = names.head(headNameOf(h))
				return `${quoteIdent(q.schema)}.${quoteIdent(q.name)}`
			})
		],
		column: (relation, field) => quoteIdent(names.column(relation.name, field)),
		code: (roster, handle) => {
			const codec = names.codes.rosters.get(parsedName(roster.name))
			if (codec === undefined) {
				throw new Error(
					`the test names the roster ${roster.name}, which the installation holds no codes of`
				)
			}
			return codeOf(codec, handle)
		},
		tableIdent,
		columnIdent,
		textDomain: (relation, field) => {
			const assigned = assignedDomain(
				installation,
				tableIdent(relation),
				columnIdent(relation, field),
				`${relation.name}.${field}`
			)
			return {
				domain: assigned.name,
				qualified: createdDomain(installation, assigned.name),
				constraint: assigned.constraint
			}
		},
		patternLaw: (relation, field) =>
			identifierOf(
				identity.patternLaw(
					assignedDomain(
						installation,
						tableIdent(relation),
						columnIdent(relation, field),
						`${relation.name}.${field}`
					).named,
					relation.name,
					field
				)
			),
		rangeCheck: (relation, field, check) =>
			created(
				relation,
				identifierOf(identity.rangeCheck(relation.name, field, suffixOf(check))),
				`${check.kind} CHECK of the range ${field}`
			),
		normCheck: (relation, field) =>
			created(
				relation,
				identifierOf(identity.normCheck(relation.name, field)),
				`norm CHECK of the vector ${field}`
			),
		nfcCheck: (relation, field) =>
			created(
				relation,
				identifierOf(identity.nfcCheck(relation.name, field)),
				`NFC CHECK of the text ${field}`
			),
		subsetCheck: (relation, field) =>
			created(
				relation,
				identifierOf(identity.subsetCheck(relation.name, field)),
				`subset CHECK of the closed id ${field}`
			),
		accessIndex: (relation, keys) => {
			const engine = Arr.flatMap(installation.indexes, (i): ReadonlyArray<IndexName> =>
				i.index.kind === "created" &&
				i.relation === relation.name &&
				sameList(
					Arr.map(i.keys, (k) => keyTermText(k.column)),
					keys
				)
					? [i.index.name]
					: []
			)
			return single(
				engine,
				(count) =>
					`the test names the access index (${Arr.join(keys, ", ")}) of ${relation.name}, which the index engine created ${count} times`
			)
		},
		viewKeyIndex: (view, fields) => {
			const owned = installation.owned.relations[view.name]
			if (owned === undefined) {
				throw new Error(`the test names the view ${view.name}, which the schema does not own`)
			}
			return created(
				view,
				identifierOf(
					identity.derivedKey(
						view.name,
						installation.checked.canonicalOf(view.name).subject.table,
						fields
					)
				),
				`unique index of the key (${Arr.join(fields, ", ")})`
			)
		}
	}
}

/** The names of a compiled installation under its declared schema, its root level's. */
export const installationNamesOf = (installation: Installation): Names =>
	namesOver(installation, identifierOf(installation.names.levels[0]))

/**
 * An installed installation's names, under its installed schema: a migrated database holds the names a fresh
 * installation gives, since no name has a history.
 */
export const namesOf = (installed: Installed): Names =>
	namesOver(installed.installation, installed.schema)

/**
 * A role's names, as a direct SQL reader that has taken on the role reads them: each role relation's view in the role's
 * schema, schema-qualified and quoted, and each view column, quoted (physical/ddl/names.ts roleReadNames). The role is
 * the value over the schema rebuilt under the installed name, so its schema is the installation's.
 */
interface RoleNames {
	readonly view: (relation: string) => string
	readonly column: (relation: string, field: string) => string
	/**
	 * A writable entry's filter function and its key probe for one key of T (key fields in key order), each
	 * schema-qualified and quoted, without an argument list.
	 */
	readonly filterFunction: (entry: string) => string
	readonly keyProbe: (entry: string, key: ReadonlyArray<string>) => string
}

/** A schema-qualified name, each part quoted. */
const qualified = (f: { readonly schema: string; readonly name: string }): string =>
	`${quoteIdent(f.schema)}.${quoteIdent(f.name)}`

export const roleNamesOf = (installed: Installed, role: AnyRole): RoleNames => {
	const desc = roleDescOf(role)
	if (desc === undefined) {
		throw new Error(`the test names a role ${role.name} no role(...) built`)
	}
	const ownedRole = ownRole(desc)
	if (!ownedRole.ok) {
		throw refused(ownedRole.error)
	}
	const owned = ownedRole.value
	const named = namedRole(owned, installed.installation.names.levelSchemas)
	if (!named.ok) {
		throw refused(named.error)
	}
	const world = worldNames(named.value, installed.installation.names)
	const read = roleReadNames(installed.installation.names, world, owned)
	return {
		view: (relation) => qualified(directView(named.value, installed.installation.names)(relation)),
		column: (relation, field) => quoteIdent(read.column(relation, field)),
		filterFunction: (entry) => qualified(world.filterFunction(entry, [])),
		keyProbe: (entry, key) => qualified(world.keyProbe(entry, key, []))
	}
}

/**
 * The PostgreSQL roles of an installation's one login and its one role, as the installation created them: what a direct
 * SQL writer logs in as and takes on. An installation of other than one login of one role is a defect of the test.
 */
export const soleWorldOf = (
	installation: Installation
): { readonly login: string; readonly role: string } => {
	const [login, ...moreLogins] = installation.worlds
	const [role, ...moreRoles] = login?.roles ?? []
	if (login === undefined || role === undefined || moreLogins.length + moreRoles.length > 0) {
		throw new Error(
			"the test reads the one world of an installation that has other than one login of one role"
		)
	}
	return { login: login.role, role: role.role }
}

/** The names a statement of a bookkeeping table's object declares: a CREATE TABLE's table and each constraint of it, and
 * each constraint an ALTER TABLE adds, a foreign key. */
const declaredNames = (s: SqlStatement): ReadonlyArray<string> => {
	if (s.kind === "createTable") {
		return [s.table.name, ...Arr.map(tableConstraints(s), (c) => c.name)]
	}
	if (s.kind === "alterTable") {
		return Arr.flatMap(s.actions, (a) => (a.kind === "addConstraint" ? [a.constraint.name] : []))
	}
	return []
}

/**
 * Whether a catalog object of a schema is one of grizzle's bookkeeping objects beside its relations, which no schema
 * declares and only a migration makes: one of its bookkeeping tables (deploy/ledger/ledger.ts bookkeepingTables), the
 * table itself or a constraint its object's DDL declares (declaredNames), a key's index sharing the key's name; or the
 * ledger's file name domain, which types the tables' names (fileNameDomainDdl). The objects are src's, so one whose DDL
 * changes is still recognized, and one the roster gains is recognized with it.
 */
export const isBookkeepingObject = (schema: string, name: string): boolean =>
	name === fileNameDomainDdl(schema).name.name ||
	Arr.some(bookkeepingTables, (b) =>
		Arr.some(b.object(schema).ddl, (s) => declaredNames(s).includes(name))
	)

/**
 * The physical names of one declared schema without an installation (productionNames, with the vector extension in
 * localVectorSchema, under `codes`), with each pattern's structural text domain in that schema: a lowering without an
 * installation casts a delivered refined value it cannot prove to its domain, which the naming door names by the digest
 * of its definition (physical/ddl/domains.ts textDomainIdentity).
 */
export const standInNames = (declaredSchema: string, codes: Codebook): PhysicalNames => {
	const schema = installationTypes(testSchema(declaredSchema))
	return {
		...productionNames(declaredSchema, atTestKey, localVectorSchema, codes),
		textDomain: (regex) => ({ schema, name: identifierOf(textDomainIdentity(regex)) })
	}
}

interface NameMint {
	readonly lawId: (text: string) => LawId
	readonly constraint: (text: string) => ConstraintName
	readonly relation: (text: string) => RelationIdent
	readonly column: (text: string) => ColumnIdent
	readonly index: (text: string) => IndexName
	readonly domain: (text: string) => DomainName
}

/** Names admitted as the snapshot reader admits a name (core/identity.ts admittedIdentifier), each `prefix` and the text. */
const mint = (prefix: string): NameMint => ({
	lawId: (text): LawId => admittedIdentifier(`${prefix}${text}`),
	constraint: (text): ConstraintName => admittedIdentifier(`${prefix}${text}`),
	relation: (text): RelationIdent => admittedIdentifier(`${prefix}${text}`),
	column: (text): ColumnIdent => admittedIdentifier(`${prefix}${text}`),
	index: (text): IndexName => admittedIdentifier(`${prefix}${text}`),
	domain: (text): DomainName => admittedIdentifier(`${prefix}${text}`)
})

/**
 * Names no production rule produces, for name-agnostic machinery (a classifier's lookup, a stand-in, an evidence
 * premise, a hand-built table in the substrate tests): `~` and the token. `~` is outside [a-z0-9_], so a wild name
 * never equals a production name, and quoting keeps it a valid identifier.
 */
export const wild: NameMint = mint("~")

export { parsedKey, testKey } from "#test/support/kernel/key.ts"
