import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import {
	type BorrowInstallation,
	lockOrder,
	memberBorrows
} from "#compiler/analysis/isolation/borrows.ts"
import type { MemberFacts } from "#compiler/analysis/isolation/facts.ts"
import { propsUnder, unplaced } from "#compiler/analysis/physical/analyze.ts"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { canonicalEquals, catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import type { Borrow, BorrowFault, GroupRead, SweepFacts } from "#compiler/core/certificate.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { identifierOf } from "#compiler/core/identity.ts"
import type { ColumnIdent, ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { prepared } from "#compiler/core/prepared.ts"
import { type Certificate, localCertificate } from "#compiler/ir/certificate.ts"
import type { ClockBinding, ClockSource } from "#compiler/ir/clock.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import { DagTemplates } from "#compiler/ir/dag-digest.ts"
import type { ChangeSetDesc } from "#compiler/ir/desc.ts"
import { isSequence, isTreeOf } from "#compiler/ir/family.ts"
import { groupStartOf, familyDrawn } from "#compiler/ir/fill.ts"
import { type ColumnKey, columnKeyOf, familyKey, type RelationInfo } from "#compiler/ir/law.ts"
import { unnarrowed } from "#compiler/ir/narrowing.ts"
import { type PhysicalNames, sessionTypeRef } from "#compiler/ir/physical.ts"
import {
	type CallerParamDecl,
	type ClockParamDecl,
	callerParams,
	clockedParams,
	type FilledRows,
	filledRowsParam,
	type ProgramArtifacts,
	type StatementSpec,
	walkedRows
} from "#compiler/ir/products.ts"
import {
	boundParamsRead,
	type DeltaSide,
	edgesOf,
	type NodeOf,
	type RelDag,
	type RelNode
} from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { ReadBack } from "#compiler/ir/write.ts"
import {
	type CatalogSchema,
	evidenceCatalog,
	type ViewEvidence
} from "#compiler/laws/model/catalog.ts"
import { generations } from "#compiler/laws/model/generation.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import { SharedAnalyses } from "#compiler/logical/annotate.ts"
import { evaluationWidth, readsOnlyParameters } from "#compiler/lower/conservative/call/index.ts"
import { type LowerContext, WriteParams } from "#compiler/lower/conservative/context.ts"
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
import { plainType } from "#compiler/scalar/native.ts"
import { queryUses } from "#compiler/schema/walk.ts"
import type {
	Cte,
	Dml,
	EmittedSql,
	Select,
	StatementText,
	UnprintedSql
} from "#compiler/sql/ast.ts"
import {
	AdviceScope,
	freshNames as startNames,
	type NameMap,
	NameSupply,
	type NameSupplyStart,
	namedQuery,
	namesPast,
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
import { wildcardText } from "#compiler/scalar/compute/types.ts"
import type { ReadCatalog } from "#compiler/sql/bind.ts"
import { costChosen, type Emitting, emitText, unprintedText } from "#compiler/sql/emit.ts"
import {
	borrowStatements,
	type FlightBorrows,
	type KeyBindings,
	type KeyInput,
	lockRanks
} from "#compiler/write/borrow/plan.ts"
import { type AddedRows, unitSql } from "#compiler/write/delete/unit.ts"
import {
	type AppendedMember,
	additionsSql,
	memberKeyOf,
	type OwnerRows,
	type PutOwner,
	type RowSource
} from "#compiler/write/family/additions.ts"
import {
	type Deferring,
	type EditedMember,
	familyInputs,
	type RefillRoot,
	removalsSql
} from "#compiler/write/family/removals.ts"
import {
	layoutColumns,
	memberFamilies,
	type RowLayout,
	rowLayout
} from "#compiler/write/family/statements.ts"
import type { FamilyWriteSql } from "#compiler/write/family/written.ts"
import {
	compileChangeSet,
	type EditSlot,
	type EnumeratedInput,
	type MemberSlot,
	type SlotGroup,
	stratumLayouts,
	transactionEvidence,
	type WriteFrontend
} from "#compiler/write/frontend/compile.ts"
import type { EntryClaims } from "#compiler/write/frontend/entry.ts"
import type { PlainRefill } from "#compiler/write/frontend/refill.ts"
import { type FamilyNode, sameNode } from "#compiler/write/frontend/schedule.ts"
import { distinctByEvidence, type WriteInput } from "#compiler/write/insert/input.ts"
import { buildInsert } from "#compiler/write/insert/protocol.ts"
import {
	type BorrowResult,
	type DeleteResult,
	type InsertResult,
	type ModifyingStatement,
	ownStatement,
	proposalOf,
	StatementShare,
	type WriteContext,
	writeContext,
	type WriteNames,
	type WriteStatement,
	type StatementWriting
} from "#compiler/write/insert/statement.ts"
import { admittedFlight } from "#compiler/write/program/admission.ts"
import {
	type Access,
	carrierAccess,
	castsNothing,
	DependencyTracker,
	dependingOn,
	type SettlingStatement,
	type FormText,
	sentFlightOf,
	type PlacedStatement,
	type RidingReadBack,
	type SentFlight,
	relationAccess,
	resultHeading,
	settledArtifact,
	singleStatementSpec,
	type WriteArtifact,
	wholeText,
	writeStatementSpec
} from "#compiler/write/program/artifact.ts"
import { decideBinding, freshLayoutOf } from "#compiler/write/program/decide.ts"
import { insertOnly } from "#compiler/write/program/insert-only.ts"
import {
	freshNames,
	noRiding,
	type ReadBackPart,
	type Riding,
	ridingFamilyStatement,
	type SharedPart,
	type SingleStatement,
	singleStatement
} from "#compiler/write/program/single.ts"
import { withStagedSlots } from "#compiler/write/program/slot-carriers.ts"
import {
	choosePutTargets,
	type ChosenTargets,
	chosenIn,
	type PutChoice
} from "#compiler/write/put/choose.ts"
import { buildUpdateFrom, buildUpsert, type PutStatement } from "#compiler/write/put/statement.ts"
import {
	carriedNames,
	carriedStash,
	type DeltaCteName,
	type DeltaHeld,
	deltaAfter,
	deltaCte,
	deltaCteName,
	deltaIn,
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
import {
	type ActionCheck,
	type CarriedSide,
	fillReads,
	type PlanAction,
	type PlannedCheck,
	type PlannedWrite,
	planWrite,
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
	 * The rank of each lock kind its borrow statements take (lower/conservative/types.ts LockRank): where it compiles,
	 * each kind's place in the order its own borrows need (analysis/isolation/borrows.ts lockOrder over this write alone),
	 * so a write compiled in process and run as it is ranks every kind it takes; each kind's place in the installation's
	 * lock order once certification orders them (write/borrow/plan.ts lockRanks).
	 */
	readonly ranks: ReadonlyArray<LockRank>
	/** What its flight sends last, before COMMIT (runtime/write/flight.ts WriteImmediate, `immediateOf`). */
	readonly immediate: WriteImmediate
	readonly frontend: WriteFrontend
	readonly choices: ReadonlyArray<PutChoice>
	readonly plan: WritePlan
	/** The optimized artifact, the one an application runs. */
	readonly artifact: WriteArtifact
	/** Where each family statement is placed in its stratum's schedule, which every realization places it by. */
	readonly placements: ReadonlyArray<FamilyPlacement>
	/**
	 * The parameters the members and read-backs declare that a call supplies, every one but those its member binds to the
	 * database's clock, and the enumerated member slots binding fills.
	 */
	readonly params: ReadonlyArray<CallerParamDecl>
	/** The parameters its member binds to the database's clock, which its statements print as the reading. */
	readonly clocked: ReadonlyArray<ClockParamDecl>
	readonly slots: ReadonlyArray<SlotGroup>
	/** What binding one application reads besides its values, decided here (decide.ts decideBinding). */
	readonly binding: Binding
}

/** What a statement's input reads: the carriers it scans and the stored relations a described member reads. */
const inputReads = (inputs: ReadonlyArray<WriteInput>): ReadonlyArray<Access> =>
	inputs.flatMap((input) =>
		input.kind === "carrier"
			? [carrierAccess(input.carrier.name)]
			: input.kind === "described"
				? input.node.meta.reads.map(relationAccess)
				: []
	)

/**
 * The carriers of the bound relation parameters a statement rooted at `roots` reads (ir/rel.ts boundParamsRead): the
 * carrier `bound` holds each in, filled first among its stratum's steps (write/schedule/plan.ts step `bound`); none
 * where the write carries none, as almost every write does.
 */
const boundReads = (
	bound: ReadonlyMap<ParamId, WriteCarrier>,
	roots: ReadonlyArray<RelNode>
): ReadonlyArray<Access> =>
	bound.size === 0
		? []
		: [...boundParamsRead(roots)].map((param) =>
				carrierAccess(defined(bound.get(param), "a carried bound input's carrier").name)
			)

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
		case "keys": {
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
					first: share.restriction.kind === "keys"
				}) as const
		)
	].toSorted((a, b) => a.height - b.height || Number(b.first) - Number(a.first))

export interface ArtifactBuilder {
	/** Each statement placed so far, a read-back's naming its read-back, with its audited AST for the carriers'
	 * analysis; its length is the position the next statement placed takes. */
	readonly statements: Array<SettlingStatement>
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
const memberSlotOf = (frontend: WriteFrontend, slot: ParamId): MemberSlot =>
	defined(frontend.slotsById.get(slot), `the member slot ${slot}, an edit's`).slot

/** The relations a family placement reads and writes, which orders it against the artifact's other statements. */
const placementRelations = (placement: FamilyPlacement): ReadonlyArray<string> => [
	...new Set(placement.step.parts.map((p) => p.relation))
]

/**
 * A program's family statements (write/family/additions.ts, removals.ts, write/delete/unit.ts), built once over the
 * installed names: each family statement the schedule placed among a stratum's writes (frontend/schedule.ts
 * FamilyNode), each unit delete's described source a precheck reads read from the carrier its plan fills
 * (WritePlan `sources`).
 */
const familyProgram = (
	frontend: WriteFrontend,
	w: WriteContext,
	sources: WritePlan["sources"]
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
									insertingSlots(input).map((slot) => ({ kind: "slot", slot }))
								)
							: []
					)
				}
				const sql = unitSql({ ...w, start: ownStatement }, node.units, node.below, addedOf)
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
						start: groupStartOf(frontend.laws.theory.fill, relation.name, family),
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
			const slotOf = (slot: ParamId | undefined): MemberSlot | undefined =>
				slot === undefined ? undefined : memberSlotOf(frontend, slot)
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
						puts: undefined,
						deletes: undefined,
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
						puts: undefined,
						deletes: undefined,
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
						const stamped = new Set(stamps.map((st) => columnKeyOf(st.field.name)))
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
				/** Each appended relation's row sources: its slots, then its nested rows. */
				const sourced = new Map<string, [RowSource, ...Array<RowSource>]>()
				for (const edit of stratumEdits) {
					const slots = edit.slots.flatMap((e) => {
						if (e.as === "deletes") {
							return []
						}
						return [{ as: e.as, slot: memberSlotOf(frontend, e.slot), stamps: e.stamps }]
					})
					if (isNonEmpty(slots)) {
						sourced.set(edit.relation.name, [{ kind: "slots", slots }])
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
									fresh: isSequence(f.family)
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
						return isNonEmpty(recounted) && owner.mutable
							? [{ owner, slot, families: recounted }]
							: []
					}
				)
				const ownerCopies = node.appends === "rows" ? node.ownerCopies : []
				/** The rows of each owner whose copies the statement reads from its parameters (schedule.ts CopySource
				 * `held`), each source its frontend names (schedule.ts HeldOwner): a slot's facts or the stratum's nested
				 * rows. */
				const ownerRows = new Map(
					(node.appends === "rows" ? node.held : []).map(
						({ owner, rows }) =>
							[
								owner,
								mapNonEmpty(rows, (r): OwnerRows =>
									r.kind === "slot"
										? { kind: "slot", slot: memberSlotOf(frontend, r.slot) }
										: defined(
												nestedRows.get(owner),
												`the nested rows of ${owner} a held copy reads`
											)
								)
							] as const
					)
				)
				const sql = additionsSql(w0, appended, putOwners, ownerCopies, ownerRows, deferring, stored)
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
			/** The member's slot of `as`, none where the stratum edits it so in no slot. */
			const editSlotOf = (as: EditSlot["as"]): MemberSlot | undefined =>
				slotOf(memberSlots.find((e) => e.as === as)?.slot)
			const removing: EditedMember = {
				relation,
				layout: layoutOf(relation.name),
				puts: editSlotOf("puts"),
				deletes: editSlotOf("deletes"),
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
				stored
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
	| { readonly kind: "none" }
	| {
			readonly kind: "riding"
			readonly readBacks: ReadonlyArray<ReadBack>
			readonly carries: ReadonlyArray<CarriedSide>
			readonly context: RidingContext
	  }

/**
 * Places the family statement of `node` in `stratum`, after the statements placed so far and those `deps` gives it,
 * with the read-backs `riders` riding it, each evaluated in it, and the sides it carries filled in it (`ridingFamily`).
 */
export const placeFamily = (
	b: ArtifactBuilder,
	placements: ReadonlyArray<FamilyPlacement>,
	stratum: StratumAt,
	node: FamilyNode,
	deps: (placement: FamilyPlacement) => ReadonlyArray<number>,
	riders: FamilyRiders
): void => {
	const placement = defined(
		placements.find((p) => p.stratum === stratum && sameNode(p.node, node)),
		"a family statement the schedule placed, built once"
	)
	const { step, sql } = placement
	const ridden =
		riders.kind === "riding"
			? ridingFamily(sql, riders.readBacks, riders.carries, riders.context)
			: { ast: sql.ast, sql: sql.sql, params: sql.params, width: sql.width, riders: [] }
	placeSpec(
		b,
		step,
		Object.freeze({
			sql: ridden.sql.text,
			plan: ridden.sql.plan,
			paramSlots: ridden.params,
			heading: [
				{ name: "tag", type: plainType("int4") },
				...indices(ridden.width).map((i) => ({ name: `column ${i + 1}`, type: wildcardText }))
			],
			role: "member",
			dependsOn: Object.freeze([...deps(placement)])
		}),
		ridden.ast,
		ridden.sql.nameMap,
		wholeText(ridden.sql),
		ridden.riders
	)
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
 * (write/program/single.ts singleStatement). A read-back's statement rides in its first form.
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
	const start = namesPast(sql.sql.nameMap, ownStatement)
	const named = new Map(
		frontend.deltas.flatMap((d) => (d.kind === "relation" ? [[d.relation.name, d] as const] : []))
	)
	const targetOf = (relation: string): string => deltaTarget(frontend.deltaEntries, relation)
	const supply = new NameSupply(start)
	const written = new Set<string>(sql.returnings.map((r) => r.relation))
	/** Each inserted relation's added side the read-backs name, a CTE over its insert's RETURNING. */
	const added = new Map<string, DeltaCteName>()
	const deltaCtes = sql.returnings.flatMap((r) => {
		const delta = named.get(r.relation)
		const read =
			readBacks.some((x) =>
				x.deltas.some((d) => targetOf(d.relation) === r.relation && d.side === "added")
			) || carries.some((c) => c.relation === r.relation && c.side === "added")
		if (delta === undefined || !read || r.result.kind !== "insert" || r.rows !== "facts") {
			return []
		}
		const cte = deltaCteName(delta.relation, "added", supply)
		added.set(r.relation, cte)
		return [familyAddedCte(r, r.result, cte)]
	})
	const deltaNames: NameMap = supply.map()
	const held = (target: string, side: DeltaSide): DeltaHeld | undefined => {
		const cte = side === "added" ? added.get(target) : undefined
		if (cte !== undefined) {
			return { kind: "cte", cte: cte.cte, heading: cte.heading }
		}
		return written.has(target) ? { kind: "empty" } : emptyDelta(context.made, target, side)
	}
	const deltas: DeltasOf = (relation, side) =>
		deltaSourceIn(relation, frontend.deltaEntries, (target) => held(target, side))
	const lowered = ridersOver(
		readBacks,
		deltas,
		context,
		namesPast(deltaNames, start),
		sql.parts.length
	)
	const placed = lowered.placed
	let cursor = lowered.cursor
	/** Each carried side's fill, a part of no row after the read-backs', over its CTE, or of no row where none is. */
	const stashes = carries.map((c, at) => {
		const stashSupply = new NameSupply(cursor)
		const query = carriedStash(
			c.side === "added" ? added.get(c.relation) : undefined,
			c.carrier,
			carriedNames(c.carrier, stashSupply)
		)
		const nameMap = stashSupply.map()
		cursor = namesPast(nameMap, cursor)
		return {
			part: { query, params: [], nameMap, width: 0 },
			tag: sql.parts.length + readBacks.length + at
		}
	})
	return {
		...ridingFamilyStatement(
			sql,
			deltaCtes,
			deltaNames,
			[...placed, ...stashes],
			cursor,
			context.binding
		),
		riders: placed.map((p) => p.rider)
	}
}

/** What the statement filling a carried side's carrier writes, for the dependency tracker. */
const carriedAccess = (carried: CarriedSide): Access => carrierAccess(carried.carrier.name)

/** A statement placed at the next position: its step, its spec, its audited AST, how its text is sent and the
 * read-backs riding it. */
const placeSpec = (
	b: ArtifactBuilder,
	step: Extract<
		WriteStep,
		{
			readonly kind: "write" | "carrier" | "single" | "check" | "familyWrite"
		}
	>,
	spec: StatementSpec<WriteParamSlot>,
	ast: Dml,
	nameMap: WriteStatement["sql"]["nameMap"],
	text: FormText,
	riders: ReadonlyArray<RidingReadBack>
): number => {
	const position = b.statements.length
	b.statements.push({
		kind: "own",
		step: Object.freeze(step),
		spec,
		ast,
		text,
		riders,
		names: nameMap
	})
	return position
}

/** A statement sent whole placed at the next position. */
export const placeStatement = (
	b: ArtifactBuilder,
	statement: WriteStatement | PutStatement,
	step: Extract<WriteStep, { readonly kind: "write" | "carrier" | "check" }>,
	dependsOn: ReadonlyArray<number>
): number =>
	placeSpec(
		b,
		step,
		writeStatementSpec(statement, dependsOn),
		statement.ast,
		statement.sql.nameMap,
		wholeText(statement.sql),
		[]
	)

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
	admission: ReadBackAdmission,
	dependsOn: ReadonlyArray<number>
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
		spec: Object.freeze({
			...spec,
			role: "readBack",
			dependsOn: Object.freeze([...new Set(dependsOn)].toSorted((x, y) => x - y))
		}),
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
	params: ReadonlyArray<CallerParamDecl>,
	binding: Emitting
): WriteArtifact =>
	settledArtifact(admittedFlight(b.statements, cx, params), Object.freeze([...carriers]), binding)

