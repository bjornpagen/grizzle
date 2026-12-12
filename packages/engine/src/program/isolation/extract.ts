import { equalityClosure, equalityMembers } from "@bjornpagen/grizzle-text/base/equality"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { TupleMap } from "@bjornpagen/grizzle-text/base/tuple-map"
import {
	type Arms,
	armsOf,
	type ReadBinding,
	bindingRows,
	bindingText,
	equalValues,
	heldByCall,
	leastBinding,
	type BodyPlace,
	type CteFacts,
	type CorePlace,
	type CteUse,
	type FieldBinding,
	mapArms,
	type MemberFacts,
	type PlacedBinding,
	type ProbeFact,
	type FieldAssigned,
	type ReadFact,
	type CoreSource,
	type FillFact,
	type GeneratedLawColumn,
	type Joined,
	type JoinedWith,
	type SiteCore,
	type StatementFacts,
	sameBinding,
	unionBinding,
	type UnionBinding,
	type UnionRows,
	type WriteFact
} from "#compiler/analysis/isolation/facts.ts"
import type { InputField } from "#compiler/core/certificate.ts"
import type { LiteralValue } from "#compiler/core/literal.ts"
import { compareStrings } from "#compiler/core/order.ts"
import {
	type Among,
	type Assignment,
	clauseFree,
	type CteBody,
	cteColumns,
	type Delete,
	type Expr,
	type FromItem,
	type FromSource,
	type FunctionCall,
	type Insert,
	insertName,
	type JoinStep,
	type Merge,
	type MergeWhen,
	type ObjectName,
	type OperandBody,
	type OperandSelect,
	type OrderItem,
	overRowsOf,
	presentItems,
	type ProbeColumn,
	type QualifiedFunctionRef,
	returnsSet,
	selectColumns,
	type SelectCore,
	type SetOperand,
	type SetOperation,
	sourceQualifier,
	type SqlStatement,
	type Update,
	type WindowSpec,
	type With,
	countsOf,
	ctesOfWith,
	boundArraysOf
} from "#compiler/sql/ast.ts"
import { amongRows, col, derived, eq, simpleSelect, targetAs } from "#compiler/sql/build.ts"
import { settingCarrier } from "#compiler/sql/carriers.ts"
import { namedQuery } from "#compiler/sql/naming.ts"
import { printExpr, printObjectName } from "#compiler/sql/print.ts"
import {
	identityHooks,
	inertVisitor,
	probedKeyAt,
	transformExpr,
	visitDml,
	visitLevelExpr,
	visitSelect
} from "#compiler/sql/transform.ts"

/**
 * What a column of a stored relation's table holds (ExtractNames `columnOf`): a field, by its name; or a law column the
 * law model adds, which holds no field's value, by its identifier (`column`), which the facts name it by
 * (analysis/isolation/facts.ts GeneratedLawColumn `column`).
 */
export type TableColumn =
	| { readonly kind: "field"; readonly field: string }
	| { readonly kind: "law"; readonly column: string }

/** The name the facts give a column of a stored relation's table (TableColumn): a field's, or a law column's own. */
const factName = (c: TableColumn): string => (c.kind === "field" ? c.field : c.column)

/**
 * How the extractor reads one role's statements back:
 *
 * - `relationOf`: the relation, by its declared name, a stored table or the role's view of a whole entry is; none for a
 *   table the installation states no relation of;
 * - `columnOf`: what a column of a stored relation's table holds (TableColumn), every column of it: a field, a stored
 *   derived relation's heading field among them, or a law column the law model adds (program/isolation/member-facts.ts
 *   installedOf, the model's column natives); none for any other column, the row's identity (`ctid`) among them, or a
 *   column of a table the installation states no relation of;
 * - `callOf`: what a statement's call of a schema function reads (CallReads);
 * - `policyOf`: the predicate of the role's row policy on a table its own entry narrows, a writable entry's target or a
 *   family's owner its member writes reach, over the table's row (policyRow): its USING, which holds every read of the
 *   table a statement of the role makes directly to the rows it admits; none for any other table, and none where the
 *   role's policy admits every row. Its WITH CHECK only refuses, which no fact of a read states;
 * - `definitionOf`: the definition of the role's view of a query entry, whose reads are its owner's (physical/ddl/roles.ts
 *   worldView), with the view's columns, one per column of its definition; none for any other table.
 */
export interface ExtractNames {
	readonly relationOf: (table: ObjectName) => string | undefined
	readonly columnOf: (relation: string, column: string) => TableColumn | undefined
	readonly callOf: (fn: QualifiedFunctionRef) => CallReads
	readonly policyOf: (table: ObjectName) => Expr | undefined
	readonly definitionOf: (view: ObjectName) => Definition | undefined
	/** Each stored generated column of a relation's table, by the relation's name (Generation); none of another. */
	readonly generatedOf: (relation: string) => ReadonlyArray<Generation>
	/**
	 * Each law column of a relation generated from one of its fields (analysis/isolation/facts.ts GeneratedLawColumn), by
	 * the relation's name; none of another.
	 */
	readonly generatedLawColumnsOf: (relation: string) => ReadonlyArray<GeneratedLawColumn>
}

/**
 * What a statement's call of a schema function reads, as the borrow rules read it (ExtractNames `callOf`):
 *
 * - `inlined`: a writable entry's filter function, read as its body over its arguments (argumentsRow) as the function's
 *   owner, which no row policy holds (Walk #inlined);
 * - `nothing`: no row a borrow holds. A function that reads no relation's table: a refusal, a constant, a vector. And a
 *   writable entry's key or unique probe (write/insert/unique.ts OutsideProbe), whose one caller, the entry's precheck,
 *   stands before its addition's insert (write/schedule/plan.ts checksOf): that insert arbitrates the probe's object,
 *   which its statement's facts state, and meets there each fact outside the entry committed after the precheck's
 *   snapshot, an unseen occupant the call run again reads or a hidden one its diagnosis flight reads
 *   (packages/grizzle/src/adapter/outcomes unseenOccupantRefusal, hiddenOccupantAt), so the precheck refuses it as the
 *   two calls run one after the other do. The probe's answer is that arbitration's, asked first for its refusal;
 * - `opaque`: any other function, which may read any table, a fault the borrow rules refuse.
 */
export type CallReads =
	| { readonly kind: "inlined"; readonly body: Expr }
	| { readonly kind: "nothing" }
	| { readonly kind: "opaque" }

/**
 * A stored generated column of a table (ExtractNames `generatedOf`): its name, the field of its relation it stores
 * (`relation`, `field`), its generation expression as the table's DDL states it, over the columns of the row it reads,
 * each a column of no table (`expr`), and the field each column of the relation's table holds (`fields`), by the column.
 */
export interface Generation {
	readonly relation: string
	readonly field: string
	readonly column: string
	readonly expr: Expr
	readonly fields: ReadonlyMap<string, string>
}

/** The field a column a generation reads holds (Generation `fields`). */
const generationField = (g: Generation, column: string): string => {
	const field = g.fields.get(column)
	if (field === undefined) {
		return defect(`the field ${g.relation} holds at ${column}, which ${g.field}'s generation reads`)
	}
	return field
}

/** A view's definition (ExtractNames `definitionOf`): its query, and the view's column each of its targets is, in order. */
export interface Definition {
	readonly query: OperandSelect
	readonly columns: ReadonlyArray<string>
}

/**
 * The alias a row policy's predicate reads its table's row by (ExtractNames `policyOf`), which a walk names a stored row
 * of no binding: the row a read finds, whatever the policy reads of it. No statement names a source with a `?`.
 */
export const policyRow = "?row"

/**
 * The alias a world function's body reads its arguments by (CallReads `inlined`), its n-th argument at the column
 * `argumentColumn(n)`, from 0: a walk binds each column to what the call's argument is bound to (Walk #inlined).
 */
export const argumentsRow = "?arguments"

/** The column of argumentsRow a world function's body reads its argument at `position` by, from 0. */
export const argumentColumn = (position: number): string => `${position}`

/**
 * How the rows a read finds reach what its statement does: by their presence, by their absence, or either way, where
 * they reach a value or a branch.
 */
type Polarity = "positive" | "negated" | "both"

/**
 * What a name a core sees is: a stored table's alias, whose values the statement reads (Stored), or an own source's,
 * whose values are the call's own (OwnRows).
 */
type Named = Stored | OwnRows

/**
 * A stored table's alias as a core sees it, by the statement's node that names it (`at`): its FROM source, a MERGE's or
 * an INSERT's target. The walk keeps the place of that node's read (Walk `places`), so a column of it binds another
 * read of the body, however many derived tables carry the column up to it, to the row this one finds (ReadBinding
 * `stored`); every name of one node, wherever a query is read again for its columns, is the one name. A body the
 * names give, read at two places, is two nodes (Statement.fresh), each read once.
 */
interface Stored {
	readonly kind: "stored"
	readonly at: StoredAt
	/** The field each column of it is, through a projection's renaming; none for a column of no field (a law column's)
	 * or of a table no relation is. */
	readonly field: (column: string) => string | undefined
}

/** The name of the stored table `table` a node names, its columns renamed by `columns` (none for the table itself). */
const storedAt = (
	at: StoredAt,
	table: ObjectName,
	columns: ReadonlyMap<string, string> | undefined,
	names: ExtractNames
): Stored => {
	const relation = names.relationOf(table)
	return {
		kind: "stored",
		at,
		field: (column) => {
			const own = columns === undefined ? column : columns.get(column)
			const held =
				relation === undefined || own === undefined ? undefined : names.columnOf(relation, own)
			return held?.kind === "field" ? held.field : undefined
		}
	}
}

/**
 * The defect of a bound view in a statement the isolation facts read: they read each statement as the lowering states
 * it, before the binding pass (sql/bind.ts), which alone reads a world or an apart view as a view (FromSource `view`).
 */
const boundView =
	"a bound view in a statement the isolation facts read, which reads each statement before its binding"

/** The name of a source nameOf finds a stored table's: a table's, a renaming projection's or a probe's. */
const storedOf = (source: FromSource, names: ExtractNames): Stored => {
	switch (source.kind) {
		case "table":
		case "read":
		case "probe":
			return storedAt(source, source.table, undefined, names)
		case "view":
			return defect(boundView)
		case "derived": {
			const projection = projectionOf(source)
			if (projection === undefined) {
				defect("a derived table names a stored table only where it renames one")
			}
			return storedAt(source, projection.table, projection.columns, names)
		}
		case "cte":
		case "context":
		case "enclosing":
		case "transition":
		case "function":
		case "arrays":
		case "values":
			defect("only a table, a renaming projection or a probe names a stored table")
	}
}

/** The statement's node that names a stored table's source (Stored `at`). */
type StoredAt = FromSource | Merge | Insert

/**
 * A source of the call's own rows as a core sees it: the session's context, one row (`one`), or a carrier, a CTE, a
 * relation input's arrays, a VALUES list, a function's or a derived table's rows, any number of rows (`many`); and each
 * column of it that carries a binding in every row (`bound`, Statement.columnBindings): a context's field, a relation
 * input's, one value the call holds once, or a column of a stored table's source its query reads, which a read bound to
 * the column is bound to, whatever rows the source holds.
 */
interface OwnRows {
	readonly kind: "own"
	readonly rows: "one" | "many"
	readonly bound: ReadonlyMap<string, BoundTo>
}

/** A binding the call holds or its own rows carry, wherever it stands: any but a stored row's (ReadBinding `stored`), a
 * UNION's column among them where every arm is one, and a computed value over such. */
type CallBinding =
	| Exclude<ReadBinding, { readonly kind: "stored" | "union" | "computed" | "class" }>
	| CallComputed
	| CallUnion
	| CallClass

/** A stored generated column's value over inputs each bound to a CallBinding (ReadBinding `computed`). */
interface CallComputed {
	readonly kind: "computed"
	readonly relation: string
	readonly field: string
	readonly inputs: ReadonlyArray<{ readonly field: string; readonly by: CallBinding }>
}

/**
 * A UNION's column every arm of which binds it to a CallBinding (ReadBinding `union`): the arms' bindings, in their
 * order, the UNION's own body (`node`), whose rows are its, and the query CTEs' sources its column is carried up
 * through (`via`), as a stored column's is (BoundTo `column`), the reader's outermost.
 */
interface CallUnion {
	readonly kind: "union"
	readonly node: object
	readonly via: ReadonlyArray<FromSource>
	readonly arms: Arms<CallBinding>
}

/**
 * A class of values no binding of the call names (ReadBinding `class`) as a later statement holds it from the carrier
 * an earlier one filled (laterOf): each stored field as the row that statement's read found (`placed`), each UNION's
 * column at its arms so.
 */
interface CallClass {
	readonly kind: "class"
	readonly members: Arms<PlacedBinding | CallUnion>
}

/**
 * What fills a placeholder $n of a statement, as its bindings read it: a declared scalar parameter, by its name
 * (`param`); one array of a relation input, a relation parameter's, a member slot's or a stratum's filled rows', by its
 * ParamId and whose rows they are (core/certificate.ts InputRows), the array of its heading's `field` (`input`); or any
 * other array (`rows`), an input's count, which binds no read by itself.
 */
export type SlotFill =
	| { readonly kind: "param"; readonly name: string }
	| InputField
	| { readonly kind: "rows" }

type Scope = ReadonlyMap<string, Named>

/**
 * A condition with the names and the CTEs it sees, which a condition pushed into a derived table keeps from where it
 * stands.
 */
interface Scoped {
	readonly expr: Expr
	readonly scope: Scope
	readonly ctes: Ctes
}

/** A side of an equality a condition states (scopedEqualities): its value (Value), seeing the names the side sees. */
interface ScopedValue extends Scoped {
	readonly expr: Value
}

/** A column a read's conditions bind, and what it is bound to (BoundTo). */
interface Bound {
	readonly column: string
	readonly by: BoundTo | ClassBound
}

/**
 * A column whose equality class holds no binding the call holds or its own rows carry, but two or more bindings of
 * stored rows' values (StoredBound), each in the order the class holds them (equalityMembers), its anchor first: every
 * one holds the column's value, so its facts name each that the call does not hold by itself (resolved, equalValues,
 * ReadBinding `class`) and a rule takes whichever it can prove.
 */
interface ClassBound {
	readonly kind: "class"
	readonly members: readonly [StoredBound, StoredBound, ...Array<StoredBound>]
}

/**
 * A binding of a column that names a stored row's value, which no call binding is (callOf): a column of a stored
 * table's source (BoundTo `column`), or a UNION's column with one among its arms' bindings (BoundTo `union`, unionOf),
 * each of whose rows holds one arm's value: a family re-index's UPDATE of the rows a UNION of its groups' reads finds,
 * joined at their key.
 */
type StoredBound = Extract<BoundTo, { readonly kind: "column" | "union" }>

/**
 * A field of a read, by the read and the field, as the statement's bindings bind it (statementFacts `held`): the
 * bindings the call holds that it is equal to (`held`, by their texts), its term over the nodes it reads, and the nodes
 * that read it.
 */
interface HeldNode {
	readonly body: Body
	readonly read: TableFound<Arrival>
	readonly field: string
	held: ReadonlyMap<string, ReadBinding>
	readonly users: Array<HeldNode>
	term: HeldTerm | undefined
}

/**
 * A read another read's `ctid = <its ctid>` names (statementFacts identifiedBy): the body that found it, and what; and
 * its place from the naming read's body (storedPlace), where a field of the row it finds stands as a stored row's.
 */
interface IdentifiedRead {
	readonly body: Body
	readonly found: TableFound<Arrival>
	readonly place: { readonly uses: ReadonlyArray<number>; readonly read: number }
}

/**
 * The reads a read's `ctid = <a ctid>` names (statementFacts identifiedBy): one read's row (`read`), or a UNION's
 * column's, each row of it one arm's, at the UNION's rows (`union`), in the arms' order.
 */
type Identified =
	| { readonly kind: "read"; readonly read: IdentifiedRead }
	| { readonly kind: "union"; readonly rows: UnionRows; readonly arms: Arms<Identified> }

/**
 * What a field is equal to: a binding the call holds (`value`), a node's bindings (`node`), each reached through the
 * query CTE uses `uses` from the body the term stands in, each of several terms' (`any`), or a UNION's at `rows` of
 * one binding of each arm's, in the arms' order (`union`).
 */
type HeldTerm =
	| { readonly kind: "value"; readonly value: ReadBinding }
	| { readonly kind: "node"; readonly node: HeldNode; readonly uses: ReadonlyArray<number> }
	| { readonly kind: "any"; readonly terms: ReadonlyArray<HeldTerm> }
	| { readonly kind: "union"; readonly rows: UnionRows; readonly arms: ReadonlyArray<HeldTerm> }

/**
 * The bindings a term holds, by their texts (bindingText): a node's as the term's body reaches them (rebasedUnion); a
 * UNION's each choice of one of each arm's, at its rows (unionBinding).
 */
const termHeld = (t: HeldTerm): ReadonlyMap<string, ReadBinding> => {
	switch (t.kind) {
		case "value":
			return new Map([[bindingText(t.value), t.value]])
		case "node":
			return isNonEmpty(t.uses)
				? new Map([...t.node.held].map(([text, b]) => [text, rebasedUnion(b, t.uses)] as const))
				: t.node.held
		case "any":
			return new Map(t.terms.flatMap((term) => [...termHeld(term)]))
		case "union": {
			let choices: ReadonlyArray<ReadonlyArray<ReadBinding>> = [[]]
			for (const arm of t.arms) {
				const each = [...termHeld(arm).values()]
				choices = choices.flatMap((chosen) => each.map((b) => [...chosen, b]))
			}
			return new Map(
				choices.flatMap((chosen) => {
					const made = unionBinding(t.rows, chosen)
					return made === undefined ? [] : [[bindingText(made), made] as const]
				})
			)
		}
	}
}

/**
 * A binding the call holds (heldByCall) a body reached through the query CTE uses `uses` states, as the body they are
 * reached from states it: each UNION's rows reached through `uses` first (UnionRows `uses`), whatever else it is as it
 * is.
 */
const rebasedUnion = (by: ReadBinding, uses: ReadonlyArray<number>): ReadBinding => {
	switch (by.kind) {
		case "union":
			return {
				kind: "union",
				rows: { ...by.rows, uses: [...uses, ...by.rows.uses] },
				arms: mapArms(by.arms, (a) => rebasedUnion(a, uses))
			}
		case "computed":
			return {
				...by,
				inputs: by.inputs.map((i) => ({ field: i.field, by: rebasedUnion(i.by, uses) }))
			}
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "stored":
		case "placed":
		case "class":
			return by
	}
}

/**
 * What a column a read's conditions bind is bound to as the walk finds it: a binding the call holds or its own rows
 * carry (CallBinding); or a column of a stored table's source in scope, or one an own source carries up from such a
 * source its query reads, that is a field (`column`, by the field), which the body's facts resolve to that source's read
 * (ReadBinding `stored`), through `via`, the query CTEs' sources it is carried up through, the reader's outermost, none for
 * a source the body itself reads or a derived table of it does. A column of no field carries nothing up: an own
 * source's is the own column itself. A UNION's column every arm of which binds it is bound to each arm's binding, in
 * the arms' order, at its rows (`union`, unionOf, CallUnion).
 */
type BoundTo =
	| Exclude<CallBinding, CallUnion>
	| {
			readonly kind: "union"
			readonly node: object
			readonly via: ReadonlyArray<FromSource>
			readonly arms: Arms<BoundTo>
	  }
	| {
			readonly kind: "column"
			readonly of: Stored
			readonly field: string
			readonly via: ReadonlyArray<FromSource>
	  }

/**
 * What a CTE name refers to: a query, read where a source names it, under the scope, the CTEs and the privileges
 * (Context `reader`) it was defined in; a data-modifying CTE, whose RETURNING rows are the call's: the rows it makes, and an INSERT's ON CONFLICT DO SELECT's
 * rows its arbitration met, the arbitration's own read (`arbitrations`), whose values bind no read as one value, a
 * column of them binding one group per row; or a recursive CTE's own working rows.
 */
type CteRef =
	| {
			readonly kind: "query"
			readonly query: OperandSelect
			readonly columns: ReadonlyArray<string>
			readonly scope: Scope
			readonly ctes: Ctes
			readonly reader: Reader
	  }
	| {
			readonly kind: "write"
			readonly body: Exclude<CteBody, { readonly kind: "select" }>
			readonly columns: ReadonlyArray<string>
			readonly scope: Scope
			readonly ctes: Ctes
			readonly reader: Reader
	  }
	| { readonly kind: "own" }

type Ctes = ReadonlyMap<string, CteRef>

const ownRows: CteRef = { kind: "own" }

/**
 * The CTEs a WITH names, over those of `outer`, each seeing every one of them: a query read under the scope and the
 * privileges (`reader`) it is defined in, or a data-modifying CTE's RETURNING rows.
 */
const scopeCtes = (w: With, outer: Ctes, scope: Scope, reader: Reader): Ctes => {
	const ctes = new Map(outer)
	for (const cte of ctesOfWith(w)) {
		ctes.set(
			cte.name,
			cte.query.kind === "select"
				? {
						kind: "query",
						query: cte.query,
						columns: selectColumns(cte.query),
						scope,
						ctes,
						reader
					}
				: { kind: "write", body: cte.query, columns: cteColumns(cte), scope, ctes, reader }
		)
	}
	return ctes
}

/**
 * The CTEs a query's own WITH adds to `ctes`, as its columns' bindings read them (Statement.columnBindings): a column
 * reads a CTE's query by the bindings it carries, which no scope and no reader's privilege changes.
 */
const queryCtes = (w: With, ctes: Ctes): Ctes => scopeCtes(w, ctes, new Map(), "role")

/**
 * What a body's walk stands in outside every core of its own: the top of the statement, for a statement's own body
 * (`top`, analysis/isolation/facts.ts CorePlace), or the core of the site that reads a query CTE's instance (`site`,
 * SiteCore).
 */
type Arrival = "site" | "top"

/**
 * The writes a place's reads feed and its probes gate, as a walk records them: those its statement's own writes name,
 * or, in the walk of a query CTE's query, the site's (`site`): the writes the site that reads an instance of it feeds,
 * which each instance names (Statement.instance), since a query CTE's query writes nothing of its own.
 */
type Feeds = ReadonlyArray<number> | "site"

/** The writes `feeds` names where its body arrives from a site feeding `arrival`. */
const fedAt = (feeds: Feeds, arrival: ReadonlyArray<number>): ReadonlyArray<number> =>
	feeds === "site" ? arrival : feeds

/** A probe as a walk records it (ProbeFact), the writes it gates as its place feeds them (Feeds). */
interface WalkProbe<Core extends SiteCore> {
	readonly gates: Feeds
	readonly core: Core
	readonly chain: ReadonlyArray<number>
}

/**
 * Whose privileges a read runs under: the role's, which its row policies hold to the rows they admit (ExtractNames
 * `policyOf`), in its statements; or the owner's, which no policy holds, in a query entry's view's definition, a world
 * function's body and a policy's predicate, each the installation's owner's (physical/ddl/roles.ts: a view, a SECURITY
 * DEFINER function), which owns every table and bypasses its row security.
 */
type Reader = "role" | "owner"

/**
 * A place that reads a relation its statement may write as the statement's arbitration of it (ReadFact `mode`), by the
 * Reader of the place that opened it (`reader`: the role's, in its statement; the owner's, inside a world function's
 * body) and how (`mode`): `probe`, an EXISTS's or an insert's probe at its key (sql/ast.ts ProbeBy `arbiter`), a scan at
 * the statement's snapshot; `arbiter`, a MERGE's NOT MATCHED, which meets the row its insert conflicts with.
 */
interface Probing {
	readonly reader: Reader
	readonly mode: "probe" | "arbiter"
}

/**
 * One arm of a disjunction a walk opens (Walk `disjunctions`), by their places: where a read, a carrier's read, a use
 * of a query CTE or another disjunction stands among what a sink's rows are joined with (statementFacts joinedOf).
 */
interface Alternative {
	readonly disjunction: number
	readonly arm: number
}

/**
 * What opened a disjunction (Walk `disjunctions`): an OR's operands, a UNION's arms or a LEFT JOIN's (Walk #unjoined),
 * `branch`; the filters of a negated core's rows, `universal`, opened by that core, or by a policy's or a probe's
 * condition in a negated place no such core opened, which hold of every row where the core has no filter; and the
 * filters of the negated core at the top of a query CTE's walk, `site`, each an arm of the closure of the site that
 * reads it, so standing among what the site's rows are joined with alone (statementFacts joinedOf).
 */
type Opened = "branch" | "universal" | "site"

/**
 * Where an expression or a source stands: the polarity its reads reach the statement with, whether a count or an
 * aggregate stands over them, whose probe it is a source of the core of (Probing), which every FROM source of a probed
 * core carries, a derived table's own FROM sources too, whose rows are the core's, none outside every probe, a view's
 * definition and a policy's predicate among them, whether an expression is a
 * condition of its core (WHERE, ON or HAVING, through AND, OR, NOT and IS TRUE), the names and CTEs it sees, whose
 * privileges its reads run under (Reader), the probes of its body it stands beneath, and the innermost core of its body
 * it stands in, its body's arrival (`Top`) outside every core. And where it stands among what the rows of the sinks its
 * place feeds are joined with (statementFacts joinedOf): the arm it stands in (Alternative), none at the top of the
 * body its sinks' rows are made in, a statement's or a fill's core's (Walk #core); and, where its rows are a negated
 * core's, the disjunction of the universal they stand in (`closure`), each filter of such a core an arm of it
 * (Walk #coreOf), so a row is made where any one filter fails for each row of the core.
 */
interface Context<Top extends Arrival = Arrival> {
	readonly polarity: Polarity
	readonly counted: boolean
	readonly probe: Probing | undefined
	readonly condition: boolean
	readonly scope: Scope
	readonly ctes: Ctes
	readonly reader: Reader
	readonly probes: ReadonlyArray<number>
	readonly core: number | Top
	readonly at: Alternative | undefined
	readonly closure: number | undefined
}

const top: Context<"top"> = {
	polarity: "positive",
	counted: false,
	probe: undefined,
	condition: false,
	scope: new Map(),
	ctes: new Map(),
	reader: "role",
	probes: [],
	core: "top",
	at: undefined,
	closure: undefined
}

/**
 * `c` where an object the installation's owner runs stands (Reader `owner`), which sees `scope` alone: no name or CTE of
 * the statement that reaches it, since its text names none.
 */
const ownedAt = <C extends Context>(c: C, scope: Scope): C => ({
	...c,
	reader: "owner",
	scope,
	ctes: new Map()
})

const flipped = (p: Polarity): Polarity => {
	switch (p) {
		case "positive":
			return "negated"
		case "negated":
			return "positive"
		case "both":
			return "both"
	}
}

/** An expression's place as a value: a read under it reaches the statement either way. */
const valued = <C extends Context>(c: C): C => ({ ...c, condition: false, probe: undefined })

/** The polarity of a subquery's rows under a predicate, NOT EXISTS or NOT IN flipping it; either way in a value. */
const predicate = (c: Context, not: boolean): Polarity => {
	if (!c.condition) {
		return "both"
	}
	return not ? flipped(c.polarity) : c.polarity
}

/**
 * One read a walk finds: a table source, with where it stands, the conditions of its core and the writes its rows
 * feed; or a read no statement shows, a schema function's or a statement's no names clear, by its placeholder name,
 * which may reach the statement either way.
 */
type Found<Top extends Arrival = Arrival> =
	| {
			readonly kind: "table"
			readonly table: ObjectName
			readonly alias: string
			readonly context: Context<Top>
			readonly conditions: ReadonlyArray<Scoped>
			readonly feeds: Feeds
			readonly columns: ReadonlyMap<string, string> | undefined
	  }
	| {
			readonly kind: "opaque"
			readonly relation: string
			readonly probes: ReadonlyArray<number>
	  }

/** A table read a walk finds (Found `table`). */
type TableFound<Top extends Arrival> = Extract<Found<Top>, { readonly kind: "table" }>

/** A derived table, (SELECT ...) AS alias(columns) (sql/ast.ts FromSource `derived`). */
type DerivedSource = Extract<FromSource, { readonly kind: "derived" }>

/** A conjunct `x = ANY (<array>)` (sql/ast.ts Expr `equalsAny`). */
type EqualsAny = Extract<Expr, { readonly kind: "equalsAny" }>

/**
 * The alias a read of a query entry's view reads its definition's rows by (Walk #defined), in a core of its own over the
 * definition alone, under no other name.
 */
const viewRow = "?view"

/**
 * An INSERT's arbitration of the table it writes: its ON CONFLICT's conflict columns, none for a constraint's; or, an
 * INSERT of no ON CONFLICT, every column it writes, each row it proposes judged by every unique index and exclusion
 * constraint of the table, raising at a conflict (PostgreSQL 19 nodeModifyTable.c ExecInsert, execIndexing.c
 * ExecInsertIndexTuples), so the rows it writes are the rows it proposes; and the binding each column it writes carries
 * (insertValues).
 */
interface Arbitration {
	readonly table: ObjectName
	readonly columns: ReadonlyArray<string> | undefined
	readonly values: ReadonlyMap<string, BoundTo>
}

/** The parts of one core the walk reads. */
interface CoreParts {
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	/** The memberships the core holds beside its WHERE (sql/ast.ts Among). */
	readonly among: ReadonlyArray<Among>
	readonly having: ReadonlyArray<Expr>
	readonly values: ReadonlyArray<Expr>
	readonly grouped: boolean
	readonly groups: boolean
}

