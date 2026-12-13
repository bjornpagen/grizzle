import { callLoad, type WriteLoad, type WriteServedAs } from "#compiler/load/compile.ts"
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type BorrowInstallation,
	lockClasses,
	lockOrder,
	memberBorrows
} from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts } from "#compiler/analysis/isolation/facts.ts"
import { propsUnder, unplaced } from "#compiler/analysis/physical/analyze.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { canonicalEquals, catchRefusal, Refusal, unwrap } from "#compiler/core/canonical.ts"
import type {
	Borrow,
	BorrowFault,
	BorrowsAt,
	GroupRead,
	LockOrder,
	SweepFacts
} from "#compiler/core/certificate.ts"
import { CompileError, ruleRefused } from "#compiler/core/errors.ts"
import { grizzleFieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import type { ColumnIdent, ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { type Prepared, prepared } from "#compiler/core/prepared.ts"
import { type Certificate, localCertificate } from "#compiler/ir/certificate.ts"
import type { ClockBinding, ClockSource } from "#compiler/ir/clock.ts"
import { type Codebook, noHistory } from "#compiler/ir/codes.ts"
import { DagTemplates } from "#compiler/ir/dag-digest.ts"
import type { ChangeSetDesc } from "#compiler/ir/desc.ts"
import type { EvidenceCatalog } from "#compiler/ir/evidence.ts"
import { isSequence, isTreeOf } from "#compiler/ir/family.ts"
import { groupStartOf, familyDrawn } from "#compiler/ir/fill.ts"
import { type ColumnKey, fieldColumnKey, familyKey, type RelationInfo } from "#compiler/ir/law.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import { type PhysicalNames, sessionTypeRef } from "#compiler/ir/physical.ts"
import {
	type ValueParamDecl,
	type ClockParamDecl,
	callerParams,
	clockedParams,
	type ProgramArtifacts,
	walkedRows
} from "#compiler/ir/products.ts"
import {
	type DeltaSide,
	edgesOf,
	type NodeOf,
	type RelDag,
	type RelNode
} from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { ReadBack } from "#compiler/ir/write.ts"
import { evidenceCatalog, type ViewEvidence } from "#compiler/laws/model/catalog.ts"
import { generations } from "#compiler/laws/model/generation.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { SharedAnalyses } from "#compiler/logical/annotate.ts"
import { evaluationWidth, readsOnlyParameters } from "#compiler/lower/conservative/call/index.ts"
import type { LowerContext } from "#compiler/lower/conservative/context.ts"
import type {
	BoundCarrier,
	BoundCarrierOf,
	DeclaredParamSlot,
	LockRank,
	ReadBackAdmission,
	WriteParamSlot
} from "#compiler/lower/conservative/types.ts"
import { isPlainQuery } from "#compiler/lower/delivery.ts"
import { emptyCtePlan } from "#compiler/lower/optimize/cte-policy/index.ts"
import { placeDeduplication } from "#compiler/lower/optimize/dedup/place.ts"
import type { DedupPlan } from "#compiler/lower/optimize/dedup/plan.ts"
import { partQuery, type TaggedPart } from "#compiler/lower/parts.ts"
import { keyedGroup } from "#compiler/lower/shapes/aggregate/index.ts"
import {
	type OptimizedDeliveryProgram,
	optimizedDispatch,
	type SentStatement,
	ShapeState
} from "#compiler/lower/shapes/index.ts"
import { noKeys } from "#compiler/lower/shapes/share/keyed.ts"
import { keySetReads } from "#compiler/lower/shapes/share/keys.ts"
import { type ShapeFacts, shapeFactsFromPlan } from "#compiler/lower/shapes/share/physical.ts"
import {
	type CarriedShare,
	noneHeld,
	planStatementShares,
	ShareIndex,
	StatementSharing
} from "#compiler/lower/shapes/share/statements.ts"
import { keyedUnion } from "#compiler/lower/shapes/union/index.ts"
import { sentHeading, sentSpec, specifiedProgram } from "#compiler/lower/template.ts"
import type { Cte, EmittedText, Select, StatementText, UnprintedSql } from "#compiler/sql/ast.ts"
import {
	AdviceScope,
	freshNames as startNames,
	NameCursor,
	type NameSupply,
	type NameSupplyStart,
	namedQuery,
	emptyNameMap
} from "#compiler/sql/naming.ts"
import {
	buildFillCarriers,
	type CarrierFilling,
	type CarrierTyping,
	type WriteCarrier,
	carrierColumns,
	carrierRows,
	memberRows
} from "#compiler/write/carriers/carriers.ts"
import { relationUniques } from "#compiler/write/insert/unique.ts"

import {
	buildAnchoredDelete,
	buildDisplacingDelete,
	buildExactDelete
} from "#compiler/write/delete/exact.ts"

import {
	type ActionEntryCheck,
	buildEntryAdmission,
	buildEntryCheck,
	type EntryCheck,
	type WriteWorld
} from "#compiler/write/entry/precheck.ts"

import { type StratumAt, strataAt } from "#compiler/ir/stratum.ts"
import type { Binding } from "#compiler/runtime/write/binding.ts"
import { noImmediate, type WriteImmediate } from "#compiler/runtime/write/flight.ts"
import { sentLayout } from "#compiler/runtime/write/nesting.ts"
import type { BorrowStep, FamilyWriteStep, WriteStep } from "#compiler/runtime/write/steps.ts"
import type { ReadCatalog } from "#compiler/sql/bind.ts"
import { costChosen, type Emitting, emitText, unprintedText } from "#compiler/sql/emit.ts"
import { countsCall } from "#compiler/write/borrow/counts.ts"
import {
	borrowStatements,
	type FilledAt,
	type FilledInput,
	type FlightBorrows,
	type KeyBindings,
	lockRanks
} from "#compiler/write/borrow/plan.ts"
import { type AddedRows, unitSql } from "#compiler/write/delete/unit.ts"
import {
	type AppendedMember,
	additionsSql,
	memberKeyOf,
	type DescribedRows,
	type OwnerRows,
	type PutOwner,
	type RowSource
} from "#compiler/write/family/additions.ts"
import {
	type Deferring,
	type EditedMember,
	familyInputs,
	refilledOnly,
	type RefillRoot,
	removalsSql
} from "#compiler/write/family/removals.ts"
import {
	layoutColumns,
	memberFamilies,
	type RowLayout,
	rowLayout
} from "#compiler/write/family/statements.ts"
import { type FamilyWriteSql, filledSlot } from "#compiler/write/family/written.ts"
import {
	compileChangeSet,
	type EnumeratedInput,
	type MemberSlot,
	type SlotGroup,
	stratumLayouts,
	transactionEvidence,
	type WriteFrontend,
	type WrittenRelation
} from "#compiler/write/frontend/compile.ts"
import type { EntryClaims } from "#compiler/write/frontend/entry.ts"
import type { PlainRefill } from "#compiler/write/frontend/refill.ts"
import { type FamilyNode, sameNode } from "#compiler/write/frontend/schedule.ts"
import { distinctByEvidence } from "#compiler/write/insert/input.ts"
import { buildInsert } from "#compiler/write/insert/protocol.ts"
import {
	beginStatement,
	type BorrowResult,
	type DeleteResult,
	type InsertResult,
	type ModifyingStatement,
	ownStatement,
	StatementShare,
	type WriteContext,
	writeContext,
	type WriteNames,
	type WriteStatement,
	type StatementWriting
} from "#compiler/write/insert/statement.ts"
import { admittedFlight } from "#compiler/write/program/admission.ts"
import {
	sentFlightOf,
	type PlacedStatement,
	type RidingReadBack,
	type SentFlight,
	resultHeading,
	settledArtifact,
	singleStatementSpec,
	taggedHeading,
	type WriteArtifact,
	writeStatementSpec
} from "#compiler/write/program/artifact.ts"
import { countedFlight } from "#compiler/write/program/counted.ts"
import { decideBinding, freshLayoutOf } from "#compiler/write/program/decide.ts"
import { insertOnly } from "#compiler/write/program/insert-only.ts"
import {
	freshNames,
	openSingleStatement,
	type ReadBackPart,
	type Riding,
	ridingFamilyStatement,
	type SharedPart,
	type WritePart
} from "#compiler/write/program/single.ts"
import { withStagedSlots } from "#compiler/write/program/slot-carriers.ts"
import { stagedFlight } from "#compiler/write/program/stages.ts"
import { choosePutTargets, type ChosenTargets, type PutChoice } from "#compiler/write/put/choose.ts"
import {
	buildReplace,
	buildHeldCheck,
	buildUpdateFrom,
	buildUpsert,
	type PutStatement
} from "#compiler/write/put/statement.ts"
import {
	carriedNames,
	carriedStash,
	type DeltaCteName,
	type DeltaHeld,
	deltaAfter,
	deltaCte,
	deltaCteName,
	deltaTarget,
	emptyDelta,
	familyAddedCte
} from "#compiler/write/readback/deltas.ts"
import {
	type DeltasOf,
	deltaSourceIn,
	lowerReadBack,
	lowerRidingReadBack,
	type ReadBackProgram
} from "#compiler/write/readback/lower.ts"
import { type DueSet, dueSet, rowLocal } from "#compiler/write/schedule/due.ts"
import {
	type ActionCheck,
	boundCarriers,
	type CarriedSide,
	type PlannedCheck,
	type PlannedRiding,
	type PlannedWrite,
	planWrite,
	type RestatedFrontend,
	restatedWrite,
	type WritePlan
} from "#compiler/write/schedule/plan.ts"

/**
 * What a write's compile reads before its lock plan: every option but its LockPlan (`CompileWriteOptions` `locks`).
 * The prepared write (`PreparedWrite`) is made under these alone, so no step of it can read the installation's borrow
 * facts.
 */
export interface PrepareWriteOptions {
	/** The installed names the statements write (`InstallNames`, `schemaArtifacts`). */
	readonly names: WriteNames
	/** The names the members and read-backs read their relations under: reality's own, or a role's views
	 * (`SchemaArtifacts.reads`). */
	readonly reads: PhysicalNames
	/** Which contexts the Db holds a fact of. */
	readonly claims: EntryClaims
	/** What the compilation writes as: reality, or a role, whose filter functions its query entries' prechecks call. */
	readonly world: WriteWorld
	/** The schema's law model and what its base's derived relations prove (`SchemaArtifacts.laws`, `.views`). */
	readonly laws: LawModel
	readonly views: ViewEvidence
	/** Each parameter bound to the database's clock (write/frontend/compile.ts FrontendOptions `clock`), whose statements
	 * print it as the reading itself. */
	readonly clock: ClockBinding
	/** Where its readings of the clock count from (write/frontend/compile.ts FrontendOptions `source`). */
	readonly source: ClockSource
	/**
	 * The catalog of the installation it writes, which every statement its transaction may send is bound over
	 * (sql/bind.ts ReadCatalog): its caller's, the one the workload planner derives from the law model, the installed
	 * names and the world's views (program/write-world.ts writeOptionsOf), as it takes its names.
	 */
	readonly catalog: ReadCatalog
}

/**
 * How a write's flight is proved at READ COMMITTED, which its compile places the borrows of (write/borrow/plan.ts): the
 * installation's borrow facts (analysis/isolation/borrows.ts BorrowInstallation), built once from the IR, and the facts
 * of a write's artifact compiled with no borrow, which the caller extracts by its role's names
 * (program/isolation/member-facts.ts compiledFacts), one set, or none where its flight sends no statement.
 */
export interface LockPlan {
	readonly installation: BorrowInstallation
	readonly facts: (artifact: SentFlight) => ReadonlyArray<MemberFacts>
}

export interface CompileWriteOptions extends PrepareWriteOptions {
	/** How its flight is proved and borrows (LockPlan). */
	readonly locks: LockPlan
}

/**
 * What a write was proved by at READ COMMITTED: the borrows the borrow rules proved its flight needs over its facts
 * (analysis/isolation/borrows.ts memberBorrows), which its borrow statements take and its judge's, every site they
 * did not prove, which generate refuses (program/isolation/certification.ts), and its reads of sealed units at no key
 * with what certification judges them by (core/certificate.ts SweepFacts, `written` among them).
 */
export interface LockProof extends SweepFacts {
	readonly borrows: ReadonlyArray<Borrow>
	readonly faults: ReadonlyArray<BorrowFault>
	/** The groups its reads read that nothing else holds (analysis/isolation/borrows.ts MemberBorrows `groups`), which the
	 * installation's served writes borrow at (program/isolation/borrows.ts groupedWrites). */
	readonly groups: ReadonlyArray<GroupRead>
	/** Every relation whose immutable facts its reads read outside every unit (analysis/isolation/borrows.ts
	 * MemberBorrows `facts`), each once in code point order: what a regrouping of the installation recompiles it for
	 * besides its groups and `written` (program/isolation/borrows.ts regroupedChanges). */
	readonly facts: ReadonlyArray<string>
	/** Every relation its flight writes, by name, each once in code point order: what a regrouping of the installation
	 * recompiles it for (program/isolation/borrows.ts regroupedChanges). */
	readonly written: ReadonlyArray<string>
}

export interface CompiledWrite extends ProgramArtifacts<WriteParamSlot> {
	/** What its flight was proved by (LockProof). */
	readonly locks: LockProof
	/**
	 * The facts of each lock kind its borrow statements take (lower/conservative/types.ts LockRank): where it compiles,
	 * each kind's place in the order its own borrows need (analysis/isolation/borrows.ts lockOrder over this write alone)
	 * and its class among them drafted from no history (lockClasses), so a write compiled in process and run as it is
	 * ranks every kind it takes; each kind's place and class in the installation's lock order once certification orders
	 * them (write/borrow/plan.ts lockRanks).
	 */
	readonly ranks: ReadonlyArray<LockRank>
	/** What its flight sends last, before COMMIT (runtime/write/flight.ts WriteImmediate, `immediateOf`). */
	readonly immediate: WriteImmediate
	/** What a loader's call of it runs first where its installation holds counts (runtime/write/flight.ts WriteCounts,
	 * `heldCountsOf`). */
	readonly counts: HeldCounts
	readonly frontend: WriteFrontend
	readonly choices: ReadonlyArray<PutChoice>
	readonly plan: WritePlan
	/** What its flight does with each rule part (write/schedule/due.ts DueSet): none, decided by one of its statements,
	 * or judged at COMMIT. */
	readonly due: DueSet
	/** The optimized artifact, the one an application runs. */
	readonly artifact: WriteArtifact
	/** Its flight in a load's form, where it is a loaded member's (load/compile.ts WriteLoad). */
	readonly load: WriteLoad
	/** Where each family statement is placed in its stratum's schedule, which every realization places it by. */
	readonly placements: ReadonlyArray<FamilyPlacement>
	/**
	 * The parameters the members and read-backs declare that a call supplies, every one but those its member binds to the
	 * database's clock, and the enumerated member slots binding fills.
	 */
	readonly params: ReadonlyArray<ValueParamDecl>
	/** The parameters its member binds to the database's clock, which its statements print as the reading. */
	readonly clocked: ReadonlyArray<ClockParamDecl>
	readonly slots: ReadonlyArray<SlotGroup>
	/** What binding one application reads besides its values, decided here (decide.ts decideBinding). */
	readonly binding: Binding
}

/** The nodes a planned write lowers: its described input, its exception's, and the region a deletion is anchored on. */
const plannedNodes = (planned: PlannedWrite): ReadonlyArray<RelNode> => {
	const inputs = [planned.input, ...(planned.op === "exactDelete" ? planned.except : [])]
	return [
		...inputs.flatMap((input) => (input.kind === "described" ? [input.node] : [])),
		...(planned.op === "anchoredDelete" ? [planned.anchor.region] : [])
	]
}

/**
 * The certificate of a share held at its keys (CarriedShare restriction, share.restricted): its copies, held as their
 * rows at the key set every read of theirs reads them at, the proof reading the copies and the nodes the key set reads
 * (keys.ts KeyAnalysis reads); none for a share that holds every row.
 */
const certifyRestriction = (facts: ShapeFacts, share: CarriedShare): void => {
	const restriction = share.restriction
	switch (restriction.kind) {
		case "whole":
			return
		case "keys":
		case "arms": {
			const reads = [...new Set(keySetReads(restriction).map((n) => n.id))]
			const copies = share.copies.map((c) => c.id)
			facts.certify(
				localCertificate(
					"share.restricted",
					[...copies, ...reads],
					copies,
					[...reads, ...copies],
					share.node.heading.map((c) => c.name)
				)
			)
		}
	}
}

/**
 * The evaluation key of `node` where a single statement holds its call's evaluation as a part of its own: a read of a
 * call's field that reads only parameters (readsOnlyParameters), by its evaluation key (lower/conservative/call/keys.ts
 * EvaluationKeys); undefined for every other node.
 */
const heldEvaluationKey = (cx: LowerContext, node: RelNode): string | undefined =>
	node.kind === "Call" && node.function.kind === "field" && readsOnlyParameters(cx, node)
		? cx.evaluationKey(node)
		: undefined

/**
 * The evaluations a single statement holds once each as a part of its own, which every part reads
 * (lower/shapes/share/statements.ts carryEvaluation): one per evaluation key (lower/conservative/call/keys.ts EvaluationKeys) of
 * the calls the field reads under `roots` read, each that reads only parameters (readsOnlyParameters), with the first
 * read of it, in the order the reads are met.
 */
const heldEvaluations = (
	cx: LowerContext,
	roots: ReadonlyArray<RelNode>
): ReadonlyArray<{ readonly read: NodeOf<"Call">; readonly key: string }> => {
	const seen = new Set<RelNode>()
	const keys = new Set<string>()
	const held: Array<{ readonly read: NodeOf<"Call">; readonly key: string }> = []
	const queue = [...roots]
	for (const node of queue) {
		if (seen.has(node)) {
			continue
		}
		seen.add(node)
		for (const input of edgesOf(node)) {
			queue.push(input)
		}
		const key = heldEvaluationKey(cx, node)
		if (key !== undefined && node.kind === "Call" && !keys.has(key)) {
			keys.add(key)
			held.push({ read: node, key })
		}
	}
	return held
}

/**
 * The parts a single statement holds before its writes, each read by the parts after it: the evaluations it holds
 * once each (heldEvaluations) and its shared sub-queries (`shares`), lowest first (ShareIndex height). A part reads
 * another only through a node below its own root, a call's read or a copy of a share, which stands strictly lower, so
 * each part follows every part it reads: an evaluation whose arguments hold a shared sub-query reads its CTE, and a
 * shared sub-query that reads a call's field reads its evaluation's. A share restricted by partners (CarriedShare
 * restriction) reads their parts too, so it stands past them (its height) and leads the parts of its height; a part
 * placed before it lowers its copies where they stand.
 */
const heldParts = (
	index: ShareIndex,
	cx: LowerContext,
	shares: ReadonlyArray<CarriedShare>,
	writes: ReadonlyArray<PlannedWrite>
): ReadonlyArray<
	| { readonly kind: "evaluation"; readonly read: NodeOf<"Call">; readonly key: string }
	| { readonly kind: "share"; readonly share: CarriedShare }
> =>
	[
		...heldEvaluations(cx, [
			...shares.map((share) => share.node),
			...writes.flatMap(plannedNodes)
		]).map(
			(held) =>
				({ kind: "evaluation", ...held, height: index.height(held.read), first: false }) as const
		),
		...shares.map(
			(share) =>
				({
					kind: "share",
					share,
					height: share.height,
					first: share.restriction.kind !== "whole"
				}) as const
		)
	].toSorted((a, b) => a.height - b.height || Number(b.first) - Number(a.first))

export interface ArtifactBuilder {
	/** Each statement placed so far, a read-back's naming its read-back, with its audited AST for the carriers'
	 * analysis; its length is the position the next statement placed takes. */
	readonly statements: Array<PlacedStatement>
	/** The installation's codes, which a read-back's placeholders' encoders write a closed id's and a set's values by. */
	readonly codes: Codebook
}

export const newBuilder = (codes: Codebook): ArtifactBuilder => ({ statements: [], codes })

/** The member slots of an enumerated input whose facts a stratum inserts whole: a nested insert's own rows and a plain
 * insertion's. */
const insertingSlots = (input: EnumeratedInput): ReadonlyArray<MemberSlot> => {
	switch (input.kind) {
		case "nested":
			return [input.slot]
		case "single":
			return input.act.op === "insert" ? [input.slot] : []
	}
}

/** One family statement of a stratum, built once over the installed names (`familyProgram`), which the plan's step of
 * its node places where the stratum's schedule runs it. */
export interface FamilyPlacement {
	readonly stratum: StratumAt
	readonly node: FamilyNode
	readonly step: FamilyWriteStep
	readonly sql: FamilyWriteSql
}

/** The member slot `slot` names among the front end's slot groups: every edit's slot is one of them. */
const memberSlotOf = (frontend: RestatedFrontend, slot: ParamId): MemberSlot =>
	defined(frontend.slotsById.get(slot), `the member slot ${slot}, an edit's`).slot

/**
 * A program's family statements (write/family/additions.ts, removals.ts, write/delete/unit.ts), built once over the
 * installed names: each family statement the schedule placed among a stratum's writes (frontend/schedule.ts
 * FamilyNode), each unit delete's described source a precheck reads read from the carrier its plan fills
 * (WritePlan `sources`).
 */
const familyProgram = (
	frontend: RestatedFrontend,
	w: WriteContext,
	sources: WritePlan["sources"],
	filled: WritePlan["filled"]
): ReadonlyArray<FamilyPlacement> => {
	const all = frontend.laws.families
	/** Every stored relation of the schema, beyond the role's world: a family's statement names its owner, which a
	 * member's writer reads and counts through exactly the columns its installation grants it (the owner's key, count,
	 * ends and copies), whether or not its world holds the owner. */
	const stored: ReadonlyMap<string, RelationInfo> = new Map(
		[...frontend.laws.relations].map(([name, laws]) => [name, laws.relation] as const)
	)
	const info = (name: string) => defined(stored.get(name), `the family relation ${name}`)
	/** A family relation's row layout, read off the schema's own relation, which a role writes whole or scoped. */
	const layoutOf = (name: string): RowLayout => rowLayout(info(name), all)
	return strataAt(frontend.ir.strata).flatMap(([s, stratum]) =>
		stratum.family.map(({ node: scheduled }): FamilyPlacement => {
			const node: FamilyNode =
				scheduled.kind === "unit"
					? Object.freeze({
							...scheduled,
							units: mapNonEmpty(scheduled.units, (u) => {
								const carried =
									u.source.kind === "described" ? sources.get(u.source.node) : undefined
								return carried === undefined ? u : Object.freeze({ ...u, source: carried })
							})
						})
					: scheduled
			if (node.kind === "unit") {
				/** The rows the stratum adds of a unit's relation, which a doomed row is kept as: the rows its nested writes
				 * fill, where its one nesting lays it out (frontend/compile.ts stratumLayouts), else the facts of each slot that
				 * inserts it. */
				const addedOf = (relation: RelationInfo): ReadonlyArray<AddedRows> => {
					const at = stratumLayouts(frontend.nested, s).get(relation.name)
					if (at !== undefined) {
						return [{ kind: "nestedRows", stratum: s, layout: sentLayout(at.layout) }]
					}
					return frontend.slots.flatMap((group) =>
						group.stratum === s && group.relation.name === relation.name
							? group.inputs.flatMap((input): ReadonlyArray<AddedRows> =>
									insertingSlots(input).map((slot) => ({
										kind: "slot",
										slot: filledSlot(slot, filled)
									}))
								)
							: []
					)
				}
				const sql = unitSql({ ...w, start: ownStatement }, node.units, node.below, addedOf, filled)
				const step: FamilyWriteStep = {
					kind: "familyWrite",
					stratum: s,
					statement: "unit",
					parts: sql.parts
				}
				return Object.freeze({ stratum: s, node, step: Object.freeze(step), sql })
			}
			const stratumEdits = frontend.edits.filter((edit) => edit.stratum === s)
			/** The families a family write draws its rows of `relation` by: every one it is a member of but its own tree,
			 * whose nodes the host's walk draws (write/family/nesting.ts). */
			const familiesOf = (relation: RelationInfo) =>
				memberFamilies(relation.name, all)
					.filter((f) => !isTreeOf(f, relation.name))
					.map((family) => ({
						family,
						drawn: familyDrawn(frontend.laws.theory.fill, relation.name, family),
						start: groupStartOf(frontend.laws.theory.fill, family),
						inputs: familyInputs(family, relation)
					}))
			/** The stratum's refills its family statements draw, by member relation (frontend/refill.ts StratumRefill). */
			const refilled: ReadonlyMap<string, ReadonlyArray<PlainRefill>> = frontend.refills.find(
				(r) => r.stratum === s
			)?.refill.members ?? new Map()
			/** The families a removals statement redraws its rows of `relation` by, at least one, each with the ways the
			 * stratum's puts of plain relations reach its members. */
			const removedFamilies = (relation: RelationInfo) => {
				const ways = refilled.get(relation.name) ?? []
				const own = familiesOf(relation).map((f) => ({
					...f,
					refills: (
						ways.find((r) => familyKey(r.family.id) === familyKey(f.family.id))?.ways ?? []
					).flatMap((way) =>
						way.root.kind === "recount" ? [] : [{ root: way.root, hops: way.hops }]
					)
				}))
				if (!isNonEmpty(own)) {
					defect(`the families of ${relation.name}, which a family removals statement redraws`)
				}
				return own
			}
			const ownerSlots = (op: "put" | "delete") =>
				frontend.slots.flatMap((group) =>
					group.stratum === s
						? group.inputs.flatMap((input) =>
								input.kind === "single" && input.act.op === op
									? [{ relation: group.relation.name, slot: input.slot }]
									: []
							)
						: []
				)
			const w0 = { ...w, start: ownStatement }
			/** The slots of the stratum that leave a group's recount to its additions (removals.ts Deferring). */
			const deferring: ReadonlyArray<Deferring> = [
				...stratumEdits.flatMap((edit) =>
					edit.slots.flatMap((e): ReadonlyArray<Deferring> =>
						e.as === "deletes"
							? []
							: [{ relation: edit.relation.name, slot: memberSlotOf(frontend, e.slot), as: e.as }]
					)
				),
				...[...ownerSlots("put"), ...ownerSlots("delete")].map((o) => ({
					...o,
					as: "owners" as const
				}))
			]
			/** The members an edit's refills rewrite in the statement (FamilyRemovals and FamilyAdditions `riders`). */
			const ridersOf = (names: ReadonlyArray<string>) =>
				names.map((name): EditedMember => {
					const rider = info(name)
					return {
						relation: rider,
						layout: layoutOf(name),
						edits: refilledOnly,
						families: removedFamilies(rider)
					}
				})
			/**
			 * The members an additions statement of `appended` refills (FamilyAdditions `riders`), each from the rows it
			 * appends of it alone: the ways its edit's refills take into the rider, and a way along each counted family it
			 * owns whose member the rider is, which carries a moved row's counts and ends into its members' copies of them
			 * as the row is inserted again. Every such way starts at the append scan of a family `appended` is a member of,
			 * which holds every appended row whole.
			 */
			const appendRidersOf = (appended: RelationInfo, names: ReadonlyArray<string>) => {
				const root = memberFamilies(appended.name, all).find((f) => !isTreeOf(f, appended.name))
				return names.map((name): EditedMember => {
					const rider = info(name)
					return {
						relation: rider,
						layout: layoutOf(name),
						edits: refilledOnly,
						families: mapNonEmpty(removedFamilies(rider), (f) => {
							const editWays = f.refills.filter(
								(way) => way.root.kind === "edit" && way.root.relation === appended.name
							)
							const owned =
								root !== undefined && f.family.owner.name === appended.name && !isSequence(f.family)
							return {
								...f,
								refills: owned
									? [
											...editWays.filter((way) =>
												way.hops.some((hop) => familyKey(hop.id) !== familyKey(f.family.id))
											),
											{
												root: { kind: "edit" as const, relation: appended.name, family: root },
												hops: [f.family] as const
											}
										]
									: editWays
							}
						})
					}
				})
			}
			if (node.kind === "additions") {
				/** The rows the stratum's nested writes fill, by relation, as the one nesting that lays each out sends them
				 * (frontend/compile.ts stratumLayouts, nesting.ts sentLayout), with the columns of them the walk fills, which
				 * they state. */
				const nestedRows = new Map(
					[...stratumLayouts(frontend.nested, s)].map(([relation, { nesting, layout: at }]) => {
						const stamps = nesting.stamps.get(relation) ?? []
						const stamped = new Set(stamps.map((st) => fieldColumnKey(st.field)))
						const source: Extract<RowSource, { readonly kind: "nestedRows" }> = {
							kind: "nestedRows",
							stratum: s,
							layout: sentLayout({
								layout: at.layout,
								pending: new Set([...at.pending].filter((k) => !stamped.has(k)))
							}),
							walked: at.walked,
							stamps
						}
						return [relation, source] as const
					})
				)
				/** The member relations the statement appends, or, appending none, the one whose owners it recounts. */
				const members = node.appends === "rows" ? node.members : [node.member]
				/** Each query's rows the statement inserts, by relation, in the statement's order (FamilyAdditions
				 * `described`), each read from the carrier its plan fills where it fills one (WritePlan `sources`). */
				const queried = new Map<string, Array<DescribedRows>>()
				for (const e of node.appends === "rows" ? node.described : []) {
					const carried = e.source.kind === "described" ? sources.get(e.source.node) : undefined
					const source = carried ?? e.source
					if (source.kind === "slot") {
						defect(`a query's rows of ${e.relation} read from a slot`)
					}
					queried
						.getOrInsertComputed(e.relation, () => [])
						.push(Object.freeze({ kind: "described", source, stated: e.stated, stamps: e.stamps }))
				}
				/** Each appended relation's row sources: its slots, its queries' rows, then its nested rows. */
				const sourced = new Map<string, [RowSource, ...Array<RowSource>]>()
				for (const edit of stratumEdits) {
					const slots = edit.slots.flatMap((e) => {
						if (e.as === "deletes") {
							return []
						}
						return [
							{
								as: e.as,
								slot: filledSlot(memberSlotOf(frontend, e.slot), filled),
								stamps: e.stamps
							}
						]
					})
					if (isNonEmpty(slots)) {
						sourced.set(edit.relation.name, [{ kind: "slots", slots }])
					}
				}
				/** Each owner put's source of the facts at no stored key the statement inserts (FamilyAdditions `putInserts`),
				 * its slot read as a put's, which appends the facts no stored row holds at its key. */
				const putSources = (node.appends === "rows" ? node.putInserts : []).map(
					(p) =>
						[
							p.relation,
							{
								kind: "slots",
								slots: [
									{
										as: "puts",
										slot: filledSlot(memberSlotOf(frontend, p.slot), filled),
										stamps: []
									}
								]
							} satisfies RowSource
						] as const
				)
				for (const [relation, source] of putSources) {
					const known = sourced.get(relation)
					if (known === undefined) {
						sourced.set(relation, [source])
					} else {
						known.push(source)
					}
				}
				for (const [name, rows] of queried) {
					const known = sourced.get(name)
					const [first, ...rest] = rows
					if (first === undefined) {
						continue
					}
					if (known === undefined) {
						sourced.set(name, [first, ...rest])
					} else {
						appendAll(known, rows)
					}
				}
				for (const [name, source] of nestedRows) {
					const known = sourced.get(name)
					if (known === undefined) {
						sourced.set(name, [source])
					} else {
						known.push(source)
					}
				}
				const appended = [...sourced].flatMap(
					([name, rowSources]): ReadonlyArray<AppendedMember> => {
						if (!members.includes(name)) {
							return []
						}
						const relation = info(name)
						return [
							{
								relation,
								uniques: relationUniques(
									defined(frontend.laws.relations.get(name), `the laws of ${name}`)
								),
								layout: layoutOf(name),
								sources: rowSources,
								families: familiesOf(relation).map((f) => ({
									family: f.family,
									drawn: f.drawn,
									start: f.start,
									fresh:
										isSequence(f.family) ||
										defined(frontend.fresh.get(s), `the fresh fill of stratum ${s}`).scanned.has(
											familyKey(f.family.id)
										)
											? ({ kind: "none" } as const)
											: ({
													kind: "drawn",
													stratum: s,
													layout: freshLayoutOf(frontend, f.family, s),
													stamps:
														defined(
															frontend.fresh.get(s),
															`the fresh fill of stratum ${s}`
														).stamps.get(relation.name) ?? []
												} as const)
								})),
								owns: all.filter((f) => f.owner.name === name && !isSequence(f)),
								key: memberKeyOf(
									relation,
									all,
									(owner) =>
										relationUniques(
											defined(frontend.laws.relations.get(owner), `the laws of ${owner}`)
										).arbiter.law
								),
								riders: appendRidersOf(
									relation,
									node.appends === "rows" ? node.riders.map((r) => r.relation) : []
								)
							}
						]
					}
				)
				const putOwners = ownerSlots("put").flatMap(
					({ relation, slot }): ReadonlyArray<PutOwner> => {
						const recounted = all.filter(
							(f) =>
								f.owner.name === relation &&
								f.shape.kind !== "tree" &&
								members.includes(f.member.name)
						)
						const owner = info(relation)
						const folded = node.puts.find((p) => p.relation === relation && p.slot === slot.slot)
						return isNonEmpty(recounted) && owner.mutable
							? [
									{
										owner,
										slot,
										families: recounted,
										payload:
											folded === undefined
												? { kind: "own" }
												: { kind: "folded", fields: folded.payload }
									}
								]
							: []
					}
				)
				for (const p of node.puts) {
					if (
						!putOwners.some(
							(o) =>
								o.owner.name === p.relation && o.slot.slot === p.slot && o.payload.kind === "folded"
						)
					) {
						defect(
							`a family additions statement that folds a put of ${p.relation} it does not recount`
						)
					}
				}
				const ownerCopies = node.appends === "rows" ? node.ownerCopies : []
				/** The rows of each owner whose copies the statement reads from its parameters (schedule.ts CopySource
				 * `held`), each source its frontend names (schedule.ts HeldOwner): a slot's facts or the stratum's nested
				 * rows. */
				const ownerRows = new Map(
					(node.appends === "rows" ? node.held : []).map(
						({ owner, rows }) =>
							[
								owner,
								mapNonEmpty(rows, (r): OwnerRows => {
									switch (r.kind) {
										case "slot":
											return { kind: "slot", slot: memberSlotOf(frontend, r.slot) }
										case "nestedRows":
											return defined(
												nestedRows.get(owner),
												`the nested rows of ${owner} a held copy reads`
											)
										case "described":
											return defined(
												queried.get(owner)?.[r.at],
												`the query's rows of ${owner} a held copy reads`
											)
									}
								})
							] as const
					)
				)
				const sql = additionsSql(
					w0,
					appended,
					putOwners,
					ownerCopies,
					ownerRows,
					deferring,
					stored,
					filled
				)
				const step: FamilyWriteStep = {
					kind: "familyWrite",
					stratum: s,
					statement: "additions",
					parts: sql.parts
				}
				return Object.freeze({ stratum: s, node, step: Object.freeze(step), sql })
			}
			const relation = info(node.member)
			const memberSlots = stratumEdits.find((e) => e.relation.name === node.member)?.slots ?? []
			/** The member's slots of its puts and of its deletes, each where the stratum edits it so. */
			const put = memberSlots.find((e) => e.as === "puts")
			const deleted = memberSlots.find((e) => e.as === "deletes")
			const removing: EditedMember = {
				relation,
				layout: layoutOf(relation.name),
				edits:
					put === undefined
						? deleted === undefined
							? refilledOnly
							: { kind: "deletes", deletes: memberSlotOf(frontend, deleted.slot) }
						: deleted === undefined
							? { kind: "puts", puts: memberSlotOf(frontend, put.slot) }
							: {
									kind: "both",
									puts: memberSlotOf(frontend, put.slot),
									deletes: memberSlotOf(frontend, deleted.slot)
								},
				families: removedFamilies(relation)
			}
			const roots = node.refilledFrom.map((root): RefillRoot => ({
				relation: info(root),
				slot: defined(
					ownerSlots("put").find((o) => o.relation === root),
					`the put of ${root} a refill reads`
				).slot
			}))
			const sql = removalsSql(
				w0,
				[removing, ...ridersOf(node.riders.map((r) => r.relation))],
				roots,
				deferring,
				stored,
				filled
			)
			const step: FamilyWriteStep = {
				kind: "familyWrite",
				stratum: s,
				statement: "removals",
				parts: sql.parts
			}
			return Object.freeze({ stratum: s, node, step: Object.freeze(step), sql })
		})
	)
}

/**
 * The read-backs riding a family statement: `none`, or `riding`, its read-backs with what lowers them (`ridingFamily`).
 */
export type FamilyRiders =
	| Extract<PlannedRiding, { readonly kind: "none" }>
	| (Extract<PlannedRiding, { readonly kind: "riding" }> & { readonly context: RidingContext })

/**
 * Places the family statement of `node` in `stratum`, after the statements placed so far, with the read-backs `riders`
 * riding it, each evaluated in it, and the sides it carries filled in it (`ridingFamily`).
 */
export const placeFamily = (
	b: ArtifactBuilder,
	placements: ReadonlyArray<FamilyPlacement>,
	stratum: StratumAt,
	node: FamilyNode,
	riders: FamilyRiders
): void => {
	const placement = defined(
		placements.find((p) => p.stratum === stratum && sameNode(p.node, node)),
		"a family statement the schedule placed, built once"
	)
	const { step, sql } = placement
	const ridden = ((): ReturnType<typeof ridingFamily> => {
		switch (riders.kind) {
			case "none":
				return { ast: sql.ast, sql: sql.sql, params: sql.params, width: sql.width, riders: [] }
			case "riding":
				return ridingFamily(sql, riders.readBacks, riders.carries, riders.context)
		}
	})()
	b.statements.push({
		kind: "own",
		form: "family",
		step: Object.freeze(step),
		spec: Object.freeze({
			paramSlots: ridden.params,
			heading: taggedHeading(ridden.width),
			role: "member"
		}),
		ast: ridden.ast,
		names: ridden.sql.nameMap,
		riders: ridden.riders
	})
}

/**
 * The family statement `sql` with the read-backs `readBacks` riding it and the sides `carries` carried out of it
 * (write/schedule/plan.ts placeReadBacks), and each riding read-back with where its rows stand among the statement's. A
 * relation's added side the statement inserts is one CTE over the rows its insert's RETURNING returns, every field in
 * heading order (write/readback/deltas.ts deltaCteName), and every other side of a relation it writes is the empty
 * relation: an additions statement removes nothing, and the root it inserts for a read-back is a stamped nesting's,
 * whose stamped rows meet no stored one. Each carried side's carrier is filled from its CTE by a part of no row after
 * the read-backs' (write/readback/deltas.ts carriedStash), a carried side of no CTE filled with no row. Each read-back is lowered
 * over those deltas, named past them and past every earlier read-back's, and is one part of the statement after the
 * family's parts, its rows behind its tag, every arm padded to the widest, as a single statement's riders are
 * (write/program/single.ts openSingleStatement). A read-back's statement rides in its first form.
 */
const ridingFamily = (
	sql: FamilyWriteSql,
	readBacks: ReadonlyArray<ReadBack>,
	carries: ReadonlyArray<CarriedSide>,
	context: RidingContext
): ReturnType<typeof ridingFamilyStatement> & {
	readonly riders: ReadonlyArray<RidingReadBack>
} => {
	const { frontend } = context
	const names = new NameCursor(ownStatement)
	names.pass(sql.sql.nameMap)
	const named = new Map(
		frontend.deltas.flatMap((d) => (d.kind === "relation" ? [[d.relation.name, d] as const] : []))
	)
	const targetOf = (relation: string): string => deltaTarget(frontend.deltaEntries, relation)
	const written = new Set<string>(sql.returnings.map((r) => r.relation))
	/** Each inserted relation's added side the read-backs name, a CTE over its insert's RETURNING. */
	const added = new Map<string, DeltaCteName>()
	const deltaCtes = names.named((supply) =>
		sql.returnings.flatMap((r) => {
			const delta = named.get(r.relation)
			const read =
				readBacks.some((x) =>
					x.deltas.some((d) => targetOf(d.relation) === r.relation && d.side === "added")
				) || carries.some((c) => c.relation === r.relation && c.side === "added")
			if (delta === undefined || !read || r.result.kind !== "insert") {
				return []
			}
			const cte = deltaCteName(delta.relation, "added", supply)
			added.set(r.relation, cte)
			return [familyAddedCte(r, r.result, cte)]
		})
	)
	const held = (target: string, side: DeltaSide): DeltaHeld | undefined => {
		const cte = side === "added" ? added.get(target) : undefined
		if (cte !== undefined) {
			return { kind: "cte", cte: cte.cte, heading: cte.heading }
		}
		return written.has(target) ? { kind: "empty" } : emptyDelta(context.made, target, side)
	}
	const deltas: DeltasOf = (relation, side) =>
		deltaSourceIn(relation, frontend.deltaEntries, (target) => held(target, side))
	const placed = ridersOver(readBacks, deltas, context, names, sql.parts.length)
	/** Each carried side's fill, a part of no row after the read-backs', over its CTE, or of no row where none is. */
	const stashes = carries.map((c, at) => {
		const returned = c.side === "added" ? added.get(c.relation) : undefined
		const stash = names.named((supply) =>
			carriedStash(
				returned === undefined ? { kind: "none" } : { kind: "returned", named: returned },
				c.carrier,
				carriedNames(c.carrier, supply)
			)
		)
		return {
			part: { query: stash.value, params: [], nameMap: stash.nameMap, width: 0 },
			tag: sql.parts.length + readBacks.length + at
		}
	})
	return {
		...ridingFamilyStatement(
			sql,
			deltaCtes.value,
			deltaCtes.nameMap,
			[...placed, ...stashes],
			names.at
		),
		riders: placed.map((p) => p.rider)
	}
}

/** A statement sent whole, with no read-back riding it, placed at the next position. */
export const placeStatement = (
	b: ArtifactBuilder,
	statement: WriteStatement | PutStatement,
	step: Extract<WriteStep, { readonly kind: "write" | "carrier" | "check" | "held" }>
): void => {
	b.statements.push({
		kind: "own",
		form: "whole",
		step: Object.freeze(step),
		spec: writeStatementSpec(statement),
		ast: statement.ast,
		names: statement.sql.nameMap
	})
}

/**
 * Which statement admits the caller parameters of a read-back's write, lowered after the statements `b` places so far
 * (lower/conservative/types.ts ReadBackAdmission): the read-back itself where it is the first statement of the flight,
 * a ChangeSet of reads alone, and else one before it.
 */
const readBackAdmission = (b: ArtifactBuilder): ReadBackAdmission =>
	b.statements.length === 0 ? "own" : "write"

/**
 * The statement of the read-back `read`, lowered as `program` with `admission`, placed after the artifact's statements
 * so far, naming its read-back and holding the statement it was lowered as.
 */
export const placeReadBack = (
	b: ArtifactBuilder,
	read: ReadBack,
	program: OptimizedDeliveryProgram,
	admission: ReadBackAdmission
): void => {
	const run = specifiedProgram(program, b.codes)
	const spec = sentSpec(
		program.statement,
		program.parts,
		program.roots,
		(slot: DeclaredParamSlot) => slot
	)
	b.statements.push({
		kind: "readBack",
		of: Object.freeze({ name: read.name, query: read.query, run }),
		run: program.statement,
		spec: Object.freeze({ ...spec, role: "readBack" }),
		ast: program.statement.ast,
		names: program.statement.sql.nameMap,
		admission
	})
}

/**
 * The typing of a program's carriers (write/carriers/carriers.ts CarrierTyping): each column its value's session type
 * under `names` (ir/physical.ts sessionTypeRef). It holds `names` alone, never the compile that made it, which the
 * compiled write's plan, holding it, would keep alive.
 */
const sessionTyping =
	(names: PhysicalNames): CarrierTyping =>
	(t) =>
		sessionTypeRef(names, t)

/** The artifact of the statements built and their carriers, its caller parameters `params` admitted as `cx` checks
 * them (admission.ts admittedFlight), each admitted statement bound under `binding`. */
export const finish = (
	b: ArtifactBuilder,
	carriers: ReadonlyArray<WriteCarrier>,
	cx: LowerContext,
	params: ReadonlyArray<ValueParamDecl>,
	binding: Emitting
): WriteArtifact => {
	const staged = stagedFlight(countedFlight(admittedFlight(b.statements, cx, params)), cx.names)
	return settledArtifact(staged.flight, Object.freeze([...carriers]), binding, staged.stages)
}

/** How the optimized artifact's described members lower: its shape state, whose log holds the CTEs of the statement
 * being lowered, the sharing of sub-queries across its statements, and the context its statements are built in. */
interface Lowering {
	readonly state: ShapeState
	readonly sharing: StatementSharing
	/** The context of the statements the program sends alone, each printed. */
	readonly w: StatementWriting<UnprintedSql>
	/**
	 * The statements of a stratum's single statement's parts the compilation built, which an equal request shares: none
	 * printed, since the single statement composes them, the one print, and a part reads its shared CTEs, which the single
	 * statement alone binds (StatementWriting).
	 */
	readonly parts: StatementShare<UnprintedSql>
	/** The carrier each carried bound input's InputSets read, the read-backs' as the members' (WriteLowering `bound`). */
	readonly bound: BoundCarrierOf
	/** What every check of the write's statements reads of its schema (CheckBasis). */
	readonly checks: CheckBasis
}

/**
 * The optimized artifact, the scheduled statements, each lowered once, and the family statements it places, built once
 * (`familyProgram`). Each member slot two or more statements read is staged once into a carrier (slot-carriers.ts),
 * which those statements read; the conservative realization, the write oracle's baseline, reads every slot's arrays
 * itself. Its caller parameters are admitted in the statements a call may send first (admission.ts admittedFlight), as
 * the conservative realization's are.
 */
const optimizedArtifact = (
	frontend: RestatedFrontend,
	plan: WritePlan,
	lowering: Lowering,
	options: CompileWriteOptions,
	servedAs: WriteServedAs
): {
	readonly artifact: WriteArtifact
	readonly families: ReadonlyArray<FamilyPlacement>
	readonly locks: LockProof
	readonly load: WriteLoad
} => {
	const placed = optimizedPlacement(frontend, plan, lowering, options)
	/** The flight of `statements`, staged and admitted, and its carriers, none of its statements bound since. */
	const flight = (statements: ReadonlyArray<PlacedStatement>) => {
		const staged = withStagedSlots(statements, plan.carriers, plan.declaring)
		return {
			statements: admittedFlight(
				borrowsLead(staged.statements),
				lowering.w.cx,
				callerParams(frontend.params)
			),
			carriers: staged.carriers
		}
	}
	/** The artifact of a flight, each statement bound once (artifact.ts settledArtifact). */
	const settled = (f: ReturnType<typeof flight>): WriteArtifact => {
		const staged = stagedFlight(countedFlight(f.statements), lowering.w.cx.names)
		return settledArtifact(staged.flight, f.carriers, lowering.w.binding, staged.stages)
	}
	/** The flight with no borrow, whose facts the borrows are proved from: its statements are bound only where it is the
	 * artifact, so a flight that borrows binds each statement once, in the flight its borrows lead. */
	const candidate = flight(placed.builder.statements)
	const facts = options.locks.facts(sentFlightOf(candidate.statements))
	const proofs = facts.map((f) => memberBorrows(f, options.locks.installation))
	const locks: LockProof = Object.freeze({
		borrows: Object.freeze(proofs.flatMap((p) => p.borrows)),
		faults: Object.freeze(proofs.flatMap((p) => p.faults)),
		groups: Object.freeze(proofs.flatMap((p) => p.groups)),
		facts: Object.freeze([...new Set(proofs.flatMap((p) => p.facts))].toSorted(compareStrings)),
		sweeps: Object.freeze(proofs.flatMap((p) => p.sweeps)),
		founds: Object.freeze([...new Set(proofs.flatMap((p) => p.founds))].toSorted(compareStrings)),
		reads: Object.freeze([...new Set(proofs.flatMap((p) => p.reads))].toSorted(compareStrings)),
		written: Object.freeze(
			[
				...new Set(
					facts.flatMap((f) => f.statements.flatMap((s) => s.writes.map((w) => w.relation)))
				)
			].toSorted(compareStrings)
		)
	})
	const borrows = borrowStatements(
		lowering.w,
		keyBindings(frontend, options.locks.installation),
		locks.borrows
	)
	return {
		artifact: settled(
			borrows === undefined ? candidate : flight(withBorrows(placed.builder.statements, borrows))
		),
		families: placed.families,
		locks,
		load: loadOf(frontend, candidate.statements, lowering, servedAs)
	}
}

/**
 * What a write compiled for `servedAs` holds of a load (load/compile.ts WriteLoad): none for a write served once a call;
 * for a loaded member's, its flight before its borrows, `flight`, staged (stages.ts stagedFlight), each statement
 * unbound under its own names, which the installation puts in the load's form and binds (load/compile.ts); refused
 * where `frontend` declares a scalar parameter, since a document's inputs are its relation parameters and facts.
 */
const loadOf = (
	frontend: RestatedFrontend,
	flight: ReadonlyArray<PlacedStatement>,
	lowering: Lowering,
	servedAs: WriteServedAs
): WriteLoad => {
	switch (servedAs) {
		case "call":
			return callLoad
		case "load": {
			if (frontend.params.some((p) => p.kind === "scalar")) {
				throw new Refusal(
					ruleRefused(
						SourceLoc("loaded", []),
						"a loaded ChangeSet takes no scalar parameter: a document's inputs are its relation parameters and its facts"
					)
				)
			}
			const staged = stagedFlight(countedFlight(flight), lowering.w.cx.names)
			return Object.freeze({ kind: "load", flight: staged.flight, stages: staged.stages })
		}
	}
}

/**
 * `placed` with the borrow statement of `borrows` first and its guard, where it has one, right after it
 * (write/borrow/plan.ts), each a statement of its own whose step is `borrow`: before every statement that reads or
 * writes a borrowed unit's rows, and after nothing but the borrow statement, whose recorded locks the guard reads,
 * since each reads the call's bindings alone. Staging then puts its slots' carriers ahead of them (slot-carriers.ts
 * withStagedSlots), which read the call's input alone and which neither reads, and the admission rides the first
 * statement a call sends (admission.ts admittedFlight).
 */
const withBorrows = (
	placed: ReadonlyArray<PlacedStatement>,
	borrows: FlightBorrows
): ReadonlyArray<PlacedStatement> => {
	const led: ReadonlyArray<readonly [BorrowStep["statement"], WriteStatement<BorrowResult>]> =
		borrows.kind === "unguarded"
			? [["borrow", borrows.borrow]]
			: [
					["borrow", borrows.borrow],
					["guard", borrows.guard]
				]
	const own = led.map(([kind, statement]): PlacedStatement => ({
		kind: "own",
		form: "whole",
		step: Object.freeze({ kind: "borrow", statement: kind }),
		spec: writeStatementSpec(statement),
		ast: statement.ast,
		names: statement.sql.nameMap
	}))
	return [...own, ...placed]
}

/**
 * `statements`, a flight in the order it runs, once its borrows lead every statement that reads a stored row: ahead of
 * its last borrow statement stand only borrows and the carriers around the strata, each a member slot's facts staged
 * from the call's own arrays (slot-carriers.ts), which read no stored row. Any other statement there would read a unit's
 * rows before the borrow that holds the unit is taken, rows another call may change under READ COMMITTED before this
 * call's lock is held: an internal compiler error, never a program.
 */
const borrowsLead = (
	statements: ReadonlyArray<PlacedStatement>
): ReadonlyArray<PlacedStatement> => {
	const last = statements.findLastIndex((p) => p.kind !== "readBack" && p.step.kind === "borrow")
	const early = statements
		.slice(0, Math.max(last, 0))
		.findIndex(
			(p) =>
				p.kind === "readBack" ||
				!(p.step.kind === "borrow" || (p.step.kind === "carrier" && p.step.scope.kind === "around"))
		)
	if (early >= 0) {
		defect(
			`statement ${early} of the flight reads stored rows before borrow statement ${last}, which holds them`
		)
	}
	return statements
}

/**
 * What a write's flight sends last (runtime/write/flight.ts WriteImmediate): SET CONSTRAINTS IMMEDIATE of every
 * deferrable foreign key, a native one or a PERIOD key's, that references or is held by a relation the write writes,
 * each by its table's schema and its installed name, in code point order of those names; none where no such key is.
 */
const immediateOf = (frontend: WriteFrontend, names: WriteNames): WriteImmediate => {
	const written = new Set(frontend.written.map((r) => r.name))
	const keys = frontend.laws.natives
		.flatMap((n) =>
			n.namespace === "constraint" &&
			(n.object.kind === "PeriodForeignKey" ||
				(n.object.kind === "ForeignKey" && n.object.deferrable)) &&
			(written.has(n.object.relation.name) || written.has(n.object.target.name))
				? [
						Object.freeze({
							schema: names.relation(n.object.relation.name).schema,
							name: identifierOf(n.named)
						})
					]
				: []
		)
		.toSorted((a, b) => compareStrings(a.schema, b.schema) || compareStrings(a.name, b.name))
	return isNonEmpty(keys)
		? Object.freeze({
				kind: "set",
				text: prepared(
					emitText({ kind: "setConstraintsImmediate", constraints: keys }, emptyNameMap, costChosen)
				)
			})
		: noImmediate
}

/**
 * The call of the count-holding function over every table a write writes (write/borrow/counts.ts countsCall), each
 * relation of its flight's statements' writes by its table's name, and the advisory locks its holds take, one a table:
 * what a loader's call runs first where its installation's PlanAdvice holds counts (runtime/write/flight.ts
 * WriteCounts).
 */
export type HeldCounts =
	| { readonly kind: "tables"; readonly text: Prepared<EmittedText>; readonly holds: number }
	| { readonly kind: "unwritten" }

/**
 * The HeldCounts of a write whose flight writes the relations `written`, by their tables under `names`: none to hold
 * where it writes none (`unwritten`), a ChangeSet's insert of no rows, whose flight sends no statement that writes.
 */
const heldCountsOf = (written: ReadonlyArray<string>, names: WriteNames): HeldCounts =>
	isNonEmpty(written) ? tablesHeld(written, names) : unwrittenCounts

/** A write that writes no table holds none (HeldCounts `unwritten`). */
const unwrittenCounts: HeldCounts = Object.freeze({ kind: "unwritten" })

/** The count-holding call over the tables of `written` (HeldCounts `tables`). */
const tablesHeld = (written: NonEmptyReadonlyArray<string>, names: WriteNames): HeldCounts =>
	Object.freeze({
		kind: "tables",
		text: prepared(
			emitText(
				countsCall(
					names.schema,
					mapNonEmpty(written, (relation) => names.relation(relation))
				),
				emptyNameMap,
				costChosen
			)
		),
		holds: written.length
	})

/**
 * The host-filled rows `input` is (core/certificate.ts InputKey `filled`) in the IR's own terms, as the lock plan reads their
 * arrays: a stratum's nested rows of a relation, in the sent layout of the one nesting that lays it out
 * (frontend/compile.ts stratumLayouts, nesting.ts sentLayout), or a counted family's fresh members, in its fresh layout
 * (decide.ts freshLayoutOf), each the columns the call sends them in, its stratum the IR's own (ir/stratum.ts StratumAt)
 * of that position.
 */
const filledAt = (frontend: RestatedFrontend, input: FilledInput): FilledAt => {
	const columnsOf = (layout: {
		readonly key: NonEmptyReadonlyArray<{ readonly key: ColumnKey; readonly type: ScalarType }>
		readonly columns: ReadonlyArray<{ readonly key: ColumnKey; readonly type: ScalarType }>
	}) => layoutColumns(layout).map((c) => ({ name: grizzleFieldName(c.key), type: c.type }))
	const rows = input.rows
	switch (rows.kind) {
		case "walked": {
			const stratum = defined(
				frontend.nested.find((n) => n.stratum === input.stratum),
				`a nested write of stratum ${input.stratum}`
			).stratum
			const at = defined(
				stratumLayouts(frontend.nested, stratum).get(input.relation),
				`the layout of ${input.relation}'s nested rows in their stratum`
			)
			return { stratum, rows: walkedRows, heading: columnsOf(sentLayout(at.layout)) }
		}
		case "fresh": {
			const family = defined(
				frontend.laws.families.find((f) => familyKey(f.id) === rows.family),
				`the family ${rows.family} whose fresh members ${input.relation} holds`
			)
			const stratum = defined(
				[...frontend.fresh.keys()].find((at) => at === input.stratum),
				`the fresh fill of stratum ${input.stratum}`
			)
			return isSequence(family)
				? defect(`fresh members of the sequence ${rows.family}, which fills none`)
				: {
						stratum,
						rows: { kind: "fresh", family: familyKey(family.id) },
						heading: columnsOf(freshLayoutOf(frontend, family, stratum))
					}
		}
	}
}

/**
 * What the lock plan reads of a write's front end, its world and its installation's units to lower its keys
 * (KeyBindings).
 */
const keyBindings = (frontend: RestatedFrontend, installation: BorrowInstallation): KeyBindings => {
	/** The law columns the law model adds to each relation's table, by relation and identifier, the text a key over one
	 * holds it by (ir/law.ts columnKey): every other text a key holds is a field's name. */
	const lawColumns = new Map<string, Map<string, ColumnIdent>>()
	for (const { object } of frontend.laws.natives) {
		if (object.kind === "LawColumn") {
			lawColumns
				.getOrInsertComputed(object.relation.name, () => new Map())
				.set(object.column, object.column)
		}
	}
	const field = (relationName: string, name: string): ScalarType =>
		defined(
			defined(
				frontend.laws.relations.get(relationName),
				`the laws of ${relationName}`
			).relation.heading.find((f) => f.name === name),
			`the field ${relationName}.${name}`
		).type
	return {
		/** A unit's key fields, typed by a relation under it that the write's own laws hold: the installation's units
		 * reach every level, and the write's laws know the relations of its own. Every relation under a unit holds its
		 * key fields at the unit's heading's types, so any of them types it. */
		unitKey: (unit) => {
			const [name, place] = defined(
				[...installation.units].find(
					([relation, p]) => p.unit === unit && frontend.laws.relations.has(relation)
				),
				`a relation of the write's laws under the unit ${unit}`
			)
			return mapNonEmpty(place.fields, (f) => ({ field: f.key, type: field(name, f.field) }))
		},
		/** A derived unit's key: the relation's primary key's fields, as the installation's facts hold them, each at its
		 * type in the installation's laws, which hold every relation a write borrows the derived unit of. */
		rowsKey: (relation) => {
			const primary = installation.relations.get(relation)?.primary ?? []
			return isNonEmpty(primary)
				? mapNonEmpty(primary, (f) => ({ field: f, type: field(relation, f) }))
				: defect(`the derived unit of ${relation}, keyed by no field`)
		},
		param: (name) => {
			const decl = defined(
				frontend.params.find((p) => p.name === name),
				`the declared parameter ${name}`
			)
			return decl.kind === "relation"
				? defect(`a key bound to the relation parameter ${name}`)
				: decl
		},
		input: (input) => {
			switch (input.kind) {
				case "member":
					return defined(frontend.slotsById.get(input.slot), `the member slot ${input.slot}`).slot
						.heading
				case "parameter": {
					const decl = defined(
						frontend.params.find((p) => p.id === input.param),
						`the relation input ${input.param}`
					)
					return decl.kind === "relation"
						? decl.heading
						: defect(`a key bound to the ${decl.kind} parameter ${input.param} as an input`)
				}
			}
		},
		filled: (input) => filledAt(frontend, input),
		generated: (relationName) =>
			defined(frontend.laws.relations.get(relationName), `the laws of ${relationName}`).relation,
		context: (context) => {
			const read = frontend.schema.world
			if (read.kind !== "role") {
				return defect(`the context ${context} a key reads, in a write compiled as reality's`)
			}
			const desc = read.role.contexts[context]
			const loc = SourceLoc(`context ${context} of role ${read.role.name}`, [])
			const heading = Object.entries(
				defined(desc, `the context ${context} of the write's role`).fields
			).map(([name, d]) => ({
				name: statedFieldName(name),
				type: frontend.schema.fieldType(d, loc)
			}))
			return isNonEmpty(heading) ? heading : defect(`the context ${context} of no field`)
		},
		column: (relation, key) => {
			const law = lawColumns.get(relation)?.get(key)
			return law === undefined ? { kind: "field", field: key } : { kind: "law", column: law }
		},
		/**
		 * Reality looks a relation up as its queries read it, its table, which holds every column. A role looks one up
		 * by its names where they read every row of it, a whole entry's whole view, a stored derived relation's it reads
		 * in full or an anonymous canonical relation's whole view (physical/ddl/names.ts roleReadNames), and every column
		 * the lookup reads is a field, which those views hold; where the lookup reads a law column, which no view holds,
		 * from the table of a relation it writes through a whole entry, whose every row its policy holds and whose every
		 * column its grant lets it select (physical/ddl/roles.ts entryGrants, entryMembership), as that write's own
		 * statements read the column there (write/probe.ts atObject); and nowhere else: a query entry's view and its
		 * column grants hold the rows its filter admits.
		 */
		lookup: (relation, columns) => {
			const read = frontend.schema.world
			if (read.kind !== "role") {
				return { kind: "member" }
			}
			const role = read.role
			const outside = { kind: "outside", role: role.name, at: role.loc } as const
			if (!columns.every((c) => c.kind === "field")) {
				return [...role.writes.values()].some(
					(w) => w.kind === "whole" && w.relation.name === relation
				)
					? { kind: "table" }
					: outside
			}
			const whole =
				(Object.hasOwn(role.relations, relation) && role.relations[relation]?.kind === "whole") ||
				role.wholeDerived.includes(relation) ||
				!Object.hasOwn(role.base.relations, relation)
			return whole ? { kind: "member" } : outside
		}
	}
}

/**
 * The optimized artifact's statements, and the family statements it places (`familyProgram`), each built once: a
 * sub-query several statements share is read by every later statement from the carrier its first fills, and by every
 * later part of a single statement from its CTE; a read-back's other statements read what its first one reads.
 */
const optimizedPlacement = (
	frontend: RestatedFrontend,
	plan: WritePlan,
	lowering: Lowering,
	options: CompileWriteOptions
): { readonly builder: ArtifactBuilder; readonly families: ReadonlyArray<FamilyPlacement> } => {
	const { w, sharing, state, checks } = lowering
	const b = newBuilder(w.cx.names.codes)
	/**
	 * A statement built by `build`, which begins its statement afresh in the shape state, with names and placeholders
	 * of its own.
	 */
	const built = <S>(build: () => S): S => {
		state.begin()
		const statement = build()
		state.drain()
		return statement
	}
	/**
	 * How the read-backs lower: over the installed names, each Delta node read where its program says, each annotated
	 * through the one store of the compile's read-backs, under the transaction's evidence.
	 */
	const readBackOptions = {
		binding: w.binding,
		names: options.names,
		reads: options.reads,
		entries: frontend.deltaEntries,
		params: frontend.params,
		schema: frontend,
		templates: w.cx.templates,
		bound: lowering.bound,
		analyses: new SharedAnalyses(transactionEvidence(frontend.laws), () => true)
	}
	/** What a read-back riding a statement reads beside it: every riding read-back lowered under `readBackOptions`. */
	const ridingContext: RidingContext = {
		frontend,
		made: plan.made,
		lower: (read, deltas, start) => lowerRidingReadBack(read, deltas, start, readBackOptions)
	}
	/** The statement `build` builds, placed after the statements so far with the step `step` gives of it. */
	const placed = <S extends WriteStatement | PutStatement>(
		build: () => S,
		step: (
			statement: S
		) => Extract<WriteStep, { readonly kind: "write" | "carrier" | "check" | "held" }>
	): void => {
		const statement = built(build)
		placeStatement(b, statement, step(statement))
	}
	/** A planned write's step, of its statement `filled`. */
	const writeStep = (
		step: PlannedWrite,
		filled:
			| ModifyingStatement<InsertResult, StatementText>
			| ModifyingStatement<DeleteResult, StatementText>
			| PutStatement<StatementText>
	): Extract<WriteStep, { readonly kind: "write" }> => ({
		kind: "write",
		stratum: step.action.stratum,
		action: step.action.index,
		relation: step.relation.name,
		result: filled.result,
		needs: filled.needs
	})
	/** The family statements, each placed where its stratum's schedule runs it (plan step `family`). */
	const families = familyProgram(frontend, w, plan.sources, plan.filled)
	for (const step of plan.steps) {
		switch (step.kind) {
			case "bound": {
				/** A carried bound input's one evaluation, first among its stratum's statements: its carrier, filled from its
				 * query in the state the strata before it left, which every statement after it reads (ir/write.ts
				 * BoundInput). */
				const { input, carrier } = step
				placed(
					() =>
						buildFillCarriers(
							w,
							[{ carrier, source: { kind: "node", node: input.node } }],
							() => []
						),
					() => ({
						kind: "carrier",
						carriers: [carrier.name],
						scope: input.at
					})
				)
				break
			}
			case "family": {
				const { riding } = step
				switch (riding.kind) {
					case "none":
						placeFamily(b, families, step.stratum, step.node, riding)
						break
					case "riding":
						placeFamily(b, families, step.stratum, step.node, { ...riding, context: ridingContext })
						break
				}
				break
			}
			case "fill": {
				const { fills } = step
				/** The relations whose types the members' fills cast into, each once. */
				const relations = [
					...new Set(fills.flatMap((f) => (f.kind === "member" ? [f.relation] : [])))
				]
				/**
				 * Each held share evaluated once, a MATERIALIZED CTE of the statement, lowering its own copies rather than
				 * reading itself, which its own fill and every fill after it read in its carrier's place until the statement
				 * is built (plan.ts heldShares): its columns in its copy's heading order.
				 */
				const leading = (): ReadonlyArray<Cte> =>
					fills.flatMap((f): ReadonlyArray<Cte> => {
						if (f.kind !== "heldShare") {
							return []
						}
						const { share } = f
						const heading = share.node.heading.map((c) => ({ name: c.name, type: c.type }))
						const rows = memberRows(
							{ ...w, cx: w.cx.withDispatch(sharing.filling(share)) },
							heading,
							share.node
						)
						const origin = { kind: "node", node: share.node.id } as const
						const name = w.cx.relationAlias(origin)
						const columns = w.cx.supply.columns(heading.map(() => origin))
						sharing.carry(share, { kind: "enclosing", name, columns })
						return [{ name, materialized: "MATERIALIZED", query: namedQuery(rows, columns) }]
					})
				/**
				 * What fills each carrier: a member's node; a share's copy, which lowers itself rather than reading the carrier
				 * it fills; a held share's copy, lowered through the statement's dispatch, which reads the statement's CTE of
				 * it (`leading`).
				 */
				const sources = mapNonEmpty(fills, (f): CarrierFilling => {
					switch (f.kind) {
						case "member":
							return { carrier: f.carrier, source: { kind: "node", node: f.node } }
						case "share":
							return {
								carrier: f.carrier,
								source: { kind: "share", node: f.share.node, dispatch: sharing.filling(f.share) }
							}
						case "heldShare":
							return { carrier: f.carrier, source: { kind: "node", node: f.share.node } }
					}
				})
				placed(
					() => buildFillCarriers(w, sources, leading),
					() => ({
						kind: "carrier",
						carriers: mapNonEmpty(fills, (f) => f.carrier.name),
						scope: isNonEmpty(relations)
							? { kind: "member", stratum: step.stratum, relations }
							: { kind: "stratum", stratum: step.stratum }
					})
				)
				for (const f of fills) {
					switch (f.kind) {
						case "member":
							break
						case "share":
						case "heldShare":
							sharing.carry(f.share, {
								kind: "carrier",
								carrier: f.carrier.name,
								table: f.carrier.declaration.columns,
								columns: carrierColumns(f.carrier)
							})
							break
					}
				}
				break
			}
			case "write": {
				placed(
					() => buildWriteOp(w, step),
					(filled) => writeStep(step, filled)
				)
				break
			}
			case "single": {
				/** The shared sub-queries and the writes, each a statement of its own whose names start past the parts
				 * before it, and where the names after them start. */
				const buildParts = (): BuiltParts => {
					const names = new NameCursor(ownStatement)
					const shares: Array<SharedPart> = []
					/** A part of its own, of `width` columns, its query `lower`'s in a statement whose names start past the
					 * parts before it, at `start`: the CTE every part after it reads it from. */
					const part = (width: number, lower: (start: NameSupplyStart) => Select) => {
						const start = names.at
						const params = beginStatement({ ...w, start })
						const query = lower(start)
						const nameMap = w.cx.supply.map()
						names.pass(nameMap)
						const own = freshNames(names, width)
						shares.push({
							name: own.relation,
							columns: own.columns,
							query,
							params: [...params.slots],
							nameMap: [...nameMap, ...own.nameMap]
						})
						return { kind: "enclosing", name: own.relation, columns: own.columns } as const
					}
					for (const held of heldParts(sharing.index, w.cx, step.shares, step.writes)) {
						switch (held.kind) {
							case "evaluation": {
								/** A call's evaluation every part reads, its arguments one statement's (StatementSharing evaluation). */
								const source = part(evaluationWidth(held.read), () =>
									sharing.evaluation(held.read, w.cx)
								)
								sharing.carryEvaluation(held.key, source)
								break
							}
							case "share": {
								const { share } = held
								const heading = share.node.heading.map((c) => ({ name: c.name, type: c.type }))
								/** A shared sub-query's CTE lowers its own copies rather than reading itself. */
								const source = part(heading.length, (start) => {
									const filling = { ...w, start, cx: w.cx.withDispatch(sharing.filling(share)) }
									return memberRows(filling, heading, share.node)
								})
								sharing.carry(share, source)
								break
							}
						}
					}
					const writes = mapNonEmpty(step.writes, (planned): BuiltWrite => {
						const statement = buildWriteOp(
							{ ...w, start: names.at, text: unprintedText, share: lowering.parts },
							planned
						)
						names.pass(statement.sql.nameMap)
						return {
							step: writeStep(planned, statement),
							relation: planned.relation,
							statement,
							width: resultHeading(statement.result).length
						}
					})
					sharing.clearEvaluations()
					return { shares, writes, start: names.at }
				}
				const parts = built(buildParts)
				const open = openSingleStatement(parts.shares, parts.writes, parts.start)
				const { riding, riders } = ridingSingle(step.riding, parts.writes, open.end, ridingContext)
				const single = open.finish(riding)
				b.statements.push({
					kind: "own",
					form: "parted",
					step: Object.freeze({
						kind: "single",
						stratum: step.stratum,
						parts: mapNonEmpty(parts.writes, (x) => ({
							action: x.step.action,
							relation: x.step.relation,
							result: x.step.result,
							needs: x.step.needs,
							width: x.width
						}))
					}),
					spec: singleStatementSpec(single),
					ast: single.ast,
					names: single.names,
					units: single.units,
					riders
				})
				sharing.uncarry(step.shares)
				break
			}
			case "check": {
				placed(
					() => buildEntryCheck(w, step.input, entryCheckOf(step.check, checks, options.world)),
					(statement) => ({
						kind: "check",
						stratum: step.stratum,
						entry: statement.result.entry,
						needs: statement.needs
					})
				)
				break
			}
			case "held": {
				placed(
					() => buildHeldCheck(w, step.relation, step.input),
					(statement) => ({
						kind: "held",
						stratum: step.stratum,
						relation: statement.result.relation,
						needs: statement.needs
					})
				)
				break
			}
			case "admit": {
				/** A stratum's admission: of each action it admits, the facts of its input inside its checks, where every
				 * action's facts are inside every check of that action, filling the carrier its writes read (plan.ts
				 * PlanStep `admit`), after the statements of its actions so far, their prechecks among them, and of the
				 * actions the schedule orders before them. */
				const { admits } = step
				placed(
					() =>
						buildEntryAdmission(
							w,
							mapNonEmpty(admits, (a) => ({
								relation: a.relation,
								input: a.input,
								checks: a.checks.map((check) => actionEntryCheckOf(check, checks, options.world)),
								carrier: a.carrier
							}))
						),
					() => ({
						kind: "carrier",
						carriers: mapNonEmpty(admits, (a) => a.carrier.name),
						scope: { kind: "stratum", stratum: step.stratum }
					})
				)
				break
			}
			case "readBack": {
				const deltas: DeltasOf = (relation, side) =>
					deltaSourceIn(relation, frontend.deltaEntries, (target) =>
						deltaAfter(plan.made, plan.carried, target, side)
					)
				const admission = readBackAdmission(b)
				const program = lowerReadBack(step.read, deltas, startNames, admission, readBackOptions)
				placeReadBack(b, step.read, program, admission)
				break
			}
		}
	}
	return { builder: b, families }
}

/** A write of a single statement as its build makes it: its part (WritePart), its step, and the relation it writes. */
interface BuiltWrite extends WritePart {
	readonly step: Extract<WriteStep, { readonly kind: "write" }>
	readonly relation: WrittenRelation
}

/** A single statement's parts as its build makes them: its shared sub-queries, its writes, and where the names after
 * them start (openSingleStatement `start`). */
interface BuiltParts {
	readonly shares: ReadonlyArray<SharedPart>
	readonly writes: NonEmptyReadonlyArray<BuiltWrite>
	readonly start: NameSupplyStart
}

/**
 * A read-back's statement as a part of the statement it rides, the names its part adds drawn from `supply`, and the
 * part as the runtime reads it: one part's executable query numbered where it orders (lower/parts.ts partQuery); a
 * statement of tagged parts whole, its cells after the outer tag its own tag and cells, which the runtime divides
 * again (shapes/index.ts StatementParts).
 */
const ridingPartOf = (
	statement: SentStatement<DeclaredParamSlot, UnprintedSql>,
	width: number,
	supply: NameSupply
): { readonly query: Select; readonly width: number; readonly shape: TaggedPart } => {
	if (!isPlainQuery(statement.ast)) {
		return { query: statement.ast, width, shape: { kind: "rows", width } }
	}
	const { query, columns, shape } = partQuery(statement.ast, supply)
	return { query, width: columns.length, shape }
}

/**
 * The read-backs `readBacks` lowered over `deltas` to ride one statement, in order from `names`: each named past every
 * name before it, its part's names past its statement's (`ridingPartOf`), its rows behind its tag, `firstTag` and
 * on, one for each read-back; `names` moved past the last.
 */
const ridersOver = (
	readBacks: ReadonlyArray<ReadBack>,
	deltas: DeltasOf,
	context: RidingContext,
	names: NameCursor,
	firstTag: number
): ReadonlyArray<{
	readonly rider: RidingReadBack
	readonly part: ReadBackPart
	readonly tag: number
}> =>
	readBacks.map((read, at) => {
		const program = context.lower(read, deltas, names.at)
		const statement = program.statement
		names.pass(statement.sql.nameMap)
		const width = sentHeading(program.parts, program.roots).length
		const own = names.named((supply) => ridingPartOf(statement, width, supply))
		const tag = firstTag + at
		const rider: RidingReadBack = Object.freeze({
			name: read.name,
			query: read.query,
			run: Object.freeze({
				delivery: program.delivery,
				parts: program.parts,
				roots: program.roots
			}),
			tag,
			part: own.value.shape
		})
		const part: ReadBackPart = {
			query: own.value.query,
			params: statement.params,
			nameMap: [...statement.sql.nameMap, ...own.nameMap],
			width: own.value.width
		}
		return { rider, part, tag }
	})

/** What riding a statement reads beside its parts: the write's front end, the sides of the deltas some statement
 * makes, and how a read-back lowers over the deltas and naming start it is given, composed into the statement it rides,
 * never printed apart (write/readback/lower.ts lowerRidingReadBack). */
interface RidingContext {
	readonly frontend: RestatedFrontend
	readonly made: WritePlan["made"]
	readonly lower: (
		read: ReadBack,
		deltas: DeltasOf,
		start: NameSupplyStart
	) => ReadBackProgram<UnprintedSql>
}

/**
 * One side of a relation's delta a single statement names a CTE of, for a read-back riding it or a side carried out of
 * it: `returned`, the CTE over the RETURNING of its write at `at` among the statement's (write/readback/deltas.ts
 * deltaCte), or `empty`, where that write returns no rows of the side, whose delta is the empty relation.
 */
type RidingDelta =
	| {
			readonly kind: "returned"
			readonly name: DeltaCteName
			readonly at: number
			readonly cte: Cte
	  }
	| { readonly kind: "empty"; readonly name: DeltaCteName }

/**
 * What rides the single statement of the writes `writes`, its names starting at `end`, past its writes' parts
 * (openSingleStatement): nothing, or the read-backs `readBacks` and the sides `carries` carried out of it
 * (write/schedule/plan.ts PlannedRiding), and each riding read-back with where its rows stand among the statement's.
 *
 * Every delta a riding read-back names of a relation the statement writes, and every side it carries, is one CTE of the
 * statement over that write's RETURNING (write/readback/deltas.ts deltaCte), named once past every name the parts
 * define, in the order of the statement's writes, then of their sides (`deltaSides`); a delta of a relation no
 * statement writes is the empty relation. Each carried side's carrier is filled from its CTE by a part of no row after
 * the read-backs' (write/readback/deltas.ts carriedStash), named past them too; a side the write returns no rows of
 * fills it with no row. Each read-back is lowered over those deltas, its statement named past them and past every
 * earlier read-back's (lower/conservative/types.ts ReadBackLowering start), and its statement is one part of the
 * statement after the writes' parts, in order, the names its part adds past all of those (`ridingPartOf`). None rides a
 * statement of no read-back and no carried side.
 */
const ridingSingle = (
	planned: PlannedRiding,
	writes: NonEmptyReadonlyArray<BuiltWrite>,
	end: NameSupplyStart,
	context: RidingContext
): { readonly riding: Riding; readonly riders: ReadonlyArray<RidingReadBack> } => {
	switch (planned.kind) {
		case "none":
			return { riding: { deltas: [], read: [], nameMap: [], parts: [] }, riders: [] }
		case "riding":
			return riddenSingle(planned.readBacks, planned.carries, writes, end, context)
	}
}

/** What rides a single statement of read-backs `readBacks` and carried sides `carries` (`ridingSingle`). */
const riddenSingle = (
	readBacks: ReadonlyArray<ReadBack>,
	carries: ReadonlyArray<CarriedSide>,
	writes: NonEmptyReadonlyArray<BuiltWrite>,
	end: NameSupplyStart,
	context: RidingContext
): { readonly riding: Riding; readonly riders: ReadonlyArray<RidingReadBack> } => {
	const { frontend } = context
	/** The sides of each relation's delta the riders read or carry, by the relation the statement writes. */
	const needed = new Map<string, Set<DeltaSide>>()
	for (const read of readBacks) {
		for (const d of read.deltas) {
			needed
				.getOrInsertComputed(deltaTarget(frontend.deltaEntries, d.relation), () => new Set())
				.add(d.side)
		}
	}
	for (const c of carries) {
		needed.getOrInsertComputed(c.relation, () => new Set()).add(c.side)
	}
	const names = new NameCursor(end)
	/** Each delta side the statement names a CTE of, by relation and side, in the order of its writes. */
	const named = names.named((supply) =>
		writes.flatMap((x, at) => {
			const sides = needed.get(x.relation.name)
			return deltaSides
				.filter((side) => sides?.has(side) === true)
				.map((side): RidingDelta => {
					const name = deltaCteName(x.relation, side, supply)
					const cte = deltaCte(x.statement, name)
					return cte === undefined ? { kind: "empty", name } : { kind: "returned", name, at, cte }
				})
		})
	)
	/** Each named side, by its relation, then its side. */
	const byRelation = new Map<string, Map<DeltaSide, RidingDelta>>()
	for (const d of named.value) {
		byRelation.getOrInsertComputed(d.name.relation.name, () => new Map()).set(d.name.side, d)
	}
	const sideOf = (relation: string, side: DeltaSide): RidingDelta | undefined =>
		byRelation.get(relation)?.get(side)
	const held = (target: string, side: DeltaSide): DeltaHeld | undefined => {
		const d = sideOf(target, side)
		if (d === undefined) {
			return emptyDelta(context.made, target, side)
		}
		switch (d.kind) {
			case "returned":
				return { kind: "cte", cte: d.name.cte, heading: d.name.heading }
			case "empty":
				return { kind: "empty" }
		}
	}
	const deltas: DeltasOf = (relation, side) =>
		deltaSourceIn(relation, frontend.deltaEntries, (target) => held(target, side))
	const placed = ridersOver(readBacks, deltas, context, names, writes.length)
	/** Each carried side's fill, a part of no row after the read-backs', over its CTE or of no row. */
	const stashes = carries.map((c): ReadBackPart => {
		const d = defined(
			sideOf(c.relation, c.side),
			"the delta CTE of a side carried out of the statement"
		)
		const stash = names.named((supply) =>
			carriedStash(
				d.kind === "returned" ? { kind: "returned", named: d.name } : { kind: "none" },
				c.carrier,
				carriedNames(c.carrier, supply)
			)
		)
		return { query: stash.value, params: [], nameMap: stash.nameMap, width: 0 }
	})
	const returned = named.value.flatMap((d) => (d.kind === "returned" ? [d] : []))
	return {
		riding: {
			deltas: returned.map((d) => d.cte),
			read: [...new Set(returned.map((d) => d.at))],
			nameMap: named.nameMap,
			parts: [...placed.map((p) => p.part), ...stashes]
		},
		riders: placed.map((p) => p.rider)
	}
}

/** Every side of a delta, in the order a statement names their CTEs. */
const deltaSides: ReadonlyArray<DeltaSide> = ["added", "removed", "met"]

/** The statement of one planned write op, its text the context's (StatementWriting). */
const buildWriteOp = <T extends StatementText>(
	w: StatementWriting<T>,
	step: PlannedWrite
): ModifyingStatement<InsertResult, T> | ModifyingStatement<DeleteResult, T> | PutStatement<T> => {
	const { relation, input } = step
	switch (step.op) {
		case "insert":
			return buildInsert(w, { relation, input, of: "insert", stamps: step.stamps })
		case "exactDelete":
			return buildExactDelete(w, { relation, input, except: step.except })
		case "anchoredDelete":
			return buildAnchoredDelete(w, { relation, anchor: step.anchor })
		case "displace":
			return buildDisplacingDelete(w, { relation, input, differing: step.differing })
		case "putInsert":
			return buildInsert(w, { relation, input, of: "put", half: step.half })
		case "upsert":
			return buildUpsert(w, { relation, input, inPlace: step.inPlace, arbiter: step.arbiter })
		case "updateFrom":
			return buildUpdateFrom(w, {
				relation,
				input,
				inPlace: step.inPlace,
				missing: step.missing
			})
		case "replace":
			return buildReplace(w, {
				relation,
				input,
				inPlace: step.inPlace,
				moved: step.moved,
				layout: step.layout
			})
	}
}

/** The duplicate-elimination placement the optimized artifact lowers its described members under, the same at every
 * compile of a prepared write (PreparedWrite.compile). No root of the write DAG observes repeats, because each consumer of a
 * member decides its own set boundary: a write statement reads it through SELECT DISTINCT unless distinctByEvidence
 * proves it distinct, a deletion ignores repeats, and a read-back is lowered on its own.
 * So the placement places a DISTINCT only where a node inside a member observes repeats, a fold, a
 * bound or a set form, and elides every other boundary the conservative realization emits, each elision under its
 * certificate. The conservative artifact keeps every boundary, and the write oracle compares the two. Its proofs
 * resolve keys through `catalog`, the schema's, which the write's checks read too (CheckBasis): its constraints and its
 * views' unique indexes, named as the installation installs them. */
const placementOf = (dag: RelDag, catalog: EvidenceCatalog): DedupPlan =>
	unwrap(
		placeDeduplication(dag, {
			context: "transaction",
			/**
			 * A write program records no constraint premise: its statements run in the transaction they prove for. Its
			 * placement carries no physical properties computed before it.
			 */
			carried: propsUnder({
				context: "transaction",
				catalog,
				realization: unplaced,
				roots: "ignored"
			}),
			roots: "ignored"
		})
	)

/** The facts one compile lowers by, over the write's placement, and the certificates its lowering records, its own:
 * each compile records into a list of its own. */
const writeFacts = (
	placement: DedupPlan
): { readonly facts: ShapeFacts; readonly certificates: ReadonlyArray<Certificate> } => {
	const certificates: Array<Certificate> = [...placement.certificates]
	const facts = shapeFactsFromPlan(placement, {
		derivedDefinition: false,
		certify: (certificate) => {
			if (!certificates.some((c) => canonicalEquals(c, certificate))) {
				certificates.push(certificate)
			}
		}
	})
	return { facts, certificates }
}

/** What every check of a write's statements reads of its schema (write/entry/precheck.ts EntryCheck `base`,
 * `catalog`), made once for its compile: the base its filters and its memberships' owners read, checked, and the
 * catalog they are lowered against, which the write's placement proves its keys by too (placementOf). */
type CheckBasis = Pick<ActionEntryCheck, "base" | "catalog">

/** The check a planned check of a query entry builds: its membership against the base, under the role's names, which
 * the write is compiled as (`world`), or the refusal of a whole addition. A membership check exists only in a role's
 * compilation, whose frontend wrote a query entry, and is of the role's world (`preparedOver`): the frontend reads no
 * installed name, so the names are the compile's, never its frontend's. */
const entryCheckOf = (check: PlannedCheck, basis: CheckBasis, world: WriteWorld): EntryCheck => {
	switch (check.kind) {
		case "outside":
			return check
		case "claimed":
		case "membership":
			return actionEntryCheckOf(check, basis, world)
	}
}

/** The check a planned check of an action's facts builds (`entryCheckOf`). */
const actionEntryCheckOf = (
	check: ActionCheck,
	basis: CheckBasis,
	world: WriteWorld
): ActionEntryCheck => {
	switch (check.kind) {
		case "claimed":
			return {
				kind: "claimed",
				membership: check.membership,
				entry: check.entry,
				relation: check.relation,
				base: basis.base,
				catalog: basis.catalog
			}
		case "membership":
			switch (world.kind) {
				case "reality":
					return defect(
						`the membership check of ${check.entry.entry} in reality's write: only a role's front end makes one (preparedOver)`
					)
				case "role":
					return {
						kind: "membership",
						entry: check.entry,
						relation: check.relation,
						probes: check.probes,
						base: basis.base,
						catalog: basis.catalog,
						world: world.names
					}
			}
	}
}

/**
 * A write compiled up to its lock plan: what its compile reads before the installation's borrow facts, made once for
 * each ChangeSet and set of claims and compiled under the LockPlan its role's members are proved by (`compile`).
 *
 * It holds the write front end, the ChangeSetDesc checked against the schema and grouped into the WriteIR's actions
 * (compileChangeSet), and each put's target (choosePutTargets), which read the schema, the claims, the laws and the
 * clock: `prepare` is given PrepareWriteOptions. Everything that reads the installation's borrow facts is `compile`'s: the lowering's write context and the statements built over it. So
 * is everything a compile appends to as it lowers, made afresh by each compile and never held here:
 * the facts whose certificates the lowering records (writeFacts), the statement share, the shape state and the share
 * index's memo, and its placement, which reads no borrow fact but holds the physical analysis of the write's whole DAG its
 * facts read: each compile places the write for itself and drops the placement as it returns. A prepared
 * write holds no analysis beyond what its compiled write holds (`frontend`, the put choices).
 */
export class PreparedWrite {
	readonly schema: CheckedSchema
	readonly options: PrepareWriteOptions
	readonly frontend: WriteFrontend
	readonly chosen: ChosenTargets

	constructor(
		schema: CheckedSchema,
		options: PrepareWriteOptions,
		frontend: WriteFrontend,
		chosen: ChosenTargets
	) {
		this.schema = schema
		this.options = options
		this.frontend = frontend
		this.chosen = chosen
	}

	/**
	 * The write compiled (compileWrite's steps 3 to 5), its flight proved and borrowed by `locks`, placed for this
	 * compile alone. The optimized artifact lowers the write restated (write/schedule/plan.ts restatedWrite), its
	 * actions and read-backs each the restated node standing in its place, and each put its choice; the conservative
	 * realization lowers the checked one. Its placement of the deduplication over the restated DAG (writeFacts) holds
	 * the physical analysis its facts read, so it is this compile's alone and held by nothing past it.
	 */
	compile(locks: LockPlan, servedAs: WriteServedAs): Result.Result<CompiledWrite, CompileError> {
		return catchRefusal(() => compileAt(this, locks, servedAs))
	}
}

const prepare = (
	schema: CheckedSchema,
	desc: ChangeSetDesc,
	options: PrepareWriteOptions
): PreparedWrite =>
	preparedOver(
		schema,
		unwrap(
			compileChangeSet(schema, desc, {
				claims: options.claims,
				laws: options.laws,
				views: options.views,
				codes: options.names.codes,
				clock: options.clock,
				source: options.source
			})
		),
		options
	)

/**
 * A write prepared over its front end `frontend`, compiled already: its put targets chosen (steps 1 and 2). The front
 * end and `options` are of one world, checked once here for every compile of it: a role's front end writes its query
 * entries, whose membership checks only the role's names build (`actionEntryCheckOf`), and its statements are served
 * under the role's grants (`bindingOf`); reality's front end writes none and is served as reality's.
 */
const preparedOver = (
	schema: CheckedSchema,
	frontend: WriteFrontend,
	options: PrepareWriteOptions
): PreparedWrite => {
	if (frontend.schema.world.kind !== options.world.kind) {
		return defect(
			`a write's front end of ${frontend.schema.world.kind}'s schema prepared as ${options.world.kind}'s write`
		)
	}
	return new PreparedWrite(schema, options, frontend, choosePutTargets(frontend))
}

/**
 * What every statement a write's transaction may send is bound under (sql/emit.ts Emitting): one advice scope for all
 * of them, its statements', its read-backs' and its stand-ups', and the catalog of the installation it writes; a
 * role's served under its grants, every statement admitted by its role first (insert-only.ts), then held to them
 * (sql/grants.ts).
 */
const bindingOf = (schema: CheckedSchema, options: CompileWriteOptions): Emitting => {
	const { world } = options
	switch (world.kind) {
		case "reality":
			return { kind: "advised", scope: new AdviceScope(), catalog: options.catalog }
		case "role":
			return {
				kind: "served",
				scope: new AdviceScope(),
				catalog: options.catalog,
				grants: world.grants,
				admits: insertOnly(schema, world, options.names, options.laws)
			}
	}
}

/**
 * A prepared write compiled under `locks`: steps 3 to 5 of compileWrite, over the front end and put targets it holds,
 * restated (write/schedule/plan.ts restatedWrite), and the placement of its deduplication over the restated DAG
 * (placementOf).
 */
const compileAt = (
	write: PreparedWrite,
	locks: LockPlan,
	servedAs: WriteServedAs
): CompiledWrite => {
	const { schema, frontend, chosen } = write
	const options: CompileWriteOptions = { ...write.options, locks }
	const restated = restatedWrite(frontend, chosen)
	/** What every check of the write reads of its schema, made once (CheckBasis). */
	const checks: CheckBasis = {
		base: frontend.schema.definitions(),
		catalog: evidenceCatalog(frontend)
	}
	const placed = writeFacts(placementOf(restated.frontend.ir.dag, checks.catalog))
	const binding = bindingOf(schema, options)
	/** The statements every lowering below builds, shared where their requests are equal. */
	const share = new StatementShare<UnprintedSql>()
	/** A write's described members lower statement by statement, and no CTE policy shares their stages. */
	const state = new ShapeState(emptyCtePlan, noKeys)
	/**
	 * The templates of the compile's nodes (ir/dag-digest.ts DagTemplates), which its share planning's keys, its
	 * lowering's evaluation keys and attachment share keys and its read-backs' digests and lowerings all read, each
	 * node's written once for the compile.
	 */
	const templates = new DagTemplates("derivation")
	/**
	 * The carrier of each carried bound input, by its parameter, which every lowering below reads its InputSets through
	 * (BoundCarrierOf): the first of the program's carriers, made before the plan (write/schedule/plan.ts boundCarriers),
	 * which fills each first among its stratum's steps.
	 */
	const carried = boundCarriers(restated.frontend, { typing: sessionTyping(options.names) })
	const bound: ReadonlyMap<ParamId, BoundCarrier> = new Map(
		carried.inputs.map(({ input, carrier }) => [input.param, carrierRows(carrier)] as const)
	)
	const sharing = new StatementSharing(
		new ShareIndex(restated.frontend.ir.dag, unnarrowed, templates, placed.facts),
		optimizedDispatch(placed.facts, state).dispatch,
		(node, cx, env, restriction) => {
			switch (node.kind) {
				case "Union":
					return keyedUnion(placed.facts, node, cx, env, restriction)
				case "Group":
					return keyedGroup(placed.facts, node, cx, env, restriction, "evaluation")
			}
		},
		placed.facts
	)
	const lowering: Lowering = {
		state,
		sharing,
		bound: (param) => bound.get(param),
		parts: new StatementShare<UnprintedSql>(),
		checks,
		w: writeContext(restated.frontend.ir.dag, {
			names: options.names,
			reads: options.reads,
			params: frontend.params,
			dispatch: sharing.dispatch,
			share,
			generation: generations(options.laws, options.world),
			copies: options.laws.copies,
			templates,
			bound: (param) => bound.get(param),
			binding
		})
	}
	const plan = planWrite(restated.frontend, restated.chosen, carried, {
		distinct: (node, relation) => distinctByEvidence(placed.facts, node, relation),
		shares: (members, realizing) => {
			const fixed = placed.facts.fixed
			const shares = unwrap(
				realizing.kind === "single"
					? planStatementShares(
							sharing.index,
							members,
							(node) => heldEvaluationKey(lowering.w.cx, node),
							{ kind: "byKeys", fixed }
						)
					: planStatementShares(sharing.index, members, noneHeld, {
							kind: "sequential",
							fixed,
							changed: realizing.changed,
							outside: realizing.outside
						})
			)
			for (const planned of shares) {
				certifyRestriction(placed.facts, planned)
			}
			return shares
		}
	})
	const {
		artifact: optimized,
		families,
		locks: proof,
		load
	} = optimizedArtifact(restated.frontend, plan, lowering, options, servedAs)
	const ownBorrows: ReadonlyArray<BorrowsAt> = [
		{
			at: { login: "", role: "", member: { kind: "workload", name: "" } },
			borrows: proof.borrows
		}
	]
	const ownOrder = lockOrder(ownBorrows, [])
	if (!ownOrder.ok) {
		return defect(
			"a write's own borrows order its locks with no cycle: the borrow rules refused one"
		)
	}
	const own: LockOrder = {
		ranked: ownOrder.value,
		classes: unwrap(lockClasses(noHistory.locks, ownOrder.value))
	}
	const program: CompiledWrite = {
		locks: proof,
		ranks: unwrap(lockRanks(proof.borrows, own)),
		immediate: immediateOf(frontend, options.names),
		counts: heldCountsOf(proof.written, options.names),
		kind: "write",
		context: "transaction",
		optimized: optimized.statements.map((s) => s.spec),
		certificates: placed.certificates,
		frontend,
		choices: chosen.choices,
		plan,
		due: dueSet(options.laws, plan, rowLocal),
		artifact: optimized,
		load,
		placements: families,
		params: callerParams(frontend.params),
		clocked: clockedParams(frontend.params),
		slots: frontend.slots,
		binding: decideBinding(frontend)
	}
	return program
}

/** The WriteProgram of a ChangeSet's Description against a checked schema.
 *
 * Compiling a ChangeSet into its WriteProgram.
 *
 * "WriteProgram: a ChangeSet's compiled artifacts: per stratum, the insert, delete, and put statements chosen per
 * relation, their RETURNING channels that form delta.added and delta.removed, netted across strata (added minus
 * later-removed, removed minus later-added), the read-back statements over the post-change state, the outcome decoders
 * for counts, reads, and witnesses. Reusable across sessions".
 * compileWrite builds it in five steps:
 *
 * 1. The write front end: the ChangeSetDesc checked against the schema and grouped into the WriteIR's actions
 *    (frontend/).
 * 2. The put targets: each put's statement, chosen with the proofs the whole ChangeSet and its DAG
 *    give.
 * 3. The schedule: the statements in order, each described member a leading CTE or a carrier, each read-back riding
 *    the one statement that makes its deltas, or after the strata where it reads none a statement makes, and each
 *    stratum where one snapshot suffices one single statement.
 * 4. The optimized artifact: each planned statement built by its package (insert/, delete/, carriers/, put/),
 *    a single statement's writes its parts, each riding read-back a part of its statement over that statement's
 *    RETURNING, and each read-back after the strata lowered over the post-change state, every stored relation a
 *    statement joins restricted to the keys of the rows it holds (write/probe.ts amongHeld), so no carrier is analyzed
 *    and none needs to be. The conservative realization, the write oracle's
 *    baseline, is no part of it (test/support/conservative.ts conservativeWrite).
 * 5. The template: its requirements, and the outcome: count rules, the witness decoder and the constraint-to-law map.
 *
 * A WriteProgram holds no parameter value; binding normalizes and encodes one application's inputs as their arrays,
 * and says which statements an empty input lets the runtime skip. */
export const compileWrite = (
	schema: CheckedSchema,
	desc: ChangeSetDesc,
	options: CompileWriteOptions
): Result.Result<CompiledWrite, CompileError> =>
	catchRefusal(() => {
		const { locks, ...prepareOptions } = options
		return unwrap(prepare(schema, desc, prepareOptions).compile(locks, "call"))
	})

/**
 * A ChangeSet's Description prepared against a checked schema (PreparedWrite): steps 1 and 2 of compileWrite, which
 * read no borrow fact, for PreparedWrite.compile to compile under its LockPlan.
 */
export const prepareWrite = (
	schema: CheckedSchema,
	desc: ChangeSetDesc,
	options: PrepareWriteOptions
): Result.Result<PreparedWrite, CompileError> => catchRefusal(() => prepare(schema, desc, options))

/**
 * A ChangeSet prepared over the front end another compile of it made (program/workload/compile.ts PlannedFrontends):
 * step 2 of compileWrite alone, the front end being the one prepareWrite would compile from `options`, which reads no
 * installed name, so a front end compiled over the same law model, role, claims and clock serves this compile's names.
 */
export const preparedWrite = (
	schema: CheckedSchema,
	frontend: WriteFrontend,
	options: PrepareWriteOptions
): Result.Result<PreparedWrite, CompileError> =>
	catchRefusal(() => preparedOver(schema, frontend, options))