/** How the optimized artifact's described members lower: its shape state, whose log holds the CTEs of the statement
 * being lowered, the sharing of sub-queries across its statements, and the context its statements are built in. */
interface Lowering {
	readonly state: ShapeState
	readonly sharing: StatementSharing
	/** The context of the statements the program sends alone, each printed. */
	readonly w: StatementWriting<EmittedSql>
	/**
	 * The statements of a stratum's single statement's parts the compilation built, which an equal request shares: none
	 * printed, since the single statement composes them, the one print, and a part reads its shared CTEs, which the single
	 * statement alone binds (StatementWriting).
	 */
	readonly parts: StatementShare<UnprintedSql>
	/** The carrier each carried bound input's InputSets read, the read-backs' as the members' (WriteLowering `bound`). */
	readonly bound: BoundCarrierOf
}

/**
 * The optimized artifact, the scheduled statements, each lowered once, and the family statements it places, built once
 * (`familyProgram`). Each member slot two or more statements read is staged once into a carrier (slot-carriers.ts),
 * which those statements read; the conservative realization, the write oracle's baseline, reads every slot's arrays
 * itself. Its caller parameters are admitted in the statements a call may send first (admission.ts admittedFlight), as
 * the conservative realization's are.
 */
const optimizedArtifact = (
	frontend: WriteFrontend,
	plan: WritePlan,
	lowering: Lowering,
	options: CompileWriteOptions
): {
	readonly artifact: WriteArtifact
	readonly families: ReadonlyArray<FamilyPlacement>
	readonly locks: LockProof
} => {
	const placed = optimizedPlacement(frontend, plan, lowering, options)
	/** The flight of `statements`, staged and admitted, and its carriers, none of its statements bound since. */
	const flight = (statements: ReadonlyArray<SettlingStatement>) => {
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
	const settled = (f: ReturnType<typeof flight>): WriteArtifact =>
		settledArtifact(f.statements, f.carriers, lowering.w.binding)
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
		keyBindings(frontend, options.world, options.locks.installation),
		locks.borrows
	)
	return {
		artifact: settled(
			borrows === undefined ? candidate : flight(withBorrows(placed.builder.statements, borrows))
		),
		families: placed.families,
		locks
	}
}

