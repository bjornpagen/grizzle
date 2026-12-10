/**
 * The type-level public API, whose shared phantom primitives this module declares.
 *
 * Each directory of types/ declares the full signatures of one area: core, schema, fields, compute, query, evidence,
 * db, changeset, derived, page and vector. The runtime values (relation, query, ChangeSet, Logic, ...) live in the
 * modules that implement them, and the public barrels (public/) bind them to these signatures; the shell types Db in
 * packages/grizzle/src/adapter/types/db.ts. An implementation may sharpen an approximation but keeps the shapes;
 * widening a type is always sound, narrowing one needs the evidence to be proved.
 *
 * Design note
 *
 * 1. Phantom P threading. The parameters a query needs are read from the terms it uses, never an open map of unknown
 *    values. Every term, predicate, aggregate and producer carries a phantom parameter map P (below).
 *    `param("account", uuid)` is a term of uuid's host type whose map is `{ account: Uuid }`; it meets a term of
 *    exactly its type (`param("amount", Cents)` for a Cents field), and stands wherever a term of its type stands,
 *    first included, since the Description records its descriptor. Each Rule method intersects the maps of its operands into
 *    `Rule<S, P>`, find carries P into Finished, and QueryBuilder.rule into `Query<S, Head, Ev, P>`;
 *    ParamsOf<Q> reads it back. A relation parameter, `r.relation(name, heading)`, is a ParamSource whose matching
 *    contributes `{ name: RelationParamType<Row> }`, its argument an array or a Stream of Row (ArgumentOf). A parameterized query is
 *    matched only through Q.bind: match refuses a source whose `params` is nonempty, bind refuses one bound to a
 *    relation parameter the same way, and bind requires every parameter and passes outer parameters through at the
 *    inner parameter's type. A ChangeSet's parameters are one namespace, so ChangeSet.bind closes the ones it names
 *    and leaves the rest free, and a query it binds a relation parameter to brings its own parameters into the
 *    namespace, each the one parameter of its name at one type. Query, Ordered and ChangeSet also carry P invariantly (`paramsInvariant`), so a value that
 *    needs parameters never passes for one that needs none, which is what a bound ChangeSet and match's refusal rely
 *    on. Compatible uses of one name unify by intersection, so incompatible uses leave a parameter no value can
 *    satisfy: each entry is tagged by its kind, so a scalar and a relation use of one name intersect to never, and two
 *    headings of one relation parameter hold no one row (ArgumentOf), as check/params.ts refuses both.
 *
 * 2. Origin brands. `v(Task, "task").id` is `Term<Uuid, unknown, Origin<"Task", "id", "task">>`: every variable names
 *    the relation and field it came from and its scope, the name v was given, so two scopes of one relation are two
 *    types. A rule records which origins its matches witness, a variable bound at the very field it was minted from,
 *    and a query's evidence carries the witnessed origin of each head field, per scope, where one match's fact holds
 *    every head variable of the scope (HeadOrigins), so a scope's origins are fields of one fact and a self-join's two
 *    scopes are two facts. Parent variables inside attach are `InputOrigin` terms that keep
 *    that origin (ParentVars): a key of a matched relation bound entirely to inputs (literals, parameters, parent
 *    variables) pins that occurrence to at most one fact per input binding, and a declared containment from the parent
 *    fields of one scope onto the key proves exactly one. An origin names one variable of its rule, since a rule holds
 *    one scope of each name, so a key's variables may be bound through other matches, a self-join's two scopes included:
 *    the head's keys are what its variables determine under every match's keys (HeadKeys), and the empty key, every head
 *    variable determined by the inputs, makes a keyed lookup and a keyed attachment atMostOne (evidence/evidence.ts). A
 *    scalar expression's origin is the variables it reads (ComputedOrigin), so a computed term is determined wherever
 *    they are. The host type T of a term is invariant, so a domain never silently widens to its base in a join or
 *    comparison; a JavaScript value adopts the base (LiteralOf); a constant's T is its domain and its column its value.
 *    A scope's name keeps the declared-name rule in its type (DeclaredName), so a name the builder refuses never types.
 *
 * 3. The five statement-tuple readers. `schema(name, relations, statements)` captures its statements as a const
 *    tuple, which the schema's type holds by name and reads back whole, and statement values carry the types they
 *    name. That one tuple is read five times, each through a projection that is a property read, one Extract over
 *    the tuple's element union, or a lookup in an index built once per schema, never a recursion over the schema graph:
 *    - attach: DeliveryClaim checks the stated delivery against the child's evidence, which reads KeysOf through
 *      HeadKeys and ContainmentsOf through ContainmentProof;
 *    - derived: KeysOf reads a derived relation's keys from its definition's evidence, which pin a match on it like
 *      declared keys (HeadKeys); a key's, a check's and a containment's side may read a derived relation, its terms
 *      typed by the definition's heading, and the statements that draw or put rows refuse one;
 *    - apply: WriteListOf<R> reads the opened role's write list, and db.apply and compile refuse a ChangeSet
 *      whose Writes lie outside it;
 *    - orderBy: DeliveredKeys, the columns the query delivers; the retained key that completes the order is the
 *      compiler's;
 *    - mirrors and contained: SidesCompatible compares the two sides' fields position by position, by base carrier
 *      and PostgreSQL type, so roster identity counts, a domain refines its base, two text patterns join, and text
 *      never joins uuid.
 *
 * 4. Query invariance. Query, Ordered and ChangeSet carry their schema as `schema: Invariant<S>`, a phantom
 *    `(s: S) => S` whose variance TypeScript measures reliably, so Query<Ext> is never a Query<Base> and a derived
 *    definition cannot read its own level. Schema records the schema it extends (`extends`), and
 *    LevelsOf<S> is S and every level below it. Where a query over a base must stand for a query over an
 *    extension, the consumer is generic over a level: `execute<L extends LevelsOf<S>, ...>(query: Query<L, ...>)` on
 *    every reader, the same on db.apply, compile, plan and explain, and level unions (QueryAt<LevelsOf<S>>) for
 *    attachment children, ChangeSet members, read-backs and the workload. ChangeSet.union and sequence take a schema
 *    per argument and are over the higher of them (HigherLevel), refusing schemas of which neither is a level of the
 *    other. schema.extend accepts a derived relation only over a level of
 *    its base, and Rule<S>.match accepts only relations of S and sources over a level of S: a query,
 *    a bound import (Q.bind keeps the query's schema) and an interior stage are SchemaSources carrying their schema
 *    invariantly, IsLevelOf compares it with each level invariantly, and a relation parameter bound to a query makes
 *    the bound import, or the bound ChangeSet, over the higher of its own schema and the query's (BoundOver), so no
 *    rule over a level below matches an import that reads a level above it. An
 *    arm's attachment child is over a level of its rule's schema, as for Query.attach. A contravariant phantom over the
 *    relations record would express "a query over a base is a query over an extension" as plain assignability, but
 *    TypeScript compares a measured variance on the whole type argument, and an extension's statement tuple is not
 *    assignable to its base's, so the reading would hold only where variance measurement fails; invariance plus
 *    level-generic consumers holds everywhere.
 *
 * 5. Db.open opens a role reached through its login. The layer cannot say which role: it is the Effect's requirement,
 *    an output of the call, from which TypeScript cannot infer a type argument. `Db.open(Web.roles.member, { token })`
 *    names the role, with the programs of the login's workloads it runs (ProgramsOf over LoginRole's phantom); its
 *    requirement DbLayer<MemberBlog, "transaction"> is provided only by the layer of the login that holds the role,
 *    served from a file of the transaction's clock (DbLayerOf), and
 *    its options require a token exactly when the role's relations read a context (ReadsContext over the contexts
 *    phantom its query entries carry). The runtime reads the role's login off the value it was given and fails with
 *    OpenError at stage `role` when no provided layer serves it.
 *
 * Type cost. Readers of the statement tuple go through per-schema indexes (KeyIndexOf, ContainmentIndexOf) built once
 * per schema, so a match costs a property lookup, not a pass over every statement. A call whose return type mentions S
 * (QueryBuilder.rule, Rule.match, ChangeSet.insert) instantiates that return type with a fresh mapper, and TypeScript
 * walks every type argument of S that may hold a type variable, which it assumes of every object-literal type, a
 * relation's field record among them. S's type arguments hold its statements by name (types/schema/schema.ts
 * StatementsByName), never a relation, so the walk reads S's relations record as one type and no statement: a call
 * costs what it reads, not the size of its schema. The scaling suites in test/types/schema/budget and
 * test/types/query/budget hold every dimension to linear growth.
 *
 * Approximations that may be sharpened later, each of which widens soundly today: key retention through find by origin,
 * and the attach proofs, which read the same shapes logical/attach.ts reads, so a delivery the type licenses an
 * attachment to state is one the analysis licenses its decoder to bind (evidence/evidence.ts); they read a parent's
 * fields by scope, so a variable of one scope that the other scope's match also binds at its own field, a field of
 * both facts to the analysis, proves with its own scope's fields alone; a union's arms keep no head origins. A query
 * carries the decoders of its heading for snapshot reads and of its immediate heading for reads inside a write
 * transaction (query/query.ts HeadOf, ImmediateHeadOf).
 */
