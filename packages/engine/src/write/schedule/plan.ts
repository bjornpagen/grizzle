import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { FilteredEntry } from "#compiler/analysis/schema.ts"
import { nominal } from "#compiler/core/brand.ts"
import { Refusal } from "#compiler/core/canonical.ts"
import {
	CompileError,
	type NamedSide,
	type ReadBackCrossing,
	type SideMaker
} from "#compiler/core/errors.ts"
import type { EntryName, ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import { childLoc, SourceLoc } from "#compiler/core/loc.ts"
import { copiedInto } from "#compiler/ir/copies.ts"
import { headStamped, type Stamped } from "#compiler/ir/instant.ts"
import type { LawField, RelationInfo } from "#compiler/ir/law.ts"
import { boundParamsRead, type DeltaSide, inputsOf, type RelNode } from "#compiler/ir/rel.ts"
import { type ActionAt, actionsAt, type StratumAt, strataAt } from "#compiler/ir/stratum.ts"
import type { BoundInput, ReadBack } from "#compiler/ir/write.ts"
import { rowsBound } from "#compiler/lower/optimize/cte-policy/index.ts"
import { keySetReads } from "#compiler/lower/shapes/share/keys.ts"
import type { CarriedShare, ChangedBefore } from "#compiler/lower/shapes/share/statements.ts"
import { queryUses } from "#compiler/schema/walk.ts"
import {
	type CarriedRows,
	type CarrierBound,
	type CarrierDeclaring,
	CarrierSupply,
	nodeRows,
	type WriteCarrier
} from "#compiler/write/carriers/carriers.ts"
import { type DeleteAnchor, deleteAnchor } from "#compiler/write/delete/anchor.ts"
import type { RowLayout } from "#compiler/write/family/statements.ts"
import {
	type ClaimsCheck,
	type MemberCheck,
	type Via,
	viaRows,
	type WriteFrontend,
	type WrittenRelation
} from "#compiler/write/frontend/compile.ts"
import { refuseStampedStatements } from "#compiler/write/frontend/instants.ts"
import {
	type FamilyAt,
	type FamilyNode,
	familyNodeRelations
} from "#compiler/write/frontend/schedule.ts"
import {
	type FamilySource,
	familyInput,
	heldColumns,
	type InputProof,
	inputFamily,
	inputGuarantees,
	keyUniqueByEvidence,
	outsideInput,
	type RereadInput,
	unproved,
	type WriteInput
} from "#compiler/write/insert/input.ts"
import {
	factHeading,
	keyFirst,
	type PutPayload,
	readHeading
} from "#compiler/write/insert/statement.ts"
import type { OutsideProbe } from "#compiler/write/insert/unique.ts"

import {
	type ChosenAction,
	type ChosenTargets,
	chosenIn,
	type InPlace,
	type KeyArbiter
} from "#compiler/write/put/choose.ts"
import type { MissingKeys } from "#compiler/write/put/statement.ts"
import { deltaTarget } from "#compiler/write/readback/deltas.ts"
import type { Restricting, Whole } from "#compiler/write/stored.ts"

/** An action a planned statement realizes: its stratum and its position among the stratum's actions
 * (ir.strata[stratum].actions). The planner makes one per action, and every statement of the action carries it. */
export interface PlanAction {
	readonly stratum: StratumAt
	readonly index: ActionAt
}

/** The write a check checks, which follows it: an action's, or facts only a family statement writes
 * (write/frontend/compile.ts MemberCheck), which no action does. */
export type CheckedAddition =
	| { readonly kind: "action"; readonly action: PlanAction }
	| { readonly kind: "family" }

/** What a check refuses: an addition's facts outside a filtered query entry or at a key a fact outside it holds; a
 * write's facts outside the units the role's claims bind, by the relation's claims membership
 * (write/frontend/compile.ts ClaimsCheck `claimed`); or any fact of an addition the Db's claims leave outside the
 * world. */
export type PlannedCheck =
	| {
			readonly kind: "membership"
			readonly entry: FilteredEntry
			readonly addition: CheckedAddition
			readonly relation: WrittenRelation
			/** The unique objects it probes for a fact outside the entry: every probe of its relation. */
			readonly probes: ReadonlyArray<OutsideProbe>
	  }
	| (Claimed & { readonly addition: CheckedAddition; readonly relation: WrittenRelation })
	| { readonly kind: "outside"; readonly entry: EntryName }

/** A write's claims precheck: the claims membership it judges each fact by, and the name it refuses one under. */
type Claimed = Extract<ClaimsCheck, { readonly kind: "claimed" }>

/** A check of an action's facts: every planned check but an outside one, which checks no action. */
export type ActionCheck = Exclude<PlannedCheck, { readonly kind: "outside" }>

/** A write action's statement by what it does, with what its builder reads beyond the action's own input: an insertion
 * or a put's insert half, an exact deletion with the stratum's additions it excepts (D EXCEPT A), a deletion whose
 * member is anchored on an occurrence of its relation with the anchor, a put's displacing deletion over the relation's
 * payload and its insert half with what it finds stored at a requested key (insert/statement.ts PutPayload), and the
 * in-place puts with what their choice proved. */
type WriteOpStep =
	| { readonly op: "insert"; readonly stamps: ReadonlyArray<Stamped> }
	| { readonly op: "exactDelete"; readonly except: ReadonlyArray<WriteInput> }
	| { readonly op: "anchoredDelete"; readonly anchor: DeleteAnchor }
	| { readonly op: "displace"; readonly differing: NonEmptyReadonlyArray<LawField> }
	| { readonly op: "putInsert"; readonly half: PutPayload }
	| {
			readonly op: "upsert"
			readonly inPlace: InPlace
			readonly arbiter: KeyArbiter
			readonly whole: Whole
	  }
	| { readonly op: "updateFrom"; readonly inPlace: InPlace; readonly missing: MissingKeys }
	| {
			readonly op: "replace"
			readonly inPlace: InPlace
			readonly moved: NonEmptyReadonlyArray<LawField>
			readonly layout: RowLayout
	  }

/** A write action's statement in a stratum. */
export type PlannedWrite = {
	readonly kind: "write"
	readonly action: PlanAction
	readonly relation: WrittenRelation
	readonly input: WriteInput
	/** What the action's stored rows are held to: the entry it writes through and its claims (write/stored.ts). */
	readonly restricting: Restricting
} & WriteOpStep

/** One step of a write plan:
 * - `bound`, a relation parameter the ChangeSet binds to a query that more than one reader reads, or one in another
 *   state (ir/write.ts BoundInput): its carrier, filled from its query first among its stratum's steps, or after the
 *   last stratum's where none at or after its own writes (see `planWrite`), every reader's InputSet of it reading that
 *   carrier;
 * - `fill`, one statement filling carriers of the stratum from the state it is in, `fills` (CarrierFill), none of which
 *   reads a carrier the statement fills: each share a later fill of it reads a copy of is held (`heldShare`), evaluated
 *   once as a MATERIALIZED CTE of the statement, which its own fill and every later one read in its carrier's place
 *   (`sequentialSteps`);
 * - a write action's statement;
 * - `single`, a stratum's write actions as one statement over one snapshot (see `planWrite`): each sub-query several of
 *   them read, a CTE of the statement, and each action's write, in action order, its member read inline or as a
 *   relation parameter, then the read-backs that ride it and the delta sides it carries out of itself, a lone write
 *   with read-backs riding it or sides carried out of it among them;
 * - `readBack`, a read-back after the last stratum, each delta side a statement makes that it reads carried there
 *   (CarriedSide);
 * - `check`, a query entry's check of an addition's facts, `input`;
 * - `admit`, an admission of a stratum where a put writes in several statements (`putOps`), after the prechecks of
 *   every action it admits, `admits` (Admission): of each, the facts of its input inside every check of its own, where
 *   every action's facts are inside every check of that action, filled into its carrier, which each later statement of
 *   the action reads in its input's place (`sequentialSteps`);
 * - `family`, a family statement of the stratum (frontend/schedule.ts FamilyNode), where its schedule runs it among
 *   the stratum's writes. */
export type PlanStep =
	| { readonly kind: "bound"; readonly input: BoundInput; readonly carrier: WriteCarrier }
	| {
			readonly kind: "fill"
			readonly stratum: StratumAt
			readonly fills: NonEmptyReadonlyArray<CarrierFill>
	  }
	| PlannedWrite
	| {
			readonly kind: "single"
			readonly stratum: StratumAt
			readonly shares: ReadonlyArray<CarriedShare>
			readonly writes: NonEmptyReadonlyArray<PlannedWrite>
			/** What rides the statement, over its writes' RETURNING (`placeReadBacks`). */
			readonly riding: PlannedRiding
	  }
	| { readonly kind: "readBack"; readonly read: ReadBack }
	| {
			readonly kind: "check"
			readonly stratum: StratumAt
			readonly input: WriteInput
			readonly check: PlannedCheck
	  }
	| {
			/** An update's held check (write/frontend/compile.ts HeldCheck), at the start of its stratum. */
			readonly kind: "held"
			readonly stratum: StratumAt
			readonly input: WriteInput
			readonly relation: WrittenRelation
			readonly restricting: Restricting
	  }
	| {
			readonly kind: "admit"
			readonly stratum: StratumAt
			readonly admits: NonEmptyReadonlyArray<Admission>
	  }
	| {
			readonly kind: "family"
			readonly stratum: StratumAt
			readonly node: FamilyNode
			/** What rides the statement, over its inserts' RETURNING: a stamped nesting's root's read-backs, which its family
			 * statement inserts, and the added side of that root a read-back after the last stratum reads
			 * (`placeReadBacks`); nothing for any other. */
			readonly riding: PlannedRiding
	  }

/**
 * What rides a single statement or a family statement (PlanStep `single`, `family`): `none`, nothing, or `riding`, the
 * read-backs evaluated in it over its writes' RETURNING, and the delta sides it makes whole that a read-back after the
 * last stratum reads, each filled into its carrier inside the statement from its writes' RETURNING, one of them at
 * least (`placeReadBacks`).
 */
export type PlannedRiding =
	| { readonly kind: "none" }
	| {
			readonly kind: "riding"
			readonly readBacks: ReadonlyArray<ReadBack>
			readonly carries: ReadonlyArray<CarriedSide>
	  }

/** Nothing riding a statement. */
const unridden: PlannedRiding = Object.freeze({ kind: "none" })

/** An action a stratum's admission admits (PlanStep `admit`, entry/precheck.ts buildEntryAdmission): the relation it
 * writes, `input`, which its prechecks read, the checks they make, none for a write held to nothing, and the carrier of
 * the input's every column (insert/input.ts heldColumns) its admitted facts fill, which each of its writes reads in the
 * input's place. */
export interface Admission {
	readonly action: PlanAction
	readonly relation: WrittenRelation
	readonly input: RereadInput
	readonly checks: ReadonlyArray<ActionCheck>
	readonly carrier: WriteCarrier
}

/** A member's carrier, filled from its node: the facts its action writes into `relation`, cast into its columns'
 * types. */
export interface MemberFill {
	readonly kind: "member"
	readonly carrier: WriteCarrier
	readonly node: RelNode
	/** The relation its action writes, by declared name, whose columns type the carrier. */
	readonly relation: StoredRelationName
}

/** A carrier a fill statement fills: a member's (MemberFill), or the carrier of a sub-query several statements of the
 * stratum read, `share`, filled from the share's copy, or `heldShare`, one a later fill of the statement reads a copy of,
 * from the statement's CTE of it, which that fill reads in the carrier's place (PlanStep `fill`, `heldShares`). */
export type CarrierFill =
	| MemberFill
	| { readonly kind: "share"; readonly carrier: WriteCarrier; readonly share: CarriedShare }
	| { readonly kind: "heldShare"; readonly carrier: WriteCarrier; readonly share: CarriedShare }

/**
 * One side of a relation's delta carried out of the one statement that makes it whole, for the read-backs after the
 * last stratum that read it: `side` of `relation`'s delta, the relation a stored one (a query entry's delta named by its
 * target), and the carrier of the relation's heading that holds it. That statement fills it inside itself from the rows
 * its RETURNING returns of that side (write/readback/deltas.ts carriedStash), and no other statement writes it, so after
 * that statement it holds exactly the side's rows: the facts the write made present, absent or met there, which no later statement nets or makes
 * again (`placeReadBacks`).
 */
export interface CarriedSide {
	readonly relation: string
	readonly side: DeltaSide
	readonly carrier: WriteCarrier
}

declare const restatedBrand: unique symbol

/**
 * A write's front end as its optimized artifact plans and lowers it (WriteFrontend `restated`): its queries over the
 * restated write DAG, every other part its own, with no restatement left to read or make (`restatedWrite`), so a front
 * end of the checked DAG never stands where the restated one is planned, nor stands for the checked one past its
 * compile, nor is one restated twice.
 */
export type RestatedFrontend = Omit<WriteFrontend, "restated" | "restate"> & {
	readonly [restatedBrand]: true
}

/** A write's put targets read over the restated write DAG (write/put/choose.ts chosenIn), its front end's
 * (`restatedWrite`). */
export type RestatedTargets = ChosenTargets & { readonly [restatedBrand]: true }

const restatedFrontend = nominal<Omit<WriteFrontend, "restated" | "restate">, RestatedFrontend>()
const restatedTargets = nominal<ChosenTargets, RestatedTargets>()

/**
 * The write of `frontend`, its put targets `chosen`, as its optimized artifact plans and lowers it: the front end's
 * queries its restated ones, and the targets read through its restatement, each node the one standing in its place.
 */
export const restatedWrite = (
	frontend: WriteFrontend,
	chosen: ChosenTargets
): { readonly frontend: RestatedFrontend; readonly chosen: RestatedTargets } => {
	const { restated, restate, ...own } = frontend
	return {
		frontend: restatedFrontend(Object.freeze({ ...own, ...restated })),
		chosen: restatedTargets(chosenIn(chosen, restate))
	}
}

export interface WritePlan {
	readonly steps: ReadonlyArray<PlanStep>
	/** The carrier of each carried bound input (step `bound`), by its parameter, which every reader of it reads. */
	readonly bound: ReadonlyMap<ParamId, WriteCarrier>
	readonly carriers: ReadonlyArray<WriteCarrier>
	/** How its carriers are declared (BoundCarriers `declaring`), every later carrier of its program's too. */
	readonly declaring: CarrierDeclaring
	/** The sides of each relation's delta some statement makes, by the relation's name; every other side, a world
	 * relation's whose definition reads nothing the ChangeSet writes included, is empty by construction. */
	readonly made: ReadonlyMap<string, ReadonlySet<DeltaSide>>
	/** The carrier of each side a statement carries out of itself (CarriedSide), by its relation, then its side: every
	 * side some statement makes that a read-back after the last stratum reads. */
	readonly carried: ReadonlyMap<string, ReadonlyMap<DeltaSide, WriteCarrier>>
	/** Each unit delete's described source a claims precheck reads, by its node, with the carrier the precheck's steps
	 * fill, which the delete reads in its place (`familyStepsOf`, write/delete/unit.ts FamilySource). */
	readonly sources: ReadonlyMap<RelNode, CarriedSource>
	/** Each member slot written through a query entry, by its parameter, with the carrier its family steps fill from the
	 * entry's fill over it, which its family statement reads in the slot's place (`familyStepsOf`,
	 * write/frontend/compile.ts MemberSource `filled`). */
	readonly filled: ReadonlyMap<ParamId, CarriedSource>
}

/** A family statement's source as a carrier holds it (write/delete/unit.ts FamilySource). */
type CarriedSource = Extract<FamilySource, { readonly kind: "carrier" }>

/** What a precheck of an action checks before its stratum's inputs are placed: its facts' membership in a filtered
 * query entry, probing `probes`, or its claims. */
type DraftCheck =
	| {
			readonly kind: "membership"
			readonly entry: FilteredEntry
			readonly probes: ReadonlyArray<OutsideProbe>
	  }
	| Claimed

/** One statement of an action before its stratum's inputs are placed: an exact deletion's excepted additions are
 * the actions its draft reads after its own, and whether it is anchored is decided once its input is placed; a put's
 * admission, the stratum's, made once every input is placed (PlanStep `admit`, `sequentialSteps`). */
type DraftStep =
	| Exclude<WriteOpStep, { readonly op: "exactDelete" | "anchoredDelete" }>
	| { readonly op: "exactDelete" }
	| { readonly op: "precheck"; readonly check: DraftCheck }
	| { readonly op: "admit" }

/** A statement that writes its relation: every one but a query entry's precheck and a put's admission, which read its
 * input. */
type WriteStepDraft = Exclude<DraftStep, { readonly op: "precheck" | "admit" }>

const isWriteStep = (step: DraftStep): step is WriteStepDraft =>
	step.op !== "precheck" && step.op !== "admit"

/** One action of a stratum before its input is placed: the action as its statements name it, its statements in order,
 * and, for an exact deletion, the positions of the additions to its relation it excepts, which read their inputs at the
 * deletion too. */
interface ActionDraft {
	readonly at: PlanAction
	readonly action: ChosenAction
	readonly steps: ReadonlyArray<DraftStep>
	readonly excepts: ReadonlyArray<number>
}

/** The statement of an action that reads its input once: its one statement when it has one; none when several do, as
 * a query entry's precheck reads it before the addition, or a put's admission before the writes that read the facts it
 * admits, a described member then carried from the stratum's start, its fill casting its facts as every member's
 * fill does. */
const loneStep = (steps: ReadonlyArray<DraftStep>): DraftStep | undefined => {
	const [only, ...rest] = steps
	return only === undefined || rest.length > 0 ? undefined : only
}

/** An action with its input placed: a described member read inline by the one statement that reads it, or an input
 * every statement of the action reads, a relation parameter or a carrier. */
type PlacedAction =
	| {
			readonly kind: "inline"
			readonly draft: ActionDraft
			readonly step: DraftStep
			readonly input: Extract<WriteInput, { readonly kind: "described" }>
	  }
	| { readonly kind: "reread"; readonly draft: ActionDraft; readonly input: RereadInput }

/** A write of a stratum realized as one statement, with the one statement its action has. */
interface LoneWrite {
	readonly draft: ActionDraft
	readonly step: WriteStepDraft
}

/** How a stratum is realized: as one statement of sibling data-modifying CTEs where one snapshot suffices, its writes
 * each its action's one statement; or one statement after another. */
type Realization =
	| { readonly kind: "single"; readonly writes: NonEmptyReadonlyArray<LoneWrite> }
	| { readonly kind: "sequential" }

/** A stratum realized as one statement where one snapshot suffices: its statements are writes of distinct relations, at
 * least two, each its action's only statement. No statement then reads what another writes, a deletion excepts no
 * addition, and every member reads the stratum's starting state, the statement's own snapshot. Distinct relations is
 * also the premise of an INSERT's unseen occupants (insert/unique.ts unseenAt), proved by exhaustion within its one
 * write: two sibling writes of one relation would each propose rows in no snapshot of the statement, and an INSERT
 * meeting the other's at a unique object would raise the 23505 or 23P01 of a concurrent commit, a TransientFailure no
 * rerun ever settles. The front end makes a
 * stratum's sources of one operation on one relation one action (write/frontend/compile.ts compileChangeSet), so a
 * stratum writes one relation twice only by two operations, which the relation's immediate keys order, removals first,
 * or by an insert's sources written at two headings. */
const realizationOf = (drafted: ReadonlyArray<ActionDraft>): Realization => {
	const writes = drafted.flatMap((draft): ReadonlyArray<LoneWrite> => {
		const step = loneStep(draft.steps)
		return step !== undefined && isWriteStep(step) ? [{ draft, step }] : []
	})
	return isNonEmpty(writes) &&
		writes.length >= 2 &&
		writes.length === drafted.length &&
		new Set(writes.map((w) => w.draft.action.info.relation.name)).size === writes.length
		? { kind: "single", writes }
		: { kind: "sequential" }
}

/** A write statement of action `draft`, reading `input` and excepting the inputs `except`. A member read inline at an
 * exact deletion with no addition of its stratum to except, that is anchored on an occurrence of the relation, lets the
 * DELETE's target play that occurrence. */
const plannedWrite = (
	draft: ActionDraft,
	step: WriteStepDraft,
	input: WriteInput,
	except: ReadonlyArray<WriteInput>
): PlannedWrite => {
	const { info } = draft.action
	const relation = info.relation
	const at = {
		action: draft.at,
		relation,
		input,
		restricting: { entry: info.entry, claims: info.claims }
	}
	switch (step.op) {
		case "exactDelete": {
			const anchor =
				input.kind === "described" && except.length === 0
					? deleteAnchor(input.node, relation)
					: undefined
			return anchor === undefined
				? { kind: "write", ...at, op: step.op, except }
				: { kind: "write", ...at, op: "anchoredDelete", anchor }
		}
		case "insert":
		case "putInsert":
		case "displace":
		case "upsert":
		case "updateFrom":
		case "replace":
			return { kind: "write", ...at, ...step }
	}
}

/** A statement of action `draft` in a stratum realized one statement after another; a put's admission is the
 * stratum's, placed with every action it admits (`sequentialSteps`). */
const statementStep = (
	draft: ActionDraft,
	step: DraftStep,
	input: WriteInput,
	except: ReadonlyArray<WriteInput>
): PlanStep => {
	const relation = draft.action.info.relation
	switch (step.op) {
		case "precheck":
			return {
				kind: "check",
				stratum: draft.at.stratum,
				input,
				check: { ...step.check, addition: { kind: "action", action: draft.at }, relation }
			}
		case "admit":
			return defect(`the admission of ${relation.name} placed apart from its stratum's`)
		case "exactDelete":
		case "insert":
		case "putInsert":
		case "displace":
		case "upsert":
		case "updateFrom":
		case "replace":
			return plannedWrite(draft, step, input, except)
	}
}

/** The statements of a placed action in a stratum realized one statement after another, none admitted; `except` the
 * inputs of the additions an exact deletion excepts. */
const placedSteps = (
	placed: PlacedAction,
	except: ReadonlyArray<WriteInput>
): ReadonlyArray<PlanStep> => {
	const { draft } = placed
	switch (placed.kind) {
		case "inline":
			return [statementStep(draft, placed.step, placed.input, except)]
		case "reread":
			return draft.steps.map((step) => statementStep(draft, step, placed.input, except))
	}
}

/** A placed action a stratum's admission admits (`sequentialSteps`): one every statement of which reads its input, a
 * relation parameter or a carrier, its prechecks before its every write. */
type AdmittedAction = Extract<PlacedAction, { readonly kind: "reread" }>

const admittedAction = (placed: PlacedAction): placed is AdmittedAction => {
	if (placed.kind !== "reread") {
		return false
	}
	const { steps } = placed.draft
	const first = steps.findIndex(isWriteStep)
	return first >= 0 && steps.slice(first).every(isWriteStep)
}

/** The statements of one action, in order; a put's by the target its choice chose for it (see `planWrite`). */
const opsOf = (action: ChosenAction): ReadonlyArray<DraftStep> => {
	switch (action.op) {
		case "delete":
			return [...claimedPrecheckOf(action), { op: "exactDelete" }]
		case "insert":
			return [...precheckOf(action), { op: "insert", stamps: action.info.stamps }]
		case "put":
			return putOps(action)
	}
}

/**
 * The prechecks of an addition, right before its insert statement (`checksOf`).
 */
const precheckOf = (action: ChosenAction): ReadonlyArray<DraftStep> =>
	checksOf(action).map((check) => ({ op: "precheck", check }))

/**
 * The checks of an addition's facts: its claims (`claimedPrecheckOf`), then, into a filtered query entry, its
 * membership, probing every unique object of its relation as the entry reaches it. A write that holds every row of its
 * relation, whole or through an entry whose filter is none, meets no fact outside it (analysis/schema.ts HeldRows).
 */
const checksOf = (action: ChosenAction): ReadonlyArray<DraftCheck> => factsChecks(action.info)

/** The checks of facts written through `entry`, held to `claims`, of `relation` (`checksOf`): an action's, and those a
 * family statement writes (write/frontend/compile.ts MemberCheck). */
const factsChecks = (facts: {
	readonly entry: Via
	readonly claims: ClaimsCheck
	readonly relation: WrittenRelation
}): ReadonlyArray<DraftCheck> => {
	const rows = viaRows(facts.entry)
	const claims = facts.claims
	const claimed = claims.kind === "claimed" ? [claims] : []
	switch (rows.kind) {
		case "every":
			return claimed
		case "filtered":
			return [
				...claimed,
				{ kind: "membership", entry: rows.entry, probes: facts.relation.uniques.probes }
			]
	}
}

/** The precheck of a write held to the role's claims, whole or through a query entry alike (write/frontend/compile.ts
 * ClaimsCheck), before every statement of it: no statement of a write meets a fact outside the world as a law, so the
 * precheck refuses one first, a delete's and every form of a put's among them; none for a write held to nothing. A put
 * that writes in several statements is admitted after its prechecks, before its writes (`putOps`). */
const claimedPrecheckOf = (action: ChosenAction): ReadonlyArray<DraftStep> => {
	const claims = action.info.claims
	return claims.kind === "claimed" ? [{ op: "precheck", check: claims }] : []
}

/**
 * The statements of a put's chosen target. Every insert half proposes only the facts no stored row holds
 * (insert/statement.ts Proposal `unstored`, PutPayload): each other is the row its earlier statement left, its UPDATE's
 * or the occupant its deletion kept, which a proposal would only meet again at the arbiter.
 *
 * A form that writes in several statements, the displacing deletion and insert half of a range key or a move, a split, an
 * owner's put that updates in place, is admitted where its facts are checked (`checksOf`): its prechecks first, then its admission, one
 * statement that fills the facts inside every check into a carrier, joined with every row a check reads to judge them,
 * which every write of the put then reads in its input's place (PlanStep `admit`, entry/precheck.ts
 * buildEntryAdmission). A write's reach reads what the checks read (write/stored.ts), at the facts the admission read
 * first, and
 * each write is joined through the carrier the admission filled, as the gate asks of every write after a statement
 * that first reads a fact (analysis/isolation/borrows.ts gateFaults). Unadmitted, its first write was the first
 * statement to read the entry's filter's fact, through the membership its reach holds it to, and its later writes read
 * the input
 * from a carrier filled before it, joined with no row the call holds: the gate refused them (`unowned`), wherever its
 * precheck stood, since a precheck decides no row a statement makes. A form of one write, an upsert, an UPDATE ... FROM
 * or an insert half alone, keeps its prechecks before it, as does a form whose writes re-read no membership
 * (`rereadsMembership`). A scalar put held to a membership takes the UPDATE ... FROM and the insert half
 * (write/put/choose.ts `updateThenInsert`), admitted as every such form is.
 */
/**
 * Whether a put of several writes is admitted (`putOps`): exactly where its writes re-read a membership, every check of
 * it (`checksOf`) a membership, its claims' owner or its query entry's filter, that the reach its writes run through
 * reads again (write/stored.ts). A slot whose facts carry its family's counts and ends beside what they state (insert/input.ts
 * RelationInput `family`) is admitted as any is: the carrier its admission fills holds them too, apart from what the
 * facts state (insert/input.ts WriteInput `carrier`), so its insert writes them as it would from the slot.
 */
const rereadsMembership = (put: Extract<ChosenAction, { readonly op: "put" }>): boolean =>
	isNonEmpty(checksOf(put))

const putOps = (put: Extract<ChosenAction, { readonly op: "put" }>): ReadonlyArray<DraftStep> => {
	const { choice } = put
	/** The statements of a form of several writes, `writes`: its prechecks, its admission, then its writes, where it is
	 * admitted; otherwise `checked`, its writes with its prechecks among them. */
	const admitted = (
		writes: NonEmptyReadonlyArray<WriteStepDraft>,
		checked: ReadonlyArray<DraftStep>
	): ReadonlyArray<DraftStep> =>
		rereadsMembership(put) ? [...precheckOf(put), { op: "admit" }, ...writes] : checked
	switch (choice.target) {
		case "deleteThenInsert": {
			const displace = { op: "displace", differing: choice.differing } as const
			const insert = { op: "putInsert", half: "settled" } as const
			return admitted([displace, insert], [displace, ...precheckOf(put), insert])
		}
		case "insertHalf":
			return [...precheckOf(put), { op: "putInsert", half: "settled" }]
		case "onConflictDoUpdate":
			return [
				...precheckOf(put),
				{ op: "upsert", inPlace: choice.inPlace, arbiter: choice.arbiter, whole: choice.whole }
			]
		case "updateFrom":
			return [
				...precheckOf(put),
				{
					op: "updateFrom",
					inPlace: choice.inPlace,
					missing: choice.reason === "heldKeys" ? "refused" : "left"
				}
			]
		case "updateThenInsert": {
			const update = { op: "updateFrom", inPlace: choice.inPlace, missing: "left" } as const
			const insert = { op: "putInsert", half: "settled" } as const
			return admitted([update, insert], [...precheckOf(put), update, insert])
		}
		case "uniqueSplit": {
			const displace = { op: "displace", differing: choice.moved } as const
			const update = { op: "updateFrom", inPlace: choice.inPlace, missing: "left" } as const
			const insert = { op: "putInsert", half: "settled" } as const
			return admitted([displace, update, insert], [displace, ...precheckOf(put), update, insert])
		}
		case "ownerPut": {
			const insert = { op: "putInsert", half: "settled" } as const
			switch (choice.payload.kind) {
				case "none":
					return [...precheckOf(put), insert]
				case "inPlace": {
					const update = {
						op: "updateFrom",
						inPlace: choice.payload.inPlace,
						missing: "left"
					} as const
					return admitted([update, insert], [...precheckOf(put), update, insert])
				}
				case "replaced": {
					const { inPlace, moved, layout } = choice.payload
					const replace = { op: "replace", inPlace, moved, layout } as const
					const update = { op: "updateFrom", inPlace, missing: "left" } as const
					return admitted([replace, update, insert], [...precheckOf(put), replace, update, insert])
				}
				case "recount":
					return [...precheckOf(put), { op: "putInsert", half: "recount" }]
			}
		}
	}
}

/**
 * How a stratum's statements realize it, as the planning of its shares reads it (PlanEvidence `shares`): one statement
 * (`single`); or one after another (`sequential`), the first filling every carrier, a relation a key set reads changed
 * before the statement reading a member where `changed` says so (`sequentialChanges`), and no share carried that a
 * statement outside the stratum reaches (`outside`): a carrier holds its stratum's starting state.
 */
type ShareRealization =
	| { readonly kind: "single" }
	| {
			readonly kind: "sequential"
			readonly changed: ChangedBefore
			readonly outside: (node: RelNode) => boolean
	  }

/** What the plan may rely on about a described member beyond the write DAG's own evidence: whether its rows, as the
 * artifact lowers them, are distinct (`distinctByEvidence`). */
interface PlanEvidence {
	readonly distinct: (node: RelNode, relation: RelationInfo) => boolean
	/** The sub-queries several of a stratum's member statements read, each statement rooted at one member's node, to be
	 * carried across them (`planStatementShares`) as the stratum's statements realize it (`realizing`); where one statement
	 * does, each evaluation it holds as a part of its own is a statement of the planning, the only one that reads its
	 * call's arguments. */
	readonly shares: (
		members: ReadonlyArray<RelNode>,
		realizing: ShareRealization
	) => ReadonlyArray<CarriedShare>
}

/**
 * The carrier of each carried bound input of a write (ir/write.ts BoundInput), in its order, each holding the input's
 * evaluation in the state before its stratum: the first of its program's carriers (`boundCarriers`), which planWrite
 * fills first among its stratum's steps and every lowering of the write reads the input's InputSets through, all of
 * them declared by `declaring`, each column's type (write/carriers CarrierDeclaring).
 */
export interface BoundCarriers {
	readonly declaring: CarrierDeclaring
	readonly inputs: ReadonlyArray<{ readonly input: BoundInput; readonly carrier: WriteCarrier }>
}

/** The carriers of `frontend`'s carried bound inputs (BoundCarriers), declared by `declaring`, made before its plan. */
export const boundCarriers = (
	frontend: RestatedFrontend,
	declaring: CarrierDeclaring
): BoundCarriers => {
	const supply = new CarrierSupply(declaring)
	return {
		declaring,
		inputs: frontend.ir.bound.map((input) => ({
			input,
			carrier: supply.next(
				input.node.heading.map((c) => ({ name: c.name, type: c.type })),
				nodeRows([input.node], `relation parameter ${input.param}`)
			)
		}))
	}
}

/** The relations a precheck of `check` reads: its relation, and every relation its filter reads (write/program/compile.ts
 * checkReads). */
const checkedReads = (check: DraftCheck): ReadonlyArray<string> => {
	switch (check.kind) {
		case "claimed":
			return [check.membership.target.name, ...queryUses(check.membership.filter).relations]
		case "membership":
			return [check.entry.target.name, ...queryUses(check.entry.filter.query).relations]
	}
}

/** The stored relations a member reads itself, not through a carried sub-query, whose carrier holds the state before
 * the stratum's writes. */
const directReads = (root: RelNode, carried: ReadonlySet<RelNode>): ReadonlyArray<string> => {
	if (carried.size === 0) {
		return root.meta.reads
	}
	if (carried.has(root)) {
		return []
	}
	const reads = new Set<string>()
	const seen = new Set<RelNode>([root])
	const queue = [root]
	for (const node of queue) {
		if (node.kind === "Base") {
			reads.add(node.relation)
		}
		const fresh = inputsOf(node).filter((input) => !seen.has(input) && !carried.has(input))
		for (const input of fresh) {
			seen.add(input)
			queue.push(input)
		}
	}
	return [...reads]
}

/** The positions of the additions to an exact deletion's relation that it excepts: every addition to it, or, for a
 * deletion of a relation parameter's facts, only the described ones; none that stamps an instant of the relation's
 * primary key, whose every fact is new: its stamp is past every instant stored at its child (write/insert/stamp.ts), so
 * no stored fact the deletion removes is one of them, and its rows carry no such instant to be compared at. None for
 * any other action. */
const exceptsOf = (
	actions: ReadonlyArray<ChosenAction>,
	action: ChosenAction
): ReadonlyArray<number> => {
	if (action.op !== "delete") {
		return []
	}
	const key = action.info.relation.primary.fields
	const additions = actions.flatMap((b, index) =>
		b.relation === action.relation &&
		b.op !== "delete" &&
		!headStamped(b.info.stamps).some((s) => key.some((f) => f.name === s.field.name))
			? [{ index, action: b }]
			: []
	)
	return (
		action.info.reads.kind === "described"
			? additions
			: additions.filter((o) => o.action.info.reads.kind === "described")
	).map((o) => o.index)
}

/** What the evidence proves of the rows of an action's described member `node`. */
const memberProof = (action: ChosenAction, node: RelNode, evidence: PlanEvidence): InputProof => ({
	distinct: action.op !== "delete" && evidence.distinct(node, action.info.relation),
	keyUnique:
		action.op === "delete" ? { kind: "unproved" } : keyUniqueByEvidence(node, action.info.relation)
})

/** An action's input read where its statement reads it: its slot's relation parameter, or its described member
 * inline. */
const sourceInput = (action: ChosenAction, evidence: PlanEvidence): WriteInput => {
	const reads = action.info.reads
	return reads.kind === "described"
		? { kind: "described", node: reads.node, proof: memberProof(action, reads.node, evidence) }
		: reads.slot.input
}

/**
 * The steps of stratum `stratum`'s family statements, each its statement after the steps of the facts `checks` it is the
 * first of the stratum's to write (write/frontend/compile.ts MemberCheck): their checks as an action's are checked
 * (`factsChecks`), each reading the relation its statement writes, so the statement follows them, and every earlier
 * statement of the stratum, an owner's insert a reached entry's membership reads among them, precedes them. Facts read
 * through a node, a unit delete's described source or a member slot read through its query entry's fill, are
 * evaluated once: filled into a carrier from `supply` first, which their checks and their statement then read, the
 * unit delete's recorded in `sources` by its node and the filled slot's in `filled` by its slot (WritePlan), as an
 * action's described member several statements read is carried (`sequentialSteps`); a slot's are its relation
 * parameter, which needs no step.
 */
const familyStepsOf = (
	stratum: StratumAt,
	checks: ReadonlyArray<MemberCheck>,
	supply: CarrierSupply,
	sources: Map<RelNode, CarriedSource>,
	filled: Map<ParamId, CarriedSource>
): ((f: FamilyAt) => ReadonlyArray<PlanStep>) => {
	const checked = new Set<MemberCheck>()
	/** The steps of `c`: its facts carried first where a node reads them, then each of its checks. */
	const checkSteps = (c: MemberCheck): ReadonlyArray<PlanStep> => {
		const checksOver = (input: WriteInput): ReadonlyArray<PlanStep> =>
			factsChecks(c).map((check) => ({
				kind: "check",
				stratum,
				input,
				check: { ...check, addition: { kind: "family" }, relation: c.relation }
			}))
		const source = c.source
		if (source.kind === "slot" || source.kind === "carrier") {
			return checksOver(familyInput(source))
		}
		const node = source.node
		/** A query's rows its family statement reads from a carrier already filled (`queriedFills`), checked there. */
		const queried = source.kind === "described" ? sources.get(node) : undefined
		if (queried !== undefined) {
			return checksOver(familyInput(queried))
		}
		const fields = keyFirst(c.relation).filter((f) => node.heading.some((h) => h.name === f.name))
		const op = source.kind === "filled" ? "insert" : "delete"
		const carrier = supply.next(
			readHeading(op, factHeading(fields)),
			nodeRows([node], `a member of ${c.relation.name}`)
		)
		const input = { kind: "carrier", carrier, family: [], proof: unproved } as const
		if (source.kind === "filled") {
			filled.set(source.slot, { kind: "carrier", input })
		} else {
			sources.set(node, { kind: "carrier", input })
		}
		return [
			{
				kind: "fill",
				stratum,
				fills: [{ kind: "member", carrier, node, relation: c.relation.name }]
			},
			...checksOver(input)
		]
	}
	return (f) => {
		const written = familyNodeRelations(f.node)
		const due = checks.filter((c) => !checked.has(c) && written.includes(c.relation.name))
		for (const c of due) {
			checked.add(c)
		}
		return [...due.flatMap(checkSteps), { kind: "family", stratum, node: f.node, riding: unridden }]
	}
}

/**
 * The fills of the queries' rows a stratum's family statements insert (FamilyAdditions `described`), each recorded in
 * `sources` by its node with the carrier it fills, which its family statement and every precheck of its facts read in
 * its place (`familyStepsOf`): a query read where a statement of the stratum before its family statement changes what it
 * reads, directly or through a role's view (`storedReads`), is carried from the stratum's start, where its rows are
 * the stratum's starting state, as every member's are (`sequentialSteps`); every other is read inline by its family
 * statement, whose own writes it never sees, a statement's CTEs reading its snapshot. The statements before a family
 * statement are, realized one after another, its turn's earlier actions and family statements, and realized in one
 * statement, every action, which runs before every family statement (`planWrite`).
 */
const queriedFills = (
	frontend: RestatedFrontend,
	drafted: ReadonlyArray<ActionDraft>,
	family: ReadonlyArray<FamilyAt>,
	realization: Realization,
	supply: CarrierSupply,
	sources: Map<RelNode, CarriedSource>
): ReadonlyArray<MemberFill> =>
	family.flatMap((f, i): ReadonlyArray<MemberFill> => {
		const node = f.node
		if (node.kind !== "additions" || node.appends !== "rows") {
			return []
		}
		const before = copiedInto(frontend.laws.copies, [
			...family.slice(0, i).flatMap((e) => familyNodeRelations(e.node)),
			...drafted
				.filter(
					(d) => (realization.kind === "single" || d.at.index < f.at) && d.steps.some(isWriteStep)
				)
				.map((d) => d.action.info.relation.name)
		])
		return node.described.flatMap((e): ReadonlyArray<MemberFill> => {
			const source = e.source
			if (
				source.kind !== "described" ||
				!directReads(source.node, new Set()).some((r) =>
					[r, ...storedReads(frontend.schema.world, r)].some((x) => before.has(x))
				)
			) {
				return []
			}
			const carrier = supply.next(
				readHeading("insert", factHeading(e.stated)),
				nodeRows([source.node], `a query's rows of ${e.relation}`)
			)
			sources.set(source.node, {
				kind: "carrier",
				input: { kind: "carrier", carrier, family: [], proof: unproved }
			})
			return [{ kind: "member", carrier, node: source.node, relation: e.relation }]
		})
	})

/** Whether `root` reaches a node of `carried`, a shared sub-query's copy whose carrier a statement of its stratum
 * fills. */
const readsCarried = (root: RelNode, carried: ReadonlySet<RelNode>): boolean => {
	const seen = new Set<RelNode>([root])
	const queue = [root]
	for (const node of queue) {
		if (carried.has(node)) {
			return true
		}
		const fresh = inputsOf(node).filter((input) => !seen.has(input))
		for (const input of fresh) {
			seen.add(input)
			queue.push(input)
		}
	}
	return false
}

/** The nodes a share's statement evaluates for it: its copy and, where it holds the share at its keys, the nodes its
 * key set reads (keys.ts keySetReads). */
const shareReads = (share: CarriedShare): ReadonlyArray<RelNode> => [
	share.node,
	...keySetReads(share.restriction)
]

/** The nodes a fill evaluates: a member's; or a share's (`shareReads`), which the fill's statement computes its key set
 * from. */
const fillReads = (fill: CarrierFill): ReadonlyArray<RelNode> =>
	fill.kind === "member" ? [fill.node] : shareReads(fill.share)

/**
 * The fills `fills` of one statement, in their order, each share the statement holds as a MATERIALIZED CTE of its own
 * marked held (CarrierFill `heldShare`): each share a fill after its own reads a copy of, its key set's reads among what
 * it reads (`fillReads`), which that fill could not read from the carrier the statement fills.
 */
const heldShares = (
	fills: NonEmptyReadonlyArray<CarrierFill>
): NonEmptyReadonlyArray<CarrierFill> =>
	mapNonEmpty(fills, (fill, i): CarrierFill => {
		if (fill.kind === "member") {
			return fill
		}
		const copies = new Set(fill.share.copies)
		return fills
			.slice(i + 1)
			.some((later) => fillReads(later).some((node) => readsCarried(node, copies)))
			? { ...fill, kind: "heldShare" }
			: fill
	})

/**
 * The steps of stratum `stratum` realized one statement after another: each shared sub-query carried from the start of
 * the stratum; each described member carried from the start of the stratum too, but one read inline by the one
 * statement that reads it, which no earlier statement of the stratum changes what it reads directly, through a copy
 * hop or a role's view either (`changedBefore`), where the stratum fills no carrier, or where the member reads a
 * share's carrier; then each action's statements. Every carrier filled from the stratum's start is filled by its first
 * statement, the shares' fills first, in fill order, then the members': a share a later fill reads a copy of is held
 * there, evaluated once as a MATERIALIZED CTE that its own fill and every later one read in its carrier's place
 * (`heldShares`), so a member that reads a share's carrier is filled beside it, no statement of its own: the stratum
 * reads its members once, in one statement, and a member that reads a fact outside every unit reads it there, where the
 * gate decides the call once (analysis/isolation/borrows.ts gateFaults), a later statement never reading it again after
 * another call may have made it true. Carrying a member read inline adds no statement: the one statement filling the
 * rest fills its carrier too.
 *
 * A stratum where a put writes in several statements (`putOps`) reads no member inline, and is admitted at the turn of
 * the first action it admits (`admittedAction`): the prechecks of every action that admission admits, in action order,
 * then the admission, one statement filling a carrier of each such action's input's every column, its family part apart
 * as the input's is (insert/input.ts heldColumns), with the facts inside every check of the action, where every
 * action's facts are inside every check of that action (PlanStep `admit`, entry/precheck.ts buildEntryAdmission), then
 * each action's writes in its turn, reading its carrier in its input's place: every fact a carrier holds is one of its
 * input's as the input states it, so it holds what the input's proof proves. So every write of an admitted action after
 * the admission is joined through the carrier it filled, as the gate asks of every write after a statement that first
 * reads a fact (analysis/isolation/borrows.ts gateFaults), an action's single write prechecked alone and one of no
 * check among them, which a carrier filled before any fact was read would not join. An action's prechecks read the
 * state the statements before its writes leave, as its writes' row policies do, so an action whose prechecks read a
 * relation another statement of the stratum changes is not admitted with an earlier action: its prechecks stay at its
 * own turn, where it opens an admission of its own, which later actions are admitted with. A stratum of one action
 * places its statements as one admitting nothing does, the admission between its prechecks and its writes.
 */
const sequentialSteps = (
	frontend: RestatedFrontend,
	stratum: StratumAt,
	drafted: ReadonlyArray<ActionDraft>,
	family: ReadonlyArray<FamilyAt>,
	familyStep: (f: FamilyAt) => ReadonlyArray<PlanStep>,
	shares: ReadonlyArray<CarriedShare>,
	supply: CarrierSupply,
	evidence: PlanEvidence
): ReadonlyArray<PlanStep> => {
	const shareFills = shares.map((share): CarrierFill => ({
		kind: "share",
		carrier: supply.next(
			share.node.heading.map((c) => ({ name: c.name, type: c.type })),
			nodeRows([share.node], "a shared sub-query")
		),
		share
	}))
	const carried = new Set(shares.flatMap((share) => share.copies))
	/** Whether a put of the stratum writes in several statements, admitted with the stratum's actions (`putOps`). */
	const admitting = drafted.some((draft) => draft.steps.some((step) => step.op === "admit"))
	const inlineAt = inlineSteps(frontend, drafted, family, carried)
	/** Whether the stratum fills a carrier from its start whatever its members are read by: a share's, or a member's no
	 * statement of it may read inline. */
	const filling =
		isNonEmpty(shares) ||
		drafted.some(
			(draft, i) => draft.action.info.reads.kind === "described" && inlineAt[i]?.kind !== "inline"
		)
	const memberFills: Array<MemberFill> = []
	const placeAction = (draft: ActionDraft, inline: InlineRead): PlacedAction => {
		const { action } = draft
		const reads = action.info.reads
		if (reads.kind !== "described") {
			return { kind: "reread", draft, input: reads.slot.input }
		}
		const relation = action.info.relation
		const proof = memberProof(action, reads.node, evidence)
		if (inline.kind === "inline" && (!filling || readsCarried(reads.node, carried))) {
			return {
				kind: "inline",
				draft,
				step: inline.step,
				input: { kind: "described", node: reads.node, proof }
			}
		}
		const fields = keyFirst(relation).filter((f) =>
			action.info.heading.some((c) => c.name === f.name)
		)
		const carrier = supply.next(
			readHeading(action.op, factHeading(fields)),
			nodeRows([reads.node], `a member of ${relation.name}`)
		)
		memberFills.push({ kind: "member", carrier, node: reads.node, relation: relation.name })
		return { kind: "reread", draft, input: { kind: "carrier", carrier, family: [], proof } }
	}
	const placed = drafted.map((draft, i) =>
		placeAction(draft, defined(inlineAt[i], "an action's inline read"))
	)
	const steps: Array<PlanStep> = []
	const fills = [...shareFills, ...memberFills]
	if (isNonEmpty(fills)) {
		steps.push({ kind: "fill", stratum, fills: heldShares(fills) })
	}
	const familyPlaced = new Set<FamilyAt>()
	const familySteps = (upTo: number): ReadonlyArray<PlanStep> =>
		family.flatMap((f): ReadonlyArray<PlanStep> => {
			if (f.at > upTo || familyPlaced.has(f)) {
				return []
			}
			familyPlaced.add(f)
			return familyStep(f)
		})
	const exceptOf = (p: PlacedAction): ReadonlyArray<WriteInput> =>
		placed.filter((q) => p.draft.excepts.includes(q.draft.at.index)).map((q) => q.input)
	/** The stored relations the statements of the stratum change but those of the action at `index`, each relation a
	 * copy hop from one of them reaches among them (ir/copies.ts copiedInto): every other action's writes' and every
	 * family statement's. */
	const changedBesides = (index: number): ReadonlySet<string> =>
		copiedInto(frontend.laws.copies, [
			...drafted
				.filter((d) => d.at.index !== index && d.steps.some(isWriteStep))
				.map((d) => d.action.info.relation.name),
			...family.flatMap((f) => familyNodeRelations(f.node))
		])
	/** The stored relations the prechecks of `draft` read (`checkedReads`), as the role's world holds them
	 * (`storedReads`). */
	const prechecked = (draft: ActionDraft): ReadonlyArray<string> =>
		draft.steps.flatMap((step) =>
			step.op === "precheck"
				? checkedReads(step.check).flatMap((r) => [r, ...storedReads(frontend.schema.world, r)])
				: []
		)
	/** The stratum's admissions, in order, each the admitted actions it admits: an action is admitted with the admission
	 * before it, its prechecks moved to that admission's turn, unless a statement of the stratum but its own changes a
	 * relation its prechecks read, which they then read at its own turn, as the statements before its writes leave it,
	 * where it opens an admission of its own. */
	const admissions: Array<Array<AdmittedAction>> = []
	for (const q of admitting ? placed.filter(admittedAction) : []) {
		const last = admissions.at(-1)
		const changed = changedBesides(q.draft.at.index)
		if (last !== undefined && !prechecked(q.draft).some((r) => changed.has(r))) {
			last.push(q)
		} else {
			admissions.push([q])
		}
	}
	/** Each admission by the index of the first action it admits, at whose turn it is placed. */
	const admittedAt = new Map(
		admissions.flatMap((admits) => {
			const [first] = admits
			return first === undefined ? [] : [[first.draft.at.index, admits] as const]
		})
	)
	/** The admitted input of each admitted action, by its index: the carrier of its admission. */
	const admittedInput = new Map<number, WriteInput>()
	for (const p of placed) {
		appendAll(steps, familySteps(p.draft.at.index))
		if (!admitting || !admittedAction(p)) {
			if (admitting && p.kind === "inline") {
				defect(
					`a member of ${p.draft.action.info.relation.name} read inline in an admitted stratum`
				)
			}
			appendAll(steps, placedSteps(p, exceptOf(p)))
			continue
		}
		const admitted = admittedAt.get(p.draft.at.index)
		if (admitted !== undefined && isNonEmpty(admitted)) {
			appendAll(
				steps,
				admitted.flatMap((q) =>
					q.draft.steps
						.filter((step) => step.op === "precheck")
						.map((step) => statementStep(q.draft, step, q.input, exceptOf(q)))
				)
			)
			const admits = mapNonEmpty(admitted, (q): Admission => {
				const relation = q.draft.action.info.relation
				const carrier = supply.next(heldColumns(q.input), {
					ranks: [writtenRank(q.input)],
					rows: `a member of ${relation.name} admitted`
				})
				admittedInput.set(q.draft.at.index, {
					kind: "carrier",
					carrier,
					family: inputFamily(q.input),
					proof: inputGuarantees(q.input)
				})
				return {
					action: q.draft.at,
					relation,
					input: q.input,
					checks: q.draft.steps.flatMap((step): ReadonlyArray<ActionCheck> =>
						step.op === "precheck"
							? [{ ...step.check, addition: { kind: "action", action: q.draft.at }, relation }]
							: []
					),
					carrier
				}
			})
			steps.push({ kind: "admit", stratum, admits })
		}
		const input = defined(
			admittedInput.get(p.draft.at.index),
			`the writes of ${p.draft.action.info.relation.name} placed before their admission`
		)
		appendAll(
			steps,
			p.draft.steps
				.filter(isWriteStep)
				.map((step) => statementStep(p.draft, step, input, exceptOf(p)))
		)
	}
	appendAll(steps, familySteps(Number.POSITIVE_INFINITY))
	return steps
}

/** Whether some statements change what a reading of one of the relations `reads` reads. */
type ChangesReads = (reads: ReadonlyArray<string>) => boolean

/**
 * Whether the statements of a stratum realized one after another (`sequentialSteps`) before the statement of its action
 * at `index` change what a reading reads: they change their turn's family statements' and every earlier action's
 * writes' relations, and each member a copy hop from one of them reaches (ir/copies.ts copiedInto), which the
 * statement changing its owner rewrites itself; a reading of a relation reads it and, in a role's program, the stored
 * relations its view reads (`storedReads`), which a write through the view writes.
 */
const changedBefore = (
	frontend: RestatedFrontend,
	drafted: ReadonlyArray<ActionDraft>,
	family: ReadonlyArray<FamilyAt>,
	index: number
): ChangesReads => {
	const written = copiedInto(frontend.laws.copies, [
		...family.filter((f) => f.at <= index).flatMap((f) => familyNodeRelations(f.node)),
		...drafted
			.filter((d) => d.at.index < index && d.steps.some(isWriteStep))
			.map((d) => d.action.info.relation.name)
	])
	return (reads) =>
		reads.some((r) => [r, ...storedReads(frontend.schema.world, r)].some((s) => written.has(s)))
}

/** How an action's statement of a stratum realized one after another reads its member: inline, at its one statement
 * `step`, or from the carrier the stratum's first statement fills (`inlineSteps`). */
type InlineRead =
	| { readonly kind: "inline"; readonly step: DraftStep }
	| { readonly kind: "carried" }

/** An action read from its carrier (`InlineRead`). */
const readCarried: InlineRead = { kind: "carried" }

/**
 * How each action's statement of a stratum realized one after another reads its member (`InlineRead`), by the
 * action's index: inline, its described member at its one statement, in a stratum that admits nothing, where no
 * addition of it is excepted and no statement before it changes what it reads directly (`changedBefore`), through no
 * copy of `carried`, which the stratum's first statement fills; else from its carrier.
 */
const inlineSteps = (
	frontend: RestatedFrontend,
	drafted: ReadonlyArray<ActionDraft>,
	family: ReadonlyArray<FamilyAt>,
	carried: ReadonlySet<RelNode>
): ReadonlyArray<InlineRead> => {
	const admitting = drafted.some((draft) => draft.steps.some((step) => step.op === "admit"))
	return drafted.map((draft): InlineRead => {
		const reads = draft.action.info.reads
		const step = loneStep(draft.steps)
		if (
			admitting ||
			reads.kind !== "described" ||
			step === undefined ||
			drafted.some((d) => d.excepts.includes(draft.at.index))
		) {
			return readCarried
		}
		const changed = changedBefore(frontend, drafted, family, draft.at.index)
		return changed(directReads(reads.node, carried)) ? readCarried : { kind: "inline", step }
	})
}

/**
 * Whether a statement of a stratum realized one after another (`sequentialSteps`) changes what a reading of `relation`
 * reads after the stratum's first statement and before the statement that reads the stratum's member at index `root`
 * among its described members, its shares' copies `carried`: an action's one statement that reads its member inline
 * (`inlineSteps`) runs after the stratum's writes before it (`changedBefore`); every other member is read by the first
 * statement, filling its carrier beside the shares'.
 */
const sequentialChanges =
	(
		frontend: RestatedFrontend,
		drafted: ReadonlyArray<ActionDraft>,
		family: ReadonlyArray<FamilyAt>
	): ChangedBefore =>
	(carried) => {
		const inline = inlineSteps(frontend, drafted, family, carried)
		/** Whether the statements before each member's statement change what a reading reads, by its index among the
		 * described members. */
		const before = drafted.flatMap((draft, i): ReadonlyArray<ChangesReads> => {
			if (draft.action.info.reads.kind !== "described") {
				return []
			}
			return [
				inline[i]?.kind !== "inline"
					? () => false
					: changedBefore(frontend, drafted, family, draft.at.index)
			]
		})
		return (root, relation) => defined(before[root], "a described member's statement")([relation])
	}

/** The stored relations reading `relation` in `world` reads: in a role's program, a world relation's definition's (its
 * view's), a relation it holds whole itself; in reality's, the relation itself, a derived relation's view changing
 * only at its refresh. */
const storedReads = (
	world: WriteFrontend["schema"]["world"],
	relation: string
): ReadonlyArray<string> => {
	if (world.kind === "reality") {
		return [relation]
	}
	const held = world.role.relations[relation]
	return held === undefined || held.kind === "whole" ? [relation] : held.reads
}

/** The stored relations a step's statements change: a write's relation, a single statement's writes', a family
 * statement's; a carrier's, a check's, a held check's and an admission's change none. */
const stepWrites = (step: PlanStep): ReadonlyArray<string> => {
	switch (step.kind) {
		case "write":
			return [step.relation.name]
		case "single":
			return step.writes.map((w) => w.relation.name)
		case "family":
			return familyNodeRelations(step.node)
		case "bound":
		case "fill":
		case "check":
		case "held":
		case "admit":
		case "readBack":
			return []
	}
}

/** A statement that runs once and returns its writes' rows, which a read-back may ride: a lone write, a single
 * statement, or a family statement that inserts a stamped nesting's root (write/frontend/compile.ts readableRoots). */
type Rideable = Extract<PlanStep, { readonly kind: "write" | "single" | "family" }>

/**
 * The rows of `named`'s delta side the statement `step` makes, by what bounds them: each write of the relation in it,
 * by what it reads (`writtenRank`); a family statement's nested rows, the call's own.
 */
const deltaRows = (named: NamedSide, step: Rideable): CarriedRows => {
	const rows = `the ${named.side} side of ${named.relation}'s delta`
	if (step.kind === "family") {
		return { ranks: ["held"], rows }
	}
	const ranks = (step.kind === "single" ? step.writes : [step])
		.filter((w) => w.relation.name === named.relation)
		.map((w) => writtenRank(w.input))
	return { ranks: isNonEmpty(ranks) ? ranks : ["held"], rows }
}

/**
 * The rank of the rows a write reads as its input bounds them: a described member's node's (rowsBound), a carried
 * member's its carrier's, none for an unbounded one; a relation parameter's facts, the call's own.
 */
const writtenRank = (input: WriteInput): CarrierBound => {
	switch (input.kind) {
		case "described":
			return rowsBound(input.node) ?? "none"
		case "carrier":
			return input.carrier.bound
		case "relation":
			return "held"
	}
}

/** `step` with the read-backs `riders` riding it and the delta sides `carries` carried out of it: a single statement's
 * own or a family statement's, or a lone write's as a single statement of that one write. */
const ridden = (
	step: Rideable,
	riders: ReadonlyArray<ReadBack>,
	carries: ReadonlyArray<CarriedSide>
): PlanStep => {
	const riding: PlannedRiding = { kind: "riding", readBacks: riders, carries }
	switch (step.kind) {
		case "single":
		case "family":
			return { ...step, riding }
		case "write":
			return {
				kind: "single",
				stratum: step.action.stratum,
				shares: [],
				writes: [step],
				riding
			}
	}
}

/** Where each read-back runs: the strata's statements with the read-backs riding them and the delta sides carried out
 * of them; the read-backs after the last stratum;
 * the sides of each relation's delta some statement makes, every other side empty by construction; and the carrier of
 * each carried side. */
interface ReadBackPlacement {
	readonly strata: ReadonlyArray<PlanStep>
	readonly after: ReadonlyArray<ReadBack>
	readonly made: ReadonlyMap<string, ReadonlySet<DeltaSide>>
	readonly carried: ReadonlyMap<string, ReadonlyMap<DeltaSide, WriteCarrier>>
}

/** The sides of its relation's delta a write's statement makes, by the rows it returns (runtime/write/outcome.ts
 * changesConverter): an insertion's and a put's insert half's the facts they made present, an insertion's also the
 * stored facts it met (insert/protocol.ts writesMet), a deletion's and a put's displacing deletion's those they made
 * absent, an update's and an upsert's the facts made present and the occupants they displaced. */
const opSides = (write: PlannedWrite): ReadonlyArray<DeltaSide> => {
	switch (write.op) {
		case "insert":
			return ["added", "met"]
		case "putInsert":
			return ["added"]
		case "exactDelete":
		case "anchoredDelete":
		case "displace":
			return ["removed"]
		case "upsert":
		case "updateFrom":
		case "replace":
			return ["added", "removed"]
	}
}

/** Both sides of a relation's delta. */
const bothSides: ReadonlyArray<DeltaSide> = ["added", "removed"]

/** The side whose pending facts a statement's rows of `side` net against (runtime/write/net.ts): an addition cancels
 * a pending removal of the same fact, a removal a pending addition, and a met fact is no met one where an earlier
 * statement of the write added it. */
const nettedAgainst = (side: DeltaSide): DeltaSide => (side === "added" ? "removed" : "added")

/** One side of a relation's delta a statement of stratum `stratum` makes: by a write of it, or by a family statement,
 * which no read-back's delta names (frontend/compile.ts refuses one). */
type SideWrite = {
	readonly relation: string
	readonly side: DeltaSide
	readonly stratum: StratumAt
} & ({ readonly kind: "write"; readonly write: PlannedWrite } | { readonly kind: "family" })

/** The sides of the relations' deltas a step's statements make: a write's by its op, a single statement's by its
 * parts', a family statement's both sides of each relation it writes; a carrier's, a check's, an admission's and a
 * classification's none. */
const stepSides = (step: PlanStep): ReadonlyArray<SideWrite> => {
	const ofWrite = (write: PlannedWrite): ReadonlyArray<SideWrite> =>
		opSides(write).map((side): SideWrite => ({
			kind: "write",
			relation: write.relation.name,
			side,
			stratum: write.action.stratum,
			write
		}))
	switch (step.kind) {
		case "write":
			return ofWrite(step)
		case "single":
			return step.writes.flatMap(ofWrite)
		case "family":
			return familyNodeRelations(step.node).flatMap((relation) =>
				bothSides.map((side): SideWrite => ({
					kind: "family",
					relation,
					side,
					stratum: step.stratum
				}))
			)
		case "bound":
		case "fill":
		case "check":
		case "held":
		case "admit":
		case "readBack":
			return []
	}
}

/**
 * Whether the rows of `other`, which makes the side `side` nets against (`nettedAgainst`), may cancel rows of `side` that
 * `maker` makes (runtime/write/net.ts). A met fact is no met one where any addition of the write made it, one of its own
 * stratum too. An addition and a removal cancel across strata, and in one stratum only where a family statement makes
 * either, whose fact may be one the stratum deletes, which the stratum's change nets (net.ts stratumChange). No other
 * write of a stratum removes a fact another of its writes adds (docs/reads-and-writes.md "A relation's rows are a set"): an exact deletion excepts the stratum's complete additions (`exceptsOf`, the host netting
 * two enumerated sides) and removes only a stored fact, a put's displacing deletion removes only an occupant other than
 * the fact the put names at its key (write/delete/exact.ts buildDisplacingDelete), and a complete addition makes present
 * only a fact its stratum did not hold.
 */
/** A statement that makes a delta side, as a crossing names it: its action's write, or a family statement of its
 * stratum. */
const sideMaker = (write: SideWrite): SideMaker => {
	switch (write.kind) {
		case "write":
			return {
				kind: "action",
				stratum: write.write.action.stratum,
				action: write.write.action.index
			}
		case "family":
			return { kind: "family", stratum: write.stratum }
	}
}

const cancels = (side: DeltaSide, maker: SideWrite, other: SideWrite): boolean =>
	side === "met" ||
	maker.kind === "family" ||
	other.kind === "family" ||
	maker.stratum !== other.stratum

/**
 * Where each read-back is evaluated, by its data dependencies among the strata's statements `strata`, the carriers of
 * the delta sides it carries drawn from `supply`: inside the one statement that makes every delta side it reads, where
 * the state it reads is settled there; otherwise after the last stratum, each side a statement makes carried there from
 * the statement that makes it whole. Only a side no one statement makes whole is refused, as ReadBackCrossesStatements.
 *
 * A read-back reads the delta sides it names and the post-change state of the relations it reads. A side is what its
 * relation's write statements return, and those rows exist only inside the statement that returns them. The one
 * statement S that makes a side whole is the only statement that makes that side of the relation, and no other
 * statement that makes the side it nets against (`nettedAgainst`) may cancel S's rows (`cancels`): an addition and a
 * removal made by writes of one stratum never do, but for a family statement's and a generated addition's; so S's rows
 * of the side are the netted delta (runtime/write/net.ts). A side two statements make, or one another statement nets, is
 * the rows of no statement, and a read-back that names it is refused (the crossing names it); a side no statement makes
 * is empty by construction, as is a relation's no statement writes and a world relation's whose definition reads
 * nothing the ChangeSet writes (`NamedDelta` "empty"), and every read-back reads it as the empty relation.
 *
 * Every other read-back is evaluated in one of two places, each of which gives it the rows the whole write leaves:
 *
 * - It rides S, evaluated inside S over S's RETURNING (write/readback/deltas.ts deltaCte), where S makes every side it
 *   names whole, no statement at or after S writes a stored relation it reads as state, directly, through a role's view,
 *   or through a copy write an owner's change carries (ir/copies.ts copiedInto), S's own writes included (S's snapshot is from before them, and the state after S
 *   is the state after the last stratum only where no later statement changes it), and every bound input it reads is
 *   filled before S. A stratum whose order would write a relation such a read-back reads as state after its delta's
 *   relation is ordered again with the delta's relation last where no key orders it (frontend/compile.ts,
 *   frontend/schedule.ts canonicalActionOrder), so it rides wherever the stratum's keys allow it.
 * - Otherwise it is evaluated after the last stratum, in the state the whole write leaves, and each side it names that a
 *   statement makes is carried there (CarriedSide): the statement making it whole fills a carrier of its own from its
 *   RETURNING inside itself, and the read-back reads the carrier where it reads the side. The
 *   carrier holds exactly that statement's rows of the side, which are the whole netted side, so the read-back reads the
 *   write's own delta, its keys as the write made them, joined to every relation as the whole write leaves it: never
 *   the delta re-derived by a search of the state. A read-back that names no side a statement makes runs there too,
 *   carrying nothing.
 *
 * What a read-back after the last stratum reads beside its carried sides is read in the same transaction after every
 * write, so a relation keyed by the call's own rows is read as the call leaves it. The rows a carried side holds are
 * the call's own, made under the call's borrows: a unit's rows are written only under its exclusive borrow, which the
 * call holds until it ends (analysis/isolation/borrows.ts), so no other call writes a row at the keys the side holds
 * before the read-back reads them. A carrier is the transaction's alone.
 */
const placeReadBacks = (
	frontend: RestatedFrontend,
	strata: ReadonlyArray<PlanStep>,
	supply: CarrierSupply
): ReadBackPlacement => {
	const sides = strata.map(stepSides)
	const writes = strata.map(stepWrites)
	/** The position of each carried bound input's fill (step `bound`), by its parameter. */
	/** What each owner's change carries into its members' copies, which the statement that changes it writes too
	 * (ir/copies.ts). */
	const hops = frontend.laws.copies
	const filled = new Map(
		strata.flatMap((step, position) =>
			step.kind === "bound" ? [[step.input.param, position] as const] : []
		)
	)
	const targetOf = (relation: string): string => deltaTarget(frontend.deltaEntries, relation)
	const made = new Map<string, Set<DeltaSide>>()
	for (const write of sides.flat()) {
		const own = made.get(write.relation) ?? new Set<DeltaSide>()
		own.add(write.side)
		made.set(write.relation, own)
	}
	/** The writes, by position, of `side` of `relation`'s delta. */
	const makers = (relation: string, side: DeltaSide) =>
		sides.flatMap((own, position) =>
			own.flatMap((write) =>
				write.relation === relation && write.side === side ? [{ position, write }] : []
			)
		)
	/** The position of the one statement that makes the side `named` whole, or why no one statement does: the
	 * statements that each make some of it, or the one that makes it and those that may cancel its rows. */
	const completion = (
		named: NamedSide
	):
		| { readonly kind: "whole"; readonly position: number }
		| { readonly kind: "crossing"; readonly crossing: ReadBackCrossing } => {
		const [maker, ...others] = makers(named.relation, named.side)
		if (maker === undefined) {
			defect(`a statement making the ${named.side} side of ${named.relation}'s delta`)
		}
		const [second, ...rest] = others
		if (second !== undefined) {
			return {
				kind: "crossing",
				crossing: {
					kind: "several",
					makers: [
						sideMaker(maker.write),
						sideMaker(second.write),
						...rest.map((m) => sideMaker(m.write))
					]
				}
			}
		}
		const netting = makers(named.relation, nettedAgainst(named.side)).filter(
			(other) => other.position !== maker.position && cancels(named.side, maker.write, other.write)
		)
		return isNonEmpty(netting)
			? {
					kind: "crossing",
					crossing: {
						kind: "netted",
						maker: sideMaker(maker.write),
						against: mapNonEmpty(netting, (n) => sideMaker(n.write))
					}
				}
			: { kind: "whole", position: maker.position }
	}
	/** The statement at `position`, which makes a side whole: one that runs once and returns its writes' rows. */
	const rideableAt = (position: number): Rideable => {
		const step = strata[position]
		if (
			step?.kind === "write" ||
			step?.kind === "single" ||
			(step?.kind === "family" && step.node.kind === "additions" && step.node.appends === "rows")
		) {
			return step
		}
		defect(`a read-back's delta made by a statement that returns no rows of it, at ${position}`)
	}
	/** Whether the state `read` reads is settled at the statement at `position`, the one it would ride: no statement
	 * there or after writes a stored relation it reads, and every bound input it reads is filled before it. */
	const settledAt = (read: ReadBack, position: number): boolean => {
		const later = copiedInto(hops, writes.slice(position).flat())
		return (
			!read.node.meta.reads.some((r) =>
				storedReads(frontend.schema.world, r).some((s) => later.has(s))
			) &&
			[...boundParamsRead([read.node])].every(
				(param) => defined(filled.get(param), "a carried bound input's fill") < position
			)
		)
	}
	/** Where `read` is evaluated: riding the statement that makes every side it names whole, or after the last stratum
	 * with each side it names carried from the statement making it whole; or the side no one statement makes whole. */
	const placement = (
		read: ReadBack
	):
		| { readonly kind: "rides"; readonly step: Rideable }
		| {
				readonly kind: "after"
				readonly carried: ReadonlyArray<{ readonly named: NamedSide; readonly step: Rideable }>
		  }
		| {
				readonly kind: "crossing"
				readonly delta: NamedSide
				readonly crossing: ReadBackCrossing
		  } => {
		const named = read.deltas.flatMap((d) => {
			const relation = targetOf(d.relation)
			return made.get(relation)?.has(d.side) === true ? [{ relation, side: d.side }] : []
		})
		const whole: Array<{ readonly named: NamedSide; readonly position: number }> = []
		for (const side of named) {
			const completed = completion(side)
			if (completed.kind === "crossing") {
				return { kind: "crossing", delta: side, crossing: completed.crossing }
			}
			whole.push({ named: side, position: completed.position })
		}
		const [first, ...rest] = whole
		if (
			first !== undefined &&
			rest.every((w) => w.position === first.position) &&
			settledAt(read, first.position)
		) {
			return { kind: "rides", step: rideableAt(first.position) }
		}
		return {
			kind: "after",
			carried: whole.map((w) => ({ named: w.named, step: rideableAt(w.position) }))
		}
	}
	const relations = new Map<string, RelationInfo>(
		frontend.deltas.flatMap((d) =>
			d.kind === "relation" ? [[d.relation.name, d.relation] as const] : []
		)
	)
	const riders = new Map<Rideable, Array<ReadBack>>()
	const carries = new Map<Rideable, Array<CarriedSide>>()
	const carried = new Map<string, Map<DeltaSide, WriteCarrier>>()
	/** The carrier of `named`, made the first time a read-back carries it, out of the statement `step` that makes it. */
	const carry = (named: NamedSide, step: Rideable): void => {
		const own = carried.get(named.relation) ?? new Map<DeltaSide, WriteCarrier>()
		carried.set(named.relation, own)
		if (own.has(named.side)) {
			return
		}
		const relation = defined(
			relations.get(named.relation),
			`the delta of ${named.relation} a read-back names`
		)
		const carrier = supply.next(factHeading(relation.heading), deltaRows(named, step))
		own.set(named.side, carrier)
		const side: CarriedSide = { relation: named.relation, side: named.side, carrier }
		const list = carries.get(step)
		if (list === undefined) {
			carries.set(step, [side])
		} else {
			list.push(side)
		}
	}
	const after: Array<ReadBack> = []
	const changeSet = SourceLoc("ChangeSet", [])
	for (const read of frontend.ir.reads) {
		const placed = placement(read)
		switch (placed.kind) {
			case "crossing":
				throw new Refusal(
					CompileError.make({
						_tag: "ReadBackCrossesStatements",
						at: childLoc(changeSet, "reads", read.name),
						read: read.name,
						delta: placed.delta,
						crossing: placed.crossing
					})
				)
			case "after":
				for (const { named, step } of placed.carried) {
					carry(named, step)
				}
				after.push(read)
				break
			case "rides": {
				const riding = riders.get(placed.step)
				if (riding === undefined) {
					riders.set(placed.step, [read])
				} else {
					riding.push(read)
				}
			}
		}
	}
	return {
		strata: strata.flatMap((step): ReadonlyArray<PlanStep> => {
			if (step.kind !== "write" && step.kind !== "single" && step.kind !== "family") {
				return [step]
			}
			const riding = riders.get(step) ?? []
			const carrying = carries.get(step) ?? []
			return riding.length === 0 && carrying.length === 0
				? [step]
				: [ridden(step, riding, carrying)]
		}),
		after,
		made,
		carried
	}
}

/** The sequence of statements a compiled ChangeSet runs inside its one transaction, from the write front end's order of
 * each stratum's actions by their dependency graph and the statement chosen for each put.
 *
 * Each action becomes its statements, in action order:
 *
 * - a deletion: the exact deletion of its member, reading D EXCEPT A when the stratum also adds to the relation and
 *   either side is described; two enumerated sides the host already netted;
 * - an insertion: the insert protocol for its relation and member shape, followed, into a range primary key, by the
 *   statement that classifies each requested fact it did not insert;
 * - a put: its target's statements: the displacing deletion and the insert protocol as its insert half for the
 *   DELETE-then-insert pair (a pure set keyed by scalars alone displaces nothing), or the one ON CONFLICT DO UPDATE or
 *   UPDATE ... FROM statement.
 *
 * Where each described member is evaluated. Every member of a stratum is evaluated against the state before the
 * stratum's writes, once. A member is a leading CTE of the statement that consumes it when that statement is its only
 * consumer and no earlier statement of the stratum writes a relation it reads, so the statement's snapshot is the
 * stratum's starting state for everything the member reads; this is the one-statement, no-carrier realization.
 * Otherwise it is evaluated into a carrier at the start of the stratum, before any of the stratum's
 * writes, and every consumer reads the carrier: the two statements of an immutable put, an insertion followed by its
 * classification into a range primary key, an addition a deletion reads as D EXCEPT A, or a
 * member that would otherwise read a relation an earlier statement of its stratum changed. An insertion's or a put's
 * carrier is typed as the relation's columns, so it holds the facts as written; a deletion's as each field's base type
 * with its typmod, as the deletion compares.
 *
 * A sub-query several of a stratum's member statements read, one share key over all its copies, such as the work
 * queue's `pick`, which each member of the claim matches, is evaluated the same way: once into a carrier at the start
 * of the stratum, before the members' carriers, which read it, the shared sub-queries lowest first, and every statement
 * reads the carrier in place of its copy (`planStatementShares`). A member then reads directly only the relations it
 * reaches outside the carried sub-queries, which decides whether an earlier write of the stratum forces it into a
 * carrier of its own. A single statement reads its shared sub-queries as CTEs instead.
 *
 * A role's query entry adds checks. An addition into an entry is prechecked right before its insert statement, the
 * insert half of a put of one write included, so its input has two consumers and is carried; in a stratum where a put
 * writes in several statements, its actions are admitted instead, each prechecked before its admission and its every
 * write reading the facts its admission fills (`putOps`, `sequentialSteps`); a stratum with a precheck or an
 * admission is realized sequentially. An addition into an entry the Db's claims leave
 * outside the world is no action but a check of its source at the start of its stratum, before any of the stratum's
 * writes, where its source reads the stratum's starting state.
 *
 * A relation parameter the ChangeSet binds to a query that more than one reader reads, or one in another state
 * (ir/write.ts BoundInput), is evaluated first among its stratum's steps, before its outside checks and its statements,
 * after every statement of the strata before it, or after the last stratum's where no stratum at or after its own
 * writes, into its carrier (`carried`, made before the plan by boundCarriers), which every statement after it reads
 * (step `bound`), so no other statement and no read-back evaluates it again over a snapshot of its own; one that at
 * most one reader reads, in the state it is evaluated in, is a part of its query. Every fill comes after the fills of
 * the parameters its rows read (`fill`). No statement reads a carrier before its fill: a stratum's statements read only
 * the parameters bound at or around their part, and a share of theirs is keyed only at their own reads of it
 * (lower/shapes/share/statements.ts keyedShares), never at a later stratum's read of a node the write DAG shares with
 * it, as metis's proctoring stop reads the open sittings at its parameters and its abandonment at `acting`.
 *
 * Read-backs are placed by what they read (`placeReadBacks`): a read-back whose deltas one statement makes whole, and
 * whose state reads that statement and every later one leave alone, rides that statement, evaluated in it over its
 * RETURNING; any other comes last, after the last stratum, each delta side a statement makes that it reads carried
 * there in a carrier the statement making it fills from its RETURNING; one that reads a side
 * no one statement makes whole is refused (ReadBackCrossesStatements).
 *
 * A stratum is realized sequentially, one statement per write action plus the member carriers and classifications the
 * rules above require, or as a single statement where one snapshot suffices: its statements are at
 * least two writes of distinct relations and nothing else, so no statement reads what another writes, a deletion
 * excepts no addition (that takes an addition to its own relation), and no member needs a carrier, because every
 * member reads the stratum's starting state, which is the single statement's own snapshot. Its actions are then
 * sibling data-modifying CTEs of one statement, its shared sub-queries CTEs they read, and its rows each action's rows
 * behind an action tag (`openSingleStatement`). Both realizations evaluate every member once against the stratum's
 * starting state, so final states, outcomes and reads are the same. */
export const planWrite = (
	frontend: RestatedFrontend,
	chosen: RestatedTargets,
	carried: BoundCarriers,
	evidence: PlanEvidence
): WritePlan => {
	const supply = CarrierSupply.following(
		carried.declaring,
		carried.inputs.map((b) => b.carrier)
	)
	/** Each carried bound input with its carrier, filled first among its stratum's steps, which every statement after it
	 * reads in its place. */
	const bound = carried.inputs
	/** The strata's statements, the read-backs placed among them below. */
	const strata: Array<PlanStep> = []
	/** Each checked unit delete's described source with the carrier its precheck fills (WritePlan `sources`). */
	const sources = new Map<RelNode, CarriedSource>()
	/** Each member slot read through its query entry's fill, with the carrier its steps fill (WritePlan `filled`). */
	const filled = new Map<ParamId, CarriedSource>()
	/** The nodes each stratum's members reach: a carrier holds its stratum's starting state, so a node another
	 * stratum's member also reaches is never carried across statements; a single statement's parts are its own CTEs,
	 * which no later statement reads (write/program/compile.ts uncarries them), so it holds such a node too. */
	const reached = chosen.strata.map(({ actions }) => {
		const seen = new Set<RelNode>()
		const queue = actions.flatMap((action) =>
			action.info.reads.kind === "described" ? [action.info.reads.node] : []
		)
		for (const node of queue) {
			if (seen.has(node)) {
				continue
			}
			seen.add(node)
			appendAll(queue, inputsOf(node))
		}
		return seen
	})

	const boundOf = new Map(bound.map((b) => [b.input.param, b] as const))
	/** The carried inputs whose fill is placed. */
	const placed = new Set<ParamId>()
	/**
	 * Places `input`'s fill next among `strata`, after the fills of the inputs its rows read not placed yet, each placed
	 * first, as no statement reads a carrier before its fill; nothing for an input placed already.
	 */
	const fill = (input: BoundInput): void => {
		if (placed.has(input.param)) {
			return
		}
		placed.add(input.param)
		for (const param of boundParamsRead([input.node])) {
			const read = boundOf.get(param)
			if (read !== undefined && read.input !== input) {
				fill(read.input)
			}
		}
		const { carrier } = defined(boundOf.get(input.param), "a carried bound input")
		strata.push({ kind: "bound", input, carrier })
	}
	for (const [s, { actions, outside, held, checks, family }] of strataAt(chosen.strata)) {
		/** The carried inputs of the stratum, filled first among its steps, before its outside checks and statements. */
		const own = bound.filter((b) => b.input.at.kind === "stratum" && b.input.at.stratum === s)
		for (const { input } of own) {
			fill(input)
		}
		for (const refused of outside) {
			const reads = refused.reads
			strata.push({
				kind: "check",
				stratum: s,
				input:
					reads.kind === "slot"
						? outsideInput(reads.slot.slot, refused.entry, reads.slot.heading)
						: { kind: "described", node: reads.node, proof: unproved },
				check: { kind: "outside", entry: refused.entry }
			})
		}
		/** Each update's held check, before the stratum's statements, which reads the state the stratum starts from. */
		const heldSteps = held.map(({ relation, reads, restricting }): PlanStep => ({
			kind: "held",
			stratum: s,
			input:
				reads.kind === "slot"
					? reads.slot.input
					: { kind: "described", node: reads.node, proof: unproved },
			relation,
			restricting
		}))
		appendAll(strata, heldSteps)
		const drafted = actionsAt(actions).map(([index, action]): ActionDraft => ({
			at: { stratum: s, index },
			action,
			steps: opsOf(action),
			excepts: exceptsOf(actions, action)
		}))
		/** A stratum one statement realizes runs its family statements after that statement, whose snapshot is the
		 * stratum's starting state, so one whose schedule runs a family statement before any of its actions is realized
		 * sequentially, its members carried where an earlier statement wrote what they read. */
		const before = family.some((f) => f.at < actions.length)
		const realization: Realization = before ? { kind: "sequential" } : realizationOf(drafted)
		/** The sub-queries several member statements read, carried from the start of the stratum: in one statement, its
		 * held evaluations among the statements, each reading its call's arguments once. */
		const members = drafted.flatMap(({ action }) =>
			action.info.reads.kind === "described" ? [action.info.reads.node] : []
		)
		const realizing: ShareRealization =
			realization.kind === "single"
				? { kind: "single" }
				: {
						kind: "sequential",
						changed: sequentialChanges(frontend, drafted, family),
						outside: (copy) => reached.some((nodes, t) => t !== s && nodes.has(copy))
					}
		const shares = members.length < 2 ? [] : evidence.shares(members, realizing)
		const queried = queriedFills(frontend, drafted, family, realization, supply, sources)
		if (isNonEmpty(queried)) {
			strata.push({ kind: "fill", stratum: s, fills: queried })
		}
		const familyStep = familyStepsOf(s, checks, supply, sources, filled)
		if (realization.kind === "sequential") {
			refuseStampedStatements(
				drafted.flatMap((d) =>
					d.steps.flatMap((step) =>
						step.op === "insert"
							? [
									{
										relation: d.action.info.relation,
										stamps: step.stamps,
										loc: childLoc(SourceLoc("ChangeSet", []), "writes", d.action.info.relation.name)
									}
								]
							: []
					)
				)
			)
		}
		switch (realization.kind) {
			case "single":
				strata.push({
					kind: "single",
					stratum: s,
					shares,
					writes: mapNonEmpty(realization.writes, ({ draft, step }) =>
						plannedWrite(draft, step, sourceInput(draft.action, evidence), [])
					),
					riding: unridden
				})
				appendAll(strata, family.flatMap(familyStep))
				break
			case "sequential":
				appendAll(
					strata,
					sequentialSteps(frontend, s, drafted, family, familyStep, shares, supply, evidence)
				)
				break
		}
	}

	for (const { input } of bound) {
		fill(input)
	}
	const placement = placeReadBacks(frontend, strata, supply)
	const steps: Array<PlanStep> = [...placement.strata]
	for (const read of placement.after) {
		steps.push({ kind: "readBack", read })
	}
	return Object.freeze({
		steps: Object.freeze(steps),
		bound: new Map(bound.map(({ input, carrier }) => [input.param, carrier] as const)),
		carriers: Object.freeze(supply.all()),
		declaring: carried.declaring,
		made: placement.made,
		carried: placement.carried,
		sources,
		filled
	})
}
