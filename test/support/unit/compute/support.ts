import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { Array as Arr, Record as Rec } from "effect"
import { canonicalTag } from "#compiler/core/canonical.ts"
import { bitsColumn, bytesColumn, codeColumn, type Column } from "#compiler/core/decoder.ts"
import { type CompileError, malformedDescription } from "#compiler/core/errors.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import { NodeId, ParamId } from "#compiler/core/ids.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { statedReading } from "#compiler/ir/clock.ts"
import { type Codebook, codecOf, codeOf, firstCodebook } from "#compiler/ir/codes.ts"
import {
	type ExprDesc,
	type FieldDesc,
	isPatternTyping,
	type LiteralDesc,
	type Spelled
} from "#compiler/ir/desc.ts"
import {
	describeOp,
	type ExprSpec,
	type ScalarExpr,
	storedColumn,
	type TypedLiteral
} from "#compiler/ir/expr.ts"
import type { BuilderScope, OpenExpr } from "#compiler/ir/open.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { Fact } from "#compiler/ir/proof.ts"
import {
	baseOf,
	type Carrier,
	rangeOf,
	Roster,
	rosterOf,
	type RosterOrder,
	type ScalarType,
	wildcardText
} from "#compiler/ir/scalar.ts"
import { matchOperands } from "#compiler/lower/conservative/expr/index.ts"
import { defaultOps } from "#compiler/lower/conservative/expr/ops.ts"
import { ieeeForm } from "#compiler/lower/conservative/expr/total.ts"
import { libraryIdentity } from "#compiler/physical/ddl/library.ts"
import { spellExpr } from "#compiler/query/build/walk.ts"
import { scalarTerm } from "#compiler/scalar/compute/builders.ts"
import { admitLiteral } from "#compiler/scalar/compute/evaluate.ts"
import {
	exprEmitter,
	type Lowered,
	type LowerEnv,
	lowerPredicate,
	lowerTerm
} from "#compiler/scalar/compute/lower.ts"
import { plainColumns } from "#compiler/scalar/compute/tables.ts"
import type { ScalarTerm } from "#compiler/scalar/compute/term.ts"
import { domainPredicateTable } from "#compiler/scalar/compute/total.ts"
import { rangeColumn } from "#compiler/scalar/range.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import { carrierSql, type ScalarEnv, scalarTypeOf, type SqlTag } from "#compiler/scalar/registry.ts"
import { carrierColumn, numericColumn, vectorColumn } from "#compiler/scalar/values/convert.ts"
import { Numeric } from "#compiler/scalar/values/decimal.ts"
import { Money } from "#compiler/scalar/values/money.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { noExtension } from "#test/support/compute.ts"

import {
	type LowerParams,
	noClosedRelations,
	type ParamRef,
	type TermTyping,
	typeOf,
	typePredicate,
	type TypingEnv
} from "#compiler/scalar/compute/typing.ts"
import {
	builtinType,
	lit,
	namedType,
	numericType,
	positionalValue,
	types
} from "#compiler/sql/build.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { textDesc } from "#test/support/fixtures/ir/desc.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { referencePatterns } from "#test/support/oracle/reference/evaluate.ts"
import { testTypeSchema } from "#test/support/sql.ts"

/** An operand as the scalar catalogue reads one: its SQL type, its column and its ScalarType. */
export interface TestOperand {
	readonly sql: SqlTag
	readonly column: Column<unknown>
	readonly scalar: ScalarType
}

/** A field descriptor: an operand with the Description a declaration states it by. */
export interface TestField extends TestOperand {
	readonly desc: FieldDesc
}

/**
 * The closed types a test field's handle names, by name, each with its order: Mood, the aggregate suite's
 * (test/pg/compute), and Zone, a zone roster Time.wall reads (closed.zones).
 */
const rosters: ReadonlyMap<
	string,
	{ readonly order: RosterOrder; readonly handles: NonEmptyReadonlyArray<string> }