/**
 * `placed` with the borrow statement of `borrows` first and its guard, where it has one, right after it
 * (write/borrow/plan.ts), each a statement of its own whose step is `borrow`, every later statement's dependencies moved
 * past them: before every statement that reads or writes a borrowed unit's rows, and after nothing but the borrow
 * statement, whose recorded locks the guard reads, since each reads the call's bindings alone. Staging then puts its
 * slots' carriers ahead of them (slot-carriers.ts withStagedSlots), which read the call's input alone and which neither
 * reads, and the admission rides the first statement a call sends (admission.ts admittedFlight).
 */
const withBorrows = (
	placed: ReadonlyArray<SettlingStatement>,
	borrows: FlightBorrows
): ReadonlyArray<SettlingStatement> => {
	const led: ReadonlyArray<readonly [BorrowStep["statement"], WriteStatement<BorrowResult>]> =
		borrows.guard === undefined
			? [["borrow", borrows.borrow]]
			: [
					["borrow", borrows.borrow],
					["guard", borrows.guard]
				]
	const moved = placed.map((p) =>
		dependingOn(
			p,
			p.spec.dependsOn.map((d) => d + led.length)
		)
	)
	const own = led.map(([kind, statement], at): PlacedStatement => ({
		kind: "own",
		step: Object.freeze({ kind: "borrow", statement: kind }),
		spec: writeStatementSpec(statement, at === 0 ? [] : [at - 1]),
		ast: statement.ast,
		text: wholeText(statement.sql),
		riders: [],
		names: statement.sql.nameMap
	}))
	return [...own, ...moved]
}

