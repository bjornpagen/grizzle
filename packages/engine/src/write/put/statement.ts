import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { grizzleFieldName } from "#compiler/core/field-name.ts"
import type { ConstraintName, StoredRelationName } from "#compiler/core/ids.ts"
import { changedRow, factNe, typedEq, updatedValues } from "#compiler/ir/compare.ts"
import { changesThrough } from "#compiler/ir/copies.ts"
import { type ColumnKey, fieldColumnKey, fieldNames, type LawField } from "#compiler/ir/law.ts"
import type { Needs } from "#compiler/ir/needs.ts"
import type { StatementRole } from "#compiler/ir/products.ts"
import type { KeySet, Heading } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { resultCast, textItself } from "#compiler/lower/delivery.ts"
import { namesOrUnit } from "#compiler/runtime/lower/tree.ts"
import { plainType } from "#compiler/scalar/native.ts"
import type {
	Assignment,
	Cte,
	UnprintedSql,
	Expr,
	Insert,
	Select,
	SetCore,
	StatementText
} from "#compiler/sql/ast.ts"

import {
	and,
	asc,
	col,
	countStar,
	cte,
	cteRef,
	cteRefAs,
	firstNonNull,
	join,
	lit,
	provedCore,
	provedSelect,
	not,
	rowCount,
	select,
	simpleSelect,
	target,
	targetAs,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import { assignments } from "#compiler/sql/generation.ts"
import { internal, namedBody } from "#compiler/sql/naming.ts"
import { type FieldColumns, fieldColumns } from "#compiler/write/defined.ts"
import { ownerCopies, type UpdateBody, updateWithCopies } from "#compiler/write/family/copies.ts"
import { written as storedAs } from "#compiler/write/family/keyset.ts"
import { layoutColumns, type RowColumn, type RowLayout } from "#compiler/write/family/statements.ts"
import { arbiterLaw, type WrittenRelation } from "#compiler/write/frontend/compile.ts"
import {
	inputGuarantees,
	inputFamily,
	inputNeeds,
	inputStated,
	keyGeneratedRead,
	keyUniqueBy,
	noSharedKey,
	readInput,
	sameKeyCte,
	uncarriedKeyGenerations,
	type WriteInput
} from "#compiler/write/insert/input.ts"
import {
	type ActionReach,
	type Reach,
	storedDelete,
	storedInsert,
	storedUpsert
} from "#compiler/write/stored.ts"

import {
	buildStatement,
	keyFirst,
	keyOrderedSource,
	requestedValue,
	type ReturnedColumn,
	returnedColumn,
	returnedRows,
	type Returning,
	ownBuild,
	type WithSelect,
	type WriteContext,
	type StatementWriting,
	writtenFields,
	factHeading,
	type HeldCheckResult,
	type WriteStatement
} from "#compiler/write/insert/statement.ts"
import { buildProbe, ownRefusal, unnormalized, unseenAt } from "#compiler/write/insert/unique.ts"
import { atFields, installed, joinedAtKey, storedAt } from "#compiler/write/probe.ts"
import type { InPlace, KeyArbiter } from "#compiler/write/put/choose.ts"
import { type RefusalArm, refusalGuard, refusalRank } from "#compiler/write/refusal.ts"

/** What the rows of a put statement that updates in place mean. A refusal is never a row: a same-key pair within the
 * input and a unique object's refusal raise. */
export type PutResult = UpsertResult | UpdateResult

/** An upsert's rows: each a fact it made present, inserted or updated, and the occupant an update displaced. Position 0
 * is whether the row's key was held before the statement (its OLD key equal to its NEW one), then the new fact,
 * positions 1 to fields.length, then the old one, positions fields.length + 1 to 2 * fields.length, each key first;
 * an inserted row's old fact is the empty text in every column, read nowhere. */
export type UpsertResult = {
	readonly kind: "upsert"
	readonly relation: StoredRelationName
	readonly columns: Heading
	/** The complete fact's fields, key first. */
	readonly fields: ReadonlyArray<string>
	readonly key: KeySet
	/**
	 * The unique and exclusion objects at which a 23505 or 23P01 the statement raises is an unseen occupant
	 * (insert/statement.ts InsertResult `unseen`, insert/unique.ts unseenAt): its arbiter, whose DO UPDATE meets
	 * every row at the key, and every object its insert arm probes under its snapshot, and each one they subsume. Its
	 * DO UPDATE sets no field a unique object besides the arbiter reads (put/choose.ts movingFields: a put that would
	 * is split), so an updated row meets no object the probe does not gate.
	 */
	readonly unseen: ReadonlyArray<ConstraintName>
}

/** An update's rows, a re-placement's among them: each the new fact, positions 0 to fields.length - 1, then the old one
 * it displaced, positions fields.length to 2 * fields.length - 1, both key first. */
export type UpdateResult = {
	readonly kind: "update"
	readonly relation: StoredRelationName
	readonly columns: Heading
	readonly fields: ReadonlyArray<string>
	readonly key: KeySet
}

/** One put statement, in the shape of `WriteStatement`.
 *
 * The put statements that update in place, on a mutable relation.
 *
 * A put of a range key, or of the rows that move a unique value, is the displacing deletion (delete/) followed by the
 * insert protocol as the put's insert half (insert/); this module builds the statements that update in place, every
 * other put of an existing key (put/choose.ts). Each is one
 * statement in the write chain's form, the input CTE then the data-modifying CTE then an outer SELECT that casts every
 * column to its result text, and each returns complete facts, so the outcome's
 * deltas and counts are read and netted by fact identity:
 *
 * - ON CONFLICT DO UPDATE, a put of a scalar key from any input. Its INSERT never proposes two rows at one key (which
 *   PostgreSQL refuses with 21000 for DO UPDATE): a relation parameter is host-normalized, a set unique on the key, a
 *   member proved unique on it is, and any other is gated by the same-key check of the insert protocol, as the UPDATE
 *   below is:
 *
 *     WITH "r1"(...) AS (SELECT ... FROM (SELECT pg_catalog.unnest($1::...[]) ...) AS "r0"),
 *     "r2" AS (INSERT INTO "s"."t" AS "r3" (k..., p...) SELECT ... FROM "r1" ORDER BY k...
 *              ON CONFLICT (k...) DO UPDATE SET "p" = EXCLUDED."p", ...
 *                WHERE ("r3"."p", ...) <> (EXCLUDED."p", ...)
 *              RETURNING (old."k" = new."k") IS TRUE AS ..., new."k" AS ..., new."p" AS ...,
 *                COALESCE(old."k", new."k") AS ..., COALESCE(old."p", new."p") AS ...)
 *     SELECT "r2".…::text ..., CASE WHEN <held> THEN "r2".<old>::text ELSE '' END ... FROM "r2"
 *
 *   Every returned row is a fact the put made present: inserted, or updated because its payload differed, beside the
 *   occupant an update displaced, OLD, and whether its key was held, which OLD's key says: NULL on an inserted row,
 *   so an inserted row's old columns are the empty text, read nowhere. An occupant equal to its member satisfies
 *   neither and returns nothing, so an identical put is unchanged.
 *
 * - UPDATE ... FROM, a described put proved to read only existing keys. The member is the
 *   input CTE, read through SELECT DISTINCT and gated by the same-key check of the insert protocol, because an UPDATE
 *   whose FROM holds two rows at one key updates the row once with either, where the put's definition refuses the pair
 *   with the key law. Each returned row is the new fact and the old one, `RETURNING new.<f>, old.<f>`,
 *   since every row an UPDATE returns had an old version:
 *
 *     r2 AS (UPDATE "s"."t" AS "r3" SET "p" = "r1"."c2", ... FROM "r1"
 *            WHERE "r3"."k" = "r1"."c1" AND ("r3"."p", ...) <> ("r1"."c2", ...) [AND NOT EXISTS (SELECT 1 FROM "r4")]
 *            RETURNING new."k" AS ..., new."p" AS ..., old."k" AS ..., old."p" AS ...)
 *
 * No UPDATE assigns a key: the key is the arbiter and the match.
 *
 * Each reports a same-key pair within its input as the insert protocol does: the statement changes nothing, and
 * the outer SELECT's verdict arm returns the input's facts at that key with the marker c9 true, the key law, never an
 * abort. */
export type PutStatement<T extends StatementText = UnprintedSql> =
	| UpsertStatement<T>
	| UpdateStatement<T>

/** A put statement of result `R` whose rows hold the delta sides `returning` states. */
interface PutOf<R extends PutResult, S extends Returning, T extends StatementText> {
	readonly role: StatementRole
	readonly ast: WithSelect
	readonly sql: T
	readonly params: ReadonlyArray<WriteParamSlot>
	readonly result: R
	/** What its rows need of the call's inputs (`WriteStatement`). */
	readonly needs: Needs
	readonly returning: S
}

/** An upsert: its rows the facts it made present and the occupants it displaced. */
export type UpsertStatement<T extends StatementText = UnprintedSql> = PutOf<
	UpsertResult,
	Extract<Returning, { readonly kind: "both" }>,
	T
>

/** An UPDATE ... FROM or a re-placement: its rows the new facts and the old ones. */
export type UpdateStatement<T extends StatementText = UnprintedSql> = PutOf<
	UpdateResult,
	Extract<Returning, { readonly kind: "both" }>,
	T
>

/** A put's spec. A same-key pair within the input raises the law of the relation's primary key. */
interface PutSpec {
	readonly relation: WrittenRelation
	/** Its relation as the action reaches it (write/stored.ts): it updates and displaces only rows the action's entry
	 * and claims hold. */
	readonly reach: ActionReach
	readonly input: WriteInput
	/** The payload its choice proved it may update in place (`InPlace`). */
	readonly inPlace: InPlace
}

/** An upsert's spec: the primary key compared for equality that is its ON CONFLICT arbiter. Its insert arm probes the
 * relation's unique objects besides the arbiter. */
interface UpsertSpec extends PutSpec {
	/** A whole write's reach (write/stored.ts Whole): its ON CONFLICT DO UPDATE meets every occupant at a key and holds
	 * none to a membership, so only a write held to none takes it (write/put/choose.ts). */
	readonly reach: Reach<"whole">
	readonly arbiter: KeyArbiter
}

/** The facts a put reads (`factsHead`): its relation and its input. */
interface PutFacts {
	readonly relation: WrittenRelation
	readonly reach: ActionReach
	readonly input: WriteInput
}

/** The shared head of every put statement (`factsHead`) and the payload its choice proved it may update in place. */
const putHead = (w: WriteContext, spec: PutSpec, at: string) => ({
	...factsHead(w, spec, at),
	payload: spec.inPlace.payload
})

/** The input CTE r1 of a statement reading a put's facts, each of the relation, cast into its column types, every
 * statement over a put's facts reading them alike: its own and its held check's (`buildHeldCheck`). */
const factsHead = (w: WriteContext, spec: PutFacts, at: string) => {
	const { relation, input } = spec
	const all = keyFirst(relation)
	/** The written fields its input carries: a put's facts state the caller's fields, and an enumerated put
	 * of an owner carries its counts and ends beside them (input.ts RelationInput family), at their starts or as its
	 * stratum's appends drew them for an owner it inserts (frontend/compile.ts), which no UPDATE sets: a stored owner's
	 * families keep them. */
	const heading = [...inputStated(input), ...inputFamily(input)]
	const carried = writtenFields(relation).filter((f) => heading.some((c) => c.name === f.name))
	/** The key generations the input leaves out, which its read computes over the fields it carries (input.ts
	 * keyGeneratedRead), so the put reads each fact's whole key. */
	const generations = uncarriedKeyGenerations(relation, carried)
	const written = writtenFields(relation).filter(
		(f) => carried.includes(f) || generations.includes(f)
	)
	if (!isNonEmpty(carried) || !isNonEmpty(written)) {
		defect(`a put of ${relation.name} whose input carries none of its key`)
	}
	const pk = relation.primary.fields
	const scan = w.cx.supply.relation(internal("input scan"))
	const r1 = w.cx.supply.relation(internal("input"))
	const r2 = w.cx.supply.relation(internal("put"))
	const r3 = w.cx.supply.relation(internal(`target ${relation.name}`))
	const inputs = fieldColumns(written, () => w.cx.supply.column(internal("input column")))
	const carriedInputs = fieldColumns(carried, (f) => inputs.of(f))
	const read = readInput(
		w,
		input,
		{
			kind: "input",
			fields: carried,
			alias: scan,
			keys: carriedInputs,
			into: { as: "write" }
		},
		at
	)
	const inCol = (f: LawField): Expr => col(r1, inputs.of(f))
	const ctes: [Cte, ...Array<Cte>] = isNonEmpty(generations)
		? [
				...keyGeneratedRead(w, relation, read.select, carriedInputs, [], {
					name: r1,
					columns: inputs
				})
			]
		: [cte(r1, namedBody(read.select, namesOrUnit(inputs.columns)))]
	const column = (f: LawField) => w.names.column(relation.name, f.name)
	/** A requested fact's value at any field (insert/statement.ts requestedValue). */
	const requested = requestedValue(w, relation, written, inCol)
	return {
		relation,
		all,
		written,
		pk,
		r1,
		r2,
		r3,
		inputs,
		inCol,
		requested,
		ctes,
		column
	}
}

/** The same-key check of an UPDATE ... FROM's input: the CTE `r4` of the least primary key two of its facts share, each
 * key field in its column of `keys`, so the witness never depends on the plan; none where the input is proved unique on
 * the key or normalized on it by the host, as a relation parameter is (input.ts inputGuarantees). */
interface SameKeyCheck {
	readonly r4: string
	readonly keys: FieldColumns<string>
}

const sameKeyCheck = (
	w: WriteContext,
	input: WriteInput,
	head: ReturnType<typeof putHead>
): SameKeyCheck | undefined => {
	if (keyUniqueBy(inputGuarantees(input).keyUnique)) {
		return undefined
	}
	const r4 = w.cx.supply.relation(internal("same-key check"))
	const keys = fieldColumns(head.pk, () => w.cx.supply.column(internal("same-key column")))
	head.ctes.push(sameKeyCte(r4, head.r1, head.pk, keys, head.inCol))
	return { r4, keys }
}

/** The second arm of a statement's verdict rows with a same-key check `check`: the input's facts at the key it holds, in
 * each of the verdict heading's groups of fact columns, between the verdict heading's columns before them, `before`, and
 * after them, `after`, its own marker true among the latter. Every fact column is an input value, so none is
 * manufactured. */
const sameKeyArm = (
	w: WriteContext,
	head: ReturnType<typeof putHead>,
	check: SameKeyCheck,
	before: ReadonlyArray<Expr>,
	groups: ReadonlyArray<FieldColumns<string>>,
	after: ReadonlyArray<Expr>
): SetCore => {
	const { r4 } = check
	const r4Col = (f: LawField) => col(r4, check.keys.of(f))
	const facts = groups.flatMap((group) => group.pairs.map((p) => head.requested(p.field)))
	return provedCore(
		"keyed",
		[...before, ...facts, ...after].map((e) => target(e)),
		[
			join(
				cteRef(head.r1),
				cteRef(r4),
				and(mapNonEmpty(head.pk, (f) => typedEq(f.type, head.inCol(f), r4Col(f), w.names)))
			)
		],
		[]
	)
}

/** A put statement's outer SELECT over its verdict rows `verdicts`: the verdict CTE, the refusal CTE of
 * `arms`, and the delivered columns, `deliver` of the verdict CTE, guarded. */
const guardedPut = (
	w: WriteContext,
	ctes: ReadonlyArray<Cte>,
	verdicts: Select["body"],
	arms: (rv: string) => NonEmptyReadonlyArray<RefusalArm>,
	deliver: (rv: string) => ReadonlyArray<ReturnedColumn>
): WithSelect => {
	const rv = w.cx.supply.relation(internal("verdicts"))
	const verdictCte: Cte = {
		name: rv,
		materialized: "MATERIALIZED",
		query: select(verdicts)
	}
	const guarded = refusalGuard(w.cx, { schema: w.names.schema, verdicts: rv, arms: arms(rv) })
	return {
		...returnedRows("keyed", deliver(rv), [cteRef(rv)], [guarded.guard()]),
		with: { kind: "ctes", ctes: concatNonEmpty(ctes, [verdictCte, guarded.cte]), recursive: false }
	}
}

/** The same-key arm of a put's refusals: the verdict rows with the marker `c9`, the key law, its witness the key the
 * row holds, each key field in its column `keyCol(f)`. */
const sameKeyRefusal = (
	spec: PutSpec,
	rv: string,
	c9: string,
	keyCol: (f: LawField) => string
): RefusalArm => ({
	rank: refusalRank.sameKey,
	when: col(rv, c9),
	refusal: {
		kind: "law",
		law: arbiterLaw(spec.relation),
		relation: spec.relation.name,
		key: spec.relation.primary.fields.map((f) => ({
			field: f.name,
			expr: col(rv, keyCol(f)),
			type: f.type
		}))
	}
})

/**
 * Where a put's rows meet its input (`putHead`) over the stored row's alias `t`: at the input's key, with a payload that
 * differs from the input's, and under `gates`, each stated afresh by its caller.
 */
const putReach = (
	w: WriteContext,
	head: ReturnType<typeof putHead>,
	t: string,
	gates: ReadonlyArray<Expr>
): Expr =>
	and(
		concatNonEmpty(
			joinedAtKey(
				w,
				head.relation.name,
				t,
				{ name: head.r1, at: head.r1 },
				mapNonEmpty(head.pk, (field) => ({ field, column: head.inputs.of(field) }))
			),
			[
				changedRow(
					{
						fields: head.payload,
						typeOf: (f) => f.type,
						left: (f) => col(t, head.column(f)),
						right: head.inCol
					},
					w.names
				),
				...gates
			]
		)
	)

/** A returned column of the occupant a row updated (UpsertResult): its result text where `held`, the row's key held
 * before the statement, else the empty text, which the outcome never reads, so an inserted row sends no fact twice. */
const heldColumn = (held: Expr, expr: Expr, type: ScalarType, alias: string): ReturnedColumn => {
	const returned = returnedColumn(expr, type, alias)
	return {
		expr: {
			kind: "case",
			whens: [{ when: held, result: resultCast(returned.expr, returned.delivered.casts) }],
			else: lit.text("", types.text)
		},
		delivered: textItself,
		alias
	}
}

/** INSERT ... ON CONFLICT (pk) DO UPDATE SET payload = EXCLUDED.payload WHERE (t.payload) <> (EXCLUDED.payload)
 * RETURNING the held marker, new.<f> and old.<f>. */
export const buildUpsert = <T extends StatementText>(
	w: StatementWriting<T>,
	spec: UpsertSpec
): UpsertStatement<T> => {
	const { relation, input } = spec
	const at = `put upsert ${relation.name}`
	return buildStatement(w, ownBuild, () => {
		const head = putHead(w, spec, at)
		const { all, written, pk, payload, r1, r2, r3, inCol, ctes, column } = head
		const returned = fieldColumns(all, () => w.cx.supply.column(internal("returned column")))
		/** The occupant each row updated, OLD, which is all NULL on a row the INSERT inserted, there its NEW, so no
		 * returned column is NULL; the held marker tells the two apart. */
		const old = fieldColumns(all, () => w.cx.supply.column(internal("old column")))
		/** Whether the row's key was held before the statement: `old.k = new.k` over the arbiter key's first field, which
		 * no key leaves NULL and DO UPDATE never sets, NULL on an inserted row and true on an updated one, so presence is
		 * read from the key alone. */
		const cH = w.cx.supply.column(internal("held marker"))
		const [firstKey] = pk
		const held: Expr = {
			kind: "isTrue",
			expr: typedEq(
				firstKey.type,
				{ kind: "returning", side: "old", column: column(firstKey) },
				{ kind: "returning", side: "new", column: column(firstKey) },
				w.names
			)
		}
		/** The input's same-key check: none where its input is proved or normalized unique on the key, as a relation
		 * parameter's is. */
		const check = sameKeyCheck(w, input, head)
		/** The unique probe over the insert arm, after every other name: a relation parameter's host refused a pair within
		 * it at every object whose pairs are the host's, and the probe finds every other pair within any other input. */
		const probe = buildProbe(w, {
			relation,
			requested: {
				kind: "complete",
				arbiter: spec.relation.uniques.arbiter,
				pairs: { kind: "none" }
			},
			checks:
				input.kind === "relation"
					? spec.relation.uniques.checks
					: unnormalized(spec.relation.uniques.checks),
			input: r1,
			inputs: head.inputs,
			rows: "set",
			refusing: ownRefusal(relation.name)
		})
		if (probe !== undefined) {
			appendAll(ctes, probe.ctes)
		}
		/** Each check stated beside the insert with the marker of its verdict rows: the probe's object, 0 where it
		 * refuses nothing, and the same-key pair's. */
		const unique =
			probe === undefined
				? undefined
				: { probe, marker: w.cx.supply.column(internal("unique marker")) }
		const paired =
			check === undefined
				? undefined
				: { check, marker: w.cx.supply.column(internal("same-key marker")) }
		/** Each payload field's value over the occupant it updates: its own stored datum where unchanged. */
		const updated = updatedValues(
			{
				fields: payload,
				typeOf: (f) => f.type,
				left: (f) => col(r3, column(f)),
				right: (f) => ({ kind: "excluded", column: column(f) })
			},
			w.names
		)
		const insert: Insert = storedUpsert(spec.reach, {
			with: { kind: "none" },
			alias: { kind: "as", name: r3 },
			columns: written.map(column),
			source: keyOrderedSource(
				w,
				provedSelect(
					"keyed",
					written.map((f) => target(inCol(f))),
					[cteRef(r1)],
					[
						...(probe === undefined ? [] : [probe.gate()]),
						...(check === undefined ? [] : [noSharedKey(check.r4)])
					]
				),
				mapNonEmpty(pk, (f) => asc(inCol(f)))
			),
			onConflict: {
				kind: "columns",
				columns: mapNonEmpty(pk, column),
				action: {
					kind: "doUpdate",
					set: assignments(
						w.generation(relation.name),
						r3,
						mapNonEmpty(payload, (f): Assignment => ({ column: column(f), value: updated(f) }))
					),
					where: [
						changedRow(
							{
								fields: payload,
								typeOf: (f) => f.type,
								left: (f) => col(r3, column(f)),
								right: (f) => ({ kind: "excluded", column: column(f) })
							},
							w.names
						)
					],
					region: { kind: "rows", of: `the put's rows of ${relation.name} at its input's keys` }
				}
			},
			returning: [
				targetAs(held, cH),
				...returned.pairs.map((p) =>
					targetAs({ kind: "returning", side: "new", column: column(p.field) }, p.column)
				),
				...old.pairs.map((p) =>
					targetAs(
						firstNonNull([
							{ kind: "returning", side: "old", column: column(p.field) },
							{ kind: "returning", side: "new", column: column(p.field) }
						]),
						p.column
					)
				)
			]
		})
		ctes.push(cte(r2, insert))
		const result: UpsertResult = {
			kind: "upsert",
			relation: relation.name,
			columns: [
				{ name: grizzleFieldName("held"), type: plainType("bool") },
				...factHeading(all),
				...factHeading(all)
			],
			fields: fieldNames(all),
			key: fieldNames(pk),
			unseen: unseenAt(spec.relation.uniques)
		}
		const returning: UpsertStatement["returning"] = {
			cte: r2,
			kind: "both",
			added: { columns: returned, conditions: [] },
			removed: { columns: old, conditions: [col(r2, cH)] }
		}
		const text = (alias: string) => [
			returnedColumn(col(alias, cH), plainType("bool"), cH),
			...returned.pairs.map((p) => returnedColumn(col(alias, p.column), p.field.type, p.column)),
			...old.pairs.map((p) =>
				heldColumn(col(alias, cH), col(alias, p.column), p.field.type, p.column)
			)
		]
		const plain = {
			ast: {
				...returnedRows("keyed", text(r2), [cteRef(r2)], []),
				with: { kind: "ctes", recursive: false, ctes }
			},
			result,
			role: "member",
			needs: inputNeeds(input),
			returning
		} as const
		/** The refusal arms of each check stated, which read the verdict rows `rv`. */
		const [first, ...rest]: ReadonlyArray<(rv: string) => NonEmptyReadonlyArray<RefusalArm>> = [
			...(unique === undefined
				? []
				: [
						(rv: string) =>
							unique.probe.arms(col(rv, unique.marker), (f) => col(rv, returned.of(f)))
					]),
			...(paired === undefined
				? []
				: [(rv: string) => [sameKeyRefusal(spec, rv, paired.marker, returned.of)] as const])
		]
		if (first === undefined) {
			return plain
		}
		const zero = lit.int(0, types.integer)
		/** A verdict row's markers after its facts, each where its check is stated: the probe's object `object`, and
		 * whether the row is the same-key pair. */
		const markers = (object: Expr, pair: boolean): ReadonlyArray<Expr> => [
			...(unique === undefined ? [] : [object]),
			...(paired === undefined ? [] : [lit.bool(pair)])
		]
		/** The verdict rows: every fact the upsert made present, then the probe's refusal, the requested fact and its
		 * branch, then the same-key pair. */
		const body: Select["body"] = unionAll("disjoint", [
			provedCore(
				"keyed",
				[
					targetAs(col(r2, cH), cH),
					...returned.columns.map((c) => targetAs(col(r2, c), c)),
					...old.columns.map((c) => targetAs(col(r2, c), c)),
					...(unique === undefined ? [] : [targetAs(zero, unique.marker)]),
					...(paired === undefined ? [] : [targetAs(lit.bool(false), paired.marker)])
				],
				[cteRef(r2)],
				[]
			),
			...(unique === undefined
				? []
				: [
						provedCore(
							"keyed",
							[
								lit.bool(false),
								...all.map((f) => unique.probe.refusalValue(f)),
								...all.map((f) => unique.probe.refusalValue(f)),
								...markers(unique.probe.object, false)
							].map((e) => target(e)),
							[cteRef(unique.probe.refusal)],
							[]
						)
					]),
			...(paired === undefined
				? []
				: [
						sameKeyArm(
							w,
							head,
							paired.check,
							[lit.bool(false)],
							[returned, old],
							markers(zero, true)
						)
					])
		])
		const ast = guardedPut(
			w,
			ctes,
			body,
			(rv) =>
				extendNonEmpty(
					first(rv),
					rest.flatMap((arms) => arms(rv))
				),
			text
		)
		return { ...plain, ast }
	})
}

/** What an UPDATE ... FROM does with a row at a key its relation holds no row at: `refused`, an update's put, whose
 * statement refuses it as missing (`buildUpdateFrom`, choose.ts `heldKeys`); `left`, any other's, whose row its choice
 * proves stored or another statement of its put inserts. */
export type MissingKeys = "refused" | "left"

/** An UPDATE ... FROM's spec: what it does with a row at a key its relation holds no row at (`MissingKeys`). */
interface UpdateFromSpec extends PutSpec {
	readonly missing: MissingKeys
}

/**
 * UPDATE ... FROM the member, with the differs condition, RETURNING the new and the old fact. An update's (`missing`
 * `refused`, choose.ts `heldKeys`) refuses, in the same statement, each row at a key its relation holds no row at under
 * the statement's snapshot, the update's held check folded into it: the front end refuses any other write of the
 * relation in an update's stratum, so that snapshot holds the relation's rows at the stratum's start, and the arm raises
 * buildHeldCheck's refusal, `missing` at the row's key, beside the same-key pair's.
 */
export const buildUpdateFrom = <T extends StatementText>(
	w: StatementWriting<T>,
	spec: UpdateFromSpec
): UpdateStatement<T> => {
	const { relation, input } = spec
	const at = `put update ${relation.name}`
	return buildStatement(w, ownBuild, () => {
		const head = putHead(w, spec, at)
		const { all, pk, payload, r1, r2, r3, inCol, ctes, column } = head
		const check = sameKeyCheck(w, spec.input, head)
		const r4 = check?.r4
		const fresh = fieldColumns(all, () => w.cx.supply.column(internal("new column")))
		const old = fieldColumns(all, () => w.cx.supply.column(internal("old column")))
		const c9 = r4 === undefined ? undefined : w.cx.supply.column(internal("same-key marker"))
		updateWithCopies(
			w,
			ctes,
			spec.reach,
			relation,
			{
				update: r2,
				alias: r3,
				returning: [
					...fresh.pairs.map((p) =>
						targetAs({ kind: "returning", side: "new", column: column(p.field) }, p.column)
					),
					...old.pairs.map((p) =>
						targetAs({ kind: "returning", side: "old", column: column(p.field) }, p.column)
					)
				],
				region: { kind: "rows", of: `the put's rows of ${relation.name} at its input's keys` }
			},
			(t): UpdateBody => {
				/** Each payload field's value over the row it updates: its own stored datum where unchanged. */
				const updated = updatedValues(
					{ fields: payload, typeOf: (f) => f.type, left: (f) => col(t, column(f)), right: inCol },
					w.names
				)
				return {
					from: [cteRef(r1)],
					where: putReach(w, head, t, r4 === undefined ? [] : [noSharedKey(r4)]),
					set: mapNonEmpty(payload, (f): Assignment => ({ column: column(f), value: updated(f) }))
				}
			},
			[]
		)
		const text = (alias: string) =>
			[...fresh.pairs, ...old.pairs].map((p) =>
				returnedColumn(col(alias, p.column), p.field.type, p.column)
			)
		const result: UpdateResult = {
			kind: "update",
			relation: relation.name,
			columns: [...factHeading(all), ...factHeading(all)],
			fields: fieldNames(all),
			key: fieldNames(pk)
		}
		const shared = {
			role: "member",
			needs: inputNeeds(input),
			returning: {
				cte: r2,
				kind: "both",
				added: { columns: fresh, conditions: [] },
				removed: { columns: old, conditions: [] }
			}
		} as const
		/** The missing marker of a verdict row, where the update refuses a row at a key its relation holds no row at. */
		const cm =
			spec.missing === "refused" ? w.cx.supply.column(internal("missing marker")) : undefined
		if ((c9 === undefined || check === undefined) && cm === undefined) {
			return {
				ast: {
					...returnedRows("keyed", text(r2), [cteRef(r2)], []),
					with: { kind: "ctes", recursive: false, ctes }
				},
				result,
				...shared
			}
		}
		/** A verdict row's markers after its facts, each where its check is stated: the same-key pair's, the missing key's. */
		const markers = (pair: boolean, missing: boolean): ReadonlyArray<Expr> => [
			...(c9 === undefined ? [] : [lit.bool(pair)]),
			...(cm === undefined ? [] : [lit.bool(missing)])
		]
		const markerColumns = [...(c9 === undefined ? [] : [c9]), ...(cm === undefined ? [] : [cm])]
		/** The verdict rows: every new fact with the old one it displaced, then the same-key pair, then each row at a key
		 * the relation holds no row at, its requested fact on both sides. */
		const [first, ...more] = [
			...(c9 === undefined || check === undefined
				? []
				: [(rv: string) => sameKeyRefusal(spec, rv, c9, fresh.of)]),
			...(cm === undefined
				? []
				: [
						(rv: string): RefusalArm => ({
							rank: refusalRank.missing,
							when: col(rv, cm),
							refusal: {
								kind: "missing",
								relation: relation.name,
								key: pk.map((f) => ({ field: f.name, expr: col(rv, fresh.of(f)), type: f.type }))
							}
						})
					])
		]
		if (first === undefined) {
			return defect(`an UPDATE ... FROM of ${relation.name} refusing nothing, with verdicts`)
		}
		const body: Select["body"] = unionAll("disjoint", [
			provedCore(
				"keyed",
				[
					...[...fresh.columns, ...old.columns].map((c) => targetAs(col(r2, c), c)),
					...markers(false, false).map((e, i) => targetAs(e, defined(markerColumns[i], "a marker")))
				],
				[cteRef(r2)],
				[]
			),
			...(c9 === undefined || check === undefined
				? []
				: [sameKeyArm(w, head, check, [], [fresh, old], markers(true, false))]),
			...(cm === undefined
				? []
				: [
						provedCore(
							"keyed",
							[
								...all.map((f) => head.requested(f)),
								...all.map((f) => head.requested(f)),
								...markers(false, true)
							].map((e) => target(e)),
							[cteRef(r1)],
							[not(storedAt(w, spec.reach, atFields(w, relation.name, pk, inCol), [], "key"))]
						)
					])
		])
		const ast = guardedPut(w, ctes, body, (rv) => [first(rv), ...more.map((arm) => arm(rv))], text)
		return { ast, result, ...shared }
	})
}

/** A re-placement's spec: a put of an owner whose rows may move a unique value at `moved` (put/choose.ts OwnerPayload
 * `replaced`), and the owner's row as its table stores it, every column it inserts again. */
interface ReplaceSpec extends PutSpec {
	readonly moved: NonEmptyReadonlyArray<LawField>
	readonly layout: RowLayout
}

/**
 * The re-placement of the stored owners a put may move a unique value of (put/choose.ts OwnerPayload `replaced`): one
 * statement that deletes every stored row at the input's key whose moved fields differ from its fact's, and inserts each
 * again with the fact's payload and every other column as the deleted row held it, its counts, ends, stamps and the
 * law columns its families draw, never recomputed; a generated field PostgreSQL computes again from the row.
 *
 *   WITH "r1"(...) AS (<input>), ["r4" AS (<same-key check>),]
 *   "r2" AS (DELETE FROM "s"."o" AS "r3" USING "r1" WHERE "r3"."k" = "r1"."c1" AND ("r3"."m", ...) <> ("r1"."cm", ...)
 *            [AND NOT EXISTS (SELECT 1 FROM "r4")] RETURNING "r3".<every stored column>),
 *   "r5" AS (SELECT count(*) FROM "r2"),
 *   "r6" AS (INSERT INTO "s"."o" AS "r7" (<every stored column>)
 *            SELECT <payload from r1, every other column from r2> FROM "r2" JOIN "r1" ON <key> CROSS JOIN "r5" ORDER BY <key>
 *            RETURNING <the new fact>),
 *   "r8" AS (SELECT <the new fact>, <the old fact> FROM "r6" JOIN "r2" ON <key>)
 *   SELECT "r8".…::text ... FROM "r8"
 *
 * Every row it inserts reads the one row of the deletion's count, so PostgreSQL finishes the DELETE before it inserts
 * any row: no inserted row meets a deleted one at a unique object, so two owners swapping a unique value are re-placed
 * by one statement, where an UPDATE checks each row at once and raises 23505 (put/choose.ts movingFields). The DELETE
 * and the INSERT are one statement, so an owner axis, immediate, finds each deleted owner's key again at its end. Its
 * stored members' copies of the payload are written in the same statement (write/family/copies.ts), from the rows as it
 * leaves them. Each returned row is the new fact and the old one, an update's (`PutResult` `update`); a same-key pair
 * within its input is refused as the update refuses one.
 */
export const buildReplace = <T extends StatementText>(
	w: StatementWriting<T>,
	spec: ReplaceSpec
): UpdateStatement<T> => {
	const { relation, input, moved, layout } = spec
	const at = `put re-place ${relation.name}`
	return buildStatement(w, ownBuild, () => {
		const head = putHead(w, spec, at)
		const { all, pk, payload, r1, r2, r3, inCol, ctes, column } = head
		const check = sameKeyCheck(w, input, head)
		const columns = layoutColumns(layout)
		const payloadAt = new Map(payload.map((f) => [fieldColumnKey(f), f] as const))
		const generated = all.filter((f) => f.writing.kind === "generated")
		/** The DELETE's returned columns: every stored column the row layout holds, and each generated field. */
		const deleted = new Map<ColumnKey, string>(
			[...columns.map((c) => c.key), ...generated.map(fieldColumnKey)].map((key) => [
				key,
				w.cx.supply.column(internal("re-placed stored column"))
			])
		)
		const deletedAt = (key: ColumnKey): string => defined(deleted.get(key), `the column ${key}`)
		const storedColumn = (t: string, key: ColumnKey): Expr => {
			const c = columns.find((x) => x.key === key)
			return col(
				t,
				c === undefined
					? column(
							defined(
								generated.find((f) => fieldColumnKey(f) === key),
								`the field ${key}`
							)
						)
					: installed(w, relation.name, c.column)
			)
		}
		/** The stored rows at the input's keys whose moved fields differ from their facts'. */
		const reach = (t: string): Expr =>
			and(
				concatNonEmpty(
					joinedAtKey(
						w,
						relation.name,
						t,
						{ name: r1, at: r1 },
						mapNonEmpty(pk, (field) => ({ field, column: head.inputs.of(field) }))
					),
					[
						factNe(
							{
								fields: moved,
								typeOf: (f) => f.type,
								left: (f) => col(t, column(f)),
								right: inCol
							},
							w.names
						),
						...(check === undefined ? [] : [noSharedKey(check.r4)])
					]
				)
			)
		ctes.push(
			cte(
				r2,
				storedDelete(w, spec.reach, {
					with: { kind: "none" },
					alias: r3,
					using: [cteRef(r1)],
					where: [reach(r3)],
					returning: [...deleted].map(([key, c]) => targetAs(storedColumn(r3, key), c))
				})
			)
		)
		const barrier = w.cx.supply.relation(internal("deletions finished"))
		ctes.push(
			cte(
				barrier,
				select(
					provedCore(
						"oneRow",
						[targetAs(countStar(), w.cx.supply.column(internal("deletions")))],
						[cteRef(r2)],
						[]
					)
				)
			)
		)
		const d = w.cx.supply.relation(internal("re-placed row"))
		const into = w.cx.supply.relation(internal(`re-inserted ${relation.name}`))
		const inserted = w.cx.supply.relation(internal("re-insert"))
		const fresh = fieldColumns(all, () => w.cx.supply.column(internal("new column")))
		const old = fieldColumns(all, () => w.cx.supply.column(internal("old column")))
		/** A re-inserted row's value at a stored column: the fact's at a payload field, the deleted row's elsewhere. */
		const value = (c: RowColumn): Expr => {
			const f = payloadAt.get(c.key)
			return f === undefined ? col(d, deletedAt(c.key)) : storedAs(w, inCol(f), c.type)
		}
		const keyEq = (
			left: string,
			leftCol: (f: LawField) => string,
			right: string,
			rightCol: (f: LawField) => string
		) =>
			and(
				mapNonEmpty(pk, (f) =>
					typedEq(f.type, col(left, leftCol(f)), col(right, rightCol(f)), w.names)
				)
			)
		ctes.push(
			cte(
				inserted,
				storedInsert(spec.reach, {
					with: { kind: "none" },
					alias: { kind: "as", name: into },
					onConflict: { kind: "none" },
					columns: columns.map((c) => installed(w, relation.name, c.column)),
					source: keyOrderedSource(
						w,
						select(
							provedCore(
								"keyed",
								columns.map((c) => target(value(c))),
								[
									{
										kind: "joins",
										first: cteRefAs(r2, d),
										steps: [
											{
												kind: "on",
												source: cteRef(r1),
												on: keyEq(d, (f) => deletedAt(fieldColumnKey(f)), r1, head.inputs.of)
											},
											{
												kind: "cross",
												source: cteRefAs(barrier, w.cx.supply.relation(internal("after deletions")))
											}
										]
									}
								],
								[]
							)
						),
						mapNonEmpty(pk, (f) => asc(col(d, deletedAt(fieldColumnKey(f)))))
					),
					returning: fresh.pairs.map((p) => targetAs(col(into, column(p.field)), p.column))
				})
			)
		)
		ownerCopies(
			w,
			ctes,
			spec.reach,
			relation,
			changesThrough(relation, (c) => c.kind === "field" && payloadAt.has(fieldColumnKey(c.field))),
			[],
			(t) => ({
				at: (key) => {
					const f = payloadAt.get(key)
					return f === undefined ? undefined : inCol(f)
				},
				reach: () => ({ from: [cteRef(r1)], where: [reach(t)] })
			})
		)
		const both = w.cx.supply.relation(internal("re-placed facts"))
		ctes.push(
			cte(
				both,
				select(
					provedCore(
						"keyed",
						[
							...fresh.pairs.map((p) => targetAs(col(inserted, p.column), p.column)),
							...old.pairs.map((p) =>
								targetAs(col(r2, deletedAt(fieldColumnKey(p.field))), p.column)
							)
						],
						[
							{
								kind: "joins",
								first: cteRef(inserted),
								steps: [
									{
										kind: "on",
										source: cteRef(r2),
										on: keyEq(inserted, fresh.of, r2, (f) => deletedAt(fieldColumnKey(f)))
									}
								]
							}
						],
						[]
					)
				)
			)
		)
		const text = (alias: string) =>
			[...fresh.pairs, ...old.pairs].map((p) =>
				returnedColumn(col(alias, p.column), p.field.type, p.column)
			)
		const result: UpdateResult = {
			kind: "update",
			relation: relation.name,
			columns: [...factHeading(all), ...factHeading(all)],
			fields: fieldNames(all),
			key: fieldNames(pk)
		}
		const shared = {
			role: "member",
			needs: inputNeeds(input),
			returning: {
				cte: both,
				kind: "both",
				added: { columns: fresh, conditions: [] },
				removed: { columns: old, conditions: [] }
			}
		} as const
		if (check === undefined) {
			return {
				ast: {
					...returnedRows("keyed", text(both), [cteRef(both)], []),
					with: { kind: "ctes", recursive: false, ctes }
				},
				result,
				...shared
			}
		}
		const c9 = w.cx.supply.column(internal("same-key marker"))
		/** The verdict rows: every new fact with the old one it displaced, then the same-key pair. */
		const body: Select["body"] = unionAll("disjoint", [
			provedCore(
				"keyed",
				[
					...[...fresh.columns, ...old.columns].map((c) => targetAs(col(both, c), c)),
					targetAs(lit.bool(false), c9)
				],
				[cteRef(both)],
				[]
			),
			sameKeyArm(w, head, check, [], [fresh, old], [lit.bool(true)])
		])
		const ast = guardedPut(w, ctes, body, (rv) => [sameKeyRefusal(spec, rv, c9, fresh.of)], text)
		return { ast, result, ...shared }
	})
}

/**
 * An update's held check (write/frontend/compile.ts HeldCheck), where its put cannot refuse a missing key itself: its own
 * statement over the facts its put reads, read as the put reads them (`factsHead`), that refuses the least fact at a key `relation` holds no row at as missing, its
 * relation's name and the fact's key its DETAIL, and else returns one row. A put chosen `updateFrom` refuses that row
 * in its own UPDATE ... FROM (`buildUpdateFrom` `missing` `refused`), so it has none. Every other target forces it:
 * `insertHalf` and an owner's put of no payload or a recount have no UPDATE to fold it into, its first statement an
 * insert; `deleteThenInsert`, `uniqueSplit` and an owner's `replaced` payload begin with a displacing deletion, after
 * which a displaced row's key is no longer stored, so only a statement before it reads the stratum's start; an owner's
 * `inPlace` UPDATE could hold it (docs/open-work.md UPDATE-OWNER-HALF); and a family member's update is written by its
 * family statements, which no check folds into. It runs at the start of its stratum, so the
 * rows it reads are the state the stratum starts from, and every key it reads is one the call borrows exclusively, so no
 * other writer changes them before the put.
 *
 *   WITH "r1"(...) AS (<the put's input>),
 *        "rv"(<key>, "missing") AS MATERIALIZED (SELECT <key>, NOT EXISTS (<probe of the relation at the key>) FROM "r1"),
 *        "rw"(...) AS (SELECT 8, '23Z01', '<relation>', <key DETAIL> FROM "rv" WHERE "missing" ORDER BY 1, 4 LIMIT 1)
 *   SELECT 'true' FROM "rv" WHERE NOT EXISTS (SELECT 1 FROM "rw" WHERE "s"."<refuse>"(...)) LIMIT 1
 */
export const buildHeldCheck = (
	w: StatementWriting<UnprintedSql>,
	spec: PutFacts
): WriteStatement<HeldCheckResult> => {
	const { relation } = spec
	const at = `held check ${relation.name}`
	return buildStatement(w, ownBuild, () => {
		const { pk, r1, inCol, ctes } = factsHead(w, spec, at)
		const rv = w.cx.supply.relation(internal("verdicts"))
		const keys = fieldColumns(pk, (f) => w.cx.supply.column(internal(`key ${f.name}`)))
		const missing = w.cx.supply.column(internal("missing"))
		const verdicts: Cte = {
			name: rv,
			materialized: "MATERIALIZED",
			query: simpleSelect(
				[
					...pk.map((f) => targetAs(inCol(f), keys.of(f))),
					targetAs(
						not(storedAt(w, spec.reach, atFields(w, relation.name, pk, inCol), [], "key")),
						missing
					)
				],
				[cteRef(r1)],
				[]
			)
		}
		const guarded = refusalGuard(w.cx, {
			schema: w.names.schema,
			verdicts: rv,
			arms: [
				{
					rank: refusalRank.missing,
					when: col(rv, missing),
					refusal: {
						kind: "missing",
						relation: relation.name,
						key: pk.map((f) => ({ field: f.name, expr: col(rv, keys.of(f)), type: f.type }))
					}
				}
			]
		})
		const output = w.cx.supply.column(internal("held"))
		return {
			ast: {
				...provedSelect(
					"oneRow",
					[targetAs(lit.text("true", types.text), output)],
					[cteRef(rv)],
					[guarded.guard()]
				),
				limit: rowCount(lit.int(1, types.integer)),
				with: { kind: "ctes", recursive: false, ctes: [...ctes, verdicts, guarded.cte] }
			},
			role: "probe",
			result: { kind: "heldCheck", relation: relation.name },
			needs: inputNeeds(spec.input)
		}
	})
}