/** The conjuncts of a condition: an AND's arguments, flattened, or the condition itself. */
const conjunctsIn = (e: Expr): ReadonlyArray<Expr> =>
	e.kind === "and" ? e.args.flatMap(conjunctsIn) : [e]

/** The conjuncts of a filter, the list of its own conjuncts (sql/ast.ts CoreFrame `where`), each flattened. */
const conjunctsOf = (filter: ReadonlyArray<Expr>): ReadonlyArray<Expr> =>
	filter.flatMap(conjunctsIn)

const orderExprs = (items: ReadonlyArray<OrderItem>): ReadonlyArray<Expr> =>
	items.map((o) => o.expr)

const windowOperands = (w: WindowSpec | undefined): ReadonlyArray<Expr> =>
	w === undefined ? [] : [...w.partitionBy, ...orderExprs(w.orderBy)]

const callOperands = (e: FunctionCall): ReadonlyArray<Expr> => {
	if (e.star) {
		return [...(e.filter === undefined ? [] : [e.filter]), ...windowOperands(e.over)]
	}
	return [
		...e.args,
		...orderExprs(e.orderBy),
		...orderExprs(e.withinGroup),
		...windowOperands(e.over)
	]
}

/** The expressions an expression holds as its own operands; a subquery's are its query's, none of them. */
const operandsOf = (e: Expr): ReadonlyArray<Expr> => {
	switch (e.kind) {
		case "and":
		case "or":
		case "greatest":
		case "least":
		case "coalesce":
			return e.args
		case "not":
		case "isNotNull":
		case "isTrue":
		case "cast":
		case "access":
		case "collate":
		case "negate":
		case "complement":
		case "lowerAscii":
			return [e.expr]
		case "binary":
			return [e.left, e.right]
		case "nullif":
			return [e.expr, e.absent]
		case "subscript":
			return [e.array, e.index]
		case "attribute":
			return [e.record]
		case "between":
			return [e.expr, e.low, e.high]
		case "inList":
			return [e.expr, ...e.list]
		case "equalsAny":
			return [e.expr, e.array]
		case "among":
			return [e.among.columns[0].expr]
		case "rowCompare":
		case "imageDiffers":
			return e.pairs.flat()
		case "composite":
			return presentItems(e.items)
		case "rowJson":
			return e.items
		case "case":
			return [...e.whens.flatMap((w) => [w.when, w.result]), e.else]
		case "simpleCase":
			return [e.operand, ...e.whens.flatMap((w) => [w.when, w.result]), e.else]
		case "exhaustiveCase":
			return [e.operand, ...e.whens.flatMap((w) => [w.when, w.result])]
		case "call":
			return callOperands(e)
		case "exists":
		case "subquery":
		case "array":
		case "column":
		case "domainValue":
		case "excluded":
		case "field":
		case "literal":
		case "param":
		case "clock":
		case "plSpecial":
		case "plVar":
		case "regclass":
		case "returning":
		case "user":
			return []
	}
}

/** Whether an expression computes over many rows in its own operands (overRowsOf), a subquery's calls its own. */
const holdsRows = (e: Expr): boolean => overRowsOf(e) !== undefined || operandsOf(e).some(holdsRows)

/** Whether an expression aggregates rows in its own operands (overRowsOf), a subquery's aggregates its own. */
const aggregating = (e: Expr): boolean =>
	overRowsOf(e) === "aggregate" || operandsOf(e).some(aggregating)

/**
 * Whether an expression calls, in its own operands, a function that may return a set, which makes its core's one row
 * as many rows as the set holds, none for an empty one: a set-returning builtin (sql/ast.ts returnsSet), or a schema
 * function, whose declaration the call does not state. A subquery's calls are its own, and it yields one value.
 */
const yieldsSet = (e: Expr): boolean =>
	returnsSet(e) || (e.kind === "call" && e.fn.kind === "qualified") || operandsOf(e).some(yieldsSet)

/**
 * Whether an INSERT's source is one row of values, which yields exactly one row whatever the installation holds
 * (analysis/isolation/facts.ts WriteFact `certain`): a VALUES list of one row, PostgreSQL refusing a set-returning
 * function in VALUES; or a query of one core with no FROM, WHERE, HAVING, LIMIT or OFFSET, no target calling a function
 * that may return a set (yieldsSet). A GROUP BY of that one row is one group. Any other source yields the rows its
 * sources, filters, sets and set operations let through, which may be none: `SELECT $1 EXCEPT SELECT ...` among them.
 */
const oneRowOf = (s: Insert): boolean => {
	if (s.source.kind === "values") {
		const [, ...more] = s.source.rows
		return !isNonEmpty(more)
	}
	const q = s.source.query
	const body = q.body
	if (body.kind !== "core") {
		return false
	}
	return (
		q.limit.kind === "all" &&
		q.offset.kind === "none" &&
		q.fence === "none" &&
		!isNonEmpty(body.from) &&
		body.where.length === 0 &&
		body.among.length === 0 &&
		body.having.length === 0 &&
		!body.targets.some((t) => yieldsSet(t.expr))
	)
}

/**
 * A FROM source with its join: `inner`, the first source, an inner join's with its ON condition or a cross join's with
 * none, every row of the core coming through it and its condition keying every source's read; or `left`, a LEFT JOIN's,
 * read where its condition holds, which keys its own read alone: the sources before it are read whatever its condition,
 * and a row of the core comes through it only where it met one, so no row is said to come through it.
 */
type JoinedSource =
	| { readonly join: "inner"; readonly source: FromSource; readonly on: ReadonlyArray<Expr> }
	| { readonly join: "left"; readonly source: FromSource; readonly on: ReadonlyArray<Expr> }

/** A join step's source with its join (JoinedSource). */
const stepSource = (step: JoinStep): JoinedSource => {
	switch (step.kind) {
		case "on":
			return { join: "inner", source: step.source, on: [step.on] }
		case "cross":
			return { join: "inner", source: step.source, on: [] }
		case "left":
			return { join: "left", source: step.source, on: [step.on] }
	}
}

/** A FROM's sources, each with its join (JoinedSource), the first's inner with no condition. */
const sourcesOf = (from: ReadonlyArray<FromItem>): ReadonlyArray<JoinedSource> =>
	from.flatMap((item): ReadonlyArray<JoinedSource> =>
		item.kind === "joins"
			? [{ join: "inner", source: item.first, on: [] }, ...item.steps.map(stepSource)]
			: [{ join: "inner", source: item, on: [] }]
	)

/** The conditions of a FROM's inner joins, which key every source's read. */
const innerConditions = (sources: ReadonlyArray<JoinedSource>): ReadonlyArray<Expr> =>
	sources.flatMap((s) => (s.join === "inner" ? conjunctsOf(s.on) : []))

/** A relation's table read whole by a derived table that only renames its columns: the table, and for each of the
 * derived table's columns the table's column it is. */
interface Projection {
	readonly table: ObjectName
	readonly columns: ReadonlyMap<string, string>
}

/** A projection as the source of another: its table, and the table's column each of its columns is. */
const underOf = (
	p: Projection | undefined
):
	| { readonly table: ObjectName; readonly column: (column: string) => string | undefined }
	| undefined => (p === undefined ? undefined : { table: p.table, column: (c) => p.columns.get(c) })

/**
 * The relation a derived table reads whole, its columns renamed, through any number of such: a core of one source, a
 * table or another such derived table, every target a column of it, under no WITH, condition, grouping, HAVING,
 * DISTINCT, ORDER BY, LIMIT or OFFSET, so its rows are the source's rows, each column one of the source's. None for any
 * other derived table, whose reads its own walk keys by its own conditions alone.
 */
const projectionOf = (source: FromSource): Projection | undefined => {
	if (source.kind !== "derived") {
		return undefined
	}
	const q = source.query
	const body = q.body
	if (
		!clauseFree(q) ||
		body.kind !== "core" ||
		body.where.length > 0 ||
		body.among.length > 0 ||
		body.groupBy.length > 0 ||
		body.having.length > 0 ||
		body.distinct !== false
	) {
		return undefined
	}
	const [item, ...rest] = body.from
	if (item === undefined || rest.length > 0 || item.kind === "joins") {
		return undefined
	}
	const under =
		item.kind === "table"
			? { table: item.table, column: (column: string): string | undefined => column }
			: underOf(projectionOf(item))
	if (under === undefined) {
		return undefined
	}
	const names = selectColumns(source.query)
	const columns = new Map<string, string>()
	for (const [i, t] of body.targets.entries()) {
		const name = names[i]
		const v = uncast(t.expr)
		const base = v.kind === "column" && v.table === item.alias ? under.column(v.column) : undefined
		if (name === undefined || base === undefined) {
			return undefined
		}
		columns.set(name, base)
	}
	return { table: under.table, columns }
}

/** A core of a query's body, as a set operation's arms and a query's own body hold one. */
type BodyCore = Extract<OperandBody, { readonly kind: "core" }>

/**
 * The conditions a query's cores are keyed by beyond their own (Walk #core `pushed`): for each core, the conditions of
 * the core its query is a derived table of, carried into it (pushedInto); none for a query read anywhere else.
 */
type Pushed = (core: BodyCore) => ReadonlyArray<Scoped>

const noPush: Pushed = () => []

/**
 * Whether a condition over a query's rows is a condition over its cores' rows: its rows are its cores' rows, each row one
 * core's, through its own WITH, a fence (sql/ast.ts Fence), which skips no row, and a UNION's arms, each such a query or
 * a core (filtersInto); not through an INTERSECT, an EXCEPT, a LIMIT or an OFFSET, which keep or drop a row by others.
 */
const filtersThrough = (q: OperandSelect): boolean =>
	q.limit.kind === "all" && q.offset.kind === "none" && bodyFiltered(q.body)

const bodyFiltered = (body: OperandBody): boolean => {
	switch (body.kind) {
		case "core":
			return true
		case "select":
			return filtersThrough(body)
		case "setOp":
			return (
				(body.op === "UNION" || body.op === "UNION ALL") &&
				body.arms.every((arm) => arm.kind === "core" || filtersThrough(arm))
			)
	}
}

/**
 * Whether a core keeps each row of its sources that its conditions keep as one row of its own, or as one with every
 * other of the same values (DISTINCT): no grouping, HAVING, DISTINCT ON or call over many rows, so a condition over its
 * rows is a condition over its sources'.
 */
const coreFiltered = (body: BodyCore): boolean =>
	body.groupBy.length === 0 &&
	body.having.length === 0 &&
	typeof body.distinct === "boolean" &&
	![...body.targets.map((t) => t.expr), ...conjunctsOf(body.where)].some(holdsRows)

/**
 * Every name a FROM source binds within a core, at any depth: its own sources', those of its derived tables' and its
 * sub-links' queries, and a probe's inner read's.
 */
const namesWithin = (body: BodyCore): ReadonlySet<string> => {
	const out = new Set<string>()
	visitSelect(
		{
			kind: "select",
			with: { kind: "none" },
			body,
			orderBy: [],
			limit: { kind: "all" },
			offset: { kind: "none" },
			fence: "none"
		},
		{
			...inertVisitor,
			fromItem: (item) => {
				if (item.kind === "joins") {
					return
				}
				out.add(sourceQualifier(item))
				if (item.kind === "probe") {
					out.add(item.inner)
				}
			}
		}
	)
	return out
}

/**
 * An expression with each column of a source `renamed` names at its own level qualified by the name it is renamed to;
 * a sub-link's query, a level of its own, as it is.
 */
const renamedAtLevel = (e: Expr, renamed: ReadonlyMap<string, string>): Expr =>
	transformExpr(e, {
		...identityHooks,
		expr: (x) => {
			const to = x.kind === "column" && x.table !== undefined ? renamed.get(x.table) : undefined
			return to === undefined ? x : { ...x, table: to }
		},
		select: (_, original) => original
	})

/**
 * The equalities of the core a derived table stands in (equalitiesOf) that bind its columns, carried into each core its
 * rows come through (filtersThrough, coreFiltered): each column that core's target at the column's place is a column of
 * the core's sources, through its casts and collations (uncast), named as that column, the other side seeing the names
 * it saw, apart from every name the core binds (Statement.apart): a view's definition is lowered apart from the
 * statement that reads it (Walk #defined), so its aliases may be the statement's own. A UNION's arms cast each column
 * to the type the union's rows take, a value the column holds (metis's ReadAloud, each arm's child to text and number
 * to bigint, read at the sitting a stamp is read for). A UNION's every arm so reads the key the derived table is read
 * at, as a DISTINCT's or an `OFFSET 0`'s core does: a filter above it is a filter of each arm, which reads no row the
 * filter drops. None into a query or a core that keeps a row by others, so a group binds through it only where it
 * filters its rows.
 */
const pushedInto = (
	source: DerivedSource,
	conditions: ReadonlyArray<Scoped>,
	statement: Statement
): Pushed => {
	if (!filtersThrough(source.query)) {
		return noPush
	}
	const names = selectColumns(source.query)
	return (body) => {
		if (!coreFiltered(body)) {
			return []
		}
		const lineage = (e: Value): Expr | undefined => {
			if (e.kind !== "column" || e.table !== source.alias) {
				return undefined
			}
			const target = body.targets[names.indexOf(e.column)]
			const value = target === undefined ? undefined : uncast(target.expr)
			return value?.kind === "column" ? value : undefined
		}
		const within = namesWithin(body)
		return conditions
			.flatMap((c) => scopedEqualities(c, statement))
			.flatMap(([l, r]): ReadonlyArray<Scoped> => {
				const left = lineage(l.expr)
				const right = lineage(r.expr)
				if (left !== undefined && right === undefined) {
					const side = statement.apart(r, within)
					return [{ ...side, expr: eq(left, side.expr) }]
				}
				if (right !== undefined && left === undefined) {
					const side = statement.apart(l, within)
					return [{ ...side, expr: eq(side.expr, right) }]
				}
				return []
			})
	}
}

/**
 * Whether an expression of a core is a value the call holds once, from `own`, the aliases of the core's sources that are
 * such a row (callRow): a placeholder, a literal, a column of one of `own`, or a builtin operator, cast or call that
 * computes over no rows, over such values alone. No subquery, no schema function and no other name is one: each may
 * read a stored row, or a row of the call's many.
 */
const callValue = (e: Expr, own: ReadonlySet<string>): boolean => {
	switch (e.kind) {
		case "param":
		case "clock":
		case "literal":
			return true
		case "column":
			return e.table !== undefined && own.has(e.table)
		case "call":
			return (
				e.fn.kind === "builtin" &&
				overRowsOf(e) === undefined &&
				callOperands(e).every((o) => callValue(o, own))
			)
		case "and":
		case "or":
		case "greatest":
		case "least":
		case "coalesce":
		case "not":
		case "isNotNull":
		case "isTrue":
		case "cast":
		case "collate":
		case "access":
		case "negate":
		case "complement":
		case "lowerAscii":
		case "binary":
		case "nullif":
		case "subscript":
		case "attribute":
		case "between":
		case "inList":
		case "equalsAny":
		case "among":
		case "rowCompare":
		case "composite":
		case "imageDiffers":
		case "rowJson":
		case "case":
		case "simpleCase":
		case "exhaustiveCase":
			return operandsOf(e).every((o) => callValue(o, own))
		case "exists":
		case "subquery":
		case "array":
		case "domainValue":
		case "excluded":
		case "field":
		case "plSpecial":
		case "plVar":
		case "regclass":
		case "returning":
		case "user":
			return false
	}
}

/**
 * Whether a derived table's query yields one row at most, each of its values one the call holds once: one core under no
 * WITH, grouping, HAVING or membership (a membership reads its rows), each of its sources such a row itself, a
 * context's fact or a derived table of one, and each expression it holds, its targets', conditions', order's and
 * bounds', a value over them alone (callValue). A column bound to it binds one value for the call, as a column bound to
 * the context's fact itself does (facts.ts ReadGroup `one`): a write reads a context's fact through such derived
 * tables, which rename and cast its claims.
 */
const callRow = (q: OperandSelect): boolean => {
	const body = q.body
	if (
		q.with.kind !== "none" ||
		body.kind !== "core" ||
		body.groupBy.length > 0 ||
		body.having.length > 0 ||
		body.among.length > 0
	) {
		return false
	}
	const sources = sourcesOf(body.from)
	if (!sources.every(({ source }) => nameOf(source)[1] === "one")) {
		return false
	}
	const own = new Set(sources.map(({ source }) => nameOf(source)[0]))
	return [
		...body.targets.map((t) => t.expr),
		...(typeof body.distinct === "object" ? body.distinct.on : []),
		...conjunctsOf(body.where),
		...sources.flatMap(({ on }) => conjunctsOf(on)),
		...orderExprs(q.orderBy),
		...countsOf(q.limit),
		...countsOf(q.offset)
	].every((e) => callValue(e, own))
}

/**
 * What a source's alias names: a stored table's values, a derived table's that only renames one's columns among them,
 * or the call's own, of one row (a context's fact, a derived table of one, callRow) or many.
 */
const nameOf = (source: FromSource): readonly [string, "table" | OwnRows["rows"]] => {
	switch (source.kind) {
		case "table":
		case "read":
			return [source.alias, "table"]
		case "view":
			return defect(boundView)
		case "cte":
			return [sourceQualifier(source), "many"]
		case "context":
			return [source.alias, "one"]
		case "probe":
			return [source.alias, "table"]
		case "derived": {
			const projection = projectionOf(source)
			if (projection !== undefined) {
				return [source.alias, "table"]
			}
			return [source.alias, callRow(source.query) ? "one" : "many"]
		}
		case "enclosing":
		case "transition":
		case "function":
		case "arrays":
		case "values":
			return [source.alias, "many"]
	}
}

/**
 * What a source's alias names where `ctes` are in scope (nameOf): a stored table's source names its rows (Stored); an
 * own source names its rows with the binding each of
 * its columns carries (OwnRows `bound`): a context's each its field's, a relation input's arrays each its field's, a
 * derived table's or a query CTE's each its query's (Statement.columnBindings).
 */
const namedIn = (
	source: FromSource,
	ctes: Ctes,
	statement: Statement,
	scope: Scope
): readonly [string, Named] => {
	const [alias, named] = nameOf(source)
	if (named === "table") {
		return [alias, storedOf(source, statement.names)]
	}
	return [alias, { kind: "own", rows: named, bound: ownColumns(source, ctes, statement, scope) }]
}

/**
 * The rows of each UNION an earlier statement's fill stashed in a carrier (laterOf), as one source reading the carrier
 * holds them, by the source and the node its setting carries: a source's rows are the carrier's rows once, so the
 * columns one source reads of one UNION's rows pair by arm, but two sources reading the carrier, whose rows a join
 * pairs however it pairs them, hold two.
 */
const carrierRows = new WeakMap<FromSource, WeakMap<object, object>>()

/** A binding a carrier's setting carries (Statement `settings`) as the source `source` reading it carries it
 * (carrierRows): a UNION's rows as that source's, its arms and a computed value's inputs each so. */
const atSource = (by: CallBinding, source: FromSource): CallBinding => {
	switch (by.kind) {
		case "union":
			return unionAtSource(by, source)
		case "class":
			return classUnions(by, (u) => unionAtSource(u, source))
		case "computed":
			return {
				...by,
				inputs: by.inputs.map((i) => ({ field: i.field, by: atSource(i.by, source) }))
			}
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "placed":
			return by
	}
}

/** A UNION's column a carrier's setting carries as the source `source` reading it carries it (atSource). */
const unionAtSource = (by: CallUnion, source: FromSource): CallUnion => ({
	kind: "union",
	node: carrierRows
		.getOrInsertComputed(source, () => new WeakMap())
		.getOrInsertComputed(by.node, () => ({})),
	via: by.via,
	arms: mapArms(by.arms, (arm) => atSource(arm, source))
})

/** A class (CallClass) with each UNION's column among its members as `f` makes it, its placed fields as they are. */
const classUnions = (c: CallClass, f: (u: CallUnion) => CallUnion): CallClass => ({
	kind: "class",
	members: mapArms(c.members, (m) => (m.kind === "union" ? f(m) : m))
})

/**
 * The binding each column of an own source carries (OwnRows `bound`), none where it carries none: a context's its
 * claim, a relation input's its field, a VALUES list's what its one row's items carry (rowBindings), a derived table's
 * what its query carries, and a query CTE's what its query carries, a stored table's column through the CTE's source
 * (BoundTo `via`), whose read stands in the CTE's own body, which the reader reaches through its use of the CTE; a
 * carrier's what the earlier statement's fill of each setting stashed, as the source holds it (atSource).
 */
const ownColumns = (
	source: FromSource,
	ctes: Ctes,
	statement: Statement,
	scope: Scope
): ReadonlyMap<string, BoundTo> => {
	if (source.kind === "context") {
		return new Map(
			source.columns.map((c) => [
				c.column.name,
				{ kind: "context", context: source.context, field: c.field }
			])
		)
	}
	if (source.kind === "arrays") {
		switch (source.source.kind) {
			case "columns":
			case "input":
				return new Map(
					(source.source.kind === "input"
						? boundArraysOf(source.source.arrays)
						: source.source
					).columns.flatMap((c): ReadonlyArray<readonly [string, CallBinding]> => {
						const fill = statement.slotOf(c.array.number)
						return fill.kind === "input" ? [[c.definition.name, fill]] : []
					})
				)
			case "setting":
				return new Map(
					source.source.columns.flatMap((c): ReadonlyArray<readonly [string, CallBinding]> => {
						const setting = settingRead(c.array)
						const by = setting === undefined ? undefined : statement.settings.get(setting)
						return by === undefined ? [] : [[c.definition.name, atSource(by, source)]]
					})
				)
			case "count":
			case "carried":
				return new Map()
		}
	}
	if (source.kind === "values") {
		return rowBindings(source.rows, source.columns, scope, statement.slotOf)
	}
	const ref = source.kind === "cte" ? ctes.get(source.name) : undefined
	if (ref?.kind === "write") {
		return returnedColumns(ref, statement)
	}
	const defined = definedOf(source, ctes, scope)
	if (defined === undefined) {
		return new Map()
	}
	return throughSource(
		statement.columnBindings(defined.query, defined.columns, defined.ctes, defined.scope),
		source
	)
}

/**
 * The bindings a source's query carries (Statement.columnBindings) as the source carries them: a derived table's
 * themselves, a query CTE's each through the source (carriedThrough).
 */
const throughSource = (
	carried: ReadonlyMap<string, BoundTo>,
	source: FromSource
): ReadonlyMap<string, BoundTo> =>
	source.kind === "derived"
		? carried
		: new Map(
				[...carried].map(([column, by]): readonly [string, BoundTo] => [
					column,
					carriedThrough(by, source)
				])
			)

/**
 * An UPDATE's or a DELETE's target as its walk reads it, one source per statement, so a reader of its RETURNING names
 * the read that found each row it wrote (returnedColumns). A data-modifying CTE stands only in its statement's own
 * WITH, which the statement's body walks, so that read is the statement body's, wherever its RETURNING rows are read
 * (`writtenTargets`).
 */
const writeTargets = new WeakMap<Update | Delete, FromSource>()
const writtenTargets = new WeakSet<StoredAt>()
const writeTarget = (s: Update | Delete): FromSource =>
	writeTargets.getOrInsertComputed(s, () => {
		const target: FromSource = { kind: "table", table: s.table, alias: s.alias }
		writtenTargets.add(target)
		return target
	})

/**
 * A binding a query CTE's column carries, as the source `source` that reads the CTE carries it up: a stored table's
 * column through `source` too (BoundTo `column` `via`), but a column of a write's target (`writtenTargets`), whose
 * read is the statement body's however many query CTEs carry it; a UNION's column so, its rows through `source` and
 * each arm's binding carried so, and a computed value's inputs each so.
 */
const carriedThrough = (by: BoundTo, source: FromSource): BoundTo => {
	switch (by.kind) {
		case "column":
			return writtenTargets.has(by.of.at) ? by : { ...by, via: [source, ...by.via] }
		case "union":
			return {
				kind: "union",
				node: by.node,
				via: [source, ...by.via],
				arms: mapArms(by.arms, (arm) => carriedThrough(arm, source))
			}
		case "class":
			return classUnions(by, (u) => unionThrough(u, source))
		case "computed":
			return {
				...by,
				inputs: by.inputs.map((i) => ({ field: i.field, by: callThrough(i.by, source) }))
			}
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "placed":
			return by
	}
}

/** A UNION's column a query CTE's column carries, as the source `source` that reads the CTE carries it up
 * (callThrough). */
const unionThrough = (by: CallUnion, source: FromSource): CallUnion => ({
	kind: "union",
	node: by.node,
	via: [source, ...by.via],
	arms: mapArms(by.arms, (arm) => callThrough(arm, source))
})

/** A call binding a query CTE's column carries, as the source `source` that reads the CTE carries it up
 * (carriedThrough). */
const callThrough = (by: CallBinding, source: FromSource): CallBinding => {
	switch (by.kind) {
		case "union":
			return unionThrough(by, source)
		case "class":
			return classUnions(by, (u) => unionThrough(u, source))
		case "computed":
			return {
				...by,
				inputs: by.inputs.map((i) => ({ field: i.field, by: callThrough(i.by, source) }))
			}
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "placed":
			return by
	}
}

/**
 * The columns of an UPDATE's target whose value its write leaves as its target's read found it: every column but one
 * it assigns another value (keeps) and a stored generated column over one of those (regeneratedBy).
 */
const unchangedBy = (s: Update, names: ExtractNames): ((column: string) => boolean) => {
	const assigned = new Set(s.set.flatMap((a) => (keeps(a, s.alias) ? [] : [a.column])))
	const changed = new Set([
		...assigned,
		...regeneratedBy(names.relationOf(s.table), assigned, names).map((g) => g.column)
	])
	return (column) => !changed.has(column)
}

/**
 * The stored generated columns of `relation`'s table (ExtractNames `generatedOf`) an update that assigns the columns
 * `assigned` another value (keeps) changes, which PostgreSQL computes again from the row it writes: each whose
 * generation expression reads one of those (generationReads).
 */
const regeneratedBy = (
	relation: string | undefined,
	assigned: ReadonlySet<string>,
	names: ExtractNames
): ReadonlyArray<Generation> =>
	(relation === undefined ? [] : names.generatedOf(relation)).filter((g) =>
		generationReads(g).some((column) => assigned.has(column))
	)

/** The columns of the row a generation expression reads (Generation `expr`), each once, in column order. */
const generationReads = (g: Generation): ReadonlyArray<string> =>
	[
		...new Set(
			levelPreorder(g.expr).flatMap((x) =>
				x.kind === "column" && x.table === undefined ? [x.column] : []
			)
		)
	].toSorted(compareStrings)

/**
 * The column of a data-modifying statement's target a RETURNING target reads that holds the value its target's read
 * found: of a DELETE, the row's own column or its old one, the row it removes as it found it; of an UPDATE, its old
 * column, or the row's own or its new one where the update leaves it (unchangedBy). None of any other target: a
 * DELETE's new row is NULL, an UPDATE's changed column holds the value it assigns.
 */
const foundColumn = (body: Update | Delete, e: Expr, names: ExtractNames): string | undefined => {
	if (e.kind === "returning" && e.side === "old") {
		return e.column
	}
	const own =
		e.kind === "column" && e.table === body.alias
			? e.column
			: e.kind === "returning" && body.kind === "update"
				? e.column
				: undefined
	return own === undefined || (body.kind === "update" && !unchangedBy(body, names)(own))
		? undefined
		: own
}

/**
 * The binding each column of a data-modifying CTE's rows carries (OwnRows `bound`): of a DELETE or an UPDATE, each
 * RETURNING target that is a column of its target holding the value its target's read found (foundColumn), the field
 * of the row that read found (BoundTo `column`), so the column holds what that read binds the field to: a copy write's
 * UPDATE of an owner's members at the keys its owner's UPDATE returns is bound at the owner's key that UPDATE is
 * (write/family/copies.ts). Of a plain INSERT (no ON CONFLICT), which returns only rows it inserted, each RETURNING
 * target that is a column it writes, what its source carries into that column (insertValues), the row as it wrote it:
 * so a verdict that reads such an INSERT's rows alone binds a read at their key to the request's values, as one joining
 * them back to the requests did. None of an INSERT's under ON CONFLICT, whose DO SELECT returns stored rows it met, nor
 * a MERGE's.
 */
const returnedColumns = (
	ref: Extract<CteRef, { readonly kind: "write" }>,
	statement: Statement
): ReadonlyMap<string, BoundTo> => {
	const body = ref.body
	switch (body.kind) {
		case "insert": {
			if (body.onConflict.kind !== "none") {
				return new Map()
			}
			const values = insertValues(body, ref.ctes, statement)
			const name = insertName(body)
			return new Map(
				body.returning.flatMap((t, i): ReadonlyArray<readonly [string, BoundTo]> => {
					const column = ref.columns[i]
					const e = uncast(t.expr)
					const written =
						(e.kind === "column" && e.table === name) ||
						(e.kind === "returning" && e.side === "new")
							? values.get(e.column)
							: undefined
					return column === undefined || written === undefined ? [] : [[column, written]]
				})
			)
		}
		case "merge":
			return new Map()
		case "delete":
		case "update": {
			const stored = storedAt(writeTarget(body), body.table, undefined, statement.names)
			return new Map(
				body.returning.flatMap((t, i): ReadonlyArray<readonly [string, BoundTo]> => {
					const column = ref.columns[i]
					const own = foundColumn(body, uncast(t.expr), statement.names)
					const field = own === undefined ? undefined : storedField(stored, own)
					return column === undefined || field === undefined
						? []
						: [[column, { kind: "column", of: stored, field, via: [] }]]
				})
			)
		}
	}
}

