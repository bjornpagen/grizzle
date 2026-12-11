import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr } from "effect"
import { catchRefusal, Refusal } from "#compiler/core/canonical.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import { DagTemplates } from "#compiler/ir/dag-digest.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import { always } from "#compiler/ir/needs.ts"
import type { PhysicalNames } from "#compiler/ir/physical.ts"
import type { DeltaSide } from "#compiler/ir/rel.ts"
import { type ActionAt, actionsAt, type StratumAt, strataAt } from "#compiler/ir/stratum.ts"
import type { ReadBack } from "#compiler/ir/write.ts"
import { evidenceCatalog } from "#compiler/laws/model/catalog.ts"
import { generations, reality } from "#compiler/laws/model/generation.ts"
import type { LowerContext } from "#compiler/lower/conservative/context.ts"
import { dispatchNode } from "#compiler/lower/conservative/dispatch.ts"
import { lowerConservative } from "#compiler/lower/conservative/index.ts"
import type {
	BoundCarrier,
	BoundCarrierOf,
	ConservativeProgram,
	DeltaRelation,
	ReadBackAdmission
} from "#compiler/lower/conservative/types.ts"
import { roleUpdates } from "#compiler/physical/ddl/roles.ts"

import type { CarrierScope } from "#compiler/runtime/write/steps.ts"
import type { UnprintedSql } from "#compiler/sql/ast.ts"
import { emitText, costChosen } from "#compiler/sql/emit.ts"
import { emptyNameMap, freshNames } from "#compiler/sql/naming.ts"
import {
	buildFillCarriers,
	type CarrierSource,
	type FactsSource,
	type CarrierDeclaring,
	carrierField,
	carrierRows,
	type WriteCarrier,
	CarrierSupply,
	emptyStash,
	nodeRows,
	relationCarrier
} from "#compiler/write/carriers/carriers.ts"
import { buildDisplacingDelete, buildExactDelete } from "#compiler/write/delete/exact.ts"
import {
	buildEntryCheck,
	type EntryCheck,
	type WriteWorld
} from "#compiler/write/entry/precheck.ts"
import { rowLayout } from "#compiler/write/family/statements.ts"
import {
	viaRows,
	type WriteFrontend,
	type WrittenRelation
} from "#compiler/write/frontend/compile.ts"
import { type FamilyNode, foldedPut } from "#compiler/write/frontend/schedule.ts"
import { inPlaceOf, movingFields, payloadOf } from "#compiler/write/frontend/targets.ts"
import {
	outsideInput,
	type RereadInput,
	unproved,
	type WriteInput
} from "#compiler/write/insert/input.ts"
import { buildInsert } from "#compiler/write/insert/protocol.ts"
import {
	type CarrierResult,
	type DeleteResult,
	type EntryCheckResult,
	factHeading,
	type InsertResult,
	keyFirst,
	type PutPayload,
	readHeading,
	type StatementShare,
	writeContext,
	type WriteNames,
	type WriteStatement,
	type StatementWriting
} from "#compiler/write/insert/statement.ts"
import { buildReplace, buildUpdateFrom, type PutStatement } from "#compiler/write/put/statement.ts"
import { breachGuard } from "#compiler/write/refusal.ts"
import { actionReach } from "#compiler/write/stored.ts"

/** Where a carrier around the strata runs: a snapshot's, a delta's. */
const around: CarrierScope = Object.freeze({ kind: "around" })

/** One step of the conservative realization:
 * - `carrier`, a carrier's emptying or fill: a member's, at the start of its stratum, or, with no stratum, a snapshot
 *   or a delta around the strata;
 * - `action`, a statement of an action of a stratum, `action` its index there (ir.strata[stratum].actions): its insert
 *   or deletion, whose rows are its changes (`changeTags`);
 * - `readBack`, a read-back's conservative lowering, admitting its write's caller parameters itself where no step
 *   precedes it, a ChangeSet of reads alone (lower/conservative/types.ts ReadBackAdmission);
 * - `check`, a query entry's check of an addition's facts;
 * - `family`, a family statement of a stratum, where its schedule runs it among the stratum's actions. */
