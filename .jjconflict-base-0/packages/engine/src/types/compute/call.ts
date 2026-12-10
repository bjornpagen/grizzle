import type { FunctionNullInput } from "#compiler/core/function.ts"
import type { Built, phantom } from "#compiler/core/phantom.ts"
import type { CallNumbering, callNumberings } from "#compiler/ir/rel.ts"
import type { SqlTag } from "#compiler/scalar/registry.ts"
import type {
	BindMapParams,
	Carriers,
	Facts,
	Headed,
	Invariant,
	Meets,
	OperandOrigin,
	Refusal,
	RequireBound,
	Source,
	Term,
	UnhostedOrigin
} from "#compiler/types/core/phantom.ts"
import type { Evidence } from "#compiler/types/evidence/evidence.ts"
import type { Field, FieldBase, LiteralOf } from "#compiler/types/fields/field.ts"
import type { ContextsOf, ReadRelationsOf } from "#compiler/types/query/query.ts"
import type { DeclaredFunction, FunctionType, Row, Rows } from "#compiler/types/schema/function.ts"
import type { FactOfFields } from "#compiler/types/schema/relation.ts"
import type { EmptyLevel, HighestLevel } from "#compiler/types/schema/schema.ts"

/**
 * Fn.call(f, args), Fn.rows(f, args) and Fn.row(f, args) (query/build/call.ts): a call of a declared
 * function (schema/function.ts fn), the value of one that returns a value, a term; the rows of one that returns rows, a
 * source a rule matches; and the fields of the one row one returns, each that holds rows of values a source.
 */

/**
 * The refusal of an argument no query passes (query/build/call.ts sourceArgs, callTerm): a query passes a value, and
 * rows of a heading of values to a function that returns rows; one row, rows whose heading holds rows or a row, and
 * rows to a function that returns a value only another function's body passes.
 */
type BodyArgument =
	Refusal<"an argument a query passes: a value, or rows of values to a function that returns rows; any other only another function's body passes">

/** The fields of a heading that hold rows or a row, which no query's source holds. */
type HeldRows<Fields> = {
	[K in keyof Fields]: Fields[K] extends Rows<unknown> | Row<unknown> ? K : never
}[keyof Fields]

/**
 * What a call passes at an argument of declared type T: for a value of a field, a term that meets the field's domain or
 * a JavaScript value of its language, as a bind map binds a parameter; for rows of a heading of values, a query or a
 * bound query whose facts are the heading's; for any other, nothing a query passes (BodyArgument).
 */
type CallArgOf<T> =
	T extends Rows<infer Fields>
		? [HeldRows<Fields>] extends [never]
			? Source<FactOfFields<Fields>>
			: BodyArgument
		: T extends Field<infer H, infer S, infer D, infer _F>
			? Meets<D, S> | LiteralOf<H>
			: BodyArgument

/** The arguments of a call of a function of arguments Args, each by its declared name, every one of them. */
export type CallArgs<Args> = { readonly [K in keyof Args]: CallArgOf<Args[K]> }

/**
 * The arguments of a call of a function's value (Fn.call), each by its declared name, every one of them: a value at
 * each argument of a field's type, as CallArgs passes it, and none at an argument of rows, refused at its key, as
 * query/build/call.ts callTerm refuses it: a term is a function of its operands' values, and no query calls a function
 * that takes rows and returns a value, which only another function's body calls (BodyArgument).
 */
export type ValueCallArgs<Args> = {
	readonly [K in keyof Args]: Args[K] extends Rows<unknown> ? BodyArgument : CallArgOf<Args[K]>
}

/**
 * Every argument the function declares and none other, each bound: a stray key is refused at its key, and so is a rows
 * argument that is a query of parameters passed unbound (RequireBound), since the engine binds an imported query's
 * parameters by its bind map alone, never by name from the calling rule's, and each argument of a call whose rows
 * arguments are over levels of which none is the highest (CallLevelCheck), as the builder refuses the call where it
 * builds it (query/build/call.ts sourceArgs).
 */
export type ExactCallArgs<A, Args> = {
	readonly [K in keyof A]: K extends keyof Args
		? RequireBound<A[K]> & CallLevelCheck<A>
		: Refusal<"an argument the function declares">
}

