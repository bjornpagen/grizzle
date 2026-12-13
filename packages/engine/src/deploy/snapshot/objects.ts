import type { NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { Refusal } from "#compiler/core/canonical.ts"
import { malformedArtifact } from "#compiler/core/errors.ts"
import { admittedIdentifier } from "#compiler/core/identity.ts"
import type { Identifier } from "#compiler/core/ids.ts"
import {
	type ConstantSignature,
	constantSignature,
	type DeclaredHeader,
	declaredHeader,
	type FunctionHeader,
	functionHeader,
	type RecordedObject,
	type RecordedStatement,
	transformRecorded,
	type CrossedStoredTable
} from "#compiler/deploy/snapshot/recorded.ts"
import type { PhysicalObject } from "#compiler/ir/products.ts"
import { parseIdent, qualifiedIdent } from "#compiler/physical/obligations/graph.ts"
import {
	type ColumnDef,
	compressionAlone,
	type CreateDomain,
	type CreateConstraintTrigger,
	type CreateTransitionTrigger,
	type CreateImmutableGuardTrigger,
	type CreateIndex,
	type CreateStoredTable,
	type StoredTableShape,
	type CreatePolicy,
	type CreatePublication,
	type CreateRole,
	type CreateRowType,
	type CreateSchema,
	type CreateSecret,
	type CreateJudgeMarker,
	type CreateTable,
	type CreateView,
	type DomainConstraint,
	type ForeignKey,
	type GrantRole,
	type InlineConstraint,
	type ObjectName,
	type PrimaryKey,
	type InlinedFunction,
	type SqlFunction,
	type SqlStatement,
	type StorageParameter,
	type TableConstraint,
	tableConstraints,
	nameKey,
	type NameKey,
	type ManifestStatement
} from "#compiler/sql/ast.ts"

import {
	type AstHooks,
	generationColumns,
	identityHooks,
	ownColumns,
	transformStatements
} from "#compiler/sql/transform.ts"

/** An object of an installation manifest as the compile installs it, every statement whole. */
export type ManifestObject = PhysicalObject<ManifestStatement>

/**
 * An installed object as the deployment passes read it: the compile's (ManifestObject), or the record a committed
 * snapshot holds of it (snapshot/recorded.ts RecordedObject), which every reader of an installed object reads alike.
 */
export type AnyObject = ManifestObject | RecordedObject

/**
 * A snapshot's installed object `ident` that is not the form `what` states, which grizzle wrote: a malformed snapshot.
 * A function declaration, so that control flow knows a call never returns.
 */
export function refuseObject(ident: string, what: string): never {
	throw new Refusal(malformedArtifact("snapshot", ["objects", ident], what))
}

/** An installed object read once with the statement that defines it, by its kind: the diff reads each object through
 * this view, the compile's and the committed record's alike (AnyObject), so every object's form is checked here, once,
 * and no rule probes a statement list again. An object whose statements are not its kind's form is a defect of the
 * compiler that built the snapshot. A PL/pgSQL function and a constant are read by their header (snapshot/recorded.ts
 * FunctionHeader, ConstantHeader), which the record holds of each, so no rule reads a body the record digests.
 * A domain carries at most one CHECK. A `constant` is a function named by its content's digest, created by a CREATE
 * FUNCTION ... RETURN, a closed relation's stated as its hex literal, then its EXECUTE revoked from PUBLIC. A `worldFunction` is a writable
 * entry's filter function. A `role` is a login's
 * or a theory role's CREATE ROLE, and a `membership` a theory role's membership in its login. A `viewSchema` is a
 * schema of views, a level's of its relations' whole views or a role's of its query entries' views, a `view` a
 * relation's whole view or a query entry's view in it, a `policy` a role's policy on a table it writes, and a
 * `rowSecurity` a table's row security. A `lawColumn` is a column a law adds beside the declared fields (a constant or
 * a partial term): the table, the column's name, and the column as the object's one ALTER TABLE ... ADD
 * COLUMN declares it. A key, check or foreign key is a constraint of a table, by its name: a key or check the table
 * owns, where its definition stands, or a reference out of it with the definition its one ALTER TABLE ... ADD
 * CONSTRAINT adds (a foreign key is never inline). The `ledger` is the migrations ledger, by the CREATE TABLE of its
 * table. */
export type Installed<O extends AnyObject = ManifestObject> =
	| { readonly kind: "table"; readonly object: O; readonly create: CreateTable }
	| {
			readonly kind: "constant"
			readonly object: O
			readonly create: ConstantSignature
	  }
	| {
			readonly kind: "domain"
			readonly object: O
			readonly create: CreateDomain
			/** Its CREATE DOMAIN's constraint, none or one. */
			readonly constraints: readonly [] | readonly [DomainConstraint]
	  }
	| {
			/** A stored derived relation's table, one object (physical/derived/objects.ts): its CREATE TABLE of typed
			 * columns, the compile's with its definition, a record's as its shape, or a crossed record's by what its
			 * definition names; its primary key's ALTER TABLE ... ADD CONSTRAINT with every other column's SET NOT NULL,
			 * then its revoke. */
			readonly kind: "storedTable"
			readonly object: O
			readonly create: CreateStoredTable | StoredTableShape | CrossedStoredTable
			readonly primaryKey: PrimaryKey
	  }
	| {
			readonly kind: "index" | "uniqueIndex"
			readonly object: O
			readonly create: CreateIndex
	  }
	| {
			readonly kind: "lawTrigger"
			readonly object: O
			readonly create: CreateConstraintTrigger | CreateTransitionTrigger
	  }
	| {
			readonly kind: "immutableTrigger"
			readonly object: O
			readonly create: CreateImmutableGuardTrigger
	  }
	| {
			readonly kind:
				| "refusalFunction"
				| "borrowFunction"
				| "clockMoved"
				| "snapshotGuard"
				| "sessionFunction"
				| "ruleJudge"
				| "lawFunction"
				| "loadFunction"
				| "immutableGuard"
			readonly object: O
			readonly create: FunctionHeader
	  }
	| {
			readonly kind: "worldFunction"
			readonly object: O
			readonly create: SqlFunction
	  }
	| { readonly kind: "clockNow"; readonly object: O; readonly create: InlinedFunction }
	| { readonly kind: "lockProtocol"; readonly object: O; readonly create: InlinedFunction }
	| { readonly kind: "role"; readonly object: O; readonly create: CreateRole }
	| { readonly kind: "membership"; readonly object: O; readonly grant: GrantRole }
	| { readonly kind: "privileges"; readonly object: O; readonly grantee: string }
	| { readonly kind: "viewSchema"; readonly object: O; readonly create: CreateSchema }
	| { readonly kind: "view"; readonly object: O; readonly create: CreateView }
	| { readonly kind: "policy"; readonly object: O; readonly create: CreatePolicy }
	| { readonly kind: "rowSecurity"; readonly object: O; readonly table: ObjectName }
	| {
			readonly kind: "replicaIdentity"
			readonly object: O
			readonly table: ObjectName
	  }
	| {
			readonly kind: "tableStorage"
			readonly object: O
			readonly table: ObjectName
			readonly parameters: NonEmptyReadonlyArray<StorageParameter>
	  }
	| {
			/** A secret table (sql/ast.ts CreateSecret), the live source's or the rule judge's: its CREATE TABLE ... AS and
			 * its revokes. */
			readonly kind: "secret"
			readonly object: O
			readonly create: CreateSecret
	  }
	| {
			readonly kind: "publication"
			readonly object: O
			readonly create: CreatePublication
	  }
	| { readonly kind: "decoder"; readonly object: O; readonly create: CreateRole }
	| { readonly kind: "functionOwner"; readonly object: O; readonly create: CreateRole }
	| { readonly kind: "applyRole"; readonly object: O; readonly create: CreateRole }
	| { readonly kind: "rowType"; readonly object: O; readonly create: CreateRowType }
	| { readonly kind: "declaredFunction"; readonly object: O; readonly create: DeclaredHeader }
	| {
			readonly kind: "lawColumn"
			readonly object: O
			readonly table: ObjectName
			readonly column: string
			readonly definition: ColumnDef
	  }
	| {
			readonly kind: "primaryKey" | "unique" | "check"
			readonly object: O
			readonly table: ObjectName
			readonly name: string
			readonly placement: Placement
	  }
	| {
			readonly kind: "foreignKey"
			readonly object: O
			readonly table: ObjectName
			readonly name: string
			readonly constraint: ForeignKey
	  }
	| { readonly kind: "ledger"; readonly object: O; readonly create: CreateTable }
	| {
			/** A sealed unit's founding table (physical/ddl/seal.ts): its CREATE TABLE and its revoke. */
			readonly kind: "founding"
			readonly object: O
			readonly create: CreateTable
	  }
	| {
			/**
			 * The rule judge's marker (physical/ddl/rules.ts addRules): its CREATE UNLOGGED TABLE, its revoke and its deferred
			 * trigger, which runs the judge; its table is no relation's, so no snapshot table names it.
			 */
			readonly kind: "judgeMarker"
			readonly object: O
			readonly create: CreateJudgeMarker
	  }
	| {
			/** A keyed table (physical/ddl/context.ts KeyedTable), a head's (physical/ddl/stamps.ts) or the sealed sessions'
			 * (physical/ddl/session.ts): its CREATE TABLE and its revoke. */
			readonly kind: "head" | "sessions"
			readonly object: O
			readonly create: CreateTable
	  }
	| {
			/** A head's stamp function (physical/ddl/stamps.ts), an object of its own after its head's table: its CREATE
			 * FUNCTION and its revoke. */
			readonly kind: "headStamp"
			readonly object: O
			readonly stamp: FunctionHeader
	  }
	| {
			readonly kind: "schema" | "extension" | "validation"
			readonly object: O
	  }

/** The definition a key or CHECK object's kind admits: a primary key's, a candidate key's (a unique key, or a range key's
 * exclusion constraint, which installs as a unique key's object), or a CHECK's. */
export type KeyOrCheck = PrimaryKey | InlineConstraint

/** Where a key's or CHECK's definition stands: inside its table's CREATE TABLE, or in its own ALTER TABLE ... ADD
 * CONSTRAINT, as a range column's CHECK is. */
export type Placement =
	| { readonly kind: "inline" }
	| { readonly kind: "own"; readonly constraint: KeyOrCheck }

/** A constraint as the definition of an object of kind `kind`, none when that kind admits no such constraint. */
const keyOrCheckOf = (
	kind: "primaryKey" | "unique" | "check",
	c: TableConstraint
): KeyOrCheck | undefined => {
	switch (c.kind) {
		case "primaryKey":
			return kind === "primaryKey" ? c : undefined
		case "unique":
		case "exclude":
			return kind === "unique" ? c : undefined
		case "check":
			return kind === "check" ? c : undefined
		case "foreignKey":
			return undefined
	}
}

/** The table and constraint of an object's one statement, an ALTER TABLE whose one action adds the constraint `name`. */
const addedConstraint = (
	o: AnyObject,
	name: string
): { readonly table: ObjectName; readonly constraint: TableConstraint } | undefined => {
	const [s, ...rest] = o.ddl
	if (s?.kind !== "alterTable" || rest.length > 0) {
		return undefined
	}
	const [action, ...more] = s.actions
	return action.kind === "addConstraint" && more.length === 0 && action.constraint.name === name
		? { table: s.table, constraint: action.constraint }
		: undefined
}

/**
 * The decoder login `objects` create, by the name their decoder's CREATE ROLE gives it: the installation's live
 * source's (core/identity.ts identity.liveSource) as the grizzle that drafted the snapshot named it, which every reader
 * of an installed decoder login takes from its snapshot, never from what the naming door mints now; none where they
 * install no live source ("none"). Objects holding two are a malformed snapshot: an installation has one live source.
 */
export const decoderLoginOf = (objects: ReadonlyArray<AnyObject>): DecoderLogin => {
	const [decoder, second] = objects.filter((o) => o.kind === "decoder")
	if (second !== undefined) {
		return refuseObject(
			second.ident,
			"no second decoder login: an installation has one live source"
		)
	}
	const v = decoder === undefined ? undefined : installed(decoder)
	return v?.kind === "decoder"
		? { kind: "decoder", login: admittedIdentifier<"liveSource">(v.create.name) }
		: { kind: "none" }
}

/** The decoder login an installation's objects create (decoderLoginOf): the live source's, by the name the snapshot
 * gives it, or "none" where they install no live source. */
export type DecoderLogin =
	| { readonly kind: "decoder"; readonly login: Identifier<"liveSource"> }
	| { readonly kind: "none" }

/** The signature of the constant statement `ddl` leads with, the compile's CREATE FUNCTION or literal pack's or the record's
 * own; none for any other statement, or none. */
const constantSignatureOf = (ddl: ObjectDdl): ConstantSignature | undefined => {
	const [s] = ddl
	return s?.kind === "createConstant" || s?.kind === "packConstant" || s?.kind === "recordedPack"
		? constantSignature(s)
		: s?.kind === "recordedConstant"
			? constantSignature(s.header)
			: s?.kind === "crossedConstant"
				? s.header
				: undefined
}

/** The header of the PL/pgSQL function statement `ddl` leads with, the compile's CREATE FUNCTION's or the record's
 * own; none for any other statement, or none. */
const functionHeaderOf = (ddl: ObjectDdl): FunctionHeader | undefined => {
	const [s] = ddl
	return s?.kind === "createFunction" && s.language === "plpgsql"
		? functionHeader(s)
		: s?.kind === "recordedFunction"
			? s.header
			: undefined
}

/** The header of the declared function statement `ddl` leads with, the compile's CREATE FUNCTION's but its body, or the
 * record's own; none for any other statement, or none. */
const declaredHeaderOf = (ddl: ObjectDdl): DeclaredHeader | undefined => {
	const [s] = ddl
	if (s?.kind === "createDeclaredFunction") {
		return declaredHeader(s)
	}
	return s?.kind === "recordedDeclaredFunction" ? s.header : undefined
}

/** An object's DDL, the compile's statements or the record's. */
type ObjectDdl = ReadonlyArray<SqlStatement | RecordedStatement>

/** The CREATE ROLE an object's DDL leads with, where the migration identity's adoption of the role follows it
 * (sql/ast.ts AdoptRole): what every role an installation creates is; none for any other DDL. */
const adoptedRole = (o: AnyObject): CreateRole | undefined => {
	const [create, adoption] = o.ddl
	return create?.kind === "createRole" &&
		adoption?.kind === "adoptRole" &&
		adoption.role === create.name
		? create
		: undefined
}

/** The view of one object, the compile's or the record's: its kind's statement, read from its DDL. */
export const installed = <O extends AnyObject>(o: O): Installed<O> => {
	const s = o.ddl[0]
	const malformed = (form: string): never => refuseObject(o.ident, form)
	switch (o.kind) {
		case "table":
			return s?.kind === "createTable"
				? { kind: o.kind, object: o, create: s }
				: malformed("a CREATE TABLE")
		case "constant": {
			const header = constantSignatureOf(o.ddl)
			return header !== undefined && o.ddl.slice(1).every((r) => r.kind === "revoke")
				? { kind: o.kind, object: o, create: header }
				: malformed("a constant's CREATE FUNCTION or hex literal, then its revokes")
		}
		case "domain": {
			if (o.ddl.length !== 1 || s?.kind !== "createDomain") {
				return malformed("exactly one CREATE DOMAIN")
			}
			const [constraint, ...more] = s.constraints
			return constraint === undefined
				? { kind: o.kind, object: o, create: s, constraints: [] }
				: more.length === 0
					? { kind: o.kind, object: o, create: s, constraints: [constraint] }
					: malformed("a CREATE DOMAIN with at most one constraint")
		}
		case "storedTable": {
			const [, keyed, ...revokes] = o.ddl.filter((st) => !compressionAlone(st))
			const [action, ...more] = keyed?.kind === "alterTable" ? keyed.actions : []
			return (s?.kind === "createStoredTable" ||
				s?.kind === "storedTableShape" ||
				s?.kind === "crossedStoredTable") &&
				action?.kind === "addConstraint" &&
				action.constraint.kind === "primaryKey" &&
				more.every((a) => a.kind === "setNotNull") &&
				revokes.every((r) => r.kind === "revoke")
				? { kind: o.kind, object: o, create: s, primaryKey: action.constraint }
				: malformed(
						"a stored table's CREATE TABLE, its compression, its primary key's ALTER TABLE ... ADD CONSTRAINT and its other columns' SET NOT NULL, then its revokes"
					)
		}
		case "index":
		case "uniqueIndex":
			return s?.kind === "createIndex"
				? { kind: o.kind, object: o, create: s }
				: malformed("a CREATE INDEX")
		case "lawTrigger":
			return o.ddl.length === 1 &&
				(s?.kind === "createConstraintTrigger" || s?.kind === "createTransitionTrigger")
				? { kind: o.kind, object: o, create: s }
				: malformed(
						"a rule's trigger installed by its CREATE CONSTRAINT TRIGGER, or a rule capture by its CREATE TRIGGER"
					)
		case "immutableTrigger":
			return o.ddl.length === 1 && s?.kind === "createImmutableGuardTrigger"
				? { kind: o.kind, object: o, create: s }
				: malformed("a table's immutability guard trigger installed by its CREATE TRIGGER")
		case "refusalFunction":
		case "borrowFunction":
		case "clockMoved":
		case "snapshotGuard":
		case "sessionFunction":
		case "ruleJudge":
		case "lawFunction":
		case "loadFunction":
		case "immutableGuard": {
			const header = functionHeaderOf(o.ddl)
			return header === undefined
				? malformed("a CREATE FUNCTION ... LANGUAGE plpgsql")
				: { kind: o.kind, object: o, create: header }
		}
		case "worldFunction":
			return s?.kind === "createFunction" && s.language === "sql" && s.security === "DEFINER"
				? { kind: o.kind, object: o, create: s }
				: malformed("a CREATE FUNCTION ... LANGUAGE sql SECURITY DEFINER")
		case "clockNow":
		case "lockProtocol":
			return s?.kind === "createFunction" && s.security === "INVOKER"
				? { kind: o.kind, object: o, create: s }
				: malformed("a CREATE FUNCTION ... LANGUAGE sql SECURITY INVOKER")
		case "role": {
			const create = adoptedRole(o)
			return create !== undefined && o.ddl.length === 2
				? { kind: o.kind, object: o, create }
				: malformed("exactly a CREATE ROLE and its adoption")
		}
		case "membership":
			return o.ddl.length === 1 && s?.kind === "grantRole"
				? { kind: o.kind, object: o, grant: s }
				: malformed("exactly one GRANT of a role to its login")
		case "viewSchema":
			return o.ddl.length === 1 && s?.kind === "createSchema"
				? { kind: o.kind, object: o, create: s }
				: malformed("exactly one CREATE SCHEMA")
		case "view":
			return o.ddl.length === 1 && s?.kind === "createView"
				? { kind: o.kind, object: o, create: s }
				: malformed("exactly one CREATE VIEW")
		case "policy":
			return o.ddl.length === 1 && s?.kind === "createPolicy"
				? { kind: o.kind, object: o, create: s }
				: malformed("exactly one CREATE POLICY")
		case "rowSecurity": {
			const [action, ...more] = s?.kind === "alterTable" && o.ddl.length === 1 ? s.actions : []
			return s?.kind === "alterTable" && action?.kind === "enableRowSecurity" && more.length === 0
				? { kind: o.kind, object: o, table: s.table }
				: malformed("exactly one ALTER TABLE ... ENABLE ROW LEVEL SECURITY")
		}
		case "replicaIdentity": {
			const [action, ...more] = s?.kind === "alterTable" && o.ddl.length === 1 ? s.actions : []
			return s?.kind === "alterTable" &&
				action?.kind === "replicaIdentity" &&
				action.identity === "full" &&
				more.length === 0
				? { kind: o.kind, object: o, table: s.table }
				: malformed("exactly one ALTER TABLE ... REPLICA IDENTITY FULL")
		}
		case "tableStorage": {
			const [action, ...more] = s?.kind === "alterTable" && o.ddl.length === 1 ? s.actions : []
			return s?.kind === "alterTable" &&
				action?.kind === "storage" &&
				action.change.kind === "set" &&
				more.length === 0
				? { kind: o.kind, object: o, table: s.table, parameters: action.change.parameters }
				: malformed("exactly one ALTER TABLE ... SET (<storage parameters>)")
		}
		case "secret":
			return s?.kind === "createSecret" &&
				o.ddl.slice(1).every((r) => r.kind === "revoke" || compressionAlone(r))
				? { kind: o.kind, object: o, create: s }
				: malformed("a secret's CREATE TABLE ... AS, then its compression and its revokes")
		case "publication":
			return o.ddl.length === 1 && s?.kind === "createPublication"
				? { kind: o.kind, object: o, create: s }
				: malformed("exactly one CREATE PUBLICATION")
		case "decoder": {
			const create = adoptedRole(o)
			return create?.attributes.kind === "login" && o.ddl.length === 2
				? { kind: o.kind, object: o, create }
				: malformed("exactly a CREATE ROLE ... LOGIN and its adoption")
		}
		case "functionOwner": {
			const create = adoptedRole(o)
			return create?.attributes.kind === "nologin" &&
				o.ddl.slice(2).every((r) => r.kind === "grant")
				? { kind: o.kind, object: o, create }
				: malformed("a CREATE ROLE ... NOLOGIN, then its adoption and its grants")
		}
		case "applyRole": {
			const create = adoptedRole(o)
			return create?.attributes.kind === "nologin" &&
				o.ddl.slice(2).every((r) => r.kind === "grant" || r.kind === "databaseGrants")
				? { kind: o.kind, object: o, create }
				: malformed("a CREATE ROLE ... NOLOGIN, then its adoption, its grants and its database's")
		}
		case "rowType":
			return s?.kind === "createRowType" && o.ddl.slice(1).every((r) => r.kind === "revoke")
				? { kind: o.kind, object: o, create: s }
				: malformed("a CREATE TYPE ... AS, then its revokes")
		case "declaredFunction": {
			const header = declaredHeaderOf(o.ddl)
			return header !== undefined &&
				o.ddl.slice(1).every((r) => r.kind === "revoke" || r.kind === "handOverFunction")
				? { kind: o.kind, object: o, create: header }
				: malformed("a declared function's CREATE FUNCTION, then its revokes and its hand-over")
		}
		case "privileges": {
			const grantee = o.ddl
				.flatMap((g) => (g.kind === "grant" ? g.to : []))
				.find((to) => to.kind === "role")
			return grantee?.kind === "role"
				? { kind: o.kind, object: o, grantee: grantee.name }
				: malformed("a grant to a role")
		}
		case "lawColumn": {
			const ident = parseIdent(o.ident)
			const [action, ...more] = s?.kind === "alterTable" && o.ddl.length === 1 ? s.actions : []
			return ident.kind === "column" &&
				s?.kind === "alterTable" &&
				action?.kind === "addColumn" &&
				more.length === 0 &&
				action.column.name === ident.name
				? { kind: o.kind, object: o, table: s.table, column: ident.name, definition: action.column }
				: malformed("a column of a table its one ALTER TABLE ... ADD COLUMN adds")
		}
		case "primaryKey":
		case "unique":
		case "check": {
			const ident = parseIdent(o.ident)
			if (ident.kind !== "constraint") {
				return malformed("a table constraint")
			}
			const name = ident.name
			if (o.ddl.length === 0) {
				return {
					kind: o.kind,
					object: o,
					table: { schema: ident.schema, name: ident.relation },
					name,
					placement: { kind: "inline" }
				}
			}
			const kind = o.kind
			const added = addedConstraint(o, name)
			const constraint = added === undefined ? undefined : keyOrCheckOf(kind, added.constraint)
			return added !== undefined && constraint !== undefined
				? {
						kind,
						object: o,
						table: added.table,
						name,
						placement: { kind: "own", constraint }
					}
				: malformed(`a ${o.kind} its table declares or its one ALTER TABLE ... ADD CONSTRAINT adds`)
		}
		case "foreignKey": {
			const ident = parseIdent(o.ident)
			if (ident.kind !== "constraint") {
				return malformed("a table constraint")
			}
			const added = addedConstraint(o, ident.name)
			return added?.constraint.kind === "foreignKey"
				? {
						kind: o.kind,
						object: o,
						table: added.table,
						name: ident.name,
						constraint: added.constraint
					}
				: malformed("a foreign key its one ALTER TABLE ... ADD CONSTRAINT adds")
		}
		case "ledger":
			return s?.kind === "createTable"
				? { kind: o.kind, object: o, create: s }
				: malformed("the migrations ledger by its CREATE TABLE")
		case "founding":
			return o.ddl.length === 2 && s?.kind === "createTable" && o.ddl[1]?.kind === "revoke"
				? { kind: o.kind, object: o, create: s }
				: malformed("a founding table's CREATE TABLE and its revoke")
		case "judgeMarker":
			return s?.kind === "createJudgeMarker" &&
				o.ddl.length === 3 &&
				o.ddl[1]?.kind === "revoke" &&
				o.ddl[2]?.kind === "createConstraintTrigger"
				? { kind: o.kind, object: o, create: s }
				: malformed("the rule judge's marker, its revoke and its trigger")
		case "head":
		case "sessions":
			return o.ddl.length === 2 && s?.kind === "createTable" && o.ddl[1]?.kind === "revoke"
				? { kind: o.kind, object: o, create: s }
				: malformed("a keyed table's CREATE TABLE and its revoke")
		case "headStamp": {
			const stamp = functionHeaderOf(o.ddl)
			return o.ddl.length === 2 && stamp !== undefined && o.ddl[1]?.kind === "revoke"
				? { kind: o.kind, object: o, stamp }
				: malformed("a head's stamp function's CREATE FUNCTION and its revoke")
		}
		case "schema":
		case "extension":
		case "validation":
			return { kind: o.kind, object: o }
	}
}

/** The table an object belongs to, read off its view: a relation's own, the table an index, a law trigger, a constraint or a law column is on, and the ledger's. Every other kind
 * stands outside any table. */
export const objectTable = (o: AnyObject): ObjectName | undefined => {
	const v = installed(o)
	switch (v.kind) {
		case "table":
		case "ledger":
		case "head":
		case "sessions":
		case "founding":
		case "judgeMarker":
			return v.create.table
		case "storedTable":
			return v.create.name
		case "index":
		case "uniqueIndex":
		case "immutableTrigger":
		case "lawTrigger":
			return v.create.table
		case "primaryKey":
		case "unique":
		case "check":
		case "foreignKey":
		case "lawColumn":
		case "rowSecurity":
		case "replicaIdentity":
		case "tableStorage":
			return v.table
		case "policy":
		case "secret":
			return v.create.table
		case "constant":
		case "domain":
		case "refusalFunction":
		case "borrowFunction":
		case "clockNow":
		case "lockProtocol":
		case "clockMoved":
		case "headStamp":
		case "snapshotGuard":
		case "sessionFunction":
		case "ruleJudge":
		case "lawFunction":
		case "loadFunction":
		case "immutableGuard":
		case "worldFunction":
		case "role":
		case "membership":
		case "privileges":
		case "publication":
		case "decoder":
		case "functionOwner":
		case "applyRole":
		case "rowType":
		case "declaredFunction":
		case "viewSchema":
		case "view":
		case "schema":
		case "extension":
		case "validation":
			return undefined
	}
}

/** Every column a constraint reads. */
export const constraintColumns = (c: TableConstraint): ReadonlyArray<string> => {
	switch (c.kind) {
		case "primaryKey":
		case "unique":
			return c.columns.map((k) => k.column)
		case "foreignKey":
			return c.columns.map((k) => k.column)
		case "exclude":
			return c.elements.map((e) => e.column)
		case "check":
			return ownColumns(c.predicate)
	}
}

/** Every column an index reads: its keys, its INCLUDE columns and its predicate's. */
const indexColumns = (s: CreateIndex): ReadonlyArray<string> => [
	...s.keys.flatMap((k) => (k.key.kind === "column" ? [k.key.column] : ownColumns(k.key.expr))),
	...s.include,
	...s.where.flatMap(ownColumns)
]

/** A key or CHECK object, read through its view. */
export type KeyOrCheckView<O extends AnyObject = ManifestObject> = Installed<O> & {
	readonly kind: "primaryKey" | "unique" | "check"
}

/** The definition of a key or CHECK object: its own, or the one its table's CREATE TABLE among `objects` declares under
 * its name, of its kind. An inline constraint its table does not declare is a defect of the compiler that built the
 * snapshot. */
export const keyOrCheckDefinition = (
	c: KeyOrCheckView<AnyObject>,
	objects: ReadonlyMap<string, AnyObject>
): KeyOrCheck => {
	if (c.placement.kind === "own") {
		return c.placement.constraint
	}
	const table = objects.get(qualifiedIdent("table", c.table.schema, c.table.name))
	const create = table === undefined ? undefined : installed(table)
	const declared =
		create?.kind === "table"
			? tableConstraints(create.create).find((x) => x.name === c.name)
			: undefined
	const inline = declared === undefined ? undefined : keyOrCheckOf(c.kind, declared)
	return inline ?? refuseObject(c.object.ident, `a ${c.kind} its table declares`)
}

/** The kinds of object built over columns of a table (builtOver). */
export type BuiltOverKind =
	| "index"
	| "uniqueIndex"
	| "primaryKey"
	| "unique"
	| "check"
	| "foreignKey"
	| "lawColumn"
	| "lawTrigger"

/** An object built over columns of a table: the object, read as one of the kinds built over columns, the table and the
 * columns of it that its definition reads. */
export interface BuiltOver<O extends AnyObject = ManifestObject> {
	readonly part: Installed<O> & { readonly kind: BuiltOverKind }
	readonly table: ObjectName
	readonly columns: ReadonlyArray<string>
}

/** What an object is built over, read for every installed kind in this one place, so every rule asking what a change of
 * a column reaches (a column converted in place by a type change, dropped and added again, or renamed by a declared
 * rename) asks it here: an index reads its keys, INCLUDE columns and predicate; a constraint its own, `constraint` giving the definition of one declared inside its table's CREATE TABLE; a law column
 * the columns its generation reads, a partial term
 * those of its selection and its term, and a constant none. Nothing
 * else is built over a table's columns: a table holds them, and every other kind
 * stands outside any table. */
export const builtOver = <O extends AnyObject>(
	v: Installed<O>,
	constraint: (c: KeyOrCheckView<O>) => KeyOrCheck
): BuiltOver<O> | undefined => {
	switch (v.kind) {
		case "index":
		case "uniqueIndex":
			return { part: v, table: v.create.table, columns: indexColumns(v.create) }
		case "primaryKey":
		case "unique":
		case "check":
			return { part: v, table: v.table, columns: constraintColumns(constraint(v)) }
		case "foreignKey":
			return { part: v, table: v.table, columns: constraintColumns(v.constraint) }
		case "lawColumn":
			return { part: v, table: v.table, columns: generationColumns(v.definition.generated) }
		case "lawTrigger":
			return {
				part: v,
				table: v.create.table,
				columns:
					v.create.kind === "createConstraintTrigger"
						? v.create.events.flatMap((e) => (e.kind === "update" ? e.columns : []))
						: []
			}
		case "table":
		case "constant":
		case "domain":
		case "storedTable":
		case "refusalFunction":
		case "borrowFunction":
		case "clockNow":
		case "lockProtocol":
		case "clockMoved":
		case "snapshotGuard":
		case "sessionFunction":
		case "ruleJudge":
		case "lawFunction":
		case "loadFunction":
		case "immutableGuard":
		case "immutableTrigger":
		case "worldFunction":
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
		case "applyRole":
		case "rowType":
		case "declaredFunction":
		case "schema":
		case "extension":
		case "ledger":
		case "head":
		case "sessions":
		case "headStamp":
		case "founding":
		case "judgeMarker":
		case "validation":
			return undefined
	}
}

/** The kinds of part a relation owns under a name of its own, in the order a relation's rename takes them: its
 * constraints, its indexes, and the columns it holds beside its declared fields (a law column's). A constraint's and a
 * column's name lies in its table's namespace; an index's in its schema's relations, but it is built over one table and
 * stands or goes with it. */
const partKinds = ["constraint", "index", "column"] as const
export type PartKind = (typeof partKinds)[number]

/** A part of a relation: its kind, the table it belongs to, its name, and its definition. A constraint declared inside
 * its table's CREATE TABLE is `inline`. */
export type Part =
	| {
			readonly kind: "constraint"
			readonly table: ObjectName
			readonly name: string
			readonly constraint: TableConstraint
			readonly inline: boolean
	  }
	| {
			readonly kind: "index"
			readonly table: ObjectName
			readonly name: string
			readonly create: CreateIndex
	  }
	| {
			readonly kind: "column"
			readonly table: ObjectName
			readonly name: string
			readonly definition: ColumnDef
	  }

export type PartOf<K extends PartKind> = Extract<Part, { readonly kind: K }>

/** The parts of a relation an object is, read for every installed kind in this one place, so every rule that carries a
 * relation's parts across a rename, or takes away what one leaves behind, reads one list and no kind of part can be
 * left out of one of them: a key, check or foreign key, by its name, `constraint` giving the definition of one declared
 * inside its table's CREATE TABLE; an index; and a law column. Nothing else is a part: the table itself is the relation,
 * and every other kind stands outside any table. */
const objectParts = <O extends AnyObject>(
	v: Installed<O>,
	constraint: (c: KeyOrCheckView<O>) => KeyOrCheck
): ReadonlyArray<Part> => {
	switch (v.kind) {
		case "primaryKey":
		case "unique":
		case "check": {
			const c = constraint(v)
			return [
				{
					kind: "constraint",
					table: v.table,
					name: c.name,
					constraint: c,
					inline: v.placement.kind === "inline"
				}
			]
		}
		case "foreignKey":
			return [
				{
					kind: "constraint",
					table: v.table,
					name: v.name,
					constraint: v.constraint,
					inline: false
				}
			]
		case "index":
		case "uniqueIndex":
			return [{ kind: "index", table: v.create.table, name: v.create.name, create: v.create }]
		case "lawColumn":
			return [{ kind: "column", table: v.table, name: v.column, definition: v.definition }]
		case "table":
		case "immutableTrigger":
		case "lawTrigger":
		case "constant":
		case "domain":
		case "storedTable":
		case "refusalFunction":
		case "borrowFunction":
		case "clockNow":
		case "lockProtocol":
		case "clockMoved":
		case "snapshotGuard":
		case "sessionFunction":
		case "ruleJudge":
		case "lawFunction":
		case "loadFunction":
		case "immutableGuard":
		case "worldFunction":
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
		case "applyRole":
		case "rowType":
		case "declaredFunction":
		case "schema":
		case "extension":
		case "ledger":
		case "head":
		case "sessions":
		case "headStamp":
		case "founding":
		case "judgeMarker":
		case "validation":
			return []
	}
}

/** The parts of a relation of each kind, by name, in the order of the objects that hold them. */
export type Parts = { readonly [K in PartKind]: ReadonlyMap<string, PartOf<K>> }

/** The parts of a relation that holds none. */
const noParts: Parts = {
	constraint: new Map(),
	index: new Map(),
	column: new Map()
}

/** The parts of the relation `t` in `parts` (partsByTable), none where it holds none. */
export const partsAt = (parts: ReadonlyMap<NameKey, Parts>, t: ObjectName): Parts =>
	parts.get(nameKey(t)) ?? noParts

/** The parts of every relation among `among`, by its name key, each of each kind by name, in the order of the objects
 * that hold them (objectParts); a constraint declared inside its table's CREATE TABLE read from `objects`. One pass reads
 * every object once, whatever number of relations a caller then reads the parts of. */
export const partsByTable = (
	among: Iterable<AnyObject>,
	objects: ReadonlyMap<string, AnyObject>
): ReadonlyMap<NameKey, Parts> => {
	const byTable = new Map<
		NameKey,
		{
			readonly constraint: Map<string, PartOf<"constraint">>
			readonly index: Map<string, PartOf<"index">>
			readonly column: Map<string, PartOf<"column">>
		}
	>()
	for (const o of among) {
		for (const part of objectParts(installed(o), (c) => keyOrCheckDefinition(c, objects))) {
			const key = nameKey(part.table)
			const known = byTable.get(key)
			const parts = known ?? {
				constraint: new Map<string, PartOf<"constraint">>(),
				index: new Map<string, PartOf<"index">>(),
				column: new Map<string, PartOf<"column">>()
			}
			if (known === undefined) {
				byTable.set(key, parts)
			}
			switch (part.kind) {
				case "constraint":
					parts.constraint.set(part.name, part)
					continue
				case "index":
					parts.index.set(part.name, part)
					continue
				case "column":
					parts.column.set(part.name, part)
					continue
			}
		}
	}
	return byTable
}

/** Renames of schema-qualified names of one catalog namespace (`NameSpace`): a relation's, with its indexes', all in
 * pg_class, or a type's, each by its schema-qualified name (sql/ast.ts NameKey) to the name it takes in its own schema,
 * so an object of any level's schema is renamed by the same lookup as the root's. */
export interface QualifiedNames {
	readonly namespace: "relation" | "type"
	readonly names: ReadonlyMap<NameKey, string>
}

/** Renames of the names that lie in a relation's own namespace, its constraints', by the relation's schema-qualified
 * name (NameKey): a key's constraint, whose index PostgreSQL renames with it. */
export interface ConstraintNames {
	readonly namespace: "constraint"
	readonly names: ReadonlyMap<NameKey, ReadonlyMap<string, string>>
}

/** Renames of the names of one namespace: a schema's catalog namespace, or each relation's own. */
export type QualifiedRenames = QualifiedNames | ConstraintNames

export const inRelations = (names: ReadonlyMap<NameKey, string>): QualifiedNames => ({
	namespace: "relation",
	names
})

export const inTypes = (names: ReadonlyMap<NameKey, string>): QualifiedNames => ({
	namespace: "type",
	names
})

export const inConstraints = (
	names: ReadonlyMap<NameKey, ReadonlyMap<string, string>>
): ConstraintNames => ({ namespace: "constraint", names })

/** The rewrite hooks that rename every schema-qualified name `renames` maps and that is looked up in its namespace, at
 * once, so two names may swap: an object name of that namespace, and for types a named TypeRef; or, a relation's own
 * namespace, a constraint name of a statement on that relation, by the relation's qualified name the statement spells.
 * Every other value is shared. A name of another namespace is never renamed. Across a migration one name may denote a
 * removed relation and an added type, such as a roster renamed onto the name a relation left, and the relation's rename
 * then leaves the type's references alone. */
const renameHooks = (renames: QualifiedRenames): AstHooks => {
	switch (renames.namespace) {
		case "constraint": {
			const scoped = renames.names
			return {
				...identityHooks,
				constraintName: (table, name) => scoped.get(nameKey(table))?.get(name) ?? name
			}
		}
		case "relation":
		case "type": {
			const { namespace, names } = renames
			const renamed = <Q extends ObjectName>(q: Q): Q => {
				const to = names.get(nameKey(q))
				return to === undefined ? q : { ...q, name: to }
			}
			return {
				...identityHooks,
				objectName: (q, space) => (space === namespace ? renamed(q) : q),
				typeRef: (t) => (namespace === "type" && t.kind === "named" ? renamed(t) : t)
			}
		}
	}
}

/** A list of statements with every schema-qualified name `renames` maps renamed: the same list when none is. */
export const renameQualified = <S extends SqlStatement>(
	statements: ReadonlyArray<S>,
	renames: QualifiedRenames
): ReadonlyArray<S> =>
	renames.names.size === 0 ? statements : transformStatements(statements, renameHooks(renames))

/** Recorded statements with every schema-qualified name `renames` maps renamed, a function's header
 * as its CREATE FUNCTION's and its source's digest kept, since PostgreSQL carries no rename into a PL/pgSQL function's
 * source (snapshot/recorded.ts transformRecorded): the same list when none is. */
export const renameRecorded = (
	statements: ReadonlyArray<RecordedStatement>,
	renames: QualifiedRenames
): ReadonlyArray<RecordedStatement> =>
	renames.names.size === 0 ? statements : transformRecorded(statements, renameHooks(renames))