import type { Brand, Stream } from "effect"
import type { HostKeysOf, HostMark } from "#compiler/core/brand.ts"
import type { Column, FieldHost } from "#compiler/core/decoder.ts"
import type {
	Built,
	constants,
	Domained,
	domain,
	Languaged,
	language,
	literalValue,
	Phantom,
	phantom,
	Proving,
	proved,
	retyped
} from "#compiler/core/phantom.ts"
import type { Refused } from "#compiler/core/refusals.ts"
import type { OpenExpr } from "#compiler/ir/open.ts"
import type { SqlTag } from "#compiler/scalar/registry.ts"
import type { Numeric } from "#compiler/scalar/values/decimal.ts"
import type { VariantValue } from "#compiler/scalar/values/identity.ts"
import type { Money } from "#compiler/scalar/values/money.ts"
import type { RangeValue } from "#compiler/scalar/values/range.ts"
import type { Vector } from "#compiler/scalar/values/vector.ts"

/**
 * Where a variable came from: the relation and field `v` read it from, and the scope N it minted the variable in, the
 * name it was given, which tells two scopes of one relation apart. Key retention through `find` is decided from it.
 */
export interface Origin<
	out R extends string = string,
	out F extends string = string,
	out N extends string = string
> {
	readonly relation: R
	readonly field: F
	readonly scope: N
}

/**
 * The scopes whose facts hold a head variable at its own field, beside its Origin's own scope: a self-join's shared
 * field, `peer`'s match binding `id: own.id`, is held by own's fact and by peer's (types/query/terms.ts HeadOrigins).
 * A head whose relations each have one scope in it records none, its own scope its only one.
 */
export interface HeldAt<out N extends string = string> {
	readonly heldAt: N
}

/**
 * Where a variable of a source that is no relation came from: the field of a relation parameter, a query, a bound import,
 * an interior stage or a recursive definition's self that `v` minted it over, and its scope N. Like an Origin it names
 * one variable of its rule, so a filter fixes it and an equality relates it, and the source's own keys determine the
 * variables a match of it binds (evidence/evidence.ts SourceKeys); but it names no relation, so no containment or
 * relation key reads it, and an attachment's parent keeps no origin of it.
 */
export interface SourceOrigin<out F extends string = string, out N extends string = string> {
	readonly sourceField: F
	readonly scope: N
}

/**
 * A term the rule receives rather than binds: a parameter, a constant, or a parent variable inside `attach`. A key
 * bound entirely to inputs pins its occurrence to at most one fact per input binding.
 */
export interface InputOrigin {
	readonly input: true
}

/**
 * A parameter, `param(name, descriptor)`: an input term of its descriptor's host type and facts. The Description
 * records a parameter by name and descriptor, so it stands wherever a term of its type stands, first included.
 */
export interface ParamOrigin extends InputOrigin {
	readonly param: true
}

/**
 * A JavaScript value in a head, as find holds it (HeadTerms): an input term of the value's own type. The Description
 * records it by value, untyped, and the checker types it from what it meets, so like a parameter it never stands
 * first.
 */
export interface LiteralOrigin extends InputOrigin {
	readonly literal: true
}

/** A typed constant, X.handle(member) or Type.literal(F, x): an input of its stated type, which may stand first. */
export interface ConstantOrigin extends InputOrigin {
	readonly constant: true
}

/**
 * A computation's origin, a scalar expression's or a predicate's: Operands is the union of its operands' origins
 * (OperandOrigin), so its value is a function of the variables they read, through computations too, and it is
 * determined wherever they are, as logical/props.ts reads a computed output from the columns it reads. A computation
 * over inputs alone reads no variable and is fixed per binding; one over an operand of unknown origin is
 * ComputedOrigin<unknown>, which nothing determines. Holding the operands' origins, not a conditional type over them,
 * keeps it covariant in each, as a Scalar's comparison methods need; evidence/evidence.ts Needs reads it.
 */
export interface ComputedOrigin<out Operands> {
	readonly computed: Operands
}

/**
 * The origin of a computation by a scalar function the host does not evaluate (scalar/compute/registry.ts
 * computeSpecs, check false: quot, round, trunc, ceil, floor, gcd, lcm, power, sqrt, widthBucket, minScale,
 * cosineDistance and full text search's matches and ranks), and of a declared function's call (Fn.call), which PostgreSQL alone evaluates: a
 * ComputedOrigin of its operands, marked, so a term over it carries the mark through every
 * computation over it, and a domain predicate, a row check of a stored relation and a generated field, which the
 * host evaluates, refuse it (Hosted).
 */
export interface UnhostedOrigin<out Operands> extends ComputedOrigin<Operands> {
	readonly unhosted: true
}

/**
 * The origin of the value a domain's predicate judges (types/fields/constructors.ts DomainConstructor): one value of
 * the base, which no relation's field states and nothing binds. It is an origin of its own, never `unknown`, which a
 * union of origins absorbs, so a computation over it keeps every mark its other operands carry (UnhostedOrigin).
 */
export interface DomainValueOrigin {
	readonly domainValue: true
}

/** Whether an origin is, or computes over, an UnhostedOrigin, at any depth: true among its answers where it does. */
type ReadsUnhosted<O> =
	O extends UnhostedOrigin<unknown>
		? true
		: O extends ComputedOrigin<infer Operands>
			? ReadsUnhosted<Operands>
			: false

/** The origin of a computation's operand: a term's or a predicate's own, and a JavaScript value's LiteralOrigin. */
export type OperandOrigin<X> = X extends TermBase | PredicateBase ? OriginOfTerm<X> : LiteralOrigin

/**
 * Any term: the members every runtime term has. A term records its expression, its column and its SQL type, which no
 * predicate has (PredicateBase): it is never a predicate. Its JavaScript value is unknown, no constant's (Literal), but
 * where Type.literal states one.
 */
export interface TermBase extends Built, Domained<unknown>, Proving<Facts>, Languaged<unknown> {
	readonly expr: OpenExpr
	readonly column: Column<unknown>
	readonly sql: SqlTag
	readonly [literalValue]: unknown
}