/** The origins a call's arguments read, on which its value or its rows depend. */
export type CallReads<A> = {
	[K in keyof A]-?: A[K] extends { readonly [phantom]: { readonly reads: infer Rd } }
		? Rd
		: OperandOrigin<A[K]>
}[keyof A]

/**
 * The rows a call of a rows-returning function delivers, a source a rule matches as it matches a bound query
 * (types/query/query.ts BoundSource): its facts the heading's, its carriers the heading's descriptors, the parameters
 * its arguments need, the origins they read, on which the rows depend, and how the rows of one evaluation stand among
 * themselves, N, the engine's (ir/rel.ts callNumberings), whose keys a match of it reads as a bound import's, per
 * binding of what its arguments read (CallEvidence). It names no schema of its own: Lv, the levels its rows arguments
 * are written over (CallLevels), each of which is a level of the schema of a rule that matches it (rule.ts
 * RequireLevel), as the builder matches it only over a schema of which the highest of them is a level
 * (query/build/state.ts callSourceValue); a call of value arguments alone, Lv never, is matched anywhere. It reads the
 * contexts Cx and the relations Rl its rows arguments read (CallContexts, CallRelations), as the engine reads a rows
 * argument, an import of the rule that matches the call (schema/walk.ts, check/checker.ts #callArgs): a rule over a
 * role that matches it reads them, so the role declares each context (rule.ts ShownSourceContexts) and holds each
 * relation (ShownSourceRelations), and a derived relation whose definition matches it reads them; a call of value
 * arguments alone reads none.
 */
export interface CallSource<
	out Head,
	out SP,
	out Hc,
	out Rd,
	out N extends CallNumbering<string>,
	out Lv = never,
	out Cx = never,
	out Rl = never
>
	extends Built, Headed<Hc> {
	readonly [phantom]: {
		readonly heading: Head
		readonly sourceParams: SP
		readonly readsContexts: () => Cx
		readonly readsRelations: () => Rl
		readonly reads: Rd
		readonly evidence: CallEvidence<N>
		readonly levels: Lv
	}
}

/**
 * The rows a call at arguments A delivers, of the heading F, numbered N (CallSource): Fn.rows's, and each field's of
 * Fn.row's one row (CallFields). Each reads of A what the call reads: the parameters A needs, the origins A reads, the
 * levels A is written over, and the contexts and relations A reads.
 */
export type CalledRows<
	A,
	F extends Readonly<Record<string, FieldBase>>,
	N extends CallNumbering
> = CallSource<
	FactOfFields<F>,
	BindMapParams<A>,
	F,
	CallReads<A>,
	N,
	CallLevels<A>,
	CallContexts<A>,
	CallRelations<A>
>

/**
 * The contexts a call's rows arguments read, each query's or bound query's own (query.ts ContextsOf): none of a value
 * argument, whose term reads no context of its own, the rule that binds it reading any it matches.
 */
export type CallContexts<A> = ContextsOf<A[keyof A]>

/**
 * The relations a call's rows arguments read, by name, as CallContexts reads their contexts (query.ts
 * ReadRelationsOf).
 */
export type CallRelations<A> = ReadRelationsOf<A[keyof A]>

/**
 * The levels a call's rows arguments are written over, each argument's phantom schema as it carries it, Invariant of
 * its level, read by key: none for a value argument, which names no schema.
 */
export type CallLevels<A> = {
	[K in keyof A]-?: StatedSchema<A[K]>
}[keyof A]

/**
 * The level an argument's phantom states it is written over, Invariant of it: none for a value argument, and none for
 * a value whose phantom states nothing (core/phantom.ts Unstated), its builder's value before a signature typed it.
 */
type StatedSchema<X> = X extends { readonly [phantom]: infer B } ? SchemaOfBundle<B> : never
type SchemaOfBundle<B> = B extends { readonly schema: infer IX } ? IX : never

/**
 * The schemas a call's rows arguments are written over, each argument's phantom schema read through its Invariant,
 * less the empty level, below every level, which raises no call it is an argument of (schema.ts EmptyLevel).
 */
type CallSchemas<A> = {
	[K in keyof A]-?: SchemaOfLevel<StatedSchema<A[K]>>
}[keyof A]
type SchemaOfLevel<IX> =
	IX extends Invariant<infer S> ? ([S] extends [EmptyLevel] ? never : S) : never

