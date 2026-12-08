import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ConstraintName, StoredRelationName } from "#compiler/core/ids.ts"
import { factNe, typedEq } from "#compiler/ir/compare.ts"
import { changesThrough } from "#compiler/ir/copies.ts"
import { columnKeyOf, fieldNames, type LawField } from "#compiler/ir/law.ts"
import type { Needs } from "#compiler/ir/needs.ts"
import type { StatementRole } from "#compiler/ir/products.ts"
import type { KeySet, Heading } from "#compiler/ir/rel.ts"
import { WriteParams } from "#compiler/lower/conservative/context.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import { namesOrUnit } from "#compiler/runtime/lower/tree.ts"
import type {
	Assignment,
	Cte,
	EmittedSql,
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
	cte,
	cteRef,
	join,
	lit,
	provedCore,
	provedSelect,
	select,
	target,
	targetAs,
	types,
	unionAll
} from "#compiler/sql/build.ts"
import { assignments } from "#compiler/sql/generation.ts"
import { internal, namedBody, NameSupply } from "#compiler/sql/naming.ts"
import { type FieldColumns, fieldColumns } from "#compiler/write/defined.ts"
import { ownerCopies, type UpdateBody, updateWithCopies } from "#compiler/write/family/copies.ts"
import { arbiterLaw, type WrittenRelation } from "#compiler/write/frontend/compile.ts"
import {
	inputGuarantees,
	inputFamily,
	inputNeeds,
	inputStated,
	keyGeneratedRead,
	keyUniqueBy,
	noSharedKey,
	type RelationInput,
	readInput,
	sameKeyCte,
	uncarriedKeyGenerations,
	type WriteInput
} from "#compiler/write/insert/input.ts"

import {
	keyFirst,
	keyOrderedSource,
	requestedValue,
	returnedColumn,
	type ReturnedColumn,
	returnedRows,
	type Returning,
	type WithSelect,
	type WriteContext,
	type StatementWriting,
	writtenFields,
	factHeading
} from "#compiler/write/insert/statement.ts"
import { buildProbe, ownRefusal, probeArms, unseenAt } from "#compiler/write/insert/unique.ts"
import { joinedAtKey } from "#compiler/write/probe.ts"
import type { InPlace, KeyArbiter } from "#compiler/write/put/choose.ts"
import { type RefusalArm, refusalGuard, refusalRank } from "#compiler/write/refusal.ts"

/** What the rows of a put statement that updates in place mean. A refusal is never a row: a same-key pair within the
 * input and a unique object's refusal raise. */
