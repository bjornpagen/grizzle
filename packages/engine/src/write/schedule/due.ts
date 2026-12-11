import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import {
	type ProbeSide,
	type RegionSide,
	type Touches,
	touchedOn
} from "#compiler/analysis/theory/query.ts"
import type { TransitionDesc } from "#compiler/ir/desc.ts"
import type { LawModel, RuleTrigger } from "#compiler/laws/model/model.ts"
import type { OwnedTransitionLaw } from "#compiler/schema/own.ts"
import type { ChosenTargets } from "#compiler/write/put/choose.ts"
import type { PlanStep, WritePlan } from "#compiler/write/schedule/plan.ts"
import {
	type Effect,
	type FlightWrite,
	flightWrites,
	reachOver,
	type RelationWrite,
	relationWrites,
	type Untouched
} from "#compiler/write/transition/reach.ts"

/** A statement of a flight's plan: its place among the plan's steps, and the step. */
export interface StepAt {
	readonly at: number
	readonly step: PlanStep
}

/**
 * Why a flight makes a rule part due nowhere:
 * - `unread`: no write of it changes a row of a relation the rule reads on a side the rule reads it at, or changes a
 *   row in place at a field the rule reads there (analysis/theory/query.ts Touches): each write of a relation it reads
 *   changes only what the rule does not read, none where the flight writes none of them;
 * - `vacuous`: a law over a transition the flight makes no row of (write/transition/reach.ts Reach `vacuous`), each
 *   write of its relation's rows with why.
 */
export type NotDue =
	| { readonly kind: "unread"; readonly writes: ReadonlyArray<FlightWrite> }
	| { readonly kind: "vacuous"; readonly writes: ReadonlyArray<Untouched> }

/**
 * What a flight does with one rule part (laws/model/model.ts RuleTrigger), each part one of three, so no law is judged
 * twice and none is left unjudged:
 * - `none`: the flight can break nothing of it (`NotDue`), so nothing of it runs for the flight;
 * - `decided`: one statement of the flight decides it over the rows it writes, the flight's one write of every relation
 *   the rule reads and none of them a stored relation its upkeep changes, so the rows that statement returns are the
 *   call's whole net change of them;
 * - `judged`: judged at COMMIT over the call's net change, which the writes `by` may make break it.
 */
export type Disposition =
	| { readonly kind: "none"; readonly why: NotDue }
	| { readonly kind: "decided"; readonly by: FlightWrite; readonly statement: StepAt }
	| { readonly kind: "judged"; readonly by: NonEmptyReadonlyArray<FlightWrite> }

/** A rule part and what a flight does with it. */
export interface DuePart {
	readonly rule: RuleTrigger
	readonly disposition: Disposition
}

/** A flight's due set: each rule part of its law model, in law order, with its disposition. */
export type DueSet = ReadonlyArray<DuePart>

/**
 * Whether a statement of the write `by`, `statements` those it lowers to, decides `rule` over the rows it writes:
 * `judged`, none does, or `decided` by one of them. It is asked only where `by` is the flight's one write of every
 * relation the rule reads, so the statement's rows are the call's net change of them (`dueSet`).
 */
export type Deciding =
	| { readonly kind: "judged" }
	| { readonly kind: "decided"; readonly statement: StepAt }

export type Decide = (
	rule: RuleTrigger,
	by: FlightWrite,
	statements: NonEmptyReadonlyArray<StepAt>
) => Deciding

const judged: Deciding = { kind: "judged" }

/** No statement decides a law: every due part is judged at COMMIT. */
export const judgedAtCommit: Decide = () => judged

/** What a stored derived relation's upkeep does to its rows where a write changes what it reads: any change. */
const upkeepChange: Effect = { entered: "reaches", step: { kind: "every" }, exited: "reaches" }

/** Whether `effect`'s change of a relation's rows meets a read of them at `columns` on `side`: an entry on the added
 * side, an exit on the removed, or a step at a field read there. */