> = new Map([
	["Mood", { order: "ordered", handles: ["sad", "ok", "happy"] }],
	["Zone", { order: "zones", handles: ["America/Chicago", "Asia/Kolkata", "Etc/UTC"] }]
])

/** The codes a fresh installation gives the declared rosters, which a handle literal renders as. */
const testCodes: Codebook = firstCodebook(
	Arr.map([...rosters], ([closed, { order, handles }]) =>
		Roster.of(parsedName(closed), order, handles)
	)
)

/**
 * A schema's environment over the declared rosters, and each domain's predicate table as the checker lowers it, with
 * the reference evaluator's regex membership and the text analysis of a pattern a predicate computes.
 */
const testEnv: ScalarEnv = {
	kind: "schema",
	roster: (name) => {
		const declared = rosters.get(name)
		return declared === undefined ? undefined : Roster.of(name, declared.order, declared.handles)
	},
	domainPredicate: (predicate, base, name, facts) =>
		domainPredicateTable(predicate, base, name, facts, {
			loc: SourceLoc(`domain ${name}`, []),
			fieldType: (d) => scalarTypeOf(d, testEnv, SourceLoc(`domain ${name}`, [])),
			patterns: referencePatterns()
		})
}

/** The ScalarType of a FieldDesc, as the descriptor registry reads it in a schema (scalar/registry.ts scalarTypeOf). */
export const scalarOfDesc = (desc: FieldDesc): ScalarType =>
	succeeded(scalarTypeOf(desc, testEnv, SourceLoc("a test field", [])))

/**
 * The column of a FieldDesc, as its descriptor builder makes it: its carrier's conversion, its roster's handles, a
 * range's over its endpoint's, a domain's base's (unbranded: no test decodes a domain's values).
 */
const columnOf = (desc: FieldDesc): Column<unknown> => {
	switch (desc.kind) {
		case "pg":
			return plainColumns[desc.type]
		case "numeric":
			return numericColumn(desc)
		case "exact":
			return carrierColumn(desc.carrier)
		case "sha256":
			return plainColumns.sha256
		case "computedNumeric":
			return plainColumns.numeric
		case "uuid":
			return plainColumns.uuid
		case "text":
		case "pattern":
		case "callPattern":
			return plainColumns.text
		case "closedId": {
			const roster = defined(rosterOf(scalarOfDesc(desc)), `the roster ${desc.roster}`)
			return codeColumn(roster.closed, roster.handles)
		}
		case "bit":
			return bitsColumn(defined(rosterOf(scalarOfDesc(desc)), `the roster ${desc.roster}`).closed)
		case "bytea":
		case "refinedBytea":
			return bytesColumn
		case "vector":
			return vectorColumn(desc.dimensions)
		case "search":
			return plainColumns.text
		case "range":
			return rangeColumn(defined(rangeOf(scalarOfDesc(desc)), "a range field's range").carrier)
		case "domain":
			return columnOf(desc.base)
		case "variant":
			throw new Error("no compute case declares a variant")
	}
}

/**
 * Shared helpers for the scalar tests.
 *
 * Field descriptors here carry the Description, the SQL type and the column every descriptor carries, which is all
 * the scalar catalogue reads from one, and the ScalarType the descriptor registry reads from the Description
 * (scalar/registry.ts scalarTypeOf) in a schema's environment: the rosters declared here, every pattern as
 * written, and each domain's predicate table, built by domainPredicateTable as the checker builds it. renderSql
 * prints a lowered expression tree as PostgreSQL text through the SQL AST printer, so a test can run exactly what the
 * registry names.
 */
export const field = (desc: FieldDesc, sql: SqlTag): TestField => ({
	sql,
	column: columnOf(desc),
	desc,
	scalar: scalarOfDesc(desc)
})