/**
 * The rows a plain INSERT's RETURNING yields, read as its source query's rows (CteRef `query`): each row one the INSERT
 * inserted, a row of its source, which a plain INSERT (no ON CONFLICT) writes exactly, raising rather than returning
 * where a row meets an occupant (PostgreSQL 19 nodeModifyTable.c ExecInsert, ExecProcessReturning; every grizzle
 * primary key is NOT DEFERRABLE, so its unique check runs inline). A reader of the INSERT's rows so reads through its
 * source's reads, as it read through a join of the rows with the requests before: each row it counts or filters comes
 * through the source's positive reads (analysis/isolation/seals.ts rowPathOf), derived from the statement's lineage,
 * never from a join's shape; the columns it reads are bound by returnedColumns. None for an INSERT under ON CONFLICT,
 * whose DO SELECT returns stored rows it met, for one of a VALUES source, and for any other write.
 */
const insertedRowQueries = new WeakMap<
	Extract<CteRef, { readonly kind: "write" }>,
	Extract<CteRef, { readonly kind: "query" }> | "none"
>()
const insertedRows = (
	ref: Extract<CteRef, { readonly kind: "write" }>
): Extract<CteRef, { readonly kind: "query" }> | undefined => {
	const made = insertedRowQueries.getOrInsertComputed(ref, () => {
		const body = ref.body
		return body.kind !== "insert" || body.onConflict.kind !== "none" || body.source.kind !== "query"
			? "none"
			: {
					kind: "query",
					query: body.source.query,
					columns: selectColumns(body.source.query),
					scope: ref.scope,
					ctes: ref.ctes,
					reader: ref.reader
				}
	})
	return made === "none" ? undefined : made
}

/** The names of a body's columns as its targets give them: its first core's aliases, which name a set operation's. */
const targetNames = (body: OperandBody): ReadonlyArray<string | undefined> => {
	switch (body.kind) {
		case "core":
			return body.targets.map((t) => (t.name.kind === "as" ? t.name.alias : undefined))
		case "select":
			return targetNames(body.body)
		case "setOp": {
			const [first] = body.arms
			return first.kind === "core" ? targetNames(first) : targetNames(first.body)
		}
	}
}

/**
 * What a conjunct states of the values its sides hold (equalitiesOf), as the lowering states a column's value
 * (lower/conservative/context.ts ColumnValue): its equalities, each of its two sides, and the names its sides see
 * beyond the names the conjunct sees (`named`): the rows of an array a side is among, and the sources of the row an
 * existence test or a derived table joined inner finds (foundStated, derivedStated).
 */
interface Stated {
	readonly equalities: ReadonlyArray<Equality>
	readonly named: ReadonlyArray<readonly [string, Named]>
}

const statesNothing: Stated = { equalities: [], named: [] }

/** Two values a conjunct holds equal (Stated `equalities`), each read of its value (Value), never of its spelling. */
type Equality = readonly [Value, Value]

/** The equality of the values `l` and `r` spell (Equality). */
const equality = (l: Expr, r: Expr): Equality => [uncast(l), uncast(r)]

/**
 * The column of the rows a membership's `i`-th column is among, as its conditions name it (equalitiesOf,
 * amongConditions): `?element` for an array's one column and a membership's first, `?element:<i>` for each after it,
 * names no SQL column is.
 */
const amongElement = (i: number): string => (i === 0 ? "?element" : `?element:${i}`)

/**
 * The equalities a conjunct states (Stated), the one place the isolation facts read a condition as binding a value:
 * every read's keys (bindingsOf), every query's carried columns (Statement columnBindings) and every condition pushed
 * into a derived table (pushedInto) read a conjunct through it. A value `equal` to another, an `=`'s two sides, a row
 * equality's each pair of its items, in their order, as PostgreSQL compares two rows of one length item by item (and a
 * row equal to another holds each item equal to the other's); or a value `among` an array query's values, `x = ANY
 * (ARRAY(<query>))`'s `x` and the query's one target, as a column (amongElement) of the query's rows under a name of
 * their own (Statement among), an own source of many rows whose column carries the binding the target carries in every
 * row the query yields (columnBindings, the query seeing `ctes` and `scope`). Sound as a join of
 * `x`'s row to the query's rows at the target is: every value `x` holds where the conjunct holds is the target's in
 * some row the query yields, so a key among a CTE's values of its column is as bound as that column is, to a field of
 * the call's input where every row's is that field's, to a stored row's where every row's is that row's, and to
 * nothing where the column carries nothing (an existence test's right side read at its left side's keys,
 * write/probe.ts amongHeld's keys among a held CTE's); or, an existence test `EXISTS (<query>)`, what the row it finds
 * states (foundStated): where the conjunct holds, its query finds a row, which holds its conditions. None for any other
 * conjunct, a negated test among them, which finds none. A level's membership (sql/ast.ts Among) is no conjunct: its
 * columns' equalities are amongStated's, one row of its rows for them all.
 */
const equalitiesOf = (e: Expr, ctes: Ctes, scope: Scope, statement: Statement): Stated => {
	if (e.kind === "among") {
		const among = statement.membership(e.among, ctes, scope)
		return {
			equalities: [equality(e.among.columns[0].expr, col(among.alias, amongElement(0)))],
			named: [[among.alias, among.rows]]
		}
	}
	if (e.kind === "equalsAny") {
		const among = statement.among(e, ctes, scope)
		return among === undefined
			? statesNothing
			: {
					equalities: [equality(e.expr, col(among.alias, amongElement(0)))],
					named: [[among.alias, among.rows]]
				}
	}
	if (e.kind === "exists") {
		return e.not ? statesNothing : foundStated(e.query, ctes, scope, statement)
	}
	return { equalities: equalPairs(e).map(([l, r]) => equality(l, r)), named: [] }
}

/**
 * The one core of a query each row of which is a row of the core's sources its conditions hold (foundStated,
 * keyedSet): a core under no WITH that neither groups nor aggregates. None for any other query: an aggregate over no
 * rows is a row its conditions need not hold, a group's row holds them only of some row of the group, and a set
 * operation's rows are its arms'.
 */
const plainCore = (q: OperandSelect): SelectCore | undefined => {
	const body = q.body
	return q.with.kind === "none" &&
		body.kind === "core" &&
		!isNonEmpty(body.groupBy) &&
		body.having.length === 0 &&
		!body.targets.some((t) => aggregating(t.expr))
		? body
		: undefined
}

/**
 * What a row a query yields states of the values its conditions read where the query sees `scope` (equalitiesOf, the
 * row an existence test finds, and derivedStated, the row a derived table joined inner yields): a row of a plain core
 * (plainCore) is a row of the core's sources its conditions hold, so the equalities its conditions state (coreStated)
 * hold of the values in it, each side seeing the core's own sources' names (namedAfter) and the names its conditions
 * name besides (Stated `named`). A column outside the query that they equate with a column of the core's stored
 * table's source is so the column of a row that source's read finds (bindingsOf), and one they equate with an own
 * source's column what that column carries (ownBinding): `WHERE EXISTS (SELECT 1 FROM adjoins AS a WHERE a.next = 3
 * AND a.room = r.id)` holds r's id the room of an Adjoins row whose next is 3, which the test's read found, as `FROM
 * adjoins AS a, room AS r WHERE ...` does, and a row policy's filter function, which holds its relation's rows to its
 * argument by such a test of a VALUES row of it (write/entry/render.ts renderFilter), binds a read it makes at the
 * column so equated to the argument, the policed row's field. Nothing for any other query.
 */
const foundStated = (q: OperandSelect, ctes: Ctes, scope: Scope, statement: Statement): Stated => {
	const core = plainCore(q)
	if (core === undefined) {
		return statesNothing
	}
	const sources = sourcesOf(core.from)
	const own = namedAfter(sources, ctes, statement, scope)
	const stated = coreStated(
		sources,
		core.where,
		core.among,
		ctes,
		new Map([...scope, ...own]),
		statement
	)
	return {
		equalities: stated.flatMap((s) => s.equalities),
		named: [...own, ...stated.flatMap((s) => s.named)]
	}
}

/**
 * What every row of a core states of its sources' values, `seen` its scope with its own sources' names (bindingsOf's
 * keying, Statement columnBindings): its WHERE's conjuncts' (equalitiesOf), its memberships' (amongStated), its inner
 * joins' conditions', and what the row each source it joins inner yields states (derivedStated), in that order.
 */
const coreStated = (
	sources: ReadonlyArray<JoinedSource>,
	where: ReadonlyArray<Expr>,
	among: ReadonlyArray<Among>,
	ctes: Ctes,
	seen: Scope,
	statement: Statement
): ReadonlyArray<Stated> => [
	...conjunctsOf(where).map((e) => equalitiesOf(e, ctes, seen, statement)),
	...among.map((a) => amongStated(a, ctes, seen, statement)),
	...innerConditions(sources).map((e) => equalitiesOf(e, ctes, seen, statement)),
	...innerStated(sources, ctes, seen, statement)
]

/**
 * What the rows a core's sources joined inner yield state (derivedStated), each source seeing `scope`, the core's own
 * sources' names among it: a row of the core is a row of each such source, a derived table's a row of its query, so
 * what that row states holds in it (metis G2: `FROM open AS o, LATERAL (SELECT ... FROM clerk_account AS a WHERE
 * o.child = a.person ...)`, o's child the person of the account the call's session holds). A LEFT JOIN's source
 * states nothing: a row of the core need not hold one of its rows.
 */
const innerStated = (
	sources: ReadonlyArray<JoinedSource>,
	ctes: Ctes,
	scope: Scope,
	statement: Statement
): ReadonlyArray<Stated> =>
	sources.flatMap((s) =>
		s.join === "inner" ? [derivedStated(s.source, ctes, scope, statement)] : []
	)

/**
 * What the row a FROM source yields states (foundStated): a derived table's, what its query's row states, whatever
 * DISTINCT, OFFSET or LIMIT keeps of its rows, LATERAL or not, as a derived table not LATERAL reads only names around
 * its core; nothing for a renaming projection, which has no condition, or for any other source, whose own conditions
 * key its read alone.
 */
const derivedStated = (
	source: FromSource,
	ctes: Ctes,
	scope: Scope,
	statement: Statement
): Stated => {
	switch (source.kind) {
		case "derived":
			return projectionOf(source) === undefined
				? foundStated(source.query, ctes, scope, statement)
				: statesNothing
		case "table":
		case "read":
		case "view":
		case "probe":
		case "cte":
		case "enclosing":
		case "transition":
		case "function":
		case "values":
		case "arrays":
		case "context":
			return statesNothing
	}
}

/**
 * What a row states as conditions seeing `scope` (Stated): each equality a condition `=` of its two sides, seeing the
 * names its sides name besides, as a conjunct's sides see them (scopedEqualities).
 */
const statedConditions = (stated: Stated, scope: Scope, ctes: Ctes): ReadonlyArray<Scoped> => {
	const seen = statedScope(stated, scope)
	return stated.equalities.map(([l, r]): Scoped => ({ expr: eq(l, r), scope: seen, ctes }))
}

/** The names the sides of what a condition states see (Stated): those the condition sees and those its sides name. */
const statedScope = (stated: Stated, scope: Scope): Scope =>
	isNonEmpty(stated.named) ? new Map([...scope, ...stated.named]) : scope

/**
 * The pairs of values a conjunct holds equal by PostgreSQL's equality alone (equalitiesOf): an `=`'s two sides, a row
 * equality's each pair of its items, in their order; none for any other conjunct.
 */
const equalPairs = (e: Expr): ReadonlyArray<readonly [Expr, Expr]> => {
	if (e.kind === "rowCompare") {
		return e.op === "=" ? e.pairs : []
	}
	return e.kind === "binary" && e.op === "=" ? [[e.left, e.right]] : []
}

/**
 * The equalities a condition states (equalitiesOf), each side seeing the names the condition sees and those its sides
 * name besides (Stated `named`).
 */
const scopedEqualities = (
	{ expr, scope, ctes }: Scoped,
	statement: Statement
): ReadonlyArray<readonly [ScopedValue, ScopedValue]> => {
	const stated = equalitiesOf(expr, ctes, scope, statement)
	const seen = statedScope(stated, scope)
	return stated.equalities.map(([l, r]): readonly [ScopedValue, ScopedValue] => [
		{ expr: l, scope: seen, ctes },
		{ expr: r, scope: seen, ctes }
	])
}

/**
 * The equalities a level's membership states (sql/ast.ts Among), as equalitiesOf states an array's: each of its columns
 * equal to its rows' column of it (amongElement) under one name of their own (Statement membership), an own source of
 * many rows whose columns carry the bindings the rows' targets carry in every row they yield, so the columns of one
 * membership are one row of it, whatever binding each column carries (an existence test's right side read at its left
 * side's key tuples, lower/conservative/semi-join/exists.ts atLeftKeys, context.ts restrictedBy).
 */
const amongStated = (among: Among, ctes: Ctes, scope: Scope, statement: Statement): Stated => {
	const own = statement.membership(among, ctes, scope)
	return {
		equalities: among.columns.map((c, i) => equality(c.expr, col(own.alias, amongElement(i)))),
		named: [[own.alias, own.rows]]
	}
}

/** The memberships `among` of a level as conditions seeing `scope` (amongStated, statedConditions). */
const amongConditions = (
	among: ReadonlyArray<Among>,
	scope: Scope,
	ctes: Ctes,
	statement: Statement
): ReadonlyArray<Scoped> =>
	among.flatMap((a) => statedConditions(amongStated(a, ctes, scope, statement), scope, ctes))

/**
 * The value an expression denotes, as the analysis reads it: the expression through its casts and collations, which keep
 * the value it is equal to, so no spelling of one value (a placeholder, a cast of it, a cast of that) reads as another.
 * Only `uncast` makes one, so every binding a statement's value carries (valueBinding, valueOf) is read of the value,
 * never of its spelling.
 */
type Value = Exclude<Expr, { readonly kind: "cast" | "collate" }>

/** The value `e` denotes (Value). */
const uncast = (e: Expr): Value => (e.kind === "cast" || e.kind === "collate" ? uncast(e.expr) : e)

/** The name a closure joins a column of a source by (equalityClosure): its alias and its name, none for any other
 * expression, through its casts. */
const columnName = (e: Expr): string | undefined => {
	const u = uncast(e)
	return u.kind === "column" && u.table !== undefined
		? JSON.stringify([u.table, u.column])
		: undefined
}

/**
 * The binding an expression of a core carries, where it carries one (BoundTo): a value the statement spells
 * (valueBinding), through casts; or a column of a source among `named`, the core's sources, what that column carries
 * (carriedAt). None for any other: a computed value, a column of many own rows that carries nothing.
 */
const carriedBinding = (
	e: Expr,
	named: ReadonlyMap<string, Named>,
	slotOf: (n: number) => SlotFill
): BoundTo | undefined =>
	valueOf(uncast(e), slotOf, (table, column) => carriedAt(named, table, column))

/**
 * The binding the value `v` carries (Value): a value the statement spells (valueBinding); a column of a named source,
 * what `column` reads of it there; none for any other value. Every reader of what an expression binds reads it here,
 * of its value, so two spellings of one value bind one binding wherever they stand.
 */
const valueOf = (
	v: Value,
	slotOf: (n: number) => SlotFill,
	column: (table: string, column: string) => BoundTo | undefined
): BoundTo | undefined =>
	valueBinding(v, slotOf) ??
	(v.kind === "column" && v.table !== undefined ? column(v.table, v.column) : undefined)

/**
 * What a column of a source in scope carries up into the columns of a query that delivers it, whether the source is
 * one of the query's own core or an enclosing core's it reads correlated: a stored table's column, the row its source's
 * read finds (BoundTo `column`); an own source's, the binding its source carries there (OwnRows `bound`), else, of a
 * source of one row, the column itself, one value the call holds, as a read bound to it is (bindingsOf). None for an
 * unknown name, or a column of many own rows that carries nothing: such a column is its own row's value, which a read
 * where the source stands is bound to (ownBinding) and which names no row outside it, so a column equated with it of a
 * query that reads it correlated, a subquery's or a LATERAL derived table's, carries nothing up, and the rows that
 * read the query's column hold their own.
 */
const carriedAt = (named: Scope, table: string, column: string): BoundTo | undefined => {
	const source = named.get(table)
	if (source === undefined) {
		return undefined
	}
	switch (source.kind) {
		case "stored": {
			const field = storedField(source, column)
			return field === undefined ? undefined : { kind: "column", of: source, field, via: [] }
		}
		case "own":
			return (
				source.bound.get(column) ??
				(source.rows === "one" ? { kind: "own", alias: table, column, rows: "one" } : undefined)
			)
	}
}

/**
 * What a column of a source the query names outside its own core binds (Scope): a column of an enclosing core's source
 * a query reads correlated, a derived table's or a CTE's, holds one value for each evaluation of the query, what that
 * column carries (carriedAt) where the call or its own rows hold it (callOf), so a CTE whose arms each read their
 * relation at `package = items.package` of the enclosing input carries the input's field in the column it delivers, as
 * a core over the input would; none for a name of its own core, a stored table's column outside it, an enclosing own
 * column that carries nothing, or an unknown name.
 */
const enclosingBinding = (e: Expr, named: Scope, scope: Scope): CallBinding | undefined => {
	const u = uncast(e)
	return u.kind === "column" && u.table !== undefined && !named.has(u.table)
		? callOf(carriedAt(scope, u.table, u.column))
		: undefined
}

/**
 * The names a core's sources add to `scope`, each source named where it stands (namedIn): seeing the names around the
 * core and those of the sources before it, as a LATERAL source sees them, so a lateral read joined to an input carries
 * the input's binding in the columns it delivers; a VALUES list, never LATERAL, the names around the core alone, which
 * its items are walked in (Walk #source).
 */
const namedAfter = (
	sources: ReadonlyArray<JoinedSource>,
	ctes: Ctes,
	statement: Statement,
	scope: Scope
): Map<string, Named> => {
	const named = new Map<string, Named>()
	for (const { source } of sources) {
		const [alias, n] = namedIn(
			source,
			ctes,
			statement,
			source.kind === "values" ? scope : new Map([...scope, ...named])
		)
		named.set(alias, n)
	}
	return named
}

/**
 * The ctid of a stored row as a column carries it (BoundTo `column`): the row's identity in its table, no field, which
 * PostgreSQL forbids a column to be named (heap.c CheckAttributeNamesTypes, a system column's name), so it names no field
 * of any relation.
 */
const rowIdentity = "ctid"

/**
 * How many values a call binding takes for the call (facts.ts bindingRows): a UNION's column's as many as one per row
 * of its arms, or none (`stored`) where an arm is a stored row's field, a computed value's as many as the most its
 * inputs take.
 */
const callRows = (b: CallBinding): "one" | "many" | "stored" => {
	switch (b.kind) {
		case "union":
			return b.arms.some((arm) => callRows(arm) === "stored") ? "stored" : "many"
		case "computed": {
			const rows = b.inputs.map((i) => callRows(i.by))
			return rows.includes("stored") ? "stored" : rows.includes("many") ? "many" : "one"
		}
		case "class":
			return "stored"
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "placed":
			return bindingRows(b)
	}
}

/**
 * The binding a UNION's column carries where its arms carry different ones (BoundTo `union`): each arm's binding, in
 * the arms' order, at the rows of the UNION's body `node`, where every arm binds the column, to a binding the call
 * holds, a stored row's column, one an earlier statement's read found or a UNION's column of such, so each row of the
 * UNION holds its arm's and a key each binds is bound at each one's key; the one arm's where it has one; none where an
 * arm binds none, or an own column, a proposed one or a computed value its own rows feed, which binds no key of the
 * row.
 */
const unionOf = (node: object, arms: ReadonlyArray<BoundTo | undefined>): BoundTo | undefined => {
	const each: Array<BoundTo> = []
	for (const arm of arms) {
		switch (arm?.kind) {
			case "param":
			case "context":
			case "input":
			case "constant":
			case "column":
			case "placed":
			case "union":
			case "class":
				each.push(arm)
				break
			case "computed":
				if (!heldByCall(arm)) {
					return undefined
				}
				each.push(arm)
				break
			case undefined:
			case "own":
			case "proposed":
				return undefined
		}
	}
	const bound = armsOf(each)
	return bound === undefined ? each[0] : { kind: "union", node, via: [], arms: bound }
}

/**
 * The binding a value carries where each of several holds of it, as each row of an INTERSECT is a row of every arm:
 * one the call holds or its own rows carry before a stored row's; none where none does.
 */
const anyHeld = (values: ReadonlyArray<BoundTo | undefined>): BoundTo | undefined =>
	values.find((v) => callOf(v) !== undefined) ?? values.find((v) => v !== undefined)

/** A literal some row of every group a HAVING keeps holds in a column of an own source of its core (heldLiterals). */
interface HeldLiteral {
	readonly alias: string
	readonly column: string
	readonly literal: LiteralValue
}

/**
 * The literal some row of every group a HAVING keeps holds in a column of an own source of its core (`named`), each
 * conjunct `bool_or(<alias>.<column> = <literal>)`'s, either side of its `=`: an aggregate true of a group only where
 * one of its rows holds its argument (write/family/keyset.ts `tagged`'s `holds`). None of any other conjunct, a NOT of
 * one among them, which keeps a group no row of which holds it.
 */
const heldLiterals = (
	having: ReadonlyArray<Expr>,
	named: ReadonlyMap<string, Named>
): ReadonlyArray<HeldLiteral> =>
	conjunctsOf(having).flatMap((c) => {
		if (
			c.kind !== "call" ||
			c.star ||
			c.over !== undefined ||
			c.fn.kind !== "builtin" ||
			c.fn.name !== "bool_or"
		) {
			return []
		}
		const [arg] = c.args
		if (arg?.kind !== "binary" || arg.op !== "=") {
			return []
		}
		const held = (column: Expr, literal: Expr): ReadonlyArray<HeldLiteral> =>
			column.kind === "column" &&
			column.table !== undefined &&
			named.get(column.table)?.kind === "own" &&
			literal.kind === "literal"
				? [{ alias: column.table, column: column.column, literal: literal.value }]
				: []
		return [...held(arg.left, arg.right), ...held(arg.right, arg.left)]
	})

/**
 * Whether a target yields no row whose value is `literal`: it is a literal of another integer, or of the other boolean,
 * which no type either is of makes equal; any other target may.
 */
const otherLiteral = (target: Expr | undefined, literal: LiteralValue): boolean => {
	if (target?.kind !== "literal") {
		return false
	}
	const { value } = target
	return (
		(value.kind === "int" && literal.kind === "int" && value.value !== literal.value) ||
		(value.kind === "bool" && literal.kind === "bool" && value.value !== literal.value)
	)
}

/** The target of a set operation's arm at a place, where its body is a core; none else. */
const armTarget = (arm: SetOperand, at: number): Expr | undefined =>
	arm.kind === "core"
		? arm.targets[at]?.expr
		: arm.body.kind === "core"
			? arm.body.targets[at]?.expr
			: undefined

/** The field a column of a stored table's source is (Stored `field`), or its row's identity, the ctid (rowIdentity). */
const storedField = (source: Stored, column: string): string | undefined =>
	column === rowIdentity ? rowIdentity : source.field(column)

/** A carried binding the call holds or its own rows carry, none for a stored table's column (BoundTo `column`) or a
 * UNION's column an arm of which is one. */
const callOf = (by: BoundTo | undefined): CallBinding | undefined => {
	if (by === undefined || by.kind === "column") {
		return undefined
	}
	if (by.kind !== "union") {
		return by
	}
	const arms = armsOf(by.arms.flatMap((arm) => callOf(arm) ?? []))
	return arms === undefined || arms.length < by.arms.length
		? undefined
		: { kind: "union", node: by.node, via: by.via, arms }
}

/**
 * The carrier setting an expression reads, `current_setting(<setting>)` through casts (sql/carriers.ts carrierReading);
 * none for any other expression.
 */
const settingRead = (e: Expr): string | undefined => {
	const u = uncast(e)
	return u.kind === "call" && u.fn.kind === "builtin" && u.fn.name === "current_setting"
		? textLiteral(u.args[0])
		: undefined
}

/** The text a text literal spells, none for any other expression. */
const textLiteral = (e: Expr | undefined): string | undefined =>
	e?.kind === "literal" && e.value.kind === "text" ? e.value.value : undefined

/**
 * The column a carrier's fill aggregates into a setting's array, `COALESCE(array_agg(<column>), <empty>)`
 * (sql/build.ts rowsArray), through casts (write/carriers/carriers.ts carrierStash); none for any other value, a
 * count's or the empty array's.
 */
const stashedColumn = (value: Expr): Expr | undefined => {
	const rows = uncast(value)
	if (rows.kind !== "coalesce") {
		return undefined
	}
	const aggregate = uncast(rows.args[0])
	if (aggregate.kind !== "call" || aggregate.fn.kind !== "arrayAgg" || aggregate.star) {
		return undefined
	}
	const [only, ...rest] = aggregate.args
	return rest.length === 0 ? only : undefined
}

/**
 * The carrier a value fills, `set_config(<a carrier's setting>, ...)` (write/carriers/carriers.ts carrierStash): its
 * column's array of the core's rows, or a carrier of no column's count of them; none for any other value.
 */
const carrierFill = (value: Expr): string | undefined => {
	const u = uncast(value)
	if (u.kind !== "call" || u.fn.kind !== "builtin" || u.fn.name !== "set_config") {
		return undefined
	}
	const setting = textLiteral(u.args[0])
	return setting === undefined ? undefined : settingCarrier(setting)
}

/** Whether a value is its core's number of rows, `count(*)` with no FILTER or OVER, cast or not. */
const countsItsRows = (value: Expr): boolean => {
	const u = uncast(value)
	return u.kind === "call" && u.star && u.filter === undefined && u.over === undefined
}

/** The carriers a core's values fill (carrierFill), each once, in their order. */
const filledCarriers = (values: ReadonlyArray<Expr>): ReadonlyArray<string> => [
	...new Set(values.flatMap((v) => carrierFill(v) ?? []))
]

/**
 * The carrier a FROM source reads (sql/carriers.ts carrierReading): its columns' arrays, each the setting of one carrier,
 * or a carrier of no column's series over its count; none for any other source.
 */
const readCarrier = (source: FromSource): string | undefined => {
	if (source.kind === "function") {
		const u = uncast(source.call)
		const [, count] = u.kind === "call" ? u.args : []
		const setting = count === undefined ? undefined : settingRead(count)
		return u.kind === "call" &&
			u.fn.kind === "builtin" &&
			u.fn.name === "generate_series" &&
			setting !== undefined
			? settingCarrier(setting)
			: undefined
	}
	if (source.kind !== "arrays" || source.source.kind !== "setting") {
		return undefined
	}
	const carriers = new Set(
		source.source.columns.map((c) => {
			const setting = settingRead(c.array)
			return setting === undefined ? undefined : settingCarrier(setting)
		})
	)
	const [only, ...rest] = carriers
	return rest.length === 0 ? only : undefined
}

/**
 * A binding a carrier's rows carry to every later statement of the flight: one the call holds by itself, a declared
 * parameter's, a context's field's, a relation input's field's, a constant or a generation's over those alone; a stored
 * row's field, which its statement's facts state as the row its read finds (statementFacts, ReadBinding `placed` to
 * every later statement), or one an earlier statement's read found; none for one of a statement's own sources, which
 * names an alias of its statement alone, or a proposed row's.
 */
const settingBinding = (by: BoundTo | undefined): BoundTo | undefined => {
	switch (by?.kind) {
		case "param":
		case "context":
		case "input":
		case "constant":
		case "union":
		case "column":
		case "placed":
		case "class":
			return by
		case "computed":
			return heldByCall(by) ? by : undefined
		case undefined:
		case "own":
		case "proposed":
			return undefined
	}
}

/** Whether two carried bindings bind one value: one call binding (sameBinding), one column of one stored source,
 * carried through the same sources, a UNION's column of one UNION's rows, carried through the same sources, arm by
 * arm, or one generation over such inputs, input by input. */
const sameBoundTo = (a: BoundTo, b: BoundTo): boolean => {
	const sameVia = (x: ReadonlyArray<FromSource>, y: ReadonlyArray<FromSource>): boolean =>
		x.length === y.length && x.every((v, i) => v === y[i])
	switch (a.kind) {
		case "union":
			return (
				b.kind === "union" &&
				a.node === b.node &&
				sameVia(a.via, b.via) &&
				a.arms.length === b.arms.length &&
				a.arms.every((arm, i) => {
					const other = b.arms[i]
					return other !== undefined && sameBoundTo(arm, other)
				})
			)
		case "column":
			return (
				b.kind === "column" && a.of.at === b.of.at && a.field === b.field && sameVia(a.via, b.via)
			)
		case "computed":
			return (
				b.kind === "computed" &&
				a.relation === b.relation &&
				a.field === b.field &&
				a.inputs.length === b.inputs.length &&
				a.inputs.every((input, i) => {
					const other = b.inputs[i]
					return (
						other !== undefined && input.field === other.field && sameBoundTo(input.by, other.by)
					)
				})
			)
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "placed":
			return (
				b.kind !== "union" &&
				b.kind !== "column" &&
				b.kind !== "computed" &&
				b.kind !== "class" &&
				sameBinding(a, b)
			)
		case "class":
			return (
				b.kind === "class" &&
				a.members.length === b.members.length &&
				a.members.every((m, i) => {
					const other = b.members[i]
					return other !== undefined && sameBoundTo(m, other)
				})
			)
	}
}