/**
 * `statements`, a flight in the order it runs, once its borrows lead every statement that reads a stored row: ahead of
 * its last borrow statement stand only borrows and the carriers around the strata, each a member slot's facts staged
 * from the call's own arrays (slot-carriers.ts), which read no stored row. Any other statement there would read a unit's
 * rows before the borrow that holds the unit is taken, rows another call may change under READ COMMITTED before this
 * call's lock is held: an internal compiler error, never a program.
 */
const borrowsLead = (
	statements: ReadonlyArray<SettlingStatement>
): ReadonlyArray<SettlingStatement> => {
	const last = statements.findLastIndex((p) => p.kind !== "readBack" && p.step.kind === "borrow")
	const early = statements
		.slice(0, Math.max(last, 0))
		.findIndex(
			(p) =>
				p.kind === "readBack" ||
				!(p.step.kind === "borrow" || (p.step.kind === "carrier" && p.step.stratum === undefined))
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
			(n.object.kind === "ForeignKey" || n.object.kind === "PeriodForeignKey") &&
			n.object.deferrable &&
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
						.text
				)
			})
		: noImmediate
}

/**
 * The host-filled rows an input's id names (ir/products.ts filledRowsParam), as the lock plan reads their arrays
 * (KeyInput `rows`): a stratum's nested rows of a relation, in the sent layout of the one nesting that lays it out
 * (frontend/compile.ts stratumLayouts, nesting.ts sentLayout), or a counted family's fresh members, in its fresh
 * layout (decide.ts freshLayoutOf), each the columns the call sends them in; none for any other id.
 */
const filledInput = (frontend: WriteFrontend, parameter: ParamId): KeyInput | undefined => {
	const columnsOf = (layout: {
		readonly key: NonEmptyReadonlyArray<{ readonly key: ColumnKey; readonly type: ScalarType }>
		readonly columns: ReadonlyArray<{ readonly key: ColumnKey; readonly type: ScalarType }>
	}) => layoutColumns(layout).map((c) => ({ name: c.key, type: c.type }))
	for (const s of new Set(frontend.nested.map((n) => n.stratum))) {
		for (const [relation, at] of stratumLayouts(frontend.nested, s)) {
			if (filledRowsParam(s, relation, walkedRows) === parameter) {
				return {
					kind: "rows",
					stratum: s,
					relation,
					rows: walkedRows,
					heading: columnsOf(sentLayout(at.layout))
				}
			}
		}
	}
	for (const s of frontend.fresh.keys()) {
		for (const family of frontend.laws.families) {
			const rows: FilledRows = { kind: "fresh", family: familyKey(family.id) }
			if (!isSequence(family) && filledRowsParam(s, family.member.name, rows) === parameter) {
				return {
					kind: "rows",
					stratum: s,
					relation: family.member.name,
					rows,
					heading: columnsOf(freshLayoutOf(frontend, family, s))
				}
			}
		}
	}
	return undefined
}

/**
 * What the lock plan reads of a write's front end, its world and its installation's units to lower its keys
 * (KeyBindings).
 */