export const testPg = {
	smallint: field({ kind: "pg", type: "int2" }, "int2"),
	integer: field({ kind: "pg", type: "int4" }, "int4"),
	bigint: field({ kind: "pg", type: "int8" }, "int8"),
	real: field({ kind: "pg", type: "float4" }, "float4"),
	double: field({ kind: "pg", type: "float8" }, "float8"),
	money: field({ kind: "pg", type: "money" }, "money"),
	boolean: field({ kind: "pg", type: "bool" }, "bool"),
	/**
	 * The widest numeric the compute suites declare: numeric(1000, 20), its 980 integer and 20 fraction digits holding
	 * every operand they draw. No numeric field is without a typmod, so none holds an infinity.
	 */
	numeric: field({ kind: "numeric", precision: 1000, scale: 20 }, "numeric"),
	numericOf: (precision: number, scale: number) =>
		field({ kind: "numeric", precision, scale }, "numeric"),
	/**
	 * numeric of no typmod, the descriptor Type.cast converts a number into, the value's own numeric (scalar/compute/
	 * typing.ts ownNumeric): a cast's target, never a compute suite's field.
	 */
	toNumeric: field({ kind: "pg", type: "numeric" }, "numeric"),
	/**
	 * A computed numeric at numeric's own limits (scalar/registry.ts numericOwnLimits): the type of an operand reaching every finite
	 * value PostgreSQL's numeric holds, as a derived relation's inferred column or a cast into numeric does. No
	 * declaration states one, so it is an operand with no Description, never a field.
	 */
	computedNumeric: { sql: "numeric", column: plainColumns.numeric, scalar: numericOwnLimits },
	/** An exact integer at numeric's own limit, a field's (scalar/exact.ts exactInteger). */
	exactInteger: field({ kind: "exact", carrier: "exactInteger" }, "exact integer"),
	uuid: field({ kind: "uuid" }, "uuid"),
	inet: field({ kind: "pg", type: "inet" }, "inet"),
	cidr: field({ kind: "pg", type: "cidr" }, "cidr"),
	text: field(textDesc("^.*$", "su"), "text"),
	/** A closed id of Zone, a zone roster, which Time.wall reads as its zone. */
	zone: field({ kind: "closedId", roster: "Zone", only: undefined }, "code"),
	regex: (source: string, flags: "u" | "su") => field(textDesc(source, flags), "text")
} as const

/**
 * A term's expression as a Description states it: a variable `v` made spelled by its field, a parent variable by its
 * column and an interior stage, which a term reads none of, by a rule's first id, refused as the spelling of a rule
 * refuses it (walk.ts spellExpr).
 */
export const spelledExpr = (expr: OpenExpr): ExprDesc =>
	spellExpr(
		expr,
		{
			var: (ref) => ref.field,
			parent: (ref) => ref.column,
			interior: () => "i0"
		},
		SourceLoc("a test term", [])
	)

/**
 * A domain over a base with a predicate built from the value's comparisons, or none, declaring the facts its
 * predicate proves.
 */
export const testDeclaringDomain = (
	name: string,
	base: TestField,
	predicate: ((v: ScalarTerm) => { readonly expr: OpenExpr }) | undefined,
	facts: ReadonlyArray<Fact>
): TestField => {
	const built = predicate?.(scalarTerm({ kind: "value" }, base.scalar, base)).expr
	return field(
		{
			kind: "domain",
			name,
			base: base.desc,
			predicate: built === undefined ? undefined : spelledExpr(built),
			facts
		},
		base.sql
	)
}

/** A domain over a base with a predicate built from the value's comparisons, or none, declaring no facts. */
export const testDomain = (
	name: string,
	base: TestField,
	predicate: ((v: ScalarTerm) => { readonly expr: OpenExpr }) | undefined
): TestField => testDeclaringDomain(name, base, predicate, [])