export type PutResult =
	| {
			readonly kind: "upsert"
			readonly relation: StoredRelationName
			readonly columns: Heading
			/** The complete fact, positions 0 to fields.length - 1, key first. */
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
	| {
			readonly kind: "update"
			readonly relation: StoredRelationName
			readonly columns: Heading
			readonly fields: ReadonlyArray<string>
			readonly key: KeySet
			readonly old: number
	  }

/** One put statement, in the shape of `WriteStatement`.
 *
 * The put statements that update in place, on a mutable relation.
 *
 * The DELETE-then-insert pair is the displacing deletion (delete/) followed by the insert protocol as the put's insert
 * half (insert/); this module builds the two targets that replace the pair on a mutable relation. Each is one
 * statement in the write chain's form, the input CTE then the data-modifying CTE then an outer SELECT that casts every
 * column to its result text, and each returns complete facts, so the outcome's
 * deltas and counts are read and netted by fact identity:
 *
 * - ON CONFLICT DO UPDATE, an enumerated put. The input is the host-normalized relation parameter, a set
 *   unique on the key, so one INSERT never proposes two rows at one key (which PostgreSQL refuses with
 *   21000 for DO UPDATE):
 *
 *     WITH "r1"(...) AS (SELECT ... FROM (SELECT pg_catalog.unnest($1::...[]) ...) AS "r0"),
 *     "r2" AS (INSERT INTO "s"."t" AS "r3" (k..., p...) SELECT ... FROM "r1" ORDER BY k...
 *              ON CONFLICT (k...) DO UPDATE SET "p" = EXCLUDED."p", ...
 *                WHERE ("r3"."p", ...) <> (EXCLUDED."p", ...)
 *              RETURNING "r3"."k" AS ..., "r3"."p" AS ...)
 *     SELECT "r2".…::text ... FROM "r2"
 *
 *   Every returned row is a fact the put made present: inserted, or updated because its payload differed. An occupant
 *   equal to its member satisfies neither and returns nothing, so an identical put is no-change.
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
 * The UPDATE reports a same-key pair within its input as the insert protocol does: the statement changes nothing, and
 * the outer SELECT's second arm returns the input's facts at that key with the marker c9 true, the key law, never an
 * abort. */
export interface PutStatement<T extends StatementText = EmittedSql> {
	readonly role: StatementRole
	readonly ast: WithSelect
	readonly sql: T
	readonly params: ReadonlyArray<WriteParamSlot>
	readonly result: PutResult
	/** What its rows need of the call's inputs (`WriteStatement`). */
	readonly needs: Needs
	readonly returning: Returning
}

/** Builds one statement with fresh names numbered from the context's start and fresh placeholders, its text the
 * context's (the counterpart of `buildStatement` for the put results). */
const buildPut = <T extends StatementText>(
	w: StatementWriting<T>,
	build: (supply: NameSupply) => {
		readonly ast: WithSelect
		readonly result: PutResult
		readonly needs: Needs
		readonly returning: Returning
	}
): PutStatement<T> => {
	const supply = new NameSupply(w.start)
	const placeholders = new WriteParams()
	w.cx.beginWriteStatement(supply, placeholders)
	const built = build(supply)
	const params = [...placeholders.slots]
	const sql = w.text(built.ast, supply.map())
	return Object.freeze({
		role: "member" as const,
		ast: built.ast,
		sql,
		params: Object.freeze(params),
		result: built.result,
		needs: built.needs,
		returning: built.returning
	})
}

/** A put's spec. A same-key pair within the input raises the law of the relation's primary key. */
interface PutSpec {
	readonly relation: WrittenRelation
	readonly input: WriteInput
	/** The payload its choice proved it may update in place (`InPlace`). */
	readonly inPlace: InPlace
}

/** An upsert's spec: its enumerated slot's relation input and the primary key compared for equality that is its ON
 * CONFLICT arbiter. Its insert arm probes the relation's unique objects besides the arbiter. */
interface UpsertSpec extends PutSpec {
	readonly input: RelationInput
	readonly arbiter: KeyArbiter
}

/** The shared head of every put statement: the input CTE r1 reading the member as facts of the relation, cast into its
 * column types, and the same-key check r4 when the input is not proved unique on the key.
 *
 * The least key that occurs twice, so the witness never depends on the plan. */
const putHead = (w: WriteContext, spec: PutSpec, supply: NameSupply, at: string) => {
	const { relation, input } = spec
	const payload = spec.inPlace.payload
	const guarantees = inputGuarantees(input)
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
	const pk = relation.primaryFields
	const scan = supply.relation(internal("input scan"))
	const r1 = supply.relation(internal("input"))
	const r2 = supply.relation(internal("put"))
	const r3 = supply.relation(internal(`target ${relation.name}`))
	const r4 = keyUniqueBy(guarantees.keyUnique)
		? undefined
		: supply.relation(internal("same-key check"))
	const inputs = fieldColumns(written, () => supply.column(internal("input column")))
	const carriedInputs = fieldColumns(carried, (f) => inputs.of(f))
	const keys = fieldColumns(r4 === undefined ? [] : pk, () =>
		supply.column(internal("same-key column"))
	)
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
				...keyGeneratedRead(w, supply, relation, read.select, carriedInputs, {
					name: r1,
					columns: inputs
				})
			]
		: [cte(r1, namedBody(read.select, namesOrUnit(inputs.columns)))]
	if (r4 !== undefined) {
		ctes.push(sameKeyCte(r4, r1, pk, keys, inCol))
	}
	const column = (f: LawField) => w.names.column(relation.name, f.name)
	/** A requested fact's value at any field (insert/statement.ts requestedValue). */
	const requested = requestedValue(w, relation, written, inCol)
	return {
		relation,
		all,
		written,
		pk,
		payload,
		r1,
		r2,
		r3,
		r4,
		keys,
		inputs,
		inCol,
		requested,
		ctes,
		column
	}
}

/** The second arm of a statement's verdict rows with a same-key check: the input's facts at the key r4 holds, in each
 * of the verdict heading's groups of fact columns, then the marker true. Every column is an input value, so none is
 * manufactured. */
const sameKeyArm = (
	w: WriteContext,
	head: ReturnType<typeof putHead>,
	r4: string,
	groups: ReadonlyArray<FieldColumns<string>>
): SetCore => {
	const r4Col = (f: LawField) => col(r4, head.keys.of(f))
	const facts = groups.flatMap((group) => group.pairs.map((p) => target(head.requested(p.field))))
	return provedCore(
		"keyed",
		[...facts, target(lit.bool(true))],
		[
			join(
				cteRef(head.r1),
				cteRef(r4),
				and(mapNonEmpty(head.pk, (f) => typedEq(f.type, head.inCol(f), r4Col(f), w.names)))
			)
		],
		undefined
	)
}