/**
 * The phantom primitives every area threads: the public phantom types of scalar expressions and their supporting
 * types. Declare-only; brands carry no behavior. The vocabulary a Refusal names is the engine's own
 * (core/refusals.ts).
 *
 * Three phantoms ride on every scalar term:
 *
 * - T, the domain, is invariant: the host type the term meets columns, operands and joins at, the host type of its SQL
 *   type, which it states again as a carrier's domain (Domained). A domain and its bare base are incompatible in
 *   joins, comparisons and containments, and a covariant T would let inference widen `Term<Cents>` to `Term<bigint>`.
 * - P, the parameter map, is what the term needs bound before it can run: `unknown` for a variable or a constant,
 *   `{ account: Uuid }` for `param("account", uuid)`. Every combinator intersects the maps of its operands, so a
 *   rule's parameters are the union of the parameters its terms use. P is contravariant (ParamNeeds): a term that
 *   needs more is the wider type, so where TypeScript reduces a union of terms to its widest members (a conditional's
 *   branches, an array literal's elements) it keeps the one that needs more, and keeps both where neither needs all
 *   the other does, and a rule reads every parameter any branch may need. A position that takes a term whatever it
 *   needs states never, the widest map (ParamNeeds).
 * - O, the origin, says where a term came from: `Origin<"Task", "id", "task">` for `v(Task, "task").id`,
 *   `InputOrigin` for a parent variable inside `attach`, `ParamOrigin` for a parameter, `ConstantOrigin` for a typed
 *   constant, `LiteralOrigin` for a JavaScript value in a head, `ComputedOrigin` of the variables a scalar expression
 *   or a predicate reads, and `unknown` when nothing is known.
 *
 * None of the three is a runtime member. Every phantom of the type vocabulary rides under one declared symbol that no
 * runtime value holds, as an optional member (Phantom): a runtime value that has a type's real members has the type,
 * and the member's type keeps the variance, `Invariant<T>` for an invariant domain. The real members stay required: a
 * term's `expr`, its `column` (the conversion of a cell into V, which a head reads it with) and its SQL type `sql`,
 * which the scalar catalogue's and aggregate result types are read off; a predicate's `predicate` and `expr`. A phantom is read
 * through the bundle that holds it (TypeOfTerm, OriginOfTerm, ParamsOfTerm), never by inferring a term's parameters.
 *
 * A scalar term: a variable from `v`, a parameter, a constant, or a scalar expression. Its type is one descriptor,
 * the type-level mirror of the engine's ScalarType (ir/scalar.ts): T, its identity, every component the checker's
 * `compatible` reads (scalar/compute/types.ts): a domain's brand, a roster's (Rostered), a vector's dimensions, a
 * range's endpoint, and the facts its values are proved to have (F); Sql, its carrier's SQL type; and V, the values its
 * column delivers: T, but for a constant, whose own value it is (`X.handle("Published")` is a term of X's closed id whose
 * column delivers "Published"), and for a variable minted over a carrier whose values are narrower than its domain;
 * and L, its language, every value of its type, which a JavaScript value opposite it is one of (Languaged): V, but for
 * a constant and a variable minted over a constant's column, whose type has more values than they deliver. A refined
 * text's identity is text, which every pattern meets, and its language the pattern's (ArkRegex's inference, RegexInfer);
 * a uuid's identity and language are uuid_out's spelling (Uuid). Every position takes a term through one relation,
 * Meets, and a JavaScript value by the language of the term it stands opposite.
 */
export interface Term<
	in out T,
	in P = unknown,
	out O = unknown,
	out Sql extends SqlTag = SqlTag,
	out V = T,
	out F extends Facts = Facts,
	out L = V
>
	extends
		TermBase,
		Phantom<{ readonly type: Invariant<T>; readonly needs: ParamNeeds<P>; readonly origin: O }> {
	readonly [domain]: T
	readonly [proved]: F
	readonly [language]: L
	readonly column: Column<V>
	readonly sql: Sql
}

/**
 * The one relation a position takes a term by, as the engine's `meets` meets two types (scalar/compute/types.ts): a
 * term meets the type (T, Sql) when its identity is exactly T, invariantly, and its SQL type is Sql, whatever its values
 * and language (a roster's variable delivers its handles unbranded, and a refined text's its pattern's language); and
 * an exact value meets the plain integers or money of its family and they it, exactly (ExactFamily), which the engine
 * widens into the exact carrier. A binding, an operand, a scalar operand, a conditional's branch, a range operand, a
 * parent variable and a check's comparison each state the type they take through it, and a union's arms meet key by
 * key through it (ArmsMeet).
 */
export type Meets<T, Sql extends SqlTag> = InputTerm<T, never, unknown, Sql> | ExactFamily<T, Sql>

/** Whether A is B exactly: a plain number, bigint or Money, never a brand of one. */
type IsExactly<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false

/**
 * The terms of the other side of an exact family a type (T, Sql) meets: an exact integer the plain integers and they
 * it, exact money plain money and it exact money, as values, exactly; a domain meets no exact value without
 * Type.base.
 */
type ExactFamily<T, Sql extends SqlTag> = [Sql] extends ["exact integer"]
	? InputTerm<number, never, unknown, "int2" | "int4"> | InputTerm<bigint, never, unknown, "int8">
	: [Sql] extends ["exact money"]
		? InputTerm<Money, never, unknown, "money">
		: [Sql] extends ["int2" | "int4"]
			? IsExactly<T, number> extends true
				? InputTerm<bigint, never, unknown, "exact integer">
				: never
			: [Sql] extends ["int8"]
				? IsExactly<T, bigint> extends true
					? InputTerm<bigint, never, unknown, "exact integer">
					: never
				: [Sql] extends ["money"]
					? IsExactly<T, Money> extends true
						? InputTerm<Money, never, unknown, "exact money">
						: never
					: never

/**
 * A term in an input position: of type (T, Sql), its parameters P and origin O read off it, whatever values its column
 * delivers or language it admits, which are narrower than T for a roster's variable or a handle. Every parameter that
 * takes a term without returning its values is written through it, so none defaults them to T.
 */
export type InputTerm<T, P, O, Sql extends SqlTag> = Term<T, P, O, Sql, unknown, Facts, unknown>

/**
 * What a term's values are proved to have beside their type, each fact `true` where proved and `boolean` where it is
 * not, which says nothing of it: a domain's predicate or a literal's value proves them, and a partial operation
 * requires them. Facts itself, every fact `boolean`, is nothing proved, and a fact proved is a subtype of one not, so
 * more facts meet fewer; a record of facts proved is Facts & { readonly [K]: true }.
 */
export interface Facts {
	readonly nonzero: boolean
	readonly nonnegative: boolean
	readonly finite: boolean
}

/** A roster's identity in a domain: its closed relation's name, which tells two rosters of one member set apart. */
export type Rostered<Name extends string> = Brand.Brand<`roster ${Name}`>

/**
 * A variant's identity, its declared name, which its domain carries beside its values (types/fields/field.ts
 * VariantField), so two variants of one shape and two names never meet. Its name holds a space, which no domain's
 * declared name does, and begins with no `roster `, so no domain's brand and no roster's identity is it.
 */
export type Varianted<Name extends string> = Brand.Brand<`variant ${Name}`>

/**
 * The brand a closed id of an unordered roster (closed.unordered) carries beside its roster's identity: its codes are
 * history and no handle comes before another, so no ordered operation reads it (types/compute/scalar.ts HasNoOrder). Its
 * name holds a space, which no domain's declared name does, so no domain's brand is it, and begins with no
 * `roster `, so no roster's identity (Rostered) is it either.
 */