/**
 * A call's arguments refused where its rows arguments are written over levels of which none is the highest, two of them
 * neither a level of the other (schema.ts HighestLevel), as the builder refuses them where it builds the call
 * (query/build/state.ts callSourceValue): its rows are matched over the highest, and there is none. A call of value
 * arguments alone, or of rows arguments over the empty level, is over no level.
 * Refused, each argument of the call is refused at its key (ExactCallArgs). It reads A through B, inferred of it, so a
 * generic call that passes on arguments it checked so (public/compute.ts Fn, or a caller's wrapper of Fn.rows) meets
 * the check: TypeScript relates two conditional types whose checked types are related either way and whose branches
 * agree, and B's branches are one.
 */
type CallLevelCheck<A> = [A] extends [infer B]
	? [HighestLevel<CallSchemas<B>>] extends [never]
		? [CallSchemas<B>] extends [never]
			? unknown
			: Refusal<"rows arguments over levels of one schema, each a level of the highest of them">
		: unknown
	: never

/** How the rows of one evaluation of each call stand among themselves, the engine's table (ir/rel.ts callNumberings). */
export type CallNumberings = typeof callNumberings

/**
 * The evidence of the rows of one evaluation of a call, numbered N (ir/rel.ts CallNumbering), which a match of the call
 * reads (evidence/evidence.ts ShownKeysOf): one row or none is keyed by nothing past what its arguments read, so an
 * arm's source of a cell a key fixes is at most one row; rows a column numbers are keyed by it; a set by its heading
 * alone.
 */
type CallEvidence<N extends CallNumbering<string>> = N extends { readonly kind: "one" }
	? { readonly keys: readonly [readonly []]; readonly card: "atMostOne" }
	: N extends { readonly kind: "numbered"; readonly ordinal: infer O extends string }
		? { readonly keys: readonly [readonly [O]]; readonly card: "many" }
		: Evidence.Unknown

/** A function a term calls: one that returns a value of a field, immutable or stable. */
export type ValueFunction<Args, H, S extends SqlTag, D, F extends Facts> = DeclaredFunction<
	string,
	Args & Readonly<Record<string, FunctionType>>,
	Field<H, S, D, F>,
	"immutable" | "stable",
	FunctionNullInput
>

/** A function a rule matches the rows of: one that returns rows of a heading. */
export type RowsFunction<
	Args,
	Fields extends Readonly<Record<string, FieldBase>>
> = DeclaredFunction<
	string,
	Args & Readonly<Record<string, FunctionType>>,
	Rows<Fields>,
	"immutable" | "stable" | "volatile",
	FunctionNullInput
>

/**
 * A function a rule matches the fields of the one row of: one that returns one row of a heading, immutable or stable,
 * so every read of its row's fields at one argument tuple reads one evaluation of it.
 */
export type RowFunction<
	Args,
	Fields extends Readonly<Record<string, FunctionType>>
> = DeclaredFunction<
	string,
	Args & Readonly<Record<string, FunctionType>>,
	Row<Rows<Fields>>,
	"immutable" | "stable",
	FunctionNullInput
>

/** The fields of a row a query reads (CallFields): each that holds rows of a heading of values alone. */
type ReadFields<Fields> = {
	[K in keyof Fields]: Fields[K] extends Rows<infer F>
		? F extends Readonly<Record<string, FieldBase>>
			? K
			: never
		: never
}[keyof Fields]

/**
 * The fields of a call of a function of one row (Fn.row), by name: each field of the row that holds rows of a
 * heading of values, the rows it holds a source of that heading, as Fn.rows's rows are (CallSource), every one
 * of them read from one evaluation of the call. A field of a value, of one row, or of rows whose heading holds rows or
 * a row is no source, which only another function's body reads.
 */
export type CallFields<A, Fields> = {
	readonly [K in ReadFields<Fields>]: Fields[K] extends Rows<
		infer F extends Readonly<Record<string, FieldBase>> & Carriers
	>
		? CalledRows<A, F, CallNumberings["field"]>
		: never
}

/**
 * The value of a call: a term of the function's result field, its domain, SQL type, language and facts, needing what
 * its arguments need, of a computed origin over theirs that no host evaluates (UnhostedOrigin), so a domain
 * predicate, a row check and a generated field refuse it (Hosted).
 */
export type CalledTerm<A, H, S extends SqlTag, D, F extends Facts> = Term<
	D,
	BindMapParams<A>,
	UnhostedOrigin<CallReads<A>>,
	S,
	H,
	F
>