type ConservativeStep =
	| {
			readonly kind: "carrier"
			readonly statement: WriteStatement<CarrierResult>
			/** Where it runs among the strata, and what it casts into stored relations' types (CarrierScope). */
			readonly scope: CarrierScope
	  }
	| {
			readonly kind: "action"
			readonly statement: WriteStatement<InsertResult | DeleteResult> | PutStatement
			readonly relation: WrittenRelation
			readonly stratum: StratumAt
			readonly action: ActionAt
	  }
	| {
			readonly kind: "readBack"
			readonly read: ReadBack
			readonly program: ConservativeProgram
			readonly admission: ReadBackAdmission
	  }
	| {
			readonly kind: "check"
			readonly statement: WriteStatement<EntryCheckResult>
			readonly stratum: StratumAt
	  }
	| { readonly kind: "family"; readonly stratum: StratumAt; readonly node: FamilyNode }

/** A delta's two sides: a relation's by state comparison, or a world relation's empty delta, created and never filled. */
interface DeltaCarriers {
	readonly added: WriteCarrier
	readonly removed: WriteCarrier
}

export interface ConservativeWrite {
	/** Every step in execution order, all inside the write's one transaction. */
	readonly steps: ReadonlyArray<ConservativeStep>
	readonly carriers: ReadonlyArray<WriteCarrier>
	readonly deltas: Readonly<Record<string, DeltaCarriers>>
	/** The context its statements were lowered in, which its admission is built in (write/program/admission.ts). */
	readonly cx: LowerContext
}

interface ConservativeWriteOptions {
	/** The installed names of the relations the statements write, their tables among them, which its statements reach
	 * only through write/stored.ts. */
	readonly names: WriteNames
	/** The names the members and read-backs read their relations under: reality's own, or a role's views. */
	readonly reads: PhysicalNames
	/** The statements the compilation's optimized artifact built, which an equal request shares. */
	readonly share: StatementShare<UnprintedSql>
	/** How its carriers are declared, the compiled write's (write/schedule/plan.ts WritePlan `declaring`). */
	readonly carriers: CarrierDeclaring
	/** What the write is compiled as, the compiled write's (write/program/compile.ts PrepareWriteOptions `world`): a
	 * role's, whose names a query entry's check calls. */
	readonly world: WriteWorld
}

/** Who runs the realization's UPDATEs: reality, or the role whose checked schema the frontend was compiled over, with the
 * columns its grants let it update. */
const updaterOf = (frontend: WriteFrontend) => {
	const world = frontend.schema.world
	return world.kind === "role"
		? { kind: "role" as const, updates: roleUpdates(frontend.laws, world) }
		: reality
}