export type Unordered = Brand.Brand<"without order">

/**
 * The brand a closed id of a zone roster (closed.zones) carries beside its roster's identity and Unordered: its handles
 * are time zones, so Time.wall reads it as its zone, and a closed id of no zone roster lacks it. Its name holds a space
 * and begins with no `roster `, as Unordered's.
 */
export type Zoned = Brand.Brand<"time zone">

/**
 * The brands of a closed id of the roster Name whose order is O (ir/scalar.ts RosterOrder): its identity, Unordered
 * beside it where the roster is unordered, and Zoned beside both where it is a zone roster.
 */
export type RosterBrands<Name extends string, O> = [O] extends ["unordered"]
	? Rostered<Name> & Unordered
	: [O] extends ["zones"]
		? Rostered<Name> & Unordered & Zoned
		: Rostered<Name>

/**
 * What carries a column and a SQL type: a descriptor or a term, an entry of a heading's record of carriers, from which
 * variables are minted. A is the values its column delivers; D its domain, F its values' facts and L its language,
 * which it states.
 */
export interface Carrier<
	out A = unknown,
	out Sql extends SqlTag = SqlTag,
	out D = A,
	out F extends Facts = Facts,
	out L = A
>
	extends Domained<D>, Proving<F>, Languaged<L> {
	readonly column: Column<A>
	readonly sql: Sql
}

/**
 * A JavaScript value's stated domain in a head: its JavaScript default's domain W at SQL type S, which a union's arms
 * that deliver the key by a term retype (UnionHeading), as the checker types a bare head literal by its position.
 */
export interface Retyped<out W, out S extends SqlTag> {
	readonly [retyped]: readonly [W, S]
}

/** A heading's record of carriers: a relation's fields, a closed relation's id and payload, a query's head. */
export interface Carriers {
	readonly [key: string]: Carrier
}

/** What a heading of carriers C is: the record of carriers a source value holds. */
export interface Headed<out C> {
	readonly heading: C
}
/** The SQL type a carrier states, SqlTag where it states none more precise. */
type StatedSql<X> = X extends { readonly sql: infer S extends SqlTag } ? S : SqlTag

/** The domain a carrier states: a type's identity, or a JavaScript value's Retyped. */
type StatedDomain<X> = X extends Domained<infer D> ? D : never

/** Whether a carrier is a JavaScript value's, or a union's of such arms only, whose type its position decides. */
export type IsRetyped<X> = [StatedDomain<X>] extends [Retyped<unknown, SqlTag>] ? true : false

/**
 * A carrier's domain: the identity it states, or a JavaScript value's default (Retyped) where nothing typed it. Every
 * position reads a carrier's domain here, and a variable minted over the carrier has it.
 */
export type DomainOf<X> = IsRetyped<X> extends true ? DefaultOf<StatedDomain<X>> : StatedDomain<X>
type DefaultOf<D> = D extends Retyped<infer W, SqlTag> ? W : never

/** A carrier's SQL type: the one it states, or a JavaScript value's default where nothing typed it. */
export type SqlOfCarrier<X> =
	IsRetyped<X> extends true ? DefaultSqlOf<StatedDomain<X>> : StatedSql<X>
type DefaultSqlOf<D> = D extends Retyped<unknown, infer S> ? S : never

/** The facts a carrier's or a term's values are proved to have: none where it states none. */
export type FactsOf<X> = X extends Proving<infer F extends Facts> ? F : Facts

declare const declares: unique symbol

/**
 * A fact a domain declares of its values, one of its `proves`, as its domain carries it: the domain's type is the
 * domain with its declaration, so a value of it has the fact wherever it is read, a column of a query's heading among
 * them (ColumnFacts). A declared domain holds one per declared fact, as a brand holds one per name, so a domain over
 * a domain holds every level's, and BaseOf strips them whole.
 */
export interface Declares<in out K extends keyof Facts> {
	readonly [declares]: { readonly [P in K]: K }
}
/** The facts a domain's domains declare, each fact a key; never for a domain of no domain that declares one. */
type DeclaredKeys<D> = D extends { readonly [declares]: infer M } ? keyof M & keyof Facts : never
/** One Declares per fact, intersected, as a declared domain holds them. */
export type DeclaresAll<K extends keyof Facts> = UnionToIntersection<{ [F in K]: Declares<F> }[K]>
/** The facts a domain's domains declare, as facts: none, Facts, where none declares any. */
export type DeclaredOf<D> = [DeclaredKeys<D>] extends [never]
	? Facts
	: Facts & { readonly [F in DeclaredKeys<D>]: true }

/**
 * The facts a column of a query's heading carries, as a variable minted over it reads them: its type's (DeclaredOf),
 * whatever the head term that delivers it proved, since a value read back from a column has exactly the facts its type
 * declares, as the engine reads a heading column's facts off its type. A term, an aggregate and a producer are such a
 * column; a relation's, a relation parameter's or a recursive row's descriptor states its own.
 */
export type ColumnFacts<X> = X extends
	| TermBase
	| { readonly aggregate: unknown }
	| { readonly produces: unknown }
	? DeclaredOf<DomainOf<X>>
	: FactsOf<X>

/**
 * A carrier's or a term's language, the one it states: every value of its type, which a JavaScript value standing at
 * the carrier, or opposite the term or a variable minted over the carrier, is one of. A JavaScript value's is its
 * default type's.
 */
export type LanguageOf<X> = X extends Languaged<infer L> ? L : never

/**
 * The heading of a union of arms, C the union of the arms' records of carriers: each key of any arm, carried by the
 * union of the arms' columns that have it, of the domain, SQL type and language the arms that deliver it by a term
 * state, a JavaScript value taking theirs (Retyped), as the checker retypes a bare head literal by its position; a key
 * only JavaScript values deliver keeps their defaults. A JavaScript value outside the typed arms' language widens the
 * key's language to its default's, as the checker's common type widens a refined text to text. A key's facts are its
 * column type's (ColumnFacts): what the domain of the type its typed arms meet at declares, a JavaScript value's arm
 * included.
 *
 * C holds every arm's own record, never the heading of a union before it: a union of n arms reads each arm's carrier
 * once at each key, in one mapped type, so no read of a key walks the arms it was built from one union at a time. A
 * further arm joins the arms a union holds (UnionArmsOf), so a chain of rules keeps C flat.
 */
export type UnionHeading<C> = {
	readonly [K in KeyOfAnyArm<C>]: ConstantsAt<C, K> &
		([TypedAt<C, K>] extends [never]
			? Carrier<CarriedAt<C, K>, SqlAt<C, K>, StatedAt<C, K>, FactsAt<C, K>, LanguageAt<C, K>>
			: Carrier<
					CarriedAt<C, K>,
					TypedSqlAt<C, K>,
					TypedAt<C, K>,
					DeclaredOf<TypedAt<C, K>>,
					TypedLanguageAt<C, K> | WidenedLanguageAt<C, K, TypedLanguageAt<C, K>>
				>)
}

/**
 * The arms' records of carriers a heading H unites: a union heading's own arms, read off its type argument (the checker
 * infers C from an instantiation of UnionHeading by its alias, never by reading H's keys), and any other heading as the
 * one arm it is. A union heading met where its alias is gone reads as one arm, whose carriers are the arms' united
 * carriers, which a further union reads exactly as it reads the arms.
 */
export type UnionArmsOf<H> = H extends UnionHeading<infer C> ? (unknown extends C ? H : C) : H