export const testRange = (endpoint: TestField): TestField =>
	field(
		{ kind: "range", endpoint: endpoint.desc, width: undefined },
		carrierSql[
			defined(
				rangeOf(scalarOfDesc({ kind: "range", endpoint: endpoint.desc, width: undefined })),
				"a range"
			).carrier
		]
	)

/** The build the variables `v` makes belong to, which runs as long as the tests do. */
const testBuild: BuilderScope = { active: true }

/** A rule variable of an operand's type, which `spelledExpr` names `name`. */
export const v = (name: string, of: TestOperand): ScalarTerm =>
	scalarTerm(
		{
			kind: "var",
			var: {
				build: testBuild,
				owner: "adopted",
				scope: { name, loc: SourceLoc(`v ${name}`, []) },
				field: name,
				origin: undefined,
				loc: SourceLoc(`v ${name}`, [])
			}
		},
		of.scalar,
		of
	)

/** A parameter, as r.param makes one: a term over the parameter, of its declared type. */
export const param = (name: string, of: TestField): ScalarTerm =>
	scalarTerm({ kind: "param", name, type: of.desc }, of.scalar, of)

/**
 * An env's variables: each a column of node n0; a literal of a field's type, as Type.literal makes one; or a bare
 * literal, which states no type and so has the one its kind gives it, a Numeric's a computed numeric at numeric's own
 * limits (typing.ts bareLiteral). lowerWith lowers a literal binding as that literal (withLiterals).
 */
export type LeafBinding =
	| { readonly kind: "column"; readonly type: ScalarType }
	| { readonly kind: "literal"; readonly field: TestField; readonly value: LiteralDesc }
	| { readonly kind: "bare"; readonly value: LiteralDesc }

/** An emitter under fresh labels `x#n` (lower.ts exprEmitter), and every expression it emitted, in emission order. */
export interface Sink {
	readonly emit: (spec: ExprSpec) => ScalarExpr
	readonly emitted: ReadonlyArray<ScalarExpr>
}

export const sink = (): Sink => {
	const emitter = exprEmitter("x")
	const emitted: Array<ScalarExpr> = []
	return {
		emit: (spec) => {
			const e = emitter(spec)
			emitted.push(e)
			return e
		},
		emitted
	}
}

/** A parameter of its declared type, bound as the type's base. */
const bindAsBase = ({
	name,
	type
}: ParamRef<Spelled>): Result.Result<
	{ readonly spec: ExprSpec; readonly type: ScalarType },
	CompileError
> => {
	if (isPatternTyping(type)) {
		return Result.err(malformedDescription(SourceLoc("a test parameter", []), "a scalar parameter"))
	}
	const declared = scalarOfDesc(type)
	return Result.ok({
		spec: {
			kind: "param",
			param: ParamId(name),
			role: "compare",
			args: [],
			type: baseOf(declared),
			nonNull: "codec"
		},
		type: declared
	})
}

export const baseParams: LowerParams<Spelled> = {
	kind: "scope",
	lower: (param) =>
		Result.map(bindAsBase(param), (bound) => ({ ...bound, reading: statedReading })),
	pattern: ({ name }) =>
		Result.ok({
			kind: "param",
			param: ParamId(name),
			role: "compare",
			args: [],
			type: wildcardText,
			nonNull: "codec"
		})
}

const env = (
	mode: LowerEnv["mode"],
	vars: Readonly<Record<string, LeafBinding>>,
	emit: (spec: ExprSpec) => ScalarExpr,
	params: LowerParams<Spelled>
): LowerEnv => {
	const common = commonEnv(vars, emit, params)
	switch (mode) {
		case "query":
			return { ...common, mode, held: [], extension: noExtension, functions: () => undefined }
		case "check":
			return { ...common, mode }
	}
}

/** The name a leaf is bound by in an env's variables: a variable's, a field's, or VALUE's and a parent column's kind. */
const leafName = (
	desc:
		| { readonly kind: "var"; readonly var: string }
		| { readonly kind: "field"; readonly field: string }
		| {
				readonly kind: "value" | "parent"
		  }
): string => (desc.kind === "var" ? desc.var : desc.kind === "field" ? desc.field : desc.kind)