const realize = (frontend: WriteFrontend, options: ConservativeWriteOptions): ConservativeWrite => {
	const { ir } = frontend
	/** Whether a relation owns a family, whose count and ends grizzle draws on the owner's row. */
	const ownsFamily = (relation: string): boolean =>
		Arr.some(frontend.laws.families, (f) => f.owner.name === relation)
	/** The templates of the realization's keys and digests, its write's and its read-backs', as a compile's. */
	const templates = new DagTemplates("derivation")
	/** The carrier of each carried bound input, by its parameter, filled first among its stratum's steps: each one's one
	 * evaluation, in the state the strata before it left, which every member and read-back that reads the parameter
	 * reads (ir/write.ts BoundInput). The supply types carriers through this lowering, so they are held here once made,
	 * before any statement reads one. */
	const bound = new Map<ParamId, BoundCarrier>()
	const boundRows: BoundCarrierOf = (param) => bound.get(param)
	const w: StatementWriting<UnprintedSql> = writeContext(ir.dag, {
		binding: costChosen,
		templates,
		names: options.names,
		basis: {
			base: frontend.schema.definitions(),
			catalog: evidenceCatalog(frontend),
			world: options.world
		},
		reads: options.reads,
		params: frontend.params,
		/** The conservative realization lowers every described member by the conservative baseline. */
		dispatch: dispatchNode,
		share: options.share,
		generation: generations(frontend.laws, updaterOf(frontend)),
		copies: frontend.laws.copies,
		bound: boundRows
	})
	const supply = new CarrierSupply(options.carriers)
	const steps: Array<ConservativeStep> = []
	const carry = (carrier: WriteCarrier, source: CarrierSource, scope: CarrierScope) => {
		steps.push(
			Object.freeze({
				kind: "carrier",
				statement: buildFillCarriers(w, [{ carrier, source }], () => []),
				scope
			})
		)
	}

	/** 1. The state snapshots of the relations whose deltas a read-back names, each read as the role reads it: through
	 * the role's view of a whole entry, or, for a relation it writes through a query entry, its stored rows through the
	 * entry's reach (write/stored.ts), exactly the entry's rows, so the comparison is the entry's own change. */
	const snapshots = Arr.flatMap(frontend.deltas, (named) => {
		if (named.kind === "empty") {
			return []
		}
		const { relation } = named
		const snapshot = relationCarrier(supply, relation)
		const read: FactsSource = named
		carry(snapshot, { kind: "relation", relation, read }, around)
		return [{ relation, snapshot, read }]
	})

	for (const [s, { actions, outside, family }] of strataAt(ir.strata)) {
		for (const input of Arr.filter(
			ir.bound,
			(b) => b.at.kind === "stratum" && b.at.stratum === s
		)) {
			const carrier = supply.next(
				Arr.map(input.node.heading, (c) => ({ name: c.name, type: c.type })),
				nodeRows([input.node], `relation parameter ${input.param}`)
			)
			carry(carrier, { kind: "node", node: input.node }, { kind: "stratum", stratum: s })
			bound.set(input.param, carrierRows(carrier))
		}
		const check = (input: WriteInput, entryCheck: EntryCheck) =>
			steps.push(
				Object.freeze({
					kind: "check",
					statement: buildEntryCheck(w, input, entryCheck),
					stratum: s
				})
			)
		for (const refused of outside) {
			const reads = refused.reads
			check(
				reads.kind === "slot"
					? outsideInput(reads.slot.slot, refused.entry, reads.slot.heading)
					: { kind: "described", node: reads.node, proof: unproved },
				{ kind: "outside", entry: refused.entry }
			)
		}
		/** Each action with its input, every member carried before any action's statement. */
		const placed = Arr.map(actions, (action) => {
			const { info } = action
			const reads = info.reads
			if (reads.kind === "described") {
				/** Typed by the relation's columns, not the member's heading, so the fill casts each value into its
				 * column's type and the carrier holds the facts as they are written: a member column typed only
				 * compatibly, such as numeric(12,4) into numeric(10,2), changes value under that cast.
				 * A deletion writes nothing, so its member is carried as it is compared, each column of its field's
				 * base type with the typmod and no domain or refinement domain (`CastInto` "compare"):
				 * a member value outside the field's domain then matches no fact, as it does when the deletion reads
				 * the member directly, instead of raising the domain's check at the fill. */
				const fields = Arr.filter(keyFirst(info.relation), (f) =>
					Arr.some(info.heading, (c) => c.name === f.name)
				)
				const carrier = supply.next(
					readHeading(action.op, factHeading(fields)),
					nodeRows([reads.node], "a member")
				)
				carry(
					carrier,
					{ kind: "node", node: reads.node },
					{
						kind: "member",
						relations: [info.relation.name],
						stratum: s
					}
				)
				const input: RereadInput = { kind: "carrier", carrier, family: [], proof: unproved }
				return { action, input }
			}
			return { action, input: reads.slot.input }
		})
		/** The stratum's family statements that run before the action at `index`, each once. */
		const familyRun = new Set<number>()
		const familyBefore = (index: number): void => {
			for (const [f, at] of family.entries()) {
				if (at.at <= index && !familyRun.has(f)) {
					familyRun.add(f)
					steps.push(Object.freeze({ kind: "family", stratum: s, node: at.node }))
				}
			}
		}
		for (const [i, { action, input }] of actionsAt(placed)) {
			familyBefore(i)
			const relation = action.info.relation
			const reach = actionReach(w, relation.name, action.info)
			const statement = (built: WriteStatement<InsertResult | DeleteResult> | PutStatement) =>
				steps.push(
					Object.freeze({ kind: "action", statement: built, relation, stratum: s, action: i })
				)
			/** An addition's precheck through a filtered query entry: its facts inside the entry, and none at a unique
			 * object of a fact outside it (entry/precheck.ts); none for a write that holds every row of its relation,
			 * outside which no fact stands (analysis/schema.ts HeldRows). */
			const precheck = () => {
				const rows = viaRows(action.info.entry)
				if (rows.kind === "filtered") {
					if (options.world.kind !== "role") {
						throw new Error(
							`the check of the query entry ${rows.entry.entry} in a write realized as reality's`
						)
					}
					check(input, {
						kind: "membership",
						entry: rows.entry,
						relation,
						probes: relation.uniques.probes
					})
				}
			}
			/** The insert protocol for an insertion, stamping the instants its rows leave out, or a put's insert half,
			 * which states every one, with what it finds stored at a requested key (write/program/compile.ts). */
			const insert = (
				spec: { readonly of: "insert" } | { readonly of: "put"; readonly half: PutPayload }
			) => {
				statement(
					buildInsert(
						w,
						spec.of === "insert"
							? { relation, reach, input, of: "insert", stamps: action.info.stamps }
							: { relation, reach, input, ...spec }
					)
				)
			}
			switch (action.op) {
				case "delete": {
					const additions = Arr.flatMap(placed, (b) =>
						b.action.relation === action.relation && b.action.op !== "delete" ? [b.input] : []
					)
					statement(buildExactDelete(w, { relation, reach, input, except: additions }))
					break
				}
				case "insert":
					precheck()
					insert({ of: "insert" })
					break
				case "put": {
					const payload = payloadOf(relation)
					/** Whether the stratum's family additions write the put's payload (write/frontend/schedule.ts
					 * FoldedPut), which its own statements then leave as they find it. */
					const reads = action.info.reads
					const folded =
						reads.kind === "slot" && foldedPut(family, relation.name, reads.slot.slot) !== undefined
					if (ownsFamily(relation.name)) {
						precheck()
						const set = inPlaceOf(action.info.entry, payload)
						if (!folded && isNonEmpty(set)) {
							/** An owner whose rows may move a unique value re-places them first (write/put/choose.ts
							 * OwnerPayload `replaced`), here wherever its payload decides one, proved or not. */
							const moved = movingFields(relation, set)
							if (isNonEmpty(moved)) {
								statement(
									buildReplace(w, {
										relation,
										reach,
										input,
										inPlace: { payload: set },
										moved,
										layout: rowLayout(
											defined(frontend.laws.relations.get(relation.name), "the owner's laws")
												.relation,
											frontend.laws.families
										)
									})
								)
							}
							statement(
								buildUpdateFrom(w, {
									relation,
									reach,
									input,
									inPlace: { payload: set },
									missing: "left"
								})
							)
						}
					} else {
						/** The conservative put is the displacing deletion and the insert half: every occupant at the fact's key
						 * that differs from it, at its key's range or its payload, deleted first; none for a pure set keyed by
						 * scalars alone, whose one occupant at a fact's key is the fact. */
						const key = relation.primary
						const differing = [
							...(key.kind === "range" ? [key.range] : []),
							...(payload.kind === "keyed" ? payload.fields : [])
						]
						if (isNonEmpty(differing)) {
							statement(buildDisplacingDelete(w, { relation, reach, input, differing }))
						}
						precheck()
					}
					insert({ of: "put", half: folded ? "recount" : "settled" })
					break
				}
			}
		}
		familyBefore(Number.POSITIVE_INFINITY)
	}

	/** 3. The deltas by state comparison. */
	const deltas: Record<string, DeltaCarriers> = {}
	for (const { relation, snapshot, read } of snapshots) {
		const added = relationCarrier(supply, relation)
		carry(added, { kind: "difference", side: "added", relation, read, snapshot }, around)
		const removed = relationCarrier(supply, relation)
		carry(removed, { kind: "difference", side: "removed", relation, read, snapshot }, around)
		deltas[relation.name] = Object.freeze({ added, removed })
	}
	for (const named of frontend.deltas) {
		if (named.kind !== "empty") {
			continue
		}
		const create = (): WriteCarrier => {
			const carrier = supply.next(named.heading, {
				ranks: ["none"],
				rows: "a delta the oracle holds"
			})
			const ast = emptyStash(carrier)
			steps.push(
				Object.freeze({
					kind: "carrier",
					statement: Object.freeze({
						role: "carrier" as const,
						ast,
						sql: emitText(ast, emptyNameMap, costChosen),
						params: [],
						result: Object.freeze({ kind: "carrier" as const, carriers: [carrier.name] as const }),
						needs: always
					}),
					scope: around
				})
			)
			return carrier
		}
		const added = create()
		deltas[named.name] = Object.freeze({ added, removed: create() })
	}

	/** 4. The read-backs over the post-change state, each delta read from its state-comparison carrier: the relation's
	 * own, each field in its column, or, for a query entry, its target's, each head field of the entry in the column of
	 * the target's field it names, as the optimized artifact reads its delta CTE (write/readback/lower.ts
	 * deltaSourceIn). */
	const deltaSource = (relation: string, side: DeltaSide): DeltaRelation | undefined => {
		const entry = frontend.deltaEntries.get(relation)
		const d = deltas[entry === undefined ? relation : entry.target.name]
		if (d === undefined || side === "met") {
			return undefined
		}
		const carrier = side === "added" ? d.added : d.removed
		return {
			kind: "carrier",
			carrier: carrier.name,
			table: carrier.declaration.columns,
			columns:
				entry === undefined
					? Arr.map(carrier.heading, (c) => ({ field: c.name, column: c.column }))
					: Arr.map([...entry.head], ([head, { field }]) => ({
							field: head,
							column: carrierField(carrier, field.name).column
						}))
		}
	}
	for (const read of ir.reads) {
		const admission: ReadBackAdmission = steps.length === 0 ? "own" : "write"
		const program = lowerConservative(
			{ dag: ir.dag, narrowing: unnarrowed, root: read.node },
			{
				names: options.reads,
				params: frontend.params,
				subject: {
					kind: "readBack",
					deltas: deltaSource,
					breach: breachGuard(options.names.schema),
					start: freshNames,
					templates,
					bound: boundRows,
					admission
				}
			}
		)
		if (!program.ok) {
			throw new Refusal(program.error)
		}
		steps.push(Object.freeze({ kind: "readBack", read, program: program.value, admission }))
	}

	return Object.freeze({
		steps: Object.freeze(steps),
		carriers: Object.freeze(supply.all()),
		deltas: Object.freeze(deltas),
		cx: w.cx
	})
}