/** A key of any arm of the union C, each arm's own. */
type KeyOfAnyArm<C> = C extends unknown ? keyof C : never

/**
 * What a union carrier states when every arm holds a constant at its key: the constants' values, which tell the arms
 * apart (a discriminant, query.ts ArmsMeet).
 */
interface Constants<out V> {
	readonly [constants]: V
}
/** The constants of the arms C at K, where every arm holds one there; unknown, no constant, otherwise. */
type ConstantsAt<C, K> = true extends (
	C extends unknown ? ([ConstantValuesAt<C, K>] extends [never] ? true : false) : never
)
	? unknown
	: Constants<ConstantValuesAt<C, K>>
/** The constants each arm of C holds at K, an arm that holds none, or lacks K, adding none. */
type ConstantValuesAt<X, K> = X extends unknown
	? K extends keyof X
		? ConstantValuesOf<X[K]>
		: never
	: never
/**
 * The values a carrier holds as a constant in every arm: a JavaScript value's, a typed constant's, a union's whose arms
 * all hold one; never for any other carrier.
 */
export type ConstantValuesOf<X> =
	IsRetyped<X> extends true
		? FieldHost<X>
		: [OriginOfTerm<X>] extends [ConstantOrigin]
			? ValueOfTerm<X>
			: X extends Constants<infer V>
				? unknown extends V
					? never
					: V
				: never
type CarriedAt<X, K> = X extends unknown ? (K extends keyof X ? FieldHost<X[K]> : never) : never
type SqlAt<X, K> = X extends unknown ? (K extends keyof X ? StatedSql<X[K]> : never) : never
type StatedAt<X, K> = X extends unknown ? (K extends keyof X ? StatedDomain<X[K]> : never) : never
type FactsAt<X, K> = X extends unknown ? (K extends keyof X ? ColumnFacts<X[K]> : never) : never
type LanguageAt<X, K> = X extends unknown ? (K extends keyof X ? LanguageOf<X[K]> : never) : never
type TypedAt<X, K> = X extends unknown
	? K extends keyof X
		? IsRetyped<X[K]> extends true
			? never
			: StatedDomain<X[K]>
		: never
	: never
type TypedSqlAt<X, K> = X extends unknown
	? K extends keyof X
		? IsRetyped<X[K]> extends true
			? never
			: StatedSql<X[K]>
		: never
	: never
type TypedLanguageAt<X, K> = X extends unknown
	? K extends keyof X
		? IsRetyped<X[K]> extends true
			? never
			: LanguageOf<X[K]>
		: never
	: never
/**
 * A JavaScript value's arm at a key typed arms of language L deliver: nothing when its value is of L, the type the
 * checker gives it, else its default's language, which the key's common type then holds.
 */
type WidenedLanguageAt<X, K, L> = X extends unknown
	? K extends keyof X
		? IsRetyped<X[K]> extends true
			? [FieldHost<X[K]>] extends [BaseOf<L>]
				? never
				: LanguageOf<X[K]>
			: never
		: never
	: never

/**
 * The record of terms schema/record.ts's mint makes over carriers F: each key's term of its carrier's domain and SQL
 * type (DomainOf, SqlOfCarrier), whose column delivers its carrier's values, whose values have its column's facts
 * (ColumnFacts) and whose language is its, its origin read from Origins, a phantom. A key's term is a Term whatever its
 * carrier, so a carrier a generic source reads off itself (query/terms.ts ShownHeadingOf) mints a term of that carrier,
 * resolved at each instantiation; a key carried by nothing, a head entry find refused (query/terms.ts HeadTerms), mints
 * a term of never, of no type, which the refusal at the head names first.
 */
export type Minted<F, Origins> = {
	readonly [K in keyof F]: Term<
		DomainOf<F[K]>,
		unknown,
		K extends keyof Origins ? Origins[K] : unknown,
		SqlOfCarrier<F[K]> & SqlTag,
		FieldHost<F[K]>,
		ColumnFacts<F[K]>,
		LanguageOf<F[K]>
	>
}

/**
 * A boolean term, which stands wherever a predicate does and holds there where its value is true: `r.where(flag)`,
 * `Logic.not(flag)` where it fails (scalar/compute/term.ts heldPredicate), never its comparison with a literal.
 */
export type BooleanTerm = Meets<boolean, "bool">

/** What a predicate position takes: a predicate, or a boolean term (BooleanTerm). */
export type PredicateLike = Predicate<never> | BooleanTerm

/** Any predicate: the members every runtime predicate has. */
export interface PredicateBase extends Built {
	readonly predicate: true
	readonly expr: OpenExpr
}

/**
 * Whether a predicate holds a relational negation, r.not, as a rule-level filter: one of a rule's filters, alone or
 * inside a conjunction that stands there (check/scan.ts splitWhere), whose absences the rule states (evidence/evidence.ts
 * MustAbsent). r.not holds one (true), and a conjunction where some conjunct does (NegatesIn); inside a disjunction, a
 * negation or a scalar expression it is its existence's mark negated, which states nothing.
 */
export interface Negating<out B extends boolean> extends Built {
	readonly [phantom]: { readonly negates: B }
}
/** Whether some predicate of Ps holds a relational negation, as the conjunction of them does. */
export type NegatesIn<Ps> = Negating<
	Ps extends ReadonlyArray<infer X> ? (true extends HoldsNegation<X> ? true : false) : false
>
/**
 * Whether a predicate, or some member of a union of predicates, holds a relational negation: its phantom states it, as
 * Negating<true> does. A predicate whose phantom states nothing of it, a PredicateBase among them, holds none.
 */
export type HoldsNegation<X> =
	X extends Phantom<infer B> ? (B extends { readonly negates: true } ? true : false) : false
/**
 * A non-null SQL Boolean expression, the parameters it needs, and its origin: a comparison, a connective or a range
 * predicate is a computation over its operands (ComputedOrigin), and a relational negation, which reads a relation,
 * has the unknown origin.
 */
export interface Predicate<in P = unknown, out O = unknown>
	extends PredicateBase, Phantom<{ readonly needs: ParamNeeds<P>; readonly origin: O }> {}

/**
 * Anything `match` consumes. SP is what the source contributes to the parameters of a rule that
 * matches it: a relation parameter contributes its own name, a bound query the parameters its bindings use.
 */
export interface Source<out Head, out SP = unknown> extends Built {
	readonly [phantom]: { readonly heading: Head; readonly sourceParams: SP }
}

/**
 * A source written over schema S: a query, a bound import, or an interior stage. It carries S invariantly, like
 * Query, so a rule matches it only where S is one of the rule's levels, and a derived definition cannot read its own
 * level through an imported query. Relation parameters, deltas and a recursive query's self are local
 * to the rule that receives them and carry no schema.
 */
export interface SchemaSource<in out S, out Head, out SP = unknown> extends Built {
	readonly [phantom]: {
		readonly heading: Head
		readonly sourceParams: SP
		readonly schema: Invariant<S>
	}
}

/**
 * What a query read by another must be: one whose parameters are all bound. A query of no parameters is one, and so is
 * a bound import, `Q.bind({ ... })`, whose bind map binds every one of them (Query.bind's BindingsFor). The engine
 * binds an imported query's parameters by its bind map alone (check/checker.ts #resolveParam), never by name from
 * the importing rule's, so a query of parameters passed unbound is refused wherever it stands for rows: where a rule
 * matches it (types/query/rule.ts MatchCheck), where a call passes it as rows (types/compute/call.ts ExactCallArgs), and
 * where a bind map binds it to an import's relation parameter (types/query/query.ts RelationTerm). Any other value, a
 * term among them, carries no parameter map of its own, and is no query this rule reads.
 */