const meetsSide = (effect: Effect, side: ProbeSide, columns: ReadonlyArray<string>): boolean => {
	if ((side === "added" ? effect.entered : effect.exited) === "reaches") {
		return true
	}
	const step = effect.step
	if (typeof step === "string") {
		return false
	}
	switch (step.kind) {
		case "every":
			return true
		case "fields":
			return step.fields.some((f) => columns.includes(f))
	}
}

/** Whether `effect` meets a rule's reads of the relation (Touches) on either side. */
const meetsTouches = (effect: Effect, touches: Touches): boolean =>
	(["added", "removed"] as const).some((side) => {
		const columns = touchedOn(touches, side)
		return columns !== undefined && meetsSide(effect, side, columns)
	})

/**
 * A write's change of a relation's rows, with its effects on them, made `by` its own statements (`statement`), or by
 * the judge's upkeep of a stored relation at COMMIT from the rows the write changes (`upkeep`), which no statement of
 * the flight returns.
 */
interface Change extends RelationWrite {
	readonly by: "statement" | "upkeep"
}

/** The changes of a flight's writes of a relation's rows, by its name. */
type Changes = (relation: string) => ReadonlyArray<Change>

/** Each write of the flight in a list, once, in the list's order. */
const distinctWrites = (writes: ReadonlyArray<FlightWrite>): ReadonlyArray<FlightWrite> => [
	...new Set(writes)
]

/**
 * The writes of the flight of `chosen` that change rows of each relation the rules read, by name: an ordinary
 * relation's own (write/transition/reach.ts relationWrites), and a stored derived relation's, every write that changes
 * a row of a holder its upkeep reads (analysis/theory/unit.ts StoredUpkeep `sides`) where the upkeep reads it, a stored
 * one in turn, each changing it anyhow (`upkeepChange`).
 */
const changesOf = (laws: Pick<LawModel, "rules" | "theory">, chosen: ChosenTargets): Changes => {
	const writes = flightWrites(chosen)
	const own = new Map<string, ReadonlyArray<Change>>()
	const ownOf = (relation: string): ReadonlyArray<Change> =>
		own.getOrInsertComputed(relation, () =>
			relationWrites(chosen, writes, relation).map((w) => ({ ...w, by: "statement" }))
		)
	const stored = new Map<string, ReadonlyArray<FlightWrite>>()
	const changing = (relation: string): ReadonlyArray<Change> => [
		...ownOf(relation),
		...(stored.get(relation) ?? []).map((write): Change => ({
			write,
			effects: [upkeepChange],
			by: "upkeep"
		}))
	]
	const meeting = (side: RegionSide): ReadonlyArray<FlightWrite> =>
		changing(side.relation).flatMap((c) =>
			c.effects.some((e) => meetsSide(e, side.side, side.columns)) ? [c.write] : []
		)
	for (let grew = true; grew;) {
		grew = false
		for (const upkeep of laws.theory.upkeeps) {
			const held = stored.get(upkeep.relation) ?? []
			const upkept = distinctWrites([...held, ...upkeep.sides.flatMap(meeting)])
			if (upkept.length > held.length) {
				stored.set(upkeep.relation, upkept)
				grew = true
			}
		}
	}
	return changing
}

/** The transition whose rows a law over transitions is judged over: its subject's, a row of which every violation of
 * it holds (schema/own.ts OwnedTransitionLaw). */
const subjectOf = (law: OwnedTransitionLaw): TransitionDesc => {
	switch (law.kind) {
		case "empty":
		case "check":
			return law.source
		case "key":
			return law.side.source
		case "contained":
			return law.left.source
	}
}

/** The statements of a flight's plan a write lowers to: an action's, alone or in its stratum's single statement, or
 * a family statement's. */