/**
 * `e` with each leaf `vars` binds to a literal replaced by that literal, at its field's type, the node Type.literal
 * makes, or at none, a bare literal's, so the lowering types it as a literal, its bounds and facts its own value's, as
 * the product lowers every literal; a leaf bound to a column stays a leaf.
 */
const withLiterals = (e: ExprDesc, vars: Readonly<Record<string, LeafBinding>>): ExprDesc => {
	const go = (x: ExprDesc): ExprDesc => withLiterals(x, vars)
	switch (e.kind) {
		case "var":
		case "field":
		case "value":
		case "parent": {
			const binding = vars[leafName(e)]
			if (binding === undefined || binding.kind === "column") {
				return e
			}
			return binding.kind === "literal"
				? { kind: "literal", value: binding.value, type: binding.field.desc }
				: { kind: "literal", value: binding.value }
		}
		case "param":
		case "literal":
			return e
		case "compute":
			return { ...e, args: Arr.map(e.args, go) }
		case "cast":
		case "base":
		case "retype":
		case "guarded":
		case "not":
		case "in":
			return { ...e, arg: go(e.arg) }
		case "cond":
			return { ...e, pred: go(e.pred), onTrue: go(e.onTrue), onFalse: go(e.onFalse) }
		case "cases":
			return {
				...e,
				subject: go(e.subject),
				arms: mapNonEmpty(e.arms, (arm) => ({ handle: arm.handle, branch: go(arm.branch) }))
			}
		case "when":
			return { ...e, subject: go(e.subject), proved: go(e.proved), otherwise: go(e.otherwise) }
		case "compare":
		case "allen":
			return { ...e, left: go(e.left), right: go(e.right) }
		case "between":
			return { ...e, arg: go(e.arg), low: go(e.low), high: go(e.high) }
		case "and":
		case "or":
		case "closedAt":
		case "closedHas":
			return { ...e, args: mapNonEmpty(e.args, go) }
		case "variant":
		case "closedRow":
			return { ...e, args: Arr.map(e.args, go) }
		case "call":
			return { ...e, args: Rec.map(e.args, go) }
		case "pointIn":
			return { ...e, point: go(e.point), range: go(e.range) }
		case "absent":
		case "exists":
			return { ...e, bindings: Rec.map(e.bindings, go) }
	}
}

const commonEnv = (
	vars: Readonly<Record<string, LeafBinding>>,
	emit: (spec: ExprSpec) => ScalarExpr,
	params: LowerParams<Spelled>
): Omit<Extract<LowerEnv, { readonly mode: "check" }>, "mode"> => ({
	loc: SourceLoc("test", []),
	emit,
	leaf: (desc, loc) => {
		const name = leafName(desc)
		const binding = vars[name]
		if (binding?.kind !== "column") {
			return Result.err(malformedDescription(loc, `a column named ${name}`))
		}
		return Result.ok(storedColumn(NodeId("n0"), statedFieldName(name), binding.type))
	},
	params,
	fieldType: (desc, loc) => scalarTypeOf(desc, testEnv, loc),
	closed: noClosedRelations("domainPredicate"),
	patterns: referencePatterns()
})

/**
 * Types a term or predicate whose variables are bound as lowerWith binds them, in lowerWith's environment, its text
 * analyzed as lowerWith's lowering analyzes it, by the text analysis and the reference evaluator's patterns.
 */
export const typeWith = (
	expr: ExprDesc,
	vars: Readonly<Record<string, LeafBinding>>,
	predicate: boolean,
	params: LowerParams<Spelled>
): Result.Result<TermTyping<Spelled>, CompileError> => {
	const { emit: _emitted, patterns, ...names } = commonEnv(vars, sink().emit, params)
	const env: TypingEnv<Spelled> = {
		...names,
		functions: { kind: "none", why: "host" },
		held: [],
		analysis: { kind: "analyzed", patterns }
	}
	const literal = withLiterals(expr, vars)
	return predicate ? typePredicate(literal, env) : typeOf(literal, env)
}