/**
 * What a value the statement spells binds, where `e` is one: a placeholder's declared scalar parameter, by its name; the
 * declared parameter a clock reading binds, which is one value for the call as a parameter is, so a column equal to it
 * is bound to one value; or a literal, the constant itself, by a copy of its value and its type, so the facts hold no
 * node of the statement, its literal's value and type objects included. None for a stamp's reading or an array's placeholder, which an arrays source reads (ownColumns).
 */
const valueBinding = (e: Value, slotOf: (n: number) => SlotFill): CallBinding | undefined => {
	if (e.kind === "param") {
		const fill = slotOf(e.slot.number)
		return fill.kind === "param" ? { kind: "param", name: fill.name } : undefined
	}
	if (e.kind === "literal") {
		const { value, type } = structuredClone({ value: e.value, type: e.type })
		return { kind: "constant", spelled: printExpr(e), value, type }
	}
	return e.kind === "clock" && e.of.kind === "param"
		? { kind: "param", name: e.of.param }
		: undefined
}

/** The query and column names a source of the call's own rows reads, a derived table's or a query CTE's; none else. */
const definedOf = (
	source: FromSource,
	ctes: Ctes,
	scope: Scope
):
	| {
			readonly query: OperandSelect
			readonly columns: ReadonlyArray<string>
			readonly ctes: Ctes
			readonly scope: Scope
	  }
	| undefined => {
	if (source.kind === "derived") {
		return { query: source.query, columns: selectColumns(source.query), ctes, scope }
	}
	if (source.kind !== "cte" && source.kind !== "enclosing") {
		return undefined
	}
	const ref = ctes.get(source.name)
	return ref?.kind === "query"
		? { query: ref.query, columns: ref.columns, ctes: ref.ctes, scope: ref.scope }
		: undefined
}

/**
 * Whether a condition is the constant false, which no row holds: PostgreSQL 19 folds such a qual to a one-time filter
 * that scans none of its core's sources (createplan.c create_gating_plan).
 */
const constantFalse = (e: Expr): boolean =>
	e.kind === "literal" && e.value.kind === "bool" && !e.value.value

/**
 * Whether a core's FROM yields no row, whatever the tables hold: a condition of its WHERE or its inner joins, or one
 * keying it from the core it is a derived table of (`pushed`), is the constant false; or a source every row comes
 * through yields none itself (emptySource). Then no read of its sources finds a row. `seen` are the queries being
 * judged, a recursive CTE's reference to itself among them, which may yield rows; `carriers` are the carriers that
 * hold no row (Statement `emptyCarriers`).
 */
const rowlessFrom = (
	from: ReadonlyArray<FromItem>,
	where: ReadonlyArray<Expr>,
	pushed: ReadonlyArray<Expr>,
	ctes: Ctes,
	carriers: ReadonlySet<string>,
	seen: ReadonlySet<OperandSelect>
): boolean => {
	const sources = sourcesOf(from)
	return (
		[...conjunctsOf(where), ...innerConditions(sources), ...conjunctsOf(pushed)].some(
			constantFalse
		) || sources.some((s) => s.join === "inner" && emptySource(s.source, ctes, carriers, seen))
	)
}

/**
 * Whether a FROM source yields no row whatever the tables hold: a query CTE's or a derived table's query that yields
 * none (emptyQuery), a data-modifying CTE's that changes no row (changesNoRow), whose RETURNING returns none, or a read
 * of a carrier that holds none (`carriers`, readCarrier); never a table's, a probe's or any other source's.
 */
const emptySource = (
	source: FromSource,
	ctes: Ctes,
	carriers: ReadonlySet<string>,
	seen: ReadonlySet<OperandSelect>
): boolean => {
	const carrier = readCarrier(source)
	if (carrier !== undefined) {
		return carriers.has(carrier)
	}
	const ref = source.kind === "cte" ? ctes.get(source.name) : undefined
	if (ref?.kind === "write") {
		return changesNoRow(ref.body, ctes, carriers, seen)
	}
	const defined = definedOf(source, ctes, new Map())
	return defined !== undefined && emptyQuery(defined.query, defined.ctes, carriers, seen)
}

/**
 * Whether a query yields no row whatever the tables hold, its own WITH's CTEs in scope for its body (emptyBody), judged
 * once per query (emptyQueries), so a statement whose CTEs each read several others is judged in time linear in its
 * queries. A query met again on its own path, a recursive CTE's, is judged to yield rows, which only keeps a read or a
 * binding, so the judgment holds wherever the query is met.
 */
const emptyQuery = (
	q: OperandSelect,
	ctes: Ctes,
	carriers: ReadonlySet<string>,
	seen: ReadonlySet<OperandSelect>
): boolean => {
	if (seen.has(q)) {
		return false
	}
	return emptyQueries
		.getOrInsertComputed(carriers, () => new WeakMap())
		.getOrInsertComputed(q, () =>
			emptyBody(q.body, queryCtes(q.with, ctes), carriers, new Set([...seen, q]))
		)
}

/**
 * Whether a data-modifying statement changes no row whatever the tables hold, so it writes none and its RETURNING
 * returns none: an INSERT whose query yields none (emptyQuery); an UPDATE or a DELETE whose target, joined with its
 * FROM or its USING under its WHERE, yields none (rowlessFrom); never a MERGE, whose WHEN NOT MATCHED BY SOURCE acts on
 * the target's rows with no source row, nor an INSERT of VALUES. Its own WITH's CTEs are in scope for its body.
 */
const changesNoRow = (
	body: Insert | Update | Delete | Merge,
	ctes: Ctes,
	carriers: ReadonlySet<string>,
	seen: ReadonlySet<OperandSelect>
): boolean => {
	switch (body.kind) {
		case "insert":
			return (
				body.source.kind === "query" &&
				emptyQuery(body.source.query, queryCtes(body.with, ctes), carriers, seen)
			)
		case "update":
			return rowlessFrom(
				[writeTarget(body), ...body.from],
				body.where,
				[],
				queryCtes(body.with, ctes),
				carriers,
				seen
			)
		case "delete":
			return rowlessFrom(
				[writeTarget(body), ...body.using],
				body.where,
				[],
				queryCtes(body.with, ctes),
				carriers,
				seen
			)
		case "merge":
			return false
	}
}

/**
 * Each query's emptyQuery, by the carriers that hold no row it is judged under (Statement `emptyCarriers`, one set per
 * statement) and the query: a query names the CTEs it reads lexically, so one query judges one way under one set.
 */
const emptyQueries = new WeakMap<ReadonlySet<string>, WeakMap<OperandSelect, boolean>>()

/**
 * Whether a query body yields no row whatever the tables hold: a core whose FROM yields none (rowlessFrom), unless it
 * aggregates with no GROUP BY, which yields a row over no input; a UNION every arm of which yields none, an INTERSECT
 * some arm of which does, an EXCEPT whose first arm does.
 */
const emptyBody = (
	body: OperandBody,
	ctes: Ctes,
	carriers: ReadonlySet<string>,
	seen: ReadonlySet<OperandSelect>
): boolean => {
	switch (body.kind) {
		case "core":
			return (
				rowlessFrom(body.from, body.where, [], ctes, carriers, seen) &&
				(body.groupBy.length > 0 ||
					![...body.targets.map((t) => t.expr), ...conjunctsOf(body.having)].some(aggregating))
			)
		case "select":
			return emptyQuery(body, ctes, carriers, seen)
		case "setOp": {
			const empty = body.arms.map((arm) =>
				arm.kind === "core"
					? emptyBody(arm, ctes, carriers, seen)
					: emptyQuery(arm, ctes, carriers, seen)
			)
			switch (body.op) {
				case "UNION":
				case "UNION ALL":
					return empty.every((e) => e)
				case "INTERSECT":
					return empty.some((e) => e)
				case "EXCEPT":
					return empty[0] === true
			}
		}
	}
}

/**
 * `e` as its rows hold it where a COALESCE's arguments but one are scalar subqueries of queries that yield no row
 * (emptyQuery), each NULL in every row, which COALESCE passes over: that one argument; else `e` itself.
 */
const nullFolded = (e: Expr, ctes: Ctes, carriers: ReadonlySet<string>): Expr => {
	if (e.kind !== "coalesce") {
		return e
	}
	const [only, ...more] = e.args.filter(
		(a) => a.kind !== "subquery" || !emptyQuery(a.query, ctes, carriers, new Set())
	)
	return only !== undefined && more.length === 0 ? nullFolded(only, ctes, carriers) : e
}

/**
 * The binding each column an INSERT writes carries, where the call holds it, its own rows carry it or a stored row the
 * statement reads holds it: what its VALUES list's columns carry (rowBindings, over no source), or each column its
 * source query carries one in (Statement.columnBindings), a stored table's column among them, the row its source's read
 * finds (BoundTo `column`), so the row proposed there holds that row's field, and a key the borrow rules prove of that
 * row's read is the proposed row's (metis claimSession: PlayerSession's child, the child of the Assignment the
 * session's ClerkAccount keys).
 */
const insertValues = (s: Insert, ctes: Ctes, statement: Statement): ReadonlyMap<string, BoundTo> =>
	s.source.kind === "query"
		? statement.columnBindings(s.source.query, s.columns, ctes, new Map())
		: rowBindings(s.source.rows, s.columns, new Map(), statement.slotOf)

/**
 * The binding each column of a VALUES list carries in every row, an INSERT's source or a FROM item: of a list of one
 * row, each item's that carries one, seeing the names `scope` holds (carriedBinding), so a FROM item's column over an
 * enclosing row carries what that row's column does and a read equated to it binds what a read equated to the item
 * itself would, a stored row's field among them (BoundTo `column`), which a derived table's query, whose enclosing
 * names carry only what the call holds (enclosingBinding), does not carry; none of a list of more rows, whose rows
 * hold different values.
 */
const rowBindings = (
	rows: NonEmptyReadonlyArray<ReadonlyArray<Expr>>,
	columns: ReadonlyArray<string>,
	scope: Scope,
	slotOf: (n: number) => SlotFill
): ReadonlyMap<string, BoundTo> => {
	const [only, ...rest] = rows
	if (rest.length > 0) {
		return new Map()
	}
	return new Map(
		columns.flatMap((column, i): ReadonlyArray<readonly [string, BoundTo]> => {
			const item = only[i]
			const by = item === undefined ? undefined : carriedBinding(item, scope, slotOf)
			return by === undefined ? [] : [[column, by]]
		})
	)
}

/** The write a MERGE's WHEN clause makes, none for DO NOTHING. */
const mergeOp = (w: MergeWhen): WriteFact["op"] | undefined => {
	switch (w.action.kind) {
		case "update":
			return "update"
		case "delete":
			return "delete"
		case "insert":
		case "insertDefault":
			return "insert"
		case "doNothing":
			return undefined
	}
}

/**
 * The row an assignment's value is read over (Walk #assigns): an UPDATE's (`updated`), which names no EXCLUDED; or the
 * row an INSERT's ON CONFLICT DO UPDATE met (`arbitrated`), whose EXCLUDED is the row the INSERT proposed, each
 * column the INSERT lists by the binding its proposed value carries (insertValues), none for a value that carries none.
 * A column it does not list, its default's or a stored generation's (a value computed over the row, no single
 * binding), is none of them, so EXCLUDED of it binds nothing: a lawful write may be refused there, never left unlocked.
 */
type AssignedRow =
	| { readonly kind: "updated" }
	| { readonly kind: "arbitrated"; readonly proposed: ReadonlyMap<string, BoundTo> }

/** An UPDATE's row (AssignedRow `updated`). */
const updatedRow: AssignedRow = { kind: "updated" }

/**
 * What an assignment's value binds over the row `row`, through casts: EXCLUDED.c, of an arbitrated row, what the
 * proposed row's c binds, the value PostgreSQL assigns there, and of an UPDATE's row nothing; a searched CASE what every
 * one of its arms binds (caseBinding); any other value what it carries (carriedBinding).
 */
const assignedBinding = (
	value: Expr,
	scope: Scope,
	slotOf: (n: number) => SlotFill,
	row: AssignedRow
): BoundTo | undefined => {
	const u = uncast(value)
	if (u.kind === "excluded") {
		return row.kind === "arbitrated" ? row.proposed.get(u.column) : undefined
	}
	return u.kind === "case"
		? caseBinding(u, (e) => assignedBinding(e, scope, slotOf, row))
		: carriedBinding(value, scope, slotOf)
}

/**
 * What a searched CASE's value binds, each arm's value bound by `bound`: the ELSE's binding where every WHEN's arm binds
 * it too, its result itself, or, where its result is a column or EXCLUDED's, a value its row holds once, the other side
 * of an `=` among its WHEN's conjuncts (equalPairs) whose one side is that result as written, casts included, so the
 * result equals it wherever the arm is taken; none else. So the value an update assigns a varlena it keeps where it is
 * the stored one's (ir/compare.ts updatedValues), `CASE WHEN t.c = x THEN t.c ELSE x END`, binds what x binds; a WHEN
 * over a cast of the result, which may equate values the result does not hold, or over a computed result, which the
 * arm computes again, equates nothing.
 */
const caseBinding = (
	e: Extract<Expr, { readonly kind: "case" }>,
	bound: (value: Expr) => BoundTo | undefined
): BoundTo | undefined => {
	const otherwise = bound(e.else)
	const equated = (when: Expr, result: Expr): ReadonlyArray<Expr> => {
		if (result.kind !== "column" && result.kind !== "excluded") {
			return []
		}
		const text = printExpr(result)
		return conjunctsIn(when)
			.flatMap(equalPairs)
			.flatMap(([l, r]) => (printExpr(l) === text ? [r] : printExpr(r) === text ? [l] : []))
	}
	const armBinds = (when: Expr, result: Expr, b: BoundTo): boolean =>
		[result, ...equated(when, result)].some((v) => {
			const by = bound(v)
			return by !== undefined && sameBoundTo(by, b)
		})
	return otherwise !== undefined && e.whens.every((w) => armBinds(w.when, w.result, otherwise))
		? otherwise
		: undefined
}

/** Whether an assignment gives its column the value the row `target` names holds there: `SET c = target.c`. */
const keeps = (a: Assignment, target: string | undefined): boolean =>
	a.value.kind === "column" && a.value.table === target && a.value.column === a.column

/**
 * What a carrier's fill aggregates (Statement `fills`): the rows of a core that may yield some, or of cores that each
 * yield none whatever the tables hold, so the carrier's arrays are empty.
 */
type FillFrom = "rows" | "no row"

/**
 * What an assignment's value binds (Walk #assigns): a binding (BoundTo), or a change made only in rows a correlated
 * read finds (KeyedSet); or what a stored generated column an update's assignments change holds in the row it makes
 * (Regenerated).
 */
type SetBinding = BoundTo | KeyedSet | Regenerated

/**
 * A stored generated column an update changes (regeneratedBy), which PostgreSQL computes again from the row it makes:
 * the value of its relation's generated field (`relation`, `field`) over each field its generation reads (`inputs`,
 * generationReads, in field order), bound to what the update assigns there, or, where it assigns nothing there, to the
 * updated row's own column, which the row it makes keeps (facts.ts ReadBinding `computed`, once its inputs resolve in
 * the statement's body).
 */
interface Regenerated {
	readonly kind: "regenerated"
	readonly relation: string
	readonly field: string
	readonly inputs: ReadonlyArray<{ readonly field: string; readonly by: BoundTo }>
}

/**
 * An assignment that changes its column only in the rows whose columns `at` binds (analysis/isolation/facts.ts
 * AssignedValue `keyed`), each to what the correlated read's conditions bind it to (bindingsOf), a binding the call
 * holds or its own rows carry: `SET c = COALESCE((SELECT … FROM … WHERE … AND target.k = s.x …), target.c)`.
 */
interface KeyedSet {
	readonly kind: "keyed"
	readonly at: NonEmptyReadonlyArray<Bound>
}

/**
 * The rows an assignment changes its column in where its value is `COALESCE(q, target.c)`, its own column's value of
 * the row `target` names after a scalar subquery `q` of a plain core (plainCore) (KeyedSet): `q` is NULL where its
 * FROM holds no row its WHERE admits, so the row keeps its value there, and every row its WHERE admits equals
 * each column of the target it binds by an equality conjunct of the WHERE or of an inner join's condition to the column
 * of `q`'s source on its other side, or among an array's values (equalitiesOf). So the column changes only in rows
 * whose columns hold what those bind: the target's columns bound to a binding the call holds or its own rows carry
 * (callOf), the target's own and a stored row's apart. An aggregate over no rows is a row (count(*) is 0, never NULL),
 * so a subquery of any other query, and any other value, keys nothing, as does one binding no column of the target.
 */
const keyedSet = (
	a: Assignment,
	target: string | undefined,
	scope: Scope,
	ctes: Ctes,
	statement: Statement
): KeyedSet | undefined => {
	const value = uncast(a.value)
	if (target === undefined || value.kind !== "coalesce") {
		return undefined
	}
	const [found, kept, ...more] = value.args
	if (
		kept === undefined ||
		isNonEmpty(more) ||
		!keeps({ column: a.column, value: uncast(kept) }, target)
	) {
		return undefined
	}
	const read = uncast(found)
	const core = read.kind === "subquery" ? plainCore(read.query) : undefined
	if (core === undefined) {
		return undefined
	}
	const sources = sourcesOf(core.from)
	const within: Scope = new Map([
		...scope,
		...sources.map(({ source }) => namedIn(source, ctes, statement, scope))
	])
	const at = bindingsOf(
		target,
		[
			...conjunctsOf(core.where).map((expr): Scoped => ({ expr, scope: within, ctes })),
			...amongConditions(core.among, within, ctes, statement),
			...innerConditions(sources).map((expr): Scoped => ({ expr, scope: within, ctes }))
		],
		undefined,
		[],
		statement
	).filter((b) => b.by.kind !== "class" && b.by.kind !== "own" && callOf(b.by) !== undefined)
	return isNonEmpty(at) ? { kind: "keyed", at } : undefined
}

/**
 * What the stored generated column `g` an update changes holds in the row it makes (Regenerated): its generation over
 * each column it reads, bound to what the update assigns there (`assigned`, Walk #assigns) or, where it assigns nothing
 * there, to the column of the row `target` names under `scope` (carriedAt), which the row it makes keeps; a copy's
 * generation, which computes nothing, its one column's binding itself. None where an input binds nothing: an
 * assignment bound to nothing or changing its column only in some rows (KeyedSet), or a column of a row no alias names.
 */
const regeneratedBinding = (
	g: Generation,
	assigned: ReadonlyMap<string, BoundTo | KeyedSet | undefined>,
	target: string | undefined,
	scope: Scope
): SetBinding | undefined => {
	const reads = generationReads(g)
	const inputs = reads.flatMap((column) => {
		const by = assigned.has(column)
			? assigned.get(column)
			: target === undefined
				? undefined
				: carriedAt(scope, target, column)
		return by === undefined || by.kind === "keyed"
			? []
			: [{ field: generationField(g, column), by }]
	})
	if (inputs.length < reads.length) {
		return undefined
	}
	return g.expr.kind === "column"
		? inputs[0]?.by
		: {
				kind: "regenerated",
				relation: g.relation,
				field: g.field,
				inputs: inputs.toSorted((a, b) => compareStrings(a.field, b.field))
			}
}

/** The values a MERGE's WHEN clause assigns. */
const assignmentsOf = (w: MergeWhen): ReadonlyArray<Assignment> => {
	switch (w.action.kind) {
		case "update":
			return w.action.set
		case "insert":
			return w.action.row
		case "insertDefault":
		case "delete":
		case "doNothing":
			return []
	}
}

/** The conditions a MERGE's target is read under for one WHEN clause. */
const targetConditions = (w: MergeWhen, on: ReadonlyArray<Expr>): ReadonlyArray<Expr> => {
	switch (w.match) {
		case "MATCHED":
			return [...on, ...conjunctsOf(w.condition)]
		case "NOT MATCHED":
			return on
		case "NOT MATCHED BY SOURCE":
			return conjunctsOf(w.condition)
	}
}

/**
 * The walk of one body of a statement: every read it makes, with where it stands, every probe it opens and every core
 * it holds, each by its place in the body, and every query CTE it reads (`uses`). The statement's writes, its ON
 * CONFLICT arbitrations and the instances of its query CTEs are the statement's (Statement). A query CTE is read where
 * a source names it, through the instance of it its arrival there keys (Statement.instance), walked once, so its reads
 * compose with each place it is read in; a data-modifying one runs once, where it is defined. A statement's own body
 * stands in no core outside its cores (`Top` none), an instance in the core of the site that reads it (`Top` `site`).
 * It lives as long as its statement's extraction: no fact holds it (test/unit/program/isolation/facts-retention.test.ts).
 */
export class Walk<Top extends Arrival> {
	readonly found: Array<Found<Top>> = []
	/** The place of the read of each stored table's source among `found` (Stored), the first where several read it; a
	 * body the names give, read at two places, is two nodes (Statement.fresh), each its own read's. */
	readonly places = new Map<StoredAt, number>()
	readonly probes: Array<WalkProbe<number | Top>> = []
	readonly cores: Array<ReadonlyArray<CoreSource>> = []
	readonly uses: Array<CteUse> = []
	/** Where each of `uses` stands (Context `at`), in an arm of its own of the closure it stands in where it stands in
	 * one (Context `closure`), the query CTE's own filters arms of it too (Opened `site`), and the writes and fills its
	 * rows feed (Feeds). */
	readonly sites: Array<{ readonly at: Alternative | undefined; readonly feeds: Feeds }> = []
	/** Every read of a carrier an earlier statement filled (sql/carriers.ts carrierReading), by the carrier's name, in
	 * its mode, where it stands (Context `at`), and the writes and fills its rows feed (Feeds). */
	readonly carriers: Array<{
		readonly carrier: string
		readonly mode: ReadFact["mode"]
		readonly at: Alternative | undefined
		readonly feeds: Feeds
	}> = []
	/** Each disjunction the walk opens: where it stands (Context `at`), its number of arms, and what opened it
	 * (Opened). */
	readonly disjunctions: Array<{
		readonly at: Alternative | undefined
		readonly arms: number
		readonly opened: Opened
	}> = []
	/** The use of a query CTE's instance each of its sources reads it through, by its place in `uses`, and the walk of
	 * the instance's query, which a column the source carries up from a stored table's source is that source's read in. */
	readonly through = new Map<FromSource, CteThrough>()
	readonly #statement: Statement
	readonly #arrival: Feeds
	readonly #feeding: Array<ReadonlyArray<number>> = []

	/**
	 * A walk of a body of `statement` whose reads feed the writes `arrival` outside every write of its own: the
	 * statement's own body's none, a query CTE's query's the site's (Feeds `site`).
	 */
	constructor(statement: Statement, arrival: Feeds) {
		this.#statement = statement
		this.#arrival = arrival
	}

	/** The walk of a statement's own body, from its top. */
	statement(this: Walk<"top">, s: SqlStatement): void {
		if (s.kind === "select") {
			this.query(s, top)
			return
		}
		if (s.kind === "insert" || s.kind === "update" || s.kind === "delete" || s.kind === "merge") {
			this.#modifying(s, top)
			return
		}
		if (
			s.kind === "begin" ||
			s.kind === "commit" ||
			s.kind === "rollback" ||
			s.kind === "setConstraintsImmediate"
		) {
			return
		}
		this.#opaque(`?statement:${s.kind}`, top)
	}