export type RequireBound<R> =
	R extends Phantom<{ readonly params: infer QP }>
		? [keyof QP] extends [never]
			? unknown
			: Refusal<"bind the query's parameters before matching it or passing it as rows: Q.bind({ ... })">
		: unknown

/** A primitive JavaScript value: a string, a number, a bigint or a boolean. */
export type Literal = string | number | bigint | boolean

/**
 * Flattens an intersection for display and for exact comparisons. It and the type operators after it are shallow: no
 * recursion over the schema graph.
 */
export type Simplify<T> = { readonly [K in keyof T]: T[K] }

/**
 * Whether X is none. A test of a part read from S is written as this alias over the part, never as a tuple of it,
 * `[Part<S, R>] extends [never]`: a tuple whose element is an alias is a type reference the checker defers, holding the
 * aliases' arguments, S among them, and it instantiates that reference again, permissively and restrictively, at each
 * test it resolves, walking every relation and statement of S each time. Here the tuple holds X alone. It answers
 * as the tuple does for every type X is instantiated with, but over a type parameter still free the checker may decide
 * the tuple's test where it defers this one (world.ts WorkloadsOver, over a login built from its own role in a generic
 * helper, decides boxed and refuses through this alias), so a test moves here where its cost is measured, one by one.
 */
export type IsNone<X> = [X] extends [never] ? true : false

/**
 * Whether a string type is one finite literal: no union of names, and no wider string (string itself, or a template
 * with a string hole), whose record type is an index signature that a record of never-valued keys already satisfies.
 */
export type IsOneLiteral<N> = [N] extends [never]
	? false
	: [N] extends [UnionToIntersection<N>]
		? N extends string
			? Readonly<Record<string, never>> extends Record<N, true>
				? false
				: true
			: false
		: false

/** The positions a list's type fixes, each a numeric key: an element of a rest of unknown length has none. */
type Positions<K> = keyof K & `${number}`

/**
 * Under each name of a list that is one literal (IsOneLiteral), the positions it stands at: one, or a union of several.
 * A widened name, or a union of names, which may be any one of them, stands under none.
 */
type PositionsByName<K> = {
	readonly [I in Positions<K> as IsOneLiteral<K[I]> extends true ? K[I] & string : never]: I
}

/** The names standing at more than one position: those whose positions are a union. */
type NamedTwice<P> = {
	[N in keyof P]-?: [P[N]] extends [UnionToIntersection<P[N]>] ? never : N
}[keyof P]

/**
 * Whether a list holds a name at more than one position: the one distinctness kernel of a key's fields, a roster's and
 * a set's handles, a side's terms and a role's write list, each refusing where it is true. A repeat its type does not
 * show, at a widened name, a union of names or in a rest of unknown length, is none here. One mapped pass places each
 * name under its positions and one reads them back, so a list of n names costs n at any length, with no recursion to
 * run out of depth. A family reads it as `Repeats<K> extends true`, the form a builder's declared generic signature
 * relates to its implementation's through (Bit.of).
 */
export type Repeats<K> = [NamedTwice<PositionsByName<K>>] extends [never] ? false : true

/**
 * A literal name N as a declared name keeps it, refused where it breaks the rule's characters: ASCII letters, digits
 * and underscores, a letter first (core/identity.ts parseNameCharacters), forever.
 */
export type DeclaredName<N extends string> =
	IsDeclaredName<N> extends true
		? unknown
		: Refusal<"a declared name: ASCII letters, digits and underscores, a letter first">
type IsDeclaredName<N extends string> = N extends `${infer First}${infer Rest}`
	? First extends NameLetter
		? NameTail<Rest>
		: false
	: false
type NameTail<S extends string> = S extends `${infer C}${infer Rest}`
	? C extends NameLetter | NameDigit | "_"
		? NameTail<Rest>
		: false
	: true
type LowerLetter =
	| "a"
	| "b"
	| "c"
	| "d"
	| "e"
	| "f"
	| "g"
	| "h"
	| "i"
	| "j"
	| "k"
	| "l"
	| "m"
	| "n"
	| "o"
	| "p"
	| "q"
	| "r"
	| "s"
	| "t"
	| "u"
	| "v"
	| "w"
	| "x"
	| "y"
	| "z"
type NameLetter = LowerLetter | Uppercase<LowerLetter>
type NameDigit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"

/**
 * What a term, predicate, aggregate or producer needs bound before it runs, its parameter map P, as its phantom carries
 * it: contravariantly, so a value that needs more parameters is the wider type and one that needs none, P unknown, the
 * narrowest. TypeScript reduces a union to its widest members where it infers one from several values (a conditional's
 * branches, an array literal's elements), so the branch that needs more survives the reduction and neither of two
 * branches that need different parameters is dropped: a rule's parameters hold every one any branch may need. A
 * position that takes a value whatever parameters it needs states P never, the widest map: Meets, a where's predicates,
 * a head's aggregates and producers.
 */
export type ParamNeeds<P> = (bound: P) => void

/**
 * A parameter map as one contribution to a union fold (UnionToIntersection): never when it needs no parameter. A map
 * that needs none is unknown, the identity of intersection, and in a union unknown absorbs every other member, so a
 * fold over contributions drops it before it can erase its neighbours' parameters.
 */
export type ParamsContribution<P> = unknown extends P ? never : P

export type UnionToIntersection<U> = (U extends unknown ? (u: U) => void : never) extends (
	i: infer I
) => void
	? I
	: never

/**
 * Strips a domain's identity and the facts its domain declares (Declares), and a host type's consumer marks
 * (core/brand.ts Marked): a domain contributes its base, as a domain and as a host value alike. The spelling
 * `E extends infer B & Brand.Brand<any> ? B : E` resolves to E itself in TypeScript; Brand.Brand.Unbranded, which
 * removes the brands it rebuilds from E's own keys, is the working spelling of the same intent, and Unmarked and
 * Undeclared remove the marks and the declarations the same way.
 */
export type BaseOf<E> = Undeclared<
	E extends HostMark<symbol> ? Unbranded<Unmarked<E>> : Unbranded<E>
>

/** A type without its domains' identities, the Effect brands of their names (Brand.Brand.Unbranded). */
type Unbranded<E> =
	E extends Brand.Brand<infer K> ? (K extends string ? Brand.Brand.Unbranded<E> : E) : E

/**
 * A host type without its consumer marks (core/brand.ts HostMark): each mark rebuilt from the type's own keys, one per
 * key, as the type holds them, and removed; a type no consumer marks is itself. A minted value keeps its literal type
 * under its marks, `0n & HostMark<K>`, so unmarked it is the literal its mint was given.
 */
export type Unmarked<E> = [HostKeysOf<E>] extends [never]
	? E
	: E extends (infer U) & HostMarksOf<E>
		? U
		: E

/** The marks of a host type's keys, each its own HostMark, as a host type over another host type holds them. */
type HostMarksOf<E> = UnionToIntersection<
	HostKeysOf<E> extends infer K ? (K extends symbol ? HostMark<K> : never) : never
>
type Undeclared<E> = [DeclaredKeys<E>] extends [never]
	? E
	: E extends (infer U) & DeclaresAll<DeclaredKeys<E>>
		? U
		: E

/**
 * The brands a domain's roster gives it (RosterBrands), each a name that holds a space, which no domain's declared
 * name does: what a domain's base carrier keeps beside its domains stripped (BaseOf), as a containment pairs it
 * (scalar/compute/types.ts sameCarrier), so a closed id of one roster never meets another's.
 */