/** A lowered term or predicate, and every expression its lowering emitted, in emission order. */
export interface LoweredTable {
	readonly emitted: ReadonlyArray<ScalarExpr>
	readonly root: Lowered
}

/**
 * Lowers a term or predicate whose variables are bound to literal values or columns: a literal binding as the literal
 * itself (withLiterals), a column binding as a leaf.
 */
export const lowerWith = (
	mode: LowerEnv["mode"],
	expr: ExprDesc,
	vars: Readonly<Record<string, LeafBinding>>,
	predicate: boolean,
	params: LowerParams<Spelled>
): Result.Result<LoweredTable, CompileError> => {
	const s = sink()
	const e = env(mode, vars, s.emit, params)
	const literal = withLiterals(expr, vars)
	const lowered = predicate ? lowerPredicate(literal, e) : lowerTerm(literal, e)
	return Result.map(lowered, (root) => ({ emitted: s.emitted, root }))
}

/**
 * A literal compared with a column of `type`, lowered in a query predicate: the literal adopts the column's type as it
 * is written (scalar/compute/literal.ts LiteralMeeting `compared`), refused where it has more digits than the type holds,
 * since PostgreSQL compares it at the base type exactly, and lowering runs the DomainLiteral check of its domain and
 * regex refinement, as a match's literal binding does. A literal stated as a value of the type meets it as stored
 * instead (`admittedStored`).
 */
export const adoptedLiteral = (
	value: LiteralDesc,
	type: ScalarType
): Result.Result<Lowered, CompileError> =>
	lowerPredicate(
		{
			kind: "compare",
			op: "eq",
			left: { kind: "var", var: "c" },
			right: { kind: "literal", value }
		},
		env("query", { c: { kind: "column", type } }, sink().emit, baseParams)
	)

/**
 * A literal stated as a value of `type`, as a stored value meets its type (scalar/compute/literal.ts LiteralMeeting
 * `stored`): coerced to the type's typmod as an assignment coerces it, and PostgreSQL's cast into a domain, then held to
 * its domain and regex refinements by the reference patterns (scalar/compute/evaluate.ts admitLiteral).
 */
export const admittedStored = (value: LiteralDesc, type: ScalarType) =>
	admitLiteral(value, type, { kind: "refinements", patterns: referencePatterns() }, "stored")

const builtinNames: Readonly<Partial<Record<Carrier, TypeRef>>> = {
	int2: builtinType("smallint"),
	int4: builtinType("integer"),
	int8: builtinType("bigint"),
	float4: builtinType("real"),
	float8: builtinType("double precision"),
	money: builtinType("money"),
	bool: builtinType("boolean"),
	uuid: builtinType("uuid"),
	inet: builtinType("inet"),
	cidr: builtinType("cidr"),
	text: builtinType("text"),
	range4: builtinType("int4range"),
	range8: builtinType("int8range"),
	/** A closed id is its code, a smallint, outside a domain. */
	code: builtinType("smallint")
}

export interface RenderOptions {
	/** The domain a domain lowers to, by domain name, or undefined where no domain is rendered. */
	readonly domain:
		| ((testDomain: string) => { readonly schema: string; readonly name: string })
		| undefined
	/** The schema the vector extension is installed in. */
	readonly vectorSchema: string
	/** Where a library function the expression calls is (ir/physical.ts PhysicalNames.library). */
	readonly library: PhysicalNames["library"]
}

/**
 * A library function as a compute suite's transaction creates it, in its session's temporary schema, pg_temp, under
 * the name an installation gives it (physical/ddl/library.ts libraryIdentity), which only a call qualified by pg_temp
 * reaches.
 */