	#opaque(relation: string, c: Context<Top>): void {
		this.found.push({ kind: "opaque", relation, probes: c.probes })
	}

	/**
	 * The context `next`, entered from `c`: where it flips the polarity or starts a count, it opens a probe of its own,
	 * gating the writes its place feeds, beneath every probe `c` stands beneath.
	 */
	#entering(c: Context<Top>, next: Context<Top>): Context<Top> {
		return this.#opening(c, next, undefined)
	}

	/**
	 * `#entering`, the probe judged by `own`'s rows where a grouped core opens it: a group no row reaches yields no row of
	 * it. Any other probe is judged by the rows of the core it stands in, where its value lands, as an ungrouped count
	 * yields a row over no input; one that stands in no core is never neutral.
	 */
	#opening(c: Context<Top>, next: Context<Top>, own: number | undefined): Context<Top> {
		if (next.polarity === c.polarity && (c.counted || !next.counted)) {
			return next
		}
		const id = this.probes.length
		this.probes.push(
			own === undefined
				? { gates: this.#feeds(), core: c.core, chain: c.probes }
				: { gates: this.#feeds(), core: own, chain: [...c.probes, id] }
		)
		return { ...next, probes: [...c.probes, id] }
	}

	/** A disjunction opened at `at`, of no arm yet (Walk `disjunctions`), by its place. */
	disjunction(at: Alternative | undefined, opened: Opened): number {
		this.disjunctions.push({ at, arms: 0, opened })
		return this.disjunctions.length - 1
	}

	/** A fresh arm of the disjunction `d`. */
	#arm(d: number): Alternative {
		const opened = this.disjunctions[d]
		if (opened === undefined) {
			defect("an arm is of a disjunction its walk opened")
		}
		this.disjunctions[d] = { ...opened, arms: opened.arms + 1 }
		return { disjunction: d, arm: opened.arms }
	}

	/** `c` in an arm of its own of a disjunction opened where it stands, out of every closure (Context `closure`). */
	#branched(c: Context<Top>, d: number): Context<Top> {
		return { ...c, at: this.#arm(d), closure: undefined }
	}

	/**
	 * `c` in the second arm of a disjunction opened where it stands whose first arm holds nothing, so nothing standing
	 * there joins a row (statementFacts joinedOf): a LEFT JOIN's source and condition, which a row of its core may have
	 * met nothing of, an INTERSECT's arms under a negation, and a positive EXCEPT's later arms, whose rows remove only
	 * the rows equal to theirs.
	 */
	#unjoined(c: Context<Top>): Context<Top> {
		const d = this.disjunction(c.at, "branch")
		this.#arm(d)
		return this.#branched(c, d)
	}

	/**
	 * `c` where a filter of the rows it reads stands, out of every closure: where a negation reaches those rows, in an
	 * arm of its own of the closure it stands in, or of a universal's disjunction of its own where it stands in none,
	 * since such rows are made where any one filter fails (Context `closure`); elsewhere where it stands.
	 */
	#filtered(c: Context<Top>): Context<Top> {
		return c.polarity === "negated"
			? this.#branched(c, c.closure ?? this.disjunction(c.at, "universal"))
			: { ...c, closure: undefined }
	}

	#modifying(body: CteBody, c: Context<Top>): void {
		if (
			body.kind !== "select" &&
			changesNoRow(body, c.ctes, this.#statement.emptyCarriers, new Set())
		) {
			this.#with(body.with, c)
			return
		}
		switch (body.kind) {
			case "select":
				return
			case "insert":
				this.#insert(body, c)
				return
			case "update":
				this.#update(body, c)
				return
			case "delete":
				this.#delete(body, c)
				return
			case "merge":
				this.#merge(body, c)
				return
		}
	}

	/** The context a WITH's CTEs are seen in, and its data-modifying CTEs walked, each once. */
	#with(w: With, c: Context<Top>): Context<Top> {
		if (w.kind === "none") {
			return c
		}
		const inner: Context<Top> = { ...c, ctes: scopeCtes(w, c.ctes, c.scope, c.reader) }
		for (const cte of w.ctes) {
			this.#modifying(cte.query, inner)
		}
		return inner
	}

	#writeOf(
		table: ObjectName,
		op: WriteFact["op"],
		keyedBy: WriteFact["keyedBy"]
	): ReadonlyArray<number> {
		this.#statement.sinks.push({
			kind: "write",
			table,
			op,
			keyedBy,
			sets: new Map(),
			certain: false
		})
		return [this.#statement.sinks.length - 1]
	}

	/** The fill of each carrier a core's set_config calls fill (filledCarriers), each a sink of its own. */
	#fillsOf(carriers: ReadonlyArray<string>): ReadonlyArray<number> {
		return carriers.map((carrier) => {
			this.#statement.sinks.push({ kind: "fill", carrier })
			return this.#statement.sinks.length - 1
		})
	}

	/**
	 * The assignments of the update `at` writes of the row `target` names, each column with what its value binds under
	 * `scope` (carriedBinding), none for a value it binds to nothing (WriteFact `sets`), or, where it changes the column
	 * only in rows a correlated read finds, the row's columns that read binds (keyedSet); a column assigned that row's
	 * own value, as a generation anchor is (sql/generation.ts assignments), sets nothing, the row keeping it. And where
	 * `at` is an update, each stored generated column its assignments change (regeneratedBy), with what PostgreSQL
	 * computes again there (regeneratedBinding). Of an INSERT's ON CONFLICT DO UPDATE (AssignedRow `arbitrated`), a
	 * value EXCLUDED.c is the row the INSERT proposed, so it binds what that row's c does (insertValues), as the
	 * INSERT's own write of c does.
	 */
	#assigns(
		at: number | undefined,
		assignments: ReadonlyArray<Assignment>,
		target: string | undefined,
		scope: Scope,
		ctes: Ctes,
		row: AssignedRow
	): void {
		const assigned = new Map(
			assignments.flatMap((a): ReadonlyArray<readonly [string, BoundTo | KeyedSet | undefined]> =>
				keeps(a, target)
					? []
					: [
							[
								a.column,
								keyedSet(a, target, scope, ctes, this.#statement) ??
									assignedBinding(a.value, scope, this.#statement.slotOf, row)
							]
						]
			)
		)
		const w = at === undefined ? undefined : this.#statement.sinks[at]
		const names = this.#statement.names
		const regenerated =
			w?.kind === "write" && w.op === "update"
				? regeneratedBy(names.relationOf(w.table), new Set(assigned.keys()), names)
				: []
		this.#sets(
			at,
			new Map<string, SetBinding | undefined>([
				...assigned,
				...regenerated.map(
					(g) => [g.column, regeneratedBinding(g, assigned, target, scope)] as const
				)
			])
		)
	}

	/** The columns the write `at` sets in the rows it makes, each with what its value binds (WriteFact `sets`). */
	#sets(at: number | undefined, sets: ReadonlyMap<string, SetBinding | undefined>): void {
		const w = at === undefined ? undefined : this.#statement.sinks[at]
		if (at === undefined || w?.kind !== "write") {
			return
		}
		this.#statement.sinks[at] = { ...w, sets }
	}

	/** Whether the write `at` makes exactly one row whatever the installation holds (WriteFact `certain`). */
	#certain(at: number | undefined, certain: boolean): void {
		const w = at === undefined ? undefined : this.#statement.sinks[at]
		if (at === undefined || w?.kind !== "write") {
			return
		}
		this.#statement.sinks[at] = { ...w, certain }
	}

	#feedingWrites(at: ReadonlyArray<number>, f: () => void): void {
		this.#feeding.push(at)
		f()
		this.#feeding.pop()
	}

	#insert(s: Insert, c: Context<Top>): void {
		const inner = this.#with(s.with, c)
		const action = s.onConflict.kind === "none" ? undefined : s.onConflict.action
		const at = [
			...this.#writeOf(s.table, "insert", "arbiter"),
			...(action?.kind === "doUpdate" ? this.#writeOf(s.table, "update", "arbiter") : [])
		]
		const scope: Scope =
			s.alias.kind === "table"
				? inner.scope
				: new Map([
						...inner.scope,
						[s.alias.name, storedAt(s, s.table, undefined, this.#statement.names)]
					])
		const after: Context<Top> = { ...inner, scope }
		const values = insertValues(s, inner.ctes, this.#statement)
		const proposed = new Map(s.columns.map((column) => [column, values.get(column)] as const))
		if (action?.kind === "doUpdate") {
			this.#assigns(
				at[1],
				action.set,
				s.alias.kind === "as" ? s.alias.name : undefined,
				scope,
				inner.ctes,
				{ kind: "arbitrated", proposed: values }
			)
		}
		this.#feedingWrites(at, () => {
			if (s.source.kind === "query") {
				this.query(s.source.query, inner)
			} else {
				for (const e of s.source.rows.flat()) {
					this.expr(e, valued(inner))
				}
			}
			if (action?.kind === "doSelect" || action?.kind === "doSelectForNoKeyUpdate") {
				for (const e of action.where) {
					this.expr(e, { ...after, condition: true })
				}
			}
			if (action?.kind === "doUpdate") {
				for (const a of action.set) {
					this.expr(a.value, valued(after))
				}
				for (const e of action.where) {
					this.expr(e, { ...after, condition: true })
				}
			}
		})
		const relation = this.#statement.names.relationOf(s.table)
		this.#sets(
			at[0],
			new Map<string, SetBinding | undefined>([
				...proposed,
				...(relation === undefined ? [] : this.#statement.names.generatedOf(relation)).map(
					(g) => [g.column, regeneratedBinding(g, proposed, undefined, scope)] as const
				)
			])
		)
		this.#certain(at[0], oneRowOf(s))
		if (typeof s.table !== "string") {
			this.#statement.arbitrations.push({
				table: s.table,
				columns:
					s.onConflict.kind === "none"
						? s.columns
						: s.onConflict.kind === "columns"
							? s.onConflict.columns
							: undefined,
				values
			})
		}
		for (const t of s.returning) {
			this.expr(t.expr, valued(after))
		}
	}

	#update(s: Update, c: Context<Top>): void {
		const inner = this.#with(s.with, c)
		const at = this.#writeOf(s.table, "update", "reads")
		const from: ReadonlyArray<FromItem> = [writeTarget(s), ...s.from]
		this.#assigns(
			at[0],
			s.set,
			s.alias,
			new Map([
				...inner.scope,
				...sourcesOf(from).map(({ source }) =>
					namedIn(source, inner.ctes, this.#statement, inner.scope)
				)
			]),
			inner.ctes,
			updatedRow
		)
		this.#feedingWrites(at, () =>
			this.#core(
				{
					from,
					where: s.where,
					among: [],
					having: [],
					values: [...s.set.map((a) => a.value), ...s.returning.map((t) => t.expr)],
					grouped: false,
					groups: false
				},
				inner,
				[]
			)
		)
	}

	#delete(s: Delete, c: Context<Top>): void {
		const inner = this.#with(s.with, c)
		this.#feedingWrites(this.#writeOf(s.table, "delete", "reads"), () =>
			this.#core(
				{
					from: [writeTarget(s), ...s.using],
					where: s.where,
					among: [],
					having: [],
					values: s.returning.map((t) => t.expr),
					grouped: false,
					groups: false
				},
				inner,
				[]
			)
		)
	}

	/**
	 * A MERGE: its source's rows, read either way where a WHEN NOT MATCHED BY SOURCE acts on their absence, and its
	 * target read once per WHEN clause: matched positively under ON and the clause's condition, not matched as a probe
	 * of the absence ON binds, and not matched by source positively under the clause's condition alone.
	 */
	#merge(s: Merge, c: Context<Top>): void {
		const inner = this.#with(s.with, c)
		/** Each WHEN clause's write, by the clause, none for DO NOTHING. */
		const written = s.whens.map((w) => {
			const op = mergeOp(w)
			return op === undefined
				? undefined
				: { op, at: this.#writeOf(s.table, op, op === "insert" ? "arbiter" : "reads") }
		})
		const at = written.flatMap((w) => w?.at ?? [])
		const using = sourcesOf([s.using])
		const scope: Scope = new Map([
			...inner.scope,
			[s.alias, storedAt(s, s.table, undefined, this.#statement.names)],
			...using.map(({ source }) => namedIn(source, inner.ctes, this.#statement, inner.scope))
		])
		const here: Context<Top> = { ...inner, scope }
		for (const [i, w] of s.whens.entries()) {
			const write = written[i]
			if (write !== undefined) {
				this.#assigns(write.at[0], assignmentsOf(w), s.alias, scope, inner.ctes, updatedRow)
			}
		}
		const on = [...conjunctsIn(s.on), ...innerConditions(using)]
		const bySource = s.whens.some((w) => w.match === "NOT MATCHED BY SOURCE")
		this.#feedingWrites(at, () => {
			for (const { source } of using) {
				this.#source(
					source,
					bySource ? this.#entering(here, { ...here, polarity: "both" }) : here,
					on.map((expr): Scoped => ({ expr, scope, ctes: inner.ctes })),
					inner.scope
				)
			}
			for (const w of s.whens) {
				const target: TableFound<Top> = {
					kind: "table",
					table: s.table,
					alias: s.alias,
					context:
						w.match === "NOT MATCHED"
							? this.#entering(here, {
									...here,
									polarity: flipped(here.polarity),
									probe: { reader: here.reader, mode: "arbiter" }
								})
							: here,
					conditions: targetConditions(w, on).map((expr): Scoped => ({
						expr,
						scope,
						ctes: inner.ctes
					})),
					feeds: this.#feeds(),
					columns: undefined
				}
				this.found.push(target)
				this.#policed(target)
			}
			for (const e of on) {
				this.expr(e, { ...here, condition: true })
			}
			for (const w of s.whens) {
				for (const e of w.condition) {
					this.expr(e, { ...here, condition: true })
				}
				for (const a of assignmentsOf(w)) {
					this.expr(a.value, valued(here))
				}
			}
		})
		for (const t of s.returning) {
			this.expr(t.expr, valued(here))
		}
	}

	#feeds(): Feeds {
		return this.#feeding.at(-1) ?? this.#arrival
	}

	query(q: OperandSelect, c: Context<Top>): void {
		this.#query(q, c, noPush)
	}

	/** An instance's query, walked from its arrival: the row sources every row of it comes through. */
	cte(this: Walk<"site">, q: OperandSelect, c: Context<"site">): ReadonlyArray<CoreSource> {
		return this.#query(q, c, noPush)
	}

	/**
	 * A query, its one core keying its reads by `pushed` too, conditions of the core it is a derived table of: the
	 * sources every row of it comes through (StatementFacts.cores).
	 */
	#query(q: OperandSelect, c: Context<Top>, pushed: Pushed): ReadonlyArray<CoreSource> {
		const inner = this.#with(q.with, c)
		const rows = this.#body(q.body, inner, orderExprs(q.orderBy), pushed)
		for (const e of [...countsOf(q.limit), ...countsOf(q.offset)]) {
			this.expr(e, valued(inner))
		}
		return rows
	}

	/**
	 * A query's body, with its query's ORDER BY: a core's own expressions, or values over a set operation's rows; the
	 * sources every row of it comes through, its core or its set operation's.
	 */
	#body(
		body: OperandBody,
		c: Context<Top>,
		order: ReadonlyArray<Expr>,
		pushed: Pushed
	): ReadonlyArray<CoreSource> {
		if (body.kind === "core") {
			const core = this.#core(
				{
					from: body.from,
					where: body.where,
					among: body.among,
					having: body.having,
					values: [
						...body.targets.map((t) => t.expr),
						...body.groupBy,
						...(typeof body.distinct === "boolean" ? [] : body.distinct.on),
						...order
					],
					grouped: body.groupBy.length > 0 || body.having.length > 0,
					groups: body.groupBy.length > 0
				},
				c,
				pushed(body)
			)
			return [{ kind: "core", core }]
		}
		const rows = body.kind === "setOp" ? this.#setOp(body, c, pushed) : this.#query(body, c, pushed)
		for (const e of order) {
			this.expr(e, valued(c))
		}
		return rows
	}

	/**
	 * A set operation's arms: an EXCEPT's later arms remove rows, so their reads reach it by their absence. A UNION's
	 * rows come through its arms, each row one arm's, each arm keyed by what keys the UNION (`pushed`); an INTERSECT's
	 * and an EXCEPT's through none of them, and nothing keys their arms. Each arm stands where #armsAt places it.
	 */
	#setOp(op: SetOperation, c: Context<Top>, pushed: Pushed): ReadonlyArray<CoreSource> {
		const union = op.op === "UNION" || op.op === "UNION ALL"
		const armPushed = union ? pushed : noPush
		const placed = this.#armsAt(op.op, c)
		const arms = mapNonEmpty(op.arms, (arm, i) => {
			const armContext: Context<Top> =
				op.op === "EXCEPT" && i > 0 ? this.#entering(c, placed(i)) : placed(i)
			return arm.kind === "core"
				? this.#body(arm, armContext, [], armPushed)
				: this.#query(arm, armContext, armPushed)
		})
		return union ? [{ kind: "union", arms }] : []
	}

	/**
	 * Where each arm of a set operation `op` standing at `c` stands, by its place among the arms, among what its rows are
	 * joined with (statementFacts joinedOf). Where its rows are positive: a UNION's arms each in an arm of a disjunction
	 * of their own, each row one arm's; an INTERSECT's where it stands, each row every arm's, as an EXCEPT's first arm,
	 * its later arms, negated, joining nothing (#unjoined), since a row is made where no row of theirs equals it. Where a
	 * negation reaches them: a UNION's where it stands, its rows each arm's rows; an INTERSECT's joining nothing; and an
	 * EXCEPT's first arm's rows a universal's (Context `closure`), each later arm, positive again, a filter of them.
	 */
	#armsAt(op: SetOperation["op"], c: Context<Top>): (arm: number) => Context<Top> {
		const later: Context<Top> = { ...c, polarity: flipped(c.polarity) }
		switch (c.polarity) {
			case "positive": {
				if (op === "UNION" || op === "UNION ALL") {
					const d = this.disjunction(c.at, "branch")
					return () => this.#branched(c, d)
				}
				if (op === "INTERSECT") {
					return () => c
				}
				const removed = this.#unjoined(later)
				return (arm) => (arm > 0 ? removed : c)
			}
			case "negated": {
				if (op === "UNION" || op === "UNION ALL") {
					return () => c
				}
				if (op === "INTERSECT") {
					const intersected = this.#unjoined(c)
					return () => intersected
				}
				const closure = c.closure ?? this.disjunction(c.at, "universal")
				return (arm) => (arm > 0 ? this.#branched(later, closure) : { ...c, closure })
			}
			case "both":
				return (arm) => (op === "EXCEPT" && arm > 0 ? later : c)
		}
	}

	/**
	 * One core in its place, by the number it is given: a core that groups, has a HAVING, or computes over many rows in
	 * its own expressions counts, and every read beneath it is counted. Its sources see the scope it is in, a LATERAL one
	 * its own sources' names too; its expressions see both. Every row of it comes through each of its FROM sources
	 * joined inner or crosswise, unless it aggregates with no GROUP BY, which yields a row over no input: then through
	 * none. A LEFT JOIN's source is read where its own condition holds, and no row is said to come through it
	 * (JoinedSource). A core whose FROM yields no row whatever the tables hold (rowlessFrom) reads none of its sources,
	 * and no row comes through it; only an aggregate with no GROUP BY evaluates its values, over no input, once. Among
	 * what the rows of the sinks it feeds are joined with (statementFacts joinedOf), its inner sources and its filters
	 * stand where it stands, or, a negated core's, its sources' rows a universal's and each filter an arm of its closure
	 * (Context `closure`); a LEFT JOIN's source and condition join nothing (#unjoined); and a core that fills carriers
	 * stands at the top of its fills' own body.
	 */
	#core(parts: CoreParts, c: Context<Top>, pushed: ReadonlyArray<Scoped>): number {
		const fills = filledCarriers(parts.values)
		if (!isNonEmpty(fills)) {
			return this.#coreOf(parts, c, pushed)
		}
		let core = 0
		this.#feedingWrites(this.#fillsOf(fills), () => {
			core = this.#coreOf(parts, { ...c, at: undefined, closure: undefined }, pushed)
		})
		return core
	}

	/** Whether a core walked at `c` is the statement's own output: it stands at the statement's top, positive and
	 * uncounted, and its rows feed no write, so only the host reads them. */
	#output(c: Context<Top>): boolean {
		const feeds = this.#feeds()
		return (
			c.core === "top" &&
			c.polarity === "positive" &&
			!c.counted &&
			feeds !== "site" &&
			!isNonEmpty(feeds)
		)
	}

	/** `#core`, its writes and fills fed as the walk stands: a carrier's fill aggregates its core's rows into the
	 * carrier's arrays, which carry those rows, so it counts nothing (carrierFill); and the statement's own output's
	 * count of its rows (#output, countsItsRows) is the number of the rows it reads, a function of them alone, so it
	 * counts nothing either: its reads are its rows' reads. */
	#coreOf(parts: CoreParts, c: Context<Top>, pushed: ReadonlyArray<Scoped>): number {
		const sources = sourcesOf(parts.from)
		const conditions = [...conjunctsOf(parts.where), ...innerConditions(sources)]
		const outerConditions = sources.flatMap((s) => (s.join === "left" ? conjunctsOf(s.on) : []))
		const output = this.#output(c)
		const aggregates =
			parts.grouped ||
			[
				...conditions,
				...outerConditions,
				...conjunctsOf(parts.having),
				...parts.values.filter((v) => carrierFill(v) === undefined && !(output && countsItsRows(v)))
			].some(holdsRows)
		const core = this.cores.length
		this.cores.push([])
		const here = this.#opening(
			c,
			{
				...c,
				counted: c.counted || aggregates,
				scope: new Map([...c.scope, ...namedAfter(sources, c.ctes, this.#statement, c.scope)]),
				core
			},
			parts.groups ? core : undefined
		)
		const keying = [
			...conjunctsOf(parts.where).map((expr): Scoped => ({
				expr,
				scope: here.scope,
				ctes: here.ctes
			})),
			...amongConditions(parts.among, here.scope, here.ctes, this.#statement),
			...innerConditions(sources).map((expr): Scoped => ({
				expr,
				scope: here.scope,
				ctes: here.ctes
			})),
			...innerStated(sources, here.ctes, here.scope, this.#statement).flatMap((s) =>
				statedConditions(s, here.scope, here.ctes)
			),
			...pushed
		]
		/** Where its own expressions stand, out of every closure: a value is no filter of its rows. */
		const own: Context<Top> = { ...here, closure: undefined }
		const rowless = rowlessFrom(
			parts.from,
			parts.where,
			pushed.map((p) => p.expr),
			c.ctes,
			this.#statement.emptyCarriers,
			new Set()
		)
		for (const carrier of filledCarriers(parts.values)) {
			this.#statement.filledFrom(carrier, rowless ? "no row" : "rows")
		}
		if (rowless) {
			if (aggregates && !parts.groups) {
				for (const e of [...conjunctsOf(parts.having), ...parts.values]) {
					this.expr(e, valued(own))
				}
			}
			return core
		}
		/** Where its rows stand: a negated core's are a universal's (Context `closure`), the closure it stands in or one
		 * of its own, each of its filters an arm of it. */
		const rowsAt: Context<Top> = {
			...here,
			closure:
				here.polarity === "negated" ? (c.closure ?? this.disjunction(c.at, "universal")) : undefined
		}
		/** Where each LEFT JOIN's source and condition stand, joining nothing (#unjoined). */
		const outers = new Map<JoinedSource, Context<Top>>()
		const rows = sources.flatMap((s) => {
			if (s.join === "inner") {
				return this.#source(s.source, rowsAt, keying, c.scope)
			}
			const outer = this.#unjoined(own)
			outers.set(s, outer)
			this.#source(
				s.source,
				outer,
				conjunctsOf(s.on).map((expr): Scoped => ({ expr, scope: here.scope, ctes: here.ctes })),
				c.scope
			)
			return []
		})
		this.cores[core] = parts.groups || !aggregates ? rows : []
		const condition: Context<Top> = { ...rowsAt, probe: undefined, condition: true }
		for (const e of conjunctsOf(parts.where)) {
			this.expr(e, this.#filtered(condition))
		}
		for (const a of parts.among) {
			this.#among(a, this.#filtered(condition))
		}
		for (const e of innerConditions(sources)) {
			this.expr(e, this.#filtered(condition))
		}
		for (const [s, outer] of outers) {
			for (const e of conjunctsOf(s.on)) {
				this.expr(e, { ...outer, probe: undefined, condition: true })
			}
		}
		for (const e of conjunctsOf(parts.having)) {
			this.expr(e, this.#filtered(condition))
		}
		for (const e of parts.values) {
			this.expr(e, valued(own))
		}
		return core
	}

	/**
	 * A FROM source of a core: the sources every row of it comes through, a table's read, a probe's, a CTE's or a derived
	 * table's rows, a LATERAL one's among them, whose rows are computed per row of the sources before it, each row of the
	 * core one of them, as a region's chain reads each step at the steps before it (lower/shapes/region chainedSelect);
	 * none for a function's rows, VALUES, a relation input's arrays or a context's fact. A probe's rows are its table's
	 * at its driving row's values, inner-joined, so every row of its core comes through one of them.
	 */
	#source(
		source: FromSource,
		here: Context<Top>,
		conditions: ReadonlyArray<Scoped>,
		enclosing: Scope
	): ReadonlyArray<CoreSource> {
		const beneath: Context<Top> = { ...here, probe: undefined }
		switch (source.kind) {
			case "read":
				return defect(
					"a bound read in a statement the isolation facts read: they read each statement as the lowering states it, before the binding pass (sql/bind.ts)"
				)
			case "view":
				return defect(boundView)
			case "table":
				return this.#table({
					kind: "table",
					table: source.table,
					alias: source.alias,
					context: here,
					conditions,
					feeds: this.#feeds(),
					columns: undefined
				})
			case "probe":
				return this.#probed(
					source,
					source.table,
					source.inner,
					source.by.columns,
					source.filter,
					source.by.kind === "arbiter"
						? { ...here, probe: { reader: here.reader, mode: "probe" } }
						: here
				)
			case "cte":
			case "enclosing": {
				const rows = this.#cteRead(source.name, beneath)
				const [row] = rows
				const walk = this.#statement.walkOf(source.name, beneath)
				if (row?.kind === "use" && walk !== undefined) {
					this.through.getOrInsert(source, { use: row.use, walk })
				}
				return rows
			}
			case "transition":
				return []
			case "derived": {
				const projection = projectionOf(source)
				const rows =
					projection === undefined
						? this.#query(
								source.query,
								source.lateral !== false ? here : { ...here, scope: enclosing },
								pushedInto(source, conditions, this.#statement)
							)
						: this.#table({
								kind: "table",
								table: projection.table,
								alias: source.alias,
								context: here,
								conditions,
								feeds: this.#feeds(),
								columns: projection.columns
							})
				return rows
			}
			case "function":
				this.#carrierRead(source, here)
				this.expr(source.call, source.lateral ? beneath : { ...beneath, scope: enclosing })
				return []
			case "values":
				for (const e of source.rows.flat()) {
					this.expr(e, valued({ ...beneath, scope: enclosing }))
				}
				return []
			case "arrays":
				this.#carrierRead(source, here)
				return []
			case "context":
				return []
		}
	}

	/** A source's read of a carrier (readCarrier), recorded in its mode with the writes and fills it feeds. */
	#carrierRead(source: FromSource, here: Context<Top>): void {
		const carrier = readCarrier(source)
		if (carrier !== undefined) {
			this.carriers.push({
				carrier,
				mode: modeOf(here, undefined),
				at: here.at,
				feeds: this.#feeds()
			})
		}
	}

	/**
	 * A write's read of `table` driven by its rows (a `probe` source), read as the table `inner` under its own conditions
	 * alone: each probed column equal to its value, which reads the driving row, and its filter, which reads the driving
	 * row and `inner`. The values and the filter are walked as its conditions, seeing the core's names and `inner`.
	 */
	#probed(
		source: FromSource,
		table: ObjectName,
		inner: string,
		columns: ReadonlyArray<ProbeColumn>,
		filter: ReadonlyArray<Expr>,
		here: Context<Top>
	): ReadonlyArray<CoreSource> {
		const scope: Scope = new Map([
			...here.scope,
			[inner, storedAt(source, table, undefined, this.#statement.names)]
		])
		const conditions = [
			...columns.map((c) => eq(probedKeyAt(inner, c.key), c.value)),
			...conjunctsOf(filter)
		]
		const read = this.#table({
			kind: "table",
			table,
			alias: inner,
			context: { ...here, scope },
			conditions: conditions.map((expr): Scoped => ({ expr, scope, ctes: here.ctes })),
			feeds: this.#feeds(),
			columns: undefined
		})
		for (const e of conditions) {
			this.expr(e, { ...this.#filtered(here), probe: undefined, condition: true, scope })
		}
		return read
	}

	/**
	 * A table read found, as the row sources it is: a read of the role's view of a query entry is its definition's reads
	 * (#defined); any other its place among the reads, which its source's name (Stored) keeps, read under the role's row
	 * policy on its table where it has one (#policed).
	 */
	#table(found: TableFound<Top>): ReadonlyArray<CoreSource> {
		const table = found.table
		const definition = this.#statement.names.definitionOf(table)
		if (definition !== undefined) {
			return this.#defined(found, definition)
		}
		const place = this.found.length
		this.found.push(found)
		const named = found.context.scope.get(found.alias)
		if (named?.kind === "stored") {
			this.places.getOrInsert(named.at, place)
		}
		this.#policed(found)
		return [{ kind: "read", read: place }]
	}

	/**
	 * Where the role reads a table under a row policy of its own (ExtractNames `policyOf`), the policy's predicate walked
	 * as a condition of where the read stands, over the row the read finds (policyRow), named as the read's own source, so a
	 * column of it binds a read of the predicate to that row (ReadBinding `stored`): PostgreSQL
	 * adds it to the read's scan, so a row the policy hides is no row of the read, and every read of its predicate reaches
	 * the statement as a condition there does. A query entry's view, a world function and a predicate read as their
	 * owner, under no policy (Reader). Each read the policy holds walks a predicate of its own (Statement.fresh), whose
	 * reads bind its own row and one another, never another read's.
	 */
	#policed(found: TableFound<Top>): void {
		const table = found.table
		const policy =
			found.context.reader === "owner" ? undefined : this.#statement.names.policyOf(table)
		if (policy === undefined) {
			return
		}
		const row = found.context.scope.get(found.alias)
		if (row?.kind !== "stored") {
			defect("a policed read is of a stored table's source, which its scope names")
		}
		this.expr(
			this.#statement.fresh(policy),
			ownedAt(
				{ ...this.#filtered(found.context), probe: undefined, condition: true },
				new Map([[policyRow, row]])
			)
		)
	}

	/**
	 * A read of the role's view of a query entry (ExtractNames `definitionOf`): its definition read where the read stands,
	 * as a derived table of the view's columns under the read's conditions (pushedInto), each through the view's column
	 * the read's column renames (Found `columns`, a projection of the view), its every read the view's owner's (Reader).
	 * The derived table names the definition's outputs by the view's columns, in order, as CREATE VIEW's column list
	 * does (Definition `columns`): a target of its own, such as a closed id's decoded name, names no column itself.
	 * Each read of the view walks a definition of its own (Statement.fresh).
	 */
	#defined(found: TableFound<Top>, definition: Definition): ReadonlyArray<CoreSource> {
		const renamed = found.columns
		const columns = renamed === undefined ? definition.columns : [...renamed.keys()]
		const query = simpleSelect(
			columns.map((c) => targetAs(col(viewRow, renamed?.get(c) ?? c), c)),
			[
				derived(
					namedQuery(this.#statement.fresh(definition.query), definition.columns),
					viewRow,
					false
				)
			],
			[]
		)
		const source: DerivedSource = { kind: "derived", query, alias: found.alias, lateral: false }
		return this.#query(
			query,
			ownedAt({ ...found.context, probe: undefined }, new Map()),
			pushedInto(source, found.conditions, this.#statement)
		)
	}

	/**
	 * A CTE read where a source names it: a query CTE's rows, through this body's use of the instance its arrival here
	 * keys (Statement.instance), or, in the walk of a query CTE's query, of the place among the query CTEs that walk
	 * reads (Statement.nested), wherever in it the source stands, so every use of a query CTE's walk names a place each
	 * instance of it resolves; none for the call's own rows.
	 */
	#cteRead(name: string, c: Context<Top>): ReadonlyArray<CoreSource> {
		const ref = c.ctes.get(name)
		if (ref === undefined) {
			defect(`a source names the CTE ${name}, which no WITH around it defines`)
		}
		const rows = ref.kind === "write" ? insertedRows(ref) : ref.kind === "query" ? ref : undefined
		if (rows === undefined) {
			return []
		}
		const feeds = this.#feeds()
		this.uses.push({
			cte:
				this.#arrival === "site" || feeds === "site"
					? this.#statement.nested(name, rows, c.polarity, c.counted, feeds)
					: this.#statement.instance(name, rows, c.polarity, c.counted, feeds),
			probes: c.probes,
			core: siteCore(c.core),
			at: this.found.length
		})
		this.sites.push({ at: c.closure === undefined ? c.at : this.#arm(c.closure), feeds })
		return [{ kind: "use", use: this.uses.length - 1 }]
	}

	/**
	 * A level's membership's reads (sql/ast.ts Among), as an `= ANY` of an array's (`expr`): its columns valued where
	 * the level's conditions stand, and its rows' query counted, read whatever rows it yields.
	 */
	#among(among: Among, c: Context<Top>): void {
		const next = valued(c)
		for (const column of among.columns) {
			this.expr(column.expr, next)
		}
		this.query(
			amongRows(among),
			this.#entering(next, { ...next, probe: undefined, counted: true, closure: undefined })
		)
	}

	/**
	 * An expression's reads: a sublink's query, and a call of a function that may read tables as an opaque read.
	 */
	expr(e: Expr, c: Context<Top>): void {
		if (e.kind === "among") {
			this.#among(e.among, c)
			return
		}
		if (e.kind === "exists") {
			this.query(
				e.query,
				this.#entering(c, {
					...c,
					probe: { reader: c.reader, mode: "probe" },
					polarity: predicate(c, e.not),
					closure: undefined
				})
			)
		}
		if (e.kind === "subquery" || e.kind === "array") {
			this.query(
				e.query,
				this.#entering(c, { ...c, probe: undefined, counted: true, closure: undefined })
			)
		}
		if (e.kind === "call" && e.fn.kind === "builtin" && e.fn.name === "set_config") {
			const setting = textLiteral(e.args[0])
			const value = e.args[1]
			if (setting !== undefined && value !== undefined) {
				const column = stashedColumn(value)
				this.#statement.stash(
					setting,
					column === undefined
						? undefined
						: settingBinding(carriedBinding(column, c.scope, this.#statement.slotOf))
				)
			}
		}
		if (e.kind === "call" && e.fn.kind === "qualified") {
			const call = this.#statement.names.callOf(e.fn)
			switch (call.kind) {
				case "inlined":
					this.#inlined(call.body, e.args, c)
					break
				case "nothing":
					break
				case "opaque":
					this.#opaque(`?function:${printObjectName(e.fn)}`, c)
					break
			}
		}
		const next = this.#operandContext(e, c)
		const branches =
			next.condition &&
			((e.kind === "or" && next.polarity === "positive") ||
				(e.kind === "and" && next.polarity === "negated"))
		const d = branches ? this.disjunction(next.at, "branch") : undefined
		for (const operand of operandsOf(e)) {
			this.expr(operand, d === undefined ? next : this.#branched(next, d))
		}
	}

	/**
	 * A call of a world function (CallReads `inlined`), read as its body at its arguments where the call stands, its
	 * value the body's: the body sees its arguments alone (argumentsRow), each column carrying what its argument carries
	 * (carriedBinding), else one value per row the call stands over, and reads as the function's owner (Reader). The
	 * arguments themselves are the call's operands, walked where it stands. Each call walks a body of its own
	 * (Statement.fresh), whose reads bind its own arguments and one another, never another call's.
	 */
	#inlined(body: Expr, args: ReadonlyArray<Expr>, c: Context<Top>): void {
		const bound = new Map<string, BoundTo>()
		for (const [position, arg] of args.entries()) {
			const binding = carriedBinding(arg, c.scope, this.#statement.slotOf)
			if (binding !== undefined) {
				bound.set(argumentColumn(position), binding)
			}
		}
		this.expr(
			this.#statement.fresh(body),
			ownedAt(c, new Map([[argumentsRow, { kind: "own", rows: "many", bound }]]))
		)
	}

	#operandContext(e: Expr, c: Context<Top>): Context<Top> {
		if (e.kind === "not") {
			return this.#entering(c, { ...c, polarity: flipped(c.polarity) })
		}
		return e.kind === "and" || e.kind === "or" || e.kind === "isTrue" ? c : valued(c)
	}
}

