/** What the properties of install.test.ts read: its spaces, models and helpers. */

import {
	array,
	boolean,
	codePoint,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import { matching } from "@bjornpagen/testing/pattern"
import { regex } from "arkregex"
import { Array as Arr, Record, String as Str } from "effect"
import type { SchemaDesc as DecodedSchemaDesc, FieldDesc } from "#compiler/ir/desc.ts"
import type { PhysicalKind } from "#compiler/ir/products.ts"
import { type Installation, installOptions } from "#compiler/physical/install/compile.ts"
import { type OwnedLogin, ownLogin } from "#compiler/schema/own.ts"
import {
	type Grantee,
	type ManifestStatement,
	type ObjectName,
	type SqlStatement,
	stubBody
} from "#compiler/sql/ast.ts"
import { identityHooks, type NameSpace, transformStatement } from "#compiler/sql/transform.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import type { SchemaDesc } from "#test/support/fixtures/ir/desc.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { installationNamesOf } from "#test/support/kernel/naming.ts"
import {
	defaultSchemaLimits,
	fullDataSwarm,
	resolveSchema,
	schemaDesc,
	schemaSketchGen
} from "#test/support/oracle/gen/schema.ts"
import { oracleLogin } from "#test/support/oracle/install/real.ts"
import { owning } from "#test/support/policy.ts"

const generatedSketchGen = schemaSketchGen({
	...defaultSchemaLimits,
	extended: true,
	keys: "rangeKeys"
})

export const generatedGen: Gen<SchemaDesc> = (source) =>
	schemaDesc(
		source.draw(
			resolveSchema(source.draw(generatedSketchGen), { mode: "drawn", edge: false }, fullDataSwarm)
		)
	)

/** The oracle's login over an owned schema: one full role writing every relation (oracleLogin). */
export const loginOver = (desc: DecodedSchemaDesc): OwnedLogin =>
	succeeded(ownLogin(oracleLogin(desc)))

export const installed = (desc: SchemaDesc): Installation => {
	const owned = owning(desc)
	return succeeded(
		fixtureInstallation(owned, {
			...installOptions(owned, testKey, "pinned"),
			logins: [loginOver(owned.desc)]
		})
	)
}

/** The descriptor a field's values have: a domain's base, through every domain. */
const valueDesc = (desc: FieldDesc): FieldDesc =>
	desc.kind === "domain" ? valueDesc(desc.base) : desc

/** Whether a stored value of a descriptor holds a text whose language is proved in no NFC: a text's own, every text's
 * or an unproved language's, a closed relation's pattern text, or a variant arm field's, through every domain. */
const holdsUnprovedText = (desc: FieldDesc): boolean => {
	const value = valueDesc(desc)
	return value.kind === "pattern"
		? true
		: value.kind === "text"
			? value.language.kind === "every" || value.language.nfc === "unproved"
			: value.kind === "variant" &&
				Arr.some(value.arms, (arm) => Arr.some(arm.fields, (f) => holdsUnprovedText(f.desc)))
}

/** The CHECKs that enforce a column's own type declaration, as manifest idents named through the door: a range column's
 * shape and, with a fixed width, its width; a vector column's cosine domain; a column's NFC, where it holds a text of a
 * language proved in none (holdsUnprovedText). */
export const typeChecks = (i: Installation): ReadonlySet<string> => {
	const N = installationNamesOf(i)
	const checks = new Set<string>()
	for (const r of Record.values(i.owned.relations)) {
		if (r.desc.kind !== "relation") {
			continue
		}
		const ident = (check: string) => `constraint:${N.schema}.${N.tableIdent(r.desc)}.${check}`
		for (const [field, desc] of Record.toEntries(r.desc.fields)) {
			const value = valueDesc(desc.type)
			if (value.kind === "range") {
				checks.add(ident(N.rangeCheck(r.desc, field, { kind: "shape" })))
				if (value.width !== undefined) {
					checks.add(ident(N.rangeCheck(r.desc, field, { kind: "width" })))
				}
			}
			if (value.kind === "vector") {
				checks.add(ident(N.normCheck(r.desc, field)))
			}
			if (holdsUnprovedText(value)) {
				checks.add(ident(N.nfcCheck(r.desc, field)))
			}
		}
	}
	return checks
}

/** The reasons an object of a kind needs: any one, a law or a program (an object a law or a program asks for), or, for
 * a CHECK, a law, a program or its column's own type (typeChecks). Where an object stands is no kind's: it follows what
 * its statements read (readsAfterTheirCreation). */
type Justified = "any reason" | "a law or a program" | "a law, a program or its column's type"

/** What justifies each object kind, keyed by the union itself, so a new kind is a compile error until it is stated. */
export const justifiedBy: { readonly [K in PhysicalKind]: Justified } = {
	schema: "any reason",
	extension: "any reason",
	constant: "any reason",
	domain: "any reason",
	functionOwner: "any reason",
	rowType: "any reason",
	declaredFunction: "any reason",
	table: "any reason",
	secret: "any reason",
	replicaIdentity: "any reason",
	tableStorage: "any reason",
	lawColumn: "a law or a program",
	primaryKey: "a law or a program",
	unique: "a law or a program",
	check: "a law, a program or its column's type",
	foreignKey: "a law or a program",
	refusalFunction: "any reason",
	borrowFunction: "any reason",
	lockProtocol: "any reason",
	clockNow: "any reason",
	clockMoved: "any reason",
	head: "any reason",
	sessions: "any reason",
	headStamp: "any reason",
	snapshotGuard: "any reason",
	sessionFunction: "any reason",
	storedTable: "any reason",
	uniqueIndex: "a law or a program",
	index: "a law or a program",
	validation: "any reason",
	ruleJudge: "any reason",
	judgeMarker: "any reason",
	lawFunction: "a law or a program",
	lawTrigger: "a law or a program",
	immutableGuard: "any reason",
	immutableTrigger: "any reason",
	founding: "a law or a program",
	role: "any reason",
	decoder: "any reason",
	publication: "any reason",
	membership: "any reason",
	viewSchema: "any reason",
	view: "any reason",
	worldFunction: "any reason",
	policy: "any reason",
	rowSecurity: "any reason",
	privileges: "any reason",
	ledger: "any reason"
}

export type OrderFeature =
	| "a foreign key"
	| "a constant"
	| "a domain"
	| "a law index"
	| "a type CHECK"

/** An identifier of a schema or role the installation names and never creates: plain lowercase, at most 63 bytes,
 * outside pg_. */
export const admitted = (name: string): boolean =>
	regex("^[a-z_][a-z0-9_]*$").test(name) &&
	Buffer.byteLength(name) <= 63 &&
	!Str.startsWith("pg_")(name)

/** A schema name's words, and the spellings of them that are one declared name, whose conversion is the words joined by
 * single underscores: the rule compares declared names by their segments, and an underscore with no segment after it
 * adds none. */
const wordsGen: Gen<ReadonlyArray<string>> = (source) => [
	source.draw(matching(regex("^(?:p[a-fh-z][a-z]{0,4}|pg[a-z]{1,4}|[a-oq-z][a-z]{1,5})$"))),
	...source.draw(array(matching(regex("^[a-z]{2,6}$")), { min: 0, max: 2 }))
]

/** A character outside the plain set a declared name or an identifier holds: no letter, digit or underscore of ASCII. */
const outsideGen: Gen<string> = oneOf([
	codePoint(0x20, 0x2f),
	codePoint(0x3a, 0x40),
	codePoint(0x5b, 0x5e),
	constant("`"),
	codePoint(0x7b, 0x7e),
	codePoint(0xa0, 0x24f)
])

export type Spelling = "snake" | "camel" | "Pascal" | "a trailing underscore"

export const spell = (words: ReadonlyArray<string>, spelling: Spelling): string => {
	switch (spelling) {
		case "snake":
			return Arr.join(words, "_")
		case "camel":
			return Arr.join(
				Arr.map(words, (w, i) => (i === 0 ? w : Str.capitalize(w))),
				""
			)
		case "Pascal":
			return Arr.join(Arr.map(words, Str.capitalize), "")
		case "a trailing underscore":
			return `${Arr.join(words, "_")}_`
	}
}

/** A schema's declared name broken by one rule of the naming door: a leading underscore or digit, a character outside
 * the plain set, a conversion past 63 bytes, the empty name, a conversion PostgreSQL reserves with pg_. */
export type DeclaredFault =
	| "a leading underscore"
	| "a leading digit"
	| "an outside character"
	| "a conversion past 63 bytes"
	| "the empty name"
	| "a pg_ conversion"

const brokenDeclaredGen: Gen<{ readonly rule: DeclaredFault; readonly name: string }> = oneOf<{
	readonly rule: DeclaredFault
	readonly name: string
}>([
	map(wordsGen, (ws) => ({
		rule: "a leading underscore" as const,
		name: `_${spell(ws, "snake")}`
	})),
	map(
		(source) => [source.draw(int(0, 9)), source.draw(wordsGen)] as const,
		([digit, ws]) => ({
			rule: "a leading digit" as const,
			name: `${digit}${spell(ws, "snake")}`
		})
	),
	map(
		(source) => [source.draw(wordsGen), source.draw(outsideGen)] as const,
		([ws, c]) => ({
			rule: "an outside character" as const,
			name: `${spell(ws, "snake")}${c}x`
		})
	),
	map(matching(regex("^[a-z][a-z0-9]{63,79}$")), (name) => ({
		rule: "a conversion past 63 bytes" as const,
		name
	})),
	constant({ rule: "the empty name" as const, name: "" }),
	map(wordsGen, (ws) => ({ rule: "a pg_ conversion" as const, name: `Pg${spell(ws, "Pascal")}` }))
])

/** An identifier broken by one rule: uppercase, a leading digit, the pg_ prefix, a character outside the plain set, 64
 * bytes, empty. */
export type IdentifierFault =
	| "uppercase"
	| "leading digit"
	| "pg_ prefix"
	| "outside character"
	| "64 bytes"
	| "empty"

/** An admitted identifier, built outside pg_: short, or exactly the 63 bytes a name holds. */
const admittedGen: Gen<string> = weighted([
	[
		4,
		matching(
			regex(
				"^(?:[a-oq-z_][a-z0-9_]{0,12}|p(?:[a-fh-z0-9_][a-z0-9_]{0,11})?|pg(?:[a-z0-9][a-z0-9_]{0,10})?)$"
			)
		)
	],
	[1, matching(regex("^[a-oq-z_][a-z0-9_]{62}$"))]
])

const brokenIdentifierGen: Gen<{ readonly rule: IdentifierFault; readonly name: string }> = oneOf<{
	readonly rule: IdentifierFault
	readonly name: string
}>([
	map(matching(regex("^[a-z]{0,4}[A-Z][a-z]{0,4}$")), (name) => ({
		rule: "uppercase" as const,
		name
	})),
	map(matching(regex("^[0-9][a-z]{0,6}$")), (name) => ({ rule: "leading digit" as const, name })),
	map(matching(regex("^pg_[a-z]{0,6}$")), (name) => ({ rule: "pg_ prefix" as const, name })),
	map(
		(source) => [source.draw(matching(regex("^[a-z]{1,4}$"))), source.draw(outsideGen)] as const,
		([stem, c]) => ({ rule: "outside character" as const, name: `${stem}${c}x` })
	),
	map(
		weighted([
			[3, matching(regex("^[a-oq-z][a-z0-9_]{63}$"))],
			[1, matching(regex("^[a-oq-z][a-z0-9_]{64,79}$"))]
		]),
		(name) => ({ rule: "64 bytes" as const, name })
	),
	constant({ rule: "empty" as const, name: "" })
])

/** The names the installation takes besides its schema's, each an identifier it names and never creates. */
export type SchemaSlot = "vector schema" | "extension schema"

/** The installation's names: the schema's declared name in one spelling, the other names admitted, the extension schema
 * the installed schema or not, and at most one name broken by one rule (planted, since a drawn name is rarely broken in
 * one place only): the schema's declared name, or one of the others. */

/** The one name a case breaks, if any: the schema's declared name, or one of the identifiers it names. */
type BrokenName =
	| { readonly kind: "none" }
	| {
			readonly kind: "schema"
			readonly name: { readonly rule: DeclaredFault; readonly name: string }
	  }
	| {
			readonly kind: "identifier"
			readonly slot: SchemaSlot
			readonly name: { readonly rule: IdentifierFault; readonly name: string }
	  }

interface Names {
	readonly schema: { readonly words: ReadonlyArray<string>; readonly spelling: Spelling }
	readonly vectorSchema: string
	readonly extensionSchema: string
	readonly extensionIsSchema: boolean
	readonly broken: BrokenName
}

export const namesGen: Gen<Names> = (source) => ({
	schema: {
		words: source.draw(wordsGen),
		spelling: source.draw(element<Spelling>(["snake", "camel", "Pascal", "a trailing underscore"]))
	},
	vectorSchema: source.draw(admittedGen),
	extensionSchema: source.draw(admittedGen),
	extensionIsSchema: source.draw(boolean),
	broken: source.draw(
		oneOf<BrokenName>([
			constant({ kind: "none" }),
			map(brokenDeclaredGen, (name): BrokenName => ({ kind: "schema", name })),
			(source): BrokenName => ({
				kind: "identifier",
				slot: source.draw(element<SchemaSlot>(["vector schema", "extension schema"])),
				name: source.draw(brokenIdentifierGen)
			})
		])
	)
})

/** A name a statement creates or reads, in the namespace PostgreSQL resolves it in: a schema's, a role's, or a schema
 * object's (sql/transform.ts NameSpace) with its schema. */
type ResolvedName =
	| { readonly kind: "schema" | "role"; readonly name: string }
	| { readonly kind: "object"; readonly namespace: NameSpace; readonly object: ObjectName }

const schemaName = (name: string): ResolvedName => ({ kind: "schema", name })
const roleName = (name: string): ResolvedName => ({ kind: "role", name })
const objectName = (namespace: NameSpace, object: ObjectName): ResolvedName => ({
	kind: "object",
	namespace,
	object
})

/** A name's key, one per object: its parts joined by NUL, which no PostgreSQL identifier holds, so no two objects share
 * a key. */
const nameKey = (n: ResolvedName): string =>
	n.kind === "object"
		? Arr.join([n.namespace, n.object.schema, n.object.name], "\u0000")
		: Arr.join([n.kind, n.name], "\u0000")

/** A name as a violation shows it. */
const shownName = (n: ResolvedName): string =>
	n.kind === "object" ? `${n.namespace} ${n.object.schema}.${n.object.name}` : `${n.kind} ${n.name}`

/** The names `statement` creates, as its CREATE states them: a schema; a table (a judge marker's and the secret's among
 * them), a stored table or a view as a relation and its row type; a domain or a row type; an index as a relation; a
 * function, a constant, its stub or its literal pack; a role. Every other statement creates no name another resolves. */
const createdNames = (statement: ManifestStatement): ReadonlyArray<ResolvedName> => {
	switch (statement.kind) {
		case "createSchema":
			return [schemaName(statement.name)]
		case "createTable":
		case "createJudgeMarker":
		case "createSecret":
			return [objectName("relation", statement.table), objectName("type", statement.table)]
		case "createStoredTable":
		case "createView":
			return [objectName("relation", statement.name), objectName("type", statement.name)]
		case "createDomain":
		case "createRowType":
			return [objectName("type", statement.name)]
		case "createIndex":
			return [objectName("relation", { schema: statement.table.schema, name: statement.name })]
		case "createConstant":
		case "createFunction":
		case "createDeclaredFunction":
			return [objectName("function", statement.name)]
		case "packConstant":
			return [objectName("function", statement.function)]
		case "createRole":
			return [roleName(statement.name)]
		case "adoptRole":
		case "createPolicy":
		case "handOverFunction":
		case "revokeLoginGrants":
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
		case "createTransitionTrigger":
		case "createPublication":
		case "grantRole":
		case "grant":
		case "grantColumns":
		case "revoke":
		case "alterDefaultPrivileges":
		case "createExtension":
		case "comment":
		case "select":
		case "alterTable":
		case "alterRole":
			return []
	}
}

/** The roles `statement` names: a grantee, a member and its role, a policy's role, a function's owner, a role the
 * installer adopts, a login whose CONNECT is revoked or whose default is set, a commented role. */
const rolesNamed = (statement: ManifestStatement): ReadonlyArray<string> => {
	const grantees = (gs: ReadonlyArray<Grantee>): ReadonlyArray<string> =>
		Arr.flatMap(gs, (g) => (g.kind === "role" ? [g.name] : []))
	switch (statement.kind) {
		case "grantRole":
			return [statement.role, statement.to]
		case "grant":
			return grantees(statement.to)
		case "revoke":
		case "alterDefaultPrivileges":
			return grantees(statement.from)
		case "grantColumns":
			return [statement.to]
		case "createPolicy":
			return [statement.role]
		case "handOverFunction":
			return [statement.owner]
		case "revokeLoginGrants":
		case "adoptRole":
			return [statement.role]
		case "alterRole":
			return [statement.name]
		case "comment":
			return statement.on.kind === "ROLE" ? [statement.on.name] : []
		case "createSchema":
		case "createTable":
		case "createStoredTable":
		case "createView":
		case "createDomain":
		case "createRowType":
		case "createIndex":
		case "createConstant":
		case "createFunction":
		case "createDeclaredFunction":
		case "createRole":
		case "packConstant":
		case "createImmutableGuardTrigger":
		case "createConstraintTrigger":
		case "createJudgeMarker":
		case "createTransitionTrigger":
		case "createPublication":
		case "createSecret":
		case "createExtension":
		case "select":
		case "alterTable":
			return []
	}
}

/** `statement` as PostgreSQL resolves it at its CREATE: a PL/pgSQL function by its header and its declarations, whose
 * types PL/pgSQL's validator resolves as it compiles the body (pl_comp.c plpgsql_compile), its statements parsed and
 * resolved only as they run; a PL/pgSQL constant, an expression of its parameters, by its header alone. */
const asResolved = (statement: ManifestStatement): SqlStatement =>
	statement.kind === "createFunction" && statement.language === "plpgsql"
		? { ...statement, body: { declare: statement.body.declare, body: stubBody.body } }
		: statement.kind === "createConstant" && statement.language === "plpgsql"
			? {
					kind: "stubConstant",
					language: statement.language,
					name: statement.name,
					params: statement.params,
					returns: statement.returns
				}
			: statement

/** Every name `statement` reads as PostgreSQL resolves it (asResolved): each object, named type and qualified function
 * it names and the schema of each, and each role it names, but the names it creates; each once, by its key. */
const readNames = (statement: ManifestStatement): ReadonlyArray<ResolvedName> => {
	const names = new Map<string, ResolvedName>()
	const add = (n: ResolvedName): void => {
		names.set(nameKey(n), n)
	}
	const object = (namespace: NameSpace, name: ObjectName): void => {
		add(objectName(namespace, name))
		add(schemaName(name.schema))
	}
	transformStatement(asResolved(statement), {
		...identityHooks,
		objectName: (n, namespace) => {
			object(namespace, n)
			return n
		},
		typeRef: (t) => {
			if (t.kind === "named") {
				object("type", t)
			}
			return t
		},
		functionRef: (f) => {
			object("function", f)
			return f
		}
	})
	for (const role of rolesNamed(statement)) {
		add(roleName(role))
	}
	for (const created of createdNames(statement)) {
		names.delete(nameKey(created))
	}
	return [...names.values()]
}

/**
 * Every statement of `objects` after the statements that create what it reads, in the order the installation runs its
 * statements (each object's DDL in turn), read off the DDL, never off the manifest's own edges or any kind's rank:
 * what PostgreSQL needs of each statement, whichever kinds the reader and the read are (a row function after the domain
 * its parameter is of, a domain after the constant its CHECK calls, a trigger after its table and its function). A
 * schema object read in a schema the installation creates that no statement of it creates is a violation too. Each
 * violation as a line.
 */
export const readsAfterTheirCreation = (
	objects: ReadonlyArray<{ readonly ident: string; readonly ddl: ReadonlyArray<ManifestStatement> }>
): ReadonlyArray<string> => {
	const statements = Arr.flatMap(objects, (o) =>
		Arr.map(o.ddl, (statement) => ({ ident: o.ident, statement }))
	)
	const creator = new Map<string, number>()
	for (const [step, { statement }] of statements.entries()) {
		for (const name of createdNames(statement)) {
			const key = nameKey(name)
			if (!creator.has(key)) {
				creator.set(key, step)
			}
		}
	}
	const inCreatedSchema = (n: ResolvedName): boolean =>
		n.kind === "object" && creator.has(nameKey(schemaName(n.object.schema)))
	return Arr.flatMap(statements, ({ ident, statement }, step) =>
		Arr.flatMap(readNames(statement), (read) => {
			const at = creator.get(nameKey(read))
			return at === undefined
				? inCreatedSchema(read)
					? [`${ident} reads ${shownName(read)}, which no statement creates`]
					: []
				: at >= step
					? [`${ident} before its ${shownName(read)}`]
					: []
		})
	)
}