export const temporaryLibrary: PhysicalNames["library"] = (fn) => ({
	kind: "qualified",
	schema: "pg_temp",
	name: identifierOf(libraryIdentity(fn)),
	volatility: "IMMUTABLE"
})

/** The rendering of an expression over no domain, the vector extension in vector_ext, the library in pg_temp. */
export const plainRender: RenderOptions = {
	domain: undefined,
	vectorSchema: "vector_ext",
	library: temporaryLibrary
}

const typeRef = (t: ScalarType, options: RenderOptions): TypeRef => {
	const { domain } = t
	if (domain !== undefined) {
		if (options.domain === undefined) {
			throw new Error(`no domain for domain ${domain.name}`)
		}
		const d = options.domain(domain.name)
		return namedType(testTypeSchema(d.schema), d.name, [])
	}
	if (t.carrier === "numeric") {
		return t.typmod === undefined ? types.numeric : numericType(t.typmod.precision, t.typmod.scale)
	}
	if (t.carrier === "vector") {
		return namedType(testTypeSchema(options.vectorSchema), "vector", [t.typmod.dims])
	}
	if (t.carrier === "exactInteger") {
		return t.digits <= 18 ? builtinType("bigint") : types.numeric
	}
	if (t.carrier === "exactMoney") {
		return types.numeric
	}
	const ref = builtinNames[t.carrier]
	if (ref === undefined) {
		throw new Error(`no SQL type for ${t.carrier}`)
	}
	return ref
}

const literalExpr = (literal: TypedLiteral, t: ScalarType, options: RenderOptions): Expr => {
	const type = typeRef(baseOf(t), options)
	switch (literal.kind) {
		case "int":
			return { kind: "literal", value: { kind: "int", value: literal.value }, type }
		case "numeric":
			return {
				kind: "literal",
				value: { kind: "decimal", value: literal.value[canonicalTag]().payload },
				type
			}
		case "float":
			return lit.float(literal.value, type)
		case "floatSpecial":
			return { kind: "literal", value: { kind: "floatSpecial", value: literal.value }, type }
		case "money": {
			if (!(literal.value instanceof Money)) {
				throw new Error("a money literal holds a Money")
			}
			const minor = literal.value.minorUnits
			const amount = succeeded(Numeric.fromParts(minor < 0n, minor < 0n ? -minor : minor, 2))
			return {
				kind: "cast",
				expr: {
					kind: "literal",
					value: { kind: "decimal", value: amount.toString() },
					type: types.numeric
				},
				type: builtinType("money")
			}
		}
		case "bool":
			return { kind: "literal", value: { kind: "bool", value: literal.value }, type }
		case "text":
		case "uuid":
		case "sha256":
		case "date":
		case "inet":
		case "cidr":
			return { kind: "literal", value: { kind: "text", value: literal.value }, type }
		case "handle": {
			const roster = rosterOf(t)
			if (roster === undefined) {
				throw new Error(`a handle literal at ${t.carrier}, no closed id`)
			}
			const code = codeOf(codecOf(testCodes, roster), literal.handle)
			return { kind: "literal", value: { kind: "int", value: BigInt(code) }, type }
		}
		case "handles":
			throw new Error("the compute suites render no set literal: bit(n) has no scalar operand here")
		case "range":
			return {
				kind: "literal",
				value: { kind: "text", value: `[${literal.start},${literal.end})` },
				type
			}
		case "vector":
			return {
				kind: "literal",
				value: { kind: "text", value: literal.value[canonicalTag]().payload },
				type
			}
		case "pattern":
			throw new Error("a pattern literal renders through its match (matchOperands), as its ARE")
	}
}