/** A query CTE as a WITH defines it (CteRef `query`). */
type QueryCte = Extract<CteRef, { readonly kind: "query" }>

/**
 * What a walk of a query CTE's query depends on, beyond the probes and the core of the site that reads it, which its
 * uses state (analysis/isolation/facts.ts CteUse): the CTE, by the definition its WITH made, and the polarity and the
 * count of the site, which decide its reads' modes and which of its places open a probe (Walk #opening). The writes the
 * site feeds, which its reads feed and its probes gate, the walk records as the site's (Feeds `site`), so one walk
 * serves every site that reads the CTE at one polarity and count (Template).
 */
type TemplateKey = readonly [QueryCte, Polarity, boolean]

/**
 * What an instance of a query CTE is keyed by: its walk's key (TemplateKey) and the writes the site that reads it feeds,
 * which its facts name where the walk recorded the site's (Statement.instance).
 */
type InstanceKey = readonly [QueryCte, Polarity, boolean, ...ReadonlyArray<number>]

/**
 * A query CTE the walk of another's query reads, as that walk records it: the CTE a source names, by its name, at the
 * source's polarity and count, and the writes and fills the source's rows feed there (`feeds`): the site's, the writes
 * the site that reads an instance of the reader feeds, or the fills of a core of the reader's own (Walk #core), which
 * feed them whatever site reads it. Each instance of the reader resolves its instance for those writes
 * (Statement.instance, Statement.nested).
 */
interface Nested {
	readonly name: string
	readonly cte: QueryCte
	readonly polarity: Polarity
	readonly counted: boolean
	readonly feeds: Feeds
}

/**
 * The walk of a query CTE's query at one polarity and count (TemplateKey), walked once whatever writes the sites that
 * read it feed: its walk, the row sources every row of it comes through, and the query CTEs it reads, each of its
 * uses naming one of them by its place (Nested), in the order its walk read them.
 */
interface Template {
	readonly walk: Walk<"site">
	readonly rows: ReadonlyArray<CoreSource>
	readonly nested: ReadonlyArray<Nested>
}

/**
 * An instance of a query CTE: its walk (Template), the writes the site that reads it feeds (`arrival`), where its walk
 * recorded the site's, the instance of each query CTE its walk reads, by its place among them, for the writes its
 * source there feeds (Nested `feeds`), and the query it walks, by the number the statement gives each of its query CTEs
 * (Statement.instance).
 */
interface Instance {
	readonly template: Template
	readonly arrival: ReadonlyArray<number>
	readonly nested: ReadonlyArray<number>
	readonly query: number
}

/** The columns of a query that carry no binding (columnBindings): the value a query is named at before its sources are
 * walked (Statement #carried). */
const noneCarried: ReadonlyMap<string, BoundTo> = new Map()

/**
 * What one statement's walk shares across its bodies: how it reads names back and its parameters' names; the
 * writes and ON CONFLICT arbitrations its DML makes, wherever it stands; and the instances of its query CTEs, in the
 * order their walks would finish, each found by its key (InstanceKey), and the queries they walk, each by the query of
 * its CTE, one place in the statement whatever WITH walk defined it. Each query CTE's query is walked once for each
 * polarity and count it is read at (Template), however many writes the sites that read it feed. It lives as long as
 * the statement's extraction, with every walk and every query of the statement it keys: no fact holds it.
 */
export class Statement {
	/** What the statement makes, each a place its reads feed (Feeds): each write of its DML, with the columns it sets,
	 * each with what its value binds (WriteFact `sets`): an insert's columns it proposes, an update's it assigns and the
	 * stored generated columns those change (Walk #assigns), none for a delete; and each carrier a core of it fills. */
	readonly sinks: Array<
		| {
				readonly kind: "write"
				readonly table: ObjectName
				readonly op: WriteFact["op"]
				readonly keyedBy: WriteFact["keyedBy"]
				readonly sets: ReadonlyMap<string, SetBinding | undefined>
				/** Whether it makes exactly one row whatever the installation holds (WriteFact `certain`). */
				readonly certain: boolean
		  }
		| { readonly kind: "fill"; readonly carrier: string }
	> = []
	readonly arbitrations: Array<Arbitration> = []
	readonly instances: Array<Instance> = []
	readonly names: ExtractNames
	readonly slotOf: (n: number) => SlotFill
	/**
	 * The binding each carrier setting an earlier statement of the flight filled carries in every row of the carrier,
	 * by the setting: a reader of the carrier's arrays carries it in that column (ownColumns).
	 */
	readonly settings: ReadonlyMap<string, CallBinding>
	/**
	 * Each carrier whose last fill in an earlier statement of the flight aggregated a core that yields no row whatever
	 * the tables hold (rowlessFrom): its arrays are empty, so a read of it yields no row (emptySource), and a core that
	 * reads it none.
	 */
	readonly emptyCarriers: ReadonlySet<string>
	/**
	 * What each carrier this statement fills is filled from (FillFrom), by the carrier: `rows` where a core that fills
	 * it may yield rows, `no row` where every one yields none, which leaves the carrier empty for every later statement.
	 */
	readonly fills = new Map<string, FillFrom>()
	/**
	 * The binding each carrier setting this statement fills carries in every row (settingBinding), none where a fill of
	 * it carries none or two fills carry two: what the flight's later statements read the setting as.
	 */
	readonly stashed = new Map<string, BoundTo | undefined>()
	/** What each carrier setting the statement fills brings every later statement (`stashed` as its facts state it): a
	 * stored row's field as the row an earlier statement's read finds (ReadBinding `placed`), none where its rows carry
	 * nothing; set by statementFacts once the statement is walked. */
	readonly carried = new Map<string, CallBinding | undefined>()
	readonly #keyed = new TupleMap<InstanceKey, number>()
	readonly #templates = new TupleMap<TemplateKey, Template>()
	/** The query CTEs each walk of a query CTE's query in progress reads, the innermost last (Template `nested`). */
	readonly #reading: Array<Array<Nested>> = []
	readonly #queries = new Map<OperandSelect, number>()

	/**
	 * The columns each query of the statement carries a binding in (columnBindings), by the query: a node of the walk,
	 * named before its sources are walked, at none, so a recursive CTE's query, which reads itself, meets itself as the
	 * node it is and carries no binding there while its own are found, and the walk names each query once and ends on
	 * any cycle. A body the names give is a node of one walk alone (`fresh`), so its queries carry that walk's bindings.
	 */
	readonly #carried = new Map<OperandSelect, ReadonlyMap<string, BoundTo>>()
	/** The bodies the names give that a walk of the statement has read (`fresh`). */
	readonly #read = new Set<Expr | OperandSelect>()
	/**
	 * The name the rows of each conjunct among an array's values (`among`) and each level's membership (`membership`)
	 * have, by the conjunct or the membership.
	 */
	readonly #amongs = new Map<EqualsAny | Among, string>()
	/** The names the sides of conditions carried into a core are renamed apart by (`apart`), one more each. */
	#aparts = 0

	constructor(
		names: ExtractNames,
		slotOf: (n: number) => SlotFill,
		settings: ReadonlyMap<string, CallBinding>,
		emptyCarriers: ReadonlySet<string>
	) {
		this.names = names
		this.slotOf = slotOf
		this.settings = settings
		this.emptyCarriers = emptyCarriers
	}

	/** A core that fills `carrier` and yields `from` (`fills`): a carrier one core fills from rows is filled from rows. */
	filledFrom(carrier: string, from: FillFrom): void {
		this.fills.set(carrier, this.fills.get(carrier) === "rows" ? "rows" : from)
	}

	/**
	 * A body the names give (ExtractNames `policyOf`, `callOf`, `definitionOf`) as a walk reads it where it stands: the
	 * node itself the first time the statement reads it, a copy of its own every later time, as PostgreSQL's rewriter
	 * copies a policy's predicate, an inlined function's body and a view's definition into each place it reads them. Each
	 * place is so a read of its own: a column of a stored table's source in it binds the read its own walk found (Walk
	 * `places`), and its queries carry the bindings of its own scope (#carried), never those of another place's walk of
	 * the one node, as a policed table read twice, or a function called twice, would otherwise bind its second walk's
	 * reads to its first's.
	 */
	fresh<Read extends Expr | OperandSelect>(body: Read): Read {
		if (!this.#read.has(body)) {
			this.#read.add(body)
			return body
		}
		return structuredClone(body)
	}

	/**
	 * `side`, one side of a condition carried into a core (pushedInto), apart from `within`, every name the core binds
	 * (namesWithin): each name of the side's scope among them renamed to one of its own, `?apart:<n>`, in the order the
	 * walk meets them, no SQL alias, in its expression at its own level (renamedAtLevel) and in its scope, where it names
	 * the source the name did. The condition equates the side with a column of the core's sources, which no name of the
	 * side may then share: a closure joins the columns of a read's conditions by their names (bindingsOf `equatedName`),
	 * and a column of the side spelled as the read's own would be that read's column, its equality with the core's column
	 * a column equal to itself, binding nothing, and the core's column, resolved in the side's scope, its namesake's (a
	 * projected query entry's view read at a key, its definition's `r5` the reading statement's `r5` too, read whole).
	 * The side as it is where none is among them, as within one statement, whose sources' names are its own.
	 */
	apart(side: Scoped, within: ReadonlySet<string>): Scoped {
		const renamed = new Map<string, string>()
		for (const name of side.scope.keys()) {
			if (within.has(name)) {
				renamed.set(name, `?apart:${this.#aparts++}`)
			}
		}
		if (renamed.size === 0) {
			return side
		}
		const scope = new Map<string, Named>()
		for (const [name, n] of side.scope) {
			scope.set(renamed.get(name) ?? name, n)
		}
		return { expr: renamedAtLevel(side.expr, renamed), scope, ctes: side.ctes }
	}

	/** A fill of the carrier setting `setting` whose every row carries `by` (`stashed`). */
	stash(setting: string, by: BoundTo | undefined): void {
		const before = this.stashed.get(setting)
		this.stashed.set(
			setting,
			!this.stashed.has(setting) ||
				(before !== undefined && by !== undefined && sameBoundTo(before, by))
				? by
				: undefined
		)
	}

	/**
	 * The columns of a query, named `columns` (or its targets' aliases where none), that carry a binding in every row it
	 * yields (callBinding), each with it, found once per query of the statement: a core's target that carries one
	 * itself, or is a column its conditions equate with one, its WHERE's and its inner joins', through any chain of
	 * their equalities (equalityClosure, the one closure grizzle reads a conjunction's equalities by, the equalities each
	 * conjunct states, an array's values among them, equalitiesOf), a value the call holds once before any its own rows
	 * carry, a column of each own
	 * source among them the binding its source carries there, of a source whose rows its HAVING holds a literal in only
	 * some of, those rows' (#heldNames); a UNION's or UNION ALL's where every arm carries the same,
	 * or each its own binding the call holds (unionOf), an arm that yields no row whatever the tables hold (emptyQuery)
	 * adding none; an EXCEPT's its left arm's, each row of which it is; an
	 * INTERSECT's any arm's, each row of which it is, one the call holds or its own rows carry before a stored row's. A
	 * query's own WITH names its CTEs for its body's sources, which carry their queries' bindings as any CTE's do. A row that carries a binding in a column equals it there, so a read bound to the
	 * column is bound to it, however many rows the query yields: a relation parameter's query at `child = :child` binds
	 * every read joined on its `child` to `:child`, and an input's query binds every read joined on a column of its
	 * arrays to that field of the input. A recursive CTE's query reads itself: its self-reference carries none while its
	 * columns are found (#carried), so its every arm carries a binding only where it carries it beside that reference.
	 */
	columnBindings(
		q: OperandSelect,
		columns: ReadonlyArray<string>,
		ctes: Ctes,
		scope: Scope
	): ReadonlyMap<string, BoundTo> {
		const named = this.#carried.get(q)
		if (named !== undefined) {
			return named
		}
		this.#carried.set(q, noneCarried)
		const targets = this.#targetBindings(q.body, queryCtes(q.with, ctes), scope)
		const out = new Map<string, BoundTo>()
		const names = columns.length > 0 ? columns : targetNames(q.body)
		for (const [i, name] of names.entries()) {
			const value = targets?.[i]
			if (name !== undefined && value !== undefined) {
				out.set(name, value)
			}
		}
		this.#carried.set(q, out)
		return out
	}

	/**
	 * The rows an array's values are of where a conjunct `x = ANY (ARRAY(<query>))` holds `x` among them (equalitiesOf),
	 * where the query's one target carries a binding in every row it yields (columnBindings, the query seeing `ctes` and
	 * `scope`): under a name of their own (`alias`, `?among:<n>`, in the order the statement's reads meet them), no SQL
	 * alias, so the targets of two arrays are never one class of a closure, an own source of many rows whose one column
	 * (amongElement) carries the target's binding (`rows`), and carries none where the target carries none, as a derived
	 * table's computed column joined at `x` carries none: `x` then holds one value per row of them, which keys nothing.
	 * None for an array of any other value.
	 */
	among(
		e: EqualsAny,
		ctes: Ctes,
		scope: Scope
	): { readonly alias: string; readonly rows: OwnRows } | undefined {
		if (e.array.kind !== "array") {
			return undefined
		}
		return this.#ownAmong(e, e.array.query, [amongElement(0)], ctes, scope)
	}

	/**
	 * The rows a level's membership (sql/ast.ts Among) holds its columns' tuple among (amongStated), as an array's are
	 * (`among`): under a name of their own, an own source of many rows whose column for each of the membership's
	 * columns (amongElement) carries the binding the rows' target at its place carries.
	 */
	membership(
		among: Among,
		ctes: Ctes,
		scope: Scope
	): { readonly alias: string; readonly rows: OwnRows } {
		return this.#ownAmong(
			among,
			amongRows(among),
			among.columns.map((_, i) => amongElement(i)),
			ctes,
			scope
		)
	}

	/** The own rows of `query` under the name `key`'s rows have (`#amongs`), its columns `elements` (`among`). */
	#ownAmong(
		key: EqualsAny | Among,
		query: OperandSelect,
		elements: ReadonlyArray<string>,
		ctes: Ctes,
		scope: Scope
	): { readonly alias: string; readonly rows: OwnRows } {
		return {
			alias: this.#amongs.getOrInsert(key, `?among:${this.#amongs.size}`),
			rows: {
				kind: "own",
				rows: "many",
				bound: this.columnBindings(query, elements, ctes, scope)
			}
		}
	}

	/** The binding each target of a body carries, by its place, where it carries one (columnBindings); none for a body
	 * no target of which can be said to. */
	#targetBindings(
		body: OperandBody,
		ctes: Ctes,
		scope: Scope
	): ReadonlyArray<BoundTo | undefined> | undefined {
		switch (body.kind) {
			case "core": {
				const sources = sourcesOf(body.from)
				const held = this.#heldNames(body.having, sources, ctes, scope)
				const seen: Scope = new Map([...scope, ...held])
				const stated = coreStated(sources, body.where, body.among, ctes, seen, this)
				const named: ReadonlyMap<string, Named> = new Map([
					...held,
					...stated.flatMap((s) => s.named)
				])
				const equalities = stated.flatMap((s) => s.equalities)
				const bindingOf = (e: Expr): BoundTo | undefined =>
					carriedBinding(e, named, this.slotOf) ?? enclosingBinding(e, named, scope)
				const once = equalityClosure(equalities, columnName, (e) => {
					const b = callOf(bindingOf(e))
					return b !== undefined && callRows(b) === "one"
				})
				const carried = equalityClosure(
					equalities,
					columnName,
					(e) => callOf(bindingOf(e)) !== undefined
				)
				const learned = equalityClosure(equalities, columnName, (e) => bindingOf(e) !== undefined)
				return body.targets.map((t) => {
					const expr = nullFolded(t.expr, ctes, this.emptyCarriers)
					const name = columnName(expr)
					const anchor =
						name === undefined ? undefined : (once(name) ?? carried(name) ?? learned(name))
					const direct = bindingOf(expr)
					const call =
						callOf(direct) ?? (anchor === undefined ? undefined : callOf(bindingOf(anchor)))
					return call ?? direct ?? (anchor === undefined ? undefined : bindingOf(anchor))
				})
			}
			case "select":
				return this.#targetBindings(body.body, queryCtes(body.with, ctes), scope)
			case "setOp": {
				const armBindings = (arm: SetOperand): ReadonlyArray<BoundTo | undefined> | undefined =>
					arm.kind === "core"
						? this.#targetBindings(arm, ctes, scope)
						: this.#targetBindings(arm.body, queryCtes(arm.with, ctes), scope)
				if (body.op === "EXCEPT") {
					return armBindings(body.arms[0])
				}
				if (body.op === "INTERSECT") {
					const arms = body.arms.map(armBindings)
					return Array.from({ length: targetNames(body).length }, (_, i) => {
						const values = arms.map((arm) => arm?.[i])
						return (
							values.find((v) => callOf(v) !== undefined) ?? values.find((v) => v !== undefined)
						)
					})
				}
				const [first, ...rest] = body.arms
					.filter((arm) =>
						arm.kind === "core"
							? !emptyBody(arm, ctes, this.emptyCarriers, new Set())
							: !emptyQuery(arm, ctes, this.emptyCarriers, new Set())
					)
					.map(armBindings)
				if (first === undefined || rest.some((arm) => arm === undefined)) {
					return undefined
				}
				return first.map((value, i) =>
					value !== undefined &&
					rest.every((arm) => {
						const other = arm?.[i]
						return other !== undefined && sameBoundTo(other, value)
					})
						? value
						: unionOf(body, [value, ...rest.map((arm) => arm?.[i])])
				)
			}
		}
	}

	/**
	 * The names a core's sources add (namedAfter), where its HAVING holds a literal in a column of an own source
	 * (heldLiterals) that source naming the rows of only those arms of its query's UNION or UNION ALL that may yield
	 * the literal there (#yielding): every group the core keeps holds such a row, which holds each column the core
	 * groups by, so a grouped column carries what those arms carry, and each column a WHERE or a join equates with it in
	 * that row what those arms carry there; of several such conjuncts, any one's, as an INTERSECT's any arm's (anyHeld).
	 * write/family/keyset.ts `tagged`'s `HAVING bool_or(tag = 0) AND bool_or(tag = 1) AND NOT bool_or(tag = 2)` keeps a
	 * key keysets 0 and 1 hold and keyset 2 does not, which carries keyset 0's binding or keyset 1's, never only keyset
	 * 2's, as a binding of all three's union would say.
	 */
	#heldNames(
		having: ReadonlyArray<Expr>,
		sources: ReadonlyArray<JoinedSource>,
		ctes: Ctes,
		scope: Scope
	): ReadonlyMap<string, Named> {
		const named = namedAfter(sources, ctes, this, scope)
		const held = heldLiterals(having, named)
		if (held.length === 0) {
			return named
		}
		return new Map(
			[...named].map(([alias, n]): readonly [string, Named] => {
				const source = sources.find((s) => nameOf(s.source)[0] === alias)?.source
				const literals = held.filter((h) => h.alias === alias)
				if (n.kind !== "own" || source === undefined || literals.length === 0) {
					return [alias, n]
				}
				const views = literals.map((h) => this.#yielding(source, h, ctes, scope) ?? n.bound)
				const columns = new Set(views.flatMap((v) => [...v.keys()]))
				const bound = new Map(
					[...columns].flatMap((column): ReadonlyArray<readonly [string, BoundTo]> => {
						const by = anyHeld(views.map((v) => v.get(column)))
						return by === undefined ? [] : [[column, by]]
					})
				)
				return [alias, { ...n, bound }]
			})
		)
	}

	/**
	 * The binding each column of an own source carries in the rows that may hold `held`'s literal in its column: those
	 * its query's UNION or UNION ALL carries less each arm whose target there is another literal (otherLiteral), as
	 * #targetBindings reads a UNION of the arms left, or the one arm left; none for a source of no such query, a LATERAL
	 * derived table, whose query sees the sources before it, or one whose every arm yields another literal there.
	 */
	#yielding(
		source: FromSource,
		held: HeldLiteral,
		ctes: Ctes,
		scope: Scope
	): ReadonlyMap<string, BoundTo> | undefined {
		const defined =
			source.kind === "derived" && source.lateral !== false
				? undefined
				: definedOf(source, ctes, scope)
		if (defined === undefined) {
			return undefined
		}
		const names = defined.columns.length > 0 ? defined.columns : targetNames(defined.query.body)
		const at = names.indexOf(held.column)
		const arms = (
			q: OperandSelect,
			inner: Ctes
		): ReadonlyArray<BoundTo | undefined> | undefined => {
			const body = q.body
			if (body.kind === "select") {
				return arms(body, queryCtes(body.with, inner))
			}
			if (body.kind !== "setOp" || (body.op !== "UNION ALL" && body.op !== "UNION")) {
				return undefined
			}
			const [one, two, ...more] = body.arms.filter(
				(arm) => !otherLiteral(armTarget(arm, at), held.literal)
			)
			return one === undefined
				? undefined
				: this.#targetBindings(
						two === undefined ? one : { kind: "setOp", op: "UNION", arms: [one, two, ...more] },
						inner,
						defined.scope
					)
		}
		const targets =
			at < 0 ? undefined : arms(defined.query, queryCtes(defined.query.with, defined.ctes))
		return targets === undefined
			? undefined
			: throughSource(
					new Map(
						names.flatMap((name, i): ReadonlyArray<readonly [string, BoundTo]> => {
							const by = targets[i]
							return by === undefined || name === undefined ? [] : [[name, by]]
						})
					),
					source
				)
	}

	/**
	 * The place of the instance of the query CTE `cte`, which a source names `name`, read at `polarity`, counted or not,
	 * where the source's rows feed the writes `feeds`: found by its key (InstanceKey), or made from its walk (Template)
	 * after the instance of each query CTE that walk reads, for the writes its source there feeds (Nested `feeds`), as a
	 * walk of its query would have made them, in its order.
	 */
	instance(
		name: string,
		cte: QueryCte,
		polarity: Polarity,
		counted: boolean,
		feeds: ReadonlyArray<number>
	): number {
		const key: InstanceKey = [cte, polarity, counted, ...feeds]
		const known = this.#keyed.get(key)
		if (known !== undefined) {
			return known
		}
		const template = this.#template(name, cte, polarity, counted)
		const nested = template.nested.map((n) =>
			this.instance(n.name, n.cte, n.polarity, n.counted, fedAt(n.feeds, feeds))
		)
		const query = this.#queries.getOrInsertComputed(cte.query, () => this.#queries.size)
		const place = this.instances.length
		this.instances.push({ template, arrival: feeds, nested, query })
		this.#keyed.set(key, place)
		return place
	}

	/**
	 * A read of the query CTE `cte` from the walk of another query CTE's query, where the source's rows feed `feeds`
	 * (Nested): its place among the query CTEs that walk reads, which each instance of the reader resolves (instance),
	 * its own walk walked there, where a walk of the reader would have walked it. Its rows feed the site's writes, or
	 * the fills of a core of the reader's own, which every instance of the reader resolves to the same instance.
	 */
	nested(name: string, cte: QueryCte, polarity: Polarity, counted: boolean, feeds: Feeds): number {
		const reading = this.#reading.at(-1)
		if (reading === undefined) {
			defect("a site feeds the site's writes only in a query CTE's walk")
		}
		this.#template(name, cte, polarity, counted)
		reading.push({ name, cte, polarity, counted, feeds })
		return reading.length - 1
	}

	/**
	 * The walk of the query CTE a source names `name` where `c` stands, read as a source there reads it (instance), none
	 * for a CTE of the call's own rows.
	 */
	walkOf(name: string, c: Context): Walk<"site"> | undefined {
		const ref = c.ctes.get(name)
		return ref?.kind === "query" ? this.#template(name, ref, c.polarity, c.counted).walk : undefined
	}

	/**
	 * The walk of `cte`'s query at `polarity` and `counted` (Template), walked once: from no probe and outside every core
	 * of its own, seeing the CTEs its WITH defines and `name` as the call's own rows of its recursion, its reads feeding
	 * and its probes gating the site's writes.
	 */
	#template(name: string, cte: QueryCte, polarity: Polarity, counted: boolean): Template {
		return this.#templates.getOrInsertComputed([cte, polarity, counted], () => {
			const nested: Array<Nested> = []
			this.#reading.push(nested)
			const walk = new Walk<"site">(this, "site")
			const rows = walk.cte(cte.query, {
				polarity,
				counted,
				probe: undefined,
				condition: false,
				scope: cte.scope,
				ctes: new Map([...cte.ctes, [name, ownRows]]),
				reader: cte.reader,
				probes: [],
				core: "site",
				at: undefined,
				closure: polarity === "negated" ? walk.disjunction(undefined, "site") : undefined
			})
			this.#reading.pop()
			return { walk, rows, nested }
		})
	}
}

/**
 * The core a site that reads a query CTE stands in, as its use states it: a core of its body, or none, a MERGE's source
 * at the top of a statement. A site outside every core of a CTE's query would read it from a data-modifying CTE inside
 * that query, which PostgreSQL refuses: a data-modifying statement stands in a top-level WITH alone.
 */
const siteCore = (core: number | Arrival): CorePlace => {
	if (core === "site") {
		defect(
			"a query CTE read outside every core of a CTE's query, where no data-modifying CTE stands"
		)
	}
	return core
}

/** The fields a read binds (each FieldBinding's), sorted by field (ReadFact `bound`). */
const byField = (bound: ReadonlyArray<FieldBinding>): ReadonlyArray<FieldBinding> =>
	bound.toSorted((a, b) => compareStrings(a.field, b.field))

/**
 * What a column of a source in scope binds a column equal to it to: a stored table's column, the row its source's read
 * finds (BoundTo `column`); an own source's, the binding it carries there
 * (OwnRows `bound`), else the column itself, one value or one per row as its source holds; none for an unknown name.
 */
const ownBinding = (scope: Scope, table: string, column: string): BoundTo | undefined => {
	const named = scope.get(table)
	if (named === undefined) {
		return undefined
	}
	switch (named.kind) {
		case "stored": {
			const field = storedField(named, column)
			return field === undefined ? undefined : { kind: "column", of: named, field, via: [] }
		}
		case "own": {
			return named.bound.get(column) ?? { kind: "own", alias: table, column, rows: named.rows }
		}
	}
}

/**
 * The columns of a table source its core's conditions bind, through a projection's renaming (`columns`, none for a
 * table read directly), each by the class of its equalities, every chain of the conditions' equalities joining them
 * (equalityClosure, the equalities each states, an array's values among them, equalitiesOf), so no order of the
 * conditions can matter:
 * bound where its class holds a binding the call holds once, a parameter, a context's field, a constant or a column of
 * an own source of one row; else where it holds one the call or its own rows carry, a relation input's field, a UNION's
 * or a column of an own source of many rows; else a column of another stored table's source, the row that source's
 * read finds (BoundTo `column`). Every member of a class holds one value, so the column is bound to whichever binding
 * the class holds; a column of the read's own source binds nothing of it.
 */