const keyBindings = (
	frontend: WriteFrontend,
	world: WriteWorld,
	installation: BorrowInstallation
): KeyBindings => {
	/** Each law column the write's laws add to a relation's table, by the relation's name and the column's identifier. */
	const lawColumns = new Map<string, Map<string, ColumnIdent>>()
	for (const { object: o } of frontend.laws.natives) {
		if (o.kind === "LawColumn") {
			lawColumns.getOrInsertComputed(o.relation.name, () => new Map()).set(o.column, o.column)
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
		input: (parameter) => {
			const slot = frontend.slotsById.get(parameter)
			if (slot !== undefined) {
				return { kind: "slot", relation: slot.slot.input.relation, heading: slot.slot.heading }
			}
			const filled = filledInput(frontend, parameter)
			if (filled !== undefined) {
				return filled
			}
			const decl = defined(
				frontend.params.find((p) => p.id === parameter),
				`the relation input ${parameter}`
			)
			return decl.kind === "relation"
				? { kind: "relation", heading: decl.heading }
				: defect(`a key bound to the ${decl.kind} parameter ${parameter} as an input`)
		},
		context: (context) => {
			const read = frontend.schema.world
			if (read.kind !== "role") {
				return defect(`the context ${context} a key reads, in a write compiled as reality's`)
			}
			const desc = read.role.contexts[context]
			const loc = SourceLoc(`context ${context} of role ${read.role.name}`, [])
			const heading = Object.entries(
				defined(desc, `the context ${context} of the write's role`).fields
			).map(([name, d]) => ({ name, type: frontend.schema.fieldType(d, loc) }))
			return isNonEmpty(heading) ? heading : defect(`the context ${context} of no field`)
		},
		/**
		 * Reality looks a relation up as its queries read it, or by its table where the lookup reads a law column, which
		 * the table alone holds. A role looks one up by its names where they read every row of it, a whole entry's whole
		 * view, a stored derived relation's it reads in full or an anonymous canonical relation's whole view
		 * (physical/ddl/names.ts roleReadNames), and the lookup reads no law column; else by its table where it holds
		 * every row of that, a relation it writes whole, whose table grant and TRUE policy hold every row
		 * (physical/ddl/roles.ts entryGrants); and nowhere else: a query entry's view and its column grants hold the rows
		 * its filter admits.
		 */
		lookup: (relation, columns) => {
			const law = new Map(
				[...columns].flatMap((c) => {
					const identifier = lawColumns.get(relation)?.get(c)
					return identifier === undefined ? [] : [[c, identifier] as const]
				})
			)
			const table = { kind: "table", law } as const
			const read = frontend.schema.world
			if (read.kind !== "role") {
				return law.size === 0 ? { kind: "member" } : table
			}
			const role = read.role
			const whole =
				(Object.hasOwn(role.relations, relation) && role.relations[relation]?.kind === "whole") ||
				role.wholeDerived.includes(relation) ||
				!Object.hasOwn(role.base.relations, relation)
			if (whole && law.size === 0) {
				return { kind: "member" }
			}
			return world.kind === "role" && world.grants.get(relation)?.get("SELECT")?.kind === "table"
				? table
				: { kind: "outside", role: role.name, at: role.loc }
		}
	}
}

/**
 * The optimized artifact's statements, and the family statements it places (`familyProgram`), each built once: a
 * sub-query several statements share is read by every later statement from the carrier its first fills, and by every
 * later part of a single statement from its CTE; a read-back's other statements read what its first one reads.
 */
const optimizedPlacement = (
	frontend: WriteFrontend,
	plan: WritePlan,
	lowering: Lowering,
	options: CompileWriteOptions
): { readonly builder: ArtifactBuilder; readonly families: ReadonlyArray<FamilyPlacement> } => {
	const { w, sharing, state } = lowering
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
	/** The statement `build` builds, placed after `dependsOn` with the step `step` gives of it. */
	const placed = <S extends WriteStatement | PutStatement>(
		build: () => S,
		dependsOn: ReadonlyArray<number>,
		step: (statement: S) => Extract<WriteStep, { readonly kind: "write" | "carrier" | "check" }>
	): number => {
		const statement = built(build)
		return placeSpec(
			b,
			step(statement),
			writeStatementSpec(statement, dependsOn),
			statement.ast,
			statement.sql.nameMap,
			wholeText(statement.sql),
			[]
		)
	}
	const tracker = new DependencyTracker()
	/** Each statement placed for an action so far, a membership check's under the addition it checks, with its position. */
	const recorded: Array<{ readonly action: PlanAction; readonly position: number }> = []
	const record = (action: PlanAction, position: number) => {
		recorded.push({ action, position })
	}
	/** The shared carriers a described member's statement reads, and the carriers of the bound inputs it reads. */
	const sharedReads = (node: RelNode): ReadonlyArray<Access> => [
		...sharing.carriersRead(node).map(carrierAccess),
		...boundReads(plan.bound, [node])
	]
	/** What a read-back's statement reads: the relations its query reads, the bound inputs' carriers and the carriers of
	 * the delta sides it reads carried (WritePlan `carried`). */
	const readBackReads = (read: ReadBack): ReadonlyArray<Access> => [
		...read.node.meta.reads.map(relationAccess),
		...boundReads(plan.bound, [read.node]),
		...read.deltas.flatMap((d) => {
			const carrier = plan.carried.get(deltaTarget(frontend.deltaEntries, d.relation))?.get(d.side)
			return carrier === undefined ? [] : [carrierAccess(carrier.name)]
		})
	]
	const describedReads = (inputs: ReadonlyArray<WriteInput>): ReadonlyArray<Access> =>
		inputs.flatMap((input) => (input.kind === "described" ? sharedReads(input.node) : []))
	/** The statements an action's next statement follows: its own so far and those of the actions it depends on. */
	const actionDeps = (action: PlanAction): ReadonlyArray<number> =>
		recorded.flatMap((r) =>
			r.action.stratum === action.stratum &&
			(r.action.index === action.index || action.dependsOn.includes(r.action.index))
				? [r.position]
				: []
		)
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
	/** What a planned write reads and writes after which actions, for the dependency tracker. */
	const writeAccess = (
		step: PlannedWrite
	): readonly [ReadonlyArray<Access>, ReadonlyArray<Access>, ReadonlyArray<number>] => {
		const inputs = [step.input, ...(step.op === "exactDelete" ? step.except : [])]
		return [
			[...inputReads(inputs), ...describedReads(inputs), relationAccess(step.relation.name)],
			[relationAccess(step.relation.name)],
			actionDeps(step.action)
		]
	}
	/** The family statements, each placed where its stratum's schedule runs it (plan step `family`). */
	const families = familyProgram(frontend, w, plan.sources)
	/** What a family statement reads and writes, the carriers its unit deletes read their sources from
	 * (write/delete/unit.ts FamilySource), what its riding read-backs read and the carriers it fills, for the dependency
	 * tracker. */
	const familyDeps = (
		placement: FamilyPlacement,
		readBacks: ReadonlyArray<ReadBack>,
		carries: ReadonlyArray<CarriedSide>
	): ReadonlyArray<number> => {
		const relations = placementRelations(placement).map(relationAccess)
		const { node } = placement
		const sources =
			node.kind === "unit"
				? inputReads(
						node.units.flatMap((u) => (u.source.kind === "carrier" ? [u.source.input] : []))
					)
				: []
		const read = readBacks.flatMap(readBackReads)
		return tracker.add(
			[...relations, ...sources, ...read],
			[...relations, ...carries.map(carriedAccess)]
		)
	}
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
							[{ carrier, source: { kind: "member", node: input.node } }],
							() => []
						),
					tracker.add(
						[...input.node.meta.reads.map(relationAccess), ...boundReads(plan.bound, [input.node])],
						[carrierAccess(carrier.name)]
					),
					() => ({
						kind: "carrier",
						carriers: [carrier.name],
						stratum: input.stratum,
						casts: castsNothing
					})
				)
				break
			}
			case "family":
				placeFamily(
					b,
					families,
					step.stratum,
					step.node,
					(placement) => familyDeps(placement, step.readBacks, step.carries),
					isNonEmpty(step.readBacks) || isNonEmpty(step.carries)
						? {
								kind: "riding",
								readBacks: step.readBacks,
								carries: step.carries,
								context: {
									frontend,
									made: plan.made,
									lower: (read, deltas, start) =>
										lowerRidingReadBack(read, deltas, start, readBackOptions),
									binding: w.binding
								}
							}
						: { kind: "none" }
				)
				break
			case "fill": {
				const { fills, held } = step
				const reads = [
					...fills.flatMap((f) =>
						fillReads(f).flatMap((node) => node.meta.reads.map(relationAccess))
					),
					...fills.flatMap((f) =>
						f.kind === "share" ? boundReads(plan.bound, fillReads(f)) : sharedReads(f.node)
					)
				]
				const deps = tracker.add(
					reads,
					fills.map((f) => carrierAccess(f.carrier.name))
				)
				/** The relations whose types the members' fills cast into, each once. */
				const relations = [
					...new Set(fills.flatMap((f) => (f.kind === "member" ? [f.relation] : [])))
				]
				const holds = new Set(held)
				/**
				 * Each held share evaluated once, a MATERIALIZED CTE of the statement, lowering its own copies rather than
				 * reading itself, which its own fill and every fill after it read in its carrier's place from now on (plan.ts
				 * heldShares): its columns in its copy's heading order.
				 */
				const leading = (): ReadonlyArray<Cte> =>
					held.map((share): Cte => {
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
						return { name, materialized: "MATERIALIZED", query: namedQuery(rows, columns) }
					})
				/**
				 * What fills each carrier: a member's node, or a share's copy, which a share no fill after it reads lowers
				 * itself rather than reading the carrier it fills, and a held share reads from its CTE.
				 */
				const sources = mapNonEmpty(fills, (f): CarrierFilling => {
					if (f.kind === "member") {
						return { carrier: f.carrier, source: { kind: "member", node: f.node } }
					}
					return {
						carrier: f.carrier,
						source: holds.has(f.share)
							? { kind: "member", node: f.share.node }
							: { kind: "share", node: f.share.node, dispatch: sharing.filling(f.share) }
					}
				})
				placed(
					() => buildFillCarriers(w, sources, leading),
					deps,
					() => ({
						kind: "carrier",
						carriers: mapNonEmpty(fills, (f) => f.carrier.name),
						stratum: step.stratum,
						casts: isNonEmpty(relations)
							? { kind: "member", relations, stratum: step.stratum }
							: castsNothing
					})
				)
				for (const f of fills) {
					if (f.kind === "share") {
						sharing.carry(f.share, {
							kind: "carrier",
							carrier: f.carrier.name,
							table: f.carrier.declaration.columns,
							columns: carrierColumns(f.carrier)
						})
					}
				}
				break
			}
			case "write": {
				const position = placed(
					() => buildWriteOp(w, step),
					tracker.addAfter(...writeAccess(step)),
					(filled) => writeStep(step, filled)
				)
				record(step.action, position)
				break
			}
			case "single": {
				/** The shared sub-queries and the writes, each a statement of its own whose names start past the parts
				 * before it, and where the names after them start. */
				const buildParts = (): BuiltParts => {
					let start = ownStatement
					const shares: Array<SharedPart> = []
					sharing.clearEvaluations()
					/** A part of its own, of `width` columns, its query `lower`'s in a statement whose names start past the
					 * parts before it: the CTE every part after it reads it from. */
					const part = (width: number, lower: () => Select) => {
						const supply = new NameSupply(start)
						const placeholders = new WriteParams()
						w.cx.beginWriteStatement(supply, placeholders)
						const query = lower()
						const params = [...placeholders.slots]
						const names = freshNames(namesPast(supply.map(), ownStatement), width)
						start = names.next
						shares.push({
							name: names.relation,
							columns: names.columns,
							query,
							params,
							nameMap: [...supply.map(), ...names.nameMap]
						})
						return { kind: "enclosing", name: names.relation, columns: names.columns } as const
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
								const source = part(heading.length, () => {
									const filling = { ...w, start, cx: w.cx.withDispatch(sharing.filling(share)) }
									return memberRows(filling, heading, share.node)
								})
								sharing.carry(share, source)
								break
							}
						}
					}
					const writes = mapNonEmpty(step.writes, (planned) => {
						const statement = buildWriteOp(
							{ ...w, start, text: unprintedText, share: lowering.parts },
							planned
						)
						start = namesPast(statement.sql.nameMap, ownStatement)
						return { step: writeStep(planned, statement), statement }
					})
					sharing.clearEvaluations()
					return { shares, writes, start }
				}
				const position = b.statements.length
				const { single, writes, riders } =
					isNonEmpty(step.readBacks) || isNonEmpty(step.carries)
						? ridingSingle(step.readBacks, step.carries, built(buildParts), {
								frontend,
								made: plan.made,
								lower: (read, deltas, start) =>
									lowerRidingReadBack(read, deltas, start, readBackOptions),
								binding: w.binding
							})
						: (() => {
								const parts = built(buildParts)
								return {
									single: singleOf(parts, noRiding),
									writes: parts.writes,
									riders: []
								}
							})()
				/** What the parts read, past the shared sub-queries the statement now carries, and what its riding
				 * read-backs read. */
				const accesses = mapNonEmpty(step.writes, (planned) => writeAccess(planned))
				const deps = tracker.addAfter(
					[...accesses.flatMap((x) => x[0]), ...step.readBacks.flatMap(readBackReads)],
					[...accesses.flatMap((x) => x[1]), ...step.carries.map(carriedAccess)],
					step.writes.flatMap((x) => actionDeps(x.action))
				)
				/** Placed unbound, sent by its units, and bound once as the flight settles (artifact.ts UnboundStatement). */
				const unbound: SettlingStatement = {
					kind: "unbound",
					step: Object.freeze({
						kind: "single",
						stratum: step.stratum,
						parts: mapNonEmpty(writes, (x) => ({
							step: x.step,
							width: resultHeading(x.step.result).length
						}))
					}),
					spec: singleStatementSpec(single, deps),
					ast: single.ast,
					names: single.names,
					text: Object.freeze({ kind: "parted", units: single.units }),
					riders
				}
				b.statements.push(unbound)
				for (const x of step.writes) {
					record(x.action, position)
				}
				sharing.uncarry(step.shares)
				break
			}
			case "check": {
				const deps = tracker.addAfter(
					[...inputReads([step.input]), ...describedReads([step.input]), ...checkReads(step.check)],
					[],
					step.check.kind !== "outside" && step.check.addition.kind === "action"
						? actionDeps(step.check.addition.action)
						: []
				)
				const position = placed(
					() => buildEntryCheck(w, step.input, entryCheckOf(step.check, frontend, options.world)),
					deps,
					(statement) => ({
						kind: "check",
						stratum: step.stratum,
						entry: statement.result.entry,
						needs: statement.needs
					})
				)
				if (step.check.kind !== "outside" && step.check.addition.kind === "action") {
					record(step.check.addition.action, position)
				}
				break
			}
			case "admit": {
				/** A stratum's admission: of each action it admits, the facts of its input inside its checks, where every
				 * action's facts are inside every check of that action, filling the carrier its writes read (plan.ts
				 * PlanStep `admit`), after the statements of its actions so far, their prechecks among them, and of the
				 * actions they depend on. */
				const { admits } = step
				const inputs = admits.map((a) => a.input)
				const deps = tracker.addAfter(
					[
						...inputReads(inputs),
						...describedReads(inputs),
						...admits.flatMap((a) => a.checks.flatMap(checkReads))
					],
					admits.map((a) => carrierAccess(a.carrier.name)),
					admits.flatMap((a) => actionDeps(a.action))
				)
				const position = placed(
					() =>
						buildEntryAdmission(
							w,
							mapNonEmpty(admits, (a) => ({
								relation: a.relation,
								input: a.input,
								checks: a.checks.map((check) => actionEntryCheckOf(check, frontend, options.world)),
								carrier: a.carrier
							}))
						),
					deps,
					() => ({
						kind: "carrier",
						carriers: mapNonEmpty(admits, (a) => a.carrier.name),
						stratum: step.stratum,
						casts: castsNothing
					})
				)
				for (const a of admits) {
					record(a.action, position)
				}
				break
			}
			case "readBack": {
				const deltas: DeltasOf = (relation, side) =>
					deltaSourceIn(relation, frontend.deltaEntries, (target) =>
						deltaAfter(plan.made, plan.carried, target, side)
					)
				const admission = readBackAdmission(b)
				const program = lowerReadBack(step.read, deltas, startNames, admission, readBackOptions)
				placeReadBack(b, step.read, program, admission, tracker.add(readBackReads(step.read), []))
				break
			}
		}
	}
	return { builder: b, families }
}