/**
 * The SQL of an expression tree, as grizzle sends it: a literal, a column, VALUE and a parameter in PostgreSQL's own
 * spelling, and every operation and every cast into a float through the product's own forms (lower/conservative/expr:
 * defaultOps, which chooses each overload's exact, IEEE or native form and its operand readings, and ieeeForm, a cast's
 * guarded IEEE 754 rounding unless a kept proof makes it native), so the compute suites run on PostgreSQL the SQL a
 * query holds, against the host evaluator.
 */
export const sqlOf = (root: ScalarExpr, options: RenderOptions): Expr => {
	const go = (e: ScalarExpr): Expr => {
		/** Each operand's SQL, rendered where a case reads it: a match's pattern only through matchOperands. */
		const args = (): ReadonlyArray<Expr> => Arr.map(e.args, go)
		const arg = (i: number): Expr => {
			const a = e.args[i]
			if (a === undefined) {
				throw new Error(`no operand ${i} of ${e.kind}`)
			}
			return go(a)
		}
		switch (e.kind) {
			case "literal":
				return literalExpr(e.value, e.type, options)
			case "column":
				return { kind: "column", table: "r0", column: e.column.name }
			case "value":
				return { kind: "domainValue" }
			case "param":
				return { kind: "param", slot: positionalValue(1), type: typeRef(e.type, options) }
			case "cast": {
				const ieee = ieeeForm(e, args())
				if (ieee?.kind === "guarded") {
					if (ieee.sql === undefined) {
						throw new Error(`no IEEE 754 rounding into ${baseOf(e.type).carrier}`)
					}
					return ieee.sql
				}
				return { kind: "cast", expr: arg(0), type: typeRef(e.type, options) }
			}
			case "domainCast":
				return { kind: "cast", expr: arg(0), type: typeRef(e.type, options) }
			case "cond":
				return {
					kind: "case",
					whens: [{ when: arg(0), result: arg(1) }],
					else: arg(2)
				}
			case "cases": {
				const [subject, ...branches] = e.args
				const roster = rosterOf(subject.type)
				if (roster === undefined) {
					throw new Error(`a cases over ${subject.type.carrier}, no closed id`)
				}
				const codec = codecOf(testCodes, roster)
				const arms = sortNonEmpty(
					mapNonEmpty(e.handles, (handle, at) => ({
						handle,
						code: codeOf(codec, handle),
						branch: defined(branches[at], "a cases' branch for each of its handles")
					})),
					(a, b) => a.code - b.code
				)
				return {
					kind: "exhaustiveCase",
					operand: go(subject),
					whens: mapNonEmpty(arms, (a) => ({
						when: literalExpr({ kind: "handle", handle: a.handle }, subject.type, options),
						result: go(a.branch)
					}))
				}
			}
			case "op": {
				const rendered = defaultOps(
					e,
					e.form === "match"
						? matchOperands(e, {
								lower: go,
								whole: () => undefined,
								spelling: (spelling) => spelling,
								are: (read) => {
									throw new Error(
										`the compute suites render no closed read: matches over ${read.relation} reads an installed constant`
									)
								}
							})
						: args(),
					options.library
				)
				if (rendered === undefined) {
					throw new Error(`no form of ${describeOp(e.op)} over ${e.args.length} operand(s)`)
				}
				return rendered
			}
			case "variant":
				throw new Error(`the compute suites render no variant operation: ${e.op.kind}`)
			case "closedAt":
			case "closedRow":
			case "closedHas":
				throw new Error(
					`the compute suites render no closed read: ${e.kind} of ${e.relation} reads an installed constant`
				)
			case "call":
				throw new Error(
					`the compute suites render no call: ${e.function.name} is a declared function no suite installs`
				)
		}
	}
	return go(root)
}

/** The SQL text of the expression tree `root`; a domain predicate's table is parsed first (ir/expr.ts predicateTree). */
export const renderSql = (root: ScalarExpr, options: RenderOptions): string =>
	printExpr(sqlOf(root, options))

export const decimal = (text: string): Numeric => Numeric.of(text)