/**
 * Whether two terms, of domains D and E and SQL types S and F, are of one base carrier (scalar/compute/types.ts
 * sameCarrier): one BaseOf, one roster's brands (RosterKeysOf) and one SQL type, either domain's domains refining it.
 */
export type OneBaseCarrier<D, S, E, F> = [readonly [BaseOf<D>, RosterKeysOf<D>, S]] extends [
	readonly [BaseOf<E>, RosterKeysOf<E>, F]
]
	? [readonly [BaseOf<E>, RosterKeysOf<E>, F]] extends [readonly [BaseOf<D>, RosterKeysOf<D>, S]]
		? true
		: false
	: false

export type RosterKeysOf<D> =
	D extends Brand.Brand<infer K> ? Extract<K, `${string} ${string}`> : never

/**
 * The parts of a term, read from its phantom bundle: its domain, TypeOfTerm. ParamsOfTerm reads the parameter map of
 * anything that carries one: a term, a predicate, an aggregate, a producer, a query or a ChangeSet.
 */
export type TypeOfTerm<X> =
	X extends Phantom<infer B> ? (B extends { readonly type: Invariant<infer T> } ? T : never) : never
/** The values a term's column delivers: its domain, but a constant's own value. */
export type ValueOfTerm<X> = X extends { readonly column: Column<infer V> } ? V : never
/** The SQL type of a term: its `sql` member's type. */
export type SqlOfTerm<X> = X extends TermBase ? X["sql"] : SqlTag
export type ParamsOfTerm<X> = UnionToIntersection<
	X extends unknown ? ParamsContribution<ParamsOfOne<X>> : never
>
/**
 * The parameters one value needs: a term's, predicate's, aggregate's or producer's, read off the contravariant phantom
 * it needs them through (ParamNeeds), a query's, ordered query's, finished arm's or ChangeSet's, read off the map it
 * carries, or a bound import's or a call's, the parameters its bind map or its arguments need (BundleParams).
 * ParamsOfTerm folds a union of values, either of which may be the one that runs, by intersecting what each needs, as a
 * contravariant inference does, so a JavaScript value or a parameterless term beside a parameter never erases the
 * parameter.
 */
type ParamsOfOne<X> =
	X extends Phantom<{ readonly needs: ParamNeeds<infer P> }>
		? P
		: X extends Phantom<{ readonly params: infer P }>
			? P
			: X extends Phantom<infer B>
				? BundleParams<B>
				: unknown

/**
 * The parameters a phantom bundle B states, each shape of a bundle that is a union of shapes its own, each member read
 * by its key, never by a test of the bundle, which holds a query's schema: the map its `needs` member needs (ParamNeeds),
 * else the map its `params` member carries, else what its `sourceParams` member contributes to a rule that matches it,
 * which a source that is no query carries alone: a bound import the parameters its bind map needs, a call those its
 * arguments need, an interior stage those of its rule, a relation parameter its own name. Every reader of a value's
 * parameters reads its bundle here: ParamsOfOne where neither member is the whole bundle's, query.ts ParamsOf and
 * live/program.ts ProgramParams.
 */
export type BundleParams<B> = B extends unknown
	? "needs" extends keyof B
		? [B["needs" & keyof B]] extends [ParamNeeds<infer P>]
			? P
			: BundleMap<B>
		: BundleMap<B>
	: never
type BundleMap<B> = "params" extends keyof B
	? B["params" & keyof B]
	: "sourceParams" extends keyof B
		? B["sourceParams" & keyof B]
		: unknown

/**
 * The parameters the terms of a record need, each term's own (ParamsOfTerm) folded as a contribution
 * (ParamsContribution), so a term that needs none never erases another's: a match's bindings and a head's terms, a
 * union-to-intersection over the record's own values, never over the schema.
 */
export type ParamsOfValues<R> = UnionToIntersection<
	{ [K in keyof R]-?: ParamsContribution<ParamsOfTerm<R[K]>> }[keyof R]
>

/**
 * The parameters the values of a bind map leave to whoever binds it, folded as ParamsOfValues folds a record's: a
 * source's, what it contributes to a rule that matches it, read first, as a bind map's values mostly are sources (a
 * bound query those its own bind map needs, a relation parameter its own name, a call's rows those its arguments need);
 * any other value's own (ParamsOfTerm). A query contributes none there, and its own parameters are refused unbound
 * wherever a bind map takes it (RequireBound): an import's bind map (types/query/query.ts Query.bind) and a call's
 * arguments (types/compute/call.ts) alike.
 */
export type BindMapParams<B> = UnionToIntersection<
	{
		[K in keyof B]-?: ParamsContribution<
			B[K] extends Phantom<{ readonly sourceParams: infer SP }> ? SP : ParamsOfTerm<B[K]>
		>
	}[keyof B]
>

export type OriginOfTerm<X> =
	X extends Phantom<infer B> ? (B extends { readonly origin: infer O } ? O : unknown) : unknown

/** Whether X carries an origin phantom: a term or a predicate does, a literal does not. */
export type HasOrigin<X> =
	X extends Phantom<infer B> ? (B extends { readonly origin: unknown } ? true : false) : false

/**
 * Whether X is an input whose value is supplied apart from the data, a parameter or a JavaScript value in a head:
 * evidence reads neither as a field (evidence/evidence.ts Sym).
 */
export type IsInputValue<X> =
	HasOrigin<X> extends true
		? [OriginOfTerm<X>] extends [ParamOrigin | LiteralOrigin]
			? true
			: false
		: false

/**
 * The intersection of the parameter maps of a list of terms, predicates, aggregates or producers: every one any of them
 * may use. A fold over a tuple's leading positions, then the members of what remains, a spread array of unknown length
 * or a list led by one, each of which may be one that runs, so each member's parameters are required (ParamsOfTerm), as
 * a fixed position's are; never a union-to-intersection over a tuple's positions at once, so `unknown` members never
 * absorb their neighbours.
 */
export type ParamsOfEach<Xs> = Xs extends readonly [infer H, ...infer Rest]
	? ParamsOfTerm<H> & ParamsOfEach<Rest>
	: Xs extends ReadonlyArray<infer X>
		? ParamsOfTerm<X>
		: unknown

/**
 * A scalar parameter's entry in a parameter map, `kind` scalar: the type `param(name, descriptor)` declared it at, the
 * descriptor's domain D, the identity a term binding it meets (Meets), its SQL type Sql, and its language L, every
 * value of its type, which a JavaScript value binding it and the argument a caller passes for it are one of. Two uses
 * of one name intersect: their languages intersect, two SQL types leave the entry never, which no argument satisfies,
 * and so does a relation parameter of the name (RelationParamType), whose kind is another. A phantom: no runtime value
 * has this type, and a caller passes the language's value (ParamArg).
 */
export interface ParamType<in out D, out Sql extends SqlTag, out L = D> {
	readonly kind: "scalar"
	readonly domain: Invariant<D>
	readonly sql: Sql
	readonly language: L
}

/**
 * A relation parameter's entry in a parameter map, `kind` relation, `r.relation(name, heading)`'s: its rows Row, held
 * invariantly, so two uses of one name at two headings meet no argument (ArgumentOf), and a scalar parameter of the
 * name, whose kind is another, leaves the entry never. A phantom, as ParamType is.
 */
export interface RelationParamType<in out Row> {
	readonly kind: "relation"
	readonly rows: Invariant<Row>
}

/**
 * What a caller passes for a parameter map's entry: a scalar parameter's language; a relation parameter's facts, an
 * array of its rows or a Stream of them with no error or requirement channel, where every use of the name states one
 * heading, and never where two do, whose entry no one Row is exactly (an intersection of two invariant rows).
 */
