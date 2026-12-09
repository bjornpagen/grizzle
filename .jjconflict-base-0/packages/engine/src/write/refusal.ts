import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { resultTextCasts } from "#compiler/codec/scalar.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { ConstraintName, EntryName, LawId, StoredRelationName } from "#compiler/core/ids.ts"
import { type Sqlstate, sqlstates } from "#compiler/core/sqlstate.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { BreachGuard, DeliveredBreach, Guarded } from "#compiler/lower/conservative/types.ts"
import { changeTag, type ConcurrentChangeTag, keyTag } from "#compiler/runtime/write/refusal.ts"
import { noAdvice } from "#compiler/sql/advice.ts"
import type {
	CreateFunction,
	QualifiedFunctionRef,
	Expr,
	FromItem,
	FunctionName,
	FunctionParam,
	OperandCore,
	Revoke,
	Select
} from "#compiler/sql/ast.ts"
import {
	asc,
	binary,
	call,
	cast,
	col,
	core,
	cte,
	cteRef,
	lit,
	notExists,
	proved,
	qualifiedCall,
	select,
	simpleSelect,
	tableCol,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { internal, type NameSupply } from "#compiler/sql/naming.ts"

/** The installed refusal function of a schema, `<schema>.<refuse>(text, text, text) RETURNS boolean`: a function every
 * role executes (physical/ddl/roles.ts addWorlds), a write statement's refusals, a context source's (sql/print.ts
 * contextClaims) and a read-back's check of what it delivers (lower/conservative/deliver.ts checkedAttachment). It raises its arguments, the SQLSTATE, the constraint name and the DETAIL, and never returns; it
 * reads and writes nothing, so its header, the one every installed function has (`CreateFunction`), confers nothing,
 * and it is PARALLEL SAFE, so a statement that reads the claims still plans in parallel. It is VOLATILE: PostgreSQL
 * pulls up no subquery whose outputs call it, so a declared function's call, whose NULL value it refuses, is evaluated
 * where the subquery that calls it reads its rows, once for each of them (ir/expr.ts evaluatesCall). It has one name
 * and is replaced in place when its body changes. */
export const refusalFunctionName: string = identifierOf(identity.refusal())
const refusalParams: ReadonlyArray<FunctionParam> = [
	{ name: "state", type: types.text },
	{ name: "constraint_name", type: types.text },
	{ name: "detail", type: types.text }
]

export const refusalFunction = (schema: string): FunctionName => ({
	schema,
	name: refusalFunctionName,
	args: refusalParams.map((p) => p.type)
})

/** The refusal function's volatility, its CREATE FUNCTION's and every call's reference's (refusalRef). */
const refusalVolatility = "VOLATILE"

/** A call's reference to the installation's refusal function in `schema`. */
export const refusalRef = (schema: string): QualifiedFunctionRef => ({
	kind: "qualified",
	schema,
	name: refusalFunctionName,
	volatility: refusalVolatility
})

const arg = (name: string): Expr => ({ kind: "plVar", name })

/** The refusal function's DDL: its CREATE FUNCTION, then the REVOKE EXECUTE ... FROM PUBLIC that follows it at once, so
 * PUBLIC never holds EXECUTE. */
export const refusalFunctionDdl = (schema: string): readonly [CreateFunction, Revoke] => {
	const fn = refusalFunction(schema)
	return [
		{
			kind: "createFunction",
			advice: noAdvice,
			language: "plpgsql",
			name: { schema, name: refusalFunctionName },
			params: refusalParams,
			returns: "boolean",
			volatility: refusalVolatility,
			parallel: "SAFE",
			security: "DEFINER",
			body: {
				declare: [],
				body: [
					{
						kind: "raise",
						message: "grizzle refused the statement",
						using: [
							{ option: "ERRCODE", value: arg("state") },
							{ option: "CONSTRAINT", value: arg("constraint_name") },
							{ option: "DETAIL", value: arg("detail") }
						]
					}
				]
			}
		},
		{
			kind: "revoke",
			privileges: ["EXECUTE"],
			on: { kind: "FUNCTION", names: [fn] },
			from: [{ kind: "PUBLIC" }]
		}
	]
}

/** The refusal a query entry's precheck raises for a fact outside the entry: SQLSTATE 42Z01, of
 * class 42 (access rule violation) and outside every code PostgreSQL defines, the entry's name as the constraint name,
 * and the DETAIL `o["<entry>"]`, which names it again under its own tag. It carries no value of the refused fact. */
export const outsideDetail = (entry: string): string => `o${JSON.stringify([entry])}`

/** A call of the installation's refusal function raising `state` with constant arguments. */
export const refusalCall = (
	schema: string,
	state: Sqlstate,
	constraint: string,
	detail: string
): Expr =>
	qualifiedCall(refusalRef(schema), [
		lit.text(state, types.text),
		lit.text(constraint, types.text),
		lit.text(detail, types.text)
	])

/** One value of a refusal's key: an expression of a verdict row and its field's type. */
export interface RefusedValue {
	readonly field: string
	readonly expr: Expr
	readonly type: ScalarType
}

/** What one arm of a statement's refusal raises. */
export type ArmRefusal =
	| {
			readonly kind: "law"
			readonly law: LawId
			readonly relation: string
			readonly key: ReadonlyArray<RefusedValue>
	  }
	| {
			/** A put's target a concurrent write changed (write/insert/protocol.ts): PutTargetConflict at the target's
			 * primary key, under that key's constraint name. */
			readonly kind: "putTargetConflict"
			readonly relation: string
			readonly constraint: ConstraintName
			readonly key: ReadonlyArray<RefusedValue>
	  }
	| {
			/** A held lookup whose row moved under a borrow statement (write/borrow/statement.ts buildGuard): LookupMoved
			 * at no key, naming the relation the lookup reads, stored or derived. A derived relation has no primary key,
			 * so the relation's own name is the constraint field. */
			readonly kind: "lookupMoved"
			readonly relation: string
	  }
	| {
			readonly kind: "breach"
			readonly delivered: "one" | "option"
			readonly key: ReadonlyArray<RefusedValue>
	  }
	| { readonly kind: "outside"; readonly entry: EntryName }
	| {
			/**
			 * A requested fact an INSERT's arbitration of every object met at none of the objects it classifies
			 * (write/insert/protocol.ts Arbitration `every`): a row an earlier INSERT of the same statement wrote, which
			 * neither the arbitration nor the statement's snapshot shows. The statement's defect, raised as
			 * internal_error under its relation's primary key's name, never as a law.
			 */
			readonly kind: "defect"
			readonly relation: StoredRelationName
			readonly constraint: ConstraintName
			readonly key: ReadonlyArray<RefusedValue>
	  }

/** The arms' precedence (see `refusalGuard`). A breach is a read-back's, alone among its statement's arms; a fact outside a
 * query entry and a key a fact outside it holds are its precheck's, alone among theirs. */
export const refusalRank = {
	sameKey: 0,
	uniqueWithin: 1,
	uniqueStored: 2,
	conflict: 3,
	change: 4,
	breach: 5,
	outside: 6,
	heldOutside: 7,
	defect: 8
} as const

/** One arm of a write statement: the verdict rows `when` holds of raise `refusal`. */
export interface RefusalArm {
	readonly rank: (typeof refusalRank)[keyof typeof refusalRank]
	readonly when: Expr
	readonly refusal: ArmRefusal
}

/** One arm as the refusal CTE reads it: the rows of `from` that `when` holds of, every row of it where `when` is none. */
export interface SourcedArm extends Omit<RefusalArm, "when"> {
	readonly from: FromItem
	readonly when: Expr | undefined
}

const breachTag = "d"

/** The DETAIL tag of a write statement's defect (ArmRefusal `defect`). */
const defectTag = "x"

/** A value as the JSON string of the text its column's codec decodes: money through numeric (codec resultTextCasts). */
const valueText = (v: RefusedValue): Expr => {
	const text = resultTextCasts(v.type).reduce<Expr>(
		(acc, t) => cast(acc, t === "numeric" ? types.numeric : types.text),
		v.expr
	)
	return cast(call("to_jsonb", [text]), types.text)
}

const concat = (parts: ReadonlyArray<Expr>): Expr => {
	const [head, ...rest] = parts
	if (head === undefined) {
		return lit.text("", types.text)
	}
	return rest.reduce<Expr>((left, right) => binary("||", left, right), head)
}

/** `<tag>[<components...>,[<field>,...],[<text>,...]]` with the leading components and the fields constant. */
const detailExpr = (
	tag: string,
	leading: ReadonlyArray<string>,
	key: ReadonlyArray<RefusedValue>
): Expr => {
	const head = `${tag}${JSON.stringify([...leading, key.map((v) => v.field)]).slice(0, -1)},[`
	const parts: Array<Expr> = []
	let pending = head
	for (const v of key) {
		parts.push(lit.text(pending, types.text))
		parts.push(valueText(v))
		pending = ","
	}
	parts.push(lit.text(key.length === 0 ? `${head}]]` : "]]", types.text))
	return concat(parts)
}

/** A law refusal's DETAIL, `k["<relation>",["<field>",...],["<text>",...]]`: the fact of `relation` at `key`. */
export const lawKeyDetail = (relation: string, key: ReadonlyArray<RefusedValue>): Expr =>
	detailExpr(keyTag, [relation], key)

/** The delivered type a breach arm raises as its constraint field: no constraint name, a type the attachment delivers. */
type BreachDelivered = Extract<ArmRefusal, { readonly kind: "breach" }>["delivered"]

/** What an arm raises as its constraint field: a law's or a put target's constraint name, a breach's delivered type,
 * the query entry a fact is outside of, or the relation a moved lookup reads. */
export type RaisedConstraint =
	| { readonly kind: "constraint"; readonly name: ConstraintName }
	| { readonly kind: "breach"; readonly delivered: BreachDelivered }
	| { readonly kind: "entry"; readonly entry: EntryName }
	| { readonly kind: "relation"; readonly relation: string }

/** The constraint field's text. */
const constraintText = (raised: RaisedConstraint): string => {
	switch (raised.kind) {
		case "constraint":
			return raised.name
		case "breach":
			return raised.delivered
		case "entry":
			return raised.entry
		case "relation":
			return raised.relation
	}
}

/** The reasons of the concurrent changes a write statement's arms raise, each its TransientFailure's tag. */
const putTargetConflict: ConcurrentChangeTag = "PutTargetConflict"
const lookupMoved: ConcurrentChangeTag = "LookupMoved"

/** The SQLSTATE, constraint field and DETAIL one arm raises. */
export const raised = (
	refusal: ArmRefusal
): { readonly state: Sqlstate; readonly constraint: RaisedConstraint; readonly detail: Expr } => {
	switch (refusal.kind) {
		case "law":
			return {
				state: sqlstates.integrityConstraintViolation,
				constraint: { kind: "constraint", name: refusal.law },
				detail: lawKeyDetail(refusal.relation, refusal.key)
			}
		case "putTargetConflict":
			return {
				state: sqlstates.grizzleConcurrentChange,
				constraint: { kind: "constraint", name: refusal.constraint },
				detail: detailExpr(changeTag, [putTargetConflict, refusal.relation], refusal.key)
			}
		case "lookupMoved":
			return {
				state: sqlstates.grizzleConcurrentChange,
				constraint: { kind: "relation", relation: refusal.relation },
				detail: detailExpr(changeTag, [lookupMoved, refusal.relation], [])
			}
		case "breach":
			return {
				state: sqlstates.grizzleDeliveredType,
				constraint: { kind: "breach", delivered: refusal.delivered },
				detail: detailExpr(breachTag, [], refusal.key)
			}
		case "outside":
			return {
				state: sqlstates.grizzleOutsideWorld,
				constraint: { kind: "entry", entry: refusal.entry },
				detail: lit.text(outsideDetail(refusal.entry), types.text)
			}
		case "defect":
			return {
				state: sqlstates.internalError,
				constraint: { kind: "constraint", name: refusal.constraint },
				detail: detailExpr(defectTag, [refusal.relation], refusal.key)
			}
	}
}

interface RefusalGuardInput {
	readonly supply: NameSupply
	readonly schema: string
	/** The verdict CTE the arms read. */
	readonly verdicts: string
	readonly arms: NonEmptyReadonlyArray<RefusalArm>
}

/** The refusal CTE over a statement's verdict rows and the guard of its outer SELECT (see `refusalGuard`).
 *
 * Write refusals, raised inside the statement that detects them.
 *
 * A write statement that can refuse computes its verdict rows in a MATERIALIZED CTE: the facts it changed, and the
 * rows that refuse the write (a conflict witness, a same-key pair, a unique object's refusal, an occupant gone at a range
 * key). Its outer SELECT delivers the changed facts only when no refusal row
 * exists; otherwise it calls the installation's refusal function with the refusal of highest precedence, and the
 * function raises. PostgreSQL then aborts the statement and the transaction with it: nothing after it runs and nothing
 * commits, whatever the client sends next, COMMIT included. The client never reads a refusal from rows and never
 * chooses between COMMIT and ROLLBACK.
 *
 *   "rv"("c4", "c5", "c7", "c9") AS MATERIALIZED (<the verdict rows>),
 *   "rw"("c12", "c13", "c14", "c15") AS (
 *     SELECT 0, '23000', 'task.task__pk', <key DETAIL> FROM "rv" WHERE "rv"."c9"
 *     UNION ALL SELECT 3, '23000', 'task.task__pk', <key DETAIL> FROM "rv" WHERE NOT "rv"."c7" AND NOT "rv"."c9"
 *     ORDER BY "c12", "c15" LIMIT 1
 *   )
 *   SELECT "rv"."c4"::text AS "c4", "rv"."c5"::text AS "c5" FROM "rv"
 *   WHERE NOT EXISTS (SELECT 1 FROM "rw" WHERE "s"."<refuse>"("rw"."c13", "rw"."c14", "rw"."c15"))
 *
 * - Each arm reads exactly the verdict rows of one refusal, and its rank is that refusal's precedence: a same-key pair
 *   within the input, then a unique object's pair within the input, then its visible occupant, then a conflict witness,
 *   then a concurrent change (an occupant gone at a range key). So the refusal reported does
 *   not depend on the order the rows arrive in; among the rows of one rank the least DETAIL is raised, so the witness
 *   does not depend on the plan either.
 * - The sort reads every verdict row before the function is called, so the data-modifying CTE has run to completion
 *   first: a native error any of its rows raises (a unique violation from an unseen occupant) is the statement's
 *   failure, never a refusal an earlier row carried.
 * - The guard reads the verdict CTE, which holds a row whenever a refusal does, so the refusal is raised wherever the
 *   plan evaluates the guard: once before the scan, or at the first row.
 *
 * The channel is read by the shell's classifier (packages/grizzle/src/adapter/witness), and it carries fields grizzle
 * controls only:
 *
 * - a law's refusal: SQLSTATE 23000 (integrity_constraint_violation), the law's stable identity as the constraint name,
 *   and the DETAIL `k["<relation>",["<field>",...],["<text>",...]]`: the refused fact's relation and its values at the
 *   law's key fields, each its column's result text, which the column's codec decodes. The fields travel with the
 *   values, so a DETAIL decodes without knowing which object of the law refused, and the `k` tag keeps it apart from
 *   any DETAIL grizzle did not raise;
 * - a concurrent change the statement met: SQLSTATE 40Z01, of class 40 (transaction rollback) and outside every code
 *   PostgreSQL defines, and the DETAIL `a["<reason>","<relation>",["<field>",...],["<text>",...]]`: the
 *   TransientFailure reason, the relation and the key the change was met at. The key is no part of the reason, which
 *   carries names only; it orders the arm's rows and tells a reader of the server log where the change was met. A put
 *   (PutTargetConflict) raises its target relation's primary key constraint as the constraint name, where the change
 *   was met; a borrow statement's guard (write/borrow/statement.ts buildGuard) raises LookupMoved at no key, the
 *   relation whose row moved as both the DETAIL's relation and the constraint name, as the relation may be derived and
 *   have no primary key.
 *
 * - a breach of an attachment's delivered type a read-back statement met: SQLSTATE 21Z01, of class 21 (cardinality
 *   violation) and outside every code PostgreSQL defines, the delivered type, `one` or `option`, as the constraint
 *   name, and the DETAIL `d[["<field>",...],["<text>",...]]`: the parent key the count of children broke the type at.
 *   It means the evidence that proved the type is wrong, never a law's refusal. A read-back's rows are decoded only
 *   after its write committed, so its statement checks the type itself (breachGuard): the breach aborts the write, and
 *   the shell reports it as an ExecutionFailure carrying the server's report instead of surfacing it after the commit.
 * - a fact a query entry's precheck found outside the entry: SQLSTATE 42Z01, of class 42
 *   (access rule violation) and outside every code PostgreSQL defines, the entry's name as the constraint name, and
 *   the DETAIL `o["<entry>"]` (outsideDetail), which carries no value of the fact.
 * - a claims setting a context source cannot read, raised by the source itself (sql/print.ts contextClaims), never by a
 *   write statement's guard: SQLSTATE 22P02 (invalid_text_representation), `grizzle.claims` as the constraint name, and
 *   the DETAIL `c-` for a setting that holds no claims document at all, unset or empty, `c[]` for one that is no claims
 *   document, or `c["<Context>"]` for a context's member holding other keys than its fields, none of which carries a
 *   claim value. An absent setting is refused as a malformed one is, never read as the empty document, so a caller that
 *   set no claims reads no world of no facts by mistake. Only a direct writer's claims, hand-set or never set, meet it:
 *   a Db's setting is a claims document by construction, `{}` where it holds no fact (adapter/db/claims.ts).
 *
 * Each DETAIL is composed from builtin operators alone: the constant prefix, then `to_jsonb(<value>::text)::text` per
 * value. JSON string escaping is the escape. readLawDetail and readChangeDetail convert a DETAIL without a check, each
 * under the SQLSTATE that raises it: the runtime reads one only under grizzle's own SQLSTATEs, from grizzle's own
 * statements, so the text is this encoding's, and a 23000 DETAIL under no tag of grizzle's is reported unclassified. */
export const refusalGuard = (input: RefusalGuardInput): Guarded => {
	const from = cteRef(input.verdicts)
	return sourcedRefusalGuard(
		input.supply,
		input.schema,
		mapNonEmpty(input.arms, (a) => ({ ...a, from }))
	)
}

const breachArm = (b: DeliveredBreach): SourcedArm => ({
	rank: refusalRank.breach,
	from: b.from,
	when: b.when,
	refusal: { kind: "breach", delivered: b.delivered, key: b.key }
})

/** The guard a read-back statement raises a breach of an attachment's delivered type through, inside itself
 * (`BreachGuard`): each breach an arm of rank breach, raised by the refusal function of
 * `schema`. */
export const breachGuard =
	(schema: string): BreachGuard =>
	(supply, [first, ...rest]) =>
		sourcedRefusalGuard(supply, schema, [breachArm(first), ...rest.map(breachArm)])

/** The refusal CTE and guard (see `refusalGuard`) of arms over sources of their own, each arm reading its rows: a
 * statement whose refusals stand in more than its verdict rows, ranked and ordered together as one guard's. */
export const sourcedRefusalGuard = (
	supply: NameSupply,
	schema: string,
	[first, ...rest]: readonly [SourcedArm, ...ReadonlyArray<SourcedArm>]
): Guarded => {
	const rw = supply.relation(internal("refusal"))
	const rank = supply.column(internal("refusal rank"))
	const state = supply.column(internal("refusal SQLSTATE"))
	const constraint = supply.column(internal("refusal constraint"))
	const detail = supply.column(internal("refusal DETAIL"))
	const arm = (a: SourcedArm): OperandCore => {
		const r = raised(a.refusal)
		return core(
			[
				targetAs(lit.int(a.rank, types.integer), rank),
				targetAs(lit.text(r.state, types.text), state),
				targetAs(lit.text(constraintText(r.constraint), types.text), constraint),
				targetAs(r.detail, detail)
			],
			[a.from],
			a.when
		)
	}
	/** One arm sorts by its DETAIL, which holds the key, so the sort is never a constant one the planner drops; several
	 * sort by rank, then DETAIL. */
	const [second, ...others] = rest
	const query: Select =
		second === undefined
			? {
					...select(proved("oneRow", arm(first))),
					orderBy: [asc(raised(first.refusal).detail)],
					limit: lit.int(1, types.integer)
				}
			: {
					...select({
						kind: "setOp",
						op: "UNION ALL",
						rows: "oneRow",
						arms: [arm(first), arm(second), ...others.map(arm)]
					}),
					orderBy: [asc(tableCol(rank)), asc(tableCol(detail))],
					limit: lit.int(1, types.integer)
				}
	const refuse = qualifiedCall(refusalRef(schema), [
		col(rw, state),
		col(rw, constraint),
		col(rw, detail)
	])
	return {
		cte: cte(rw, query),
		guard: () => notExists(simpleSelect([target(lit.int(1, types.integer))], [cteRef(rw)], refuse))
	}
}