const bindingsOf = (
	alias: string,
	conditions: ReadonlyArray<Scoped>,
	columns: ReadonlyMap<string, string> | undefined,
	generated: ReadonlyArray<Generation>,
	statement: Statement
): ReadonlyArray<Bound> => {
	const { slotOf } = statement
	const equalities = conditions.flatMap((c) => scopedEqualities(c, statement))
	const equatedName = ({ expr }: ScopedValue): string | undefined => columnName(expr)
	/** What a side of an equality binds, of its value (valueOf): a column of the read's own source none; else a stored
	 * generated column's value (computedBinding). */
	const bindingOf = (t: Scoped): BoundTo | undefined => {
		const v = uncast(t.expr)
		return (
			valueOf(v, slotOf, (table, column) =>
				table === alias ? undefined : ownBinding(t.scope, table, column)
			) ?? computedBinding(v, generated, (input) => callOf(bindingOf({ ...t, expr: input })))
		)
	}
	/** A call binding of a member of a class that names its value: any but an own source's column that carries none
	 * (ownBinding `own`), the column itself, which only says the value is its row's. */
	const naming = (t: Scoped): CallBinding | undefined => {
		const b = callOf(bindingOf(t))
		return b?.kind === "own" ? undefined : b
	}
	const once = equalityClosure(equalities, equatedName, (t) => {
		const b = naming(t)
		return b !== undefined && callRows(b) === "one"
	})
	const carried = equalityClosure(equalities, equatedName, (t) => naming(t) !== undefined)
	const owned = equalityClosure(equalities, equatedName, (t) => callOf(bindingOf(t)) !== undefined)
	const learned = equalityMembers(equalities, equatedName, (t) => bindingOf(t) !== undefined)
	/**
	 * The binding a column's class holds: a call binding that names its value where it holds one; else each binding of
	 * a stored row's value it holds (StoredBound), a stored column or a UNION's column with one among its arms', each of
	 * which names it; else an own source's column that carries none, which names nothing a
	 * rule can key but holds one value per own row, so a class whose members are an own source's column and the column
	 * of a stored row binds the stored row's (metis startAsStudent: Valid read beside a LATERAL union's child and
	 * the assignment the session's clerk account names).
	 */
	const classBinding = (name: string): BoundTo | ClassBound | undefined => {
		const anchor = once(name) ?? carried(name)
		if (anchor !== undefined) {
			return bindingOf(anchor)
		}
		const stored = learned(name).flatMap((t): ReadonlyArray<StoredBound> => {
			const by = bindingOf(t)
			return by?.kind === "column" || by?.kind === "union" ? [by] : []
		})
		const [one, two, ...more] = stored
		if (one === undefined) {
			const own = owned(name)
			return own === undefined ? undefined : bindingOf(own)
		}
		return two === undefined ? one : { kind: "class", members: [one, two, ...more] }
	}
	const out = new Map<string, Bound>()
	for (const pair of equalities) {
		for (const { expr } of pair) {
			if (expr.kind !== "column" || expr.table !== alias) {
				continue
			}
			const column = columns === undefined ? expr.column : columns.get(expr.column)
			const name = JSON.stringify([alias, expr.column])
			const by = classBinding(name)
			if (column !== undefined && by !== undefined) {
				out.getOrInsert(column, { column, by })
			}
		}
	}
	return [...out.values()]
}

/**
 * The value `e` is where it is a generated column's generation expression among `generated` (Generation), the read's
 * table's, over expressions each bound as `bound` binds it (ReadBinding `computed`): the expression with every column it
 * reads standing for one subexpression of `e` (generationInputs), each such subexpression bound. PostgreSQL holds a
 * generation expression immutable, so `e`'s value is that function's of its inputs' values, whatever column it is
 * compared with. None where no generation expression spells `e` so.
 */
const computedBinding = (
	e: Value,
	generated: ReadonlyArray<Generation>,
	bound: (input: Expr) => CallBinding | undefined
): CallBinding | undefined => {
	const target = levelPreorder(e)
	for (const g of generated) {
		const inputs = generationInputs(uncast(g.expr), e, target)
		if (inputs === undefined) {
			continue
		}
		const held = [...inputs]
			.map(([column, input]) => [generationField(g, column), input] as const)
			.toSorted(([a], [b]) => compareStrings(a, b))
			.flatMap(([field, input]) => {
				const by = bound(input)
				return by === undefined ? [] : [{ field, by }]
			})
		if (held.length === inputs.size) {
			return { kind: "computed", relation: g.relation, field: g.field, inputs: held }
		}
	}
	return undefined
}

/**
 * The subexpression of `e` each column `pattern`, a generation expression, reads stands for, where `e` is `pattern` with
 * each such column replaced by its subexpression; none where it is not. `target` is `e`'s expressions at its level,
 * outermost first (levelPreorder): `pattern`'s, walked beside them, meet a node of `e` of their own kind at each place
 * but a column they read, where the subexpression of `e` at that place stands, skipped whole. The substituted pattern is
 * then printed against `e`, which settles every member a kind leaves open, every node of `e` the walk left over, and
 * each column read twice as one input. None where `pattern` is one column, which stands for all of `e`: a generation that
 * copies a column computes nothing, so `e` is bound only as `e` itself is, never through it.
 */
const generationInputs = (
	pattern: Expr,
	e: Expr,
	target: ReadonlyArray<Expr>
): ReadonlyMap<string, Expr> | undefined => {
	if (pattern.kind === "column") {
		return undefined
	}
	const inputs = new Map<string, Expr>()
	let at = 0
	for (const node of levelPreorder(pattern)) {
		const met = target[at]
		if (met === undefined) {
			return undefined
		}
		if (node.kind === "column" && node.table === undefined) {
			inputs.getOrInsert(node.column, met)
			at += levelPreorder(met).length
		} else if (node.kind === met.kind) {
			at += 1
		} else {
			return undefined
		}
	}
	const spelled = transformExpr(pattern, {
		...identityHooks,
		expr: (x) => (x.kind === "column" && x.table === undefined ? (inputs.get(x.column) ?? x) : x)
	})
	return printExpr(spelled) === printExpr(e) ? inputs : undefined
}

/** An expression's expressions at its own query level, outermost first (sql/transform.ts visitLevelExpr). */
const levelPreorder = (e: Expr): ReadonlyArray<Expr> => {
	const out: Array<Expr> = []
	visitLevelExpr(e, (x) => {
		out.push(x)
	})
	return out
}

/**
 * A read's base mode: its mode were every probe above it a function of positive reads, its arbitration's (Probing
 * `mode`) where it is one, else positive.
 */
const baseOf = (arbitration: Probing["mode"] | undefined): ReadFact["mode"] =>
	arbitration ?? "positive"

/**
 * A read's mode: its arbitration's, where it probes a table its statement writes (Probing `mode`); else by its polarity
 * and its count.
 */
const modeOf = (c: Context, arbitration: Probing["mode"] | undefined): ReadFact["mode"] => {
	if (arbitration !== undefined) {
		return arbitration
	}
	if (c.polarity !== "positive") {
		return "negated"
	}
	return c.counted ? "counted" : "positive"
}

/**
 * A binding statement `position` resolved, which its fill of a setting of the carrier `carrier` stashes, as a later
 * statement holds it: a stored field as the row that statement's read found (ReadBinding `placed`); a UNION's column at
 * its arms each so, its rows a node of their own (CallUnion `node`), one for every UNION's rows the fills of the
 * carrier's settings carry (`unions`, by the carrier and the rows), since one carrier row holds one UNION row in every
 * setting its statement's fill aggregates, so two settings filled from one UNION's rows pair by arm wherever a later
 * statement reads them; a class's members each so (CallClass); a computed value's inputs each so.
 */
const laterOf = (
	by: ReadBinding,
	position: number,
	carrier: string,
	unions: Map<string, object>
): CallBinding => {
	switch (by.kind) {
		case "stored":
			return { kind: "placed", statement: position, at: by.at }
		case "union":
			return unionLater(by, position, carrier, unions)
		case "class":
			return {
				kind: "class",
				members: mapArms(by.members, (m): PlacedBinding | CallUnion => {
					switch (m.kind) {
						case "stored":
							return { kind: "placed", statement: position, at: m.at }
						case "placed":
							return m
						case "union":
							return unionLater(m, position, carrier, unions)
					}
				})
			}
		case "computed":
			return {
				kind: "computed",
				relation: by.relation,
				field: by.field,
				inputs: by.inputs.map((i) => ({
					field: i.field,
					by: laterOf(i.by, position, carrier, unions)
				}))
			}
		case "param":
		case "context":
		case "input":
		case "constant":
		case "own":
		case "proposed":
		case "placed":
			return by
	}
}

/** A UNION's column a statement resolved as a later statement holds it from the carrier it fills (laterOf). */
const unionLater = (
	by: UnionBinding,
	position: number,
	carrier: string,
	unions: Map<string, object>
): CallUnion => ({
	kind: "union",
	node: unions.getOrInsertComputed(JSON.stringify([carrier, by.rows]), () => ({})),
	via: [],
	arms: mapArms(by.arms, (arm) => laterOf(arm, position, carrier, unions))
})

/** One statement's facts (analysis/isolation/facts.ts StatementFacts). */
/**
 * The columns a statement names, by the alias of the source it names them of, and those it names bare (`bare`), of
 * whichever source in scope holds them: every column expression of the statement, a RETURNING's old and new rows'
 * apart, which are the rows its own write changed.
 */
const statementColumns = (
	sent: SqlStatement
): {
	readonly of: ReadonlyMap<string, ReadonlySet<string>>
	readonly bare: ReadonlySet<string>
} => {
	const of = new Map<string, Set<string>>()
	const bare = new Set<string>()
	const visitor = {
		...inertVisitor,
		expr: (e: Expr): void => {
			if (e.kind !== "column") {
				return
			}
			if (e.table === undefined) {
				bare.add(e.column)
			} else {
				of.getOrInsertComputed(e.table, () => new Set()).add(e.column)
			}
		}
	}
	switch (sent.kind) {
		case "select":
			visitSelect(sent, visitor)
			break
		case "insert":
		case "update":
		case "delete":
		case "merge":
			visitDml(sent, visitor)
			break
		case "revokeConnect":
		case "adoptRole":
		case "alterDefaultPrivileges":
		case "alterDomain":
		case "alterRole":
		case "alterRowType":
		case "alterTable":
		case "begin":
		case "comment":
		case "commit":
		case "createConstant":
		case "createConstraintTrigger":
		case "createDeclaredFunction":
		case "createDomain":
		case "createExtension":
		case "createFunction":
		case "createImmutableGuardTrigger":
		case "createIndex":
		case "createJudgeMarker":
		case "createSecret":
		case "createPolicy":
		case "createPublication":
		case "createRole":
		case "createRowType":
		case "createSchema":
		case "createStoredTable":
		case "storedTableShape":
		case "createTable":
		case "createTransitionTrigger":
		case "createView":
		case "drop":
		case "dropFunction":
		case "dropIndex":
		case "dropPolicy":
		case "dropPublication":
		case "alterPublication":
		case "dropTrigger":
		case "endHolders":
		case "fillStored":
		case "grant":
		case "grantColumns":
		case "grantRole":
		case "guardBracket":
		case "swapCaptures":
		case "handOverFunction":
		case "lockTable":
		case "packConstant":
		case "rename":
		case "renameColumn":
		case "renameConstraint":
		case "replaceConstant":
		case "revoke":
		case "revokeRole":
		case "rollback":
		case "setConstraintsImmediate":
		case "stubConstant":
			break
	}
	return { of, bare }
}

const statementFacts = (
	sent: SqlStatement,
	statement: Statement,
	position: number
): StatementFacts => {
	const { names } = statement
	const walk = new Walk<"top">(statement, [])
	walk.statement(sent)
	/** The tables of the statement no relation names, by the name `relation` gives each (`?schema.name`). */
	const opaque = new Set<string>()
	/** The relation a table is, or `?schema.name` for a table the installation states no relation of (opaque). */
	const relation = (t: ObjectName): string => {
		const named = names.relationOf(t)
		if (named !== undefined) {
			return named
		}
		const spelled = `?${printObjectName(t)}`
		opaque.add(spelled)
		return spelled
	}
	/**
	 * The name the facts give a column of `rel`'s table: a stored relation's field's or law column's (ExtractNames
	 * `columnOf`, factName), none for any other column; a table no relation names (`opaque`), each column by its own
	 * identifier, as a native key over it names it, but its row's identity (rowIdentity), no field of any table.
	 */
	const columnField = (rel: string, column: string): string | undefined => {
		if (opaque.has(rel)) {
			return column === rowIdentity ? undefined : column
		}
		const held = names.columnOf(rel, column)
		return held === undefined ? undefined : factName(held)
	}
	/** The field a column of `rel`'s table is (ExtractNames `columnOf`), none for a law column or any other. */
	const fieldNamed = (rel: string, column: string): string | undefined => {
		const held = names.columnOf(rel, column)
		return held?.kind === "field" ? held.field : undefined
	}
	const columns = statementColumns(sent)
	/**
	 * The columns the statement names of the rows a read finds (ReadFact `columns`), each a field by its name, a law
	 * column by its identifier (ExtractNames `fieldOf`), a bare column of the read's table among them: of a projection
	 * read as its table (Found `columns`), the table's column each of the projection's columns it names is; none of
	 * another table's.
	 */
	const readColumns = (rel: string, f: TableFound<Arrival>): ReadonlyArray<string> =>
		[
			...new Set(
				[...(columns.of.get(f.alias) ?? []), ...columns.bare].flatMap((c) => {
					const column = f.columns === undefined ? c : (f.columns.get(c) ?? c)
					const field = columnField(rel, column)
					return field === undefined ? [] : [field]
				})
			)
		].toSorted(compareStrings)
	/** Each read's columns' bindings (bindingsOf), stated once per read. */
	const boundOf = new Map<Found, ReadonlyArray<Bound>>()
	const boundAt = (f: TableFound<Arrival>): ReadonlyArray<Bound> =>
		boundOf.getOrInsertComputed(f, () =>
			bindingsOf(f.alias, f.conditions, f.columns, names.generatedOf(relation(f.table)), statement)
		)
	/** Each UNION's body the statement's bindings name (BoundTo `union`, CallUnion `node`), numbered once
	 * (UnionRows `union`), and the next number, which a UNION no path of uses reaches takes for itself. */
	const numbers = new Map<object, number>()
	const count = { next: 0 }
	const numbered = (node: object | undefined): number => {
		const known = node === undefined ? undefined : numbers.get(node)
		if (known !== undefined) {
			return known
		}
		const made = count.next
		count.next += 1
		if (node !== undefined) {
			numbers.set(node, made)
		}
		return made
	}
	/**
	 * The rows of the UNION whose body is `node`, carried up through the query CTEs' sources `via`, as `body` reaches
	 * them (UnionRows): through each source's use of its CTE (Body `through`) to the body whose walk read the UNION,
	 * one number for the node; a number of its own where a source of `via` reads no CTE of the body it stands in.
	 */
	const unionRowsOf = (body: Body, node: object, via: ReadonlyArray<FromSource>): UnionRows => {
		const uses: Array<number> = []
		let at = body
		for (const source of via) {
			const hop = at.through.get(source)
			if (hop === undefined) {
				return { uses: [], union: numbered(undefined) }
			}
			uses.push(hop.use)
			at = hop.walk
		}
		return { uses, union: numbered(node) }
	}
	/** A call binding as `body`'s facts state it (ReadBinding): a UNION's column at its rows as `body` reaches them
	 * (unionRowsOf), its arms each so, a computed value's inputs each so. */
	const statedCall = (body: Body, by: CallBinding): ReadBinding => {
		switch (by.kind) {
			case "union": {
				const arms = mapArms(by.arms, (arm) => statedCall(body, arm))
				return unionBinding(unionRowsOf(body, by.node, by.via), arms) ?? arms[0]
			}
			case "class": {
				const members = mapArms(by.members, (m) => statedCall(body, m))
				return equalValues(members) ?? members[0]
			}
			case "computed":
				return {
					kind: "computed",
					relation: by.relation,
					field: by.field,
					inputs: by.inputs.map((i) => ({ field: i.field, by: statedCall(body, i.by) }))
				}
			case "param":
			case "context":
			case "input":
			case "constant":
			case "own":
			case "proposed":
			case "placed":
				return by
		}
	}
	/** The read of the same relation a ctid column carried up from a read of `rel` is (identifiedBy), if `by` is that. */
	const identifiedRead = (body: Body, rel: string, by: BoundTo): IdentifiedRead | undefined => {
		if (by.kind !== "column" || by.field !== rowIdentity) {
			return undefined
		}
		const at = foundAt(body, by.of.at, by.via)
		const place = storedPlace(body, by.of.at, by.via)
		return at === undefined ||
			place === undefined ||
			at.found.kind === "opaque" ||
			relation(at.found.table) !== rel
			? undefined
			: { body: at.body, found: at.found, place }
	}
	/**
	 * The reads of the same relation a read's `ctid = <another read's ctid>` names (identifiedFields), if `b` is that:
	 * the one read whose ctid the other side is, or, where it is a UNION's column every arm of which carries the ctid of
	 * a read of the relation (BoundTo `union`, unionOf), or a UNION's column of such, each arm's, at the UNION's rows,
	 * every row the UNION yields one of theirs (a family's re-place deletes, by ctid, the rows a GROUP BY over a UNION
	 * ALL of its deleted and its inserted groups' reads keeps). Of a class of such bindings (ClassBound), each member's
	 * that names reads, in the class's order: every member holds the ctid's value, so the row the read finds is the row
	 * each names, and a field of it equals each one's (fields, termOf); a family's delete at `ctid = h.ctid AND ctid =
	 * ANY (ARRAY(SELECT DISTINCT h2.ctid FROM h2))` names the held CTE's read by both.
	 */
	const identifiedBy = (body: Body, rel: string, b: Bound): ReadonlyArray<Identified> => {
		if (b.column !== rowIdentity) {
			return []
		}
		const members = b.by.kind === "class" ? b.by.members : [b.by]
		return members.flatMap((by) => identifiedAt(body, rel, by) ?? [])
	}
	const identifiedAt = (body: Body, rel: string, by: BoundTo): Identified | undefined => {
		if (by.kind !== "union") {
			const read = identifiedRead(body, rel, by)
			return read === undefined ? undefined : { kind: "read", read }
		}
		const each = by.arms.flatMap((arm) => identifiedAt(body, rel, arm) ?? [])
		const arms = armsOf(each)
		return arms === undefined || arms.length < by.arms.length
			? undefined
			: { kind: "union", rows: unionRowsOf(body, by.node, by.via), arms }
	}
	/** The reads an identification names (Identified), each once. */
	const identifiedReads = (i: Identified): ReadonlyArray<IdentifiedRead> =>
		i.kind === "read" ? [i.read] : i.arms.flatMap(identifiedReads)
	/** Whether a binding resolves to anything (`resolved`): what it resolves to aside, which `held` settles. */
	const resolves = (body: Body, by: BoundTo | ClassBound): boolean => {
		switch (by.kind) {
			case "class":
				return by.members.some((m) => resolves(body, m))
			case "union":
				return by.arms.every((arm) => resolves(body, arm))
			case "column":
				return (
					storedPlace(body, by.of.at, by.via) !== undefined ||
					enclosingPlace(walk, by.of.at, by.via) !== undefined
				)
			case "param":
			case "context":
			case "input":
			case "constant":
			case "own":
			case "proposed":
			case "computed":
			case "placed":
				return true
		}
	}
	/**
	 * The bindings the call holds by itself (heldByCall) that each field of each read is equal to, a field of a read
	 * being a node (HeldNode): the least fixpoint of the statement's equalities, so that what a field is bound to depends
	 * on the statement alone, never on the path a resolution takes to it. A field is equal to what each of its read's
	 * columns of that field is bound to (Bound), every member of a class each, every arm of a UNION together; and to what
	 * a read of the same relation whose row its `ctid` names binds there (identifiedFields), whose row is its own. The
	 * nodes a field depends on are made as it is asked for, each once, and a node is evaluated again only when one it
	 * reads grows, so the fixpoint costs O(nodes + edges) evaluations for each value a node can hold.
	 */
	const nodes = new Map<Found, Map<string, HeldNode>>()
	const fresh: Array<HeldNode> = []
	const nodeAt = (body: Body, read: TableFound<Arrival>, field: string): HeldNode =>
		nodes
			.getOrInsertComputed(read, () => new Map())
			.getOrInsertComputed(field, () => {
				const made: HeldNode = { body, read, field, held: new Map(), users: [], term: undefined }
				fresh.push(made)
				return made
			})
	/** What a binding contributes to the field it binds: what the call holds of it, the fields it is equal to, each as
	 * `body` reaches it. */
	const heldTerm = (body: Body, by: BoundTo | ClassBound): HeldTerm => {
		switch (by.kind) {
			case "class":
				return { kind: "any", terms: by.members.map((m) => heldTerm(body, m)) }
			case "union":
				return {
					kind: "union",
					rows: unionRowsOf(body, by.node, by.via),
					arms: by.arms.map((arm) => heldTerm(body, arm))
				}
			case "column": {
				const at = by.field === rowIdentity ? undefined : foundAt(body, by.of.at, by.via)
				const place = storedPlace(body, by.of.at, by.via)
				return at === undefined || place === undefined || at.found.kind === "opaque"
					? { kind: "any", terms: [] }
					: { kind: "node", node: nodeAt(at.body, at.found, by.field), uses: place.uses }
			}
			case "param":
			case "context":
			case "input":
			case "constant":
			case "own":
			case "proposed":
			case "computed":
			case "placed":
				return {
					kind: "any",
					terms: heldByCall(by) ? [{ kind: "value", value: statedCall(body, by) }] : []
				}
		}
	}
	/**
	 * A node's term: its read's columns of its field, and the reads its `ctid` names', a UNION of one of each arm's at
	 * its rows where it names a UNION's arms' reads (identifiedBy), whose row is the read's, so the field equals both.
	 */
	const termOf = (n: HeldNode): HeldTerm => {
		const rel = relation(n.read.table)
		const bound = boundAt(n.read)
		const own = bound.flatMap((b): ReadonlyArray<HeldTerm> =>
			fieldNamed(rel, b.column) === n.field && resolves(n.body, b.by)
				? [heldTerm(n.body, b.by)]
				: []
		)
		const identifiedTerm = (i: Identified): HeldTerm =>
			i.kind === "read"
				? {
						kind: "node",
						node: nodeAt(i.read.body, i.read.found, n.field),
						uses: i.read.place.uses
					}
				: { kind: "union", rows: i.rows, arms: i.arms.map(identifiedTerm) }
		const named = bound.flatMap((b) => identifiedBy(n.body, rel, b).map(identifiedTerm))
		return { kind: "any", terms: [...own, ...named] }
	}
	/** The nodes a term reads. */
	const readsOfTerm = (t: HeldTerm): ReadonlyArray<HeldNode> => {
		switch (t.kind) {
			case "value":
				return []
			case "node":
				return [t.node]
			case "any":
				return t.terms.flatMap(readsOfTerm)
			case "union":
				return t.arms.flatMap(readsOfTerm)
		}
	}
	/** Settles every node made since the last: each one's term, then the worklist to the fixpoint. */
	const settle = (): void => {
		const pending: Array<HeldNode> = []
		for (let n = fresh.pop(); n !== undefined; n = fresh.pop()) {
			const term = termOf(n)
			n.term = term
			for (const read of readsOfTerm(term)) {
				read.users.push(n)
			}
			pending.push(n)
		}
		const queued = new Set(pending)
		for (let n = pending.pop(); n !== undefined; n = pending.pop()) {
			queued.delete(n)
			const grown = evaluated(n)
			if (grown.size > n.held.size) {
				n.held = grown
				for (const user of n.users) {
					if (!queued.has(user)) {
						queued.add(user)
						pending.push(user)
					}
				}
			}
		}
	}
	/** The bindings a node's term holds over its nodes' bindings now. */
	const evaluated = (n: HeldNode): ReadonlyMap<string, ReadBinding> =>
		n.term === undefined ? defect("a node is evaluated once its term is made") : termHeld(n.term)
	/** What the call holds of the field `field` of the read `read` finds, by text: none for its row's identity. */
	const held = (
		body: Body,
		read: TableFound<Arrival>,
		field: string
	): ReadonlyMap<string, ReadBinding> => {
		const n = nodeAt(body, read, field)
		settle()
		return n.held
	}
	/**
	 * What a read's column is bound to as its body's facts state it (ReadBinding): a stored table's field resolved to its
	 * source's read, among `body`'s or a query CTE's it reads, through the CTEs' sources it is carried up through
	 * (storedPlace), as the least binding the call holds of that field (held, leastBinding) where it holds one; a class
	 * to what its members' resolutions are together (equalValues): the least the call holds, else each value no binding
	 * of the call names; none where no read of the body it reaches is that source's.
	 */
	const resolved = (body: Body, by: BoundTo | ClassBound): ReadBinding | undefined => {
		if (by.kind === "class") {
			return equalValues(by.members.flatMap((m) => resolved(body, m) ?? []))
		}
		if (by.kind === "union") {
			const each = by.arms.flatMap((arm) => resolved(body, arm) ?? [])
			return each.length < by.arms.length
				? undefined
				: unionBinding(unionRowsOf(body, by.node, by.via), each)
		}
		if (by.kind !== "column") {
			return statedCall(body, by)
		}
		const place = storedPlace(body, by.of.at, by.via)
		if (place === undefined) {
			const outer = enclosingPlace(walk, by.of.at, by.via)
			return outer === undefined
				? undefined
				: {
						kind: "placed",
						statement: position,
						at: { uses: outer.uses, read: outer.read, field: by.field }
					}
		}
		const at = by.field === rowIdentity ? undefined : foundAt(body, by.of.at, by.via)
		const least =
			at === undefined || at.found.kind === "opaque"
				? undefined
				: leastBinding(held(at.body, at.found, by.field).values())
		return least === undefined
			? { kind: "stored", at: { uses: place.uses, read: place.read, field: by.field } }
			: rebasedUnion(least, place.uses)
	}
	/**
	 * The fields of `rel` a read's bound columns are, each with what it is bound to, in `body` (resolved); none for a
	 * binding its body cannot state. A law column, a column of no field, binds under its installed identifier, as a
	 * native key over law columns names it (program/isolation/input.ts nativeKeys, ir/law.ts columnKey): an arbitration
	 * of a selected side's key, a UNIQUE over the law column the selection fills, binds that key whole, and a read at a
	 * law column generated from a field reads its rows at that field (analysis/isolation/borrows.ts fieldBinding), as a
	 * selected key's check reads its rows at `CASE WHEN φ THEN f END = :v`. A read at `ctid = <another read's ctid>`
	 * binds the fields of the row it names too (identifiedFields), the row each member of a class names alike: a field
	 * is bound to what its own column's binding, where one binds it, and each named row's, which it equals all, are
	 * together (equalValues), so a field of a row a query CTE's own rows reach again stands at what the call holds of the
	 * row that started them.
	 */
	const fields = (
		body: Body,
		rel: string,
		bound: ReadonlyArray<Bound>
	): ReadonlyArray<FieldBinding> => {
		const identified = bound.flatMap((b) => identifiedBy(body, rel, b).flatMap(identifiedFields))
		const namedAt = (field: string): ReadonlyArray<ReadBinding> =>
			identified.filter((i) => i.field === field).map((i) => i.by)
		const own = bound.flatMap((b): ReadonlyArray<FieldBinding> => {
			const field = columnField(rel, b.column)
			const by = resolved(body, b.by)
			return field === undefined || by === undefined
				? []
				: [{ field, by: equalValues([by, ...namedAt(field)]) ?? by }]
		})
		const named = [...new Set(identified.map((i) => i.field))].flatMap(
			(field): ReadonlyArray<FieldBinding> => {
				const by = equalValues(namedAt(field))
				return by === undefined || own.some((o) => o.field === field) ? [] : [{ field, by }]
			}
		)
		return [...own, ...named]
	}
	/**
	 * A read's fields at `ctid = <the ctid of a row of the same table another read finds>`, or of a UNION's column of
	 * such reads' (identifiedBy): each field they bind, by its name (identifiedField).
	 */
	const identifiedFields = (named: Identified): ReadonlyArray<FieldBinding> =>
		[...new Set(identifiedReads(named).flatMap((r) => [...namedFields(r.body, r.found)]))]
			.toSorted(compareStrings)
			.map((field) => ({ field, by: identifiedField(named, field) }))
	/**
	 * A field of the row a read's `ctid = <a ctid>` names (Identified): one read's, bound to the least binding the call
	 * holds of it there (held), a parameter's, a context's, an input's or a constant, as the naming read's body reaches
	 * it (rebasedUnion), else to that field of the row the read finds (ReadBinding `stored`, at the read's place); a
	 * UNION's column's, at its rows, each arm's so (unionBinding). The ctid names exactly the row a read found
	 * (PostgreSQL 19 nodeTidscan.c TidListEval, one tuple per TID), so the read reads one such row or none, at that
	 * read's key, its every field that row's.
	 */
	const identifiedField = (named: Identified, field: string): ReadBinding => {
		if (named.kind === "union") {
			const arms = mapArms(named.arms, (arm) => identifiedField(arm, field))
			return unionBinding(named.rows, arms) ?? arms[0]
		}
		const { body, found, place } = named.read
		const least = leastBinding(held(body, found, field).values())
		return least === undefined
			? { kind: "stored", at: { uses: place.uses, read: place.read, field } }
			: rebasedUnion(least, place.uses)
	}
	/** The fields a read binds: its columns' fields, and those of every read its `ctid` names, each so. */
	const namedFields = (body: Body, found: TableFound<Arrival>): ReadonlySet<string> => {
		const named = new Set<string>()
		const seen = new Set<Found>()
		const visit = (at: Body, read: TableFound<Arrival>): void => {
			if (seen.has(read)) {
				return
			}
			seen.add(read)
			const rel = relation(read.table)
			for (const b of boundAt(read)) {
				const field = fieldNamed(rel, b.column)
				if (field !== undefined) {
					named.add(field)
				}
				for (const next of identifiedBy(at, rel, b).flatMap(identifiedReads)) {
					visit(next.body, next.found)
				}
			}
		}
		visit(body, found)
		return named
	}
	/** The relations the statement's DML writes, which a probe of arbitrates. */
	const writes = statement.sinks.flatMap((sink, at) =>
		sink.kind === "write" ? [{ ...sink, at }] : []
	)
	const fills = statement.sinks.flatMap((sink, at) =>
		sink.kind === "fill" ? [{ ...sink, at }] : []
	)
	const written = new Set(writes.map((w) => relation(w.table)))
	/**
	 * What each INSERT of the statement proposes, by the relation it arbitrates: each column it writes bound to the
	 * binding its value carries (Arbitration `values`), where it carries one.
	 */
	const proposals = (rel: string): ReadonlyArray<ReadonlyArray<FieldBinding>> =>
		statement.arbitrations
			.filter((a) => relation(a.table) === rel)
			.map((a) => [...a.values].flatMap(([column, by]) => fields(walk, rel, [{ column, by }])))
	/**
	 * Whether a probe of `rel` binding `bound` probes only rows the statement's own INSERTs of `rel` propose, at no
	 * field binding a value other than the one an INSERT proposes there: then the unique check that decides each
	 * proposed row decides what the probe reads (seals.ts ReadSeal `arbiter`). A probe binding a field to another value
	 * than every INSERT proposes, a negation of another key of the relation the statement inserts, reads rows no
	 * arbitration of it decides, an absence another call's insert can change.
	 */
	const agreesWithProposals = (rel: string, bound: ReadonlyArray<FieldBinding>): boolean => {
		const proposed = proposals(rel)
		return (
			proposed.length === 0 ||
			proposed.some((p) =>
				bound.every((b) => {
					const at = p.find((x) => x.field === b.field)
					return at === undefined || sameBinding(at.by, b.by)
				})
			)
		)
	}
	/**
	 * The law columns of `rel` an arbitration's fields `bound` bind through the field each is generated from
	 * (GeneratedLawColumn): each whose pins state its guard whole (`pinned`), where `bound` binds its field and each pin
	 * at its constant and not the column itself, bound at the field's binding (`columns`), since the rows the read finds,
	 * holding the guard and the field's value, are exactly the rows whose column holds that value; and the pinned fields
	 * (`guards`), but one such column is generated from, which are the guard and no value the INSERT proposes
	 * (agreesWithProposals). An arbitration spelled over the fields a query entry's role holds, no privilege on a law
	 * column among them (write/insert/unique.ts entryUniques), so arbitrates a UNIQUE over the column as one at the
	 * column does.
	 */
	const lawColumnsBound = (
		rel: string,
		bound: ReadonlyArray<FieldBinding>
	): { readonly columns: ReadonlyArray<FieldBinding>; readonly guards: ReadonlySet<string> } => {
		const at = (field: string): ReadBinding | undefined => bound.find((b) => b.field === field)?.by
		const keyed = names.generatedLawColumnsOf(rel).flatMap((g) => {
			const by = at(g.field)
			return g.pinned &&
				by !== undefined &&
				at(g.column) === undefined &&
				g.pins.every((p) => {
					const pin = at(p.field)
					return pin !== undefined && sameBinding(pin, p.constant)
				})
				? [{ field: g.field, column: { field: g.column, by }, pins: g.pins }]
				: []
		})
		return {
			columns: keyed.map((k) => k.column),
			guards: new Set(
				keyed
					.flatMap((k) => k.pins.map((p) => p.field))
					.filter((f) => !keyed.some((k) => k.field === f))
			)
		}
	}
	const readOf = (body: Body, f: Found): Placed => {
		if (f.kind === "opaque") {
			return {
				read: {
					relation: f.relation,
					mode: "negated",
					base: "negated",
					probes: f.probes,
					bound: [],
					columns: []
				},
				feeds: []
			}
		}
		const rel = relation(f.table)
		const bound = fields(body, rel, boundAt(f))
		const law = lawColumnsBound(rel, bound)
		const arbitration =
			f.context.probe?.reader === "role" &&
			written.has(rel) &&
			agreesWithProposals(
				rel,
				bound.filter((b) => !law.guards.has(b.field))
			)
				? f.context.probe.mode
				: undefined
		return {
			read: {
				relation: rel,
				mode: modeOf(f.context, arbitration),
				base: baseOf(arbitration),
				probes: f.context.probes,
				bound: byField(arbitration === undefined ? bound : [...bound, ...law.columns]),
				columns: readColumns(rel, f)
			},
			feeds: f.feeds
		}
	}
	const reads = walk.found.map((f) => readOf(walk, f))
	const unions = new Map<string, object>()
	for (const [setting, by] of statement.stashed) {
		const carried = by === undefined ? undefined : resolved(walk, by)
		statement.carried.set(
			setting,
			carried === undefined
				? undefined
				: laterOf(carried, position, settingCarrier(setting) ?? setting, unions)
		)
	}
	/** Each query CTE walk's reads, read once for every instance of it (Template). */
	const walked = new Map<Template, ReadonlyArray<Placed>>()
	const readsOf = (t: Template): ReadonlyArray<Placed> =>
		walked.getOrInsertComputed(t, () => t.walk.found.map((f) => readOf(t.walk, f)))
	/** Each query CTE walk's read facts, one list every instance of it holds. */
	const stated = new Map<Template, ReadonlyArray<ReadFact>>()
	const readFactsOf = (t: Template): ReadonlyArray<ReadFact> =>
		stated.getOrInsertComputed(t, () => readsOf(t).map((r) => r.read))
	const arbitrations = statement.arbitrations.map((a): ReadFact => {
		const rel = relation(a.table)
		return {
			relation: rel,
			mode: "arbiter",
			base: "arbiter",
			probes: [],
			columns: [],
			bound: byField(
				(a.columns ?? []).flatMap((column) => {
					const proposed = fields(walk, rel, [{ column, by: { kind: "proposed", column } }])
					const value = a.values.get(column)
					const carried = value === undefined ? [] : fields(walk, rel, [{ column, by: value }])
					return carried.length > 0 ? carried : proposed
				})
			)
		}
	})
	/**
	 * The fields an update assigns (WriteFact `sets`), each column a field of `rel` or a law column by its identifier,
	 * as a read binds it (`fields`), with its value's binding resolved in the statement's body, none where the value
	 * binds nothing the body states; a change keyed at the target's columns (KeyedSet) at those columns' fields, as the
	 * body states them, none where it states none; a stored generated column it changes (Regenerated) at its
	 * generation over its inputs' bindings so resolved, none where one resolves to none.
	 */
	const assigned = (
		rel: string,
		sets: ReadonlyMap<string, SetBinding | undefined>
	): ReadonlyArray<FieldAssigned> =>
		[...sets].flatMap(([column, by]): ReadonlyArray<FieldAssigned> => {
			const field = columnField(rel, column)
			if (field === undefined) {
				return []
			}
			if (by?.kind === "keyed") {
				const at = fields(walk, rel, by.at)
				return [{ field, by: isNonEmpty(at) ? { kind: "keyed", at } : { kind: "unbound" } }]
			}
			const binding = by === undefined ? undefined : setBinding(by)
			return [
				{ field, by: binding === undefined ? { kind: "unbound" } : { kind: "bound", binding } }
			]
		})
	/** An assigned value's binding resolved in the statement's body (`assigned`), a regenerated column's inputs each. */
	const setBinding = (by: BoundTo | Regenerated): ReadBinding | undefined => {
		if (by.kind !== "regenerated") {
			return resolved(walk, by)
		}
		const inputs = by.inputs.flatMap(({ field, by: input }) => {
			const binding = resolved(walk, input)
			return binding === undefined ? [] : [{ field, by: binding }]
		})
		return inputs.length < by.inputs.length
			? undefined
			: { kind: "computed", relation: by.relation, field: by.field, inputs }
	}
	/** Where each place of the statement's walk and of each query CTE's walk stands (Standing), by the walk. */
	const standings = new Map<Walked, ReadonlyMap<string, Standing>>()
	/** The statement's own body, and each query CTE's instance's, by its place among the instances (JoinedBody). */
	const statementBody: JoinedBody = {
		walk,
		standing: standingOf(walk),
		placed: reads,
		cte: "statement",
		nested: (use) => use,
		arrival: []
	}
	const bodies = new Map<number, JoinedBody>()
	const instanceBody = (place: number): JoinedBody =>
		bodies.getOrInsertComputed(place, () => {
			const instance = statement.instances[place]
			if (instance === undefined) {
				defect("a use reads an instance of a query CTE its statement made")
			}
			const template = instance.template
			return {
				walk: template.walk,
				standing: standings.getOrInsertComputed(template.walk, () => standingOf(template.walk)),
				placed: readsOf(template),
				cte: place,
				nested: (use) => nestedAt(instance, use),
				arrival: instance.arrival
			}
		})
	/** What the rows each instance's query yields are joined with at its top (joinedAt), by the instance and the sink. */
	const expansions = new TupleMap<readonly [number, number], JoinedClauses>()
	const expanded = (place: number, sink: number): JoinedClauses => {
		const known = expansions.get([place, sink])
		if (known !== undefined) {
			return known
		}
		expansions.set([place, sink], [])
		const clauses = joinedAt(instanceBody(place), "site", "", sink)
		expansions.set([place, sink], clauses)
		return clauses
	}
	/**
	 * What every row `sink` makes through the place `at` of `body` is joined with: each positive read and each positive
	 * read of a carrier standing there whose rows feed it, a clause of its own, a read under two flips of polarity among
	 * them, as a universal's read of a membership is (buildEntryAdmission), which finding nothing for a row of the
	 * universal's input makes the universal false and the sink make nothing; what the rows of the query CTE's instance
	 * each use standing there reads are joined with at its top (`expanded`); and each disjunction standing there, by what
	 * its arms are (disjoined), a universal's clause of no alternative, which holds where its core's input is empty,
	 * dropped. Places feed as their walk names (`own`), the writes and fills it names (Feeds), or as the site that reads
	 * the instance feeds (`site`), whose own closure, the query CTE's top (Opened `site`), joins nothing else.
	 */
	const joinedAt = (
		body: JoinedBody,
		feeding: "own" | "site",
		at: string,
		sink: number
	): JoinedClauses => {
		const feeds = (f: Feeds): boolean =>
			feeding === "own"
				? f !== "site" && f.includes(sink)
				: f === "site" && body.arrival.includes(sink)
		const here = body.standing.get(at) ?? noStanding
		return conjunction([
			...here.reads.flatMap((read): JoinedClauses => {
				const r = body.placed[read]
				return r?.read.mode === "positive" && feeds(r.feeds)
					? [
							[
								{
									with: { kind: "read", at: { cte: body.cte, read } },
									id: `read ${body.cte} ${read}`,
									reads: `read ${r.read.relation}`
								}
							]
						]
					: []
			}),
			...here.carriers.flatMap((i): JoinedClauses => {
				const r = body.walk.carriers[i]
				return r?.mode === "positive" && feeds(r.feeds)
					? [
							[
								{
									with: { kind: "carrier", carrier: r.carrier },
									id: `carrier ${r.carrier}`,
									reads: `carrier ${r.carrier}`
								}
							]
						]
					: []
			}),
			...here.uses.flatMap((u): JoinedClauses => {
				const site = body.walk.sites[u]
				const use = body.walk.uses[u]
				if (site === undefined || use === undefined || !feeds(site.feeds)) {
					return []
				}
				return expanded(body.nested(use.cte), sink)
			}),
			...here.disjunctions.flatMap((d): JoinedClauses => {
				const opened = body.walk.disjunctions[d]
				if (opened === undefined || (feeding === "own" && opened.opened === "site")) {
					return []
				}
				const clauses = disjoined(
					Array.from({ length: opened.arms }, (_, arm) =>
						joinedAt(body, feeding, placeKey({ disjunction: d, arm }), sink)
					)
				)
				return opened.opened === "universal" ? clauses.filter(isNonEmpty) : clauses
			})
		])
	}
	/** What every row `sink` makes is joined with (Joined): what it is joined with at the top of the statement's body
	 * and of each query CTE instance's, where a core of its query fills a carrier (Walk #core), each clause kept. */
	const joinedOf = (sink: number): Joined["joined"] =>
		conjunction([
			...joinedAt(statementBody, "own", "", sink),
			...statement.instances.flatMap((_, place) => joinedAt(instanceBody(place), "own", "", sink))
		]).flatMap((clause) => (isNonEmpty(clause) ? [mapNonEmpty(clause, (a) => a.with)] : []))
	/** A probe's gates, by the places of the writes it gates among the statement's writes. */
	const writePlace = new Map(writes.map((w, i) => [w.at, i]))
	const gatesOf = <Core extends SiteCore>(p: ProbeFact<Core>): ProbeFact<Core> => ({
		...p,
		gates: p.gates.flatMap((g) => writePlace.get(g) ?? [])
	})
	return {
		writes: writes.map((w): WriteFact => ({
			relation: relation(w.table),
			op: w.op,
			keyedBy: w.keyedBy,
			sets: assigned(relation(w.table), w.sets),
			certain: w.certain,
			joined: joinedOf(w.at)
		})),
		fills: fills.map((f): FillFact => ({ carrier: f.carrier, joined: joinedOf(f.at) })),
		reads: [...reads.map((r) => r.read), ...arbitrations],
		stashes: statement.stashed.size > 0,
		probes: walk.probes.map((p) => gatesOf(probeAt(p, []))),
		cores: walk.cores,
		uses: walk.uses,
		ctes: statement.instances.map((instance): CteFacts => ({
			reads: readFactsOf(instance.template),
			probes: instance.template.walk.probes.map((p) => gatesOf(probeAt(p, instance.arrival))),
			cores: instance.template.walk.cores,
			uses: instance.template.walk.uses.map((u) => ({
				...u,
				cte: nestedAt(instance, u.cte)
			})),
			rows: instance.template.rows,
			query: instance.query
		}))
	}
}