export type ArgumentOf<X> = X extends { readonly kind: "scalar"; readonly language: infer L }
	? L
	: X extends RelationParamType<infer Row>
		? [RelationParamType<Row>] extends [X]
			? ReadonlyArray<Row> | Stream.Stream<Row>
			: never
		: never

/**
 * A scalar's host value that is no record: a text, a number, an exact number or an amount, a vector, bytes (a digest's
 * 32 among them) or a set of a roster's handles. A domain over one is one of these under its marks (BaseOf). A variant's
 * tagged record and a range's endpoints are the scalar host values that are records.
 */
export type HostScalar =
	| string
	| number
	| bigint
	| boolean
	| Numeric
	| Money
	| Vector
	| Uint8Array
	| ReadonlySet<string>

/**
 * A value a parameter may hold: a scalar parameter's host value (HostScalar, a domain over one, a closed handle, a
 * variant's tagged record or a range), or a relation parameter's facts, an array or a Stream with no error or
 * requirement channel. Every argument a ParamsOf map's entries take is one of these, so every ParamArg is.
 */
export type ParamValue =
	| HostScalar
	| VariantValue
	| RangeValue<number>
	| RangeValue<bigint>
	| ReadonlyArray<unknown>
	| Stream.Stream<unknown>

/** A program's parameter values by name, as the runtime takes them from the typed Db boundary. */
export interface ParamMap {
	readonly [name: string]: ParamValue
}

/**
 * The argument of a parameter map that names no parameter, a parameterless program's or ChangeSet's: an object with no
 * key. Such a map is `unknown`, the identity of the intersection parameter maps accumulate by, which every value is
 * assignable to, and an argument mapped over its keys would be `{}`, which every value but null and undefined is
 * assignable to; this one refuses `42`, `"x"`, `[1]` and `{ extra: 1 }`, as the runtime refuses a value that is no record
 * and a key that names no parameter, and admits `{}`.
 */
export type NoParamsArg = { readonly [key: string]: never }

/**
 * The argument a program's parameter map P is bound with: under every parameter's name its argument (ArgumentOf), which
 * every call states, a scalar parameter's value of its language and a relation parameter's facts, `[]` for none (the
 * runtime refuses a parameter left out, adapter/reader/params.ts readParams); a parameterless program's, NoParamsArg,
 * so `42`, `"x"`, `[1]` and `{ extra: 1 }` are refused as an extra key is refused for a program that has parameters.
 * Each argument is a ParamValue, which the last member states by construction, so the runtime takes every argument as a
 * ParamMap: a Stream relation parameter is a Stream with no error or requirement because the program's type says so,
 * never because a run-time check claims it.
 */
export type ParamArg<P> = [keyof P] extends [never]
	? NoParamsArg
	: { readonly [K in keyof P]: ArgumentOf<P[K]> } & { readonly [K in keyof P]: ParamValue }

/**
 * Whether a parameter argument A names only the parameters of its program's map P: the runtime reads a parameter map
 * by its program's declared names and refuses any other key (adapter/reader/params.ts readParams), so the types refuse
 * one for every argument, a variable of a wider type as well as a literal, where an excess-property check reaches a
 * literal alone. A is the argument's own type, inferred apart from P; one that is no object is no map, which ParamArg
 * refuses by itself.
 */
export type OnlyParams<A, P> = [A] extends [object]
	? [Exclude<NamedKeys<A>, keyof P>] extends [never]
		? unknown
		: Refusal<"a parameter map names only its program's parameters">
	: unknown

/**
 * The keys a type names, its index signatures left out: a map typed by an index signature names no key the runtime
 * could meet beyond what ParamArg admits at that signature (a parameterless program's `{ readonly [key: string]: never }`
 * holds no key at all), so only a named key can be one outside the program's parameters.
 */
type NamedKeys<A> = keyof {
	readonly [
		K in keyof A as string extends K
			? never
			: number extends K
				? never
				: symbol extends K
					? never
					: K
	]: A[K]
}

/**
 * A predicate that reads no parameter: a row check and a domain predicate are part of the schema, evaluated by
 * PostgreSQL with nothing bound. Predicate is covariant in P, so `Predicate` alone would admit a predicate that
 * needs parameters; the callback's own predicate type is read and refused instead.
 */
export type Parameterless<X> = [keyof ParamsOfTerm<X>] extends [never]
	? unknown
	: Refusal<"a schema predicate reads no parameter">

/**
 * A term or predicate the host evaluates: a domain predicate, a row check of a stored relation and a generated field
 * are evaluated on the host for the DomainLiteral check and the fill (scalar/compute/typing.ts compute), which admits
 * no scalar function computeSpecs marks check false, so a term computed by one anywhere inside (UnhostedOrigin) is
 * refused; a query, a selection and a derived relation's check read it in SQL.
 */
export type Hosted<X> =
	true extends ReadsUnhosted<OriginOfTerm<X>>
		? Refusal<"an operation the host evaluates: a domain predicate, a row check and a generated field compute no quot, round, trunc, ceil, floor, gcd, lcm, power, sqrt, widthBucket, minScale, cosineDistance, textMatches, textRank or textRankCd, and call no declared function">
		: unknown

/**
 * An invariant phantom: `Invariant<A>` is assignable to `Invariant<B>` exactly when A and B are mutually assignable.
 * TypeScript measures the variance of `(value: A) => A` reliably, so the check is by type argument, not structure.
 */
export type Invariant<A> = (value: A) => A

/**
 * A value's phantom, read by key: its bundle, without the `undefined` its optional member admits. A reader asks
 * whether the key is among the value's keys first: a value without it is never indexed by it, since an indexable value
 * indexed by never is its element. Reading the bundle by key never tests the value, which a match of
 * `Phantom<infer B>` does, binding the bundle and instantiating it again, whole, in the branch that reads it.
 */
export type PhantomOf<M> = NonNullable<M[typeof phantom & keyof M]>

/**
 * Readable type errors: an argument intersected with a Refusal names what is wrong instead of exposing a large
 * conditional reduction.
 */
export interface Refusal<Message extends Refused> {
	readonly "grizzle type error": Message
}

/**
 * A list or record a builder captures, refused where a member is typed `any`: an array's elements, a record's values.
 * `any` is assignable to and from every type, so a schema whose statements or relations, a role whose entries or lists,
 * a login whose roles or workloads, or a workload whose programs read as `any` passes every check that reads them,
 * far from the call: a schema's insert types lose each family's nesting, its keys and laws read nothing. A library
 * overload that gives up typing yields one, such as `Object.values` over a union of records, typed `any[]`. An argument
 * typed `any` whole is TypeScript's own opt-out: it is assignable to any refusal at its own parameter, and a refusal at
 * another would stand in every generic caller that forwards a checked argument, where TypeScript reads a type parameter
 * as `any` and cannot prove it none.
 */
export type MembersTyped<C> = symbol extends keyof MemberOf<C>
	? 0 extends 1 & MemberOf<C>
		? Refusal<"a member typed any, which every check admits: type each member of the list or record">
		: unknown
	: unknown

/**
 * The members of a list or record: an array's elements, a record's values. An array's are read by index, not inferred:
 * inferring the element walks every member into it, each role and workload of a login's lists among them, 150
 * instantiations a login (test/types/schema/budget/login-lists.ts). MembersTyped reads a member's keys before it tests
 * the member: `any`'s keys are every symbol, and a member whose keys are not, a query among them, is no `any`, so a
 * query is never an operand of the test, which would instantiate it whole, its schema with it.
 */
type MemberOf<C> = C extends ReadonlyArray<unknown> ? C[number] : C[keyof C]