const statementsOf = (
	chosen: ChosenTargets,
	steps: ReadonlyArray<PlanStep>,
	write: FlightWrite
): NonEmptyReadonlyArray<StepAt> => {
	const index =
		write.kind === "action"
			? (chosen.strata[write.stratum]?.actions.indexOf(write.action) ?? -1)
			: -1
	const ofAction = (step: PlanStep): boolean => {
		switch (step.kind) {
			case "write":
				return step.action.stratum === write.stratum && step.action.index === index
			case "single":
				return step.writes.some(
					(w) => w.action.stratum === write.stratum && w.action.index === index
				)
			case "bound":
			case "fill":
			case "readBack":
			case "check":
			case "held":
			case "admit":
			case "family":
				return false
		}
	}
	const holds = (step: PlanStep): boolean =>
		write.kind === "action"
			? ofAction(step)
			: step.kind === "family" && step.node === write.family.node
	const found = steps.flatMap((step, at): ReadonlyArray<StepAt> =>
		holds(step) ? [{ at, step }] : []
	)
	return isNonEmpty(found) ? found : defect("a flight's write lowered to a statement of its plan")
}

/**
 * The due set of the flight `plan` plans (write/schedule/plan.ts planWrite), over the put targets it plans: each rule part of `laws`, in law order, with what the
 * flight does with it (`Disposition`), at the fields each write changes (write/transition/reach.ts Effect).
 *
 * A rule over a query is due where a write changes a row of a relation it reads on a side it reads there, an entry on
 * the added side, an exit on the removed, a change in place on both at a field it reads (its Touches); a law over
 * transitions where the flight can make a row of its subject's transition (write/transition/reach.ts reachOver), a row of no other
 * transition or target able to break it where its subject holds none. A due part is decided by a statement where the
 * write that makes it due is the flight's one write of every relation the rule reads, by its own statements, and
 * `decide` gives one of that write's statements (`Decide`): two writes of them net in the call, an entry one makes and
 * a later exit at its key undoes, which no one statement sees, and a stored relation's upkeep changes its rows at
 * COMMIT, after every statement. Every other due part is judged at COMMIT.
 */
export const dueSet = (
	laws: Pick<LawModel, "rules" | "theory">,
	plan: Pick<WritePlan, "chosen" | "steps">,
	decide: Decide
): DueSet => {
	const { chosen, steps } = plan
	const changing = changesOf(laws, chosen)
	const disposed = (
		rule: RuleTrigger,
		reads: ReadonlyArray<string>,
		by: NonEmptyReadonlyArray<FlightWrite>
	): Disposition => {
		const [first] = by
		const changes = reads.flatMap(changing)
		const writers = distinctWrites(changes.map((c) => c.write))
		if (
			writers.length === 1 &&
			writers[0] === first &&
			changes.every((c) => c.by === "statement")
		) {
			const deciding = decide(rule, first, statementsOf(chosen, steps, first))
			switch (deciding.kind) {
				case "judged":
					break
				case "decided":
					return { kind: "decided", by: first, statement: deciding.statement }
			}
		}
		return { kind: "judged", by }
	}
	return laws.rules.map((rule): DuePart => {
		if (rule.rule.kind === "transition") {
			const subject = subjectOf(rule.rule.law)
			const reach = reachOver(changing(subject.relation), subject.kind)
			return {
				rule,
				disposition:
					reach.kind === "vacuous"
						? { kind: "none", why: { kind: "vacuous", writes: reach.writes } }
						: disposed(rule, rule.rule.reads, reach.by)
			}
		}
		const by = distinctWrites(
			rule.tables.flatMap((t) =>
				changing(t.relation.name).flatMap((c) =>
					c.effects.some((e) => meetsTouches(e, t.touches)) ? [c.write] : []
				)
			)
		)
		const reads = rule.tables.map((t) => t.relation.name)
		return {
			rule,
			disposition: isNonEmpty(by)
				? disposed(rule, reads, by)
				: {
						kind: "none",
						why: {
							kind: "unread",
							writes: distinctWrites(reads.flatMap((r) => changing(r).map((c) => c.write)))
						}
					}
		}
	})
}