/** A single statement's parts as its build makes them: its shared sub-queries, its writes, each with its step, and where
 * the names after them start (singleStatement `start`). */
interface BuiltParts {
	readonly shares: ReadonlyArray<SharedPart>
	readonly writes: NonEmptyReadonlyArray<{
		readonly step: Extract<WriteStep, { readonly kind: "write" }>
		readonly statement:
			| ModifyingStatement<InsertResult, UnprintedSql>
			| ModifyingStatement<DeleteResult, UnprintedSql>
			| PutStatement<UnprintedSql>
	}>
	readonly start: NameSupplyStart
}

/** The single statement of `built`'s parts, `riding` riding it, unbound (single.ts SingleStatement). */
const singleOf = (built: BuiltParts, riding: Riding): SingleStatement =>
	singleStatement(
		built.shares,
		mapNonEmpty(built.writes, (x) => ({
			statement: x.statement,
			width: resultHeading(x.step.result).length
		})),
		riding,
		built.start
	)

/** Where the names of the single statement of `built`'s parts end: past its parts' names and each write part's own CTE
 * (single.ts singleStatement). */
const builtEnd = (built: BuiltParts): NameSupplyStart =>
	built.writes.reduce(
		(at, x) => freshNames(at, resultHeading(x.step.result).length).next,
		built.start
	)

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
): { readonly part: ReadBackPart; readonly shape: TaggedPart } => {
	const nameMap = (): NameMap => [...statement.sql.nameMap, ...supply.map()]
	if (!isPlainQuery(statement.ast)) {
		return {
			part: { query: statement.ast, params: statement.params, nameMap: nameMap(), width },
			shape: { kind: "rows", width }
		}
	}
	const { query, columns, shape } = partQuery(statement.ast, supply)
	return {
		part: { query, params: statement.params, nameMap: nameMap(), width: columns.length },
		shape
	}
}

/**
 * The read-backs `readBacks` lowered over `deltas` to ride one statement, in order from `start`: each named past every
 * name before it, its part's names past its statement's (`ridingPartOf`), its rows behind its tag, `firstTag` and
 * on, one for each read-back; and the names' end past the last.
 */