/** The conservative realization of a compiled ChangeSet: the write oracle's baseline. It deduplicates at every set
 * boundary, uses no rewrite certificate, realizes every put as its definition (a described deletion of the current
 * occupants followed by the insert protocol), and computes every read-back delta by comparing the states before and
 * after the change. The write oracle compares db.apply against it and against the brute-force add-wins result, and
 * every mutable put target must agree with it in final state, counts and deltas. It runs in the write's one
 * transaction.
 *
 * Every statement is sequential, one per physical step, so each sees the writes before it and nothing relies on
 * sibling CTEs sharing a snapshot:
 *
 * 1. A state snapshot of every relation a read-back's delta names, each copied into a carrier before the first
 *    stratum. A relation the ChangeSet does not write has an empty delta the same way.
 * 2. For each stratum in order, each relation parameter the ChangeSet binds to a query that a reader in another state
 *    reads, bound on a part whose first stratum it is, evaluated once into a carrier first, in the state the strata
 *    before it left, which every reader of it reads (ir/write.ts BoundInput); one whose every reader reads the state
 *    it is evaluated in is a part of their queries, as the optimized artifact's. Then every described member is
 *    evaluated against the state before the stratum's writes and
 *    kept in a carrier filled by INSERT ... SELECT, because sequential statements consume it; an insert's or a put's
 *    carrier has the relation's column types, so it holds the member's facts as they are written, and a deletion's has
 *    each field's base type with its typmod, so it holds the member as the deletion compares it; an enumerated member
 *    is its relation parameter, which never changes. Then each action in the front end's dependency order:
 *    - a deletion is the exact deletion of its member, D EXCEPT A over the stratum's additions to the
 *      relation, so additions win whatever the host normalized;
 *    - an insertion is the insert protocol for its relation and member shape, SELECT DISTINCT and the same-key check
 *      included for every carrier, since the baseline relies on no evidence, followed, into a range primary key, by the
 *      classification of every requested fact it did not insert;
 *    - a put is its definition whatever its relation's mutability: the deletion of the occupants at its members' keys
 *      whose payload differs, then the insert protocol as its insert half. An occupant
 *      equal to its member is not displaced, so an identical put deletes nothing and inserts an exact repeat and is
 *      unchanged; a pure set's put displaces nothing.
 *    A role's query entry adds its checks: an addition the Db's claims leave outside the world is a check of its
 *    member at the start of its stratum, and an addition into an entry is checked against the entry's membership
 *    right before its insert protocol.
 * 3. After the last stratum, each named relation's delta.added and delta.removed are the differences of its final
 *    state and its snapshot, S' \ S and S \ S', kept in carriers.
 * 4. Each read-back is lowered by the conservative query lowering over the post-change state, its Delta nodes reading
 *    those carriers, each attachment it delivers bare or as an option checking that type in its own statement
 *    (`breachGuard`).
 *
 * Every write statement returns complete facts, so the runtime can net each stratum's changes and counts across
 * strata by fact identity; each step records the change its rows are: facts an insert or a put made present, facts a
 * delete member removed, or occupants a put displaced. */
export const realizeConservative = (
	frontend: WriteFrontend,
	options: ConservativeWriteOptions
): Result.Result<ConservativeWrite, CompileError> => catchRefusal(() => realize(frontend, options))
