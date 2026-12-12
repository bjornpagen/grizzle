import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawId } from "#compiler/core/ids.ts"
import { factEq, typedEq } from "#compiler/ir/compare.ts"
import type { Stamped } from "#compiler/ir/instant.ts"
import { fieldNames, type LawField, type RelationInfo } from "#compiler/ir/law.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import { namesOrUnit } from "#compiler/runtime/lower/tree.ts"
import { noReadAfterInsert } from "#compiler/sql/after-insert.ts"
import type {
	Cte,
	Expr,
	FromItem,
	Insert,
	OnConflict,
	OperandSelect,
	Select,
	SetCore,
	StatementText,
	Target
} from "#compiler/sql/ast.ts"
import { selectColumns } from "#compiler/sql/ast.ts"
import { internal, namedBody } from "#compiler/sql/naming.ts"

import {
	and,
	asc,
	col,
	continuedAll,
	cte,
	cteRef,
	eq,
	join,
	lit,
	not,
	notExists,
	provedCore,
	provedSelect,
	select,
	simpleSelect,
	target,
	targetAs,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import { type FieldColumns, fieldColumns } from "#compiler/write/defined.ts"
import { arbiterLaw, type WrittenRelation } from "#compiler/write/frontend/compile.ts"
import {
	inputGuarantees,
	inputFamily,
	inputNeeds,
	inputStated,
	inputSharing,
	keyGeneratedRead,
	keyUniqueBy,
	noSharedKey,
	readInput,
	sameKeyCte,
	uncarriedKeyGenerations,
	type WriteInput
} from "#compiler/write/insert/input.ts"
import { stampedInput } from "#compiler/write/insert/stamp.ts"

import {
	buildStatement,
	type InsertOf,
	type InsertResult,
	type InsertVariant,
	keyFirst,
	keyOrderedSource,
	type ModifyingStatement,
	arbitrationOf,
	proposalOf,
	type PutPayload,
	requestedValue,
	returnedColumn,
	returnedRows,
	type Returning,
	type WriteContext,
	type StatementWriting,
	writtenFields,
	factHeading
} from "#compiler/write/insert/statement.ts"

import { writtenSublink } from "#compiler/sql/written.ts"
import {
	arbiterPairs,
	buildProbe,
	ownRefusal,
	type ArbiterPairs,
	type Probed,
	type ProbeSql,
	type Requested,
	unnormalized,
	unseenAt
} from "#compiler/write/insert/unique.ts"
import { atFields, atObject, type ProbeAccess, probeKey, storedAt } from "#compiler/write/probe.ts"
import {
	type ArmRefusal,
	type RefusedValue,
	refusalRank,
	type SourcedArm,
	sourcedRefusalGuard
} from "#compiler/write/refusal.ts"

/** An insert's spec. The statement meets its relation's unique objects (`relationUniques`): it probes those besides the
 * arbiter. A conflict witness and a same-key pair raise the law of the relation's primary key, the arbiter's. */
type InsertSpec = {
	readonly relation: WrittenRelation
	readonly input: WriteInput
} & (
	| {
			/** An insertion, proposing as its relation's insertion does (statement.ts proposalOf). */
			readonly of: "insert"
			/** The instant fields its rows leave out, each stamped by its clock (write/insert/stamp.ts); none for an insert
			 * that states every one. */
			readonly stamps: ReadonlyArray<Stamped>
	  }
	| {
			/** A put's insert half, which states every instant. Its conflict witness is a concurrent commit at the key
			 * after the put's earlier statements, its deletion or a family owner's UPDATE, or after its own snapshot, which
			 * raises PutTargetConflict; a same-key pair still raises the key law. */
			readonly of: "put"
			/** What it finds stored at a requested key, by its put's target (statement.ts PutPayload). */
			readonly half: PutPayload
	  }
)

/** Where an insert raises its probe's refusal (see `buildInsert`): nowhere, when it probes nothing; or as one of its
 * verdict rows, marked by its branch (unique.ts ProbeSql `branch`). */
type ProbeRaise =
	| { readonly kind: "none" }
	| { readonly kind: "verdict"; readonly probe: ProbeSql; readonly marker: string }

/** An insert's variant, by the relation's shape and what its facts state, with what it reads of the shape: the payload
 * a met row is compared with its request at, a protocol insert's every stated field beside the key, a range key's every
 * stated field, its key's among them, since the stored row it meets overlaps the request's range and repeats it only
 * where the two are equal. */
type InsertShape =
	| { readonly variant: "pureSet" }
	| { readonly variant: "rangeKey"; readonly payload: NonEmptyReadonlyArray<LawField> }
	| { readonly variant: "protocol"; readonly payload: NonEmptyReadonlyArray<LawField> }

/** The shape of an insert of complete facts that state `stated` (input.ts inputStated): its payload is every field they
 * state beside the key, in heading order, the caller's (frontend/targets.ts payloadOf) and a nested owner's sequences'
 * counts and ends, which its facts state with the members they nest; a pure set where they state none. */
const insertShape = (relation: RelationInfo, stated: Heading): InsertShape => {
	const states = (f: LawField): boolean => stated.some((c) => c.name === f.name)
	const key = relation.primary
	if (key.kind === "range") {
		const [first, ...rest] = relation.primary.fields
		return {
			variant: "rangeKey",
			payload: [
				first,
				...rest,
				...relation.heading.filter((f) => !relation.primary.fields.includes(f) && states(f))
			]
		}
	}
	const payload = relation.heading.filter((f) => !relation.primary.fields.includes(f) && states(f))
	return isNonEmpty(payload) ? { variant: "protocol", payload } : { variant: "pureSet" }
}

/**
 * Whether an insert realizing `of` writes a met side, the stored facts its insertion met and did not refuse
 * (`delta.met`): an insertion, whatever its relation's key; a put's insert half meets only its own unchanged or a
 * concurrent change. The insert statement's Returning is read from it; the plan states the same of its ops
 * (write/schedule/plan.ts opSides: an insertion's sides are added and met, a put's insert half's added).
 */
const writesMet = (of: InsertOf): boolean => of === "insert"

/**
 * The verdict of a stored fact an insert meets at its arbiter key that differs from the requested fact at a field it
 * states, by its relation and the action it realizes: an insertion into a raced relation (ir/law.ts Inserts `race`)
 * meets it, the row its key's first insertion holds; any other insertion's is the arbiter key law's conflict witness,
 * which refuses the write; and a put's insert half's a concurrent commit at the key after its deletion,
 * PutTargetConflict, raced or not, since a put asserts its row.
 */
const occupantVerdict = (insert: {
	readonly relation: WrittenRelation
	readonly of: InsertOf
}): "met" | "conflict" | "change" =>
	insert.of === "put" ? "change" : insert.relation.inserts === "race" ? "met" : "conflict"

/**
 * Where a requested fact, read at `requested`, meets the stored rows of `relation` at its arbiter, the primary key: at a
 * scalar key, each key field bound (probe.ts atFields); at a range key, each scalar field bound and the range
 * overlapping the request's, the exclusion constraint's own test (probe.ts atObject), every stored row it overlaps.
 */
const arbiterAccess = (
	w: WriteContext,
	relation: WrittenRelation,
	requested: (f: LawField) => Expr
): ProbeAccess =>
	relation.uniques.arbiter.kind === "range"
		? atObject(w, relation.name, relation.uniques.arbiter, requested)
		: atFields(w, relation.name, relation.primary.fields, requested)

/**
 * The value the query `q` delivers at its output `column` in every row where it is a placeholder through casts alone,
 * read through the derived tables of its FROM list (each output a cast of a placeholder, or of a column of a derived
 * table whose query delivers one so): that expression, the casts composed over the placeholder. None where any other
 * expression stands there, or `q` is no plain core.
 */
const placedValue = (q: OperandSelect, column: string): Expr | undefined => {
	if (q.body.kind !== "core") {
		return undefined
	}
	const from = q.body.from
	/** `e` with the column a cast chain ends in read through its derived table, where it delivers a placed value. */
	const placed = (e: Expr): Expr | undefined => {
		if (e.kind === "param") {
			return e
		}
		if (e.kind === "cast") {
			const inner = placed(e.expr)
			return inner === undefined ? undefined : { ...e, expr: inner }
		}
		if (e.kind !== "column") {
			return undefined
		}
		const derived = from.find((item) => item.kind === "derived" && item.alias === e.table)
		return derived?.kind === "derived" ? placedValue(derived.query, e.column) : undefined
	}
	const output = q.body.targets.at(selectColumns(q).indexOf(column))
	return output === undefined ? undefined : placed(output.expr)
}

/** A stored row of `relation` meets the requested fact at its arbiter (`arbiterAccess`) equal to it at every field of
 * `repeats`: EXISTS over the probe of `relation` there, the fields checked over the row it reaches (probe.ts
 * storedAt). */
const storedRepeat = (
	w: WriteContext,
	relation: WrittenRelation,
	requested: (f: LawField) => Expr,
	repeats: ReadonlyArray<LawField>
): Expr =>
	storedAt(
		w,
		relation.name,
		arbiterAccess(w, relation, requested),
		repeats.map((f) => ({
			column: w.names.column(relation.name, f.name),
			value: requested(f),
			type: f.type
		})),
		"arbiter"
	)

/**
 * How an insert withholds the requests its INSERT never proposes (statement.ts Proposal), each arm carrying exactly what
 * its verdicts read: `unrepeated`, its exact repeats, each the request itself, which the INSERT's source probes for and
 * its verdicts read as every request the INSERT returned no row for; `unstored`, each request a visible stored row holds
 * the key of, beside that row, in a CTE of its own (`cte`) the INSERT's source reads whole before it inserts, so the
 * statement reads the relation at its requested keys once and never after its INSERT: each request's value read off
 * it (`request`), and each field of the stored row (`stored`).
 */
/**
 * What an insert's INSERT returns beside each row, by its arbitration (statement.ts Arbitration): `inserted`, under a
 * plain INSERT, which meets no row, so every row it returns is one it inserted and the verdict reads it alone; or
 * `insertedOrMet`, under ON CONFLICT DO SELECT, each row inserted or met, told apart by `marked`, so the verdict reads
 * each beside its request.
 */
type Returned =
	| {
			readonly kind: "inserted"
			readonly onConflict: Extract<OnConflict, { readonly kind: "none" }>
	  }
	| {
			readonly kind: "insertedOrMet"
			readonly onConflict: Extract<OnConflict, { readonly kind: "columns" }>
			readonly marked: Expr
	  }

type Withholding =
	| { readonly kind: "unrepeated" }
	| {
			readonly kind: "unstored"
			readonly cte: Cte
			readonly request: (f: LawField) => Expr
			readonly stored: (f: LawField) => Expr
	  }

/**
 * What a verdict row of an arbitrated insert is (see `buildInsert`), by its class, the verdict column's value: a fact
 * the INSERT inserted; a stored fact it met and did not refuse, an insertion's met side; the arbiter key law's conflict
 * witness; a concurrent change on a put's insert half; or a row a marker of its own raises, a same-key pair's or the
 * probe's, which no class arm and no side reads.
 */
const verdictClass = {
	inserted: 0,
	met: 1,
	conflict: 2,
	change: 3,
	raised: -2
} as const

/**
 * How an insert's INSERT meets the stored rows its requested facts conflict with: ON CONFLICT at its arbiter's scalar
 * key DO SELECT, with no WHERE, so RETURNING yields each stored row the arbiter met, an exact repeat, a conflict or a
 * race's occupant, beside each row the INSERT inserted, told apart by `old`: PostgreSQL 19 returns the existing row as
 * OLD for a DO SELECT row and an all-NULL OLD for an inserted one (nodeModifyTable.c ExecOnConflictSelect and
 * ExecInsert's ExecProcessReturning). The unique pre-check waits for an occupant's writer, and ExecOnConflictSelect
 * fetches the occupant under SnapshotAny; at READ COMMITTED it checks no visibility (ExecCheckTupleVisible), so it
 * returns a row committed after the statement's snapshot, on the first try. Every other unique object is probed under
 * the statement's snapshot (unique.ts buildProbe).
 */
/** The fields a met row is compared with its request at (`metClass`): none for a pure set, whose key is the whole fact;
 * the payload for the protocol and for a range key (InsertShape). */
const payloadOf = (shape: InsertShape): ReadonlyArray<LawField> => {
	switch (shape.variant) {
		case "pureSet":
			return []
		case "protocol":
		case "rangeKey":
			return shape.payload
	}
}

/** The same-key check reports the least key that occurs twice, so the witness never depends on the plan.
 *
 * The probe's refusal: the requested fact, the verdict class `raised`, and its branch.
 *
 * The insert protocol and its variants.
 *
 * Set insertion is one statement. For an enumerated member of Task(id, account, kind) keyed by id:
 *
 *   WITH "r1"("c1", "c2", "c3") AS (
 *     SELECT "r0"."c1", "r0"."c2", "r0"."c3" FROM (SELECT pg_catalog.unnest($1::uuid[]) AS "c1", ...) AS "r0"
 *   ),
 *   "r2" AS (
 *     INSERT INTO "work"."task" AS "r3" ("id", "account", "kind")
 *     SELECT "r1"."c1", "r1"."c2", "r1"."c3" FROM "r1"
 *     WHERE NOT EXISTS (SELECT 1 FROM "work"."task" AS "r9" WHERE "r9"."id" = "r1"."c1"
 *       AND ("r9"."account", "r9"."kind") = ("r1"."c2", "r1"."c3")) ORDER BY "r1"."c1"
 *     ON CONFLICT ("id") DO SELECT
 *     RETURNING "r3"."id" AS "c4", "r3"."account" AS "c5", "r3"."kind" AS "c6", (old."id" = new."id") IS TRUE AS "c7"
 *   ),
 *   "r5"("c4", "c5", "c6", "c8") AS MATERIALIZED (
 *     SELECT "r2"."c4", "r2"."c5", "r2"."c6",
 *            CASE WHEN NOT "r2"."c7" THEN 0 WHEN ("r2"."c5", "r2"."c6") = ("r1"."c2", "r1"."c3") THEN 1 ELSE 2 END
 *     FROM "r2" JOIN "r1" ON "r1"."c1" = "r2"."c4"
 *     UNION ALL
 *     SELECT "r9"."id", "r9"."account", "r9"."kind", 1
 *     FROM "r1" JOIN "work"."task" AS "r9" ON "r9"."id" = "r1"."c1"
 *     WHERE ("r9"."account", "r9"."kind") = ("r1"."c2", "r1"."c3")
 *   ),
 *   "r6"(...) AS (<the refusals among r5's rows>)
 *   SELECT "r5"."c4"::text AS "c4", ... FROM "r5" WHERE NOT EXISTS (SELECT 1 FROM "r6" WHERE "work"."__refuse"(...))
 *     AND "r5"."c8" = 0
 *
 * The INSERT proposes every requested fact but its exact repeats, each one a stored row equals at its key and at every
 * field it states under the statement's snapshot (statement.ts Proposal `unrepeated`, `repeats`), since PostgreSQL
 * computes a proposed row's generated columns and judges it by every CHECK before its arbiter meets the key: an exact
 * repeat costs the probe at its key and the comparison with its row, never a generated column or a CHECK, and a request
 * that differs from its stored row is judged by every CHECK as it would be were none stored. Each stored fact a request
 * repeats is a verdict row of its own, met, read from the requested facts, `FROM r1 JOIN <relation> s ON s.<key> =
 * r1.<key>`, so each request probes the key and no insertion scans the relation (`withheld`). RETURNING
 * yields every row the INSERT inserted and every stored row its arbiter met, one committed after the snapshot, c7
 * false on an inserted row, whose OLD is all NULL, and true on a met one, whose OLD is the stored row. These are the
 * verdict rows, each of one class (`verdictClass`): an inserted fact; a met fact equal to the request at every field it
 * states (`payloadOf`), an exact repeat; or one that differs there, which `occupantVerdict` judges: an insertion's
 * conflict witness at an occupied key, which raises the key law, witnessed by the key the request states, which each
 * verdict row carries beside the fact (`requestedKey`); a put's insert half's concurrent change. A verdict
 * row that refuses the write is never returned: the statement raises it through the installation's refusal function, so
 * PostgreSQL aborts the transaction. The statement's own rows are the facts it inserted (class `inserted`), which its
 * outcome and counts read, and its Returning reads them as the added side and an insertion's met rows as the met side
 * (`writesMet`), so no reader of its rows takes a fact it met for one it made: the verdict CTE is the one reader of
 * RETURNING and the withheld rows. The outermost SELECT casts its columns to text. Into a role's query entry every
 * arbiter key an insert meets has a key probe in the entry's precheck (insert/unique.ts RelationUniques.probes), which
 * the borrow rules read as this arbitration asked first (program/isolation/extract.ts CallReads `nothing`). The
 * precheck refuses, on its key's law, a fact outside the entry at a requested key that its snapshot holds, so the
 * INSERT meets no fact the precheck did not read but one committed after the precheck's snapshot, which no NOT EXISTS
 * under row security sees either: row security refuses the DO SELECT that reaches it with a 42501, which the adapter
 * reads as the key law's refusal the precheck gives that fact (packages/grizzle/src/adapter/outcomes
 * hiddenOccupantAt). The variant is chosen by relation and member shape alone (`shapeOf`), the payload being every
 * field the facts state beside the key (input.ts inputStated): the caller's, and a nested owner's sequences' counts and
 * ends, which its facts state with the members they nest, so an owner inserted again with another sequence differs:
 *
 * - Facts with a payload: ON CONFLICT (the key) DO SELECT, as above, into a relation under no unit (statement.ts
 *   Arbitration `speculative`). A raced relation's (ir/law.ts Inserts `race`) withholds its exact repeats the same way,
 *   and its DO SELECT returns any other occupant, met whatever it holds.
 * - Into a relation under a unit (Arbitration `plain`), which every insertion borrows exclusively at the key: no ON
 *   CONFLICT, and every request a visible stored row holds the key of withheld (statement.ts Proposal `unstored`),
 *   that row read by the probe at its key and classed as DO SELECT would have classed it, so the INSERT writes one
 *   heap record per row, no speculative token, no pre-check of the arbiter index and no HEAP_CONFIRM; a row a writer
 *   outside every borrow commits at the key after the snapshot raises 23505, an unseen occupant.
 * - A family owner, and a put's insert half, withhold every request a stored row holds the key of (statement.ts
 *   Proposal `unstored`), each stored row there classed against its request at every field it states (`withheld`): an
 *   owner proposed again would meet a CHECK over a count or an end its proposal carries at its start. For a put's insert
 *   half, the row at a requested key is the one the put's UPDATE wrote or its deletion kept, or, where its stratum's
 *   family additions write its payload (statement.ts PutPayload `recount`), the row as the stratum found it, its own
 *   unchanged either way.
 * - Pure sets, whose facts state their key alone: ON CONFLICT (every key column) DO SELECT, every row it met or withheld
 *   an exact repeat.
 * - Carriers and described members, which nobody normalized on the host, read SELECT DISTINCT over the input and gate
 *   the INSERT with a same-key check in the same statement:
 *
 *     r4("c9") AS (SELECT "r1"."c1" FROM "r1" GROUP BY "r1"."c1" HAVING count(*) > 1 ORDER BY "r1"."c1" LIMIT 1),
 *     ... SELECT ... FROM "r1" WHERE NOT EXISTS (SELECT 1 FROM "r4") ORDER BY "r1"."c1" ON CONFLICT ...
 *     SELECT ..., false AS "c10" FROM "r2" JOIN "r1" ON ... UNION ALL SELECT "r4"."c9", -2, true FROM "r4"
 *
 *   Two input facts at one key with different payloads leave one such key in r4, the INSERT inserts nothing, and the
 *   only verdict row is that key with c10 true: a same-key conflict within the ChangeSet, which raises the key law on a
 *   put's insert half too. Either step is elided where the input's proof says it is distinct or unique
 *   on the primary key; a pure set needs no same-key check, its key being the whole fact.
 *
 * - Every unique object of the relation besides the arbiter is probed in the same statement, after the
 *   same-key check, and so is a range arbiter, for its pairs alone: a visible occupant, or a pair within an input the
 *   host did not refuse, gates the INSERT the same way and is one more UNION ALL arm of the verdict rows, the requested
 *   fact with its probe branch c11 (0, no branch, on every other row), which raises that object's law; a 23505 or 23P01
 *   the INSERT still raises there is an unseen occupant, a TransientFailure. A probed statement returns complete facts,
 *   which the witness reads from.
 *
 * ORDER BY the primary key under the fixed collation makes concurrent inserters take new-key locks in one order.
 * Every input value is cast to its column's type where it is not already of that type
 * (`writeValue`), and the cast is inside the input CTE r1, so r1 holds the facts as they are written: a
 * member column typed only compatibly with its field, such as numeric(12,4) into numeric(10,2), can change value under
 * the cast, and SELECT DISTINCT, the same-key check, the ORDER BY and the verdict's comparison all compare
 * the written facts, never the member's values before the cast. The outer SELECT returns the complete fact, which a
 * read-back of delta.added and the netting of deltas and counts across strata need; a same-key verdict row carries the
 * input's facts at that key, so no column is ever manufactured. A met row is the stored fact itself, as RETURNING or
 * the met read delivers it, never the request it repeats; a withheld one's fields its probe equates with the request
 * (its scalar key, a range key's compared fields) read off the request, the written values the stored row equals
 * there, so a reader of the verdict rows reads their key at the call's own values.
 *
 * A primary key containing a range field is an exclusion constraint, which arbiter inference skips, so ON CONFLICT over
 * its columns fails with 42P10, and PostgreSQL accepts it as an arbiter only by name and only for DO NOTHING, which
 * tells no requested fact it met from one it made. An insertion into it, and a put's insert half, propose only the
 * requested facts no stored row overlaps at the key (statement.ts Proposal `unstored`), with no ON CONFLICT, and each
 * stored row a request overlaps is a verdict row of its own, read by the probe at the key, its range overlapping the
 * request's (`arbiterAccess`): an exact repeat, a put's unchanged, where it equals the request at every field the
 * request states, its key's among them, else the key law's conflict witness, or a put's concurrent change. That
 * conflict is witnessed by the request's key, the one the caller submitted, never the stored row's, whose range
 * overlaps the request's and may differ from it. Under a
 * unit, the statement's snapshot holds every committed row at the key: the write borrows the relation's unit
 * exclusively at the key before its first statement, as every other writer of the unit does
 * (analysis/isolation/borrows.ts). Outside every unit, as from a writer outside every borrow, a row another call
 * commits at the key after the snapshot raises the exclusion constraint's 23P01, in flight once it commits, an unseen
 * occupant (InsertResult `unseen`): the call run again reads it, a repeat or the key law's conflict. Stored
 * rows hold no two overlapping ranges at a key, so a request overlapping several equals none of them, and the probe's
 * one row decides it. Two requests of one input whose ranges overlap at one scalar key are no stored row's, and an
 * INSERT proposing both would meet the second at the exclusion constraint, a 23P01 read as a later commit: the host
 * refuses such a pair before any SQL where it holds every field the key reads (normalize.ts hostPaired), and the probe
 * refuses every other, a carrier's or a described member's among them, by the key's law (`arbiterChecks`).
 *
 * A vector field compares through the extension's qualified operator, and a row comparison that holds one, such as the
 * verdict's comparison over a vector payload, is spelled column by column: PostgreSQL resolves each column
 * operator by name through the search_path, and no login's search_path holds the extension schema. */
export const buildInsert = <T extends StatementText>(
	w: StatementWriting<T>,
	spec: InsertSpec
): ModifyingStatement<InsertResult, T> => {
	const { relation, input } = spec
	const at = `insert ${relation.name}`
	const shape = insertShape(relation, inputStated(input))
	const variant: InsertVariant = shape.variant
	const guarantees = inputGuarantees(input)
	const sameKeyCheck = variant === "protocol" && !keyUniqueBy(guarantees.keyUnique)
	const written = writtenFields(relation)
	const proposes = spec.of === "insert" ? proposalOf(relation) : "unstored"
	const stamps = spec.of === "insert" ? spec.stamps : []
	const payload = payloadOf(shape)
	const meets = writesMet(spec.of)
	/** The fields at which a stored row must equal a request for the INSERT to withhold it (statement.ts Proposal): an
	 * exact repeat's, every field of the payload; none where it withholds every request a stored row holds the key of. */
	const repeats: ReadonlyArray<LawField> = proposes === "unrepeated" ? payload : []
	/** The class of a stored fact the insert meets at its arbiter key that differs from the request at a stated field
	 * (`occupantVerdict`). */
	const occupant = occupantVerdict(spec)
	const differing = verdictClass[occupant]
	/** The written fields the input carries, which the insert reads from it, the ones its facts state and the ones its
	 * families draw that its slot carries (input.ts RelationInput), and the rest, each written at its start: a fresh
	 * owner's counts and ends, which a nesting's input and an owner's plain insert carry and no other input does. */
	const carried = [...inputStated(input), ...inputFamily(input)]
	const carries = (f: LawField): boolean => carried.some((c) => c.name === f.name)
	/** The fields the rows leave out that a stamp fills (ir/instant.ts Stamp): an instant, a place, and a field of the
	 * call's computed record, a key generation over computed fields among them, which the insert reads beside the
	 * carried ones from the stamped input (write/insert/stamp.ts). */
	const stamped = (f: LawField): boolean => stamps.some((s) => s.field.name === f.name)
	/** The key generations the input leaves out and no stamp fills, which its read computes over the fields it carries
	 * (input.ts keyGeneratedRead), so the insert reads each fact's whole key: a key generation over computed fields is
	 * the call's value, its record's (ir/instant.ts Computed), stamped as they are. */
	const generations = uncarriedKeyGenerations(
		relation,
		written.filter((f) => carries(f) || stamped(f))
	)
	const fields = written.filter((f) => carries(f) || stamped(f) || generations.includes(f))
	/** The written fields the input holds no value of, each written at its start, the value a requested fact holds there
	 * (statement.ts requestedValue). */
	const unread = written.filter((f) => !fields.includes(f))
	const all = keyFirst(relation)
	/** The key the insert meets stored facts at and the law a conflict there raises, its arbiter's: the primary key's. */
	const pk = relation.primary.fields
	const pkLaw = arbiterLaw(relation)
	/** Every comparison is at its field's type: a vector, in the payload or in a small key, compares through the
	 * extension's qualified operator, which a bare or row comparison would resolve through the search_path. */
	const same = (f: LawField, a: Expr, b: Expr): Expr => typedEq(f.type, a, b, w.names)
	const integer = (n: number): Expr => lit.int(n, types.integer)
	const arbiter = relation.uniques.arbiter
	/** A range arbiter's pairs within the input, two requests at one scalar key whose ranges overlap, where nobody else
	 * refuses them: an input no host normalized, and one whose arbiter reads a field the host does not hold
	 * (`arbiterPairs`). Its INSERT has no ON CONFLICT, so such a pair proposed whole would meet its own row at the
	 * exclusion constraint, a 23P01 `unseen` reads as a concurrent commit; the probe refuses it by the key's law, an
	 * insertion's naming the request no stored row repeats. */
	const pairs: ArbiterPairs =
		arbiter.kind === "range" && (input.kind !== "relation" || arbiterPairs(arbiter) === "statement")
			? spec.of === "insert" && shape.variant === "rangeKey"
				? { kind: "requestedAnew", repeatsAt: shape.payload }
				: { kind: "every" }
			: { kind: "none" }
	/** The requested facts the probe reads and the objects it probes (`buildProbe`): every object besides the arbiter,
	 * after a range arbiter's pairs (`pairs`). */
	const probed: { readonly requested: Requested; readonly checks: ReadonlyArray<Probed> } = {
		requested: { kind: "complete", arbiter, pairs },
		checks: relation.uniques.checks
	}
	/** The outer SELECT returns complete facts: a read-back and the netting across strata read them, and a unique
	 * refusal's witness is the requested fact at the object's fields. */
	const outFields = all
	const sharing = inputSharing(w.share.inserts, [input], [relation, input, spec.of])
	return buildStatement(w, sharing, () => {
		const scan = w.cx.supply.relation(internal("input scan"))
		const r1 = w.cx.supply.relation(internal("input"))
		const r2 = w.cx.supply.relation(internal("insert"))
		const r3 = w.cx.supply.relation(internal(`target ${relation.name}`))
		const r4 = sameKeyCheck ? w.cx.supply.relation(internal("same-key check")) : undefined
		const inputs = fieldColumns(fields, () => w.cx.supply.column(internal("input column")))
		const returned = fieldColumns(all, () => w.cx.supply.column(internal("returned column")))
		/** The requested key beside each verdict row, the request's value at every arbiter key field, which the key
		 * law's conflict is witnessed by (see `buildInsert`). */
		const requestedKey = fieldColumns(pk, () =>
			w.cx.supply.column(internal("requested key column"))
		)
		/** The verdict column (`verdictClass`), each verdict row's class. */
		const cV = w.cx.supply.column(internal("verdict"))
		/** The met marker of the insert's RETURNING: whether OLD is a stored row, so the row is one the arbiter met. */
		const metMark = w.cx.supply.column(internal("met marker"))
		const keys = fieldColumns(r4 === undefined ? [] : pk, () =>
			w.cx.supply.column(internal("same-key column"))
		)
		const c9 = r4 === undefined ? undefined : w.cx.supply.column(internal("same-key marker"))
		/** The fields the input carries, under their input columns: what its read names, the stamped ones apart, which
		 * the stamped input adds (write/insert/stamp.ts). */
		const carriedFields = fields.filter(carries)
		const carriedInputs = fieldColumns(carriedFields, (f) => inputs.of(f))
		const read = readInput(
			w,
			input,
			{
				kind: "input",
				fields: carriedFields,
				alias: scan,
				keys: carriedInputs,
				into: { as: "write" }
			},
			at
		)
		const inCol = (f: LawField): Expr => col(r1, inputs.of(f))
		/** A requested fact's value at every field (statement.ts requestedValue): its input's, a written field's start, and
		 * a generated field's value over them. */
		const requested = requestedValue(w, relation, fields, inCol)
		const retCol = returned.of
		const column = (f: LawField) => w.names.column(relation.name, f.name)
		const [firstStamp, ...moreStamps] = stamps
		/** The input's read with the key generations it leaves out (keyGeneratedRead), under `name`. */
		const generated = (name: string, columns: FieldColumns<string>): readonly [Cte, Cte] =>
			keyGeneratedRead(w, relation, read.select, carriedInputs, [], { name, columns })
		/** The fields the read holds before any stamp: the carried ones and the key generations computed over them. */
		const readFields = [...carriedFields, ...generations]
		const readCtes = ((): [Cte, ...Array<Cte>] => {
			if (firstStamp === undefined) {
				return isNonEmpty(generations)
					? [...generated(r1, inputs)]
					: [cte(r1, namedBody(read.select, namesOrUnit(inputs.columns)))]
			}
			const heads: NonEmptyReadonlyArray<Stamped> = [firstStamp, ...moreStamps]
			const out = { name: r1, fields, columns: inputs }
			/** The read before any stamp, which the stamped input reads (stamp.ts stampedInput): the carried fields, with
			 * the key generations computed over them where it leaves some out. */
			const unstamped = w.cx.supply.relation(internal("stamped input"))
			const before: [Cte, ...Array<Cte>] = isNonEmpty(generations)
				? [
						...generated(
							unstamped,
							fieldColumns(readFields, (f) => inputs.of(f))
						)
					]
				: [cte(unstamped, namedBody(read.select, namesOrUnit(carriedInputs.columns)))]
			return [...before, ...stampedInput(w, unstamped, heads, out)]
		})()
		const ctes: [Cte, ...Array<Cte>] = readCtes
		const inputCte = readCtes.find((c) => c.name === r1)
		/** A requested field as a read of the stored relation seeks it: the value the input fixes it at, else its column. */
		const sought = (f: LawField): Expr =>
			(inputCte?.query.kind === "select" ? placedValue(inputCte.query, inputs.of(f)) : undefined) ??
			inCol(f)
		if (r4 !== undefined) {
			ctes.push(sameKeyCte(r4, r1, pk, keys, inCol))
		}
		/** The unique probe, after every other name: its refusal gates the INSERT as the same-key check does. */
		const checks: ReadonlyArray<Probed> = probed.checks
		const probe = buildProbe(w, {
			relation,
			...probed,
			checks: input.kind === "relation" ? checks : unnormalized(checks),
			input: r1,
			inputs,
			rows: "set",
			refusing: ownRefusal(relation.name)
		})
		if (probe !== undefined) {
			appendAll(ctes, probe.ctes)
		}
		/** Where the probe's refusal is raised (see `buildInsert`): as a verdict row marked by its branch,
		 * beside the rows of the arms that read what the INSERT returned. */
		const unique: ProbeRaise =
			probe === undefined
				? { kind: "none" }
				: { kind: "verdict", probe, marker: w.cx.supply.column(internal("unique marker")) }
		const cU = unique.kind === "verdict" ? unique.marker : undefined
		/**
		 * The requests a visible stored row holds the key of, each beside that row, under `unstored` (statement.ts
		 * Proposal): the statement's one read of the relation at its requested keys, one probe a request, made before its
		 * INSERT inserts a row, since the INSERT's source reads every row of it (`withholding`) and sorts before it inserts
		 * (`keyOrderedSource`). Read after the INSERT, a probe would meet in the index every entry the INSERT made, which
		 * no snapshot of the statement sees: at an index of a key prefix the call's rows share (as a test's references
		 * share their document), a probe per request walks every row the call inserted, a statement quadratic in its rows.
		 */
		const withholding = ((): Withholding => {
			if (proposes === "unrepeated") {
				return { kind: "unrepeated" }
			}
			const name = w.cx.supply.relation(internal("held requests"))
			const stored = fieldColumns(all, () => w.cx.supply.column(internal("held stored column")))
			const owner = probeKey(
				w,
				relation.name,
				arbiterAccess(w, relation, sought),
				mapNonEmpty(all, column),
				"arbiter"
			)
			return {
				kind: "unstored",
				cte: {
					name,
					materialized: "MATERIALIZED",
					query: provedSelect(
						"keyed",
						[
							...fields.map((f) => targetAs(inCol(f), inputs.of(f))),
							...all.map((f) => targetAs(owner.at(column(f)), stored.of(f)))
						],
						[cteRef(r1), owner.source],
						[]
					)
				},
				request: (f) => col(name, inputs.of(f)),
				stored: (f) => col(name, stored.of(f))
			}
		})()
		if (withholding.kind === "unstored") {
			ctes.push(withholding.cte)
		}
		/** Only the requested facts no stored row withholds: under `unrepeated`, none a stored row repeats at `repeats`
		 * (`storedRepeat`); under `unstored`, none the held requests hold. */
		const unstored = ((): ReadonlyArray<Expr> => {
			switch (withholding.kind) {
				case "unrepeated":
					return [not(storedRepeat(w, relation, sought, repeats))]
				case "unstored":
					return [
						notExists(writtenSublink, () =>
							simpleSelect(
								[target(integer(1))],
								[cteRef(withholding.cte.name)],
								pk.map((f) => same(f, inCol(f), withholding.request(f)))
							)
						)
					]
			}
		})()
		/** The refusals that gate every row the statement reads of its requests, the INSERT's and the withheld stored
		 * facts' alike: the same-key pair and the probe's refusal, each of which the statement raises before any verdict
		 * of those rows; stated afresh at each place that reads them. */
		const refusals = (): ReadonlyArray<Expr> => [
			...(r4 === undefined ? [] : [noSharedKey(r4)]),
			...(unique.kind === "none" ? [] : [unique.probe.gate()])
		]
		const gates = [...refusals(), ...unstored]
		/** r1 already holds each value cast into its column's type (`into`), so the INSERT selects it as is. */
		const source = keyOrderedSource(
			w,
			provedSelect(
				"keyed",
				[...fields.map((f) => target(inCol(f))), ...unread.map((f) => target(requested(f)))],
				[cteRef(r1)],
				gates
			),
			mapNonEmpty(pk, (f) => asc(inCol(f)))
		)
		/** How the INSERT meets its occupants (statement.ts Arbitration): a speculative one's DO SELECT at the scalar
		 * arbiter key selects every one; a plain one proposes no fact a visible stored row holds the key of (Proposal
		 * `unstored`), so a row the borrow does not hold off, committed after the snapshot, raises 23505 or 23P01, an
		 * unseen occupant. */
		const [firstKey] = pk
		/** What the INSERT returns besides each row (Returned): under a speculative arbitration, whether OLD is a stored
		 * row, `old.k = new.k` over the arbiter key's first field, which no key leaves NULL, NULL on a row the INSERT
		 * inserted, whose OLD is all NULL, and true on one its DO SELECT met; under a plain one nothing, since it meets no
		 * row, so every row it returns is one it inserted. */
		const answers: Returned =
			arbitrationOf(relation) === "plain"
				? { kind: "inserted", onConflict: { kind: "none" } }
				: {
						kind: "insertedOrMet",
						onConflict: {
							kind: "columns",
							columns: mapNonEmpty(pk, column),
							action: { kind: "doSelect", where: [] }
						},
						marked: {
							kind: "isTrue",
							expr: same(
								firstKey,
								{ kind: "returning", side: "old", column: column(firstKey) },
								{ kind: "returning", side: "new", column: column(firstKey) }
							)
						}
					}
		const onConflict: OnConflict = answers.onConflict
		const insert: Insert = {
			kind: "insert",
			with: { kind: "none" },
			table: w.names.relation(relation.name),
			alias: { kind: "as", name: r3 },
			columns: [...fields.map(column), ...unread.map(column)],
			source,
			onConflict,
			returning: [
				...all.map((f) => targetAs(col(r3, column(f)), retCol(f))),
				...(answers.kind === "inserted" ? [] : [targetAs(answers.marked, metMark)])
			]
		}
		ctes.push(cte(r2, insert))
		const columns = factHeading(outFields)
		/** The verdict rows (see `buildInsert`): every row r2 returned, then the same-key pair, then the probe's refusal. */
		const factOf = (alias: string, name: (f: LawField) => string): ReadonlyArray<Target> =>
			outFields.map((f) => targetAs(col(alias, name(f)), retCol(f)))
		const zero = cU === undefined ? [] : [targetAs(lit.int(0, types.integer), cU)]
		const notPaired = c9 === undefined ? [] : [targetAs(lit.bool(false), c9)]
		/** A verdict row's requested key (`requestedKey`), each arbiter key field's value read by `valueOf`. */
		const keyRequested = (valueOf: (f: LawField) => Expr): ReadonlyArray<Target> =>
			pk.map((f) => targetAs(valueOf(f), requestedKey.of(f)))
		/** The class of a stored fact met for a request (`verdictClass`), its fields read by `stored`, beyond the classes `first`
		 * settles: an exact repeat, equal to the request at every field of `compared`, is met, and any other is `differing`
		 * (occupantVerdict). */
		const metClass = (
			stored: (f: LawField) => Expr,
			request: (f: LawField) => Expr,
			first: ReadonlyArray<{ readonly when: Expr; readonly result: Expr }>,
			compared: ReadonlyArray<LawField>
		): Expr => {
			const repeat =
				isNonEmpty(compared) && differing !== verdictClass.met
					? [
							{
								when: factEq(
									{ fields: compared, typeOf: (f) => f.type, left: stored, right: request },
									w.names
								),
								result: integer(verdictClass.met)
							}
						]
					: []
			const whens = [...first, ...repeat]
			const otherwise = integer(isNonEmpty(repeat) ? differing : verdictClass.met)
			return isNonEmpty(whens) ? { kind: "case", whens, else: otherwise } : otherwise
		}
		/**
		 * The requests the insert withholds (statement.ts Proposal), so its INSERT never meets their stored rows under the
		 * statement's snapshot: each a verdict row of its own, gated by the INSERT's refusals (`refusals`), so a statement
		 * the same-key pair or the probe refuses reads no stored row. Each is one verdict row: the requests' keys are
		 * unique, by the input's proof or, where they are not, by the same-key gate.
		 * - `unrepeated`: each exact repeat, met, the request itself, which the stored row equals at every field: its key's,
		 *   every field it states (`repeats`), and every other it writes, a stamp's or a generation's over them. It is
		 *   each request the INSERT returned no row for, since its DO SELECT returns one for each row it was proposed, so
		 *   the probe that withholds it (`storedRepeat`) is the statement's one read of its stored row: an exact repeat
		 *   costs one probe and one comparison, and the statement reads no stored row its arbitration does not decide.
		 * - `unstored`: each request a stored row holds the key of, that row read by the probe at its key (probe.ts
		 *   probeKey) and classed as DO SELECT would have classed it (`metClass`): an exact repeat, met; an insertion's
		 *   conflict at an owner or a range key; a put's own unchanged (the row its UPDATE wrote, the occupant its deletion
		 *   kept) or a concurrent change, or, where its stratum's family additions write its payload after it
		 *   (statement.ts PutPayload `recount`), its own unchanged whatever it holds as its stratum found it.
		 */
		const withheld = (cv: string): ReadonlyArray<SetCore> => {
			switch (withholding.kind) {
				case "unrepeated": {
					const marks = [...notPaired, ...zero, ...keyRequested(requested)]
					return [
						provedCore(
							"keyed",
							[
								...outFields.map((f) => targetAs(requested(f), retCol(f))),
								targetAs(integer(verdictClass.met), cv),
								...marks
							],
							[cteRef(r1)],
							[
								...refusals(),
								notExists(writtenSublink, () =>
									simpleSelect(
										[target(integer(1))],
										[cteRef(r2)],
										pk.map((f) => same(f, inCol(f), col(r2, retCol(f))))
									)
								)
							]
						)
					]
				}
				case "unstored": {
					const { stored } = withholding
					/** The request, read off the held requests (`withholding`), every value the statement computes of it. */
					const request = requestedValue(w, relation, fields, withholding.request)
					/** A field the probe's key equates the stored row with its request at, its scalar key's every field or a
					 * range key's compared ones, read off the request, the value the INSERT proposes there: so every verdict
					 * row's key is the request's, whichever arm it comes through, and a reader of the verdict rows reads
					 * them at the call's own values (program/isolation/extract.ts). A range is the stored row's, which
					 * overlaps the request's without equalling it. */
					const keyed = (f: LawField): boolean =>
						arbiter.kind === "range" ? arbiter.equal.includes(f) : pk.includes(f)
					const out = (f: LawField): Expr => (keyed(f) ? request(f) : stored(f))
					const compared = spec.of === "put" && spec.half === "recount" ? [] : payload
					return [
						provedCore(
							"keyed",
							[
								...outFields.map((f) => targetAs(out(f), retCol(f))),
								targetAs(metClass(stored, withholding.request, [], compared), cv),
								...notPaired,
								...zero,
								...keyRequested(request)
							],
							[cteRef(withholding.cte.name)],
							refusals()
						)
					]
				}
			}
		}
		/** The same-key pair, the requested facts at the one key two of them hold with different payloads (`r4`), its
		 * class `raised` and its own marker true. */
		const paired = (cv: string): ReadonlyArray<SetCore> => {
			if (r4 === undefined || c9 === undefined) {
				return []
			}
			const r4Col = (f: LawField) => col(r4, keys.of(f))
			return [
				provedCore(
					"keyed",
					[
						...outFields.map((f) => targetAs(requested(f), retCol(f))),
						targetAs(integer(verdictClass.raised), cv),
						targetAs(lit.bool(true), c9),
						...zero,
						...keyRequested(requested)
					],
					[
						join(
							cteRef(r1),
							cteRef(r4),
							and(mapNonEmpty(pk, (f) => same(f, inCol(f), r4Col(f))))
						) satisfies FromItem
					],
					[]
				)
			]
		}
		/**
		 * The verdict rows: each row r2 returned beside its request, inserted where OLD is all NULL, else classed against
		 * the request. No met row is one this statement wrote, since its one INSERT proposes each arbiter key once (the input read DISTINCT or proved distinct, and the
		 * same-key pair's gate). Then the withheld stored facts and the same-key pair.
		 */
		const returnedBody = (cv: string, mark: string): Select["body"] => {
			/** The rows the INSERT returned, each a verdict row: under a plain arbitration each one it inserted, read alone,
			 * its requested key its own; under a speculative one each beside its request, inserted where OLD is all NULL,
			 * else classed against the request. */
			const left = ((): SetCore => {
				switch (answers.kind) {
					case "inserted":
						return provedCore(
							"keyed",
							[
								...factOf(r2, retCol),
								targetAs(integer(verdictClass.inserted), cv),
								...notPaired,
								...zero,
								...keyRequested((f) => col(r2, retCol(f)))
							],
							[cteRef(r2)],
							[]
						)
					case "insertedOrMet":
						return provedCore(
							"keyed",
							[
								...factOf(r2, retCol),
								targetAs(
									metClass(
										(f) => col(r2, retCol(f)),
										inCol,
										[{ when: not(col(r2, mark)), result: integer(verdictClass.inserted) }],
										payload
									),
									cv
								),
								...notPaired,
								...zero,
								...keyRequested(requested)
							],
							[
								join(
									cteRef(r2),
									cteRef(r1),
									and(mapNonEmpty(pk, (f) => same(f, inCol(f), col(r2, retCol(f)))))
								)
							],
							[]
						)
				}
			})()
			return unionAll("disjoint", [left, ...withheld(cv), ...paired(cv)])
		}
		const verdicts = returnedBody(cV, metMark)
		/** The verdict rows, and the probe's refusal after them when it is one of them. */
		const withRefusal = (refused: SetCore): Select["body"] =>
			continuedAll("disjoint", verdicts, refused)
		const body: Select["body"] =
			unique.kind !== "verdict"
				? verdicts
				: withRefusal(
						provedCore(
							"keyed",
							[
								...outFields.map((f) => target(unique.probe.refusalValue(f))),
								target(integer(verdictClass.raised)),
								...(c9 === undefined ? [] : [target(lit.bool(false))]),
								target(unique.probe.object),
								...pk.map((f) => target(unique.probe.refusalValue(f)))
							],
							[cteRef(unique.probe.refusal)],
							[]
						)
					)
		const rv = w.cx.supply.relation(internal("verdicts"))
		ctes.push({
			name: rv,
			materialized: "MATERIALIZED",
			query: select(body)
		})
		const verdict = (c: string): Expr => col(rv, c)
		const keyOf = (keyFields: ReadonlyArray<LawField>, valueOf: (f: LawField) => Expr) =>
			keyFields.map((f): RefusedValue => ({
				field: f.name,
				expr: valueOf(f),
				type: f.type
			}))
		const keyLaw = (
			keyFields: ReadonlyArray<LawField>,
			law: LawId,
			valueOf: (f: LawField) => Expr
		): ArmRefusal => ({
			kind: "law",
			law,
			relation: relation.name,
			key: keyOf(keyFields, valueOf)
		})
		const putConflict = (valueOf: (f: LawField) => Expr): ArmRefusal => ({
			kind: "putTargetConflict",
			relation: relation.name,
			constraint: w.names.primaryKey(relation.name),
			key: keyOf(pk, valueOf)
		})
		const verdictAt = (f: LawField): Expr => verdict(retCol(f))
		/** The arms, each reading exactly the rows its refusal is (see `buildInsert`). */
		const fromVerdicts = cteRef(rv)
		const before: Array<SourcedArm> = []
		if (c9 !== undefined) {
			before.push({
				from: fromVerdicts,
				rank: refusalRank.sameKey,
				when: [verdict(c9)],
				refusal: keyLaw(pk, pkLaw, verdictAt)
			})
		}
		if (unique.kind === "verdict") {
			appendAll(
				before,
				unique.probe.arms(verdict(unique.marker), verdictAt).map((a) => ({
					...a,
					from: fromVerdicts,
					when: [a.when]
				}))
			)
		}
		const classIs = (n: number): Expr => eq(verdict(cV), integer(n))
		/** The key law's conflict, witnessed by the key the request states, never by the stored fact it met: at a range
		 * key, an occupant whose range overlaps the request's (see `buildInsert`). */
		/** The arm of a stored fact it meets that differs from its request (`occupantVerdict`): an insertion's conflict,
		 * a put's concurrent change, none for a raced insertion's, which it meets. */
		const occupantArms = (): ReadonlyArray<SourcedArm> => {
			switch (occupant) {
				case "met":
					return []
				case "conflict":
					return [
						{
							from: fromVerdicts,
							rank: refusalRank.conflict,
							when: [classIs(verdictClass.conflict)],
							refusal: keyLaw(pk, pkLaw, (f) => verdict(requestedKey.of(f)))
						}
					]
				case "change":
					return [
						{
							from: fromVerdicts,
							rank: refusalRank.change,
							when: [classIs(verdictClass.change)],
							refusal: putConflict(verdictAt)
						}
					]
			}
		}
		/** The arms the statement refuses by after its INSERT, none where nothing it meets is refused. */
		const arms = [...before, ...occupantArms()]
		const guarded = isNonEmpty(arms) ? sourcedRefusalGuard(w.cx, w.names.schema, arms) : undefined
		if (guarded !== undefined) {
			ctes.push(guarded.cte)
		}
		const result: InsertResult = {
			kind: "insert",
			relation: relation.name,
			variant,
			of: spec.of,
			rows: "facts",
			columns,
			fields: fieldNames(outFields),
			key: fieldNames(relation.primary.fields),
			unseen: unseenAt(relation.uniques)
		}
		const inserted = [eq(verdict(cV), integer(verdictClass.inserted))]
		/** Each side of the rows the statement returns (statement.ts Returning): the verdict rows of each class. */
		const returning: Returning = meets
			? {
					cte: rv,
					kind: "insertion",
					added: { columns: returned, conditions: inserted },
					met: { columns: returned, conditions: [eq(verdict(cV), integer(verdictClass.met))] }
				}
			: { cte: rv, kind: "added", added: { columns: returned, conditions: inserted } }
		const ast: Select = {
			...returnedRows(
				"keyed",
				outFields.map((f) => returnedColumn(verdictAt(f), f.type, retCol(f))),
				[cteRef(rv)],
				[...(guarded === undefined ? [] : [guarded.guard()]), ...inserted]
			),
			with: { kind: "ctes", recursive: false, ctes }
		}
		noReadAfterInsert(ast)
		return {
			ast,
			role: "member",
			result,
			needs: inputNeeds(input),
			returning
		}
	})
}