const ridersOver = (
	readBacks: ReadonlyArray<ReadBack>,
	deltas: DeltasOf,
	context: RidingContext,
	start: NameSupplyStart,
	firstTag: number
): {
	readonly placed: ReadonlyArray<{
		readonly rider: RidingReadBack
		readonly part: ReadBackPart
		readonly tag: number
	}>
	readonly cursor: NameSupplyStart
} => {
	let cursor = start
	const placed = readBacks.map((read, at) => {
		const program = context.lower(read, deltas, cursor)
		const statement = program.statement
		cursor = namesPast(statement.sql.nameMap, cursor)
		const width = sentHeading(program.parts, program.roots).length
		const own = ridingPartOf(statement, width, new NameSupply(cursor))
		cursor = namesPast(own.part.nameMap, cursor)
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
			part: own.shape
		})
		return { rider, part: own.part, tag }
	})
	return { placed, cursor }
}

/** What riding a single statement reads beside its parts: the write's front end, the sides of the deltas some statement
 * makes, and how a read-back lowers over the deltas and naming start it is given, composed into the statement it rides,
 * never printed apart (write/readback/lower.ts lowerRidingReadBack). */
interface RidingContext {
	readonly frontend: WriteFrontend
	readonly made: WritePlan["made"]
	readonly lower: (
		read: ReadBack,
		deltas: DeltasOf,
		start: NameSupplyStart
	) => ReadBackProgram<UnprintedSql>
	/** What the statement is bound under (sql/emit.ts Emitting), its write's. */
	readonly binding: Emitting
}

/**
 * The single statement of `built`'s parts with the read-backs `readBacks` riding it and the sides `carries` carried out
 * of it (write/schedule/plan.ts placeReadBacks), its writes as the build made them, and each riding read-back with where
 * its rows stand among the statement's.
 *
 * Every delta a riding read-back names of a relation the statement writes, and every side it carries, is one CTE of the
 * statement over that write's RETURNING (write/readback/deltas.ts deltaCte), named once past every name the parts
 * define; a delta of a relation no statement writes is the empty relation. Each carried side's carrier is filled from
 * its CTE by a part of no row after the read-backs' (write/readback/deltas.ts carriedStash), named past them too; a side
 * the write returns no rows of fills it with no row. Each read-back is lowered over those deltas, its statement named
 * past them and past every earlier read-back's (lower/conservative/types.ts ReadBackLowering start), and its statement
 * is one part of the statement after the writes' parts, in order, the names its part adds past all of those
 * (`ridingPartOf`).
 */
const ridingSingle = (
	readBacks: ReadonlyArray<ReadBack>,
	carries: ReadonlyArray<CarriedSide>,
	built: BuiltParts,
	context: RidingContext
): {
	readonly single: SingleStatement
	readonly writes: BuiltParts["writes"]
	readonly riders: ReadonlyArray<RidingReadBack>
} => {
	const { frontend } = context
	const start = builtEnd(built)
	const named = new Map(
		frontend.deltas.flatMap((d) => (d.kind === "relation" ? [[d.relation.name, d] as const] : []))
	)
	const targetOf = (relation: string): string => deltaTarget(frontend.deltaEntries, relation)
	const supply = new NameSupply(start)
	/** Each delta a riding read-back names of a relation the statement writes, by relation and side, in the order of
	 * the statement's writes. */
	const names = new Map<string, Map<DeltaSide, DeltaCteName>>()
	for (const x of built.writes) {
		const relation = x.step.relation
		const delta = named.get(relation)
		const sides = new Set([
			...readBacks.flatMap((read) =>
				read.deltas.flatMap((d) => (targetOf(d.relation) === relation ? [d.side] : []))
			),
			...carries.flatMap((c) => (c.relation === relation ? [c.side] : []))
		])
		if (delta === undefined || sides.size === 0) {
			continue
		}
		const own = new Map<DeltaSide, DeltaCteName>()
		for (const side of deltaSides.filter((s) => sides.has(s))) {
			own.set(side, deltaCteName(delta.relation, side, supply))
		}
		names.set(relation, own)
	}
	const deltaNames: NameMap = supply.map()
	const statementOf = (relation: string) =>
		defined(
			built.writes.find((x) => x.step.relation === relation),
			`the write of ${relation} in the statement a read-back rides`
		).statement
	const held = (target: string, side: DeltaSide): DeltaHeld | undefined => {
		const cte = names.get(target)?.get(side)
		return cte === undefined
			? emptyDelta(context.made, target, side)
			: deltaIn(statementOf(target), cte)
	}
	const deltas: DeltasOf = (relation, side) =>
		deltaSourceIn(relation, frontend.deltaEntries, (target) => held(target, side))
	const lowered = ridersOver(
		readBacks,
		deltas,
		context,
		namesPast(deltaNames, start),
		built.writes.length
	)
	const placed = lowered.placed
	let cursor = lowered.cursor
	/** Each carried side's fill's names, past every read-back's. */
	const stashNames = carries.map((c) => {
		const stashSupply = new NameSupply(cursor)
		const stashed = carriedNames(c.carrier, stashSupply)
		const nameMap = stashSupply.map()
		cursor = namesPast(nameMap, cursor)
		return { names: stashed, nameMap }
	})
	const riding = (): Riding => {
		const read = [...names].flatMap(([relation, sides]) => {
			const at = built.writes.findIndex((x) => x.step.relation === relation)
			const statement = statementOf(relation)
			return [...sides.values()].flatMap((cte) => {
				const one = deltaCte(statement, cte)
				return one === undefined ? [] : [{ cte: one, at }]
			})
		})
		const returned = new Set(read.map((d) => d.cte.name))
		/** Each carried side's fill, a part of no row after the read-backs'. */
		const stashes = carries.map((c, i): ReadBackPart => {
			const cte = defined(
				names.get(c.relation)?.get(c.side),
				`the delta CTE of a side carried out of the statement`
			)
			const { names: stashed, nameMap } = defined(stashNames[i], "a carried side's fill names")
			return {
				query: carriedStash(returned.has(cte.cte) ? cte : undefined, c.carrier, stashed),
				params: [],
				nameMap,
				width: 0
			}
		})
		return {
			deltas: read.map((d) => d.cte),
			read: [...new Set(read.map((d) => d.at))],
			nameMap: deltaNames,
			parts: [...placed.map((p) => p.part), ...stashes]
		}
	}
	return {
		single: singleOf(built, riding()),
		writes: built.writes,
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
			return buildInsert(w, {
				relation,
				input,
				of: "insert",
				proposes: proposalOf(relation),
				stamps: step.stamps
			})
		case "exactDelete":
			return buildExactDelete(w, { relation, input, except: step.except })
		case "anchoredDelete":
			return buildAnchoredDelete(w, { relation, anchor: step.anchor })
		case "displace":
			return buildDisplacingDelete(w, { relation, input, differing: step.differing })
		case "putInsert":
			return buildInsert(w, { relation, input, of: "put", proposes: step.proposes, stamps: [] })
		case "upsert":
			return buildUpsert(w, {
				relation,
				input: step.input,
				inPlace: step.inPlace,
				arbiter: step.arbiter
			})
		case "updateFrom":
			return buildUpdateFrom(w, { relation, input, inPlace: step.inPlace })
	}
}

/** The duplicate-elimination placement the optimized artifact lowers its described members under, the same at every
 * compile of a prepared write (PreparedWrite.compile). No root of the write DAG observes repeats, because each consumer of a
 * member decides its own set boundary: a write statement reads it through SELECT DISTINCT unless distinctByEvidence
 * proves it distinct, a deletion ignores repeats, and a read-back is lowered on its own.
 * So the placement places a DISTINCT only where a node inside a member observes repeats, a fold, a
 * bound or a set form, and elides every other boundary the conservative realization emits, each elision under its
 * certificate. The conservative artifact keeps every boundary, and the write oracle compares the two. Its proofs
 * resolve keys through the schema's catalog: its constraints and its views' unique indexes,
 * named as the installation installs them. */