/** The place of the instance of the query CTE its walk reads at `place` (Template `nested`), for its arrival. */
const nestedAt = (instance: Instance, place: number): number => {
	const at = instance.nested[place]
	if (at === undefined) {
		defect("an instance resolves every query CTE its walk reads")
	}
	return at
}

/** A body's walk as its facts read it back: every read it found, the place of each stored table's source's read, and
 * the use and walk of each query CTE its sources read (Walk `through`). */
interface Body {
	readonly found: ReadonlyArray<Found>
	readonly places: ReadonlyMap<StoredAt, number>
	readonly through: ReadonlyMap<FromSource, CteThrough>
}

/** A source's read of a query CTE (Walk `through`): its use, by its place in its body's `uses`, and the walk of the
 * instance's query it reads. */
interface CteThrough {
	readonly use: number
	readonly walk: Body
}

/**
 * The place of the read of the stored table's source `at` that a column carried up through the query CTEs' sources
 * `via` is, from `body` (ReadBinding `stored`): the uses it is reached through, and its place in the body they reach; none
 * where no read of that body is that source's.
 */
const storedPlace = (
	body: Body,
	at: StoredAt,
	via: ReadonlyArray<FromSource>
): { readonly uses: ReadonlyArray<number>; readonly read: number } | undefined => {
	const [first, ...rest] = via
	if (first === undefined) {
		const read = body.places.get(at)
		return read === undefined ? undefined : { uses: [], read }
	}
	const hop = body.through.get(first)
	const inner = hop === undefined ? undefined : storedPlace(hop.walk, at, rest)
	return hop === undefined || inner === undefined
		? undefined
		: { uses: [hop.use, ...inner.uses], read: inner.read }
}

/**
 * The read of the stored table's source `at` a column carried up through `via` is, from the statement's own body
 * `statementBody` (storedPlace), found in the first body, by its depth, of those its uses reach: where a query CTE's WITH stands in
 * a body that has the source in scope, its query reads the source's column as an enclosing value (PostgreSQL: a CTE of
 * a subquery may reference the outer query's columns), the column of the row the enclosing body's read finds, which no
 * body the CTE reaches holds. None where no body holds that source's read.
 */
const enclosingPlace = (
	statementBody: Body,
	at: StoredAt,
	via: ReadonlyArray<FromSource>
): { readonly uses: ReadonlyArray<number>; readonly read: number } | undefined => {
	const seen = new Set<Body>([statementBody])
	let level: ReadonlyArray<{ readonly body: Body; readonly uses: ReadonlyArray<number> }> = [
		{ body: statementBody, uses: [] }
	]
	while (isNonEmpty(level)) {
		for (const { body, uses } of level) {
			const place = storedPlace(body, at, via)
			if (place !== undefined) {
				return { uses: [...uses, ...place.uses], read: place.read }
			}
		}
		level = level.flatMap(({ body, uses }) =>
			[...body.through.values()].flatMap((hop) => {
				if (seen.has(hop.walk)) {
					return []
				}
				seen.add(hop.walk)
				return [{ body: hop.walk, uses: [...uses, hop.use] }]
			})
		)
	}
	return undefined
}

/** The read of the stored table's source `at` that a column carried up through the query CTEs' sources `via` is, from
 * `body` (storedPlace): the body that found it, and what it found; none where no read of that body is that source's. */
const foundAt = (
	body: Body,
	at: StoredAt,
	via: ReadonlyArray<FromSource>
): { readonly body: Body; readonly found: Found } | undefined => {
	const [first, ...rest] = via
	if (first === undefined) {
		const read = body.places.get(at)
		const found = read === undefined ? undefined : body.found[read]
		return found === undefined ? undefined : { body, found }
	}
	const hop = body.through.get(first)
	return hop === undefined ? undefined : foundAt(hop.walk, at, rest)
}

/** A read a walk found as its facts state it, and the writes its rows feed as the walk recorded them (Feeds). */
interface Placed {
	readonly read: ReadFact
	readonly feeds: Feeds
}

/** What statementFacts joinedOf reads of a walk, the statement's own or a query CTE's (Walk). */
type Walked = Pick<Walk<"top">, "carriers" | "sites" | "uses" | "disjunctions"> & {
	readonly found: ReadonlyArray<Found>
}

/** What stands at one place of a walk (Context `at`): its reads, its reads of carriers, its uses of query CTEs and its
 * disjunctions, each by its place in the walk's own list. */
interface Standing {
	readonly reads: Array<number>
	readonly carriers: Array<number>
	readonly uses: Array<number>
	readonly disjunctions: Array<number>
}

const noStanding: Standing = { reads: [], carriers: [], uses: [], disjunctions: [] }

/** A place of a walk (Context `at`) as a key: the top of its body, the empty key, or one arm of one disjunction. */
const placeKey = (at: Alternative | undefined): string =>
	at === undefined ? "" : `${at.disjunction} ${at.arm}`

/** What stands at each place of `walk` (Standing), by its key (placeKey). */
const standingOf = (walk: Walked): ReadonlyMap<string, Standing> => {
	const standing = new Map<string, Standing>()
	const at = (place: Alternative | undefined): Standing =>
		standing.getOrInsertComputed(placeKey(place), () => ({
			reads: [],
			carriers: [],
			uses: [],
			disjunctions: []
		}))
	for (const [read, f] of walk.found.entries()) {
		if (f.kind === "table") {
			at(f.context.at).reads.push(read)
		}
	}
	for (const [i, r] of walk.carriers.entries()) {
		at(r.at).carriers.push(i)
	}
	for (const [i, site] of walk.sites.entries()) {
		at(site.at).uses.push(i)
	}
	for (const [i, d] of walk.disjunctions.entries()) {
		at(d.at).disjunctions.push(i)
	}
	return standing
}

/**
 * A body whose places stand among what a sink's rows are joined with (statementFacts joinedOf): the statement's own
 * walk or a query CTE's instance's, by its place in the statement (`cte`, BodyPlace), with what stands at each place of
 * it (Standing), its reads as it places them (Placed), the writes its site feeds (Instance `arrival`), and the instance
 * each query CTE its walk reads resolves to (`nested`): the statement's own, as its uses name it; an instance's, through
 * its nested instances (nestedAt).
 */
interface JoinedBody {
	readonly walk: Walked
	readonly standing: ReadonlyMap<string, Standing>
	readonly placed: ReadonlyArray<Placed>
	readonly cte: BodyPlace
	readonly nested: (use: number) => number
	readonly arrival: ReadonlyArray<number>
}

/**
 * One alternative of a clause of what a sink's rows are joined with (analysis/isolation/facts.ts JoinedWith), as
 * statementFacts joinedOf builds it: its fact, its identity among the statement's reads and carriers (`id`), and what
 * it reads, its read's relation or its carrier (`reads`), which every alternative of a clause kept shares.
 */
interface JoinedAlternative {
	readonly with: JoinedWith
	readonly id: string
	readonly reads: string
}

/** Clauses each of which holds of every row a sink makes through a place (Joined `joined`), one of no alternative of
 * none. */
type JoinedClauses = ReadonlyArray<ReadonlyArray<JoinedAlternative>>

/**
 * `clauses` as one conjunction states them: each clause's alternatives once each, in order, each clause once, and none
 * a shorter clause implies, every alternative of that one an alternative of it.
 */
const conjunction = (clauses: JoinedClauses): JoinedClauses => {
	const distinct = new Map<string, ReadonlyArray<JoinedAlternative>>()
	for (const clause of clauses) {
		const once = [...new Map(clause.map((a) => [a.id, a])).values()]
		distinct.getOrInsert(
			once
				.map((a) => a.id)
				.toSorted(compareStrings)
				.join("\n"),
			once
		)
	}
	const kept = [...distinct.values()]
	return kept.filter((clause) => {
		const ids = new Set(clause.map((a) => a.id))
		return !kept.some((other) => other.length < clause.length && other.every((a) => ids.has(a.id)))
	})
}

/**
 * What a disjunction's rows are joined with, by what each of its arms' rows are (`arms`): for each choice of one clause
 * of each arm, a clause of their alternatives, kept where they all read one relation or are one carrier's rows, as a
 * clause of two joins no group and no carrier (Joined); nothing where an arm is joined with nothing.
 */
const disjoined = (arms: ReadonlyArray<JoinedClauses>): JoinedClauses =>
	arms.some((arm) => arm.length === 0)
		? []
		: arms.reduce<JoinedClauses>(
				(product, arm) =>
					conjunction(
						product.flatMap((clause) =>
							arm.flatMap((other) => {
								const merged = [...clause, ...other]
								return merged.every((a) => a.reads === merged[0]?.reads) ? [merged] : []
							})
						)
					),
				[[]]
			)

/** A probe a walk recorded (WalkProbe) as its body's facts state it, arriving from a site feeding `arrival`. */
const probeAt = <Core extends SiteCore>(
	p: WalkProbe<Core>,
	arrival: ReadonlyArray<number>
): ProbeFact<Core> => ({ gates: fedAt(p.gates, arrival), core: p.core, chain: p.chain })

/**
 * The facts of one change member's flight (analysis/isolation/facts.ts MemberFacts), read from its statements in the
 * order they run: what each writes, with the reads each written row is positively joined with, and what each reads.
 *
 * - A read's mode: `probe` for a table an EXISTS of the statement's own text, or an insert's probe at its key, probes
 *   that its statement writes, at no field bound otherwise than its INSERTs propose there; `arbiter` for an ON
 *   CONFLICT, an INSERT's own arbitration and a MERGE's NOT MATCHED; else `negated` where its rows reach the
 *   statement by their absence (NOT EXISTS, NOT IN, EXCEPT's later arms, NOT) or either way (a predicate in a value or
 *   a branch, a NOT MATCHED BY SOURCE's source, a schema function no names clear); else `counted` beneath a scalar or
 *   ARRAY subquery or a core that counts; else `positive`. A core counts nothing by a carrier's fill (carrierFill) or
 *   by the count(*) of the statement's own output (#output, countsItsRows): a counted insert's arm
 *   (write/program/counted.ts) reads its rows as the arm that returned them did.
 * - A write's read of a stored table driven by its rows (a `probe` source) is a read of that table under its own
 *   conditions alone, each probed column equal to its value and the filter's conjuncts, read where it stands: a probe
 *   is a source every row of its core comes through.
 * - A carrier's read is the call's own rows, its columns' arrays read from the transaction's settings
 *   (write/carriers/carriers.ts carrierRead), each column carrying what the column its last fill in an earlier
 *   statement aggregated carries there, where the call holds it by itself (Statement `settings`): a carrier of an
 *   input's rows keyed by the input's field binds a read at that key as the input does. A carrier whose last fill aggregated a core that yields no row whatever the tables hold (rowlessFrom) holds
 *   none: a read of it yields none (Statement `emptyCarriers`, emptySource), so the judge reads the flight as its
 *   lowering folded it, a region proved empty in one statement empty in every statement that reads it.
 * - A data-modifying statement that changes no row whatever the tables hold (changesNoRow) states no write and no read:
 *   an INSERT of a query that yields none, an UPDATE or a DELETE whose target and sources yield none. A table no relation is read as `?"schema"."name"`, a
 *   schema function no names clear as `?function:"schema"."name"`, and a statement that is no DML, carrier, ANALYZE or
 *   transaction control as `?statement:<kind>`: the certifier refuses each as a relation
 *   it states no fact of. Each object is named as the printer quotes it (sql/print.ts printObjectName), so two names are
 *   one text only where they are one name, as `?schema.name` would be for `"a.b"."c"` and `"a"."b.c"`, and the
 *   refusal shows it as SQL spells it.
 * - A table read's group is the fields its core's conditions bind (analysis/isolation/facts.ts ReadBinding), the
 *   enclosing cores' included: to a parameter; to a column of a source in scope that is the call's own, the binding it
 *   carries there, a context's field, a relation input's or one its query carries, else the column itself; or, where
 *   no such binding binds the field, to a column of another stored table's source of the same body, the field of the
 *   row that source's read finds. An ON CONFLICT's is its conflict columns', each bound to what its proposed value
 *   carries, else to EXCLUDED's.
 * - A derived table that only renames a relation's columns (projectionOf) reads that relation where it stands, keyed by
 *   the conditions of the core that reads it, through the renaming. A derived table whose rows are its cores' rows, through a
 *   UNION's arms, a DISTINCT and an OFFSET of 0 (filtersThrough, coreFiltered), carries each equality over its columns
 *   into each such core (pushedInto), level by level, so a group binds through every such layer, a view's union of rules
 *   among them; any other derived table's reads are keyed by its own conditions alone.
 * - A placeholder binds by what the caller's `slots` says fills it (SlotFill): a declared scalar parameter by its name,
 *   so two placeholders of one parameter, in one statement or two, bind one value; an array of a relation input, read
 *   by an arrays source, binds each read bound to that source's column to the input's field.
 * - Every flip of polarity and every count opens a probe, gating the writes its place feeds; each read lists the probes
 *   of its body it stands beneath and its base mode, the certifier's to judge (analysis/isolation/certify.ts
 *   reachesOf).
 * - A query CTE is read where a source names it, with that source's polarity, count and writes, through one instance
 *   of it for each such arrival (Statement.instance): its query walked once, its reads, probes and cores the
 *   instance's, and each source naming it a use of the instance with the probes and the core it stands in
 *   (analysis/isolation/facts.ts CteFacts, CteUse). A probe its query opens outside every core of its own stands in
 *   the core of each site that reads it (SiteCore `site`). A data-modifying CTE runs once, where it is defined.
 * - Each core's row sources are the sources every row of it comes through: each FROM source, joined inner or
 *   crosswise, a table's read, a probe's, a derived table's query by its one core or by a UNION's arms, and a CTE's
 *   rows through its use; none past a LATERAL source, an INTERSECT, an EXCEPT, the call's own rows of a data-modifying
 *   or a recursive CTE, or a core aggregating with no GROUP BY. A row source is reached by these steps alone, so no
 *   other row path can be stated.
 * - A write's rows are fed by the positive reads beneath it: an INSERT's source, an UPDATE's or a DELETE's target and
 *   FROM, a MERGE's source and target, and the query CTEs any of them read. A read under two flips of polarity is
 *   positive and feeds it too, as a universal's read of a membership does, `NOT EXISTS (SELECT FROM <input> y WHERE NOT
 *   member(y))` (write/entry/precheck.ts buildEntryAdmission): where it finds nothing for a row of the input, the
 *   universal is false and the write makes nothing.
 * - What the role's installation runs where a statement reaches it is read where it stands, as its owner (Reader), whose
 *   reads no row policy holds: a read of the role's view of a query entry as the view's definition under the read's
 *   conditions (ExtractNames `definitionOf`), a call of a filter function as its body at its arguments (`callOf`), and a
 *   read of a table the role's own row policy narrows under the policy's predicate as a condition of the read, its USING
 *   (`policyOf`). A policy's WITH CHECK, and its USING over the row an INSERT's ON CONFLICT or RETURNING meets, refuse a
 *   row and keep none from the statement, so no fact states them.
 */
export const memberFacts = (
	name: string,
	statements: NonEmptyReadonlyArray<SqlStatement>,
	names: ExtractNames,
	slots: (statement: number, n: number) => SlotFill
): MemberFacts => {
	const settings = new Map<string, CallBinding>()
	const empty = new Set<string>()
	return {
		name,
		statements: mapNonEmpty(statements, (s, i) => {
			const statement = new Statement(names, (n) => slots(i, n), new Map(settings), new Set(empty))
			const facts = statementFacts(s, statement, i)
			for (const [setting, by] of statement.carried) {
				if (by === undefined) {
					settings.delete(setting)
				} else {
					settings.set(setting, by)
				}
			}
			for (const [carrier, from] of statement.fills) {
				if (from === "no row") {
					empty.add(carrier)
				} else {
					empty.delete(carrier)
				}
			}
			return facts
		})
	}
}