/** A put statement's outer SELECT over its verdict rows `verdicts`: the verdict CTE, the refusal CTE of
 * `arms`, and the delivered columns, `deliver` of the verdict CTE, guarded. */
const guardedPut = (
	w: WriteContext,
	supply: NameSupply,
	ctes: ReadonlyArray<Cte>,
	verdicts: Select["body"],
	arms: (rv: string) => NonEmptyReadonlyArray<RefusalArm>,
	deliver: (rv: string) => ReadonlyArray<ReturnedColumn>
): WithSelect => {
	const rv = supply.relation(internal("verdicts"))
	const verdictCte: Cte = {
		name: rv,
		materialized: "MATERIALIZED",
		query: select(verdicts)
	}
	const guarded = refusalGuard({ supply, schema: w.names.schema, verdicts: rv, arms: arms(rv) })
	return {
		...returnedRows("keyed", deliver(rv), [cteRef(rv)], guarded.guard()),
		with: { ctes: concatNonEmpty(ctes, [verdictCte, guarded.cte]), recursive: false }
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
		key: spec.relation.primaryFields.map((f) => ({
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
	supply: NameSupply,
	head: ReturnType<typeof putHead>,
	t: string,
	gates: ReadonlyArray<Expr>
): Expr =>
	and(
		concatNonEmpty(
			joinedAtKey(
				w,
				supply,
				head.relation.name,
				t,
				{ name: head.r1, at: head.r1 },
				mapNonEmpty(head.pk, (field) => ({ field, column: head.inputs.of(field) }))
			),
			[
				factNe(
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

/** INSERT ... ON CONFLICT (pk) DO UPDATE SET payload = EXCLUDED.payload WHERE (t.payload) <> (EXCLUDED.payload). */
export const buildUpsert = <T extends StatementText>(
	w: StatementWriting<T>,
	spec: UpsertSpec
): PutStatement<T> => {
	const { relation, input } = spec
	const at = `put upsert ${relation.name}`
	return buildPut(w, (supply) => {
		const head = putHead(w, spec, supply, at)
		const { all, written, pk, payload, r1, r2, r3, inCol, ctes, column } = head
		const returned = fieldColumns(all, () => supply.column(internal("returned column")))
		/** The unique probe over the insert arm, after every other name: the input is enumerated, so
		 * the host refused a pair within it at every object whose pairs are the host's. */
		const probe = buildProbe(w, supply, {
			relation,
			requested: { kind: "complete", arbiter: spec.relation.uniques.arbiter },
			checks: spec.relation.uniques.checks,
			input: r1,
			inputs: head.inputs,
			rows: "set"
		})
		if (probe !== undefined) {
			appendAll(ctes, probe.ctes)
		}
		const cU = probe === undefined ? undefined : supply.column(internal("unique marker"))
		const insert: Insert = {
			kind: "insert",
			with: undefined,
			table: w.names.relation(relation.name),
			alias: r3,
			columns: written.map(column),
			source: keyOrderedSource(
				supply,
				provedSelect(
					"keyed",
					written.map((f) => target(inCol(f))),
					[cteRef(r1)],
					probe?.gate()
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
						mapNonEmpty(payload, (f): Assignment => ({
							column: column(f),
							value: { kind: "excluded", column: column(f) }
						}))
					),
					where: factNe(
						{
							fields: payload,
							typeOf: (f) => f.type,
							left: (f) => col(r3, column(f)),
							right: (f) => ({ kind: "excluded", column: column(f) })
						},
						w.names
					),
					region: { kind: "rows", of: `the put's rows of ${relation.name} at its input's keys` }
				}
			},
			returning: returned.pairs.map((p) => targetAs(col(r3, column(p.field)), p.column))
		}
		ctes.push(cte(r2, insert))
		/** The stored rows its DO UPDATE changes, as it leaves them, whose copies its stored members hold: each payload
		 * field at the input's value (write/family/copies.ts). The rows it inserts have no members yet. */
		const payloadAt = new Map(payload.map((f) => [columnKeyOf(f.name), f] as const))
		ownerCopies(
			w,
			supply,
			ctes,
			relation,
			changesThrough(
				relation,
				(c) => c.kind === "field" && payloadAt.has(columnKeyOf(c.field.name))
			),
			[],
			(t) => ({
				at: (key) => {
					const f = payloadAt.get(key)
					return f === undefined ? undefined : inCol(f)
				},
				reach: () => ({
					from: [cteRef(r1)],
					where: putReach(w, supply, head, t, probe === undefined ? [] : [probe.gate()])
				})
			})
		)
		const columns = factHeading(all)
		const result: PutResult = {
			kind: "upsert",
			relation: relation.name,
			columns,
			fields: fieldNames(all),
			key: fieldNames(pk),
			unseen: unseenAt(spec.relation.uniques)
		}
		const returning: Returning = {
			cte: r2,
			kind: "added",
			added: { columns: returned, conditions: [] }
		}
		const text = (alias: string) =>
			returned.pairs.map((p) => returnedColumn(col(alias, p.column), p.field.type, p.column))
		if (probe === undefined || cU === undefined) {
			return {
				ast: {
					...returnedRows("keyed", text(r2), [cteRef(r2)], undefined),
					with: { ctes, recursive: false }
				},
				result,
				needs: inputNeeds(input),
				returning
			}
		}
		/** The verdict rows: every fact the upsert made present, then the probe's refusal, the requested fact and its
		 * signed ordinal. */
		const body: Select["body"] = unionAll("disjoint", [
			provedCore(
				"keyed",
				[
					...returned.columns.map((c) => targetAs(col(r2, c), c)),
					targetAs(lit.int(0, types.integer), cU)
				],
				[cteRef(r2)],
				undefined
			),
			provedCore(
				"keyed",
				[...all.map((f) => target(probe.refusalValue(f))), target(probe.ordinal)],
				[cteRef(probe.refusal)],
				undefined
			)
		])
		const ast = guardedPut(
			w,
			supply,
			ctes,
			body,
			(rv) =>
				probeArms(ownRefusal(relation.name), probe.checks, col(rv, cU), (f) =>
					col(rv, returned.of(f))
				),
			text
		)
		return { ast, result, needs: inputNeeds(input), returning }
	})
}

/** UPDATE ... FROM the member, with the differs condition, RETURNING the new and the old fact. */
export const buildUpdateFrom = <T extends StatementText>(
	w: StatementWriting<T>,
	spec: PutSpec
): PutStatement<T> => {
	const { relation, input } = spec
	const at = `put update ${relation.name}`
	return buildPut(w, (supply) => {
		const head = putHead(w, spec, supply, at)
		const { all, pk, payload, r1, r2, r3, r4, inCol, ctes, column } = head
		const fresh = fieldColumns(all, () => supply.column(internal("new column")))
		const old = fieldColumns(all, () => supply.column(internal("old column")))
		const c9 = r4 === undefined ? undefined : supply.column(internal("same-key marker"))
		updateWithCopies(
			w,
			supply,
			ctes,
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
			(t): UpdateBody => ({
				from: [cteRef(r1)],
				where: putReach(w, supply, head, t, r4 === undefined ? [] : [noSharedKey(r4)]),
				set: mapNonEmpty(payload, (f): Assignment => ({ column: column(f), value: inCol(f) }))
			}),
			[]
		)
		const text = (alias: string) =>
			[...fresh.pairs, ...old.pairs].map((p) =>
				returnedColumn(col(alias, p.column), p.field.type, p.column)
			)
		const result: PutResult = {
			kind: "update",
			relation: relation.name,
			columns: [...factHeading(all), ...factHeading(all)],
			fields: fieldNames(all),
			key: fieldNames(pk),
			old: all.length
		}
		const shared = {
			needs: inputNeeds(input),
			returning: {
				cte: r2,
				kind: "both",
				added: { columns: fresh, conditions: [] },
				removed: { columns: old, conditions: [] }
			}
		} as const
		if (c9 === undefined || r4 === undefined) {
			return {
				ast: {
					...returnedRows("keyed", text(r2), [cteRef(r2)], undefined),
					with: { ctes, recursive: false }
				},
				result,
				...shared
			}
		}
		/** The verdict rows: every new fact with the old one it displaced, then the same-key pair. */
		const body: Select["body"] = unionAll("disjoint", [
			provedCore(
				"keyed",
				[
					...[...fresh.columns, ...old.columns].map((c) => targetAs(col(r2, c), c)),
					targetAs(lit.bool(false), c9)
				],
				[cteRef(r2)],
				undefined
			),
			sameKeyArm(w, head, r4, [fresh, old])
		])
		const ast = guardedPut(
			w,
			supply,
			ctes,
			body,
			(rv) => [sameKeyRefusal(spec, rv, c9, fresh.of)],
			text
		)
		return { ast, result, ...shared }
	})
}