const placementOf = (dag: RelDag, schema: CatalogSchema): DedupPlan =>
	unwrap(
		placeDeduplication(dag, {
			context: "transaction",
			/**
			 * A write program records no constraint premise: its statements run in the transaction they prove for. Its
			 * placement carries no physical properties computed before it.
			 */
			carried: propsUnder({
				context: "transaction",
				catalog: evidenceCatalog(schema),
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

/** The check a planned check of a query entry builds: its membership against the base, under the role's names, which
 * the write is compiled as (`world`), or the refusal of a whole addition. A membership check exists only in a role's
 * compilation, whose frontend wrote a query entry: the frontend reads no installed name, so the names are the
 * compile's, never its frontend's. */
const entryCheckOf = (
	check: PlannedCheck,
	frontend: WriteFrontend,
	world: WriteWorld
): EntryCheck => (check.kind === "outside" ? check : actionEntryCheckOf(check, frontend, world))

/** The check a planned check of an action's facts builds (`entryCheckOf`). */
const actionEntryCheckOf = (
	check: ActionCheck,
	frontend: WriteFrontend,
	world: WriteWorld
): ActionEntryCheck => {
	if (check.kind === "claimed") {
		return {
			kind: "claimed",
			membership: check.membership,
			entry: check.entry,
			relation: check.relation,
			base: frontend.schema.definitions(),
			catalog: evidenceCatalog(frontend)
		}
	}
	if (world.kind !== "role") {
		defect(
			`the check of the query entry ${check.entry.entry} in a write compiled as reality's, not its role's`
		)
	}
	const { relation } = check
	return {
		kind: "membership",
		entry: check.entry,
		relation,
		probes: check.probes,
		base: frontend.schema.definitions(),
		catalog: evidenceCatalog(frontend),
		world: world.names
	}
}

/** The relations a check of a query entry reads beside its input: the entry's target and every relation its filter
 * reads. */
const checkReads = (check: PlannedCheck): ReadonlyArray<Access> => {
	switch (check.kind) {
		case "outside":
			return []
		case "claimed":
			return [check.membership.target.name, ...queryUses(check.membership.filter).relations].map(
				relationAccess
			)
		case "membership": {
			const filter = check.entry.filter
			const read = filter.kind === "none" ? [] : [...queryUses(filter.query).relations]
			return [check.entry.target.name, ...read].map(relationAccess)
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
	 * compile alone. The optimized
	 * artifact lowers the restated write DAG (`WriteFrontend.restated`), its actions and read-backs each the restated node
	 * standing in its place, and each put its choice; the conservative realization lowers the checked one. Its placement
	 * of the deduplication over the restated DAG (writeFacts) holds the physical analysis its facts read, so it is this
	 * compile's alone and held by nothing past it.
	 */
	compile(locks: LockPlan): Result.Result<CompiledWrite, CompileError> {
		return catchRefusal(() => {
			const restated: WriteFrontend = Object.freeze({ ...this.frontend, ...this.frontend.restated })
			return compileAt(this, restated, placementOf(restated.ir.dag, this.frontend), locks)
		})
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

/** A write prepared over its front end `frontend`, compiled already: its put targets chosen (steps 1 and 2). */
const preparedOver = (
	schema: CheckedSchema,
	frontend: WriteFrontend,
	options: PrepareWriteOptions
): PreparedWrite => new PreparedWrite(schema, options, frontend, choosePutTargets(frontend))

/**
 * A prepared write compiled under `locks`: steps 3 to 5 of compileWrite, over the front end and put targets it holds,
 * its restated front end `restated` and the placement of its deduplication `placement` (placementOf).
 */
const compileAt = (
	write: PreparedWrite,
	restated: WriteFrontend,
	placement: DedupPlan,
	locks: LockPlan
): CompiledWrite => {
	const { schema, frontend, chosen } = write
	const options: CompileWriteOptions = { ...write.options, locks }
	const placed = writeFacts(placement)
	/**
	 * What every statement the write's transaction may send is bound under (sql/emit.ts Emitting): one advice scope for
	 * all of them, its statements', its read-backs' and its stand-ups', and the catalog of the installation it writes;
	 * a role's served under its grants, every statement admitted by its role first (insert-only.ts), then held to them
	 * (sql/grants.ts).
	 */
	const binding: Emitting =
		options.world.kind === "role"
			? {
					kind: "served",
					scope: new AdviceScope(),
					catalog: options.catalog,
					grants: options.world.grants,
					admits: insertOnly(schema, options.world, options.names, options.laws)
				}
			: { kind: "advised", scope: new AdviceScope(), catalog: options.catalog }
	/** The statements every lowering below builds, shared where their requests are equal. */
	const share = new StatementShare<EmittedSql>()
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
	 * (BoundCarrierOf): the plan's, which the plan's carriers' typing reads this lowering to make, so it is held here once
	 * the plan is made, before any statement is lowered.
	 */
	const bound = new Map<ParamId, BoundCarrier>()
	const sharing = new StatementSharing(
		new ShareIndex(restated.ir.dag, unnarrowed, templates, placed.facts),
		optimizedDispatch(placed.facts, state).dispatch,
		(node, cx, env, restriction) =>
			node.kind === "Union"
				? keyedUnion(placed.facts, node, cx, env, restriction)
				: keyedGroup(placed.facts, node, cx, env, restriction),
		placed.facts.fixed
	)
	const lowering: Lowering = {
		state,
		sharing,
		bound: (param) => bound.get(param),
		parts: new StatementShare<UnprintedSql>(),
		w: writeContext(restated.ir.dag, {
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
	const plan = planWrite(restated, chosenIn(chosen, frontend.restate), {
		distinct: (node, relation) => distinctByEvidence(placed.facts, node, relation),
		shares: (members, span) => {
			const fixed = placed.facts.fixed
			const shares = unwrap(
				span.kind === "single"
					? planStatementShares(
							sharing.index,
							members,
							(node) => heldEvaluationKey(lowering.w.cx, node),
							{ kind: "byKeys", fixed }
						)
					: planStatementShares(sharing.index, members, noneHeld, {
							kind: "spanning",
							fixed,
							changed: span.changed,
							outside: span.outside
						})
			)
			for (const planned of shares) {
				certifyRestriction(placed.facts, planned)
			}
			return shares
		},
		carriers: { typing: sessionTyping(options.names) }
	})
	for (const [param, carrier] of plan.bound) {
		bound.set(param, carrierRows(carrier))
	}
	const {
		artifact: optimized,
		families,
		locks: proof
	} = optimizedArtifact(restated, plan, lowering, options)
	const ownOrder = lockOrder(
		[{ at: { login: "", role: "", member: "" }, borrows: proof.borrows }],
		[]
	)
	if (!ownOrder.ok) {
		return defect(
			"a write's own borrows order its locks with no cycle: the borrow rules refused one"
		)
	}
	const program: CompiledWrite = {
		locks: proof,
		ranks: unwrap(lockRanks(proof.borrows, ownOrder.value)),
		immediate: immediateOf(frontend, options.names),
		kind: "write",
		context: "transaction",
		optimized: optimized.specs,
		certificates: placed.certificates,
		frontend,
		choices: chosen.choices,
		plan,
		artifact: optimized,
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
		return unwrap(prepare(schema, desc, prepareOptions).compile(locks))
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
